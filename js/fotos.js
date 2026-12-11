/* WhatsHome · fotografías: cámara/galería, editor de encuadre, optimización y subida a Google Drive.
 * Todo el procesamiento ocurre en el teléfono (canvas): se recorta, se reduce, se convierte a WebP
 * (o JPEG si el navegador no sabe crear WebP), se crea la miniatura y se eliminan los metadatos EXIF
 * (al volver a dibujar la imagen no se copian). Solo después se envía al servidor. */
(function () {
  'use strict';
  var W = window.WH;
  var FORMATOS = [
    { id: '1:1', r: 1, t: 'Cuadrada 1:1' }, { id: '4:5', r: 4 / 5, t: 'Producto 4:5' }, { id: '16:9', r: 16 / 9, t: 'Portada 16:9' },
    { id: '3:2', r: 3 / 2, t: 'Horizontal 3:2' }, { id: '9:16', r: 9 / 16, t: 'Vertical 9:16' }, { id: 'libre', r: 0, t: 'Sin recortar' }
  ];
  var MAX_WEB = 1600, MAX_MINI = 500, META_WEB = 250 * 1024, META_MINI = 70 * 1024;

  function leerImagen(fuente) {
    // fuente: File/Blob o data URL. createImageBitmap respeta la orientación de la cámara.
    var blobP = typeof fuente === 'string' ? fetch(fuente).then(function (r) { return r.blob(); }) : Promise.resolve(fuente);
    return blobP.then(function (blob) {
      if (window.createImageBitmap) return createImageBitmap(blob, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(blob); }).catch(function () { return porImagen(blob); });
      return porImagen(blob);
    }).then(function (img) {
      // Trabajar con una copia de máximo 3000 px para no agotar la memoria de teléfonos sencillos.
      var w = img.width, h = img.height, k = Math.min(1, 3000 / Math.max(w, h));
      var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      if (img.close) img.close();
      return c;
    });
  }
  function porImagen(blob) {
    return new Promise(function (ok, mal) {
      var url = URL.createObjectURL(blob), i = new Image();
      i.onload = function () { URL.revokeObjectURL(url); ok(i); };
      i.onerror = function () { URL.revokeObjectURL(url); mal(new Error('No se pudo abrir la imagen. Prueba con otra fotografía.')); };
      i.src = url;
    });
  }
  function aBlob(canvas, tipo, calidad) { return new Promise(function (ok) { canvas.toBlob(function (b) { ok(b); }, tipo, calidad); }); }
  /** Codifica intentando WebP; baja la calidad hasta acercarse al peso objetivo. */
  function codificar(canvas, meta) {
    var calidades = [0.84, 0.78, 0.72, 0.66, 0.6, 0.54];
    var paso = function (i, tipo) {
      return aBlob(canvas, tipo, calidades[i]).then(function (b) {
        if (!b) throw new Error('El navegador no pudo procesar la imagen.');
        if (tipo === 'image/webp' && b.type !== 'image/webp') return paso(i, 'image/jpeg'); // Safari antiguo
        if (b.size > meta && i < calidades.length - 1) return paso(i + 1, tipo);
        return b;
      });
    };
    return paso(0, 'image/webp');
  }
  function escalar(origen, maxLado) {
    var k = Math.min(1, maxLado / Math.max(origen.width, origen.height));
    if (k === 1) return origen;
    // Reducción en pasos de 1/2 para mantener nitidez.
    var c = origen;
    while (Math.max(c.width, c.height) * k < Math.max(c.width, c.height) / 2) {
      var m = document.createElement('canvas'); m.width = Math.round(c.width / 2); m.height = Math.round(c.height / 2);
      var mx = m.getContext('2d'); mx.imageSmoothingQuality = 'high'; mx.drawImage(c, 0, 0, m.width, m.height);
      k *= 2; c = m;
    }
    var f = document.createElement('canvas'); f.width = Math.round(c.width * k); f.height = Math.round(c.height * k);
    var fx = f.getContext('2d'); fx.imageSmoothingQuality = 'high'; fx.drawImage(c, 0, 0, f.width, f.height);
    return f;
  }

  /** Editor de pantalla completa. Resuelve con { web, mini, original, ancho, alto, formato } o null si se cancela. */
  function editar(fuente, op) {
    op = op || {};
    return leerImagen(fuente).then(function (src) {
      return new Promise(function (resolver) {
        var ed = document.createElement('div'); ed.className = 'editor';
        ed.innerHTML = '<div class="editor-cab"><button data-cancelar>Cancelar</button><h2>' + W.esc(op.titulo || 'Ajusta la fotografía') + '</h2><button data-listo style="background:#d4143a">Usar foto</button></div>' +
          '<div class="editor-area"><canvas></canvas><div class="editor-marco"></div></div>' +
          '<div class="editor-pie"><div class="formatos">' + FORMATOS.map(function (f) { return '<button data-f="' + f.id + '">' + f.t + '</button>'; }).join('') + '</div>' +
          '<div class="herramientas"><button data-girar title="Girar" aria-label="Girar">' + W.icono('girar') + '</button><input type="range" min="1" max="4" step="0.01" value="1" aria-label="Acercar"><button data-centrar title="Centrar" aria-label="Centrar">' + W.icono('centrar') + '</button><button data-previa>Vista previa</button></div>' +
          (op.original !== false ? '<label><input type="checkbox" data-original> Guardar también una copia en alta calidad en Drive</label>' : '') + '</div>';
        document.body.appendChild(ed);
        var area = ed.querySelector('.editor-area'), cv = ed.querySelector('canvas'), cx = cv.getContext('2d'), marco = ed.querySelector('.editor-marco'), rango = ed.querySelector('input[type=range]');
        var formato = FORMATOS.filter(function (f) { return f.id === (op.formato || '4:5'); })[0] || FORMATOS[1];
        var rot = 0, zoom = 1, tx = 0, ty = 0, A = { w: 0, h: 0 }, M = { x: 0, y: 0, w: 0, h: 0 }, dpr = Math.min(window.devicePixelRatio || 1, 2);
        var dims = function () { return rot % 180 ? { w: src.height, h: src.width } : { w: src.width, h: src.height }; };
        var escalaBase = function () { var d = dims(); return Math.max(M.w / d.w, M.h / d.h); };
        function medir() {
          var r = area.getBoundingClientRect(); A.w = r.width; A.h = r.height;
          cv.width = Math.round(A.w * dpr); cv.height = Math.round(A.h * dpr); cv.style.width = A.w + 'px'; cv.style.height = A.h + 'px';
          var d = dims(), ratio = formato.r || d.w / d.h, maxW = A.w - 32, maxH = A.h - 32;
          M.w = Math.min(maxW, maxH * ratio); M.h = M.w / ratio;
          M.x = (A.w - M.w) / 2; M.y = (A.h - M.h) / 2;
          marco.style.left = M.x + 'px'; marco.style.top = M.y + 'px'; marco.style.width = M.w + 'px'; marco.style.height = M.h + 'px';
          limitar(); dibujar();
        }
        function limitar() {
          var d = dims(), e = escalaBase() * zoom, sw = d.w * e, sh = d.h * e;
          var mx = Math.max(0, (sw - M.w) / 2), my = Math.max(0, (sh - M.h) / 2);
          tx = Math.max(-mx, Math.min(mx, tx)); ty = Math.max(-my, Math.min(my, ty));
        }
        function dibujar() {
          cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#0d0c0c'; cx.fillRect(0, 0, cv.width, cv.height);
          var e = escalaBase() * zoom;
          cx.setTransform(dpr, 0, 0, dpr, 0, 0);
          cx.translate(M.x + M.w / 2 + tx, M.y + M.h / 2 + ty); cx.rotate(rot * Math.PI / 180); cx.scale(e, e);
          cx.imageSmoothingQuality = 'high';
          cx.drawImage(src, -src.width / 2, -src.height / 2);
        }
        function marcarFormato() { ed.querySelectorAll('[data-f]').forEach(function (b) { b.classList.toggle('activo', b.dataset.f === formato.id); }); }
        /** Recorta el marco a resolución real de la fotografía (sin agrandar). */
        function recortar(maxLado) {
          var e = escalaBase() * zoom;
          var lado = Math.max(M.w, M.h) / e, k = Math.min(1, maxLado / lado);
          var out = document.createElement('canvas'); out.width = Math.max(1, Math.round(M.w / e * k)); out.height = Math.max(1, Math.round(M.h / e * k));
          var ox = out.getContext('2d'), f = out.width / M.w;
          ox.fillStyle = '#fff'; ox.fillRect(0, 0, out.width, out.height);
          ox.imageSmoothingQuality = 'high';
          ox.translate(out.width / 2 + tx * f, out.height / 2 + ty * f); ox.rotate(rot * Math.PI / 180); ox.scale(e * f, e * f);
          ox.drawImage(src, -src.width / 2, -src.height / 2);
          return out;
        }
        // Gestos: arrastrar con un dedo, pellizcar con dos, rueda del ratón en computadora.
        var punteros = {}, inicio = null;
        area.addEventListener('pointerdown', function (ev) { area.setPointerCapture(ev.pointerId); punteros[ev.pointerId] = { x: ev.clientX, y: ev.clientY }; inicio = null; });
        area.addEventListener('pointermove', function (ev) {
          var p = punteros[ev.pointerId]; if (!p) return;
          var ids = Object.keys(punteros);
          if (ids.length === 1) { tx += ev.clientX - p.x; ty += ev.clientY - p.y; }
          else if (ids.length === 2) {
            var o = punteros[ids[0] == ev.pointerId ? ids[1] : ids[0]];
            var dist = Math.hypot(ev.clientX - o.x, ev.clientY - o.y);
            if (!inicio) inicio = { dist: dist, zoom: zoom };
            zoom = Math.max(1, Math.min(4, inicio.zoom * dist / inicio.dist)); rango.value = zoom;
          }
          p.x = ev.clientX; p.y = ev.clientY; limitar(); dibujar();
        });
        var soltar = function (ev) { delete punteros[ev.pointerId]; inicio = null; };
        area.addEventListener('pointerup', soltar); area.addEventListener('pointercancel', soltar);
        area.addEventListener('wheel', function (ev) { ev.preventDefault(); zoom = Math.max(1, Math.min(4, zoom * (ev.deltaY < 0 ? 1.08 : 0.92))); rango.value = zoom; limitar(); dibujar(); }, { passive: false });
        rango.addEventListener('input', function () { zoom = Number(rango.value); limitar(); dibujar(); });
        ed.querySelectorAll('[data-f]').forEach(function (b) { b.onclick = function () { formato = FORMATOS.filter(function (f) { return f.id === b.dataset.f; })[0]; marcarFormato(); medir(); }; });
        ed.querySelector('[data-girar]').onclick = function () { rot = (rot + 90) % 360; tx = ty = 0; medir(); };
        ed.querySelector('[data-centrar]').onclick = function () { tx = ty = 0; zoom = 1; rango.value = 1; medir(); };
        ed.querySelector('[data-previa]').onclick = function () {
          var c = recortar(700), url = c.toDataURL('image/jpeg', 0.8), ancho = formato.id === '16:9' || formato.id === '3:2' ? 340 : 200;
          W.hoja('Así se verá en el portal', '<div class="centro"><div class="prod" style="width:' + ancho + 'px;margin:0 auto"><div class="foto" style="aspect-ratio:' + c.width + '/' + c.height + '"><img src="' + url + '" alt=""></div><div class="info"><span class="nombre">' + W.esc(op.nombre || 'Tu producto') + '</span><span class="precio">$ 0</span></div></div><p class="small muted">La imagen se ve completa, sin deformarse.</p></div>');
        };
        var terminar = function (r) { window.removeEventListener('resize', medir); ed.remove(); resolver(r); };
        ed.querySelector('[data-cancelar]').onclick = function () { terminar(null); };
        ed.querySelector('[data-listo]').onclick = function () {
          var boton = this; boton.disabled = true; boton.textContent = 'Optimizando…';
          var orig = ed.querySelector('[data-original]');
          var grande = recortar(MAX_WEB), web = escalar(grande, MAX_WEB), mini = escalar(grande, MAX_MINI);
          Promise.all([codificar(web, META_WEB), codificar(mini, META_MINI), orig && orig.checked ? aBlob(escalar(src, 3000), 'image/jpeg', 0.9) : null]).then(function (b) {
            terminar({ web: b[0], mini: b[1], original: b[2], ancho: web.width, alto: web.height, formato: b[0].type });
          }).catch(function (e) { boton.disabled = false; boton.textContent = 'Usar foto'; W.avisar(e.message, 'error'); });
        };
        window.addEventListener('resize', medir);
        marcarFormato();
        requestAnimationFrame(medir);
      });
    });
  }

  function base64(blob) { return new Promise(function (ok, mal) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.onerror = mal; r.readAsDataURL(blob); }); }
  function huella(blob) { return blob.arrayBuffer().then(function (b) { return crypto.subtle.digest('SHA-256', b); }).then(function (h) { return Array.prototype.map.call(new Uint8Array(h), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }); }

  /** Sube el resultado del editor. Muestra el avance por etapas (Apps Script no informa el avance de bytes). */
  function subir(res, meta, alAvance) {
    alAvance = alAvance || function () {};
    alAvance(15, 'Preparando…');
    return Promise.all([base64(res.web), base64(res.mini), res.original ? base64(res.original) : null, huella(res.web)]).then(function (p) {
      alAvance(40, 'Subiendo a Google Drive…');
      return W.api('fotos.subir', { categoria: meta.categoria || 'Productos', nombre: meta.nombre || 'foto', web: p[0], mini: p[1], original: p[2], hash: p[3], formato: res.formato, ancho: res.ancho, alto: res.alto, ref: meta.ref || '' }, { tiempo: 180000 });
    }).then(function (r) { alAvance(100, r.repetida ? 'Esta foto ya estaba en la biblioteca' : 'Listo'); return r.foto; });
  }

  /** Flujo completo: elegir (cámara, galería o biblioteca) → editar → subir. Resuelve con la lista de fotos subidas. */
  function agregar(op) {
    op = op || {};
    return new Promise(function (resolver) {
      var resultado = [], terminado = false;
      var h = W.hoja(op.titulo || 'Agregar fotografía',
        '<div class="pila"><label class="btn rojo bloque">' + W.icono('foto') + ' Tomar foto<input type="file" accept="image/*" capture="environment" class="sr" data-camara></label>' +
        '<label class="btn bloque">' + W.icono('galeria') + ' Elegir de la galería<input type="file" accept="image/*" ' + (op.varias === false ? '' : 'multiple') + ' class="sr" data-galeria></label>' +
        (op.biblioteca === false ? '' : '<button class="btn claro bloque" data-biblio>Usar una foto de la biblioteca</button>') +
        '<div data-progreso class="oculto pila-s"><p class="small" data-txt></p><div class="barra"><i style="width:0"></i></div></div></div>',
        { alCerrar: function () { if (!terminado) resolver(resultado); } });
      var prog = h.el.querySelector('[data-progreso]'), barra = prog.querySelector('i'), txt = prog.querySelector('[data-txt]');
      var avance = function (n, t) { prog.classList.remove('oculto'); barra.style.width = n + '%'; txt.textContent = t; };
      var procesar = function (archivos) {
        archivos = Array.prototype.slice.call(archivos || []);
        if (!archivos.length) return;
        var i = 0;
        var siguiente = function () {
          if (i >= archivos.length) { terminado = true; h.cerrar(); resolver(resultado); return; }
          var f = archivos[i++];
          if (!/^image\//.test(f.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)) { W.avisar('El archivo ' + f.name + ' no es una imagen.', 'error'); return siguiente(); }
          editar(f, { formato: op.formato, nombre: op.nombre, titulo: archivos.length > 1 ? 'Foto ' + i + ' de ' + archivos.length : null }).then(function (res) {
            if (!res) return siguiente();
            return subir(res, { categoria: op.categoria, nombre: op.nombre || f.name.replace(/\.\w+$/, ''), ref: op.ref }, avance).then(function (foto) { resultado.push(foto); W.avisar('Foto guardada en Drive', 'exito'); siguiente(); });
          }).catch(function (e) { avance(0, ''); prog.classList.add('oculto'); W.avisar(e.message || 'No se pudo subir la foto. No se publicó nada.', 'error'); siguiente(); });
        };
        siguiente();
      };
      h.el.querySelector('[data-camara]').onchange = function () { procesar(this.files); this.value = ''; };
      h.el.querySelector('[data-galeria]').onchange = function () { procesar(this.files); this.value = ''; };
      var b = h.el.querySelector('[data-biblio]');
      if (b) b.onclick = function () { biblioteca({ categoria: op.categoria, varias: op.varias !== false }).then(function (fotos) { if (fotos && fotos.length) { resultado = resultado.concat(fotos); terminado = true; h.cerrar(); resolver(resultado); } }); };
    });
  }

  /** Selector de la biblioteca de fotos ya subidas. */
  function biblioteca(op) {
    op = op || {};
    return new Promise(function (resolver) {
      var elegidas = [], fotos = [], hecho = false;
      var h = W.hoja('Biblioteca de fotos', '<div class="filtros" data-cats></div><div data-lista>' + W.cargandoHtml() + '</div>', { completa: true, pie: '<button class="btn bloque rojo" data-usar disabled>Usar selección</button>', alCerrar: function () { if (!hecho) resolver([]); } });
      var cats = ['', 'Productos', 'Promociones', 'Anuncios', 'Actividades', 'Clientes'], cat = op.categoria || '';
      var pintarCats = function () { h.el.querySelector('[data-cats]').innerHTML = cats.map(function (c) { return '<button data-c="' + c + '" class="' + (c === cat ? 'activo' : '') + '">' + (c || 'Todas') + '</button>'; }).join(''); };
      var cargar = function () {
        pintarCats();
        h.el.querySelector('[data-lista]').innerHTML = W.cargandoHtml();
        W.api('fotos.listar', { categoria: cat, lim: 90 }).then(function (r) {
          fotos = r.filas;
          h.el.querySelector('[data-lista]').innerHTML = fotos.length ? '<div class="miniaturas">' + fotos.map(function (f) { return '<button class="mini" data-id="' + f.id + '">' + (f.publica ? W.fotoHtml(f, 300, f.nombre) : '<div class="sin-foto small">Privada</div>') + '</button>'; }).join('') + '</div>' : W.vacioHtml('Sin fotos', 'Todavía no hay fotos en esta categoría.');
        }).catch(function (e) { h.el.querySelector('[data-lista]').innerHTML = W.vacioHtml('No se pudo cargar', e.message); });
      };
      h.el.addEventListener('click', function (ev) {
        var c = ev.target.closest('[data-c]'); if (c) { cat = c.dataset.c; cargar(); return; }
        var m = ev.target.closest('.mini'); if (!m) return;
        var id = m.dataset.id, i = elegidas.indexOf(id);
        if (i >= 0) elegidas.splice(i, 1); else { if (!op.varias) elegidas = []; elegidas.push(id); }
        h.el.querySelectorAll('.mini').forEach(function (x) { var k = elegidas.indexOf(x.dataset.id); x.classList.toggle('elegida', k >= 0); var mk = x.querySelector('.marca'); if (mk) mk.remove(); if (k >= 0 && op.varias) x.insertAdjacentHTML('beforeend', '<span class="marca">' + (k + 1) + '</span>'); });
        h.el.querySelector('[data-usar]').disabled = !elegidas.length;
      });
      h.el.querySelector('[data-usar]').onclick = function () { hecho = true; var r = elegidas.map(function (id) { return fotos.filter(function (f) { return f.id === id; })[0]; }); h.cerrar(); resolver(r); };
      cargar();
    });
  }

  /** Volver a encuadrar una foto existente: crea una versión nueva y la sustituye donde se usaba. */
  function reencuadrar(foto, op) {
    op = op || {};
    return W.api('fotos.datos', { id: foto.id, version: 'web' }).then(function (d) {
      return editar(d.dataUrl, { formato: op.formato || '4:5', original: false, titulo: 'Editar encuadre' });
    }).then(function (res) {
      if (!res) return null;
      return subir(res, { categoria: foto.categoria, nombre: (foto.nombre || 'foto') + '-encuadre' }).then(function (nueva) {
        return W.api('fotos.reemplazar', { vieja: foto.id, nueva: nueva.id, archivarVieja: true }).then(function () { return nueva; });
      });
    });
  }

  W.Fotos = { agregar: agregar, editar: editar, subir: subir, biblioteca: biblioteca, reencuadrar: reencuadrar };
})();
