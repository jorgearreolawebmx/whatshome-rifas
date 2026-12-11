/**
 * WhatsHome — plataforma de clientes, puntos, productos, promociones y sorteos.
 * Base.js: configuración, capa de datos sobre Google Sheets, caché, bloqueo,
 * utilidades, auditoría y operaciones idempotentes.
 *
 * Los datos viven en la hoja privada "WhatsHome Rifas - Base de datos" y los
 * archivos en la carpeta privada "WhatsHome" de Google Drive. Este código no
 * contiene contraseñas ni secretos: las claves se guardan como hash con sal en
 * las propiedades privadas del script.
 */
var WH_VERSION = '2.0.0';
var WH_ZONA = 'America/Mexico_City';
var WH_HOJA_PREDETERMINADA = '1CkEAFgM_OtottQPVmnK0isMeMuLdrhhmXxdcbaeU1EY';

/* Tipos de columna: s texto · n número · b sí/no · j JSON · d fecha ISO (texto) */
var WH_TABLAS = {
  clientes: { hoja: 'Clientes', pre: 'CLI', cols: 'id:s,nombre:s,telefono:s,correo:s,alias:s,fotoId:s,segmentos:j,notas:s,estado:s,token:s,acceso:s,creado:d,actualizado:d,prueba:b' },
  enlaces: { hoja: 'Enlaces', pre: 'ENL', cols: 'id:s,clienteId:s,token:s,estado:s,creado:d,revocado:d,motivo:s' },
  usuarios: { hoja: 'Usuarios', pre: 'USR', cols: 'id:s,usuario:s,nombre:s,rol:s,permisos:j,hash:s,sal:s,iter:n,estado:s,creado:d,claveCambiada:d' },
  sesiones: { hoja: 'Sesiones', pre: 'SES', cols: 'id:s,usuarioId:s,tokenHash:s,creado:d,expira:d,ultimo:d,dispositivo:s,estado:s' },
  categorias: { hoja: 'Categorias', pre: 'CAT', cols: 'id:s,nombre:s,plantilla:j,orden:n,estado:s' },
  productos: { hoja: 'Productos', pre: 'PRO', cols: 'id:s,nombre:s,descripcion:s,categoriaId:s,marca:s,codigo:s,precio:n,descTipo:s,descValor:n,descInicio:d,descFin:d,descTexto:s,specs:j,caracteristicas:j,variantes:j,disponibilidad:s,etiquetas:j,fotos:j,puntos:n,estado:s,publicarEn:d,destacado:b,novedad:b,oferta:b,creado:d,actualizado:d,prueba:b' },
  fotos: { hoja: 'Fotos', pre: 'FOT', cols: 'id:s,nombre:s,categoria:s,webId:s,miniId:s,originalId:s,hash:s,formato:s,ancho:n,alto:n,bytes:n,bytesMini:n,publica:b,ref:s,estado:s,creado:d,prueba:b' },
  compras: { hoja: 'Compras', pre: 'COM', cols: 'id:s,clienteId:s,fecha:d,subtotal:n,descuento:n,total:n,puntos:n,boletos:n,detalleReglas:j,notas:s,estado:s,creado:d,usuario:s,canceladaEn:d,motivoCancelacion:s,prueba:b' },
  detalles: { hoja: 'CompraDetalle', pre: 'DET', cols: 'id:s,compraId:s,productoId:s,nombre:s,cantidad:n,precio:n,descuento:n,importe:n,puntos:n' },
  reglas: { hoja: 'ReglasPuntos', pre: 'REG', cols: 'id:s,nombre:s,tipo:s,valor:n,monto:n,minimo:n,alcance:s,refId:s,inicio:d,fin:d,estado:s,creado:d' },
  movimientos: { hoja: 'MovPuntos', pre: 'MOV', cols: 'id:s,clienteId:s,fecha:d,tipo:s,puntos:n,concepto:s,refTipo:s,refId:s,usuario:s,prueba:b' },
  canjes: { hoja: 'Canjes', pre: 'CJE', cols: 'id:s,clienteId:s,sorteoId:s,cantidad:n,puntos:n,estado:s,origen:s,creado:d,resuelto:d,usuario:s,nota:s,numeros:j' },
  sorteos: { hoja: 'Sorteos', pre: 'SOR', cols: 'id:s,titulo:s,descripcion:s,premios:j,fotoId:s,totalBoletos:n,costoPuntos:n,canjeModo:s,maxPorCliente:n,boletosCompraMonto:n,boletosCompraCantidad:n,inicio:d,fechaSorteo:d,estado:s,resultado:j,creado:d,actualizado:d,prueba:b' },
  boletos: { hoja: 'Boletos', pre: 'BOL', cols: 'id:s,sorteoId:s,numero:n,clienteId:s,origen:s,refId:s,puntos:n,estado:s,creado:d,cancelado:d,prueba:b' },
  actividades: { hoja: 'Actividades', pre: 'ACT', cols: 'id:s,titulo:s,descripcion:s,fotoId:s,puntos:n,inicio:d,fin:d,estado:s,publicarEn:d,cupo:n,creado:d,prueba:b' },
  participaciones: { hoja: 'Participaciones', pre: 'PAR', cols: 'id:s,actividadId:s,clienteId:s,fecha:d,puntos:n,estado:s,usuario:s' },
  promociones: { hoja: 'Promociones', pre: 'PRM', cols: 'id:s,titulo:s,descripcion:s,fotoId:s,productos:j,precioNormal:n,precioPromo:n,descTipo:s,descValor:n,puntosExtra:n,requisitos:s,inicio:d,fin:d,estado:s,publicarEn:d,publico:s,segmentos:j,creado:d,actualizado:d,prueba:b' },
  anuncios: { hoja: 'Anuncios', pre: 'ANU', cols: 'id:s,titulo:s,texto:s,fotoId:s,prioridad:s,inicio:d,fin:d,estado:s,publicarEn:d,publico:s,segmentos:j,creado:d,actualizado:d,prueba:b' },
  lecturas: { hoja: 'LecturasAnuncios', pre: 'LEC', cols: 'id:s,anuncioId:s,clienteId:s,fecha:d' },
  publicaciones: { hoja: 'HistorialPublicaciones', pre: 'PUB', cols: 'id:s,tipo:s,refId:s,accion:s,fecha:d,usuario:s' },
  auditoria: { hoja: 'Auditoria', pre: 'AUD', cols: 'id:s,fecha:d,usuario:s,accion:s,entidad:s,entidadId:s,detalle:s' },
  ajustes: { hoja: 'Ajustes', pre: 'AJU', cols: 'clave:s,valor:s' },
  operaciones: { hoja: 'Operaciones2', pre: 'OPE', cols: 'id:s,accion:s,fecha:d,resultado:s' }
};

var WH_AJUSTES_BASE = {
  negocio: 'WhatsHome',
  lema: 'El negocio del hogar',
  whatsapp: '',
  sesionHoras: '12',
  maxIntentos: '5',
  bloqueoMinutos: '15',
  fotosPublicas: 'si',
  segmentos: '[]',
  moneda: 'MXN'
};

/* ------------------------------------------------------------------ utilidades */
function ahoraIso_() { return new Date().toISOString(); }
function tiempo_(v) { if (!v) return NaN; var t = v instanceof Date ? v.getTime() : new Date(v).getTime(); return t; }
function aleatorioHex_(n) { var s = ''; while (s.length < n) s += Utilities.getUuid().replace(/-/g, '').replace(/^(.{12}).(.{3}).(.*)$/, '$1$2$3'); return s.slice(0, n); }
function nuevoId_(pre) { return pre + '-' + Utilities.formatDate(new Date(), WH_ZONA, 'yyMMdd') + '-' + aleatorioHex_(10); }
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function sha256_(texto) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(texto), Utilities.Charset.UTF_8)); }
function texto_(v, max, msg, opcional) {
  var t = String(v == null ? '' : v).trim();
  if (!t && !opcional) throw new Error(msg);
  if (t.length > max) throw new Error(msg + ' (máximo ' + max + ' caracteres)');
  return t;
}
function numero_(v, msg, min, max) {
  if (v === '' || v == null) v = 0;
  var n = Number(v);
  if (!isFinite(n) || n < (min == null ? 0 : min) || n > (max == null ? 1e9 : max)) throw new Error(msg);
  return Math.round(n * 100) / 100;
}
function entero_(v, msg, min, max) { var n = numero_(v, msg, min, max); if (Math.floor(n) !== n) throw new Error(msg); return n; }
function fecha_(v, msg, opcional) {
  if (!v) { if (opcional) return ''; throw new Error(msg); }
  var d = new Date(v);
  if (isNaN(d.getTime())) throw new Error(msg);
  return d.toISOString();
}
function lista_(v, max) { if (!Array.isArray(v)) return []; return v.slice(0, max || 50); }
function bool_(v) { return v === true || v === 'true' || v === 1 || v === 'si'; }
function mensaje_(e) { return e && e.message ? String(e.message).slice(0, 300) : 'Ocurrió un error inesperado.'; }
function redondear_(n) { return Math.round(Number(n || 0) * 100) / 100; }
function slug_(t) {
  return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}
function telefonoNormal_(t) { return String(t || '').replace(/[^\d+]/g, ''); }
function porId_(filas) { var m = {}; filas.forEach(function (f) { m[f.id] = f; }); return m; }

/* ------------------------------------------------------------------ hoja y propiedades */
var WH_MEMO = { tablas: {}, ss: null, props: null };
function props_() { return PropertiesService.getScriptProperties(); }
function prop_(k) { if (!WH_MEMO.props) WH_MEMO.props = props_().getProperties(); return WH_MEMO.props[k] == null ? null : WH_MEMO.props[k]; }
function setProp_(k, v) { props_().setProperty(k, String(v)); if (WH_MEMO.props) WH_MEMO.props[k] = String(v); }
function delProp_(k) { props_().deleteProperty(k); if (WH_MEMO.props) delete WH_MEMO.props[k]; }
function hoja_() {
  if (!WH_MEMO.ss) WH_MEMO.ss = SpreadsheetApp.openById(prop_('HOJA_ID') || WH_HOJA_PREDETERMINADA);
  return WH_MEMO.ss;
}
function columnas_(nombre) {
  return WH_TABLAS[nombre].cols.split(',').map(function (c) { var p = c.split(':'); return { k: p[0], t: p[1] }; });
}
function pestana_(nombre) {
  var def = WH_TABLAS[nombre];
  var ss = hoja_();
  var sh = ss.getSheetByName(def.hoja);
  if (!sh) {
    var cols = columnas_(nombre);
    sh = ss.insertSheet(def.hoja);
    sh.getRange(1, 1, 1, cols.length).setValues([cols.map(function (c) { return c.k; })]).setFontWeight('bold').setBackground('#191716').setFontColor('#ffffff');
    sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), cols.length).setNumberFormat('@');
    sh.setFrozenRows(1);
  } else if (!WH_MEMO['enc:' + nombre]) {
    var cs = columnas_(nombre);
    if (sh.getLastColumn() < cs.length) {
      sh.getRange(1, 1, 1, cs.length).setValues([cs.map(function (c) { return c.k; })]).setFontWeight('bold').setBackground('#191716').setFontColor('#ffffff');
      sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), cs.length).setNumberFormat('@');
    }
    WH_MEMO['enc:' + nombre] = true;
  }
  return sh;
}

/* ------------------------------------------------------------------ caché por versión */
function versionTabla_(nombre) { return prop_('V_' + nombre) || '0'; }
function subirVersion_(nombre) {
  var v = String(Number(versionTabla_(nombre)) + 1);
  setProp_('V_' + nombre, v);
  if (nombre !== 'auditoria' && nombre !== 'operaciones' && nombre !== 'sesiones' && nombre !== 'lecturas') setProp_('V_feed', String(Number(prop_('V_feed') || 0) + 1));
}
function cacheLeer_(clave) {
  try {
    var c = CacheService.getScriptCache();
    var meta = c.get(clave + ':n');
    if (!meta) return null;
    var n = Number(meta), claves = [];
    for (var i = 0; i < n; i++) claves.push(clave + ':' + i);
    var partes = c.getAll(claves), txt = '';
    for (var j = 0; j < n; j++) { if (partes[claves[j]] == null) return null; txt += partes[claves[j]]; }
    return JSON.parse(txt);
  } catch (e) { return null; }
}
function cacheGuardar_(clave, valor, segundos) {
  try {
    var txt = JSON.stringify(valor);
    if (txt.length > 800000) return;
    var obj = {}, n = 0;
    for (var i = 0; i < txt.length; i += 90000) obj[clave + ':' + (n++)] = txt.slice(i, i + 90000);
    obj[clave + ':n'] = String(n);
    CacheService.getScriptCache().putAll(obj, segundos || 21600);
  } catch (e) { /* la caché es opcional */ }
}

/* ------------------------------------------------------------------ capa de tabla */
function convertir_(valor, tipo) {
  if (tipo === 'n') { var n = Number(valor); return valor === '' || !isFinite(n) ? 0 : n; }
  if (tipo === 'b') return valor === true || valor === 'TRUE' || valor === 'true' || valor === 1 || valor === '1';
  if (tipo === 'j') { if (valor === '' || valor == null) return null; try { return JSON.parse(String(valor)); } catch (e) { return null; } }
  if (tipo === 'd') return valor instanceof Date ? valor.toISOString() : String(valor == null ? '' : valor);
  return valor instanceof Date ? valor.toISOString() : String(valor == null ? '' : valor);
}
function aCelda_(valor, tipo) {
  if (tipo === 'j') return valor == null ? '' : JSON.stringify(valor);
  if (tipo === 'b') return valor ? 'true' : 'false';
  if (tipo === 'n') return valor === '' || valor == null ? 0 : Number(valor);
  return valor == null ? '' : String(valor);
}
/** Devuelve todas las filas de una tabla como objetos (con _f = número de fila). Una lectura por solicitud. */
function filas_(nombre) {
  if (WH_MEMO.tablas[nombre]) return WH_MEMO.tablas[nombre];
  var clave = 't:' + nombre + ':' + versionTabla_(nombre);
  var datos = nombre === 'auditoria' || nombre === 'operaciones' ? null : cacheLeer_(clave);
  if (!datos) {
    var sh = pestana_(nombre), cols = columnas_(nombre), ultima = sh.getLastRow();
    var valores = ultima > 1 ? sh.getRange(2, 1, ultima - 1, cols.length).getValues() : [];
    datos = [];
    for (var i = 0; i < valores.length; i++) {
      var fila = valores[i];
      if (fila[0] === '' || fila[0] == null) continue;
      var o = { _f: i + 2 };
      for (var j = 0; j < cols.length; j++) o[cols[j].k] = convertir_(fila[j], cols[j].t);
      datos.push(o);
    }
    if (nombre !== 'auditoria' && nombre !== 'operaciones') cacheGuardar_(clave, datos);
  }
  WH_MEMO.tablas[nombre] = datos;
  return datos;
}
function buscar_(nombre, id) {
  var lista = filas_(nombre);
  for (var i = 0; i < lista.length; i++) if (lista[i].id === id) return lista[i];
  return null;
}
function requerido_(nombre, id, msg) { var f = buscar_(nombre, id); if (!f) throw new Error(msg || 'No se encontró el registro.'); return f; }
/** Inserta varias filas en una sola escritura. */
function insertar_(nombre, objetos) {
  if (!objetos.length) return objetos;
  var sh = pestana_(nombre), cols = columnas_(nombre), lista = filas_(nombre);
  var inicio = Math.max(sh.getLastRow(), 1) + 1;
  var matriz = objetos.map(function (o) {
    if (!o.id && nombre !== 'ajustes') o.id = nuevoId_(WH_TABLAS[nombre].pre);
    return cols.map(function (c) { return aCelda_(o[c.k], c.t); });
  });
  sh.getRange(inicio, 1, matriz.length, cols.length).setNumberFormat('@').setValues(matriz);
  objetos.forEach(function (o, i) {
    o._f = inicio + i;
    var copia = { _f: inicio + i };
    cols.forEach(function (c) { copia[c.k] = convertir_(aCelda_(o[c.k], c.t), c.t); });
    lista.push(copia);
  });
  subirVersion_(nombre);
  return objetos;
}
/** Actualiza campos de una fila existente (una escritura). */
function actualizar_(nombre, fila, cambios) {
  var cols = columnas_(nombre), sh = pestana_(nombre);
  // Comprobar que la fila sigue en su lugar (por si alguien editó la hoja a mano).
  var llave = nombre === 'ajustes' ? fila.clave : fila.id;
  if (!(fila._f >= 2) || String(sh.getRange(fila._f, 1).getValue()) !== String(llave)) {
    var celda = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).createTextFinder(String(llave)).matchEntireCell(true).findNext();
    if (!celda) throw new Error('El registro cambió en la hoja. Recarga la página e intenta de nuevo.');
    fila._f = celda.getRow();
  }
  Object.keys(cambios).forEach(function (k) { fila[k] = cambios[k]; });
  var valores = cols.map(function (c) { return aCelda_(fila[c.k], c.t); });
  sh.getRange(fila._f, 1, 1, cols.length).setValues([valores]);
  subirVersion_(nombre);
  return fila;
}
/** Borra filas físicamente (solo para registros que nunca tuvieron historial). */
function borrarFilas_(nombre, filasABorrar) {
  var sh = pestana_(nombre);
  filasABorrar.map(function (f) { return f._f; }).sort(function (a, b) { return b - a; }).forEach(function (n) { sh.deleteRow(n); });
  WH_MEMO.tablas[nombre] = null;
  delete WH_MEMO.tablas[nombre];
  subirVersion_(nombre);
}

/* ------------------------------------------------------------------ ajustes */
function ajustes_() {
  var base = JSON.parse(JSON.stringify(WH_AJUSTES_BASE));
  filas_('ajustes').forEach(function (f) { if (f.clave) base[f.clave] = f.valor; });
  return base;
}
function guardarAjuste_(clave, valor) {
  var lista = filas_('ajustes');
  for (var i = 0; i < lista.length; i++) if (lista[i].clave === clave) return actualizar_('ajustes', lista[i], { valor: String(valor) });
  return insertar_('ajustes', [{ clave: clave, valor: String(valor) }]);
}

/* ------------------------------------------------------------------ auditoría */
function auditar_(usuario, accion, entidad, entidadId, detalle) {
  insertar_('auditoria', [{ fecha: ahoraIso_(), usuario: usuario || 'sistema', accion: accion, entidad: entidad || '', entidadId: entidadId || '', detalle: typeof detalle === 'string' ? detalle : JSON.stringify(detalle || {}).slice(0, 2000) }]);
}
function publicacion_(tipo, refId, accion, usuario) {
  insertar_('publicaciones', [{ tipo: tipo, refId: refId, accion: accion, fecha: ahoraIso_(), usuario: usuario || '' }]);
}

/* ------------------------------------------------------------------ bloqueo e idempotencia */
var WH_PROFUNDIDAD = 0;
function conBloqueo_(fn) {
  if (WH_PROFUNDIDAD > 0) return fn(); // ya estamos dentro del bloqueo
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(45000)) { var ocupado = new Error('El sistema está ocupado con otra operación. Intenta de nuevo en unos segundos.'); ocupado.ocupado = true; throw ocupado; }
  // Dentro del bloqueo se vuelve a leer todo: otra operación pudo cambiar los datos mientras esperábamos.
  WH_MEMO.tablas = {}; WH_MEMO.props = null;
  WH_PROFUNDIDAD++;
  try { return fn(); } finally { WH_PROFUNDIDAD--; lock.releaseLock(); }
}
/** Si la operación ya se ejecutó (mismo opId), devuelve el resultado guardado en lugar de repetirla. */
function operacionPrevia_(opId) {
  if (!opId) return null;
  var c = CacheService.getScriptCache().get('op:' + opId);
  if (c) return JSON.parse(c);
  var sh = pestana_('operaciones');
  if (sh.getLastRow() < 2) return null;
  var celda = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(opId).matchEntireCell(true).findNext();
  if (!celda) return null;
  var fila = sh.getRange(celda.getRow(), 1, 1, 4).getValues()[0];
  try { return JSON.parse(String(fila[3])); } catch (e) { return { ok: true, duplicado: true }; }
}
function guardarOperacion_(opId, accion, resultado) {
  if (!opId) return;
  var txt = JSON.stringify(resultado);
  if (txt.length > 40000) txt = JSON.stringify({ ok: true, duplicado: true });
  insertar_('operaciones', [{ id: opId, accion: accion, fecha: ahoraIso_(), resultado: txt }]);
  try { CacheService.getScriptCache().put('op:' + opId, txt, 21600); } catch (e) { /* opcional */ }
}

/* ------------------------------------------------------------------ Drive */
var WH_SUBCARPETAS = ['Productos', 'Promociones', 'Anuncios', 'Actividades', 'Clientes', 'Miniaturas', 'Respaldos'];
function carpetaRaiz_() {
  var id = prop_('DRIVE_RAIZ');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* se vuelve a buscar */ } }
  var existentes = DriveApp.getRootFolder().getFoldersByName('WhatsHome');
  var raiz = existentes.hasNext() ? existentes.next() : DriveApp.getRootFolder().createFolder('WhatsHome');
  setProp_('DRIVE_RAIZ', raiz.getId());
  return raiz;
}
function subcarpeta_(nombre) {
  if (WH_SUBCARPETAS.indexOf(nombre) < 0) nombre = 'Productos';
  var clave = 'DRIVE_' + nombre.toUpperCase();
  var id = prop_(clave);
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* se vuelve a buscar */ } }
  var raiz = carpetaRaiz_();
  var it = raiz.getFoldersByName(nombre);
  var carpeta = it.hasNext() ? it.next() : raiz.createFolder(nombre);
  setProp_(clave, carpeta.getId());
  return carpeta;
}
function prepararDrive_() { carpetaRaiz_(); WH_SUBCARPETAS.forEach(subcarpeta_); return carpetaRaiz_().getUrl(); }
