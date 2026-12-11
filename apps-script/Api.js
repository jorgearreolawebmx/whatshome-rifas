/**
 * Api.js: puntos de entrada de la aplicación web.
 *  GET  ?accion=ping | portal&t=TOKEN                       (lectura, respuesta JSON con CORS)
 *  POST {accion, sesion, datos, opId}                      (texto plano para evitar la verificación previa CORS)
 * Toda operación administrativa valida la sesión y el permiso en el servidor.
 */
function doGet(e) {
  var p = (e && e.parameter) || {};
  return responder_(function () {
    var accion = p.accion || 'ping';
    if (accion === 'ping') return { version: WH_VERSION, instalado: estadoAcceso_().instalado, ahora: Date.now() };
    if (accion === 'portal') return portal_(p.t);
    if (accion === 'tablero') return tablero_(String(p.s || ''), clientePorToken_(p.t).id, false);
    throw new Error('Acción desconocida.');
  });
}

function doPost(e) {
  var cuerpo;
  try { cuerpo = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return salida_({ ok: false, error: 'Solicitud inválida.' }); }
  return responder_(function () { return atender_(cuerpo); });
}

function responder_(fn) {
  try {
    var datos = fn();
    return salida_({ ok: true, datos: datos });
  } catch (err) {
    if (!err.sesion && !/^(Usuario o contraseña|Tu sesión|Demasiados intentos|Este enlace|Este acceso)/.test(mensaje_(err))) console.error(err && err.stack ? err.stack : err);
    return salida_({ ok: false, error: mensaje_(err), sesion: !!err.sesion, ocupado: !!err.ocupado });
  }
}
function salida_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* Acciones administrativas: [módulo, función, escribe] */
var WH_ACCIONES = {
  'resumen': ['inicio', function (c, d) { return resumen_(); }],
  'clientes.listar': ['clientes', function (c, d) { return listarClientes_(d); }],
  'clientes.ver': ['clientes', function (c, d) { return verCliente_(d.id); }],
  'clientes.guardar': ['clientes', guardarCliente_, 1],
  'clientes.estado': ['clientes', estadoCliente_, 1],
  'clientes.eliminar': ['clientes', eliminarCliente_, 1],
  'clientes.enlace': ['clientes', enlaceCliente_, 1],
  'categorias.listar': ['productos', function () { return listarCategorias_(); }],
  'categorias.guardar': ['productos', guardarCategoria_, 1],
  'categorias.eliminar': ['productos', eliminarCategoria_, 1],
  'productos.listar': ['productos', function (c, d) { return listarProductos_(d); }],
  'productos.guardar': ['productos', guardarProducto_, 1],
  'productos.estado': ['productos', function (c, d) { return estadoGenerico_(c, 'productos', d, 'producto'); }, 1],
  'productos.eliminar': ['productos', eliminarProducto_, 1],
  'fotos.subir': ['fotos', subirFoto_, 2],
  'fotos.listar': ['fotos', function (c, d) { return listarFotos_(d); }],
  'fotos.datos': ['fotos', function (c, d) { return datosFoto_(d); }],
  'fotos.usos': ['fotos', function (c, d) { return usosFoto_(d.id); }],
  'fotos.estado': ['fotos', estadoFoto_, 1],
  'fotos.reemplazar': ['fotos', reemplazarFoto_, 1],
  'compras.calcular': ['compras', function (c, d) { return calcularCompra_(d); }],
  'compras.registrar': ['compras', registrarCompra_, 1],
  'compras.listar': ['compras', function (c, d) { return listarCompras_(d); }],
  'compras.cancelar': ['compras', cancelarCompra_, 1],
  'compras.eliminar': ['compras', eliminarCompra_, 1],
  'reglas.listar': ['puntos', function () { return filas_('reglas').filter(function (r) { return r.estado !== 'eliminada'; }); }],
  'reglas.guardar': ['puntos', guardarRegla_, 1],
  'reglas.eliminar': ['puntos', function (c, d) { return conBloqueo_(function () { actualizar_('reglas', requerido_('reglas', d.id), { estado: 'eliminada' }); auditar_(c.usuario.id, 'eliminar-regla', 'reglas', d.id, ''); return { ok: true }; }); }, 1],
  'puntos.ajuste': ['puntos', ajustePuntos_, 1],
  'puntos.movimientos': ['puntos', function (c, d) { return listarMovimientos_(d); }],
  'sorteos.listar': ['sorteos', function (c, d) { return listarSorteos_(d); }],
  'sorteos.guardar': ['sorteos', guardarSorteo_, 1],
  'sorteos.estado': ['sorteos', estadoSorteo_, 1],
  'sorteos.participantes': ['sorteos', function (c, d) { return participantesSorteo_(d); }],
  'sorteos.tablero': ['sorteos', function (c, d) { return tablero_(d.id, '', true); }],
  'sorteos.realizar': ['sorteos', realizarSorteo_, 1],
  'sorteos.eliminar': ['sorteos', eliminarSorteo_, 1],
  'boletos.asignar': ['canjes', asignarManual_, 1],
  'boletos.cancelar': ['canjes', cancelarBoleto_, 1],
  'canjes.listar': ['canjes', function (c, d) { return listarCanjes_(d); }],
  'canjes.crear': ['canjes', function (c, d) { return conBloqueo_(function () { return canjear_(d.clienteId, d.sorteoId, d.cantidad, 'panel', c.usuario.id, d.prueba, d.numeros); }); }, 1],
  'canjes.resolver': ['canjes', resolverCanje_, 1],
  'promociones.listar': ['promociones', function (c, d) { return listarPublicaciones_('promociones', d); }],
  'promociones.guardar': ['promociones', function (c, d) { return guardarPublicacion_(c, 'promociones', 'promocion', d); }, 1],
  'promociones.estado': ['promociones', function (c, d) { return estadoGenerico_(c, 'promociones', d, 'promocion'); }, 1],
  'promociones.eliminar': ['promociones', function (c, d) { return eliminarPublicacion_(c, 'promociones', 'promocion', d); }, 1],
  'anuncios.listar': ['anuncios', function (c, d) { return listarPublicaciones_('anuncios', d); }],
  'anuncios.guardar': ['anuncios', function (c, d) { return guardarPublicacion_(c, 'anuncios', 'anuncio', d); }, 1],
  'anuncios.estado': ['anuncios', function (c, d) { return estadoGenerico_(c, 'anuncios', d, 'anuncio'); }, 1],
  'anuncios.eliminar': ['anuncios', function (c, d) { return eliminarPublicacion_(c, 'anuncios', 'anuncio', d); }, 1],
  'actividades.listar': ['actividades', function (c, d) { return listarPublicaciones_('actividades', d); }],
  'actividades.guardar': ['actividades', function (c, d) { return guardarPublicacion_(c, 'actividades', 'actividad', d); }, 1],
  'actividades.estado': ['actividades', function (c, d) { return estadoGenerico_(c, 'actividades', d, 'actividad'); }, 1],
  'actividades.eliminar': ['actividades', function (c, d) { return eliminarPublicacion_(c, 'actividades', 'actividad', d); }, 1],
  'actividades.participar': ['actividades', registrarParticipacion_, 1],
  'actividades.cancelarParticipacion': ['actividades', cancelarParticipacion_, 1],
  'actividades.participantes': ['actividades', function (c, d) { return participantesActividad_(d); }],
  'reportes': ['reportes', function (c, d) { return reportes_(d); }],
  'auditoria': ['auditoria', function (c, d) { return auditoria_(d); }],
  'respaldos.listar': ['ajustes', function () { return listarRespaldos_(); }],
  'respaldos.crear': ['ajustes', function (c, d) { return crearRespaldo_(c.usuario.id, 'manual'); }, 2],
  'ajustes.ver': ['inicio', function (c) { var a = ajustes_(); a.segmentos = JSON.parse(a.segmentos || '[]'); if (c.usuario.rol === 'admin') { a.drive = carpetaRaiz_().getUrl(); a.hoja = hoja_().getUrl(); } a.version = WH_VERSION; return a; }],
  'ajustes.guardar': ['ajustes', guardarAjustes_, 1],
  'ajustes.recargar': ['ajustes', function (c) { Object.keys(WH_TABLAS).forEach(subirVersion_); auditar_(c.usuario.id, 'recargar-datos', '', '', ''); return { ok: true }; }, 1],
  'usuarios.listar': ['usuarios', function () { return listarUsuarios_(); }],
  'usuarios.guardar': ['usuarios', guardarUsuario_, 2],
  'usuarios.eliminar': ['usuarios', eliminarUsuario_, 2],
  'cuenta.clave': ['inicio', cambiarClave_, 2],
  'sesion.cerrar': ['inicio', function (c) { return cerrarSesion_(c, false); }, 2],
  'sesion.cerrarTodas': ['inicio', function (c) { return cerrarSesion_(c, true); }, 2],
  'sesion.yo': ['inicio', function (c) { return { usuario: perfilUsuario_(c.usuario), expira: c.sesion.expira }; }]
};

function atender_(b) {
  var accion = String(b.accion || ''), d = b.datos || {};
  // Públicas
  if (accion === 'acceso.estado') return estadoAcceso_();
  if (accion === 'acceso.instalar') return instalar_(d);
  if (accion === 'acceso.login') return login_(d);
  if (accion === 'acceso.recuperar') return solicitarRecuperacion_();
  if (accion === 'acceso.confirmarRecuperacion') return confirmarRecuperacion_(d);
  if (accion === 'portal.leido') return portalLeido_(d);
  if (accion === 'portal.canje') return idempotente_(b.opId, accion, function () { return portalCanje_(d); });
  if (accion === 'autoprueba') return autoprueba_(d);
  // Administrativas
  var def = WH_ACCIONES[accion];
  if (!def) throw new Error('Acción desconocida.');
  var ctx = sesionValida_(b.sesion);
  permitir_(ctx, def[0]);
  if (!def[2]) return def[1](ctx, d);
  if (!b.opId || !/^[\w-]{12,80}$/.test(b.opId)) throw new Error('Falta el identificador de la operación.');
  if (def[2] === 1) respaldoDiario_(ctx.usuario.id);
  d.opId = b.opId;
  // Tipo 2 (subidas, contraseñas): hacen su trabajo pesado fuera del bloqueo.
  if (def[2] === 2) { var previa = operacionPrevia_(b.opId); if (previa) return previa; var r2 = def[1](ctx, d); conBloqueo_(function () { guardarOperacion_(b.opId, accion, r2); }); return r2; }
  return idempotente_(b.opId, accion, function () { return def[1](ctx, d); });
}
/** Ejecuta una sola vez por opId, dentro del bloqueo (evita compras o canjes duplicados por doble toque o reintentos). */
function idempotente_(opId, accion, fn) {
  if (!opId || !/^[\w-]{12,80}$/.test(opId)) throw new Error('Falta el identificador de la operación.');
  return conBloqueo_(function () {
    var previa = operacionPrevia_(opId);
    if (previa) return previa;
    var r = fn();
    guardarOperacion_(opId, accion, r);
    return r;
  });
}
function guardarAjustes_(ctx, d) {
  return conBloqueo_(function () {
    var cambios = {};
    if ('negocio' in d) cambios.negocio = texto_(d.negocio, 60, 'Escribe el nombre del negocio.');
    if ('lema' in d) cambios.lema = texto_(d.lema, 100, 'Lema demasiado largo.', true);
    if ('whatsapp' in d) { cambios.whatsapp = telefonoNormal_(d.whatsapp).replace(/^\+/, ''); if (cambios.whatsapp && cambios.whatsapp.length < 10) throw new Error('Escribe el WhatsApp con lada (10 dígitos o más).'); }
    if ('sesionHoras' in d) cambios.sesionHoras = String(entero_(d.sesionHoras, 'La sesión debe durar de 1 a 720 horas.', 1, 720));
    if ('maxIntentos' in d) cambios.maxIntentos = String(entero_(d.maxIntentos, 'Intentos permitidos: de 3 a 20.', 3, 20));
    if ('bloqueoMinutos' in d) cambios.bloqueoMinutos = String(entero_(d.bloqueoMinutos, 'Bloqueo de 5 a 1440 minutos.', 5, 1440));
    if ('fotosPublicas' in d) cambios.fotosPublicas = d.fotosPublicas === 'no' ? 'no' : 'si';
    if ('segmentos' in d) cambios.segmentos = JSON.stringify(lista_(d.segmentos, 30).map(function (s) { return texto_(s, 40, 'Segmento inválido.'); }));
    Object.keys(cambios).forEach(function (k) { guardarAjuste_(k, cambios[k]); });
    auditar_(ctx.usuario.id, 'ajustes', 'ajustes', '', cambios);
    return ajustes_();
  });
}

/* ------------------------------------------------------------------ autoprueba de instalación
 * Solo funciona ANTES de crear la contraseña administrativa (instalación nueva). Permite
 * comprobar el despliegue real de punta a punta y después borra todo lo que creó.
 * Cuando la administradora crea su contraseña, este punto de entrada queda deshabilitado. */
function autoprueba_(d) {
  if (instalado_()) throw new Error('La autoprueba solo está disponible antes de la instalación.');
  var c = CacheService.getScriptCache(), n = Number(c.get('autoprueba') || 0);
  if (n > 60) throw new Error('Demasiadas autopruebas. Espera una hora.');
  c.put('autoprueba', String(n + 1), 3600);
  var ctx = { usuario: { id: 'autoprueba', rol: 'admin', nombre: 'Autoprueba' }, sesion: { id: 'autoprueba' } };
  var reg = JSON.parse(prop_('AUTOPRUEBA') || '{}');
  var guardarReg = function () { setProp_('AUTOPRUEBA', JSON.stringify(reg)); };
  var paso = String(d.paso || '');
  if (paso === 'crear') {
    if (reg.cliente) throw new Error('Ya hay una autoprueba activa. Ejecuta el paso limpiar primero.');
    prepararDrive_();
    Object.keys(WH_TABLAS).forEach(pestana_);
    var foto = d.imagen ? subirFoto_(ctx, { categoria: 'Productos', nombre: 'autoprueba', web: d.imagen, mini: d.imagen, hash: d.hash, formato: 'image/webp', ancho: d.ancho, alto: d.alto, prueba: true }).foto : null;
    reg.foto = foto ? foto.id : ''; guardarReg();
    var cli = guardarCliente_(ctx, { nombre: 'Prueba Automática Antigua', telefono: '0000000001', prueba: true });
    reg.cliente = cli.id; guardarReg();
    var prod = guardarProducto_(ctx, { nombre: 'Olla de prueba automática', descripcion: 'Producto creado por la autoprueba.', precio: 1000, descTipo: 'porcentaje', descValor: 10, puntos: 50, estado: 'publicado', novedad: true, fotos: foto ? [foto.id] : [], specs: [{ k: 'Material', v: 'Acero' }, { k: 'Capacidad', v: '5 L' }], prueba: true });
    reg.producto = prod.id; guardarReg();
    var regla = guardarRegla_(ctx, { nombre: 'Autoprueba: 1 punto por cada $100', tipo: 'importe', valor: 1, monto: 100 });
    reg.regla = regla.id; guardarReg();
    var promo = guardarPublicacion_(ctx, 'promociones', 'promocion', { titulo: 'Promoción de autoprueba', descripcion: 'Visible para todos.', productos: [prod.id], puntosExtra: 5, estado: 'publicado', fotoId: foto ? foto.id : '', prueba: true });
    reg.promocion = promo.id; guardarReg();
    var anuncio = guardarPublicacion_(ctx, 'anuncios', 'anuncio', { titulo: 'Anuncio de autoprueba', texto: 'Comprobación del despliegue.', prioridad: 'alta', estado: 'publicado', prueba: true });
    reg.anuncio = anuncio.id; guardarReg();
    var act = guardarPublicacion_(ctx, 'actividades', 'actividad', { titulo: 'Actividad de autoprueba', descripcion: 'Otorga puntos.', puntos: 20, estado: 'publicado', prueba: true });
    reg.actividad = act.id; guardarReg();
    var sorteo = guardarSorteo_(ctx, { titulo: 'Sorteo de autoprueba', premios: ['Premio 1', 'Premio 2'], totalBoletos: 50, costoPuntos: 10, canjeModo: 'automatico', maxPorCliente: 30, boletosCompraMonto: 500, boletosCompraCantidad: 1, fechaSorteo: new Date(Date.now() + (Number(d.segundos) || 120) * 1000).toISOString(), prueba: true });
    reg.sorteo = sorteo.id; guardarReg();
    estadoSorteo_(ctx, { id: sorteo.id, estado: 'publicado' });
    var compra = registrarCompra_(ctx, { clienteId: cli.id, items: [{ productoId: prod.id, cantidad: 2 }], prueba: true });
    registrarParticipacion_(ctx, { actividadId: act.id, clienteId: cli.id });
    var cli2 = guardarCliente_(ctx, { nombre: 'Prueba Automática Nueva', telefono: '0000000002', prueba: true });
    reg.cliente2 = cli2.id; guardarReg();
    return { token: buscar_('clientes', cli.id).token, token2: buscar_('clientes', cli2.id).token, compra: compra, sorteo: sorteo.id, foto: foto };
  }
  if (paso === 'editar') {
    var antes = verCliente_(reg.cliente);
    guardarCliente_(ctx, { id: reg.cliente, nombre: 'Prueba Automática Editada', telefono: '0000000009', alias: 'prueba-editada' });
    var despues = verCliente_(reg.cliente);
    return { comprasAntes: antes.compras.length, comprasDespues: despues.compras.length, saldoAntes: antes.cliente.saldo, saldoDespues: despues.cliente.saldo, alias: despues.cliente.alias, mismoId: antes.cliente.id === despues.cliente.id };
  }
  if (paso === 'cancelar') {
    var compraId = filas_('compras').filter(function (x) { return x.clienteId === reg.cliente; })[0].id;
    return { cancelacion: cancelarCompra_(ctx, { id: compraId, motivo: 'Autoprueba de cancelación' }), auditoria: auditoria_({ lim: 5 }).filas.map(function (a) { return a.accion; }) };
  }
  if (paso === 'sortear') return realizarSorteo_(ctx, { id: reg.sorteo });
  if (paso === 'revocar') {
    var viejo = buscar_('clientes', reg.cliente).token;
    enlaceCliente_(ctx, { id: reg.cliente, op: 'nuevo', motivo: 'Autoprueba' });
    return { viejo: viejo, nuevo: buscar_('clientes', reg.cliente).token };
  }
  if (paso === 'limpiar') return limpiarAutoprueba_(reg);
  throw new Error('Paso desconocido.');
}
function limpiarAutoprueba_(reg) {
  return conBloqueo_(function () {
    var clientes = [reg.cliente, reg.cliente2].filter(Boolean), borrados = {};
    var quitar = function (tabla, cond) {
      var lista = filas_(tabla).filter(cond);
      if (lista.length) { borrarFilas_(tabla, lista); borrados[tabla] = lista.length; }
    };
    var compras = filas_('compras').filter(function (x) { return clientes.indexOf(x.clienteId) >= 0; }).map(function (x) { return x.id; });
    quitar('detalles', function (x) { return compras.indexOf(x.compraId) >= 0; });
    quitar('compras', function (x) { return compras.indexOf(x.id) >= 0; });
    quitar('movimientos', function (x) { return clientes.indexOf(x.clienteId) >= 0; });
    quitar('boletos', function (x) { return x.sorteoId === reg.sorteo || clientes.indexOf(x.clienteId) >= 0; });
    quitar('canjes', function (x) { return x.sorteoId === reg.sorteo || clientes.indexOf(x.clienteId) >= 0; });
    quitar('participaciones', function (x) { return x.actividadId === reg.actividad || clientes.indexOf(x.clienteId) >= 0; });
    quitar('lecturas', function (x) { return x.anuncioId === reg.anuncio || clientes.indexOf(x.clienteId) >= 0; });
    quitar('enlaces', function (x) { return clientes.indexOf(x.clienteId) >= 0; });
    quitar('clientes', function (x) { return clientes.indexOf(x.id) >= 0; });
    quitar('productos', function (x) { return x.id === reg.producto; });
    quitar('promociones', function (x) { return x.id === reg.promocion; });
    quitar('anuncios', function (x) { return x.id === reg.anuncio; });
    quitar('actividades', function (x) { return x.id === reg.actividad; });
    quitar('sorteos', function (x) { return x.id === reg.sorteo; });
    quitar('reglas', function (x) { return x.id === reg.regla; });
    var ids = [reg.producto, reg.promocion, reg.anuncio, reg.actividad, reg.sorteo];
    quitar('publicaciones', function (x) { return ids.indexOf(x.refId) >= 0; });
    var f = reg.foto ? buscar_('fotos', reg.foto) : null;
    if (f) { [f.webId, f.miniId, f.originalId].forEach(function (id) { if (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* ya no existe */ } } }); quitar('fotos', function (x) { return x.id === reg.foto; }); }
    delProp_('AUTOPRUEBA');
    auditar_('autoprueba', 'limpiar-autoprueba', '', '', borrados);
    return { borrados: borrados };
  });
}

/** Ejecuta esta función una vez desde el editor para autorizar los permisos de Hojas y Drive. */
function autorizar() {
  Object.keys(WH_TABLAS).forEach(pestana_);
  var url = prepararDrive_();
  console.log('WhatsHome listo. Carpeta de Drive: ' + url + ' · Hoja: ' + hoja_().getUrl());
  return url;
}
