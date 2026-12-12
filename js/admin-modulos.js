/* WhatsHome · panel: catálogo, fotografías, puntos, canjes, sorteos, publicaciones, reportes y configuración. */
(function () {
  'use strict';
  var W = window.WH, A = W.admin, esc = W.esc;
  var err = function (e) { W.avisar(e.message, 'error'); };
  var filtrosHtml = function (op, actual) { return '<div class="filtros">' + op.map(function (o) { return '<button data-f="' + o[0] + '" class="' + (o[0] === actual ? 'activo' : '') + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>'; };
  var activarFiltros = function (cont, fn) { cont.querySelector('.filtros').onclick = function (ev) { var b = ev.target.closest('[data-f]'); if (!b) return; this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('activo', x === b); }); fn(b.dataset.f); }; };
  var ESTADOS_PUB = [['', 'Activos'], ['publicado', 'Publicados'], ['programado', 'Programados'], ['borrador', 'Borradores'], ['pausado', 'En pausa'], ['vencido', 'Vencidos'], ['archivado', 'Archivados']];

  /* ================= CATÁLOGO ================= */
  var cats = null;
  var cargarCats = function () { return W.api('categorias.listar', {}).then(function (c) { cats = c; return c; }); };
  A.vistas.productos = function () {
    A.titulo('Catálogo', '<button class="btn claro chico" data-cats>Categorías</button>');
    document.querySelector('[data-cats]').onclick = gestionarCategorias;
    var estado = '', q = '', cat = '', off = 0, filas = [], t;
    A.vista().innerHTML = '<div class="buscador">' + W.icono('buscar') + '<input type="search" placeholder="Buscar producto"></div><div style="margin-top:10px">' + filtrosHtml(ESTADOS_PUB.filter(function (e) { return e[0] !== 'vencido'; }), '') + '</div><div data-catsel></div><div data-lista></div><div data-mas></div>';
    var lista = A.vista().querySelector('[data-lista]'), mas = A.vista().querySelector('[data-mas]');
    var cargar = function (agregar) {
      if (!agregar) { off = 0; filas = []; lista.innerHTML = W.cargandoHtml(); }
      return W.api('productos.listar', { q: q, estado: estado, categoriaId: cat, off: off, lim: 24 }).then(function (r) {
        filas = filas.concat(r.filas); off += r.filas.length;
        lista.innerHTML = filas.length ? '<div class="productos">' + filas.map(function (p, i) { return tarjetaProducto(p, i, true); }).join('') + '</div>' : W.vacioHtml('Sin productos', 'Toca “Nuevo producto” y toma una foto para empezar.');
        mas.innerHTML = off < r.total ? '<button class="btn claro bloque" style="margin-top:12px">Cargar más</button>' : '';
      });
    };
    cargarCats().then(function (c) {
      var sel = A.vista().querySelector('[data-catsel]');
      if (c.length) { sel.innerHTML = '<select aria-label="Categoría"><option value="">Todas las categorías</option>' + c.map(function (x) { return '<option value="' + x.id + '">' + esc(x.nombre) + '</option>'; }).join('') + '</select>'; sel.querySelector('select').onchange = function () { cat = this.value; cargar(); }; sel.style.marginBottom = '12px'; }
    });
    A.vista().querySelector('input').oninput = function () { q = this.value; clearTimeout(t); t = setTimeout(function () { cargar(); }, 280); };
    activarFiltros(A.vista(), function (f) { estado = f; cargar(); });
    lista.onclick = function (ev) { var b = ev.target.closest('[data-i]'); if (b) A.editarProducto(filas[b.dataset.i]); };
    mas.onclick = function (ev) { if (ev.target.closest('button')) W.ocupado(ev.target.closest('button'), function () { return cargar(true); }); };
    A.fab('Nuevo producto', 'foto', function () { A.editarProducto(null); });
    A.alGuardarProducto = function () { cargar(); };
    return cargar();
  };
  function tarjetaProducto(p, i, admin) {
    return '<button class="prod" data-i="' + i + '"><div class="foto">' + W.fotoHtml(p.fotos[0], 500, p.nombre) + '<div class="marcas">' + (admin ? A.chipEstado(p.estadoVisible) : '') + (p.novedad ? '<span class="chip oscuro">Nuevo</span>' : '') + (p.precio.porcentaje ? '<span class="chip rojo">−' + p.precio.porcentaje + '%</span>' : '') + (p.destacado ? '<span class="chip ambar">★</span>' : '') + '</div></div>' +
      '<div class="info"><span class="nombre">' + esc(p.nombre) + '</span><span class="precio">' + W.dinero(p.precio.final) + (p.precio.ahorro ? '<s>' + W.dinero(p.precio.precio) + '</s>' : '') + '</span><span class="tiny muted">' + W.num(p.puntos) + ' puntos' + (p.categoria ? ' · ' + esc(p.categoria) : '') + '</span></div></button>';
  }
  function gestionarCategorias() {
    var h = W.hoja('Categorías', '<div data-l>' + W.cargandoHtml() + '</div>', { pie: '<button class="btn rojo bloque" data-nueva>Nueva categoría</button>' });
    var pintar = function () { cargarCats().then(function (c) { h.el.querySelector('[data-l]').innerHTML = c.length ? '<div class="lista">' + c.map(function (x) { return '<button class="item" data-id="' + x.id + '"><span class="crece"><b>' + esc(x.nombre) + '</b><br><span class="small muted">' + (x.plantilla.length ? 'Especificaciones: ' + esc(x.plantilla.join(', ')) : 'Sin plantilla de especificaciones') + '</span></span></button>'; }).join('') + '</div>' : W.vacioHtml('Sin categorías', 'Por ejemplo: Ollas, Sartenes, Electrodomésticos.'); }); };
    var editar = function (c) {
      c = c || { plantilla: [] };
      var e = W.hoja(c.id ? 'Editar categoría' : 'Nueva categoría', '<form class="pila">' + A.campo('Nombre', A.input('nombre', c.nombre, 'text', 'required maxlength="60"')) + A.campo('Especificaciones de esta categoría', A.area('plantilla', (c.plantilla || []).join('\n'), 'placeholder="Material\nCapacidad\nDiámetro\nNúmero de piezas"'), 'Una por línea. Aparecerán como campos al crear un producto de esta categoría; cada producto puede agregar otras.') + A.campo('Orden', A.input('orden', c.orden || 0, 'number', 'min="0" step="1"')) + '</form>',
        { pie: (c.id ? '<button class="btn peligro" data-borrar>Eliminar</button>' : '') + '<button class="btn rojo" data-ok>Guardar</button>' });
      e.el.querySelector('[data-ok]').onclick = function () { var d = A.valores(e.el.querySelector('form')); d.id = c.id; d.plantilla = A.lista(d.plantilla); W.ocupado(this, function () { return W.api('categorias.guardar', d).then(function () { e.cerrar(); pintar(); }).catch(err); }); };
      var b = e.el.querySelector('[data-borrar]'); if (b) b.onclick = function () { W.api('categorias.eliminar', { id: c.id }).then(function () { e.cerrar(); pintar(); }).catch(err); };
    };
    h.el.querySelector('[data-nueva]').onclick = function () { editar(null); };
    h.el.querySelector('[data-l]').onclick = function (ev) { var b = ev.target.closest('[data-id]'); if (b) editar(cats.filter(function (x) { return x.id === b.dataset.id; })[0]); };
    pintar();
  }
  A.editarProducto = function (p) {
    p = p || { fotos: [], fotoIds: [], specs: [], caracteristicas: [], variantes: [], etiquetas: [], estado: 'publicado', descTipo: 'ninguno', disponibilidad: 'disponible', puntos: 0, precio: { precio: '' } };
    var fotos = (p.fotos || []).slice();
    (cats ? Promise.resolve(cats) : cargarCats()).then(function () {
      var h = W.hoja(p.id ? 'Editar producto' : 'Nuevo producto', '<form class="pila" autocomplete="off">' +
        '<div class="campo"><span>Fotografías <small style="display:inline">(la primera es la principal)</small></span><div class="miniaturas" data-fotos></div><div class="grid2" style="margin-top:8px"><button type="button" class="btn rojo chico" data-addfoto>' + W.icono('foto') + ' Agregar foto</button><button type="button" class="btn claro chico" data-biblio>Biblioteca</button></div></div>' +
        A.campo('Nombre comercial', A.input('nombre', p.nombre, 'text', 'required maxlength="120"')) +
        '<div class="par">' + A.campo('Categoría', A.select('categoriaId', [['', 'Sin categoría']].concat(cats.map(function (c) { return [c.id, c.nombre]; })), p.categoriaId)) + A.campo('Marca', A.input('marca', p.marca, 'text', 'maxlength="60"')) + '</div>' +
        A.campo('Descripción', A.area('descripcion', p.descripcion, 'maxlength="3000"')) +
        '<div class="par">' + A.campo('Precio normal', A.input('precio', p.precio.precio, 'number', 'inputmode="decimal" step="0.01" min="0" required')) + A.campo('Puntos por unidad', A.input('puntos', p.puntos, 'number', 'inputmode="numeric" step="1" min="0"')) + '</div>' +
        '<div class="tarjeta plana pila-s"><b>Descuento</b><div class="segmentado" data-desc>' + [['ninguno', 'Sin desc.'], ['porcentaje', '%'], ['monto', '− $'], ['precio', 'Precio promo']].map(function (o) { return '<button type="button" data-v="' + o[0] + '" class="' + (p.descTipo === o[0] ? 'activo' : '') + '">' + o[1] + '</button>'; }).join('') + '</div><input type="hidden" name="descTipo" value="' + esc(p.descTipo || 'ninguno') + '">' +
        '<div data-descdet class="pila-s">' + A.campo('Valor del descuento', A.input('descValor', p.descValor || '', 'number', 'inputmode="decimal" step="0.01" min="0"')) + '<div class="par">' + A.campo('Desde (opcional)', '<input type="datetime-local" name="descInicio" value="' + W.aLocal(p.descInicio) + '">') + A.campo('Hasta (opcional)', '<input type="datetime-local" name="descFin" value="' + W.aLocal(p.descFin) + '">') + '</div>' + A.campo('Texto de la promoción', A.input('descTexto', p.descTexto, 'text', 'maxlength="200" placeholder="Precio especial de temporada"')) + '</div>' +
        '<p class="small" data-final></p><p class="tiny muted">Al terminar la fecha, el precio vuelve solo al normal. Las compras anteriores conservan su precio.</p></div>' +
        '<div class="par">' + A.campo('Código / referencia', A.input('codigo', p.codigo, 'text', 'maxlength="40"')) + A.campo('Disponibilidad', A.select('disponibilidad', [['disponible', 'Disponible'], ['pocas', 'Últimas piezas'], ['pedido', 'Sobre pedido'], ['agotado', 'Agotado']], p.disponibilidad)) + '</div>' +
        '<div class="campo"><span>Especificaciones</span><div data-specs class="pila-s"></div><button type="button" class="btn claro chico" style="margin-top:8px" data-addspec>+ Agregar especificación</button></div>' +
        A.campo('Características', A.area('caracteristicas', (p.caracteristicas || []).join('\n'), 'placeholder="Una por línea"')) +
        A.campo('Variantes', A.input('variantes', (p.variantes || []).join(', '), 'text', 'placeholder="Rojo, Negro, 24 cm, 28 cm"'), 'Separadas por comas.') +
        A.campo('Etiquetas', A.input('etiquetas', (p.etiquetas || []).join(', '), 'text', 'placeholder="cocina, acero, regalo"')) +
        '<div class="tarjeta plana">' + A.interruptor('novedad', 'Marcar como novedad', p.novedad) + A.interruptor('destacado', 'Destacar producto', p.destacado) + A.interruptor('oferta', 'Marcar como oferta', p.oferta && p.descTipo === 'ninguno') + '</div>' +
        '<div class="tarjeta plana pila-s"><b>Publicación</b>' + A.select('estado', [['borrador', 'Borrador (no se ve)'], ['publicado', 'Publicado'], ['programado', 'Programar publicación'], ['pausado', 'En pausa'], ['archivado', 'Archivado']], p.estado === 'publicado' && p.publicarEn && new Date(p.publicarEn) > new Date() ? 'programado' : p.estado) +
        '<div data-prog>' + A.campo('Publicar el', '<input type="datetime-local" name="publicarEn" value="' + W.aLocal(p.publicarEn) + '">') + '</div><p class="tiny muted">Los productos publicados aparecen solos en el portal de todos los clientes.</p></div>' +
        (p.id ? '<div class="grid2"><button type="button" class="btn claro" data-acc="finalizado">Finalizar descuento</button><button type="button" class="btn peligro" data-acc="eliminar">Eliminar</button></div>' : '') + '</form>',
        { completa: true, pie: '<button class="btn claro" data-guardar="borrador">Guardar borrador</button><button class="btn rojo" data-guardar="publicar">Guardar</button>' });
      var f = h.el.querySelector('form');
      var pintarFotos = function () {
        h.el.querySelector('[data-fotos]').innerHTML = fotos.map(function (x, i) { return '<div class="mini">' + W.fotoHtml(x, 300, '') + (i === 0 ? '<span class="chip oscuro principal">Principal</span>' : '') + '<span class="marca" data-quitar="' + i + '" role="button" aria-label="Quitar">×</span>' + (i ? '<span class="chip principal" style="left:auto;right:5px;bottom:5px" data-ppal="' + i + '" role="button">★</span>' : '<span class="chip principal" style="left:auto;right:5px;bottom:5px" data-encuadre="0" role="button">Encuadre</span>') + '</div>'; }).join('') || '<p class="small muted" style="grid-column:1/-1">Sin fotos todavía.</p>';
      };
      var specsCont = h.el.querySelector('[data-specs]');
      var filaSpec = function (k, v) { return '<div class="par" data-spec><input type="text" placeholder="Especificación" value="' + esc(k) + '" data-k><input type="text" placeholder="Valor" value="' + esc(v) + '" data-v></div>'; };
      var pintarSpecs = function () {
        var actuales = {}; (p.specs || []).forEach(function (s) { actuales[s.k] = s.v; });
        var cat = cats.filter(function (c) { return c.id === f.categoriaId.value; })[0];
        var llaves = (cat ? cat.plantilla : []).slice();
        Object.keys(actuales).forEach(function (k) { if (llaves.indexOf(k) < 0) llaves.push(k); });
        specsCont.querySelectorAll('[data-spec]').forEach(function (r) { var k = r.querySelector('[data-k]').value.trim(); if (k) { actuales[k] = r.querySelector('[data-v]').value; if (llaves.indexOf(k) < 0) llaves.push(k); } });
        specsCont.innerHTML = llaves.map(function (k) { return filaSpec(k, actuales[k] || ''); }).join('');
      };
      var actualizarDesc = function () {
        var tipo = f.descTipo.value; h.el.querySelector('[data-descdet]').classList.toggle('oculto', tipo === 'ninguno');
        var precio = Number(f.precio.value) || 0, v = Number(f.descValor.value) || 0, final = precio;
        if (tipo === 'porcentaje') final = precio * (1 - Math.min(v, 100) / 100); else if (tipo === 'monto') final = precio - v; else if (tipo === 'precio') final = v;
        h.el.querySelector('[data-final]').innerHTML = tipo === 'ninguno' ? '' : 'Precio final: <b>' + W.dinero(Math.max(0, final)) + '</b>' + (precio ? ' (−' + Math.round((precio - final) / precio * 100) + '%)' : '');
      };
      var actualizarProg = function () { h.el.querySelector('[data-prog]').classList.toggle('oculto', f.estado.value !== 'programado'); };
      pintarFotos(); pintarSpecs(); actualizarDesc(); actualizarProg();
      f.categoriaId.onchange = pintarSpecs; f.precio.oninput = actualizarDesc; f.descValor.oninput = actualizarDesc; f.estado.onchange = actualizarProg;
      h.el.querySelector('[data-desc]').onclick = function (ev) { var b = ev.target.closest('[data-v]'); if (!b) return; f.descTipo.value = b.dataset.v; this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('activo', x === b); }); actualizarDesc(); };
      h.el.querySelector('[data-addspec]').onclick = function () { specsCont.insertAdjacentHTML('beforeend', filaSpec('', '')); specsCont.lastElementChild.querySelector('input').focus(); };
      h.el.querySelector('[data-addfoto]').onclick = function () { W.Fotos.agregar({ categoria: 'Productos', formato: '4:5', nombre: f.nombre.value || 'producto' }).then(function (n) { fotos = fotos.concat(n); pintarFotos(); }); };
      h.el.querySelector('[data-biblio]').onclick = function () { W.Fotos.biblioteca({ categoria: 'Productos', varias: true }).then(function (n) { fotos = fotos.concat(n.filter(function (x) { return !fotos.some(function (y) { return y.id === x.id; }); })); pintarFotos(); }); };
      h.el.querySelector('[data-fotos]').onclick = function (ev) {
        var q = ev.target.closest('[data-quitar]'); if (q) { fotos.splice(Number(q.dataset.quitar), 1); return pintarFotos(); }
        var pp = ev.target.closest('[data-ppal]'); if (pp) { var x = fotos.splice(Number(pp.dataset.ppal), 1)[0]; fotos.unshift(x); return pintarFotos(); }
        if (ev.target.closest('[data-encuadre]')) W.Fotos.reencuadrar(fotos[0], { formato: '4:5' }).then(function (n) { if (n) { fotos[0] = n; pintarFotos(); W.avisar('Encuadre actualizado', 'exito'); } }).catch(err);
      };
      var guardar = function (boton, modo) {
        var d = A.valores(f);
        d.id = p.id; d.fotos = fotos.map(function (x) { return x.id; });
        d.specs = Array.prototype.map.call(specsCont.querySelectorAll('[data-spec]'), function (r) { return { k: r.querySelector('[data-k]').value.trim(), v: r.querySelector('[data-v]').value.trim() }; }).filter(function (s) { return s.k && s.v; });
        d.caracteristicas = A.lista(d.caracteristicas); d.variantes = A.lista(d.variantes); d.etiquetas = A.lista(d.etiquetas);
        if (modo === 'borrador') d.estado = 'borrador';
        if (d.estado === 'publicado') d.publicarEn = d.publicarEn && new Date(d.publicarEn) > new Date() ? '' : d.publicarEn;
        if (!d.nombre) return W.avisar('Escribe el nombre del producto.', 'error');
        if (d.estado === 'publicado' && !fotos.length && !confirm('El producto no tiene fotografía. ¿Publicarlo así?')) return;
        W.ocupado(boton, function () { return W.api('productos.guardar', d).then(function (r) { W.avisar(r.estadoVisible === 'publicado' ? 'Publicado: ya aparece en los portales' : r.estadoVisible === 'programado' ? 'Programado para ' + W.fecha(r.publicarEn, true) : 'Guardado', 'exito'); h.cerrar(); if (A.alGuardarProducto) A.alGuardarProducto(); }).catch(err); });
      };
      h.el.querySelectorAll('[data-guardar]').forEach(function (b) { b.onclick = function () { guardar(b, b.dataset.guardar); }; });
      h.el.querySelectorAll('[data-acc]').forEach(function (b) {
        b.onclick = function () {
          if (b.dataset.acc === 'eliminar') W.confirmar('Eliminar producto', 'Desaparecerá del catálogo y de la tienda. Las compras que ya lo incluyen conservan su nombre y precio.', { peligro: true, boton: 'Eliminar' }).then(function (s) { if (s) W.api('productos.eliminar', { id: p.id }).then(function (r) { W.avisar('Producto eliminado', 'exito'); h.cerrar(); if (A.alGuardarProducto) A.alGuardarProducto(); }).catch(err); });
          else W.api('productos.estado', { id: p.id, estado: 'finalizado' }).then(function () { W.avisar('Descuento finalizado: vuelve al precio normal', 'exito'); h.cerrar(); if (A.alGuardarProducto) A.alGuardarProducto(); }).catch(err);
        };
      });
    });
  };

  /* ================= FOTOGRAFÍAS ================= */
  A.vistas.fotos = function () {
    A.titulo('Fotografías');
    var cat = '', estado = '', off = 0, filas = [];
    A.vista().innerHTML = filtrosHtml([['', 'Todas'], ['Productos', 'Productos'], ['Promociones', 'Promociones'], ['Anuncios', 'Anuncios'], ['Actividades', 'Actividades'], ['Clientes', 'Clientes'], ['archivada', 'Archivadas']], '') + '<p class="tiny muted">Se guardan en tu carpeta privada “WhatsHome” de Google Drive. Solo las versiones optimizadas de productos y publicaciones se comparten por enlace individual para mostrarse en los portales; la carpeta, los originales y las fotos de clientes siguen privados.</p><div data-lista></div><div data-mas></div>';
    var lista = A.vista().querySelector('[data-lista]'), mas = A.vista().querySelector('[data-mas]');
    var cargar = function (agregar) {
      if (!agregar) { off = 0; filas = []; lista.innerHTML = W.cargandoHtml(); }
      return W.api('fotos.listar', { categoria: cat, estado: estado, off: off, lim: 30 }).then(function (r) {
        filas = filas.concat(r.filas); off += r.filas.length;
        lista.innerHTML = filas.length ? '<div class="miniaturas">' + filas.map(function (x, i) { return '<button class="mini" data-i="' + i + '">' + (x.publica ? W.fotoHtml(x, 300, x.nombre) : '<div class="sin-foto small">Privada</div>') + (x.usos ? '<span class="chip verde principal">En uso</span>' : '') + '</button>'; }).join('') + '</div>' : W.vacioHtml('Sin fotos', 'Toca “Agregar fotos” para tomar o subir fotografías.');
        mas.innerHTML = off < r.total ? '<button class="btn claro bloque" style="margin-top:12px">Cargar más</button>' : '';
      });
    };
    activarFiltros(A.vista(), function (f) { if (f === 'archivada') { estado = 'archivada'; cat = ''; } else { estado = ''; cat = f; } cargar(); });
    lista.onclick = function (ev) {
      var b = ev.target.closest('[data-i]'); if (!b) return;
      var x = filas[b.dataset.i];
      W.api('fotos.usos', { id: x.id }).then(function (usos) {
        var h = W.hoja(x.nombre || 'Fotografía', '<div class="pila"><div style="border-radius:14px;overflow:hidden;background:#efe9e5" data-prev>' + (x.publica ? W.fotoHtml(x, 900, x.nombre) : W.cargandoHtml()) + '</div><p class="small muted">' + esc(x.categoria) + ' · ' + x.ancho + '×' + x.alto + ' px · ' + Math.round((x.bytes || 0) / 1024) + ' KB · ' + W.fecha(x.creado, true) + (x.publica ? ' · visible por enlace' : ' · privada') + '</p>' +
          '<div class="tarjeta plana small"><b>Dónde se usa</b><br>' + (usos.length ? usos.map(function (u) { return esc(u.tipo) + ': ' + esc(u.nombre) + (u.activo ? ' (activo)' : ''); }).join('<br>') : 'No se usa en ningún lugar.') + '</div></div>',
          { pie: '<button class="btn claro" data-a="encuadre">Encuadre</button><button class="btn claro" data-a="archivar">' + (x.estado === 'archivada' ? 'Restaurar' : 'Archivar') + '</button><button class="btn peligro" data-a="eliminar">Eliminar</button>' });
        if (!x.publica) W.api('fotos.datos', { id: x.id }).then(function (d) { h.el.querySelector('[data-prev]').innerHTML = '<img src="' + d.dataUrl + '" alt="">'; }).catch(function () {});
        h.pie.onclick = function (ev2) {
          var a = ev2.target.closest('[data-a]'); if (!a) return;
          if (a.dataset.a === 'encuadre') W.Fotos.reencuadrar(x, { formato: x.categoria === 'Productos' ? '4:5' : '16:9' }).then(function (n) { if (n) { W.avisar('Se creó la versión nueva y se reemplazó donde se usaba', 'exito'); h.cerrar(); cargar(); } }).catch(err);
          if (a.dataset.a === 'archivar') W.api('fotos.estado', { id: x.id, estado: x.estado === 'archivada' ? 'activa' : 'archivada' }).then(function () { h.cerrar(); cargar(); }).catch(err);
          if (a.dataset.a === 'eliminar') {
            var borrar = function (forzar) { return W.api('fotos.estado', { id: x.id, estado: 'eliminada', forzar: forzar }); };
            W.confirmar('Eliminar fotografía', usos.length ? 'Esta foto se usa en ' + usos.length + ' lugar(es)' + (usos.some(function (u) { return u.activo; }) ? ', algunos publicados' : '') + '. Se quitará de ellos y los archivos irán a la papelera de Drive (recuperables 30 días).' : 'Los archivos irán a la papelera de Drive (recuperables 30 días).', { peligro: true, boton: 'Eliminar' })
              .then(function (s) { if (s) borrar(true).then(function () { W.avisar('Foto eliminada', 'exito'); h.cerrar(); cargar(); }).catch(err); });
          }
        };
      }).catch(err);
    };
    mas.onclick = function (ev) { if (ev.target.closest('button')) W.ocupado(ev.target.closest('button'), function () { return cargar(true); }); };
    A.fab('Agregar fotos', 'foto', function () { W.Fotos.agregar({ categoria: cat || 'Productos', biblioteca: false }).then(function (n) { if (n.length) cargar(); }); });
    return cargar();
  };

  /* ================= PUNTOS ================= */
  var TIPOS_REGLA = { importe: 'Puntos por importe', producto: 'Puntos por producto o categoría', cantidad: 'Bono por cantidad de piezas', bono: 'Bono por compra', multiplicador: 'Multiplicador temporal' };
  A.vistas.puntos = function () {
    A.titulo('Puntos');
    var tab = 'reglas';
    A.vista().innerHTML = '<div class="segmentado"><button data-t="reglas" class="activo">Reglas</button><button data-t="movimientos">Movimientos</button></div><div data-c style="margin-top:14px"></div>';
    var cont = A.vista().querySelector('[data-c]');
    var pintar = function () {
      cont.innerHTML = W.cargandoHtml();
      if (tab === 'reglas') return W.api('reglas.listar', {}).then(function (r) {
        var ahora = Date.now();
        cont.innerHTML = '<p class="small muted">Además de las reglas, cada producto tiene sus propios puntos por unidad. Las compras ya registradas conservan los puntos que recibieron.</p>' + (r.length ? '<div class="lista">' + r.map(function (x, i) {
          var vig = x.estado === 'activa' && (!x.inicio || new Date(x.inicio) <= ahora) && (!x.fin || new Date(x.fin) > ahora);
          return '<button class="item" data-i="' + i + '"><span class="crece"><b>' + esc(x.nombre) + '</b><br><span class="small muted">' + esc(TIPOS_REGLA[x.tipo]) + (x.fin ? ' · hasta ' + W.fecha(x.fin) : '') + '</span></span>' + A.chipEstado(vig ? 'activa' : x.estado === 'activa' ? 'programado' : 'inactiva') + '</button>';
        }).join('') + '</div>' : W.vacioHtml('Sin reglas', 'Ejemplo: 1 punto por cada $50 de compra.'));
        cont._r = r;
      });
      return W.api('puntos.movimientos', { lim: 80 }).then(function (r) {
        cont.innerHTML = r.filas.length ? '<div class="lista">' + r.filas.map(function (m) { return '<div class="item"><span class="crece"><b>' + esc(m.cliente) + '</b><br><span class="small muted">' + esc(m.concepto) + ' · ' + W.fecha(m.fecha, true) + '</span></span><b style="color:' + (m.puntos < 0 ? 'var(--rojo)' : 'var(--verde)') + '">' + (m.puntos > 0 ? '+' : '') + W.num(m.puntos) + '</b></div>'; }).join('') + '</div>' : W.vacioHtml('Sin movimientos', '');
      });
    };
    A.vista().querySelector('.segmentado').onclick = function (ev) { var b = ev.target.closest('[data-t]'); if (!b) return; tab = b.dataset.t; this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('activo', x === b); }); pintar(); };
    cont.onclick = function (ev) { var b = ev.target.closest('[data-i]'); if (b) editarRegla(cont._r[b.dataset.i]).then(function (x) { if (x) pintar(); }); };
    A.fab('Nueva regla', 'mas2', function () { editarRegla(null).then(function (x) { if (x) pintar(); }); });
    return pintar();
  };
  function editarRegla(r) {
    r = r || { tipo: 'importe', alcance: 'todos', estado: 'activa' };
    return Promise.all([cats ? cats : cargarCats(), W.api('productos.listar', { lim: 100, estado: 'todos' })]).then(function (x) {
      var prods = x[1].filas;
      return new Promise(function (ok) {
        var hecho = false;
        var h = W.hoja(r.id ? 'Editar regla' : 'Nueva regla de puntos', '<form class="pila">' + A.campo('Nombre', A.input('nombre', r.nombre, 'text', 'required maxlength="80" placeholder="Doble puntos en diciembre"')) +
          A.campo('Tipo', A.select('tipo', Object.keys(TIPOS_REGLA).map(function (k) { return [k, TIPOS_REGLA[k]]; }), r.tipo)) +
          '<p class="small muted" data-ayuda></p><div class="par">' + A.campo('Valor', A.input('valor', r.valor, 'number', 'inputmode="decimal" step="0.1" min="0" required')) + '<span data-montoc>' + A.campo('Cada $', A.input('monto', r.monto, 'number', 'inputmode="decimal" step="1" min="1"')) + '</span></div>' +
          '<span data-minc>' + A.campo('Mínimo (pesos o piezas)', A.input('minimo', r.minimo || 0, 'number', 'inputmode="decimal" min="0"')) + '</span>' +
          '<span data-alc>' + A.campo('Aplica a', A.select('alcance', [['todos', 'Todos los productos'], ['categoria', 'Una categoría'], ['producto', 'Un producto']], r.alcance)) +
          '<span data-cat>' + A.campo('Categoría', A.select('refCat', cats.map(function (c) { return [c.id, c.nombre]; }), r.refId)) + '</span><span data-prod>' + A.campo('Producto', A.select('refProd', prods.map(function (p) { return [p.id, p.nombre]; }), r.refId)) + '</span></span>' +
          '<div class="par">' + A.campo('Desde (opcional)', '<input type="datetime-local" name="inicio" value="' + W.aLocal(r.inicio) + '">') + A.campo('Hasta (opcional)', '<input type="datetime-local" name="fin" value="' + W.aLocal(r.fin) + '">') + '</div>' +
          A.interruptor('activa', 'Regla activa', r.estado === 'activa') + '</form>', { completa: true, pie: (r.id ? '<button class="btn peligro" data-borrar>Eliminar</button>' : '') + '<button class="btn rojo" data-ok>Guardar</button>', alCerrar: function () { ok(hecho); } });
        var f = h.el.querySelector('form');
        var ayudas = { importe: 'Valor = puntos que se dan por cada “Cada $” pesos del total. Ej.: 1 punto cada $50.', producto: 'Valor = puntos por unidad para el producto o la categoría elegida (reemplaza los del producto).', cantidad: 'Valor = puntos extra si la compra tiene al menos el mínimo de piezas.', bono: 'Valor = puntos extra por cada compra que llegue al mínimo en pesos.', multiplicador: 'Valor = multiplicador de los puntos por producto. Ej.: 2 = doble puntos.' };
        var act = function () {
          var t = f.tipo.value; h.el.querySelector('[data-ayuda]').textContent = ayudas[t];
          h.el.querySelector('[data-montoc]').classList.toggle('oculto', t !== 'importe'); h.el.querySelector('[data-minc]').classList.toggle('oculto', t !== 'cantidad' && t !== 'bono');
          h.el.querySelector('[data-alc]').classList.toggle('oculto', t !== 'producto' && t !== 'multiplicador');
          h.el.querySelector('[data-cat]').classList.toggle('oculto', f.alcance.value !== 'categoria'); h.el.querySelector('[data-prod]').classList.toggle('oculto', f.alcance.value !== 'producto');
        };
        f.tipo.onchange = act; f.alcance.onchange = act; act();
        h.el.querySelector('[data-ok]').onclick = function () {
          var d = A.valores(f); d.id = r.id; d.estado = d.activa ? 'activa' : 'inactiva';
          if (d.tipo !== 'producto' && d.tipo !== 'multiplicador') d.alcance = 'todos';
          d.refId = d.alcance === 'categoria' ? d.refCat : d.alcance === 'producto' ? d.refProd : '';
          W.ocupado(this, function () { return W.api('reglas.guardar', d).then(function () { hecho = true; W.avisar('Regla guardada', 'exito'); h.cerrar(); }).catch(err); });
        };
        var b = h.el.querySelector('[data-borrar]'); if (b) b.onclick = function () { W.api('reglas.eliminar', { id: r.id }).then(function () { hecho = true; h.cerrar(); }).catch(err); };
      });
    });
  }

  /* ================= CANJES Y BOLETOS ================= */
  A.vistas.canjes = function () {
    A.titulo('Canjes y boletos');
    var estado = 'pendiente';
    A.vista().innerHTML = '<div class="grid2"><button class="btn rojo" data-dar>' + W.icono('boleto') + ' Dar boletos</button><button class="btn claro" data-canjear>' + W.icono('puntos') + ' Canjear puntos</button></div><div style="margin-top:14px">' + filtrosHtml([['pendiente', 'Pendientes'], ['aprobado', 'Aprobados'], ['rechazado', 'Rechazados'], ['', 'Todos']], 'pendiente') + '</div><div data-lista></div>';
    var lista = A.vista().querySelector('[data-lista]');
    var cargar = function () {
      lista.innerHTML = W.cargandoHtml();
      return W.api('canjes.listar', { estado: estado }).then(function (r) {
        lista._r = r;
        lista.innerHTML = r.length ? '<div class="lista">' + r.map(function (x, i) { return '<div class="item" style="flex-wrap:wrap"><span class="crece"><b>' + esc(x.cliente) + '</b> · ' + x.cantidad + ' boleto(s)' + (x.numeros && x.numeros.length ? ' · números <b>' + x.numeros.join(', ') + '</b>' : '') + '<br><span class="small muted">' + esc(x.sorteo) + ' · ' + W.num(x.puntos) + ' pts · ' + W.relativa(x.creado) + (x.estado === 'pendiente' ? ' · saldo ' + W.num(x.saldo) : '') + '</span></span>' + A.chipEstado(x.estado) + (x.estado === 'pendiente' ? '<span class="grid2" style="width:100%;margin-top:8px"><button class="btn peligro chico" data-no="' + i + '">Rechazar</button><button class="btn verde chico" data-si="' + i + '">Aprobar</button></span>' : '') + '</div>'; }).join('') + '</div>' : W.vacioHtml(estado === 'pendiente' ? 'No hay solicitudes pendientes' : 'Sin registros', 'Las solicitudes llegan desde el portal de los clientes cuando el sorteo usa “aprobación”.');
      });
    };
    activarFiltros(A.vista(), function (f) { estado = f; cargar(); });
    A.vista().onclick = function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-dar')) return A.darBoletos(null).then(function (x) { if (x) cargar(); });
      if (b.hasAttribute('data-canjear')) return A.elegirCliente().then(function (c) { if (c) A.darBoletos(c, true).then(function (x) { if (x) cargar(); }); });
      var i = b.dataset.si != null ? b.dataset.si : b.dataset.no; if (i == null) return;
      var x = lista._r[i], aprobar = b.dataset.si != null;
      W.ocupado(b, function () { return W.api('canjes.resolver', { id: x.id, aprobar: aprobar }).then(function (r) { W.avisar(aprobar ? 'Aprobado. Boletos: ' + r.numeros.join(', ') : 'Solicitud rechazada', 'exito', 4500); cargar(); }).catch(err); });
    };
    return cargar();
  };
  /** Dar boletos (manual/promoción) o canjear puntos de un cliente. */
  A.darBoletos = function (cliente, canje) {
    return W.api('sorteos.listar', { estado: 'publicado' }).then(function (sorteos) {
      return new Promise(function (ok) {
        if (!sorteos.length) { W.avisar('No hay sorteos publicados.', 'error'); return ok(false); }
        var hecho = false;
        var h = W.hoja(canje ? 'Canjear puntos por boletos' : 'Dar boletos', '<form class="pila">' +
          '<button type="button" class="tarjeta plana fila" style="width:100%;text-align:left" data-cli>' + (cliente ? '<b class="crece">' + esc(cliente.nombre) + '</b><span class="small">' + W.num(cliente.saldo) + ' pts</span>' : '<b class="crece">Elegir cliente</b>') + '</button>' +
          A.campo('Sorteo', A.select('sorteoId', sorteos.map(function (s) { return [s.id, s.titulo + (s.costoPuntos ? ' · ' + s.costoPuntos + ' pts c/u' : '')]; }))) +
          A.campo('Cantidad de boletos', A.input('cantidad', 1, 'number', 'inputmode="numeric" min="1" step="1"')) +
          '<button type="button" class="btn claro bloque" data-nums>' + W.icono('boleto') + ' Elegir números en el tablero</button><p class="small" data-elegidos></p>' +
          (canje ? '<p class="small" data-costo></p>' : A.campo('Tipo', A.select('origen', [['manual', 'Otorgado manualmente'], ['promocion', 'Promocional']])) + A.campo('Motivo', A.input('motivo', '', 'text', 'maxlength="200" placeholder="Cumpleaños, dinámica, cortesía…"'))) + '</form>',
          { pie: '<button class="btn rojo bloque" data-ok>' + (canje ? 'Canjear' : 'Asignar boletos') + '</button>', alCerrar: function () { ok(hecho); } });
        var f = h.el.querySelector('form');
        var costo = function () { var c = h.el.querySelector('[data-costo]'); if (!c) return; var s = sorteos.filter(function (x) { return x.id === f.sorteoId.value; })[0]; c.innerHTML = s.costoPuntos ? 'Costo: <b>' + W.num(s.costoPuntos * (Number(f.cantidad.value) || 0)) + '</b> puntos' + (cliente ? ' · saldo ' + W.num(cliente.saldo) : '') : 'Este sorteo no permite canjear puntos.'; };
        var numeros = null;
        var pintarNums = function () { h.el.querySelector('[data-elegidos]').innerHTML = numeros ? 'Números elegidos: <b>' + numeros.join(', ') + '</b>' : 'Si no eliges, el sistema asigna números libres al azar.'; };
        f.sorteoId.onchange = function () { numeros = null; pintarNums(); costo(); }; f.cantidad.oninput = function () { numeros = null; pintarNums(); costo(); }; costo(); pintarNums();
        h.el.querySelector('[data-nums]').onclick = function () {
          var cant = Math.max(1, Number(f.cantidad.value) || 1), sx = sorteos.filter(function (x) { return x.id === f.sorteoId.value; })[0];
          A.elegirNumeros(sx.id, cant, 'Elige ' + cant + ' número' + (cant > 1 ? 's' : '')).then(function (n) { if (n) { numeros = n.map(function (k) { return W.numeroTxt(k, String(sx.totalBoletos).length); }); f.cantidad.value = n.length; pintarNums(); costo(); } });
        };
        h.el.querySelector('[data-cli]').onclick = function () { A.elegirCliente().then(function (c) { if (c) { cliente = c; h.el.querySelector('[data-cli]').innerHTML = '<b class="crece">' + esc(c.nombre) + '</b><span class="small">' + W.num(c.saldo) + ' pts</span>'; costo(); } }); };
        h.el.querySelector('[data-ok]').onclick = function () {
          if (!cliente) return W.avisar('Elige un cliente.', 'error');
          var d = A.valores(f); d.clienteId = cliente.id; if (numeros) d.numeros = numeros;
          W.ocupado(this, function () { return W.api(canje ? 'canjes.crear' : 'boletos.asignar', d).then(function (r) { hecho = true; W.avisar('Boletos: ' + r.numeros.join(', '), 'exito', 6000); h.cerrar(); }).catch(err); });
        };
      });
    });
  };

  /* ================= SORTEOS ================= */
  A.vistas.sorteos = function () {
    A.titulo('Sorteos');
    A.vista().innerHTML = W.cargandoHtml();
    var cargar = function () {
      return W.api('sorteos.listar', {}).then(function (r) {
        A.vista().innerHTML = '<button class="btn rojo bloque" style="margin-bottom:14px;min-height:56px" data-nuevo-sorteo>' + W.icono('mas2') + ' Nueva rifa / sorteo</button>' + (r.length ? r.map(function (s, i) {
          var porcentaje = s.totalBoletos ? Math.round(s.asignados / s.totalBoletos * 100) : 0;
          return '<button class="tarjeta" style="width:100%;border:0;text-align:left;margin-bottom:12px;display:block" data-i="' + i + '"><div class="fila sep"><h3>' + esc(s.titulo) + '</h3>' + A.chipEstado(s.estado) + '</div>' +
            '<p class="small muted" style="margin:4px 0 8px">' + W.fecha(s.fechaSorteo, true) + ' · ' + esc(s.premios.join(', ')) + '</p><div class="barra"><i style="width:' + porcentaje + '%"></i></div><p class="tiny muted" style="margin:6px 0 0">' + W.num(s.asignados) + ' de ' + W.num(s.totalBoletos) + ' boletos · ' + s.participantes + ' participantes' + (s.costoPuntos ? ' · ' + s.costoPuntos + ' pts por boleto' : '') + '</p>' +
            (s.estado === 'publicado' || s.estado === 'pausado' ? W.cuentaHtml(s.fechaSorteo) : '') + (s.resultado ? '<p class="small" style="margin:10px 0 0">🏆 ' + s.resultado.ganadores.map(function (g) { return esc(g.premio) + ': <b>' + esc(g.numero) + '</b> ' + esc(g.nombre); }).join(' · ') + '</p>' : '') + '</button>';
        }).join('') : W.vacioHtml('Sin sorteos', 'Toca “Nueva rifa / sorteo” para crear el primero.'));
        A.vista().onclick = function (ev) { if (ev.target.closest('[data-nuevo-sorteo]')) return editarSorteo(null, cargar); var b = ev.target.closest('[data-i]'); if (b && r[b.dataset.i]) detalleSorteo(r[b.dataset.i], cargar); };
      });
    };
    A.fab('Nuevo sorteo', 'mas2', function () { editarSorteo(null, cargar); });
    return cargar();
  };
  A.editarSorteo = function (s, alGuardar) { editarSorteo(s, alGuardar); };
  function editarSorteo(s, alGuardar) {
    s = s || { premios: [], canjeModo: 'aprobacion', totalBoletos: 500, costoPuntos: 100 };
    var foto = s.foto || null;
    var h = W.hoja(s.id ? 'Editar sorteo' : 'Nuevo sorteo', '<form class="pila">' + A.campo('Nombre del sorteo', A.input('titulo', s.titulo, 'text', 'required maxlength="120"')) +
      '<div class="campo"><span>Imagen (opcional)</span><div data-foto>' + (foto ? '<div style="border-radius:12px;overflow:hidden;aspect-ratio:16/9">' + W.fotoHtml(foto, 700, '') + '</div>' : '') + '</div><button type="button" class="btn claro chico" style="margin-top:6px" data-addfoto>' + (foto ? 'Cambiar imagen' : 'Agregar imagen') + '</button></div>' +
      A.campo('Descripción y reglas', A.area('descripcion', s.descripcion, 'maxlength="3000"')) + A.campo('Premios', A.area('premios', (s.premios || []).join('\n'), 'placeholder="Un premio por línea, en orden: 1er lugar, 2do lugar…" required'), 'Se elige un ganador por cada premio.') +
      '<div class="par">' + A.campo('Total de boletos', A.input('totalBoletos', s.totalBoletos, 'number', 'inputmode="numeric" min="1" max="100000" step="1"')) + A.campo('Máximo por cliente', A.input('maxPorCliente', s.maxPorCliente || 0, 'number', 'inputmode="numeric" min="0" step="1"'), '0 = sin límite') + '</div>' +
      A.campo('Fecha y hora del sorteo', '<input type="datetime-local" name="fechaSorteo" required value="' + W.aLocal(s.fechaSorteo) + '">') +
      '<div class="tarjeta plana pila-s"><b>Canje de puntos</b>' + A.select('canjeModo', [['aprobacion', 'El cliente solicita y yo apruebo'], ['automatico', 'Canje automático desde el portal'], ['ninguno', 'Sin canje de puntos']], s.canjeModo) + A.campo('Puntos por boleto', A.input('costoPuntos', s.costoPuntos, 'number', 'inputmode="numeric" min="0" step="1"')) + '</div>' +
      '<div class="tarjeta plana pila-s"><b>Boletos por compra (opcional)</b><div class="par">' + A.campo('Por cada $', A.input('boletosCompraMonto', s.boletosCompraMonto || 0, 'number', 'inputmode="decimal" min="0"')) + A.campo('Boletos', A.input('boletosCompraCantidad', s.boletosCompraCantidad || 0, 'number', 'inputmode="numeric" min="0" step="1"')) + '</div><p class="tiny muted">Ej.: por cada $1,000 de compra, 1 boleto. Deja 0 para no dar boletos por compra.</p></div></form>',
      { completa: true, pie: '<button class="btn rojo bloque" data-ok>Guardar</button>' });
    var f = h.el.querySelector('form');
    h.el.querySelector('[data-addfoto]').onclick = function () { W.Fotos.agregar({ categoria: 'Promociones', formato: '16:9', varias: false, nombre: f.titulo.value || 'sorteo' }).then(function (n) { if (n[0]) { foto = n[0]; h.el.querySelector('[data-foto]').innerHTML = '<div style="border-radius:12px;overflow:hidden;aspect-ratio:16/9">' + W.fotoHtml(foto, 700, '') + '</div>'; } }); };
    h.el.querySelector('[data-ok]').onclick = function () {
      var d = A.valores(f); d.id = s.id; d.premios = A.lista(d.premios.replace(/,/g, '，')).map(function (x) { return x.replace(/，/g, ','); }); d.fotoId = foto ? foto.id : '';
      W.ocupado(this, function () { return W.api('sorteos.guardar', d).then(function () { W.avisar(s.id ? 'Sorteo actualizado' : 'Sorteo creado como borrador. Publícalo cuando esté listo.', 'exito', 4500); h.cerrar(); alGuardar(); }).catch(err); });
    };
  }
  function detalleSorteo(s, recargar) {
    var llego = new Date(s.fechaSorteo) <= new Date(W.ahora());
    var botones = [];
    if (!s.resultado) {
      if (s.estado === 'borrador' || s.estado === 'pausado') botones.push(['publicado', 'Publicar', 'verde']);
      if (s.estado === 'publicado') botones.push(['pausado', 'Pausar', 'claro']);
      if (s.estado === 'publicado' || s.estado === 'pausado') botones.push(['cerrado', 'Cerrar participación', 'claro']);
      if (s.estado !== 'cancelado') botones.push(['cancelado', 'Cancelar sorteo', 'peligro']);
    }
    var h = W.hoja(s.titulo, '<div class="pila"><div class="fila sep">' + A.chipEstado(s.estado) + '<span class="small muted">' + W.fecha(s.fechaSorteo, true) + '</span></div>' +
      (s.estado === 'publicado' || s.estado === 'pausado' ? '<div class="tarjeta oscura">' + W.cuentaHtml(s.fechaSorteo) + '</div>' : '') +
      '<div class="kpis"><div class="kpi"><b>' + W.num(s.asignados) + '</b><span>Boletos asignados</span></div><div class="kpi"><b>' + W.num(s.disponibles) + '</b><span>Disponibles</span></div><div class="kpi"><b>' + s.participantes + '</b><span>Participantes</span></div><div class="kpi"><b>' + (s.costoPuntos || '—') + '</b><span>Pts por boleto</span></div></div>' +
      (s.resultado ? '<div class="tarjeta"><b>Resultado oficial</b>' + s.resultado.ganadores.map(function (g) { return '<p class="small">' + esc(g.premio) + ': boleto <b>' + esc(g.numero) + '</b> · ' + esc(g.nombre) + '</p>'; }).join('') + '<p class="tiny muted">' + W.fecha(s.resultado.fecha, true) + ' · ' + s.resultado.participantes + ' boletos participaron · ' + esc(s.resultado.metodo) + '</p></div>' : '') +
      (!s.resultado && ['publicado', 'cerrado', 'pausado'].indexOf(s.estado) >= 0 ? (llego ? '<button class="btn rojo bloque" data-sortear>' + W.icono('sorteo') + ' Realizar sorteo oficial</button>' : '<p class="small muted centro">El botón para realizar el sorteo aparece cuando llegue la fecha y hora.</p>') : '') +
      '<div class="grid2">' + botones.map(function (b) { return '<button class="btn ' + b[2] + '" data-estado="' + b[0] + '">' + b[1] + '</button>'; }).join('') + (s.resultado ? '' : '<button class="btn claro" data-editar>Editar</button>') + '<button class="btn claro" data-part>Participantes</button></div>' + (s.resultado ? '' : '<button class="btn rojo bloque" data-tablero>' + W.icono('boleto') + ' Tablero de números</button>') + '<button class="btn peligro bloque" data-eliminar>' + W.icono('basura') + ' Eliminar sorteo</button><div data-lista></div></div>', { completa: true });
    h.el.onclick = function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-editar')) { h.cerrar(); return editarSorteo(s, recargar); }
      if (b.hasAttribute("data-tablero")) { h.cerrar(); A.tablero(s); return; }
      if (b.hasAttribute('data-eliminar')) {
        return W.confirmar('Eliminar «' + s.titulo + '»', s.resultado ? 'El sorteo desaparecerá de tu lista y de los portales. El resultado queda guardado en la auditoría.' : 'El sorteo desaparecerá de tu lista y de los portales. ' + (s.asignados ? 'Sus ' + s.asignados + ' boletos se cancelarán y los puntos canjeados se devolverán a cada cliente.' : 'No tiene boletos asignados.'), { peligro: true, boton: 'Eliminar sorteo' }).then(function (ok) {
          if (ok) W.api('sorteos.eliminar', { id: s.id }).then(function (r) { W.avisar('Sorteo eliminado' + (r.puntosReintegrados ? ': se devolvieron ' + W.num(r.puntosReintegrados) + ' puntos' : ''), 'exito'); h.cerrar(); recargar(); }).catch(err);
        });
      }
      if (b.hasAttribute('data-part')) {
        var l = h.el.querySelector('[data-lista]'); l.innerHTML = W.cargandoHtml();
        return W.api('sorteos.participantes', { id: s.id }).then(function (p) { l.innerHTML = p.length ? '<div class="lista">' + p.map(function (x) { return '<div class="item" style="display:block"><b>' + esc(x.nombre) + '</b> <span class="small muted">' + x.boletos.filter(function (b2) { return b2.estado === 'activo'; }).length + ' activos</span><div class="boletos" style="margin-top:6px">' + x.boletos.map(function (b2) { return '<span class="boleto ' + (b2.estado !== 'activo' ? 'cancelado' : '') + (b2.ganador ? ' ganador' : '') + '">' + esc(b2.numero) + '</span>'; }).join('') + '</div></div>'; }).join('') + '</div>' : W.vacioHtml('Sin participantes', ''); }).catch(err);
      }
      if (b.dataset.estado) {
        var e = b.dataset.estado;
        var textos = { publicado: 'El sorteo aparecerá en el portal de todos los clientes con su cuenta regresiva.', pausado: 'Los clientes lo seguirán viendo, pero no podrán canjear boletos.', cerrado: 'Ya no se asignarán más boletos. Podrás realizar el sorteo al llegar la fecha.', cancelado: 'Se cancelarán todos los boletos y se devolverán los puntos canjeados. No se puede deshacer.' };
        return W.confirmar(b.textContent, textos[e], e === 'cancelado' ? { campo: 'Motivo', peligro: true, boton: 'Cancelar sorteo' } : { boton: b.textContent }).then(function (ok) {
          if (ok) W.api('sorteos.estado', { id: s.id, estado: e, motivo: typeof ok === 'string' ? ok : '' }).then(function (r) { W.avisar('Listo' + (r.puntosReintegrados ? ': se devolvieron ' + r.puntosReintegrados + ' puntos' : ''), 'exito'); h.cerrar(); recargar(); }).catch(err);
        });
      }
      if (b.hasAttribute('data-sortear')) {
        W.confirmar('Realizar sorteo oficial', 'El servidor elegirá ' + s.premios.length + ' ganador(es) entre los ' + s.asignados + ' boletos activos. El resultado es definitivo y queda en la auditoría.', { boton: 'Realizar sorteo' }).then(function (ok) {
          if (!ok) return;
          maquina(s).then(function () { recargar(); });
          h.cerrar();
        });
      }
    };
  }
  /** Animación de la máquina. El resultado SIEMPRE viene del servidor; la animación solo lo presenta. */
  function maquina(s) {
    var h = W.hoja('Sorteo: ' + s.titulo, '<div class="centro"><div class="maquina" data-m></div><p data-estado class="small muted">El servidor está eligiendo al ganador…</p><div data-res></div></div>');
    var m = h.el.querySelector('[data-m]'), bolas = [];
    for (var i = 0; i < 18; i++) { var b = document.createElement('div'); b.className = 'bola'; b.textContent = Math.floor(Math.random() * s.totalBoletos) + 1; m.appendChild(b); bolas.push(b); }
    var mover = setInterval(function () { bolas.forEach(function (b) { b.style.transform = 'translate(' + (20 + Math.random() * 160) + 'px,' + (20 + Math.random() * 160) + 'px)'; }); }, 320);
    var inicio = Date.now();
    return W.api('sorteos.realizar', { id: s.id }).then(function (r) {
      return new Promise(function (ok) { setTimeout(ok, Math.max(0, 2600 - (Date.now() - inicio))); }).then(function () {
        clearInterval(mover);
        h.el.querySelector('[data-estado]').textContent = r.yaRealizado ? 'Este sorteo ya se había realizado. Resultado oficial:' : 'Resultado oficial';
        h.el.querySelector('[data-res]').innerHTML = r.resultado.ganadores.map(function (g) { return '<div class="tarjeta" style="margin-top:10px"><p class="small muted" style="margin:0">' + esc(g.premio) + '</p><div class="ganadora">' + esc(g.numero) + '</div><b>' + esc(g.nombre) + '</b></div>'; }).join('');
      });
    }).catch(function (e) { clearInterval(mover); h.el.querySelector('[data-estado]').textContent = e.message; });
  }

  /* ================= PROMOCIONES, ANUNCIOS Y ACTIVIDADES ================= */
  var PUB = {
    promociones: { titulo: 'Promociones', uno: 'promoción', carpeta: 'Promociones', formato: '16:9', icono: 'promo' },
    anuncios: { titulo: 'Anuncios', uno: 'anuncio', carpeta: 'Anuncios', formato: '16:9', icono: 'anuncio' },
    actividades: { titulo: 'Actividades', uno: 'actividad', carpeta: 'Actividades', formato: '16:9', icono: 'actividad' }
  };
  Object.keys(PUB).forEach(function (tabla) {
    A.vistas[tabla] = function () {
      var c = PUB[tabla], estado = '';
      A.titulo(c.titulo);
      A.vista().innerHTML = filtrosHtml(ESTADOS_PUB, '') + '<div data-lista></div>';
      var lista = A.vista().querySelector('[data-lista]');
      var cargar = function () {
        lista.innerHTML = W.cargandoHtml();
        return W.api(tabla + '.listar', { estado: estado }).then(function (r) {
          lista._r = r;
          lista.innerHTML = r.length ? r.map(function (x, i) {
            return '<button class="tarjeta" style="width:100%;border:0;text-align:left;margin-bottom:12px;display:block;padding:0;overflow:hidden" data-i="' + i + '">' + (x.foto ? '<div style="aspect-ratio:16/9;background:#efe9e5">' + W.fotoHtml(x.foto, 700, x.titulo) + '</div>' : '') +
              '<div style="padding:14px"><div class="fila sep"><h3 class="crece">' + esc(x.titulo) + '</h3>' + A.chipEstado(x.estadoVisible) + '</div><p class="small muted" style="margin:4px 0 0">' +
              (tabla === 'anuncios' ? (x.prioridad === 'alta' ? '⚠️ Prioridad alta · ' : '') + x.lecturas + ' lectura(s)' : tabla === 'actividades' ? x.participantes + ' participante(s) · ' + x.puntos + ' pts' : (x.puntosExtra ? '+' + x.puntosExtra + ' pts por pieza · ' : '') + x.productosInfo.length + ' producto(s)') +
              (x.publico === 'segmentos' ? ' · Solo: ' + esc(x.segmentos.join(', ')) : '') + (x.fin ? ' · hasta ' + W.fecha(x.fin) : '') + (x.estadoVisible === 'programado' ? ' · sale ' + W.fecha(x.publicarEn, true) : '') + '</p></div></button>';
          }).join('') : W.vacioHtml('Sin ' + c.titulo.toLowerCase(), 'Crea una con el botón de abajo. Al publicarla aparece sola en todos los portales.');
        });
      };
      activarFiltros(A.vista(), function (f) { estado = f; cargar(); });
      lista.onclick = function (ev) { var b = ev.target.closest('[data-i]'); if (b) A.editarPublicacion(tabla, lista._r[b.dataset.i], cargar); };
      A.fab('Nueva ' + (tabla === 'anuncios' ? 'publicación' : c.uno), c.icono, function () { A.editarPublicacion(tabla, null, cargar); });
      return cargar();
    };
  });
  A.editarPublicacion = function (tabla, x, alGuardar) {
    var c = PUB[tabla]; x = x || { estado: 'publicado', publico: 'todos', segmentos: [], productos: [], prioridad: 'normal', descTipo: 'ninguno' };
    alGuardar = alGuardar || function () { if (location.hash.indexOf(tabla) >= 0) A.recargar(); };
    var foto = x.foto || null, productos = (x.productosInfo || []).slice(), segs = A.ajustes.segmentos || [];
    var h = W.hoja((x.id ? 'Editar ' : 'Nueva ') + c.uno, '<form class="pila">' +
      '<div class="campo"><span>Imagen' + (tabla === 'promociones' ? '' : ' (opcional)') + '</span><div data-foto></div><div class="grid2" style="margin-top:6px"><button type="button" class="btn rojo chico" data-addfoto>' + W.icono('foto') + ' Tomar / subir</button><button type="button" class="btn claro chico" data-quitarfoto>Quitar imagen</button></div></div>' +
      A.campo('Título', A.input('titulo', x.titulo, 'text', 'required maxlength="140"')) +
      (tabla === 'anuncios' ? A.campo('Texto', A.area('texto', x.texto, 'required maxlength="5000"')) + A.campo('Prioridad', A.select('prioridad', [['alta', 'Alta (se destaca)'], ['normal', 'Normal'], ['baja', 'Baja']], x.prioridad)) : A.campo('Descripción', A.area('descripcion', x.descripcion, 'maxlength="3000"'))) +
      (tabla === 'promociones' ? '<div class="campo"><span>Productos relacionados</span><div data-prods class="pila-s"></div><button type="button" class="btn claro chico" style="margin-top:6px" data-addprod>+ Agregar producto</button></div>' +
        '<div class="par">' + A.campo('Precio normal', A.input('precioNormal', x.precioNormal || '', 'number', 'inputmode="decimal" min="0" step="0.01"')) + A.campo('Precio promoción', A.input('precioPromo', x.precioPromo || '', 'number', 'inputmode="decimal" min="0" step="0.01"')) + '</div>' +
        '<div class="par">' + A.campo('Descuento', A.select('descTipo', [['ninguno', 'Sin descuento'], ['porcentaje', 'Porcentaje'], ['monto', 'Monto fijo']], x.descTipo)) + A.campo('Valor', A.input('descValor', x.descValor || '', 'number', 'inputmode="decimal" min="0"')) + '</div>' +
        A.campo('Puntos adicionales por pieza', A.input('puntosExtra', x.puntosExtra || 0, 'number', 'inputmode="numeric" min="0" step="1"'), 'Se suman solos al registrar compras de los productos relacionados mientras la promoción esté vigente.') +
        A.campo('Requisitos', A.area('requisitos', x.requisitos, 'maxlength="1000" placeholder="Válido en compras de contado…"')) : '') +
      (tabla === 'actividades' ? '<div class="par">' + A.campo('Puntos que otorga', A.input('puntos', x.puntos || 0, 'number', 'inputmode="numeric" min="0" step="1"')) + A.campo('Cupo (0 = libre)', A.input('cupo', x.cupo || 0, 'number', 'inputmode="numeric" min="0" step="1"')) + '</div>' : '') +
      '<div class="par">' + A.campo(tabla === 'actividades' ? 'Fecha' : 'Vigente desde', '<input type="datetime-local" name="inicio" value="' + W.aLocal(x.inicio) + '">') + A.campo('Vigente hasta', '<input type="datetime-local" name="fin" value="' + W.aLocal(x.fin) + '">') + '</div>' +
      (tabla !== 'actividades' ? '<div class="campo"><span>¿Quién lo ve?</span>' + A.select('publico', [['todos', 'Todos los clientes'], ['segmentos', 'Solo algunos segmentos']], x.publico) + '<div data-segs class="fila envolver" style="margin-top:8px">' + (segs.length ? segs.map(function (s) { return '<label class="chip"><input type="checkbox" data-seg value="' + esc(s) + '"' + ((x.segmentos || []).indexOf(s) >= 0 ? ' checked' : '') + '> ' + esc(s) + '</label>'; }).join('') : '<span class="small muted">Crea segmentos en Configuración.</span>') + '</div></div>' : '') +
      '<div class="tarjeta plana pila-s"><b>Publicación</b>' + A.select('estado', [['borrador', 'Borrador'], ['publicado', 'Publicado'], ['programado', 'Programar'], ['pausado', 'En pausa'], ['finalizado', 'Finalizado'], ['archivado', 'Archivado']], x.estadoVisible === 'programado' ? 'programado' : x.estado) + '<div data-prog>' + A.campo('Publicar el', '<input type="datetime-local" name="publicarEn" value="' + W.aLocal(x.publicarEn) + '">') + '</div><p class="tiny muted">Lo publicado aparece automáticamente en los portales existentes y en los de clientes nuevos, sin reenviar enlaces. No se envía notificación al teléfono.</p></div>' +
      (tabla === 'actividades' && x.id ? '<button type="button" class="btn claro bloque" data-part>Participantes</button><div data-plist></div>' : '') +
      (x.id ? '<button type="button" class="btn peligro bloque" data-eliminar>Eliminar</button>' : '') + '</form>',
      { completa: true, pie: '<button class="btn claro" data-g="borrador">Guardar borrador</button><button class="btn rojo" data-g="publicar">Guardar</button>' });
    var f = h.el.querySelector('form');
    var pintarFoto = function () { h.el.querySelector('[data-foto]').innerHTML = foto ? '<div style="border-radius:12px;overflow:hidden;aspect-ratio:16/9;background:#efe9e5">' + W.fotoHtml(foto, 800, '') + '</div>' : '<p class="small muted">Sin imagen.</p>'; h.el.querySelector('[data-quitarfoto]').classList.toggle('oculto', !foto); };
    var pintarProds = function () { var p = h.el.querySelector('[data-prods]'); if (p) p.innerHTML = productos.map(function (q, i) { return '<div class="fila tarjeta plana" style="padding:8px 10px"><span class="crece small"><b>' + esc(q.nombre) + '</b> · ' + W.dinero(q.precio.final) + '</span><button type="button" class="btn claro chico" data-qp="' + i + '">Quitar</button></div>'; }).join(''); };
    var actProg = function () { h.el.querySelector('[data-prog]').classList.toggle('oculto', f.estado.value !== 'programado'); if (f.publico) h.el.querySelector('[data-segs]').classList.toggle('oculto', f.publico.value !== 'segmentos'); };
    pintarFoto(); pintarProds(); actProg();
    f.estado.onchange = actProg; if (f.publico) f.publico.onchange = actProg;
    h.el.querySelector('[data-addfoto]').onclick = function () { W.Fotos.agregar({ categoria: c.carpeta, formato: c.formato, varias: false, nombre: f.titulo.value || c.uno }).then(function (n) { if (n[0]) { foto = n[0]; pintarFoto(); } }); };
    h.el.querySelector('[data-quitarfoto]').onclick = function () { foto = null; pintarFoto(); };
    f.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-addprod')) A.elegirProducto().then(function (p) { if (p && !productos.some(function (q) { return q.id === p.id; })) { productos.push(p); pintarProds(); if (!f.precioNormal.value) f.precioNormal.value = p.precio.precio; } });
      if (b.dataset.qp != null) { productos.splice(Number(b.dataset.qp), 1); pintarProds(); }
      if (b.hasAttribute('data-eliminar')) W.confirmar('Eliminar ' + c.uno, 'Dejará de verse en los portales.', { peligro: true, boton: 'Eliminar' }).then(function (s) { if (s) W.api(tabla + '.eliminar', { id: x.id }).then(function (r) { W.avisar('Eliminado', 'exito'); h.cerrar(); alGuardar(); }).catch(err); });
      if (b.hasAttribute('data-part')) {
        var pl = h.el.querySelector('[data-plist]'); pl.innerHTML = W.cargandoHtml();
        W.api('actividades.participantes', { id: x.id }).then(function (p) {
          pl.innerHTML = '<div class="lista">' + (p.length ? p.map(function (q) { return '<div class="item"><span class="crece"><b>' + esc(q.nombre) + '</b><br><span class="small muted">' + W.fecha(q.fecha, true) + ' · +' + q.puntos + ' pts</span></span>' + (q.estado === 'registrada' ? '<button type="button" class="btn peligro chico" data-cp="' + q.id + '">Quitar</button>' : A.chipEstado('cancelada')) + '</div>'; }).join('') : '<div class="item small muted">Nadie registrado.</div>') + '</div><button type="button" class="btn rojo bloque" style="margin-top:8px" data-reg>+ Registrar participante</button>';
        }).catch(err);
      }
      if (b.dataset.cp) W.confirmar('Quitar participación', 'Se descontarán los puntos que otorgó.', { peligro: true }).then(function (s) { if (s) W.api('actividades.cancelarParticipacion', { id: b.dataset.cp }).then(function () { W.avisar('Participación cancelada', 'exito'); h.el.querySelector('[data-part]').click(); }).catch(err); });
      if (b.hasAttribute('data-reg')) A.elegirCliente().then(function (cl) { if (cl) W.api('actividades.participar', { actividadId: x.id, clienteId: cl.id }).then(function (r) { W.avisar(cl.nombre + ' registrada' + (r.puntos ? ': +' + r.puntos + ' pts' : ''), 'exito'); h.el.querySelector('[data-part]').click(); }).catch(err); });
    });
    h.pie.onclick = function (ev) {
      var b = ev.target.closest('[data-g]'); if (!b) return;
      var d = A.valores(f); d.id = x.id; d.fotoId = foto ? foto.id : ''; d.productos = productos.map(function (q) { return q.id; });
      d.segmentos = Array.prototype.map.call(f.querySelectorAll('[data-seg]:checked'), function (s) { return s.value; });
      if (b.dataset.g === 'borrador') d.estado = 'borrador';
      if (!d.titulo) return W.avisar('Escribe el título.', 'error');
      if (tabla === 'promociones' && !foto && d.estado !== 'borrador' && !confirm('La promoción no tiene imagen. ¿Publicarla así?')) return;
      W.ocupado(b, function () { return W.api(tabla + '.guardar', d).then(function (r) { W.avisar(r.estadoVisible === 'publicado' ? 'Publicado: ya se ve en todos los portales' : r.estadoVisible === 'programado' ? 'Programado para ' + W.fecha(r.publicarEn, true) : 'Guardado', 'exito'); h.cerrar(); alGuardar(); }).catch(err); });
    };
  };
  A.registrarActividad = function (cliente) {
    return W.api('actividades.listar', { estado: 'publicado' }).then(function (acts) {
      return new Promise(function (ok) {
        if (!acts.length) { W.avisar('No hay actividades publicadas.', 'error'); return ok(false); }
        var hecho = false;
        var h = W.hoja('Registrar en actividad', '<div class="lista">' + acts.map(function (a, i) { return '<button class="item" data-i="' + i + '"><span class="crece"><b>' + esc(a.titulo) + '</b><br><span class="small muted">+' + a.puntos + ' pts' + (a.inicio ? ' · ' + W.fecha(a.inicio, true) : '') + '</span></span></button>'; }).join('') + '</div>', { alCerrar: function () { ok(hecho); } });
        h.el.querySelector('.lista').onclick = function (ev) { var b = ev.target.closest('[data-i]'); if (!b) return; W.api('actividades.participar', { actividadId: acts[b.dataset.i].id, clienteId: cliente.id }).then(function (r) { hecho = true; W.avisar('Registrada: +' + r.puntos + ' puntos', 'exito'); h.cerrar(); }).catch(err); };
      });
    });
  };

  /* ================= REPORTES ================= */
  A.vistas.reportes = function () {
    A.titulo('Reportes');
    var rango = 'mes';
    var fechas = function () { var d = new Date(); d.setHours(0, 0, 0, 0); var h = new Date(d); h.setDate(h.getDate() + 1); if (rango === 'semana') d.setDate(d.getDate() - 6); else if (rango === 'mes') d.setDate(1); else if (rango === 'anio') { d.setMonth(0, 1); } else if (rango === 'todo') return {}; return { desde: d.toISOString(), hasta: h.toISOString() }; };
    A.vista().innerHTML = filtrosHtml([['hoy', 'Hoy'], ['semana', '7 días'], ['mes', 'Este mes'], ['anio', 'Este año'], ['todo', 'Todo'], ['otro', 'Elegir fechas']], 'mes') + '<div data-otro class="par oculto" style="margin-bottom:10px"><input type="date" data-d><input type="date" data-h></div><div data-r></div>';
    var cont = A.vista().querySelector('[data-r]');
    var cargar = function () {
      var f = rango === 'otro' ? { desde: A.vista().querySelector('[data-d]').value ? new Date(A.vista().querySelector('[data-d]').value + 'T00:00').toISOString() : '', hasta: A.vista().querySelector('[data-h]').value ? new Date(A.vista().querySelector('[data-h]').value + 'T23:59:59').toISOString() : '' } : fechas();
      cont.innerHTML = W.cargandoHtml();
      return W.api('reportes', f).then(function (r) {
        var maxV = Math.max.apply(null, [1].concat(r.masVendidos.map(function (x) { return x.unidades; })));
        var tabla = function (titulo, filas, cols) { return '<div class="seccion"><h2>' + titulo + '</h2></div>' + (filas.length ? '<div class="tarjeta desplaza"><table class="tabla"><tr>' + cols.map(function (c) { return '<th' + (c[2] ? ' class="num"' : '') + '>' + c[0] + '</th>'; }).join('') + '</tr>' + filas.map(function (x) { return '<tr>' + cols.map(function (c) { return '<td' + (c[2] ? ' class="num"' : '') + '>' + c[1](x) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>' : '<p class="small muted">Sin datos en el periodo.</p>'); };
        cont.innerHTML = '<div class="kpis"><div class="kpi"><b>' + W.dinero(r.ingresos) + '</b><span>Ingresos registrados</span></div><div class="kpi"><b>' + r.compras + '</b><span>Compras</span></div><div class="kpi"><b>' + r.clientesNuevos + '</b><span>Clientes nuevos (' + r.clientesActivos + ' activos)</span></div><div class="kpi"><b>' + W.num(r.puntosGenerados) + '</b><span>Puntos generados</span></div><div class="kpi"><b>' + W.num(r.puntosCanjeados) + '</b><span>Puntos canjeados</span></div><div class="kpi"><b>' + r.boletos.reduce(function (a, b) { return a + b.boletos; }, 0) + '</b><span>Boletos asignados</span></div><div class="kpi"><b>' + r.vigentes.promociones + '</b><span>Promociones vigentes</span></div><div class="kpi"><b>' + r.vigentes.productos + '</b><span>Productos publicados</span></div></div>' +
          tabla('Productos más vendidos', r.masVendidos, [['Producto', function (x) { return esc(x.nombre) + '<div class="barra-h" style="width:' + Math.round(x.unidades / maxV * 100) + '%;margin-top:4px"></div>'; }], ['Piezas', function (x) { return x.unidades; }, 1], ['Importe', function (x) { return W.dinero(x.importe); }, 1]]) +
          tabla('Promociones más utilizadas', r.promociones, [['Promoción', function (x) { return esc(x.promocion); }], ['Compras', function (x) { return x.compras; }, 1]]) +
          tabla('Participación en sorteos', r.boletos, [['Sorteo', function (x) { return esc(x.sorteo); }], ['Boletos', function (x) { return x.boletos; }, 1], ['Clientes', function (x) { return x.participantes; }, 1]]) +
          tabla('Actividades', r.actividades, [['Actividad', function (x) { return esc(x.actividad); }], ['Participantes', function (x) { return x.participantes; }, 1]]) +
          '<div class="grid2" style="margin-top:16px"><button class="btn claro" data-csv="compras">Exportar compras (CSV)</button><button class="btn claro" data-csv="productos">Exportar más vendidos (CSV)</button></div>';
        cont.onclick = function (ev) {
          var b = ev.target.closest('[data-csv]'); if (!b) return;
          if (b.dataset.csv === 'compras') descargarCsv('compras.csv', [['Fecha', 'Cliente', 'Total', 'Puntos', 'Boletos']].concat(r.detalleCompras.map(function (x) { return [new Date(x.fecha).toLocaleString('es-MX'), x.cliente, x.total, x.puntos, x.boletos]; })));
          else descargarCsv('mas-vendidos.csv', [['Producto', 'Piezas', 'Importe']].concat(r.masVendidos.map(function (x) { return [x.nombre, x.unidades, x.importe]; })));
        };
      });
    };
    activarFiltros(A.vista(), function (f) { rango = f; A.vista().querySelector('[data-otro]').classList.toggle('oculto', f !== 'otro'); if (f !== 'otro') cargar(); });
    A.vista().querySelectorAll('[data-d],[data-h]').forEach(function (i) { i.onchange = cargar; });
    return cargar();
  };
  function descargarCsv(nombre, filas) {
    var txt = '﻿' + filas.map(function (f) { return f.map(function (v) { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' })); a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ================= CONFIGURACIÓN ================= */
  A.vistas.ajustes = function () {
    A.titulo('Configuración');
    return W.api('ajustes.ver', {}).then(function (a) {
      A.ajustes = a;
      var admin = A.usuario.rol === 'admin';
      A.vista().innerHTML = '<form class="pila tarjeta" data-f><h3>Negocio</h3>' + A.campo('Nombre', A.input('negocio', a.negocio, 'text', 'maxlength="60"')) + A.campo('Lema', A.input('lema', a.lema, 'text', 'maxlength="100"')) +
        A.campo('WhatsApp para que te contacten', A.input('whatsapp', a.whatsapp, 'tel', 'inputmode="tel" placeholder="522281234567"'), 'Con lada de país (52 para México). Lo usa el botón “Contactar” del portal.') +
        A.campo('Segmentos de clientes', A.input('segmentos', (a.segmentos || []).join(', '), 'text', 'placeholder="VIP, Mayoreo, Nuevas"'), 'Separados por comas. Sirven para mostrar promociones o anuncios solo a algunos clientes.') +
        '<h3 style="margin-top:10px">Seguridad</h3><div class="par">' + A.campo('Duración de la sesión (horas)', A.input('sesionHoras', a.sesionHoras, 'number', 'min="1" max="720"')) + A.campo('Intentos antes de bloquear', A.input('maxIntentos', a.maxIntentos, 'number', 'min="3" max="20"')) + '</div>' +
        A.campo('Minutos de bloqueo', A.input('bloqueoMinutos', a.bloqueoMinutos, 'number', 'min="5" max="1440"')) +
        '<h3 style="margin-top:10px">Fotografías</h3>' + A.interruptor('fotosPublicas', 'Mostrar fotos de productos y publicaciones en los portales', a.fotosPublicas !== 'no') +
        '<p class="tiny muted">Para que los clientes vean las fotos, cada imagen optimizada (no la carpeta, ni el original) se comparte con “cualquiera con el enlace”. Si lo desactivas, las fotos nuevas quedan privadas y no se verán en los portales.</p>' +
        (admin ? '<button class="btn rojo bloque" data-guardar>Guardar cambios</button>' : '') + '</form>' +
        (admin ? '<div class="tarjeta pila-s" style="margin-top:12px"><h3>Datos y archivos</h3><a class="btn claro bloque" target="_blank" rel="noopener" href="' + esc(a.drive) + '">Abrir carpeta de Google Drive</a><a class="btn claro bloque" target="_blank" rel="noopener" href="' + esc(a.hoja) + '">Abrir hoja de datos</a><button class="btn claro bloque" data-recargar>Recargar datos desde la hoja</button><p class="tiny muted">Úsalo si editaste la hoja a mano. Versión ' + esc(a.version) + '.</p></div>' +
          '<div class="tarjeta pila-s" style="margin-top:12px"><h3>Cuenta</h3><button class="btn claro bloque" data-clave>Cambiar contraseña</button><button class="btn claro bloque" data-todas>Cerrar sesión en todos los dispositivos</button></div>' +
          '<div class="tarjeta pila-s" style="margin-top:12px"><h3>Empleados</h3><p class="small muted">Dales acceso solo a las secciones que necesitan. Nunca ven la configuración, los empleados ni la auditoría.</p><div data-usuarios></div><button class="btn claro bloque" data-nuevo-emp>+ Agregar empleado</button></div>' : '');
      if (!admin) return;
      var f = A.vista().querySelector('[data-f]');
      A.vista().querySelector('[data-guardar]').onclick = function (ev) {
        ev.preventDefault();
        var d = A.valores(f); d.segmentos = A.lista(d.segmentos); d.fotosPublicas = d.fotosPublicas ? 'si' : 'no';
        W.ocupado(this, function () { return W.api('ajustes.guardar', d).then(function (r) { A.ajustes.segmentos = JSON.parse(r.segmentos || '[]'); A.ajustes.negocio = r.negocio; W.avisar('Configuración guardada', 'exito'); }).catch(err); });
      };
      A.vista().querySelector('[data-clave]').onclick = A.cambiarClave;
      A.vista().querySelector('[data-todas]').onclick = function () { W.confirmar('Cerrar todas las sesiones', 'Se cerrará la sesión en todos los teléfonos y computadoras, incluido este.').then(function (s) { if (s) W.api('sesion.cerrarTodas', {}).then(function () { localStorage.removeItem('wh_sesion'); location.reload(); }).catch(err); }); };
      A.vista().querySelector('[data-recargar]').onclick = function () { W.api('ajustes.recargar', {}).then(function () { W.avisar('Datos recargados', 'exito'); }).catch(err); };
      var pintarUsuarios = function () {
        W.api('usuarios.listar', {}).then(function (u) {
          var cont = A.vista().querySelector('[data-usuarios]');
          cont._u = u;
          cont.innerHTML = '<div class="lista">' + u.filter(function (x) { return x.rol !== 'admin'; }).map(function (x) { return '<button class="item" data-u="' + x.id + '"><span class="crece"><b>' + esc(x.nombre) + '</b> <span class="small muted">@' + esc(x.usuario) + '</span><br><span class="tiny muted">' + esc(x.permisos.join(', ')) + '</span></span>' + A.chipEstado(x.estado) + '</button>'; }).join('') + '</div>';
          cont.onclick = function (ev) { var b = ev.target.closest('[data-u]'); if (b) editarEmpleado(u.filter(function (x) { return x.id === b.dataset.u; })[0]); };
        }).catch(err);
      };
      var editarEmpleado = function (u) {
        u = u || { permisos: ['clientes', 'compras'], estado: 'activo' };
        var mods = [['inicio', 'Inicio'], ['clientes', 'Clientes'], ['compras', 'Compras'], ['productos', 'Catálogo'], ['puntos', 'Puntos'], ['canjes', 'Canjes y boletos'], ['sorteos', 'Sorteos'], ['promociones', 'Promociones'], ['anuncios', 'Anuncios'], ['actividades', 'Actividades'], ['fotos', 'Fotografías'], ['reportes', 'Reportes']];
        var h = W.hoja(u.id ? 'Editar empleado' : 'Nuevo empleado', '<form class="pila">' + A.campo('Nombre', A.input('nombre', u.nombre, 'text', 'required')) + (u.id ? '' : A.campo('Usuario', A.input('usuario', '', 'text', 'autocapitalize="none" required'), 'Con este usuario entrará (botón “Entrar como empleado”).')) +
          A.campo(u.id ? 'Contraseña nueva (opcional)' : 'Contraseña', '<input type="password" name="clave" autocomplete="new-password" minlength="10"' + (u.id ? '' : ' required') + '>') +
          '<div class="campo"><span>Puede usar</span>' + mods.map(function (m) { return '<label class="interruptor">' + m[1] + '<input type="checkbox" data-perm value="' + m[0] + '"' + (u.permisos.indexOf(m[0]) >= 0 ? ' checked' : '') + '></label>'; }).join('') + '</div>' + (u.id ? A.interruptor('activo', 'Acceso activo', u.estado === 'activo') : '') + (u.id && u.rol !== 'admin' ? '<button type="button" class="btn peligro bloque" data-eliminar>' + W.icono('basura') + ' Eliminar empleado</button>' : '') + '</form>', { completa: true, pie: '<button class="btn rojo bloque" data-ok>Guardar</button>' });
        var del = h.el.querySelector('[data-eliminar]');
        if (del) del.onclick = function () { W.confirmar('Eliminar a ' + u.nombre, 'Ya no podrá entrar al panel y desaparecerá de la lista. Lo que registró queda en la auditoría.', { peligro: true, boton: 'Eliminar' }).then(function (s) { if (s) W.api('usuarios.eliminar', { id: u.id }).then(function () { W.avisar('Empleado eliminado', 'exito'); h.cerrar(); pintarUsuarios(); }).catch(err); }); };
        h.el.querySelector('[data-ok]').onclick = function () {
          var fe = h.el.querySelector('form'), d = A.valores(fe); d.id = u.id; d.permisos = Array.prototype.map.call(fe.querySelectorAll('[data-perm]:checked'), function (x) { return x.value; }); if (u.id) d.estado = d.activo ? 'activo' : 'inactivo';
          W.ocupado(this, function () { return W.api('usuarios.guardar', d, { reintentos: 0 }).then(function () { W.avisar('Empleado guardado', 'exito'); h.cerrar(); pintarUsuarios(); }).catch(err); });
        };
      };
      A.vista().querySelector('[data-nuevo-emp]').onclick = function () { editarEmpleado(null); };
      pintarUsuarios();
    });
  };

  /* ================= RESPALDOS Y AUDITORÍA ================= */
  A.vistas.auditoria = function () {
    A.titulo('Respaldos y auditoría');
    var off = 0, filas = [];
    A.vista().innerHTML = '<div class="tarjeta pila-s"><h3>Respaldos</h3><p class="small muted">Copia completa de la hoja de datos en la carpeta Drive “WhatsHome/Respaldos”. Se crea uno automático con el primer cambio de cada día.</p><button class="btn rojo bloque" data-resp>' + W.icono('respaldo') + ' Crear respaldo ahora</button><div data-resps></div></div><div class="seccion"><h2>Auditoría</h2></div><div data-aud></div><div data-mas></div>';
    var pintarResp = function () { W.api('respaldos.listar', {}).then(function (r) { A.vista().querySelector('[data-resps]').innerHTML = r.length ? '<div class="lista">' + r.slice(0, 10).map(function (x) { return '<a class="item" style="text-decoration:none;color:inherit" target="_blank" rel="noopener" href="' + esc(x.url) + '"><span class="crece small">' + esc(x.nombre) + '</span></a>'; }).join('') + '</div>' : '<p class="small muted">Todavía no hay respaldos.</p>'; }).catch(err); };
    var cargar = function (agregar) {
      if (!agregar) { off = 0; filas = []; }
      return W.api('auditoria', { off: off, lim: 50 }).then(function (r) {
        filas = filas.concat(r.filas); off += r.filas.length;
        A.vista().querySelector('[data-aud]').innerHTML = '<div class="lista">' + filas.map(function (a) { return '<div class="item"><span class="crece"><b class="small">' + esc(a.accion.replace(/-/g, ' ')) + '</b> <span class="tiny muted">' + esc(a.entidad) + '</span><br><span class="tiny muted">' + W.fecha(a.fecha, true) + ' · ' + esc(a.usuarioNombre) + '</span>' + (a.detalle && a.detalle !== '{}' ? '<br><span class="tiny" style="word-break:break-word;color:var(--tinta2)">' + esc(String(a.detalle).slice(0, 220)) + '</span>' : '') + '</span></div>'; }).join('') + '</div>';
        A.vista().querySelector('[data-mas]').innerHTML = off < r.total ? '<button class="btn claro bloque" style="margin-top:12px">Cargar más</button>' : '';
      });
    };
    A.vista().querySelector('[data-resp]').onclick = function () { W.ocupado(this, function () { return W.api('respaldos.crear', {}, { tiempo: 120000 }).then(function () { W.avisar('Respaldo creado en Drive', 'exito'); pintarResp(); cargar(); }).catch(err); }); };
    A.vista().querySelector('[data-mas]').onclick = function (ev) { if (ev.target.closest('button')) W.ocupado(ev.target.closest('button'), function () { return cargar(true); }); };
    pintarResp();
    return cargar();
  };

  /* ================= TABLERO DE NÚMEROS ================= */
  A.telWhats = function (c) { var t = String((c && c.telefono) || '').replace(/\D/g, ''); return t.length === 10 ? '52' + t : t; };
  /** Tablero completo de un sorteo: cada número con su dueña; asignar números elegidos y compartir los libres. */
  A.tablero = function (sorteo) {
    var h = W.hoja('Números · ' + sorteo.titulo, '<div data-t>' + W.cargandoHtml() + '</div>', { completa: true, pie: '<button class="btn claro" data-libres>' + W.icono('whatsapp') + ' Enviar libres</button><button class="btn rojo" data-asignar disabled>Asignar elegidos</button>' });
    var t = null, tb = null, cont = h.el.querySelector('[data-t]'), btn = h.el.querySelector('[data-asignar]');
    var cargar = function () {
      cont.innerHTML = W.cargandoHtml();
      return W.api('sorteos.tablero', { id: sorteo.id }).then(function (r) {
        t = r;
        tb = W.tablero(cont, r, {
          alCambiar: function (sel) { btn.disabled = !sel.length; btn.textContent = sel.length ? 'Asignar ' + sel.length + ' número' + (sel.length > 1 ? 's' : '') : 'Asignar elegidos'; },
          alOcupado: function (n, d) {
            if (!d) return;
            if (d.canjeId) return W.hoja('Número ' + W.numeroTxt(n, r.digitos), '<p><b>' + esc(d.nombre) + '</b> lo pidió en una solicitud de canje pendiente.</p><p class="small muted">Apruébala o recházala en Más → Canjes y boletos.</p>');
            var origen = { compra: 'Por compra', canje: 'Canje de puntos', promocion: 'Promocional', manual: 'Asignado manualmente' }[d.origen] || d.origen;
            var hh = W.hoja('Número ' + W.numeroTxt(n, r.digitos), '<div class="pila"><p style="font-size:18px"><b>' + esc(d.nombre) + '</b></p><p class="small muted">' + esc(origen) + '</p></div>',
              { pie: '<button class="btn claro" data-ver>Ver cliente</button><button class="btn peligro" data-cancelar>Liberar número</button>' });
            hh.el.querySelector('[data-ver]').onclick = function () { hh.cerrar(); h.cerrar(); A.ir('cliente/' + d.clienteId); };
            hh.el.querySelector('[data-cancelar]').onclick = function () {
              W.confirmar('Liberar el número ' + W.numeroTxt(n, r.digitos), 'Se cancela el boleto de ' + d.nombre + ' y el número queda libre para otra persona. Si lo canjeó con puntos, se le devuelven. Escribe el motivo.', { campo: 'Motivo', peligro: true, boton: 'Liberar' }).then(function (m) {
                if (m) W.api('boletos.cancelar', { id: d.boletoId, reintegrar: true, motivo: m }).then(function (x) { W.avisar('Número liberado' + (x.reintegro ? ' y ' + x.reintegro + ' puntos devueltos' : ''), 'exito'); hh.cerrar(); cargar(); }).catch(err);
              });
            };
          }
        });
        btn.disabled = true; btn.textContent = 'Asignar elegidos';
      }).catch(function (e) { cont.innerHTML = W.vacioHtml('No se pudo cargar', e.message); });
    };
    btn.onclick = function () {
      var sel = tb.seleccion(); if (!sel.length) return;
      A.elegirCliente().then(function (c) { if (c) asignar(c, sel); });
    };
    var asignar = function (c, sel) {
      var lista = tb.texto(sel), puede = t.costoPuntos > 0 && t.canjeModo !== 'ninguno';
      var hh = W.hoja('Asignar a ' + c.nombre.split(' ')[0], '<form class="pila"><p>Números: <b>' + esc(lista) + '</b></p>' +
        A.campo('¿Cómo los obtiene?', A.select('tipo', [['venta', 'Los pagó (venta de boleto)'], ['promocion', 'Regalo o promoción']].concat(puede ? [['canje', 'Canje con puntos (' + W.num(t.costoPuntos * sel.length) + ' pts, tiene ' + W.num(c.saldo) + ')']] : []))) +
        A.campo('Nota (opcional)', A.input('motivo', '', 'text', 'maxlength="200" placeholder="Pagó en efectivo, transferencia…"')) + '</form>',
        { pie: '<button class="btn rojo bloque" data-ok>Asignar ' + sel.length + ' número' + (sel.length > 1 ? 's' : '') + '</button>' });
      var f = hh.el.querySelector('form');
      hh.el.querySelector('[data-ok]').onclick = function () {
        var tipo = f.tipo.value, motivo = f.motivo.value;
        var llamada = tipo === 'canje' ? W.api('canjes.crear', { clienteId: c.id, sorteoId: t.sorteoId, numeros: sel })
          : W.api('boletos.asignar', { clienteId: c.id, sorteoId: t.sorteoId, numeros: sel, origen: tipo === 'promocion' ? 'promocion' : 'manual', motivo: (tipo === 'venta' ? 'Venta de boleto' : 'Regalo') + (motivo ? ': ' + motivo : '') });
        W.ocupado(this, function () {
          return llamada.then(function (r) {
            hh.cerrar();
            var msg = 'Hola ' + c.nombre.split(' ')[0] + ', ya quedaron registrados tus números para ' + t.titulo + ': ' + r.numeros.join(', ') + ' 🎟️\nPuedes verlos y seguir la cuenta regresiva aquí: ' + A.enlaceCliente(c);
            var ok = W.hoja('Números asignados', '<div class="pila centro"><p style="font-size:18px"><b>' + esc(c.nombre) + '</b></p><div class="boletos" style="justify-content:center">' + r.numeros.map(function (n) { return '<span class="boleto">' + esc(n) + '</span>'; }).join('') + '</div>' +
              '<a class="btn verde bloque" target="_blank" rel="noopener" href="' + esc(W.whatsapp(A.telWhats(c), msg)) + '">' + W.icono('whatsapp') + ' Avisarle por WhatsApp</a></div>');
            cargar();
            return ok;
          }).catch(function (e) { err(e); if (/ocupad/.test(e.message)) { hh.cerrar(); cargar(); } });
        });
      };
    };
    h.el.querySelector('[data-libres]').onclick = function () {
      if (!t) return;
      var oc = {}; t.ocupados.concat(t.apartados).forEach(function (o) { oc[o.n] = true; });
      var libres = []; for (var n = 1; n <= t.total; n++) if (!oc[n]) libres.push(W.numeroTxt(n, t.digitos));
      if (!libres.length) return W.avisar('Ya no hay números libres.', 'error');
      var lista = libres.length > 400 ? libres.slice(0, 400).join(', ') + '… y ' + (libres.length - 400) + ' más' : libres.join(', ');
      var texto = '🎟️ ' + t.titulo + '\nNúmeros disponibles (' + libres.length + '):\n' + lista + '\n\nDime cuáles quieres y te los aparto. También puedes verlos en tu enlace personal.';
      A.elegirCliente().then(function (c) {
        if (!c) return;
        var link = W.whatsapp(A.telWhats(c), texto);
        var hh = W.hoja('Enviar números libres', '<div class="pila"><div class="tarjeta plana small" style="white-space:pre-line;max-height:240px;overflow:auto">' + esc(texto) + '</div><a class="btn verde bloque" target="_blank" rel="noopener" href="' + esc(link) + '">' + W.icono('whatsapp') + ' Enviar a ' + esc(c.nombre.split(' ')[0]) + '</a><button class="btn claro bloque" data-copiar>' + W.icono('copiar') + ' Copiar texto</button></div>');
        hh.el.querySelector('[data-copiar]').onclick = function () { W.copiar(texto).then(function () { W.avisar('Texto copiado', 'exito'); }); };
      });
    };
    cargar();
    return h;
  };
  /** Elegir exactamente `cantidad` números libres de un sorteo (para compras y entregas). Resuelve con la lista o null. */
  A.elegirNumeros = function (sorteoId, cantidad, titulo) {
    return new Promise(function (ok) {
      var listo = null, tb = null;
      var h = W.hoja(titulo || 'Elegir números', '<div data-t>' + W.cargandoHtml() + '</div>', { completa: true, pie: '<button class="btn rojo bloque" data-ok disabled>Elige ' + cantidad + ' número' + (cantidad > 1 ? 's' : '') + '</button>', alCerrar: function () { ok(listo); } });
      var b = h.el.querySelector('[data-ok]');
      W.api('sorteos.tablero', { id: sorteoId }).then(function (r) {
        tb = W.tablero(h.el.querySelector('[data-t]'), r, { max: cantidad, alCambiar: function (sel) { b.disabled = sel.length !== cantidad; b.textContent = sel.length === cantidad ? 'Usar ' + tb.texto(sel) : 'Elige ' + (cantidad - sel.length) + ' más'; } });
      }).catch(function (e) { h.el.querySelector('[data-t]').innerHTML = W.vacioHtml('No se pudo cargar', e.message); });
      b.onclick = function () { listo = tb.seleccion(); h.cerrar(); };
    });
  };
})();
