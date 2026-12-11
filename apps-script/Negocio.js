/**
 * Negocio.js: clientes, enlaces privados, catálogo, fotografías, compras,
 * motor de puntos, canjes, boletos, sorteos, promociones, anuncios,
 * actividades, reportes, respaldos y el portal de cada cliente.
 */

/* ------------------------------------------------------------------ visibilidad y precios */
function publicadoAhora_(o, ahora) {
  if (o.estado !== 'publicado' && o.estado !== 'programado') return false;
  if (o.publicarEn && tiempo_(o.publicarEn) > ahora) return false;
  if (o.fin && tiempo_(o.fin) <= ahora) return false;
  return true;
}
/** Estado efectivo que ve la administradora (programado → publicado cuando llega la fecha, vencido al terminar). */
function estadoEfectivo_(o, ahora) {
  if ((o.estado === 'publicado' || o.estado === 'programado') && o.publicarEn && tiempo_(o.publicarEn) > ahora) return 'programado';
  if ((o.estado === 'publicado' || o.estado === 'programado') && o.fin && tiempo_(o.fin) <= ahora) return 'vencido';
  if (o.estado === 'programado') return 'publicado';
  return o.estado;
}
function descuentoVigente_(p, ahora) {
  if (!p.descTipo || p.descTipo === 'ninguno' || !(p.descValor > 0)) return false;
  if (p.descInicio && tiempo_(p.descInicio) > ahora) return false;
  if (p.descFin && tiempo_(p.descFin) <= ahora) return false;
  return true;
}
function precioFinal_(p, ahora) {
  var precio = Number(p.precio) || 0;
  if (!descuentoVigente_(p, ahora)) return { precio: precio, final: precio, ahorro: 0, porcentaje: 0 };
  var final = precio;
  if (p.descTipo === 'porcentaje') final = precio * (1 - Math.min(p.descValor, 100) / 100);
  else if (p.descTipo === 'monto') final = precio - p.descValor;
  else if (p.descTipo === 'precio') final = p.descValor;
  final = Math.max(0, redondear_(final));
  return { precio: precio, final: final, ahorro: redondear_(precio - final), porcentaje: precio > 0 ? Math.round((precio - final) / precio * 100) : 0, hasta: p.descFin || '', texto: p.descTexto || '' };
}

/* ------------------------------------------------------------------ saldos */
function saldos_() {
  var m = {};
  filas_('movimientos').forEach(function (x) {
    var s = m[x.clienteId] || (m[x.clienteId] = { saldo: 0, acumulado: 0, canjeado: 0 });
    s.saldo += x.puntos;
    if (x.tipo === 'canje') s.canjeado -= x.puntos;
    else if (x.tipo === 'reintegro') s.canjeado -= x.puntos;
    else if (x.puntos > 0) s.acumulado += x.puntos;
    else if (x.tipo === 'reverso' || x.tipo === 'ajuste') s.acumulado += x.puntos;
  });
  return m;
}
function saldo_(clienteId) { return saldos_()[clienteId] || { saldo: 0, acumulado: 0, canjeado: 0 }; }
function puntosReservados_(clienteId) {
  return filas_('canjes').filter(function (c) { return c.clienteId === clienteId && c.estado === 'pendiente'; }).reduce(function (a, c) { return a + c.puntos; }, 0);
}
function movimiento_(clienteId, tipo, puntos, concepto, refTipo, refId, usuario, prueba) {
  if (!puntos) return null;
  return insertar_('movimientos', [{ clienteId: clienteId, fecha: ahoraIso_(), tipo: tipo, puntos: Math.round(puntos), concepto: concepto, refTipo: refTipo || '', refId: refId || '', usuario: usuario || '', prueba: !!prueba }])[0];
}

/* ------------------------------------------------------------------ clientes */
function vistaCliente_(c, saldos) {
  var s = (saldos || {})[c.id] || { saldo: 0, acumulado: 0, canjeado: 0 };
  return { id: c.id, nombre: c.nombre, telefono: c.telefono, correo: c.correo, alias: c.alias, fotoId: c.fotoId, segmentos: c.segmentos || [], notas: c.notas, estado: c.estado, acceso: c.acceso, token: c.token, creado: c.creado, saldo: s.saldo, acumulado: s.acumulado, canjeado: s.canjeado };
}
function listarClientes_(d) {
  var q = slug_(d.q || '').replace(/-/g, ' '), tel = telefonoNormal_(d.q || '');
  var lista = filas_('clientes').filter(function (c) {
    if (d.estado && d.estado !== 'todos' && c.estado !== d.estado) return false;
    if (!d.estado && c.estado === 'eliminado') return false;
    if (!q) return true;
    var texto = slug_(c.nombre + ' ' + c.alias + ' ' + c.correo).replace(/-/g, ' ');
    return texto.indexOf(q) >= 0 || (tel.length >= 3 && telefonoNormal_(c.telefono).indexOf(tel) >= 0);
  }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
  var off = Number(d.off) || 0, lim = Math.min(Number(d.lim) || 30, 100), saldos = saldos_();
  return { total: lista.length, off: off, filas: lista.slice(off, off + lim).map(function (c) { return vistaCliente_(c, saldos); }) };
}
function verCliente_(id) {
  var c = requerido_('clientes', id, 'No se encontró el cliente.');
  var sorteos = porId_(filas_('sorteos'));
  var compras = filas_('compras').filter(function (x) { return x.clienteId === id && x.estado !== 'eliminada'; }).sort(porFechaDesc_('fecha'));
  var detalles = filas_('detalles');
  return {
    cliente: vistaCliente_(c, saldos_()),
    compras: compras.slice(0, 50).map(function (x) { return vistaCompra_(x, detalles); }),
    movimientos: filas_('movimientos').filter(function (m) { return m.clienteId === id; }).sort(porFechaDesc_('fecha')).slice(0, 100),
    boletos: filas_('boletos').filter(function (b) { return b.clienteId === id; }).map(function (b) { return vistaBoleto_(b, sorteos[b.sorteoId]); }),
    canjes: filas_('canjes').filter(function (x) { return x.clienteId === id; }).sort(porFechaDesc_('creado')),
    actividades: filas_('participaciones').filter(function (p) { return p.clienteId === id; }),
    enlaces: filas_('enlaces').filter(function (e) { return e.clienteId === id; }).map(function (e) { return { id: e.id, estado: e.estado, creado: e.creado, revocado: e.revocado, motivo: e.motivo }; }),
    lecturas: filas_('lecturas').filter(function (l) { return l.clienteId === id; }).length
  };
}
function porFechaDesc_(campo) { return function (a, b) { return String(b[campo]).localeCompare(String(a[campo])); }; }
function aliasUnico_(base, excluirId) {
  var alias = slug_(base) || 'cliente', usados = {};
  filas_('clientes').forEach(function (c) { if (c.id !== excluirId) usados[c.alias] = true; });
  if (!usados[alias]) return alias;
  for (var i = 2; i < 1000; i++) if (!usados[alias + '-' + i]) return alias + '-' + i;
  return alias + '-' + aleatorioHex_(4);
}
function guardarCliente_(ctx, d) {
  return conBloqueo_(function () {
    var nombre = texto_(d.nombre, 100, 'Escribe el nombre completo.');
    var telefono = texto_(d.telefono, 30, 'Teléfono inválido.', true);
    var correo = texto_(d.correo, 150, 'Correo inválido.', true).toLowerCase();
    if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) throw new Error('Escribe un correo válido o déjalo vacío.');
    var tel = telefonoNormal_(telefono);
    if (tel && tel.replace(/\D/g, '').length < 8) throw new Error('El teléfono debe tener al menos 8 dígitos.');
    var duplicado = filas_('clientes').filter(function (c) { return c.id !== d.id && c.estado !== 'eliminado' && tel && telefonoNormal_(c.telefono).slice(-10) === tel.slice(-10); })[0];
    if (duplicado) throw new Error('Ya existe un cliente con ese teléfono: ' + duplicado.nombre + '.');
    var segmentos = lista_(d.segmentos, 10).map(function (s) { return texto_(s, 40, 'Segmento inválido.'); });
    var datos = { nombre: nombre, telefono: telefono, correo: correo, notas: texto_(d.notas, 1000, 'Notas demasiado largas.', true), segmentos: segmentos, fotoId: texto_(d.fotoId, 40, 'Foto inválida.', true), actualizado: ahoraIso_() };
    if (d.id) {
      var c = requerido_('clientes', d.id, 'No se encontró el cliente.');
      datos.alias = d.alias ? aliasUnico_(d.alias, c.id) : c.alias;
      var antes = { nombre: c.nombre, telefono: c.telefono, alias: c.alias };
      actualizar_('clientes', c, datos);
      auditar_(ctx.usuario.id, 'editar-cliente', 'clientes', c.id, { antes: antes, despues: { nombre: nombre, telefono: telefono, alias: datos.alias } });
      return vistaCliente_(c, saldos_());
    }
    datos.alias = aliasUnico_(d.alias || nombre);
    datos.estado = 'activo'; datos.acceso = 'activo'; datos.token = aleatorioHex_(40); datos.creado = ahoraIso_(); datos.prueba = !!d.prueba;
    var nuevo = insertar_('clientes', [datos])[0];
    insertar_('enlaces', [{ clienteId: nuevo.id, token: nuevo.token, estado: 'activo', creado: ahoraIso_() }]);
    auditar_(ctx.usuario.id, 'crear-cliente', 'clientes', nuevo.id, { nombre: nombre });
    return vistaCliente_(buscar_('clientes', nuevo.id), saldos_());
  });
}
function estadoCliente_(ctx, d) {
  return conBloqueo_(function () {
    var c = requerido_('clientes', d.id, 'No se encontró el cliente.');
    var estado = d.estado === 'inactivo' ? 'inactivo' : 'activo';
    actualizar_('clientes', c, { estado: estado, actualizado: ahoraIso_() });
    auditar_(ctx.usuario.id, estado === 'activo' ? 'reactivar-cliente' : 'desactivar-cliente', 'clientes', c.id, '');
    return { id: c.id, estado: estado };
  });
}
function eliminarCliente_(ctx, d) {
  return conBloqueo_(function () {
    var c = requerido_('clientes', d.id, 'No se encontró el cliente.');
    var tieneHistorial = filas_('compras').some(function (x) { return x.clienteId === c.id; }) || filas_('movimientos').some(function (x) { return x.clienteId === c.id; }) || filas_('boletos').some(function (x) { return x.clienteId === c.id; });
    if (tieneHistorial) {
      // Sus números en sorteos sin resultado quedan libres y sus solicitudes pendientes se rechazan.
      var sorteos = porId_(filas_('sorteos')), liberados = 0, rechazadas = 0;
      filas_('boletos').filter(function (b) { return b.clienteId === c.id && b.estado === 'activo' && sorteos[b.sorteoId] && !sorteos[b.sorteoId].resultado; }).forEach(function (b) { actualizar_('boletos', b, { estado: 'cancelado', cancelado: ahoraIso_() }); liberados++; });
      filas_('canjes').filter(function (x) { return x.clienteId === c.id && x.estado === 'pendiente'; }).forEach(function (x) { actualizar_('canjes', x, { estado: 'rechazado', resuelto: ahoraIso_(), usuario: ctx.usuario.id, nota: 'Cliente eliminado' }); rechazadas++; });
      actualizar_('clientes', c, { estado: 'eliminado', acceso: 'revocado', actualizado: ahoraIso_() });
      auditar_(ctx.usuario.id, 'archivar-cliente', 'clientes', c.id, { nota: 'Tenía historial: se archivó y se revocó su enlace', boletosLiberados: liberados, solicitudesRechazadas: rechazadas });
      return { archivado: true, liberados: liberados };
    }
    filas_('enlaces').filter(function (e) { return e.clienteId === c.id; }).forEach(function (e) { actualizar_('enlaces', e, { estado: 'revocado', revocado: ahoraIso_(), motivo: 'Cliente eliminado' }); });
    borrarFilas_('clientes', [c]);
    auditar_(ctx.usuario.id, 'eliminar-cliente', 'clientes', c.id, { nombre: c.nombre });
    return { eliminado: true };
  });
}
/** Enlace privado: nuevo (revoca el anterior), desactivar o reactivar el acceso. */
function enlaceCliente_(ctx, d) {
  return conBloqueo_(function () {
    var c = requerido_('clientes', d.id, 'No se encontró el cliente.');
    if (d.op === 'nuevo') {
      filas_('enlaces').filter(function (e) { return e.clienteId === c.id && e.estado === 'activo'; }).forEach(function (e) { actualizar_('enlaces', e, { estado: 'revocado', revocado: ahoraIso_(), motivo: texto_(d.motivo, 200, 'Motivo inválido.', true) || 'Se generó un enlace nuevo' }); });
      var token = aleatorioHex_(40);
      actualizar_('clientes', c, { token: token, acceso: 'activo', actualizado: ahoraIso_() });
      insertar_('enlaces', [{ clienteId: c.id, token: token, estado: 'activo', creado: ahoraIso_() }]);
      auditar_(ctx.usuario.id, 'nuevo-enlace', 'clientes', c.id, 'El enlace anterior quedó revocado');
    } else {
      var acceso = d.op === 'desactivar' ? 'inactivo' : 'activo';
      actualizar_('clientes', c, { acceso: acceso, actualizado: ahoraIso_() });
      auditar_(ctx.usuario.id, acceso === 'activo' ? 'reactivar-enlace' : 'desactivar-enlace', 'clientes', c.id, '');
    }
    return vistaCliente_(c, saldos_());
  });
}

/* ------------------------------------------------------------------ categorías y productos */
function listarCategorias_() { return filas_('categorias').filter(function (c) { return c.estado !== 'eliminada'; }).sort(function (a, b) { return a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es'); }); }
function guardarCategoria_(ctx, d) {
  return conBloqueo_(function () {
    var datos = { nombre: texto_(d.nombre, 60, 'Escribe el nombre de la categoría.'), plantilla: lista_(d.plantilla, 30).map(function (s) { return texto_(s, 40, 'Especificación inválida.'); }), orden: entero_(d.orden || 0, 'Orden inválido.', 0, 999), estado: 'activa' };
    var r;
    if (d.id) r = actualizar_('categorias', requerido_('categorias', d.id), datos);
    else {
      if (filas_('categorias').some(function (c) { return c.estado !== 'eliminada' && slug_(c.nombre) === slug_(datos.nombre); })) throw new Error('Esa categoría ya existe.');
      r = insertar_('categorias', [datos])[0];
    }
    auditar_(ctx.usuario.id, d.id ? 'editar-categoria' : 'crear-categoria', 'categorias', r.id, datos.nombre);
    return r;
  });
}
function eliminarCategoria_(ctx, d) {
  return conBloqueo_(function () {
    var c = requerido_('categorias', d.id);
    if (filas_('productos').some(function (p) { return p.categoriaId === c.id && p.estado !== 'eliminado'; })) throw new Error('Hay productos en esta categoría. Muévelos antes de eliminarla.');
    actualizar_('categorias', c, { estado: 'eliminada' });
    auditar_(ctx.usuario.id, 'eliminar-categoria', 'categorias', c.id, c.nombre);
    return { ok: true };
  });
}
function vistaProducto_(p, ahora, fotos, cats) {
  var f = (p.fotos || []).map(function (id) { return vistaFoto_(fotos[id]); }).filter(Boolean);
  return { id: p.id, nombre: p.nombre, descripcion: p.descripcion, categoriaId: p.categoriaId, categoria: cats && cats[p.categoriaId] ? cats[p.categoriaId].nombre : '', marca: p.marca, codigo: p.codigo,
    precio: precioFinal_(p, ahora), descTipo: p.descTipo, descValor: p.descValor, descInicio: p.descInicio, descFin: p.descFin, descTexto: p.descTexto,
    specs: p.specs || [], caracteristicas: p.caracteristicas || [], variantes: p.variantes || [], disponibilidad: p.disponibilidad, etiquetas: p.etiquetas || [],
    fotos: f, fotoIds: p.fotos || [], puntos: p.puntos, estado: p.estado, estadoVisible: estadoEfectivo_(p, ahora), publicarEn: p.publicarEn, destacado: p.destacado, novedad: p.novedad, oferta: p.oferta || descuentoVigente_(p, ahora), creado: p.creado, actualizado: p.actualizado };
}
function listarProductos_(d) {
  var ahora = Date.now(), q = slug_(d.q || '').replace(/-/g, ' '), fotos = porId_(filas_('fotos')), cats = porId_(filas_('categorias'));
  var lista = filas_('productos').filter(function (p) {
    if (p.estado === 'eliminado') return false;
    if (d.estado && d.estado !== 'todos' && estadoEfectivo_(p, ahora) !== d.estado) return false;
    if (!d.estado && p.estado === 'archivado') return false;
    if (d.categoriaId && p.categoriaId !== d.categoriaId) return false;
    return !q || slug_(p.nombre + ' ' + p.codigo + ' ' + p.marca + ' ' + (p.etiquetas || []).join(' ')).replace(/-/g, ' ').indexOf(q) >= 0;
  }).sort(porFechaDesc_('actualizado'));
  var off = Number(d.off) || 0, lim = Math.min(Number(d.lim) || 24, 100);
  return { total: lista.length, off: off, filas: lista.slice(off, off + lim).map(function (p) { return vistaProducto_(p, ahora, fotos, cats); }) };
}
var WH_ESTADOS_PUB = ['borrador', 'publicado', 'programado', 'pausado', 'finalizado', 'archivado'];
function guardarProducto_(ctx, d) {
  return conBloqueo_(function () {
    var descTipo = ['ninguno', 'porcentaje', 'monto', 'precio'].indexOf(d.descTipo) >= 0 ? d.descTipo : 'ninguno';
    var precio = numero_(d.precio, 'Escribe un precio válido.');
    var descValor = descTipo === 'ninguno' ? 0 : numero_(d.descValor, 'Escribe un descuento válido.');
    if (descTipo === 'porcentaje' && descValor > 100) throw new Error('El descuento no puede ser mayor a 100%.');
    if ((descTipo === 'monto' || descTipo === 'precio') && descValor > precio && precio > 0) throw new Error('El descuento no puede ser mayor que el precio.');
    var estado = WH_ESTADOS_PUB.indexOf(d.estado) >= 0 ? d.estado : 'borrador';
    var fotos = lista_(d.fotos, 12).map(String).filter(function (id) { return !!buscar_('fotos', id); });
    var datos = {
      nombre: texto_(d.nombre, 120, 'Escribe el nombre del producto.'), descripcion: texto_(d.descripcion, 3000, 'La descripción es demasiado larga.', true),
      categoriaId: texto_(d.categoriaId, 40, 'Categoría inválida.', true), marca: texto_(d.marca, 60, 'Marca inválida.', true), codigo: texto_(d.codigo, 40, 'Código inválido.', true),
      precio: precio, descTipo: descTipo, descValor: descValor, descInicio: fecha_(d.descInicio, 'Fecha de inicio del descuento inválida.', true), descFin: fecha_(d.descFin, 'Fecha de fin del descuento inválida.', true), descTexto: texto_(d.descTexto, 200, 'Texto de promoción demasiado largo.', true),
      specs: lista_(d.specs, 40).map(function (s) { return { k: texto_(s.k, 60, 'Nombre de especificación inválido.'), v: texto_(s.v, 200, 'Valor de especificación demasiado largo.', true) }; }).filter(function (s) { return s.v; }),
      caracteristicas: lista_(d.caracteristicas, 30).map(function (s) { return texto_(s, 200, 'Característica demasiado larga.'); }),
      variantes: lista_(d.variantes, 30).map(function (s) { return texto_(s, 80, 'Variante demasiado larga.'); }),
      disponibilidad: ['disponible', 'pocas', 'agotado', 'pedido'].indexOf(d.disponibilidad) >= 0 ? d.disponibilidad : 'disponible',
      etiquetas: lista_(d.etiquetas, 15).map(function (s) { return texto_(s, 30, 'Etiqueta inválida.'); }),
      fotos: fotos, puntos: entero_(d.puntos || 0, 'Los puntos deben ser un número entero.', 0, 100000), estado: estado,
      publicarEn: fecha_(d.publicarEn, 'Fecha de publicación inválida.', true), destacado: bool_(d.destacado), novedad: bool_(d.novedad), oferta: bool_(d.oferta), actualizado: ahoraIso_()
    };
    if (datos.descInicio && datos.descFin && datos.descFin <= datos.descInicio) throw new Error('La fecha final del descuento debe ser posterior a la inicial.');
    if (estado === 'programado' && !datos.publicarEn) throw new Error('Elige la fecha y hora para publicar.');
    if (datos.codigo && filas_('productos').some(function (p) { return p.id !== d.id && p.estado !== 'eliminado' && p.codigo && p.codigo.toLowerCase() === datos.codigo.toLowerCase(); })) throw new Error('Ya existe otro producto con ese código.');
    var p;
    if (d.id) {
      p = requerido_('productos', d.id, 'No se encontró el producto.');
      var antes = p.estado;
      actualizar_('productos', p, datos);
      if (antes !== estado) publicacion_('producto', p.id, estado, ctx.usuario.id);
    } else {
      datos.creado = ahoraIso_(); datos.prueba = !!d.prueba;
      p = insertar_('productos', [datos])[0];
      publicacion_('producto', p.id, estado, ctx.usuario.id);
    }
    marcarFotosUsadas_(fotos, 'producto:' + p.id);
    auditar_(ctx.usuario.id, d.id ? 'editar-producto' : 'crear-producto', 'productos', p.id, { nombre: datos.nombre, estado: estado, precio: precio, descTipo: descTipo, descValor: descValor });
    return vistaProducto_(buscar_('productos', p.id), Date.now(), porId_(filas_('fotos')), porId_(filas_('categorias')));
  });
}
function estadoGenerico_(ctx, tabla, d, entidad) {
  return conBloqueo_(function () {
    var o = requerido_(tabla, d.id);
    var estado = String(d.estado || '');
    if (WH_ESTADOS_PUB.indexOf(estado) < 0) throw new Error('Estado inválido.');
    var cambios = { estado: estado };
    if ('actualizado' in o) cambios.actualizado = ahoraIso_();
    if (estado === 'publicado' && o.publicarEn && tiempo_(o.publicarEn) > Date.now() && d.ahora) cambios.publicarEn = '';
    if (estado === 'finalizado' && 'fin' in o && (!o.fin || tiempo_(o.fin) > Date.now())) cambios.fin = ahoraIso_();
    if (estado === 'finalizado' && tabla === 'productos') { cambios.descFin = ahoraIso_(); cambios.estado = 'publicado'; cambios.oferta = false; }
    actualizar_(tabla, o, cambios);
    publicacion_(entidad, o.id, estado, ctx.usuario.id);
    auditar_(ctx.usuario.id, 'estado-' + entidad, tabla, o.id, estado);
    return { id: o.id, estado: cambios.estado };
  });
}
function eliminarProducto_(ctx, d) {
  return conBloqueo_(function () {
    var p = requerido_('productos', d.id);
    // Las compras guardan nombre, precio y puntos congelados: el historial no cambia.
    actualizar_('productos', p, { estado: 'eliminado', actualizado: ahoraIso_() });
    auditar_(ctx.usuario.id, 'eliminar-producto', 'productos', p.id, p.nombre);
    return { eliminado: true };
  });
}

/* ------------------------------------------------------------------ fotografías (Google Drive) */
function vistaFoto_(f) {
  if (!f || f.estado === 'eliminada') return null;
  return { id: f.id, web: f.publica ? f.webId : '', mini: f.publica ? f.miniId : '', publica: f.publica, ancho: f.ancho, alto: f.alto, nombre: f.nombre, categoria: f.categoria };
}
function marcarFotosUsadas_(ids, ref) {
  ids.forEach(function (id) { var f = buscar_('fotos', id); if (f && !f.ref) actualizar_('fotos', f, { ref: ref }); });
}
function decodificar_(b64, max, msg) {
  if (!b64) return null;
  var limpio = String(b64).replace(/^data:[^,]+,/, '');
  var bytes = Utilities.base64Decode(limpio);
  if (bytes.length > max) throw new Error(msg);
  return bytes;
}
function subirFoto_(ctx, d) {
  var categoria = WH_SUBCARPETAS.indexOf(d.categoria) >= 0 && d.categoria !== 'Miniaturas' && d.categoria !== 'Respaldos' ? d.categoria : 'Productos';
  var hash = String(d.hash || '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('Identificador de imagen inválido.');
  var previa = filas_('fotos').filter(function (f) { return f.hash === hash && f.estado !== 'eliminada'; })[0];
  if (previa) return { foto: vistaFoto_(previa), repetida: true };
  var web = decodificar_(d.web, 1600000, 'La imagen optimizada es demasiado pesada.');
  var mini = decodificar_(d.mini, 400000, 'La miniatura es demasiado pesada.');
  var original = d.original ? decodificar_(d.original, 12000000, 'La fotografía original es demasiado pesada (máximo 12 MB).') : null;
  if (!web || !mini) throw new Error('Faltan datos de la imagen.');
  var formato = /^image\/(webp|jpeg|png)$/.test(d.formato) ? d.formato : 'image/webp';
  var ext = formato.split('/')[1].replace('jpeg', 'jpg');
  var base = (slug_(d.nombre) || 'foto') + '-' + Utilities.formatDate(new Date(), WH_ZONA, 'yyyyMMdd-HHmmss');
  var publica = categoria !== 'Clientes' && ajustes_().fotosPublicas !== 'no';
  var archivoWeb = subcarpeta_(categoria).createFile(Utilities.newBlob(web, formato, base + '.' + ext));
  var archivoMini = subcarpeta_('Miniaturas').createFile(Utilities.newBlob(mini, formato, base + '-mini.' + ext));
  var archivoOriginal = original ? subcarpeta_(categoria).createFile(Utilities.newBlob(original, 'image/jpeg', base + '-original.jpg')) : null;
  if (publica) {
    // Decisión explícita y limitada: solo la versión optimizada y su miniatura se comparten con enlace.
    // La carpeta y las fotografías originales siguen siendo privadas.
    archivoWeb.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    archivoMini.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  }
  return conBloqueo_(function () {
    var f = insertar_('fotos', [{ nombre: texto_(d.nombre || base, 120, 'Nombre inválido.'), categoria: categoria, webId: archivoWeb.getId(), miniId: archivoMini.getId(), originalId: archivoOriginal ? archivoOriginal.getId() : '', hash: hash, formato: formato,
      ancho: entero_(d.ancho || 0, 'Ancho inválido.', 0, 10000), alto: entero_(d.alto || 0, 'Alto inválido.', 0, 10000), bytes: web.length, bytesMini: mini.length, publica: publica, ref: texto_(d.ref, 80, 'Referencia inválida.', true), estado: 'activa', creado: ahoraIso_(), prueba: !!d.prueba }])[0];
    auditar_(ctx.usuario.id, 'subir-foto', 'fotos', f.id, { categoria: categoria, bytes: web.length, publica: publica, original: !!archivoOriginal });
    return { foto: vistaFoto_(f) };
  });
}
function listarFotos_(d) {
  var q = slug_(d.q || '').replace(/-/g, ' ');
  var lista = filas_('fotos').filter(function (f) {
    if (f.estado === 'eliminada') return false;
    if (d.estado ? f.estado !== d.estado : f.estado === 'archivada') return false;
    if (d.categoria && f.categoria !== d.categoria) return false;
    return !q || slug_(f.nombre).replace(/-/g, ' ').indexOf(q) >= 0;
  }).sort(porFechaDesc_('creado'));
  var off = Number(d.off) || 0, lim = Math.min(Number(d.lim) || 30, 100);
  return { total: lista.length, off: off, filas: lista.slice(off, off + lim).map(function (f) { var v = vistaFoto_(f); v.creado = f.creado; v.bytes = f.bytes; v.estado = f.estado; v.usos = usosFoto_(f.id).length; return v; }) };
}
function usosFoto_(id) {
  var usos = [];
  filas_('productos').forEach(function (p) { if (p.estado !== 'eliminado' && (p.fotos || []).indexOf(id) >= 0) usos.push({ tipo: 'producto', id: p.id, nombre: p.nombre, activo: p.estado === 'publicado' || p.estado === 'programado' }); });
  [['promociones', 'promoción'], ['anuncios', 'anuncio'], ['actividades', 'actividad'], ['sorteos', 'sorteo']].forEach(function (t) {
    filas_(t[0]).forEach(function (o) { if (o.fotoId === id && o.estado !== 'eliminado') usos.push({ tipo: t[1], id: o.id, nombre: o.titulo, activo: o.estado === 'publicado' || o.estado === 'programado' }); });
  });
  filas_('clientes').forEach(function (c) { if (c.fotoId === id && c.estado !== 'eliminado') usos.push({ tipo: 'cliente', id: c.id, nombre: c.nombre, activo: true }); });
  return usos;
}
/** Contenido de una foto privada (o para volver a recortar) como data URL, solo para la administradora. */
function datosFoto_(d) {
  var f = requerido_('fotos', d.id, 'No se encontró la fotografía.');
  var archivo = DriveApp.getFileById(d.version === 'web' ? f.webId : f.miniId);
  return { id: f.id, dataUrl: 'data:' + f.formato + ';base64,' + Utilities.base64Encode(archivo.getBlob().getBytes()) };
}
function estadoFoto_(ctx, d) {
  return conBloqueo_(function () {
    var f = requerido_('fotos', d.id, 'No se encontró la fotografía.');
    if (d.estado === 'eliminada') {
      var usos = usosFoto_(f.id);
      if (usos.length && !d.forzar) return { advertencia: true, usos: usos };
      // Quitar referencias y mandar los archivos a la papelera de Drive (recuperables 30 días).
      filas_('productos').forEach(function (p) { if ((p.fotos || []).indexOf(f.id) >= 0) actualizar_('productos', p, { fotos: p.fotos.filter(function (x) { return x !== f.id; }) }); });
      ['promociones', 'anuncios', 'actividades', 'sorteos', 'clientes'].forEach(function (t) { filas_(t).forEach(function (o) { if (o.fotoId === f.id) actualizar_(t, o, { fotoId: '' }); }); });
      [f.webId, f.miniId, f.originalId].forEach(function (id) { if (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* ya no existe */ } } });
      actualizar_('fotos', f, { estado: 'eliminada' });
    } else actualizar_('fotos', f, { estado: d.estado === 'archivada' ? 'archivada' : 'activa' });
    auditar_(ctx.usuario.id, 'foto-' + d.estado, 'fotos', f.id, '');
    return { ok: true };
  });
}
/** Sustituye una foto por otra en todos los lugares donde se usa (para "editar encuadre" o "sustituir"). */
function reemplazarFoto_(ctx, d) {
  return conBloqueo_(function () {
    var vieja = requerido_('fotos', d.vieja), nueva = requerido_('fotos', d.nueva);
    var n = 0;
    filas_('productos').forEach(function (p) { if ((p.fotos || []).indexOf(vieja.id) >= 0) { actualizar_('productos', p, { fotos: p.fotos.map(function (x) { return x === vieja.id ? nueva.id : x; }) }); n++; } });
    ['promociones', 'anuncios', 'actividades', 'sorteos', 'clientes'].forEach(function (t) { filas_(t).forEach(function (o) { if (o.fotoId === vieja.id) { actualizar_(t, o, { fotoId: nueva.id }); n++; } }); });
    if (d.archivarVieja) actualizar_('fotos', vieja, { estado: 'archivada' });
    auditar_(ctx.usuario.id, 'reemplazar-foto', 'fotos', nueva.id, { anterior: vieja.id, usos: n });
    return { usos: n };
  });
}

/* ------------------------------------------------------------------ motor de puntos */
function reglaVigente_(r, t) {
  if (r.estado !== 'activa') return false;
  if (r.inicio && tiempo_(r.inicio) > t) return false;
  if (r.fin && tiempo_(r.fin) <= t) return false;
  return true;
}
function aplica_(r, prod) {
  if (!r.alcance || r.alcance === 'todos') return true;
  if (!prod) return false;
  if (r.alcance === 'producto') return r.refId === prod.id;
  if (r.alcance === 'categoria') return r.refId === prod.categoriaId;
  return false;
}
/** Calcula importes, puntos y boletos de una compra sin guardarla. Los valores quedan fijos al registrarla. */
function calcularCompra_(d) {
  var t = d.fecha ? tiempo_(d.fecha) : Date.now();
  if (isNaN(t)) throw new Error('Fecha de compra inválida.');
  var productos = porId_(filas_('productos'));
  var reglas = filas_('reglas').filter(function (r) { return reglaVigente_(r, t); });
  var promos = filas_('promociones').filter(function (p) { return p.puntosExtra > 0 && p.estado !== 'borrador' && p.estado !== 'archivado' && p.estado !== 'pausado' && (!p.inicio || tiempo_(p.inicio) <= t) && (!p.fin || tiempo_(p.fin) > t) && (!p.publicarEn || tiempo_(p.publicarEn) <= t); });
  var items = lista_(d.items, 60);
  if (!items.length) throw new Error('Agrega al menos un producto.');
  var desglose = [], lineas = [], subtotal = 0, descuento = 0, unidades = 0, puntos = 0;
  items.forEach(function (it, i) {
    var prod = it.productoId ? productos[it.productoId] : null;
    if (it.productoId && !prod) throw new Error('Uno de los productos ya no existe.');
    var cantidad = entero_(it.cantidad, 'Cantidad inválida en la línea ' + (i + 1) + '.', 1, 10000);
    var precio = it.precio === '' || it.precio == null ? (prod ? precioFinal_(prod, t).final : 0) : numero_(it.precio, 'Precio inválido en la línea ' + (i + 1) + '.');
    var desc = numero_(it.descuento || 0, 'Descuento inválido en la línea ' + (i + 1) + '.');
    var importe = redondear_(precio * cantidad - desc);
    if (importe < 0) throw new Error('El descuento de la línea ' + (i + 1) + ' es mayor que su importe.');
    // Puntos por unidad: los del producto, o los de una regla "por producto/categoría" vigente.
    var porUnidad = prod ? Number(prod.puntos) || 0 : entero_(it.puntos || 0, 'Puntos inválidos.', 0, 100000);
    var reglaProd = reglas.filter(function (r) { return r.tipo === 'producto' && r.alcance !== 'todos' && aplica_(r, prod); })[0];
    if (reglaProd) porUnidad = reglaProd.valor;
    var pts = porUnidad * cantidad;
    if (pts && reglaProd) desglose.push({ concepto: reglaProd.nombre, puntos: pts });
    else if (pts) desglose.push({ concepto: 'Puntos por ' + (prod ? prod.nombre : texto_(it.nombre, 120, 'Escribe el nombre del producto.')), puntos: pts });
    promos.forEach(function (pr) { if (prod && (pr.productos || []).indexOf(prod.id) >= 0) { pts += pr.puntosExtra * cantidad; desglose.push({ concepto: 'Promoción: ' + pr.titulo, puntos: pr.puntosExtra * cantidad }); } });
    reglas.filter(function (r) { return r.tipo === 'multiplicador' && aplica_(r, prod); }).forEach(function (r) {
      var extra = Math.round(pts * (r.valor - 1));
      if (extra) { pts += extra; desglose.push({ concepto: r.nombre + ' (x' + r.valor + ')', puntos: extra }); }
    });
    subtotal += precio * cantidad; descuento += desc; unidades += cantidad; puntos += pts;
    lineas.push({ productoId: prod ? prod.id : '', nombre: prod ? prod.nombre : texto_(it.nombre, 120, 'Escribe el nombre del producto.'), cantidad: cantidad, precio: precio, descuento: desc, importe: importe, puntos: pts });
  });
  subtotal = redondear_(subtotal); descuento = redondear_(descuento);
  var total = redondear_(subtotal - descuento);
  reglas.forEach(function (r) {
    var extra = 0;
    if (r.tipo === 'importe' && r.monto > 0) extra = Math.floor(total / r.monto) * r.valor;
    else if (r.tipo === 'cantidad' && unidades >= (r.minimo || 0)) extra = r.valor;
    else if (r.tipo === 'bono' && total >= (r.minimo || 0)) extra = r.valor;
    if (extra) { puntos += extra; desglose.push({ concepto: r.nombre, puntos: extra }); }
  });
  var ahora = Date.now();
  var boletos = filas_('sorteos').filter(function (s) { return s.estado === 'publicado' && s.boletosCompraMonto > 0 && s.boletosCompraCantidad > 0 && tiempo_(s.fechaSorteo) > ahora; })
    .map(function (s) { return { sorteoId: s.id, titulo: s.titulo, cantidad: Math.floor(total / s.boletosCompraMonto) * s.boletosCompraCantidad }; })
    .filter(function (b) { return b.cantidad > 0; });
  return { lineas: lineas, subtotal: subtotal, descuento: descuento, total: total, unidades: unidades, puntos: Math.round(puntos), desglose: desglose, boletos: boletos };
}
function registrarCompra_(ctx, d) {
  return conBloqueo_(function () {
    var cliente = requerido_('clientes', d.clienteId, 'Elige un cliente.');
    if (cliente.estado !== 'activo') throw new Error('El cliente está inactivo. Reactívalo para registrar compras.');
    var fecha = fecha_(d.fecha || ahoraIso_(), 'Fecha de compra inválida.');
    if (tiempo_(fecha) > Date.now() + 86400000) throw new Error('La fecha de compra no puede estar en el futuro.');
    var calc = calcularCompra_({ items: d.items, fecha: fecha });
    // Números elegidos para los boletos de la compra: se validan antes de guardar nada.
    if (d.otorgarBoletos !== false && d.numeros) calc.boletos.forEach(function (b) {
      var s = requerido_('sorteos', b.sorteoId), pedidos = normalizarNumeros_(s, d.numeros[b.sorteoId]);
      if (!pedidos.length) return;
      if (pedidos.length !== b.cantidad) throw new Error(b.titulo + ': esta compra da ' + b.cantidad + ' boleto(s); elige exactamente ' + b.cantidad + ' número(s).');
      var oc = ocupados_(s.id), tomados = pedidos.filter(function (n) { return oc[n]; });
      if (tomados.length) throw new Error(b.titulo + ': ' + (tomados.length > 1 ? 'los números ' : 'el número ') + tomados.map(function (n) { return formatoNumero_(s, n); }).join(', ') + ' ya ' + (tomados.length > 1 ? 'están ocupados' : 'está ocupado') + '. Elige otro.');
    });
    var compra = insertar_('compras', [{ clienteId: cliente.id, fecha: fecha, subtotal: calc.subtotal, descuento: calc.descuento, total: calc.total, puntos: calc.puntos, boletos: 0, detalleReglas: calc.desglose, notas: texto_(d.notas, 1000, 'Notas demasiado largas.', true), estado: 'registrada', creado: ahoraIso_(), usuario: ctx.usuario.id, prueba: !!d.prueba }])[0];
    insertar_('detalles', calc.lineas.map(function (l) { l.compraId = compra.id; return l; }));
    movimiento_(cliente.id, 'compra', calc.puntos, 'Compra ' + Utilities.formatDate(new Date(fecha), WH_ZONA, 'dd/MM/yyyy') + ' · $' + calc.total, 'compra', compra.id, ctx.usuario.id, d.prueba);
    var asignados = [];
    if (d.otorgarBoletos !== false) calc.boletos.forEach(function (b) {
      var elegidos = d.numeros && d.numeros[b.sorteoId] && d.numeros[b.sorteoId].length ? d.numeros[b.sorteoId] : null;
      try { asignados = asignados.concat(asignarBoletos_(requerido_('sorteos', b.sorteoId), cliente.id, b.cantidad, 'compra', compra.id, 0, true, d.prueba, elegidos)); } catch (e) { calc.avisos = (calc.avisos || []).concat([b.titulo + ': ' + mensaje_(e)]); }
    });
    if (asignados.length) actualizar_('compras', compra, { boletos: asignados.length });
    auditar_(ctx.usuario.id, 'registrar-compra', 'compras', compra.id, { cliente: cliente.id, total: calc.total, puntos: calc.puntos, boletos: asignados.length });
    var sorteosPorId = porId_(filas_('sorteos'));
    return { compra: vistaCompra_(buscar_('compras', compra.id), filas_('detalles')), boletos: asignados.map(function (b) { return formatoNumero_(sorteosPorId[b.sorteoId], b.numero); }), avisos: calc.avisos || [], saldo: saldo_(cliente.id) };
  });
}
function vistaCompra_(c, detalles) {
  return { id: c.id, clienteId: c.clienteId, fecha: c.fecha, subtotal: c.subtotal, descuento: c.descuento, total: c.total, puntos: c.puntos, boletos: c.boletos, desglose: c.detalleReglas || [], notas: c.notas, estado: c.estado, canceladaEn: c.canceladaEn, motivo: c.motivoCancelacion,
    lineas: detalles.filter(function (x) { return x.compraId === c.id; }).map(function (x) { return { productoId: x.productoId, nombre: x.nombre, cantidad: x.cantidad, precio: x.precio, descuento: x.descuento, importe: x.importe, puntos: x.puntos }; }) };
}
function listarCompras_(d) {
  var clientes = porId_(filas_('clientes')), detalles = filas_('detalles');
  var desde = d.desde ? tiempo_(d.desde) : 0, hasta = d.hasta ? tiempo_(d.hasta) : Infinity;
  var lista = filas_('compras').filter(function (c) {
    if (c.estado === 'eliminada') return false;
    if (d.clienteId && c.clienteId !== d.clienteId) return false;
    if (d.estado && c.estado !== d.estado) return false;
    var t = tiempo_(c.fecha);
    return t >= desde && t < hasta;
  }).sort(porFechaDesc_('fecha'));
  var off = Number(d.off) || 0, lim = Math.min(Number(d.lim) || 30, 100);
  return { total: lista.length, off: off, filas: lista.slice(off, off + lim).map(function (c) { var v = vistaCompra_(c, detalles); v.cliente = clientes[c.clienteId] ? clientes[c.clienteId].nombre : '—'; return v; }) };
}
/** Cancela una compra con movimientos compensatorios: no se borra nada del historial. */
function cancelarCompra_(ctx, d) {
  return conBloqueo_(function () {
    var c = requerido_('compras', d.id, 'No se encontró la compra.');
    if (c.estado === 'cancelada') throw new Error('Esta compra ya estaba cancelada.');
    var motivo = texto_(d.motivo, 300, 'Escribe el motivo de la cancelación.');
    actualizar_('compras', c, { estado: 'cancelada', canceladaEn: ahoraIso_(), motivoCancelacion: motivo });
    var otorgados = filas_('movimientos').filter(function (m) { return m.refTipo === 'compra' && m.refId === c.id; }).reduce(function (a, m) { return a + m.puntos; }, 0);
    if (otorgados) movimiento_(c.clienteId, 'reverso', -otorgados, 'Cancelación de compra: ' + motivo, 'compra', c.id, ctx.usuario.id);
    var cancelados = 0;
    filas_('boletos').filter(function (b) { return b.refId === c.id && b.estado === 'activo'; }).forEach(function (b) { actualizar_('boletos', b, { estado: 'cancelado', cancelado: ahoraIso_() }); cancelados++; });
    auditar_(ctx.usuario.id, 'cancelar-compra', 'compras', c.id, { motivo: motivo, puntosRevertidos: otorgados, boletosCancelados: cancelados });
    return { puntosRevertidos: otorgados, boletosCancelados: cancelados, saldo: saldo_(c.clienteId) };
  });
}

/** Eliminar compra: si estaba activa primero se cancela (quita sus puntos y boletos) y después desaparece de las listas. */
function eliminarCompra_(ctx, d) {
  return conBloqueo_(function () {
    var c = requerido_('compras', d.id, 'No se encontró la compra.');
    if (c.estado === 'eliminada') return { eliminada: true };
    var r = { puntosRevertidos: 0, boletosCancelados: 0 };
    if (c.estado !== 'cancelada') r = cancelarCompra_(ctx, { id: c.id, motivo: d.motivo || 'Compra eliminada' });
    actualizar_('compras', buscar_('compras', c.id), { estado: 'eliminada' });
    auditar_(ctx.usuario.id, 'eliminar-compra', 'compras', c.id, { motivo: d.motivo || '' });
    return { eliminada: true, puntosRevertidos: r.puntosRevertidos, boletosCancelados: r.boletosCancelados };
  });
}

/* ------------------------------------------------------------------ reglas y ajustes de puntos */
function guardarRegla_(ctx, d) {
  return conBloqueo_(function () {
    var tipo = ['importe', 'producto', 'cantidad', 'bono', 'multiplicador'].indexOf(d.tipo) >= 0 ? d.tipo : null;
    if (!tipo) throw new Error('Elige el tipo de regla.');
    var datos = { nombre: texto_(d.nombre, 80, 'Escribe el nombre de la regla.'), tipo: tipo,
      valor: tipo === 'multiplicador' ? numero_(d.valor, 'El multiplicador debe ser mayor que 0.', 0.1, 20) : entero_(d.valor, 'Los puntos deben ser un número entero.', 0, 1000000),
      monto: tipo === 'importe' ? numero_(d.monto, 'Escribe cada cuántos pesos se otorgan los puntos.', 1) : 0, minimo: numero_(d.minimo || 0, 'Mínimo inválido.'),
      alcance: ['todos', 'producto', 'categoria'].indexOf(d.alcance) >= 0 ? d.alcance : 'todos', refId: texto_(d.refId, 40, 'Referencia inválida.', true),
      inicio: fecha_(d.inicio, 'Fecha de inicio inválida.', true), fin: fecha_(d.fin, 'Fecha final inválida.', true), estado: d.estado === 'inactiva' ? 'inactiva' : 'activa' };
    if (tipo === 'producto' && datos.alcance === 'todos') throw new Error('Elige el producto o la categoría de la regla.');
    if (datos.alcance !== 'todos' && !datos.refId) throw new Error('Elige el producto o la categoría de la regla.');
    var r;
    if (d.id) r = actualizar_('reglas', requerido_('reglas', d.id), datos);
    else { datos.creado = ahoraIso_(); r = insertar_('reglas', [datos])[0]; }
    auditar_(ctx.usuario.id, d.id ? 'editar-regla' : 'crear-regla', 'reglas', r.id, datos);
    return r;
  });
}
function ajustePuntos_(ctx, d) {
  return conBloqueo_(function () {
    var c = requerido_('clientes', d.clienteId, 'Elige un cliente.');
    var puntos = entero_(d.puntos, 'Escribe los puntos (pueden ser negativos para descontar).', -1000000, 1000000);
    if (!puntos) throw new Error('Los puntos no pueden ser cero.');
    var tipo = ['ajuste', 'bono', 'promocion'].indexOf(d.tipo) >= 0 ? d.tipo : 'ajuste';
    var concepto = texto_(d.concepto, 200, 'Escribe el motivo.');
    if (puntos < 0) {
      var libre = saldo_(c.id).saldo - puntosReservados_(c.id);
      if (libre + puntos < 0) throw new Error(libre > 0 ? 'Solo tiene ' + libre + ' puntos disponibles; puedes quitar como máximo ' + libre + '.' : 'No tiene puntos disponibles para quitar.');
    }
    var m = movimiento_(c.id, tipo, puntos, concepto, 'manual', '', ctx.usuario.id, d.prueba);
    auditar_(ctx.usuario.id, 'ajuste-puntos', 'movimientos', m.id, { cliente: c.id, puntos: puntos, concepto: concepto });
    return { saldo: saldo_(c.id) };
  });
}
function listarMovimientos_(d) {
  var clientes = porId_(filas_('clientes'));
  var lista = filas_('movimientos').filter(function (m) { return !d.clienteId || m.clienteId === d.clienteId; }).sort(porFechaDesc_('fecha'));
  var off = Number(d.off) || 0, lim = Math.min(Number(d.lim) || 40, 200);
  return { total: lista.length, off: off, filas: lista.slice(off, off + lim).map(function (m) { var v = JSON.parse(JSON.stringify(m)); delete v._f; v.cliente = clientes[m.clienteId] ? clientes[m.clienteId].nombre : '—'; return v; }) };
}

/* ------------------------------------------------------------------ sorteos y boletos */
function digitos_(s) { return String(Math.max(1, s.totalBoletos)).length; }
function vistaBoleto_(b, s) {
  return { id: b.id, sorteoId: b.sorteoId, sorteo: s ? s.titulo : '', numero: s ? String(b.numero).padStart(digitos_(s), '0') : String(b.numero), origen: b.origen, puntos: b.puntos, estado: b.estado, creado: b.creado,
    sorteoEstado: s ? s.estado : '', ganador: !!(s && s.resultado && (s.resultado.ganadores || []).some(function (g) { return g.boletoId === b.id; })) };
}
/** Números aleatorios libres (sin repetir) dentro del sorteo. Debe llamarse dentro de conBloqueo_. */
function asignarBoletos_(s, clienteId, cantidad, origen, refId, puntosPorBoleto, respetarLimite, prueba, numeros, canjeLibre) {
  var pedidos = normalizarNumeros_(s, numeros);
  if (pedidos.length) {
    if (cantidad != null && cantidad !== '' && Number(cantidad) !== pedidos.length) throw new Error('Elegiste ' + pedidos.length + ' número(s), pero corresponden ' + cantidad + '. Elige exactamente ' + cantidad + '.');
    cantidad = pedidos.length;
  }
  cantidad = entero_(cantidad, 'Cantidad de boletos inválida.', 1, 1000);
  if (['publicado', 'pausado'].indexOf(s.estado) < 0) throw new Error('El sorteo no está activo.');
  if (origen !== 'manual' && s.estado !== 'publicado') throw new Error('El sorteo está en pausa.');
  if (tiempo_(s.fechaSorteo) <= Date.now()) throw new Error('El sorteo ya cerró su participación.');
  var delSorteo = filas_('boletos').filter(function (b) { return b.sorteoId === s.id && b.estado === 'activo'; });
  if (respetarLimite && s.maxPorCliente > 0) {
    var tiene = delSorteo.filter(function (b) { return b.clienteId === clienteId; }).length;
    if (tiene + cantidad > s.maxPorCliente) throw new Error('Máximo ' + s.maxPorCliente + ' boletos por cliente en este sorteo (ya tiene ' + tiene + ').');
  }
  // Ocupados: boletos activos y números apartados en solicitudes de canje pendientes (de otra solicitud).
  var usados = ocupados_(s.id, canjeLibre);
  if (pedidos.length) {
    var tomados = pedidos.filter(function (n) { return usados[n]; });
    if (tomados.length) throw new Error((tomados.length > 1 ? 'Los números ' : 'El número ') + tomados.map(function (n) { return formatoNumero_(s, n); }).join(', ') + (tomados.length > 1 ? ' ya están ocupados' : ' ya está ocupado') + '. Elige otro.');
    return insertar_('boletos', pedidos.map(function (num) { return { sorteoId: s.id, numero: num, clienteId: clienteId, origen: origen, refId: refId || '', puntos: puntosPorBoleto || 0, estado: 'activo', creado: ahoraIso_(), prueba: !!prueba }; }));
  }
  var libres = [];
  for (var n = 1; n <= s.totalBoletos; n++) if (!usados[n]) libres.push(n);
  if (libres.length < cantidad) throw new Error('Solo quedan ' + libres.length + ' boletos disponibles en este sorteo.');
  var elegidos = [];
  for (var i = 0; i < cantidad; i++) { var j = i + indiceSeguro_(libres.length - i); var tmp = libres[i]; libres[i] = libres[j]; libres[j] = tmp; elegidos.push(libres[i]); }
  elegidos.sort(function (a, b) { return a - b; });
  return insertar_('boletos', elegidos.map(function (num) { return { sorteoId: s.id, numero: num, clienteId: clienteId, origen: origen, refId: refId || '', puntos: puntosPorBoleto || 0, estado: 'activo', creado: ahoraIso_(), prueba: !!prueba }; }));
}
function formatoNumero_(s, n) { return String(n).padStart(digitos_(s), '0'); }
/** Lista de números pedidos: enteros únicos dentro del rango del sorteo. */
function normalizarNumeros_(s, numeros) {
  if (!numeros || !numeros.length) return [];
  if (numeros.length > 1000) throw new Error('Demasiados números.');
  var vistos = {}, lista = [];
  numeros.forEach(function (x) {
    var n = Number(String(x).replace(/\D/g, ''));
    if (!(n >= 1 && n <= s.totalBoletos && Math.floor(n) === n)) throw new Error('El número ' + x + ' no existe en este sorteo (va del ' + formatoNumero_(s, 1) + ' al ' + formatoNumero_(s, s.totalBoletos) + ').');
    if (!vistos[n]) { vistos[n] = true; lista.push(n); }
  });
  return lista.sort(function (a, b) { return a - b; });
}
/** Números no disponibles de un sorteo: boletos activos + apartados en canjes pendientes. */
function ocupados_(sorteoId, exceptoCanje) {
  var o = {};
  filas_('boletos').forEach(function (b) { if (b.sorteoId === sorteoId && b.estado === 'activo') o[b.numero] = true; });
  filas_('canjes').forEach(function (c) { if (c.sorteoId === sorteoId && c.estado === 'pendiente' && c.id !== exceptoCanje) (c.numeros || []).forEach(function (n) { o[n] = true; }); });
  return o;
}
/** Tablero del sorteo. Para el panel incluye a quién pertenece cada número; para el portal solo si está libre y cuáles son de la clienta. */
function tablero_(sorteoId, clienteId, admin) {
  var s = requerido_('sorteos', sorteoId, 'No se encontró el sorteo.');
  var clientes = admin ? porId_(filas_('clientes')) : {};
  var ocupados = [], apartados = [], mios = [];
  filas_('boletos').forEach(function (b) {
    if (b.sorteoId !== s.id || b.estado !== 'activo') return;
    if (admin) ocupados.push({ n: b.numero, boletoId: b.id, clienteId: b.clienteId, nombre: clientes[b.clienteId] ? clientes[b.clienteId].nombre : '—', origen: b.origen });
    else { ocupados.push(b.numero); if (b.clienteId === clienteId) mios.push(b.numero); }
  });
  filas_('canjes').forEach(function (c) {
    if (c.sorteoId !== s.id || c.estado !== 'pendiente') return;
    (c.numeros || []).forEach(function (n) { apartados.push(admin ? { n: n, canjeId: c.id, clienteId: c.clienteId, nombre: clientes[c.clienteId] ? clientes[c.clienteId].nombre : '—' } : n); if (!admin && c.clienteId === clienteId) mios.push(n); });
  });
  return { sorteoId: s.id, titulo: s.titulo, total: s.totalBoletos, digitos: digitos_(s), estado: s.estado, fechaSorteo: s.fechaSorteo, costoPuntos: s.costoPuntos, canjeModo: s.canjeModo, maxPorCliente: s.maxPorCliente, ocupados: ocupados, apartados: apartados, mios: admin ? undefined : mios };
}
/** Índice aleatorio sin sesgo usando los dígitos aleatorios de un UUID (muestreo por rechazo). */
function indiceSeguro_(max) {
  if (max < 1) throw new Error('No hay elementos para elegir.');
  var rango = 0x10000000, limite = Math.floor(rango / max) * max;
  for (var k = 0; k < 200; k++) {
    var hx = aleatorioHex_(28);
    for (var o = 0; o + 7 <= hx.length; o += 7) { var v = parseInt(hx.substr(o, 7), 16); if (v < limite) return v % max; }
  }
  throw new Error('No se pudo generar un número aleatorio. Intenta de nuevo.');
}
var WH_ESTADOS_SORTEO = ['borrador', 'publicado', 'pausado', 'cerrado', 'cancelado', 'finalizado'];
function vistaSorteo_(s, boletos, fotos) {
  var activos = boletos.filter(function (b) { return b.sorteoId === s.id && b.estado === 'activo'; });
  var participantes = {};
  activos.forEach(function (b) { participantes[b.clienteId] = true; });
  return { id: s.id, titulo: s.titulo, descripcion: s.descripcion, premios: s.premios || [], foto: vistaFoto_(fotos[s.fotoId]), fotoId: s.fotoId, totalBoletos: s.totalBoletos, costoPuntos: s.costoPuntos, canjeModo: s.canjeModo, maxPorCliente: s.maxPorCliente,
    boletosCompraMonto: s.boletosCompraMonto, boletosCompraCantidad: s.boletosCompraCantidad, inicio: s.inicio, fechaSorteo: s.fechaSorteo, estado: s.estado, resultado: s.resultado, asignados: activos.length, disponibles: s.totalBoletos - boletos.filter(function (b) { return b.sorteoId === s.id; }).length, participantes: Object.keys(participantes).length, creado: s.creado };
}
function listarSorteos_(d) {
  var boletos = filas_('boletos'), fotos = porId_(filas_('fotos'));
  return filas_('sorteos').filter(function (s) { return d.estado ? s.estado === d.estado : s.estado !== 'eliminado'; }).sort(porFechaDesc_('fechaSorteo')).map(function (s) { return vistaSorteo_(s, boletos, fotos); });
}
function guardarSorteo_(ctx, d) {
  return conBloqueo_(function () {
    if (d.id && (requerido_('sorteos', d.id, 'No se encontró el sorteo.').resultado)) throw new Error('Este sorteo ya tiene resultado oficial y no se puede modificar.');
    var datos = { titulo: texto_(d.titulo, 120, 'Escribe el nombre del sorteo.'), descripcion: texto_(d.descripcion, 3000, 'La descripción es demasiado larga.', true),
      premios: lista_(d.premios, 20).map(function (p) { return texto_(p, 200, 'Premio inválido.'); }).filter(Boolean), fotoId: texto_(d.fotoId, 40, 'Foto inválida.', true),
      totalBoletos: entero_(d.totalBoletos, 'El total de boletos debe ser de 1 a 100,000.', 1, 100000), costoPuntos: entero_(d.costoPuntos || 0, 'Costo en puntos inválido.', 0, 1000000),
      canjeModo: ['automatico', 'aprobacion', 'ninguno'].indexOf(d.canjeModo) >= 0 ? d.canjeModo : 'aprobacion', maxPorCliente: entero_(d.maxPorCliente || 0, 'Máximo por cliente inválido.', 0, 100000),
      boletosCompraMonto: numero_(d.boletosCompraMonto || 0, 'Monto para boletos por compra inválido.'), boletosCompraCantidad: entero_(d.boletosCompraCantidad || 0, 'Boletos por compra inválidos.', 0, 1000),
      inicio: fecha_(d.inicio, 'Fecha de inicio inválida.', true), fechaSorteo: fecha_(d.fechaSorteo, 'Elige la fecha y hora del sorteo.'), actualizado: ahoraIso_() };
    if (!datos.premios.length) throw new Error('Escribe al menos un premio.');
    if (datos.canjeModo !== 'ninguno' && !datos.costoPuntos) throw new Error('Indica cuántos puntos cuesta cada boleto o desactiva el canje.');
    var s;
    if (d.id) {
      s = requerido_('sorteos', d.id, 'No se encontró el sorteo.');
      if (s.resultado) throw new Error('Este sorteo ya tiene resultado oficial y no se puede modificar.');
      var maxNum = filas_('boletos').filter(function (b) { return b.sorteoId === s.id; }).reduce(function (a, b) { return Math.max(a, b.numero); }, 0);
      if (datos.totalBoletos < maxNum) throw new Error('Ya se asignó el boleto ' + maxNum + '; el total no puede ser menor.');
      actualizar_('sorteos', s, datos);
    } else {
      datos.estado = 'borrador'; datos.creado = ahoraIso_(); datos.prueba = !!d.prueba;
      s = insertar_('sorteos', [datos])[0];
    }
    marcarFotosUsadas_(datos.fotoId ? [datos.fotoId] : [], 'sorteo:' + s.id);
    auditar_(ctx.usuario.id, d.id ? 'editar-sorteo' : 'crear-sorteo', 'sorteos', s.id, datos);
    return vistaSorteo_(buscar_('sorteos', s.id), filas_('boletos'), porId_(filas_('fotos')));
  });
}
function estadoSorteo_(ctx, d) {
  return conBloqueo_(function () {
    var s = requerido_('sorteos', d.id, 'No se encontró el sorteo.');
    var estado = String(d.estado);
    if (WH_ESTADOS_SORTEO.indexOf(estado) < 0 || estado === 'finalizado') throw new Error('Estado inválido.');
    if (s.resultado) throw new Error('El sorteo ya tiene resultado oficial.');
    if (estado === 'publicado' && tiempo_(s.fechaSorteo) <= Date.now()) throw new Error('La fecha del sorteo ya pasó. Cámbiala antes de publicarlo.');
    if (estado === 'cancelado' && !texto_(d.motivo, 300, 'Escribe el motivo de la cancelación.', true)) throw new Error('Escribe el motivo de la cancelación.');
    actualizar_('sorteos', s, { estado: estado, actualizado: ahoraIso_() });
    var reintegrados = 0;
    if (estado === 'cancelado') {
      // Devolver los puntos de los boletos canjeados.
      filas_('boletos').filter(function (b) { return b.sorteoId === s.id && b.estado === 'activo'; }).forEach(function (b) {
        actualizar_('boletos', b, { estado: 'cancelado', cancelado: ahoraIso_() });
        if (b.puntos > 0) { movimiento_(b.clienteId, 'reintegro', b.puntos, 'Reintegro: sorteo cancelado ' + s.titulo, 'boleto', b.id, ctx.usuario.id); reintegrados += b.puntos; }
      });
    }
    publicacion_('sorteo', s.id, estado, ctx.usuario.id);
    auditar_(ctx.usuario.id, 'estado-sorteo', 'sorteos', s.id, { estado: estado, motivo: d.motivo || '', puntosReintegrados: reintegrados });
    return { estado: estado, puntosReintegrados: reintegrados };
  });
}
/** Eliminar sorteo: desaparece de las listas y del portal. Si aún no se realizaba, libera los boletos y devuelve los puntos canjeados. */
function eliminarSorteo_(ctx, d) {
  return conBloqueo_(function () {
    var s = requerido_('sorteos', d.id, 'No se encontró el sorteo.');
    if (s.estado === 'eliminado') return { eliminado: true };
    var reintegrados = 0, cancelados = 0, rechazadas = 0;
    if (!s.resultado) {
      filas_('boletos').filter(function (b) { return b.sorteoId === s.id && b.estado === 'activo'; }).forEach(function (b) {
        actualizar_('boletos', b, { estado: 'cancelado', cancelado: ahoraIso_() }); cancelados++;
        if (b.puntos > 0) { movimiento_(b.clienteId, 'reintegro', b.puntos, 'Reintegro: sorteo eliminado ' + s.titulo, 'boleto', b.id, ctx.usuario.id); reintegrados += b.puntos; }
      });
    }
    filas_('canjes').filter(function (x) { return x.sorteoId === s.id && x.estado === 'pendiente'; }).forEach(function (x) { actualizar_('canjes', x, { estado: 'rechazado', resuelto: ahoraIso_(), usuario: ctx.usuario.id, nota: 'Sorteo eliminado' }); rechazadas++; });
    actualizar_('sorteos', s, { estado: 'eliminado', actualizado: ahoraIso_() });
    publicacion_('sorteo', s.id, 'eliminado', ctx.usuario.id);
    auditar_(ctx.usuario.id, 'eliminar-sorteo', 'sorteos', s.id, { titulo: s.titulo, boletosCancelados: cancelados, puntosReintegrados: reintegrados, solicitudesRechazadas: rechazadas });
    return { eliminado: true, boletosCancelados: cancelados, puntosReintegrados: reintegrados };
  });
}
function participantesSorteo_(d) {
  var s = requerido_('sorteos', d.id, 'No se encontró el sorteo.'), clientes = porId_(filas_('clientes'));
  var porCliente = {};
  filas_('boletos').filter(function (b) { return b.sorteoId === s.id; }).forEach(function (b) {
    var p = porCliente[b.clienteId] || (porCliente[b.clienteId] = { clienteId: b.clienteId, nombre: clientes[b.clienteId] ? clientes[b.clienteId].nombre : '—', boletos: [] });
    p.boletos.push(vistaBoleto_(b, s));
  });
  return Object.keys(porCliente).map(function (k) { return porCliente[k]; }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
}
function asignarManual_(ctx, d) {
  return conBloqueo_(function () {
    var s = requerido_('sorteos', d.sorteoId, 'Elige un sorteo.'), c = requerido_('clientes', d.clienteId, 'Elige un cliente.');
    if (c.estado !== 'activo') throw new Error('El cliente está inactivo.');
    var origen = ['manual', 'promocion'].indexOf(d.origen) >= 0 ? d.origen : 'manual';
    var b = asignarBoletos_(s, c.id, d.numeros && d.numeros.length ? null : d.cantidad, origen, texto_(d.motivo, 200, 'Motivo inválido.', true), 0, false, d.prueba, d.numeros);
    auditar_(ctx.usuario.id, 'asignar-boletos', 'boletos', s.id, { cliente: c.id, origen: origen, numeros: b.map(function (x) { return x.numero; }), motivo: d.motivo || '' });
    return { numeros: b.map(function (x) { return vistaBoleto_(x, s).numero; }) };
  });
}
function cancelarBoleto_(ctx, d) {
  return conBloqueo_(function () {
    var b = requerido_('boletos', d.id, 'No se encontró el boleto.');
    if (b.estado !== 'activo') throw new Error('El boleto no está activo.');
    var s = requerido_('sorteos', b.sorteoId);
    if (s.resultado) throw new Error('El sorteo ya se realizó; el boleto no se puede cancelar.');
    actualizar_('boletos', b, { estado: 'cancelado', cancelado: ahoraIso_() });
    var reintegro = d.reintegrar && b.puntos > 0 ? b.puntos : 0;
    if (reintegro) movimiento_(b.clienteId, 'reintegro', reintegro, 'Reintegro del boleto ' + vistaBoleto_(b, s).numero + ' · ' + s.titulo, 'boleto', b.id, ctx.usuario.id);
    auditar_(ctx.usuario.id, 'cancelar-boleto', 'boletos', b.id, { reintegro: reintegro, motivo: d.motivo || '' });
    return { reintegro: reintegro };
  });
}
/** Canje de puntos por boletos. Desde el portal respeta el modo del sorteo; desde el panel se aplica directo. */
function canjear_(clienteId, sorteoId, cantidad, origen, usuario, prueba, numeros) {
  var c = requerido_('clientes', clienteId, 'No se encontró el cliente.');
  var s = requerido_('sorteos', sorteoId, 'No se encontró el sorteo.');
  var pedidos = normalizarNumeros_(s, numeros);
  if (pedidos.length) cantidad = pedidos.length;
  cantidad = entero_(cantidad, 'Elige cuántos boletos quieres canjear.', 1, 100);
  if (s.canjeModo === 'ninguno' || !s.costoPuntos) throw new Error('Este sorteo no permite canjear puntos.');
  if (s.estado !== 'publicado' || tiempo_(s.fechaSorteo) <= Date.now()) throw new Error('El sorteo no está recibiendo canjes.');
  var costo = s.costoPuntos * cantidad, disponible = saldo_(c.id).saldo - puntosReservados_(c.id);
  if (disponible < costo) throw new Error('Puntos insuficientes: se necesitan ' + costo + ' y hay ' + Math.max(0, disponible) + ' disponibles.');
  var directo = origen === 'panel' || s.canjeModo === 'automatico';
  if (!directo) {
    // Validar disponibilidad y límite antes de dejar la solicitud pendiente.
    if (s.maxPorCliente > 0) {
      var tiene = filas_('boletos').filter(function (b) { return b.sorteoId === s.id && b.clienteId === c.id && b.estado === 'activo'; }).length;
      var pend = filas_('canjes').filter(function (x) { return x.sorteoId === s.id && x.clienteId === c.id && x.estado === 'pendiente'; }).reduce(function (a, x) { return a + x.cantidad; }, 0);
      if (tiene + pend + cantidad > s.maxPorCliente) throw new Error('Máximo ' + s.maxPorCliente + ' boletos por cliente en este sorteo.');
    }
    if (pedidos.length) {
      var oc = ocupados_(s.id), tomados = pedidos.filter(function (n) { return oc[n]; });
      if (tomados.length) throw new Error((tomados.length > 1 ? 'Los números ' : 'El número ') + tomados.map(function (n) { return formatoNumero_(s, n); }).join(', ') + (tomados.length > 1 ? ' ya están ocupados' : ' ya está ocupado') + '. Elige otro.');
    }
    var pendiente = insertar_('canjes', [{ clienteId: c.id, sorteoId: s.id, cantidad: cantidad, puntos: costo, estado: 'pendiente', origen: origen, creado: ahoraIso_(), usuario: usuario || '', numeros: pedidos }])[0];
    auditar_(usuario || 'cliente:' + c.id, 'solicitar-canje', 'canjes', pendiente.id, { sorteo: s.id, cantidad: cantidad, puntos: costo });
    return { canje: pendiente, pendiente: true };
  }
  var canjeId = nuevoId_(WH_TABLAS.canjes.pre);
  var boletos = asignarBoletos_(s, c.id, cantidad, 'canje', canjeId, s.costoPuntos, true, prueba, pedidos);
  var canje = insertar_('canjes', [{ id: canjeId, clienteId: c.id, sorteoId: s.id, cantidad: cantidad, puntos: costo, estado: 'aprobado', origen: origen, creado: ahoraIso_(), resuelto: ahoraIso_(), usuario: usuario || '', numeros: boletos.map(function (b) { return b.numero; }) }])[0];
  movimiento_(c.id, 'canje', -costo, 'Canje: ' + cantidad + ' boleto' + (cantidad > 1 ? 's' : '') + ' · ' + s.titulo, 'canje', canje.id, usuario || 'cliente', prueba);
  auditar_(usuario || 'cliente:' + c.id, 'canje', 'canjes', canje.id, { sorteo: s.id, cantidad: cantidad, puntos: costo, numeros: boletos.map(function (b) { return b.numero; }) });
  return { canje: canje, numeros: boletos.map(function (b) { return vistaBoleto_(b, s).numero; }), saldo: saldo_(c.id) };
}
function resolverCanje_(ctx, d) {
  return conBloqueo_(function () {
    var cj = requerido_('canjes', d.id, 'No se encontró la solicitud.');
    if (cj.estado !== 'pendiente') throw new Error('La solicitud ya fue resuelta.');
    if (!d.aprobar) {
      actualizar_('canjes', cj, { estado: 'rechazado', resuelto: ahoraIso_(), usuario: ctx.usuario.id, nota: texto_(d.nota, 200, 'Nota inválida.', true) });
      auditar_(ctx.usuario.id, 'rechazar-canje', 'canjes', cj.id, d.nota || '');
      return { estado: 'rechazado' };
    }
    var s = requerido_('sorteos', cj.sorteoId), c = requerido_('clientes', cj.clienteId);
    if (s.estado !== 'publicado' || tiempo_(s.fechaSorteo) <= Date.now()) throw new Error('El sorteo ya no recibe canjes; rechaza la solicitud.');
    var costo = s.costoPuntos * cj.cantidad, disponible = saldo_(c.id).saldo - (puntosReservados_(c.id) - cj.puntos);
    if (disponible < costo) throw new Error('El cliente ya no tiene puntos suficientes (' + Math.max(0, disponible) + ' de ' + costo + ').');
    var boletos = asignarBoletos_(s, c.id, cj.cantidad, 'canje', cj.id, s.costoPuntos, false, false, cj.numeros && cj.numeros.length ? cj.numeros : null, cj.id);
    actualizar_('canjes', cj, { estado: 'aprobado', puntos: costo, resuelto: ahoraIso_(), usuario: ctx.usuario.id });
    movimiento_(c.id, 'canje', -costo, 'Canje aprobado: ' + cj.cantidad + ' boleto' + (cj.cantidad > 1 ? 's' : '') + ' · ' + s.titulo, 'canje', cj.id, ctx.usuario.id);
    auditar_(ctx.usuario.id, 'aprobar-canje', 'canjes', cj.id, { numeros: boletos.map(function (b) { return b.numero; }) });
    return { estado: 'aprobado', numeros: boletos.map(function (b) { return vistaBoleto_(b, s).numero; }) };
  });
}
function listarCanjes_(d) {
  var clientes = porId_(filas_('clientes')), sorteos = porId_(filas_('sorteos'));
  return filas_('canjes').filter(function (c) { return !d.estado || c.estado === d.estado; }).sort(porFechaDesc_('creado')).slice(0, 200).map(function (c) {
    var v = JSON.parse(JSON.stringify(c)); delete v._f;
    v.cliente = clientes[c.clienteId] ? clientes[c.clienteId].nombre : '—'; v.sorteo = sorteos[c.sorteoId] ? sorteos[c.sorteoId].titulo : '—';
    v.saldo = saldo_(c.clienteId).saldo; return v;
  });
}
/** Sorteo oficial: se decide aquí, en el servidor. La animación del panel solo lo representa. */
function realizarSorteo_(ctx, d) {
  return conBloqueo_(function () {
    var s = requerido_('sorteos', d.id, 'No se encontró el sorteo.');
    if (s.resultado) return { resultado: s.resultado, yaRealizado: true };
    if (['publicado', 'cerrado', 'pausado'].indexOf(s.estado) < 0) throw new Error('El sorteo debe estar publicado o cerrado para realizarse.');
    if (tiempo_(s.fechaSorteo) > Date.now()) throw new Error('Todavía no llega la fecha y hora del sorteo.');
    var activos = filas_('boletos').filter(function (b) { return b.sorteoId === s.id && b.estado === 'activo'; });
    if (!activos.length) throw new Error('No hay boletos activos en este sorteo.');
    var premios = (s.premios || []).length ? s.premios : ['Premio'];
    var bolsa = activos.slice(), clientes = porId_(filas_('clientes')), ganadores = [];
    premios.forEach(function (premio) {
      if (!bolsa.length) return;
      var i = indiceSeguro_(bolsa.length), b = bolsa.splice(i, 1)[0];
      var nombre = clientes[b.clienteId] ? clientes[b.clienteId].nombre : '';
      ganadores.push({ premio: premio, numero: vistaBoleto_(b, s).numero, boletoId: b.id, clienteId: b.clienteId, nombre: nombre, nombrePublico: nombrePublico_(nombre) });
    });
    var resultado = { fecha: ahoraIso_(), ganadores: ganadores, participantes: activos.length, metodo: 'Selección uniforme en el servidor con muestreo por rechazo (Utilities.getUuid)', usuario: ctx.usuario.id, operacion: d.opId || '' };
    actualizar_('sorteos', s, { resultado: resultado, estado: 'finalizado', actualizado: ahoraIso_() });
    publicacion_('sorteo', s.id, 'resultado', ctx.usuario.id);
    auditar_(ctx.usuario.id, 'sorteo-oficial', 'sorteos', s.id, resultado);
    return { resultado: resultado };
  });
}
function nombrePublico_(n) { var p = String(n || '').trim().split(/\s+/); return p.length > 1 ? p[0] + ' ' + p[1].charAt(0) + '.' : p[0] || ''; }

/* ------------------------------------------------------------------ promociones, anuncios y actividades */
function segmentosValidos_(d) { return { publico: d.publico === 'segmentos' ? 'segmentos' : 'todos', segmentos: d.publico === 'segmentos' ? lista_(d.segmentos, 20).map(function (s) { return texto_(s, 40, 'Segmento inválido.'); }) : [] }; }
function guardarPublicacion_(ctx, tabla, entidad, d) {
  return conBloqueo_(function () {
    var estado = WH_ESTADOS_PUB.indexOf(d.estado) >= 0 ? d.estado : 'borrador', seg = segmentosValidos_(d);
    if (seg.publico === 'segmentos' && !seg.segmentos.length) throw new Error('Elige al menos un segmento o publica para todos.');
    var datos = { titulo: texto_(d.titulo, 140, 'Escribe el título.'), fotoId: texto_(d.fotoId, 40, 'Foto inválida.', true), inicio: fecha_(d.inicio, 'Fecha de inicio inválida.', true), fin: fecha_(d.fin, 'Fecha final inválida.', true), estado: estado, publicarEn: fecha_(d.publicarEn, 'Fecha de publicación inválida.', true) };
    if (datos.inicio && datos.fin && datos.fin <= datos.inicio) throw new Error('La fecha final debe ser posterior a la inicial.');
    if (estado === 'programado' && !datos.publicarEn) throw new Error('Elige la fecha y hora para publicar.');
    if (tabla === 'promociones') {
      datos.descripcion = texto_(d.descripcion, 3000, 'La descripción es demasiado larga.', true);
      datos.productos = lista_(d.productos, 30).filter(function (id) { return !!buscar_('productos', id); });
      datos.precioNormal = numero_(d.precioNormal || 0, 'Precio normal inválido.'); datos.precioPromo = numero_(d.precioPromo || 0, 'Precio promocional inválido.');
      datos.descTipo = ['ninguno', 'porcentaje', 'monto'].indexOf(d.descTipo) >= 0 ? d.descTipo : 'ninguno'; datos.descValor = numero_(d.descValor || 0, 'Descuento inválido.');
      datos.puntosExtra = entero_(d.puntosExtra || 0, 'Puntos adicionales inválidos.', 0, 100000); datos.requisitos = texto_(d.requisitos, 1000, 'Requisitos demasiado largos.', true);
      datos.publico = seg.publico; datos.segmentos = seg.segmentos;
    } else if (tabla === 'anuncios') {
      datos.texto = texto_(d.texto, 5000, 'Escribe el texto del anuncio.');
      datos.prioridad = ['alta', 'normal', 'baja'].indexOf(d.prioridad) >= 0 ? d.prioridad : 'normal'; datos.publico = seg.publico; datos.segmentos = seg.segmentos;
    } else {
      datos.descripcion = texto_(d.descripcion, 3000, 'La descripción es demasiado larga.', true); datos.puntos = entero_(d.puntos || 0, 'Puntos inválidos.', 0, 100000); datos.cupo = entero_(d.cupo || 0, 'Cupo inválido.', 0, 100000);
    }
    if ('actualizado' in WH_TABLAS[tabla].cols.split(',').reduce(function (o, c) { o[c.split(':')[0]] = 1; return o; }, {})) datos.actualizado = ahoraIso_();
    var o;
    if (d.id) {
      o = requerido_(tabla, d.id);
      var antes = o.estado;
      actualizar_(tabla, o, datos);
      if (antes !== estado) publicacion_(entidad, o.id, estado, ctx.usuario.id);
    } else {
      datos.creado = ahoraIso_(); datos.prueba = !!d.prueba;
      o = insertar_(tabla, [datos])[0];
      publicacion_(entidad, o.id, estado, ctx.usuario.id);
    }
    marcarFotosUsadas_(datos.fotoId ? [datos.fotoId] : [], entidad + ':' + o.id);
    auditar_(ctx.usuario.id, (d.id ? 'editar-' : 'crear-') + entidad, tabla, o.id, { titulo: datos.titulo, estado: estado });
    return vistaPublicacion_(buscar_(tabla, o.id), tabla, Date.now(), porId_(filas_('fotos')));
  });
}
function vistaPublicacion_(o, tabla, ahora, fotos) {
  var v = JSON.parse(JSON.stringify(o)); delete v._f; delete v.prueba;
  v.foto = vistaFoto_(fotos[o.fotoId]); v.estadoVisible = estadoEfectivo_(o, ahora);
  if (tabla === 'promociones') {
    var productos = porId_(filas_('productos'));
    v.productosInfo = (o.productos || []).map(function (id) { var p = productos[id]; return p ? { id: p.id, nombre: p.nombre, precio: precioFinal_(p, ahora), puntos: p.puntos, foto: vistaFoto_(fotos[(p.fotos || [])[0]]) } : null; }).filter(Boolean);
  }
  if (tabla === 'anuncios') v.lecturas = filas_('lecturas').filter(function (l) { return l.anuncioId === o.id; }).length;
  if (tabla === 'actividades') v.participantes = filas_('participaciones').filter(function (p) { return p.actividadId === o.id && p.estado === 'registrada'; }).length;
  return v;
}
function listarPublicaciones_(tabla, d) {
  var ahora = Date.now(), fotos = porId_(filas_('fotos'));
  return filas_(tabla).filter(function (o) {
    if (o.estado === 'eliminado') return false;
    if (d.estado && d.estado !== 'todos') return estadoEfectivo_(o, ahora) === d.estado;
    return d.estado === 'todos' || o.estado !== 'archivado';
  }).sort(porFechaDesc_('creado')).map(function (o) { return vistaPublicacion_(o, tabla, ahora, fotos); });
}
function eliminarPublicacion_(ctx, tabla, entidad, d) {
  return conBloqueo_(function () {
    var o = requerido_(tabla, d.id);
    actualizar_(tabla, o, { estado: 'eliminado' });
    publicacion_(entidad, o.id, 'eliminado', ctx.usuario.id);
    auditar_(ctx.usuario.id, 'eliminar-' + entidad, tabla, o.id, o.titulo);
    return { eliminado: true };
  });
}
function registrarParticipacion_(ctx, d) {
  return conBloqueo_(function () {
    var a = requerido_('actividades', d.actividadId, 'Elige una actividad.'), c = requerido_('clientes', d.clienteId, 'Elige un cliente.');
    if (filas_('participaciones').some(function (p) { return p.actividadId === a.id && p.clienteId === c.id && p.estado === 'registrada'; })) throw new Error(c.nombre + ' ya está registrada en esta actividad.');
    var registrados = filas_('participaciones').filter(function (p) { return p.actividadId === a.id && p.estado === 'registrada'; }).length;
    if (a.cupo > 0 && registrados >= a.cupo) throw new Error('La actividad ya llenó su cupo.');
    var p = insertar_('participaciones', [{ actividadId: a.id, clienteId: c.id, fecha: ahoraIso_(), puntos: a.puntos, estado: 'registrada', usuario: ctx.usuario.id }])[0];
    if (a.puntos) movimiento_(c.id, 'actividad', a.puntos, 'Actividad: ' + a.titulo, 'participacion', p.id, ctx.usuario.id, d.prueba);
    auditar_(ctx.usuario.id, 'participacion', 'participaciones', p.id, { actividad: a.id, cliente: c.id, puntos: a.puntos });
    return { puntos: a.puntos, saldo: saldo_(c.id) };
  });
}
function cancelarParticipacion_(ctx, d) {
  return conBloqueo_(function () {
    var p = requerido_('participaciones', d.id);
    if (p.estado !== 'registrada') throw new Error('La participación ya estaba cancelada.');
    actualizar_('participaciones', p, { estado: 'cancelada' });
    if (p.puntos) movimiento_(p.clienteId, 'reverso', -p.puntos, 'Cancelación de participación', 'participacion', p.id, ctx.usuario.id);
    auditar_(ctx.usuario.id, 'cancelar-participacion', 'participaciones', p.id, '');
    return { ok: true };
  });
}
function participantesActividad_(d) {
  var clientes = porId_(filas_('clientes'));
  return filas_('participaciones').filter(function (p) { return p.actividadId === d.id; }).map(function (p) { return { id: p.id, clienteId: p.clienteId, nombre: clientes[p.clienteId] ? clientes[p.clienteId].nombre : '—', fecha: p.fecha, puntos: p.puntos, estado: p.estado }; });
}

/* ------------------------------------------------------------------ portal del cliente */
function clientePorToken_(token) {
  token = String(token || '').toLowerCase();
  var m = /([a-f0-9]{40})$/.exec(token);
  if (!m) throw new Error('Este enlace no es válido.');
  var c = filas_('clientes').filter(function (x) { return x.token === m[1]; })[0];
  if (!c) {
    var revocado = filas_('enlaces').some(function (e) { return e.token === m[1]; });
    throw new Error(revocado ? 'Este enlace ya no está activo. Pide tu enlace nuevo.' : 'Este enlace no es válido.');
  }
  if (c.estado !== 'activo' || c.acceso !== 'activo') throw new Error('Este acceso está desactivado. Comunícate con WhatsHome.');
  return c;
}
/** Contenido compartido por todos los portales (se calcula una vez y se guarda en caché). */
function feed_() {
  var clave = 'feed:' + (prop_('V_feed') || '0') + ':' + Math.floor(Date.now() / 120000);
  var f = cacheLeer_(clave);
  if (f) return f;
  var ahora = Date.now(), fotos = porId_(filas_('fotos')), cats = porId_(filas_('categorias')), boletos = filas_('boletos');
  var productos = filas_('productos').filter(function (p) { return publicadoAhora_(p, ahora); }).sort(function (a, b) { return String(b.publicarEn || b.creado).localeCompare(String(a.publicarEn || a.creado)); });
  f = {
    productos: productos.slice(0, 60).map(function (p) { var v = vistaProducto_(p, ahora, fotos, cats); delete v.fotoIds; delete v.estado; delete v.estadoVisible; delete v.codigo; return v; }),
    promociones: filas_('promociones').filter(function (p) { return publicadoAhora_(p, ahora); }).sort(porFechaDesc_('creado')).slice(0, 30).map(function (p) { return vistaPublicacion_(p, 'promociones', ahora, fotos); }),
    anuncios: filas_('anuncios').filter(function (a) { return publicadoAhora_(a, ahora); }).sort(function (a, b) { var pr = { alta: 0, normal: 1, baja: 2 }; return pr[a.prioridad] - pr[b.prioridad] || String(b.publicarEn || b.creado).localeCompare(String(a.publicarEn || a.creado)); }).slice(0, 30).map(function (a) { var v = vistaPublicacion_(a, 'anuncios', ahora, fotos); delete v.lecturas; return v; }),
    actividades: filas_('actividades').filter(function (a) { return publicadoAhora_(a, ahora); }).sort(porFechaDesc_('creado')).slice(0, 20).map(function (a) { var v = vistaPublicacion_(a, 'actividades', ahora, fotos); delete v.participantes; return v; }),
    sorteos: filas_('sorteos').filter(function (s) { return s.estado === 'publicado' || s.estado === 'pausado' || s.estado === 'cerrado' || (s.estado === 'finalizado' && ahora - tiempo_(s.fechaSorteo) < 45 * 86400000); }).sort(porFechaDesc_('fechaSorteo')).map(function (s) {
      var v = vistaSorteo_(s, boletos, fotos); delete v.participantes;
      if (v.resultado) v.resultado = { fecha: v.resultado.fecha, ganadores: v.resultado.ganadores.map(function (g) { return { premio: g.premio, numero: g.numero, nombre: g.nombrePublico, boletoId: g.boletoId }; }) };
      return v;
    })
  };
  cacheGuardar_(clave, f, 300);
  return f;
}
function paraCliente_(o, c) { return o.publico !== 'segmentos' || (o.segmentos || []).some(function (s) { return (c.segmentos || []).indexOf(s) >= 0; }); }
function portal_(token) {
  var c = clientePorToken_(token), f = feed_(), aj = ajustes_(), sorteos = porId_(filas_('sorteos'));
  var leidos = {};
  filas_('lecturas').forEach(function (l) { if (l.clienteId === c.id) leidos[l.anuncioId] = true; });
  var misBoletos = filas_('boletos').filter(function (b) { return b.clienteId === c.id && sorteos[b.sorteoId] && sorteos[b.sorteoId].estado !== 'eliminado'; }).map(function (b) { return vistaBoleto_(b, sorteos[b.sorteoId]); });
  var detalles = filas_('detalles');
  var foto = null;
  if (c.fotoId) { try { foto = datosFoto_({ id: c.fotoId }).dataUrl; } catch (e) { foto = null; } }
  return {
    negocio: { nombre: aj.negocio, lema: aj.lema, whatsapp: aj.whatsapp },
    cliente: { nombre: c.nombre, alias: c.alias, desde: c.creado, foto: foto },
    puntos: saldo_(c.id), reservados: puntosReservados_(c.id),
    movimientos: filas_('movimientos').filter(function (m) { return m.clienteId === c.id; }).sort(porFechaDesc_('fecha')).slice(0, 60).map(function (m) { return { fecha: m.fecha, tipo: m.tipo, puntos: m.puntos, concepto: m.concepto }; }),
    compras: filas_('compras').filter(function (x) { return x.clienteId === c.id && x.estado !== 'eliminada'; }).sort(porFechaDesc_('fecha')).slice(0, 40).map(function (x) { var v = vistaCompra_(x, detalles); delete v.notas; return v; }),
    boletos: misBoletos,
    canjes: filas_('canjes').filter(function (x) { return x.clienteId === c.id; }).sort(porFechaDesc_('creado')).slice(0, 20).map(function (x) { return { sorteoId: x.sorteoId, cantidad: x.cantidad, puntos: x.puntos, estado: x.estado, creado: x.creado }; }),
    sorteos: f.sorteos,
    promociones: f.promociones.filter(function (p) { return paraCliente_(p, c); }).map(function (p) { var v = JSON.parse(JSON.stringify(p)); delete v.segmentos; delete v.publico; return v; }),
    productos: f.productos,
    anuncios: f.anuncios.filter(function (a) { return paraCliente_(a, c); }).map(function (a) { var v = JSON.parse(JSON.stringify(a)); delete v.segmentos; delete v.publico; v.leido = !!leidos[a.id]; return v; }),
    actividades: f.actividades,
    participaciones: filas_('participaciones').filter(function (p) { return p.clienteId === c.id && p.estado === 'registrada'; }).map(function (p) { return p.actividadId; }),
    ahora: Date.now()
  };
}
function portalLeido_(d) {
  var c = clientePorToken_(d.t);
  var ids = lista_(d.anuncios, 50).map(String);
  var ya = {};
  filas_('lecturas').forEach(function (l) { if (l.clienteId === c.id) ya[l.anuncioId] = true; });
  var nuevos = ids.filter(function (id) { return !ya[id] && buscar_('anuncios', id); });
  if (nuevos.length) conBloqueo_(function () { insertar_('lecturas', nuevos.map(function (id) { return { anuncioId: id, clienteId: c.id, fecha: ahoraIso_() }; })); });
  return { ok: true };
}
function portalCanje_(d) {
  return conBloqueo_(function () {
    var c = clientePorToken_(d.t);
    var r = canjear_(c.id, d.sorteoId, d.cantidad, 'portal', '', false, d.numeros);
    return { pendiente: !!r.pendiente, numeros: r.numeros || [], saldo: saldo_(c.id) };
  });
}

/* ------------------------------------------------------------------ inicio, reportes, auditoría y respaldos */
function resumen_() {
  var ahora = Date.now(), inicioMes = new Date(); inicioMes.setDate(1); inicioMes.setHours(0, 0, 0, 0);
  var compras = filas_('compras').filter(function (c) { return c.estado === 'registrada'; });
  var mes = compras.filter(function (c) { return tiempo_(c.fecha) >= inicioMes.getTime(); });
  var clientes = porId_(filas_('clientes'));
  var boletos = filas_('boletos'), fotos = porId_(filas_('fotos'));
  return {
    clientes: filas_('clientes').filter(function (c) { return c.estado === 'activo'; }).length,
    comprasMes: mes.length, ventasMes: redondear_(mes.reduce(function (a, c) { return a + c.total; }, 0)),
    puntosCirculacion: filas_('movimientos').reduce(function (a, m) { return a + m.puntos; }, 0),
    canjesPendientes: filas_('canjes').filter(function (c) { return c.estado === 'pendiente'; }).length,
    sorteos: filas_('sorteos').filter(function (s) { return s.estado === 'publicado' || s.estado === 'pausado' || (s.estado === 'cerrado' && !s.resultado); }).map(function (s) { return vistaSorteo_(s, boletos, fotos); }),
    publicaciones: ['productos', 'promociones', 'anuncios', 'actividades'].reduce(function (o, t) { o[t] = filas_(t).filter(function (x) { return publicadoAhora_(x, ahora); }).length; return o; }, {}),
    ultimasCompras: compras.sort(porFechaDesc_('fecha')).slice(0, 5).map(function (c) { return { id: c.id, cliente: clientes[c.clienteId] ? clientes[c.clienteId].nombre : '—', total: c.total, puntos: c.puntos, fecha: c.fecha }; }),
    sinRespaldoHoras: prop_('ULTIMO_RESPALDO') ? Math.round((ahora - Number(prop_('ULTIMO_RESPALDO'))) / 3600000) : null
  };
}
function reportes_(d) {
  var desde = d.desde ? tiempo_(d.desde) : 0, hasta = d.hasta ? tiempo_(d.hasta) : Infinity;
  var dentro = function (f) { var t = tiempo_(f); return t >= desde && t < hasta; };
  var compras = filas_('compras').filter(function (c) { return c.estado === 'registrada' && dentro(c.fecha); });
  var ids = {}; compras.forEach(function (c) { ids[c.id] = true; });
  var vendidos = {};
  filas_('detalles').forEach(function (x) { if (ids[x.compraId]) { var k = x.productoId || x.nombre; var v = vendidos[k] || (vendidos[k] = { nombre: x.nombre, unidades: 0, importe: 0 }); v.unidades += x.cantidad; v.importe = redondear_(v.importe + x.importe); } });
  var movs = filas_('movimientos').filter(function (m) { return dentro(m.fecha); });
  var promos = {};
  compras.forEach(function (c) { (c.detalleReglas || []).forEach(function (r) { if (/^Promoción: /.test(r.concepto)) { var k = r.concepto.replace(/^Promoción: /, ''); promos[k] = (promos[k] || 0) + 1; } }); });
  var sorteos = porId_(filas_('sorteos')), boletosPorSorteo = {};
  filas_('boletos').filter(function (b) { return b.estado === 'activo' && dentro(b.creado); }).forEach(function (b) { var s = sorteos[b.sorteoId]; var k = s ? s.titulo : b.sorteoId; var v = boletosPorSorteo[k] || (boletosPorSorteo[k] = { sorteo: k, boletos: 0, clientes: {} }); v.boletos++; v.clientes[b.clienteId] = 1; });
  var actividades = porId_(filas_('actividades')), porActividad = {};
  filas_('participaciones').filter(function (p) { return p.estado === 'registrada' && dentro(p.fecha); }).forEach(function (p) { var a = actividades[p.actividadId]; var k = a ? a.titulo : p.actividadId; porActividad[k] = (porActividad[k] || 0) + 1; });
  var ahora = Date.now();
  return {
    clientesNuevos: filas_('clientes').filter(function (c) { return dentro(c.creado); }).length, clientesActivos: filas_('clientes').filter(function (c) { return c.estado === 'activo'; }).length,
    compras: compras.length, ingresos: redondear_(compras.reduce(function (a, c) { return a + c.total; }, 0)),
    masVendidos: Object.keys(vendidos).map(function (k) { return vendidos[k]; }).sort(function (a, b) { return b.unidades - a.unidades; }).slice(0, 15),
    puntosGenerados: movs.filter(function (m) { return m.puntos > 0 && m.tipo !== 'reintegro'; }).reduce(function (a, m) { return a + m.puntos; }, 0),
    puntosCanjeados: -movs.filter(function (m) { return m.tipo === 'canje'; }).reduce(function (a, m) { return a + m.puntos; }, 0),
    promociones: Object.keys(promos).map(function (k) { return { promocion: k, compras: promos[k] }; }).sort(function (a, b) { return b.compras - a.compras; }),
    boletos: Object.keys(boletosPorSorteo).map(function (k) { var v = boletosPorSorteo[k]; return { sorteo: v.sorteo, boletos: v.boletos, participantes: Object.keys(v.clientes).length }; }),
    actividades: Object.keys(porActividad).map(function (k) { return { actividad: k, participantes: porActividad[k] }; }),
    vigentes: ['productos', 'promociones', 'anuncios', 'actividades'].reduce(function (o, t) { o[t] = filas_(t).filter(function (x) { return publicadoAhora_(x, ahora); }).length; return o; }, {}),
    detalleCompras: compras.sort(porFechaDesc_('fecha')).slice(0, 2000).map(function (c) { return { fecha: c.fecha, cliente: (buscar_('clientes', c.clienteId) || {}).nombre || '', total: c.total, puntos: c.puntos, boletos: c.boletos }; })
  };
}
function auditoria_(d) {
  var sh = pestana_('auditoria'), cols = columnas_('auditoria'), total = Math.max(sh.getLastRow() - 1, 0);
  var off = Number(d.off) || 0, lim = Math.min(Number(d.lim) || 50, 200);
  var fin = total - off, ini = Math.max(fin - lim, 0);
  if (fin <= 0) return { total: total, off: off, filas: [] };
  var usuarios = porId_(filas_('usuarios'));
  var filas = sh.getRange(ini + 2, 1, fin - ini, cols.length).getValues().reverse().map(function (r) {
    var o = {}; cols.forEach(function (c, i) { o[c.k] = convertir_(r[i], c.t); });
    o.usuarioNombre = usuarios[o.usuario] ? usuarios[o.usuario].nombre : o.usuario; return o;
  });
  return { total: total, off: off, filas: filas };
}
function crearRespaldo_(usuario, motivo) {
  var nombre = 'Respaldo WhatsHome ' + Utilities.formatDate(new Date(), WH_ZONA, 'yyyy-MM-dd HH.mm') + (motivo ? ' · ' + motivo : '');
  var copia = DriveApp.getFileById(hoja_().getId()).makeCopy(nombre, subcarpeta_('Respaldos'));
  setProp_('ULTIMO_RESPALDO', String(Date.now()));
  auditar_(usuario || 'sistema', 'respaldo', 'hoja', copia.getId(), nombre);
  return { id: copia.getId(), nombre: nombre, url: copia.getUrl() };
}
function listarRespaldos_() {
  var it = subcarpeta_('Respaldos').getFiles(), lista = [];
  while (it.hasNext() && lista.length < 200) { var f = it.next(); lista.push({ id: f.getId(), nombre: f.getName(), fecha: f.getDateCreated().toISOString(), url: f.getUrl() }); }
  return lista.sort(porFechaDesc_('fecha')).slice(0, 60);
}
/** Respaldo automático diario: se hace al primer cambio del día, sin activadores. */
function respaldoDiario_(usuario) {
  var ultimo = Number(prop_('ULTIMO_RESPALDO') || 0);
  if (Date.now() - ultimo > 24 * 3600000) { try { crearRespaldo_(usuario, 'automático'); } catch (e) { console.error('Respaldo automático falló: ' + mensaje_(e)); } }
}
