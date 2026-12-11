/* WhatsHome · portal personal del cliente. Una sola consulta trae la cuenta y el contenido compartido
 * (promociones, productos, anuncios, actividades y sorteos); la cuenta regresiva se calcula en el teléfono. */
(function () {
  'use strict';
  var W = window.WH, esc = W.esc, raiz = document.getElementById('raiz');
  var token = decodeURIComponent((location.hash || '').replace(/^#/, '')).trim();
  var D = null, tab = 'inicio', reintentosResultado = 0;
  var claveCache = 'wh_portal_' + token.slice(-12);

  function error(titulo, texto) {
    raiz.innerHTML = '<main class="acceso"><img class="logo-grande" src="../assets/logo.webp" alt="WhatsHome" width="200" height="121"><div class="tarjeta centro pila"><h2>' + esc(titulo) + '</h2><p class="muted">' + esc(texto) + '</p><button class="btn bloque" onclick="location.reload()">Intentar de nuevo</button></div></main>';
  }
  if (!/[a-f0-9]{40}$/i.test(token)) { error('Enlace incompleto', 'Abre el enlace personal completo que te enviaron por WhatsApp. Si no lo tienes, pídelo a WhatsHome.'); return; }

  function cargar(silencioso) {
    return W.leer({ accion: 'portal', t: token }).then(function (d) {
      D = d; W.sincronizarHora(d.ahora);
      try { localStorage.setItem(claveCache, JSON.stringify({ t: Date.now(), d: d })); } catch (e) { /* sin espacio */ }
      pintar();
    }).catch(function (e) {
      if (/enlace|acceso/i.test(e.message)) { try { localStorage.removeItem(claveCache); } catch (x) { /* nada */ } return error('No pudimos abrir tu cuenta', e.message); }
      if (!D) error('Sin conexión', e.message); else if (!silencioso) W.avisar('No se pudo actualizar: ' + e.message, 'error');
    });
  }
  // Mostrar al instante lo último que se vio (máximo 24 h) mientras llega la información nueva.
  try { var c = JSON.parse(localStorage.getItem(claveCache) || 'null'); if (c && Date.now() - c.t < 86400000) { D = c.d; W.sincronizarHora(D.ahora + (Date.now() - c.t)); } } catch (e) { /* nada */ }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && D && Date.now() - (D._visto || 0) > 120000) { D._visto = Date.now(); cargar(true); } });

  /* ---------------- estructura ---------------- */
  var NAV = [['inicio', 'Inicio', 'inicio'], ['puntos', 'Mis puntos', 'puntos'], ['sorteos', 'Sorteos', 'boleto'], ['tienda', 'Tienda', 'tienda'], ['avisos', 'Avisos', 'anuncio']];
  function pintar() {
    if (!document.querySelector('.nav')) {
      raiz.innerHTML = '<div class="app"><header class="cabecera"><img class="logo" src="../assets/logo.webp" alt="WhatsHome" width="50" height="30"><h1 id="titulo"></h1><a class="icono-btn" id="contacto" target="_blank" rel="noopener" aria-label="Contactar por WhatsApp" style="color:var(--verde)">' + W.icono('whatsapp') + '</a></header><main class="contenido" id="vista"></main></div>' +
        '<nav class="nav" aria-label="Secciones">' + NAV.map(function (n) { return '<button data-tab="' + n[0] + '">' + W.icono(n[2]) + '<span>' + n[1] + '</span>' + (n[0] === 'avisos' ? '<i class="punto oculto" id="noleidos"></i>' : '') + '</button>'; }).join('') + '</nav>';
      document.querySelector('.nav').onclick = function (ev) { var b = ev.target.closest('[data-tab]'); if (b) irA(b.dataset.tab); };
      document.getElementById('vista').addEventListener('click', alClic);
      window.addEventListener('scroll', function () { document.querySelector('.cabecera').classList.toggle('sombra', scrollY > 4); }, { passive: true });
      W.activarCuentas(alTerminarCuenta);
    }
    document.title = (D.negocio.nombre || 'WhatsHome') + ' · ' + D.cliente.nombre.split(' ')[0];
    var contacto = document.getElementById('contacto');
    if (D.negocio.whatsapp) { contacto.href = W.whatsapp(D.negocio.whatsapp, 'Hola, soy ' + D.cliente.nombre + '. '); contacto.classList.remove('oculto'); } else contacto.classList.add('oculto');
    var noLeidos = D.anuncios.filter(function (a) { return !a.leido; }).length, punto = document.getElementById('noleidos');
    punto.textContent = noLeidos; punto.classList.toggle('oculto', !noLeidos);
    document.querySelectorAll('.nav [data-tab]').forEach(function (b) { b.classList.toggle('activo', b.dataset.tab === tab); });
    var vistas = { inicio: vInicio, puntos: vPuntos, sorteos: vSorteos, tienda: vTienda, avisos: vAvisos };
    document.getElementById('titulo').textContent = { inicio: 'Hola, ' + D.cliente.nombre.split(' ')[0], puntos: 'Mis puntos', sorteos: 'Sorteos y boletos', tienda: 'Promociones y productos', avisos: 'Anuncios y actividades' }[tab];
    document.getElementById('vista').innerHTML = vistas[tab]();
    if (tab === 'avisos') marcarLeidos();
    D.sorteos.forEach(function (s) { var v = null; try { v = localStorage.getItem('wh_revelado_' + s.id); } catch (e) { /* nada */ } if (s.resultado && !v && misBoletos(s.id).length && Date.now() - new Date(s.resultado.fecha).getTime() < 7 * 86400000 && !document.querySelector('.revelar')) revelar(s); });
  }
  function irA(t) { tab = t; pintar(); window.scrollTo(0, 0); }

  /* ---------------- piezas ---------------- */
  var activosSorteo = function () { return D.sorteos.filter(function (s) { return s.estado === 'publicado' || s.estado === 'pausado' || (s.estado === 'cerrado' && !s.resultado); }); };
  var misBoletos = function (sid) { return D.boletos.filter(function (b) { return b.sorteoId === sid; }); };
  function tarjetaSorteo(s, completa) {
    var mios = misBoletos(s.id), activos = mios.filter(function (b) { return b.estado === 'activo'; });
    var llego = new Date(s.fechaSorteo).getTime() <= W.ahora();
    var html = '<div class="tarjeta oscura" style="margin-bottom:12px;padding:0;overflow:hidden">' + (s.foto && completa ? '<div style="aspect-ratio:16/9">' + W.fotoHtml(s.foto, 800, s.titulo) + '</div>' : '') + '<div style="padding:16px"><div class="fila sep"><h3 style="color:#fff">' + esc(s.titulo) + '</h3>' + (s.estado === 'pausado' ? '<span class="chip ambar">En pausa</span>' : '') + '</div>' +
      '<p class="small" style="opacity:.8;margin:4px 0 0">' + esc(s.premios.join(' · ')) + '</p><p class="tiny" style="opacity:.7;margin:4px 0 0">Sorteo: ' + W.fecha(s.fechaSorteo, true) + '</p>';
    if (s.resultado) {
      html += '<div style="margin-top:12px">' + s.resultado.ganadores.map(function (g) { var mio = mios.some(function (b) { return b.id === g.boletoId; }); return '<p style="margin:6px 0">' + esc(g.premio) + ': boleto <b>' + esc(g.numero) + '</b>' + (mio ? ' <span class="chip verde">¡Es tuyo! 🎉</span>' : ' · ' + esc(g.nombre)) + '</p>'; }).join('') + '</div>';
    } else if (llego) {
      html += '<p style="margin:12px 0 0"><b>El tiempo terminó.</b> Esperando el resultado oficial…</p>';
    } else html += W.cuentaHtml(s.fechaSorteo);
    html += '<p class="small" style="margin:12px 0 0">Tus boletos: <b>' + activos.length + '</b></p>';
    if (completa && mios.length) html += '<div class="boletos" style="margin-top:8px">' + mios.map(function (b) { return '<span class="boleto ' + (b.estado !== 'activo' ? 'cancelado' : '') + (b.ganador ? ' ganador' : '') + '" title="' + esc(origen(b.origen)) + '">' + esc(b.numero) + '</span>'; }).join('') + '</div>';
    if (completa && s.descripcion) html += '<p class="small" style="opacity:.85;white-space:pre-line">' + esc(s.descripcion) + '</p>';
    if (!s.resultado && !llego && (s.estado === 'publicado' || s.estado === 'pausado')) html += '<button class="btn bloque" style="margin-top:12px;background:#fff;color:var(--tinta)" data-tablero="' + s.id + '">' + W.icono('boleto') + ' Ver números y elegir los míos</button>';
    if (!s.resultado && !llego && s.estado === 'publicado' && s.canjeModo !== 'ninguno' && s.costoPuntos) html += '<button class="btn rojo bloque" style="margin-top:8px" data-canje="' + s.id + '">Canjear puntos · ' + W.num(s.costoPuntos) + ' por boleto</button>';
    if (s.resultado) html += '<button class="btn bloque" style="margin-top:12px;background:#fff;color:var(--tinta)" data-revelar="' + s.id + '">' + W.icono('sorteo') + ' Ver el sorteo</button>';
    return html + '</div></div>';
  }
  function origen(o) { return { compra: 'Por compra', canje: 'Canje de puntos', promocion: 'Promocional', manual: 'Regalo de WhatsHome' }[o] || o; }
  function tarjetaPromo(p) {
    return '<button class="promo" data-promo="' + p.id + '"><div class="foto">' + W.fotoHtml(p.foto, 700, p.titulo) + '<div class="marcas">' + (esNueva(p.creado) ? '<span class="chip oscuro">Nueva</span>' : '') + (p.descTipo === 'porcentaje' && p.descValor ? '<span class="chip rojo">−' + p.descValor + '%</span>' : p.descTipo === 'monto' && p.descValor ? '<span class="chip rojo">−' + W.dinero(p.descValor) + '</span>' : '') + '</div></div>' +
      '<div style="padding:12px 14px"><b>' + esc(p.titulo) + '</b>' + (p.precioPromo ? '<div class="precio" style="margin-top:2px">' + W.dinero(p.precioPromo) + (p.precioNormal ? '<s>' + W.dinero(p.precioNormal) + '</s>' : '') + '</div>' : '') +
      '<p class="small muted" style="margin:4px 0 0">' + (p.puntosExtra ? '+' + p.puntosExtra + ' puntos extra por pieza · ' : '') + (p.fin ? 'Hasta ' + W.fecha(p.fin) : 'Por tiempo limitado') + '</p></div></button>';
  }
  function tarjetaProd(p) {
    return '<button class="prod" data-prod="' + p.id + '"><div class="foto">' + W.fotoHtml(p.fotos[0], 500, p.nombre) + '<div class="marcas">' + (p.novedad ? '<span class="chip oscuro">Nuevo</span>' : '') + (p.precio.porcentaje ? '<span class="chip rojo">−' + p.precio.porcentaje + '%</span>' : p.oferta ? '<span class="chip rojo">Oferta</span>' : '') + (p.disponibilidad === 'agotado' ? '<span class="chip">Agotado</span>' : '') + '</div></div>' +
      '<div class="info"><span class="nombre">' + esc(p.nombre) + '</span><span class="precio">' + W.dinero(p.precio.final) + (p.precio.ahorro ? '<s>' + W.dinero(p.precio.precio) + '</s>' : '') + '</span>' + (p.puntos ? '<span class="tiny" style="color:var(--rojo);font-weight:700">Gana ' + W.num(p.puntos) + ' puntos</span>' : '') + '</div></button>';
  }
  var esNueva = function (iso) { return iso && Date.now() - new Date(iso).getTime() < 7 * 86400000; };
  function tarjetaAnuncio(a) {
    return '<button class="tarjeta" style="width:100%;border:0;text-align:left;margin-bottom:10px;display:block;padding:0;overflow:hidden' + (a.prioridad === 'alta' ? ';box-shadow:0 0 0 2px var(--rojo)' : '') + '" data-anuncio="' + a.id + '">' + (a.foto ? '<div style="aspect-ratio:16/9">' + W.fotoHtml(a.foto, 700, a.titulo) + '</div>' : '') +
      '<div style="padding:14px"><div class="fila sep"><b>' + (a.prioridad === 'alta' ? '⚠️ ' : '') + esc(a.titulo) + '</b>' + (!a.leido ? '<span class="chip rojo">Nuevo</span>' : '') + '</div><p class="small muted" style="margin:4px 0 0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">' + esc(a.texto) + '</p><p class="tiny muted" style="margin:6px 0 0">' + W.fecha(a.publicarEn || a.creado) + '</p></div></button>';
  }
  function tarjetaActividad(a) {
    var inscrita = D.participaciones.indexOf(a.id) >= 0;
    return '<div class="tarjeta" style="margin-bottom:10px;padding:0;overflow:hidden">' + (a.foto ? '<div style="aspect-ratio:16/9">' + W.fotoHtml(a.foto, 700, a.titulo) + '</div>' : '') + '<div style="padding:14px"><div class="fila sep"><b>' + esc(a.titulo) + '</b>' + (a.puntos ? '<span class="chip rojo">+' + a.puntos + ' pts</span>' : '') + '</div>' +
      (a.inicio ? '<p class="small" style="margin:4px 0 0">' + W.icono('reloj').replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"') + ' ' + W.fecha(a.inicio, true) + '</p>' : '') + (a.descripcion ? '<p class="small muted" style="white-space:pre-line">' + esc(a.descripcion) + '</p>' : '') +
      (inscrita ? '<span class="chip verde">Ya participas</span>' : D.negocio.whatsapp ? '<a class="btn claro chico" target="_blank" rel="noopener" href="' + esc(W.whatsapp(D.negocio.whatsapp, 'Hola, quiero participar en la actividad "' + a.titulo + '". Soy ' + D.cliente.nombre + '.')) + '">Quiero participar</a>' : '') + '</div></div>';
  }

  /* ---------------- vistas ---------------- */
  function vInicio() {
    var c = D.cliente, sort = activosSorteo(), noLeidos = D.anuncios.filter(function (a) { return !a.leido; });
    var avatar = c.foto ? '<span class="avatar" style="width:54px;height:54px;background:#fff"><img src="' + c.foto + '" alt=""></span>' : '<span class="avatar" style="width:54px;height:54px;background:rgba(255,255,255,.18);color:#fff;font-size:20px">' + esc(W.iniciales(c.nombre)) + '</span>';
    var activos = D.boletos.filter(function (b) { return b.estado === 'activo'; }).length;
    return '<div class="tarjeta roja"><div class="fila">' + avatar + '<div class="crece"><p class="small" style="margin:0;opacity:.9">' + esc(D.negocio.nombre) + '</p><h2 style="color:#fff">' + esc(c.nombre) + '</h2></div></div>' +
      '<div class="fila sep" style="margin-top:16px;align-items:flex-end"><div><p class="small" style="margin:0;opacity:.85">Puntos disponibles</p><div class="saldo">' + W.num(D.puntos.saldo) + '</div></div><div class="centro"><p class="small" style="margin:0;opacity:.85">Boletos</p><div style="font:800 30px var(--titulo)">' + activos + '</div></div></div>' +
      (D.reservados ? '<p class="tiny" style="margin:8px 0 0;opacity:.85">' + W.num(D.reservados) + ' puntos apartados en solicitudes de canje.</p>' : '') + '</div>' +
      (noLeidos.length ? '<div class="seccion"><h2>Anuncios importantes</h2><button data-ir="avisos">Ver todos</button></div>' + noLeidos.slice(0, 2).map(tarjetaAnuncio).join('') : '') +
      (sort.length ? '<div class="seccion"><h2>Próximos sorteos</h2><button data-ir="sorteos">Mis boletos</button></div>' + sort.slice(0, 2).map(function (s) { return tarjetaSorteo(s, false); }).join('') : '') +
      (D.promociones.length ? '<div class="seccion"><h2>Promociones</h2><button data-ir="tienda">Ver todas</button></div><div class="carrusel">' + D.promociones.slice(0, 6).map(tarjetaPromo).join('') + '</div>' : '') +
      (D.productos.length ? '<div class="seccion"><h2>Productos nuevos</h2><button data-ir="tienda">Ver catálogo</button></div><div class="productos">' + D.productos.slice(0, 4).map(tarjetaProd).join('') + '</div>' : '') +
      (!noLeidos.length && D.anuncios.length ? '<div class="seccion"><h2>Anuncios</h2><button data-ir="avisos">Ver todos</button></div>' + D.anuncios.slice(0, 1).map(tarjetaAnuncio).join('') : '') +
      (D.actividades.length ? '<div class="seccion"><h2>Próximas actividades</h2><button data-ir="avisos">Ver todas</button></div>' + D.actividades.slice(0, 1).map(tarjetaActividad).join('') : '') +
      '<p class="tiny muted centro" style="margin-top:26px">Este enlace es personal. No lo compartas.<br>Cliente desde ' + W.fecha(c.desde) + '</p>';
  }
  function vPuntos() {
    var p = D.puntos, tiposBonus = { bono: 'Bonificación', promocion: 'Promoción', actividad: 'Actividad', canje: 'Canje', reintegro: 'Reintegro', reverso: 'Corrección', ajuste: 'Ajuste', compra: 'Compra' };
    return '<div class="tarjeta oscura"><p class="small" style="margin:0;opacity:.8">Saldo actual</p><div class="saldo">' + W.num(p.saldo) + '</div><div class="grid2" style="margin-top:14px"><div><p class="tiny" style="margin:0;opacity:.7">Total acumulado</p><b style="font-size:18px">' + W.num(p.acumulado) + '</b></div><div><p class="tiny" style="margin:0;opacity:.7">Total canjeado</p><b style="font-size:18px">' + W.num(p.canjeado) + '</b></div></div></div>' +
      '<div class="seccion"><h2>Historial de puntos</h2></div>' + (D.movimientos.length ? '<div class="lista">' + D.movimientos.map(function (m) { return '<div class="item"><span class="crece">' + esc(m.concepto) + '<br><span class="tiny muted">' + esc(tiposBonus[m.tipo] || m.tipo) + ' · ' + W.fecha(m.fecha, true) + '</span></span><b style="color:' + (m.puntos < 0 ? 'var(--rojo)' : 'var(--verde)') + '">' + (m.puntos > 0 ? '+' : '') + W.num(m.puntos) + '</b></div>'; }).join('') + '</div>' : W.vacioHtml('Aún no tienes movimientos', 'Tus compras te darán puntos.')) +
      '<div class="seccion"><h2>Mis compras</h2></div>' + (D.compras.length ? '<div class="lista">' + D.compras.map(function (c) { return '<div class="item" style="display:block"><div class="fila sep"><b>' + W.fecha(c.fecha, true) + '</b>' + (c.estado === 'cancelada' ? '<span class="chip rojo">Cancelada</span>' : '<span class="small" style="color:var(--verde);font-weight:700">+' + W.num(c.puntos) + ' pts</span>') + '</div><p class="small muted" style="margin:4px 0 0">' + c.lineas.map(function (l) { return l.cantidad + ' × ' + esc(l.nombre); }).join(', ') + '</p><p class="small" style="margin:2px 0 0">Total: <b>' + W.dinero(c.total) + '</b>' + (c.boletos ? ' · ' + c.boletos + ' boleto(s)' : '') + '</p></div>'; }).join('') + '</div>' : W.vacioHtml('Sin compras registradas', ''));
  }
  function vSorteos() {
    var sort = activosSorteo(), pasados = D.sorteos.filter(function (s) { return s.resultado || s.estado === 'finalizado'; });
    var canjes = D.canjes.filter(function (c) { return c.estado === 'pendiente'; });
    return (canjes.length ? '<div class="tarjeta" style="background:var(--ambar2);margin-bottom:12px"><b>Solicitudes de canje en revisión</b>' + canjes.map(function (c) { var s = D.sorteos.filter(function (x) { return x.id === c.sorteoId; })[0]; return '<p class="small" style="margin:4px 0 0">' + c.cantidad + ' boleto(s) · ' + W.num(c.puntos) + ' pts' + (s ? ' · ' + esc(s.titulo) : '') + '</p>'; }).join('') + '</div>' : '') +
      (sort.length ? sort.map(function (s) { return tarjetaSorteo(s, true); }).join('') : W.vacioHtml('No hay sorteos activos', 'Pronto habrá nuevos sorteos.')) +
      (pasados.length ? '<div class="seccion"><h2>Resultados</h2></div>' + pasados.map(function (s) { return tarjetaSorteo(s, true); }).join('') : '') +
      '<p class="tiny muted centro">El ganador lo determina el sistema de WhatsHome en la fecha del sorteo. El resultado oficial aparece aquí.</p>';
  }
  function vTienda() {
    return (D.promociones.length ? '<div class="seccion" style="margin-top:4px"><h2>Promociones</h2></div><div class="carrusel">' + D.promociones.map(tarjetaPromo).join('') + '</div>' : '') +
      '<div class="seccion"><h2>Productos</h2></div>' + (D.productos.length ? '<div class="productos">' + D.productos.map(tarjetaProd).join('') + '</div>' : W.vacioHtml('Muy pronto', 'Aquí verás los productos nuevos.'));
  }
  function vAvisos() {
    return '<div class="seccion" style="margin-top:4px"><h2>Anuncios importantes</h2></div>' + (D.anuncios.length ? D.anuncios.map(tarjetaAnuncio).join('') : W.vacioHtml('Sin anuncios', '')) +
      '<div class="seccion"><h2>Actividades</h2></div>' + (D.actividades.length ? D.actividades.map(tarjetaActividad).join('') : W.vacioHtml('Sin actividades por ahora', ''));
  }

  /* ---------------- detalle y acciones ---------------- */
  function alClic(ev) {
    var b = ev.target.closest('[data-ir],[data-prod],[data-promo],[data-anuncio],[data-canje],[data-tablero],[data-revelar]'); if (!b) return;
    if (b.dataset.ir) return irA(b.dataset.ir);
    if (b.dataset.tablero) return verTablero(sorteoPorId(b.dataset.tablero), false);
    if (b.dataset.revelar) return revelar(sorteoPorId(b.dataset.revelar));
    if (b.dataset.prod) return verProducto(D.productos.filter(function (p) { return p.id === b.dataset.prod; })[0]);
    if (b.dataset.promo) return verPromo(D.promociones.filter(function (p) { return p.id === b.dataset.promo; })[0]);
    if (b.dataset.anuncio) { var a = D.anuncios.filter(function (x) { return x.id === b.dataset.anuncio; })[0]; W.hoja(a.titulo, (a.foto ? '<div style="border-radius:14px;overflow:hidden;margin-bottom:12px">' + W.fotoHtml(a.foto, 900, a.titulo) + '</div>' : '') + '<p style="white-space:pre-line">' + esc(a.texto) + '</p><p class="small muted">Publicado ' + W.fecha(a.publicarEn || a.creado, true) + (a.fin ? ' · vigente hasta ' + W.fecha(a.fin) : '') + '</p>'); if (!a.leido) { a.leido = true; W.enviar('portal.leido', { t: token, anuncios: [a.id] }).catch(function () {}); pintar(); } return; }
    if (b.dataset.canje) return canjear(D.sorteos.filter(function (s) { return s.id === b.dataset.canje; })[0]);
  }
  function contactarBtn(texto) { return D.negocio.whatsapp ? '<a class="btn verde bloque" target="_blank" rel="noopener" href="' + esc(W.whatsapp(D.negocio.whatsapp, texto)) + '">' + W.icono('whatsapp') + ' Preguntar por WhatsApp</a>' : ''; }
  function verProducto(p) {
    var disp = { disponible: ['verde', 'Disponible'], pocas: ['ambar', 'Últimas piezas'], pedido: ['azul', 'Sobre pedido'], agotado: ['', 'Agotado'] }[p.disponibilidad] || ['', ''];
    W.hoja(p.nombre, '<div class="pila"><div class="galeria">' + (p.fotos.length ? p.fotos.map(function (f) { return W.fotoHtml(f, 1000, p.nombre); }).join('') : '<div class="sin-foto" style="aspect-ratio:4/5">' + W.icono('foto') + '</div>') + '</div>' + (p.fotos.length > 1 ? '<p class="tiny muted centro" style="margin:4px 0 0">Desliza para ver ' + p.fotos.length + ' fotos</p>' : '') +
      '<div><div class="fila envolver" style="gap:6px">' + (p.novedad ? '<span class="chip oscuro">Nuevo</span>' : '') + (p.categoria ? '<span class="chip">' + esc(p.categoria) + '</span>' : '') + '<span class="chip ' + disp[0] + '">' + disp[1] + '</span></div>' +
      '<h2 style="margin-top:8px">' + esc(p.nombre) + '</h2>' + (p.marca ? '<p class="small muted" style="margin:2px 0 0">' + esc(p.marca) + '</p>' : '') +
      '<div class="precio" style="font-size:26px;margin-top:6px">' + W.dinero(p.precio.final) + (p.precio.ahorro ? '<s style="font-size:15px">' + W.dinero(p.precio.precio) + '</s> <span class="chip rojo">−' + p.precio.porcentaje + '%</span>' : '') + '</div>' +
      (p.precio.ahorro && p.precio.hasta ? '<p class="small" style="color:var(--rojo);margin:2px 0 0">' + esc(p.precio.texto || 'Precio especial') + ' hasta ' + W.fecha(p.precio.hasta) + '</p>' : p.precio.texto && p.precio.ahorro ? '<p class="small" style="color:var(--rojo)">' + esc(p.precio.texto) + '</p>' : '') +
      (p.puntos ? '<p class="small" style="margin:6px 0 0"><b style="color:var(--rojo)">Gana ' + W.num(p.puntos) + ' puntos</b> por pieza</p>' : '') + '</div>' +
      (p.descripcion ? '<p style="white-space:pre-line">' + esc(p.descripcion) + '</p>' : '') +
      (p.caracteristicas.length ? '<div><h3>Características</h3><ul class="small" style="padding-left:18px">' + p.caracteristicas.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>' : '') +
      (p.specs.length ? '<div><h3>Especificaciones</h3><table class="specs">' + p.specs.map(function (s) { return '<tr><td>' + esc(s.k) + '</td><td>' + esc(s.v) + '</td></tr>'; }).join('') + '</table></div>' : '') +
      (p.variantes.length ? '<div><h3>Opciones</h3><div class="fila envolver" style="gap:6px;margin-top:6px">' + p.variantes.map(function (v) { return '<span class="chip">' + esc(v) + '</span>'; }).join('') + '</div></div>' : '') +
      contactarBtn('Hola, me interesa el producto "' + p.nombre + '" (' + W.dinero(p.precio.final) + '). Soy ' + D.cliente.nombre + '.') + '</div>', { completa: true });
  }
  function verPromo(p) {
    W.hoja(p.titulo, '<div class="pila">' + (p.foto ? '<div style="border-radius:14px;overflow:hidden">' + W.fotoHtml(p.foto, 1000, p.titulo) + '</div>' : '') +
      (p.precioPromo ? '<div class="precio" style="font-size:26px">' + W.dinero(p.precioPromo) + (p.precioNormal ? '<s style="font-size:15px">' + W.dinero(p.precioNormal) + '</s>' : '') + '</div>' : '') +
      (p.descTipo !== 'ninguno' && p.descValor ? '<span class="chip rojo">Descuento ' + (p.descTipo === 'porcentaje' ? p.descValor + '%' : W.dinero(p.descValor)) + '</span>' : '') +
      (p.descripcion ? '<p style="white-space:pre-line">' + esc(p.descripcion) + '</p>' : '') +
      (p.puntosExtra ? '<p><b style="color:var(--rojo)">+' + p.puntosExtra + ' puntos extra</b> por cada pieza de los productos de esta promoción.</p>' : '') +
      (p.requisitos ? '<div class="tarjeta plana small"><b>Requisitos</b><br>' + esc(p.requisitos) + '</div>' : '') +
      '<p class="small muted">' + (p.inicio ? 'Desde ' + W.fecha(p.inicio) + ' ' : '') + (p.fin ? 'hasta ' + W.fecha(p.fin, true) : '') + '</p>' +
      (p.productosInfo.length ? '<h3>Productos de la promoción</h3><div class="productos">' + p.productosInfo.map(function (q) { var full = D.productos.filter(function (x) { return x.id === q.id; })[0]; return full ? tarjetaProd(full) : '<div class="prod"><div class="foto">' + W.fotoHtml(q.foto, 500, q.nombre) + '</div><div class="info"><span class="nombre">' + esc(q.nombre) + '</span><span class="precio">' + W.dinero(q.precio.final) + '</span></div></div>'; }).join('') + '</div>' : '') +
      contactarBtn('Hola, me interesa la promoción "' + p.titulo + '". Soy ' + D.cliente.nombre + '.') + '</div>', { completa: true }).el.addEventListener('click', alClic);
  }
  function sorteoPorId(id) { return D.sorteos.filter(function (s) { return s.id === id; })[0]; }
  function canjear(s) { return verTablero(s, true); }
  /** Tablero del sorteo: números libres, ocupados (sin nombres) y los de la clienta. Puede pedirlos a Mari por WhatsApp o canjearlos con puntos. */
  function verTablero(s, modoCanje) {
    var disponible = D.puntos.saldo - (D.reservados || 0), puedeCanjear = s.estado === 'publicado' && s.canjeModo !== 'ninguno' && s.costoPuntos > 0;
    var maxCanje = puedeCanjear ? Math.floor(Math.max(0, disponible) / s.costoPuntos) : 0;
    var h = W.hoja(s.titulo, '<div class="pila"><p class="small muted" style="margin:0">' + (modoCanje ? 'Elige los números que quieres canjear con tus puntos (' + W.num(s.costoPuntos) + ' por boleto · tienes ' + W.num(Math.max(0, disponible)) + ').' : 'Toca los números libres que te gustan y envíaselos a WhatsHome para que te los aparte.') + '</p><div data-t>' + W.cargandoHtml() + '</div></div>',
      { completa: true, pie: (D.negocio.whatsapp && !modoCanje ? '<button class="btn verde" data-pedir disabled>' + W.icono('whatsapp') + ' Pedir por WhatsApp</button>' : '') + (puedeCanjear ? '<button class="btn rojo" data-canjear disabled>Canjear con puntos</button>' : '') });
    var tb = null, pedir = h.el.querySelector('[data-pedir]'), canjearB = h.el.querySelector('[data-canjear]'), opId = W.idOp();
    var cargarT = function () {
      return W.leer({ accion: 'tablero', t: token, s: s.id }).then(function (t) {
        tb = W.tablero(h.el.querySelector('[data-t]'), t, {
          max: modoCanje ? Math.max(1, maxCanje) : 0,
          alCambiar: function (sel) {
            if (pedir) pedir.disabled = !sel.length;
            if (canjearB) { canjearB.disabled = !sel.length || sel.length > maxCanje; canjearB.textContent = sel.length ? (sel.length > maxCanje ? 'Puntos insuficientes' : 'Canjear ' + sel.length + ' · ' + W.num(sel.length * s.costoPuntos) + ' pts') : 'Canjear con puntos'; }
          },
          alOcupado: function (n, d, mio) { W.avisar(mio ? 'El ' + W.numeroTxt(n, t.digitos) + ' ya es tuyo 🎟️' : 'El ' + W.numeroTxt(n, t.digitos) + ' ya está ocupado.', mio ? 'exito' : 'error', 2500); }
        });
      }).catch(function (e) { h.el.querySelector('[data-t]').innerHTML = W.vacioHtml('No se pudo cargar', e.message); });
    };
    cargarT();
    if (pedir) pedir.onclick = function () {
      var lista = tb.texto();
      window.open(W.whatsapp(D.negocio.whatsapp, 'Hola, soy ' + D.cliente.nombre + '. Para ' + s.titulo + ' quiero los números: ' + lista + '. ¿Me los apartas?'), '_blank', 'noopener');
    };
    if (canjearB) canjearB.onclick = function () {
      var sel = tb.seleccion(), lista = tb.texto(sel);
      W.ocupado(this, function () {
        return W.enviar('portal.canje', { t: token, sorteoId: s.id, numeros: sel }, { opId: opId }).then(function (r) {
          h.cerrar();
          W.avisar(r.pendiente ? 'Solicitud enviada con los números ' + lista + '. Te avisaremos cuando se apruebe.' : '¡Listo! Tus boletos: ' + r.numeros.join(', '), 'exito', 6000);
          cargar(true);
        }).catch(function (e) { W.avisar(e.message, 'error'); opId = W.idOp(); if (/ocupad/.test(e.message)) cargarT(); });
      });
    };
  }
  /** Revelación animada del resultado oficial (los números ya los determinó el servidor; esto solo los muestra). */
  function revelar(s) {
    if (!s || !s.resultado) return;
    var mios = {}; misBoletos(s.id).forEach(function (b) { mios[b.id] = true; });
    var dig = String(s.totalBoletos || 1).length, g = s.resultado.ganadores, i = 0;
    var capa = document.createElement('div'); capa.className = 'revelar';
    capa.innerHTML = '<button class="cerrar" aria-label="Cerrar" style="position:absolute;top:16px;right:16px">' + W.icono('cerrar') + '</button><p class="small" style="opacity:.8;margin:0">' + esc(s.titulo) + '</p><h2 data-premio style="color:#fff;margin:6px 0 0"></h2><div class="ganadora" data-num>—</div><p data-quien style="min-height:24px"></p><button class="btn rojo" data-sig style="visibility:hidden">Siguiente premio</button>';
    document.body.appendChild(capa);
    var cerrar = function () { capa.remove(); }, numEl = capa.querySelector('[data-num]');
    capa.querySelector('.cerrar').onclick = cerrar;
    var uno = function () {
      var x = g[i]; capa.querySelector('[data-premio]').textContent = x.premio; capa.querySelector('[data-quien]').textContent = ''; capa.querySelector('[data-sig]').style.visibility = 'hidden';
      var inicio = Date.now(), dur = 2600;
      (function girar() {
        var t = (Date.now() - inicio) / dur;
        if (t < 1) { numEl.textContent = String(1 + Math.floor(Math.random() * (s.totalBoletos || 99))).padStart(dig, '0'); numEl.style.opacity = .55 + .45 * t; return setTimeout(girar, 40 + 220 * t * t); }
        numEl.style.opacity = 1; numEl.textContent = x.numero;
        capa.querySelector('[data-quien]').innerHTML = mios[x.boletoId] ? '<span class="chip verde" style="font-size:16px">¡Es tu boleto! 🎉</span>' : esc(x.nombre);
        var sig = capa.querySelector('[data-sig]');
        if (++i < g.length) { sig.style.visibility = 'visible'; sig.onclick = uno; } else { sig.style.visibility = 'visible'; sig.textContent = 'Cerrar'; sig.onclick = cerrar; }
      })();
    };
    uno();
    try { localStorage.setItem('wh_revelado_' + s.id, '1'); } catch (e) { /* nada */ }
  }
  function marcarLeidos() {
    var ids = D.anuncios.filter(function (a) { return !a.leido; }).map(function (a) { return a.id; });
    if (!ids.length) return;
    setTimeout(function () {
      W.enviar('portal.leido', { t: token, anuncios: ids }).then(function () { D.anuncios.forEach(function (a) { a.leido = true; }); var p = document.getElementById('noleidos'); if (p) p.classList.add('oculto'); }).catch(function () {});
    }, 1500);
  }
  /** Al llegar a cero no se declara ganador: se consulta al servidor (pocas veces) hasta que publique el resultado oficial. */
  function alTerminarCuenta() {
    if (reintentosResultado >= 4) return;
    reintentosResultado++;
    setTimeout(function () { cargar(true); }, 15000 * reintentosResultado);
    pintar();
  }
  // Arranque al final, cuando todas las funciones y constantes ya existen.
  if (D) pintar();
  cargar();
})();
