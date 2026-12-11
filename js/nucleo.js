/* WhatsHome · utilidades compartidas del panel y del portal. Sin dependencias. */
(function () {
  'use strict';
  var CFG = window.WH_CONFIG || {};
  var W = window.WH = {};

  /* ---------------- conexión con Apps Script ---------------- */
  W.idOp = function () {
    var a = new Uint8Array(12); crypto.getRandomValues(a);
    return 'op-' + Date.now().toString(36) + '-' + Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  };
  function errorRed(e) { var x = new Error(e && e.name === 'AbortError' ? 'El servidor tardó demasiado en responder. Revisa tu conexión e intenta de nuevo.' : 'Sin conexión con el servidor. Revisa tu internet e intenta de nuevo.'); x.red = true; return x; }
  function conTiempo(promesa, ms, ctl) { var t = setTimeout(function () { ctl.abort(); }, ms); return promesa.finally(function () { clearTimeout(t); }); }
  /** Lectura (GET). */
  W.leer = function (params) {
    if (!CFG.API) return Promise.reject(new Error('El sitio no está conectado al servidor.'));
    var ctl = new AbortController();
    return conTiempo(fetch(CFG.API + '?' + new URLSearchParams(params), { signal: ctl.signal, credentials: 'omit' }), 45000, ctl)
      .catch(function (e) { throw errorRed(e); })
      .then(function (r) { return r.json(); })
      .then(function (r) { if (!r.ok) { var e = new Error(r.error || 'Error del servidor.'); e.sesion = r.sesion; throw e; } return r.datos; });
  };
  /** Escritura (POST texto plano). Las operaciones que cambian datos llevan un opId: si se reintenta, el servidor no las duplica. */
  W.enviar = function (accion, datos, opciones) {
    opciones = opciones || {};
    if (!CFG.API) return Promise.reject(new Error('El sitio no está conectado al servidor.'));
    var cuerpo = JSON.stringify({ accion: accion, datos: datos || {}, sesion: opciones.sesion || '', opId: opciones.opId || W.idOp() });
    var intentos = opciones.reintentos == null ? 2 : opciones.reintentos;
    // Si falla la red se reintenta con el mismo opId: el servidor devuelve el resultado guardado y no duplica nada.
    var intentar = function (n) {
      var ctl = new AbortController();
      return conTiempo(fetch(CFG.API, { method: 'POST', body: cuerpo, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctl.signal, credentials: 'omit' }), opciones.tiempo || 90000, ctl)
        .then(function (r) { return r.json(); })
        .then(function (r) {
          // Servidor ocupado: se reintenta con el mismo opId (no duplica la operación).
          if (r && r.ocupado && n < intentos + 2) return new Promise(function (ok) { setTimeout(ok, 2000 * (n + 1)); }).then(function () { return intentar(n + 1); });
          return r;
        }, function (e) { throw e; })
        .catch(function (e) { if (n < intentos) return new Promise(function (ok) { setTimeout(ok, 1200 * (n + 1)); }).then(function () { return intentar(n + 1); }); throw errorRed(e); });
    };
    return intentar(0).then(function (r) {
      if (!r.ok) { var e = new Error(r.error || 'Error del servidor.'); e.sesion = r.sesion; throw e; }
      return r.datos;
    });
  };

  /* ---------------- formato ---------------- */
  W.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmtDinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 });
  W.dinero = function (n) { return fmtDinero.format(Number(n) || 0).replace('.00', ''); };
  W.num = function (n) { return new Intl.NumberFormat('es-MX').format(Number(n) || 0); };
  W.fecha = function (iso, conHora) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d)) return '';
    return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }) + (conHora ? ' · ' + d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' }) : '');
  };
  W.relativa = function (iso) {
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'hace un momento'; if (s < 3600) return 'hace ' + Math.floor(s / 60) + ' min';
    if (s < 86400) return 'hace ' + Math.floor(s / 3600) + ' h'; if (s < 604800) return 'hace ' + Math.floor(s / 86400) + ' d';
    return W.fecha(iso);
  };
  /** Valor para <input type=datetime-local> en hora local. */
  W.aLocal = function (iso) { if (!iso) return ''; var d = new Date(iso); if (isNaN(d)) return ''; d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  W.deLocal = function (v) { if (!v) return ''; var d = new Date(v); return isNaN(d) ? '' : d.toISOString(); };
  W.iniciales = function (n) { return String(n || '?').trim().split(/\s+/).slice(0, 2).map(function (p) { return p.charAt(0); }).join('').toUpperCase(); };

  /* ---------------- imágenes ---------------- */
  W.img = function (id, ancho) { if (!id) return ''; return String(CFG.IMG || '').replace('{id}', encodeURIComponent(id)).replace('{w}', ancho || 600); };
  W.fotoHtml = function (foto, ancho, alt, clase) {
    if (!foto || !(foto.web || foto.mini)) return '<div class="sin-foto">' + W.icono('foto') + '</div>';
    var id = ancho <= 500 && foto.mini ? foto.mini : foto.web || foto.mini;
    return '<img loading="lazy" decoding="async" src="' + W.esc(W.img(id, ancho)) + '" alt="' + W.esc(alt || '') + '"' + (clase ? ' class="' + clase + '"' : '') + ' onerror="this.onerror=null;this.replaceWith(Object.assign(document.createElement(\'div\'),{className:\'sin-foto\',innerHTML:WH.icono(\'foto\')}))">';
  };

  /* ---------------- íconos (trazos SVG ligeros) ---------------- */
  var ICONOS = {
    menos: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
    inicio: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
    clientes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.8a3.3 3.3 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.4 3.5 5.2"/>',
    mas: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    bolsa: '<path d="M5 8h14l-1.2 12.1a1 1 0 0 1-1 .9H7.2a1 1 0 0 1-1-.9z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    tienda: '<path d="M4 9h16l-1-5H5z"/><path d="M5 9v11h14V9"/><path d="M9 20v-6h6v6"/>',
    mas2: '<path d="M12 5v14M5 12h14"/>',
    buscar: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    foto: '<rect x="3" y="5" width="18" height="15" rx="2"/><circle cx="12" cy="12.5" r="3.5"/><path d="M8 5l1.5-2h5L16 5"/>',
    galeria: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.8"/><path d="m21 15-5-5L5 21"/>',
    cerrar: '<path d="M6 6l12 12M18 6 6 18"/>',
    atras: '<path d="M15 5l-7 7 7 7"/>',
    puntos: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9 10h4.5a2 2 0 0 1 0 4H9"/>',
    boleto: '<path d="M3 8a2 2 0 0 0 0 4v4a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-4a2 2 0 0 1 0-4V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z" transform="translate(0 1)"/><path d="M14 6v12" stroke-dasharray="2 2"/>',
    sorteo: '<circle cx="12" cy="12" r="8"/><circle cx="9" cy="10" r="1.5"/><circle cx="14.5" cy="9" r="1.5"/><circle cx="12" cy="14.5" r="1.5"/>',
    promo: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    anuncio: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    actividad: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
    reporte: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    escudo: '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    enlace: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    copiar: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    whatsapp: '<path d="M3 21l1.6-4.6A8.5 8.5 0 1 1 8 19.6z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.4-2-.9-.8.8a4 4 0 0 1-2.4-2.4l.8-.8-.9-2z"/>',
    qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v.01M17 20h4M20 17v3"/>',
    editar: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    basura: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    girar: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    centrar: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><circle cx="12" cy="12" r="3"/>',
    salir: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>',
    respaldo: '<path d="M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z"/><path d="M4 7v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    estrella: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
  };
  W.icono = function (n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONOS[n] || '') + '</svg>'; };

  /* ---------------- avisos, carga y confirmación ---------------- */
  var caja;
  W.avisar = function (texto, tipo, ms) {
    if (!caja) { caja = document.createElement('div'); caja.className = 'avisos'; caja.setAttribute('role', 'status'); caja.setAttribute('aria-live', 'polite'); document.body.appendChild(caja); }
    var d = document.createElement('div'); d.className = 'aviso ' + (tipo || ''); d.textContent = texto; caja.appendChild(d);
    setTimeout(function () { d.style.opacity = '0'; d.style.transition = 'opacity .3s'; setTimeout(function () { d.remove(); }, 320); }, ms || (tipo === 'error' ? 5200 : 2800));
  };
  W.cargandoHtml = function (t) { return '<div class="cargando"><div class="giro"></div>' + (t ? '<p class="small">' + W.esc(t) + '</p>' : '') + '</div>'; };
  W.vacioHtml = function (titulo, texto) { return '<div class="vacio"><b>' + W.esc(titulo) + '</b>' + W.esc(texto || '') + '</div>'; };

  var PILA = [], IGNORAR = 0;
  window.addEventListener('popstate', function () {
    if (IGNORAR > 0) { IGNORAR--; return; }
    var arriba = PILA[PILA.length - 1]; if (arriba) arriba();
  });
  /** Hoja modal (abajo hacia arriba). Devuelve { el, cuerpo, pie, cerrar }. */
  W.hoja = function (titulo, html, op) {
    op = op || {};
    var velo = document.createElement('div'); velo.className = 'velo';
    var h = document.createElement('section'); h.className = 'hoja' + (op.completa ? ' completa' : ''); h.setAttribute('role', 'dialog'); h.setAttribute('aria-modal', 'true'); h.setAttribute('aria-label', titulo);
    h.innerHTML = '<div class="hoja-cab"><h2>' + W.esc(titulo) + '</h2><button class="cerrar" aria-label="Cerrar">' + W.icono('cerrar') + '</button></div><div class="hoja-cuerpo">' + (html || '') + '</div>' + (op.pie ? '<div class="hoja-pie">' + op.pie + '</div>' : '');
    document.body.appendChild(velo); document.body.appendChild(h);
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () { velo.classList.add('abierto'); h.classList.add('abierta'); });
    var cerrada = false;
    var cerrar = function () {
      if (cerrada) return; cerrada = true;
      var k = PILA.indexOf(cerrar); if (k >= 0) PILA.splice(k, 1);
      velo.classList.remove('abierto'); h.classList.remove('abierta');
      setTimeout(function () { velo.remove(); h.remove(); if (!document.querySelector('.hoja')) document.body.style.overflow = ''; }, 260);
      if (op.alCerrar) op.alCerrar();
    };
    // El botón "atrás" del teléfono cierra solo la hoja de arriba (pila), en lugar de salir del panel.
    PILA.push(cerrar); history.pushState({ hoja: true }, '');
    var cerrarYVolver = function () { if (!cerrada) { cerrar(); if (history.state && history.state.hoja) { IGNORAR++; history.back(); } } };
    velo.addEventListener('click', cerrarYVolver);
    h.querySelector('.cerrar').addEventListener('click', cerrarYVolver);
    return { el: h, cuerpo: h.querySelector('.hoja-cuerpo'), pie: h.querySelector('.hoja-pie'), cerrar: cerrarYVolver };
  };
  W.confirmar = function (titulo, texto, op) {
    op = op || {};
    return new Promise(function (ok) {
      var r = false;
      var h = W.hoja(titulo, '<p>' + W.esc(texto) + '</p>' + (op.campo ? '<label class="campo"><span>' + W.esc(op.campo) + '</span><input type="text" id="conf-campo" maxlength="300"></label>' : ''), {
        pie: '<button class="btn claro" data-no>Cancelar</button><button class="btn ' + (op.peligro ? 'rojo' : '') + '" data-si>' + W.esc(op.boton || 'Confirmar') + '</button>',
        alCerrar: function () { ok(r); }
      });
      h.pie.querySelector('[data-no]').onclick = h.cerrar;
      h.pie.querySelector('[data-si]').onclick = function () {
        if (op.campo) { var v = h.el.querySelector('#conf-campo').value.trim(); if (!v) { W.avisar('Escribe ' + op.campo.toLowerCase() + '.', 'error'); return; } r = v; } else r = true;
        h.cerrar();
      };
    });
  };
  /** Ejecuta una acción con el botón en estado "cargando". */
  W.ocupado = function (boton, fn) {
    if (!boton || boton.dataset.ocupado) return Promise.resolve();
    var antes = boton.innerHTML; boton.dataset.ocupado = '1'; boton.disabled = true;
    boton.innerHTML = '<span class="giro" style="width:18px;height:18px;border-width:2px;border-top-color:currentColor"></span>';
    return Promise.resolve().then(fn).finally(function () { boton.disabled = false; delete boton.dataset.ocupado; boton.innerHTML = antes; });
  };

  /* ---------------- cuenta regresiva (sin consultar al servidor) ---------------- */
  var desfase = 0;
  W.sincronizarHora = function (ahoraServidor) { if (ahoraServidor) desfase = Number(ahoraServidor) - Date.now(); };
  W.ahora = function () { return Date.now() + desfase; };
  W.partesTiempo = function (iso) {
    var ms = Math.max(0, new Date(iso).getTime() - W.ahora());
    return { ms: ms, d: Math.floor(ms / 86400000), h: Math.floor(ms / 3600000) % 24, m: Math.floor(ms / 60000) % 60, s: Math.floor(ms / 1000) % 60 };
  };
  W.cuentaHtml = function (iso) {
    var p = W.partesTiempo(iso), dos = function (n) { return ('0' + n).slice(-2); };
    return '<div class="cuenta" data-cuenta="' + W.esc(iso) + '"><div><b>' + p.d + '</b><span>días</span></div><div><b>' + dos(p.h) + '</b><span>horas</span></div><div><b>' + dos(p.m) + '</b><span>min</span></div><div><b>' + dos(p.s) + '</b><span>seg</span></div></div>';
  };
  var relojes = null;
  /** Un solo temporizador por página actualiza todos los contadores visibles. */
  W.activarCuentas = function (alTerminar) {
    if (relojes) clearInterval(relojes);
    relojes = setInterval(function () {
      var nodos = document.querySelectorAll('[data-cuenta]');
      if (!nodos.length) return;
      if (document.hidden) return;
      nodos.forEach(function (n) {
        var p = W.partesTiempo(n.dataset.cuenta), b = n.querySelectorAll('b'), dos = function (x) { return ('0' + x).slice(-2); };
        b[0].textContent = p.d; b[1].textContent = dos(p.h); b[2].textContent = dos(p.m); b[3].textContent = dos(p.s);
        if (p.ms === 0 && !n.dataset.fin) { n.dataset.fin = '1'; if (alTerminar) alTerminar(n.dataset.cuenta); }
      });
    }, 1000);
  };

  /* ---------------- QR (librería MIT incluida en js/vendor, se carga solo si se usa) ---------------- */
  W.qrSvg = function (texto) {
    var cargar = window.qrcode ? Promise.resolve() : new Promise(function (ok, mal) { var s = document.createElement('script'); s.src = (CFG.RAIZ || '') + 'js/vendor/qrcode.min.js'; s.onload = ok; s.onerror = function () { mal(new Error('No se pudo cargar el generador de QR.')); }; document.head.appendChild(s); });
    return cargar.then(function () { var q = window.qrcode(0, 'M'); q.addData(texto); q.make(); return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); });
  };
  W.copiar = function (texto) {
    var hecho = function () { W.avisar('Copiado', 'exito'); };
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(texto).then(hecho, function () { prompt('Copia el texto:', texto); });
    prompt('Copia el texto:', texto);
    return Promise.resolve();
  };
  W.whatsapp = function (numero, texto) { return 'https://wa.me/' + String(numero || '').replace(/\D/g, '') + '?text=' + encodeURIComponent(texto || ''); };

  /* ---------------- tablero de números de un sorteo ----------------
   * t: { total, digitos, ocupados, apartados, mios } (en el panel ocupados/apartados traen { n, nombre, ... }).
   * op: { max, alCambiar(seleccion), alOcupado(info), soloVer }. Devuelve { seleccion(), limpiar() }. */
  W.numeroTxt = function (n, digitos) { return String(n).padStart(digitos || 1, '0'); };
  W.tablero = function (cont, t, op) {
    op = op || {};
    var BLOQUE = 100, sel = [], info = {}, mios = {};
    (t.ocupados || []).forEach(function (o) { var n = typeof o === 'object' ? o.n : o; info[n] = { tipo: 'ocupado', dato: o }; });
    (t.apartados || []).forEach(function (o) { var n = typeof o === 'object' ? o.n : o; info[n] = { tipo: 'apartado', dato: o }; });
    (t.mios || []).forEach(function (n) { mios[n] = true; });
    var libres = t.total - Object.keys(info).length, bloque = 0, bloques = Math.ceil(t.total / BLOQUE);
    var txt = function (n) { return W.numeroTxt(n, t.digitos); };
    cont.innerHTML = '<div class="tablero-cab"><span class="small"><b>' + W.num(libres) + '</b> libres de ' + W.num(t.total) + '</span>' +
      '<input class="buscar-num" type="search" inputmode="numeric" placeholder="Buscar número" aria-label="Buscar número"></div>' +
      '<div class="leyenda"><span><i class="l-libre"></i>Libre</span><span><i class="l-ocupado"></i>Ocupado</span>' + (t.mios ? '<span><i class="l-mio"></i>Tuyo</span>' : '') + '<span><i class="l-apartado"></i>Apartado</span>' + (op.soloVer ? '' : '<span><i class="l-sel"></i>Elegido</span>') + '</div>' +
      (bloques > 1 ? '<div class="filtros bloques"></div>' : '') + '<div class="tablero"></div><p class="small centro tablero-sel"></p>';
    var grid = cont.querySelector('.tablero'), pie = cont.querySelector('.tablero-sel'), barra = cont.querySelector('.bloques');
    var pintarBloques = function () {
      if (!barra) return;
      var h = '';
      for (var i = 0; i < bloques; i++) { var a = i * BLOQUE + 1, b = Math.min(t.total, (i + 1) * BLOQUE); h += '<button data-b="' + i + '"' + (i === bloque ? ' class="activo"' : '') + '>' + txt(a) + '–' + txt(b) + '</button>'; }
      barra.innerHTML = h;
    };
    var pintar = function (resaltar) {
      var a = bloque * BLOQUE + 1, b = Math.min(t.total, a + BLOQUE - 1), h = '';
      for (var n = a; n <= b; n++) {
        var i = info[n], c = mios[n] ? 'mio' : i ? i.tipo : 'libre';
        if (sel.indexOf(n) >= 0) c += ' sel';
        if (resaltar === n) c += ' busca';
        h += '<button type="button" class="num ' + c + '" data-n="' + n + '" aria-label="Número ' + txt(n) + (i ? (mios[n] ? ', tuyo' : ', ocupado') : ', libre') + '">' + txt(n) + '</button>';
      }
      grid.innerHTML = h;
      pie.innerHTML = op.soloVer ? '' : sel.length ? 'Elegidos: <b>' + sel.map(txt).join(', ') + '</b>' + (op.max ? ' (' + sel.length + ' de ' + op.max + ')' : '') : (op.max ? 'Toca ' + (op.max > 1 ? 'hasta ' + op.max + ' números libres' : 'un número libre') : 'Toca los números libres que quieras');
    };
    pintarBloques(); pintar();
    if (barra) barra.onclick = function (ev) { var x = ev.target.closest('[data-b]'); if (!x) return; bloque = Number(x.dataset.b); pintarBloques(); pintar(); };
    cont.querySelector('.buscar-num').oninput = function () {
      var n = Number(this.value.replace(/\D/g, ''));
      if (!(n >= 1 && n <= t.total)) return pintar();
      bloque = Math.floor((n - 1) / BLOQUE); pintarBloques(); pintar(n);
      var el = grid.querySelector('[data-n="' + n + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    };
    grid.onclick = function (ev) {
      var x = ev.target.closest('[data-n]'); if (!x) return;
      var n = Number(x.dataset.n);
      if (info[n] || mios[n]) { if (op.alOcupado) op.alOcupado(n, info[n] ? info[n].dato : null, !!mios[n]); return; }
      if (op.soloVer) return;
      var k = sel.indexOf(n);
      if (k >= 0) sel.splice(k, 1);
      else if (op.max === 1) sel = [n];
      else if (op.max && sel.length >= op.max) return W.avisar('Ya elegiste ' + op.max + ' número(s). Quita uno para cambiarlo.', 'error');
      else sel.push(n);
      sel.sort(function (p, q) { return p - q; });
      pintar(); if (op.alCambiar) op.alCambiar(sel.slice());
    };
    return { seleccion: function () { return sel.slice(); }, limpiar: function () { sel = []; pintar(); if (op.alCambiar) op.alCambiar([]); }, texto: function (lista) { return (lista || sel).map(txt).join(', '); } };
  };
})();
