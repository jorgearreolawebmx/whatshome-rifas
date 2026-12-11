/**
 * Acceso.js: instalación (primera contraseña), inicio de sesión, sesiones,
 * bloqueo por intentos, recuperación controlada y permisos por rol.
 *
 * - Las contraseñas se guardan como HMAC-SHA256 iterado con sal aleatoria.
 * - El código de instalación/recuperación se escribe solo en la hoja privada
 *   (pestaña "Instalacion"), que únicamente la dueña de la cuenta de Google puede abrir.
 * - Las sesiones son tokens aleatorios; en la hoja solo se guarda su hash.
 */
var WH_MODULOS = ['inicio', 'clientes', 'compras', 'productos', 'puntos', 'canjes', 'sorteos', 'promociones', 'anuncios', 'actividades', 'fotos', 'reportes', 'ajustes', 'auditoria', 'usuarios'];
var WH_SOLO_ADMIN = ['ajustes', 'auditoria', 'usuarios'];
var WH_ITERACIONES = 1200;

function hashClave_(clave, sal, iter) {
  var h = sha256_(sal + ':' + clave);
  for (var i = 0; i < iter; i++) h = hex_(Utilities.computeHmacSha256Signature(h + sal, clave));
  return h;
}
function validarClaveNueva_(clave) {
  clave = String(clave || '');
  if (clave.length < 10) throw new Error('La contraseña debe tener al menos 10 caracteres.');
  if (clave.length > 128) throw new Error('La contraseña es demasiado larga.');
  if (/^(.)\1+$/.test(clave) || /^(1234567890|0123456789|contrase(n|ñ)a)/i.test(clave)) throw new Error('Elige una contraseña menos predecible.');
  return clave;
}
function codigoLegible_() {
  var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', hex = aleatorioHex_(20), s = '';
  for (var i = 0; i < 10; i++) s += abc[parseInt(hex.substr(i * 2, 2), 16) % abc.length];
  return s.slice(0, 5) + '-' + s.slice(5);
}
function instalado_() {
  return filas_('usuarios').some(function (u) { return u.rol === 'admin' && u.estado === 'activo'; });
}
/** Escribe un código de un solo uso en la pestaña privada "Instalacion". */
function emitirCodigo_(tipo, minutos) {
  var codigo = codigoLegible_();
  setProp_('CODIGO_HASH', sha256_(codigo.replace(/-/g, '')));
  setProp_('CODIGO_TIPO', tipo);
  setProp_('CODIGO_VENCE', String(minutos ? Date.now() + minutos * 60000 : 0));
  var ss = hoja_(), sh = ss.getSheetByName('Instalacion') || ss.insertSheet('Instalacion');
  sh.clear();
  sh.getRange(1, 1, 4, 2).setNumberFormat('@').setValues([
    ['Código', codigo],
    ['Para', tipo === 'instalacion' ? 'Crear la contraseña de la administradora (primer acceso)' : 'Recuperar la contraseña de la administradora'],
    ['Válido hasta', minutos ? Utilities.formatDate(new Date(Date.now() + minutos * 60000), WH_ZONA, 'dd/MM/yyyy HH:mm') : 'Hasta que se use'],
    ['Nota', 'Este código es privado y de un solo uso. Solo se ve en esta hoja, que no está compartida.']
  ]);
  sh.getRange(1, 1, 4, 1).setFontWeight('bold');
  return codigo;
}
function verificarCodigo_(codigo, tipo) {
  var h = prop_('CODIGO_HASH');
  if (!h || prop_('CODIGO_TIPO') !== tipo) throw new Error('No hay un código vigente. Solicita uno nuevo.');
  var vence = Number(prop_('CODIGO_VENCE') || 0);
  if (vence && Date.now() > vence) throw new Error('El código venció. Solicita uno nuevo.');
  if (!igualSeguro_(sha256_(String(codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '')), h)) { registrarFallo_('codigo'); throw new Error('El código no es correcto.'); }
}
function consumirCodigo_() {
  delProp_('CODIGO_HASH'); delProp_('CODIGO_TIPO'); delProp_('CODIGO_VENCE');
  var sh = hoja_().getSheetByName('Instalacion');
  if (sh) { sh.clear(); sh.getRange(1, 1).setValue('El código ya se utilizó. Si necesitas recuperar el acceso, usa "Olvidé mi contraseña" en el panel.'); }
}
function igualSeguro_(a, b) {
  a = String(a); b = String(b);
  var d = a.length ^ b.length;
  for (var i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

/* ------------------------------------------------------------------ intentos fallidos */
function bloqueado_(clave) {
  var hasta = Number(prop_('BLOQUEO_' + clave) || 0);
  if (hasta > Date.now()) {
    var min = Math.ceil((hasta - Date.now()) / 60000);
    throw new Error('Demasiados intentos fallidos. Espera ' + min + ' minuto' + (min === 1 ? '' : 's') + ' e intenta de nuevo.');
  }
}
function registrarFallo_(clave) {
  var aj = ajustes_(), max = Number(aj.maxIntentos) || 5, minutos = Number(aj.bloqueoMinutos) || 15;
  var c = CacheService.getScriptCache(), k = 'fallos:' + clave, n = Number(c.get(k) || 0) + 1;
  c.put(k, String(n), minutos * 60);
  var g = Number(c.get('fallos:global') || 0) + 1;
  c.put('fallos:global', String(g), 3600);
  if (n >= max) { setProp_('BLOQUEO_' + clave, String(Date.now() + minutos * 60000)); c.remove(k); }
  if (g >= max * 6) { setProp_('BLOQUEO_global', String(Date.now() + minutos * 60000)); c.remove('fallos:global'); }
}
function limpiarFallos_(clave) { CacheService.getScriptCache().remove('fallos:' + clave); delProp_('BLOQUEO_' + clave); }

/* ------------------------------------------------------------------ endpoints públicos de acceso */
function estadoAcceso_() {
  if (instalado_()) return { instalado: true };
  if (!prop_('CODIGO_HASH') || prop_('CODIGO_TIPO') !== 'instalacion') conBloqueo_(function () { if (!instalado_() && (!prop_('CODIGO_HASH') || prop_('CODIGO_TIPO') !== 'instalacion')) emitirCodigo_('instalacion', 0); });
  return { instalado: false };
}
function instalar_(datos) {
  return conBloqueo_(function () {
    if (instalado_()) throw new Error('El panel ya tiene contraseña. Inicia sesión.');
    bloqueado_('global'); bloqueado_('codigo');
    verificarCodigo_(datos.codigo, 'instalacion');
    var clave = validarClaveNueva_(datos.clave);
    var nombre = texto_(datos.nombre || 'Administradora', 60, 'Escribe tu nombre.');
    var sal = aleatorioHex_(32);
    var u = insertar_('usuarios', [{ usuario: 'admin', nombre: nombre, rol: 'admin', permisos: WH_MODULOS, hash: hashClave_(clave, sal, WH_ITERACIONES), sal: sal, iter: WH_ITERACIONES, estado: 'activo', creado: ahoraIso_(), claveCambiada: ahoraIso_() }])[0];
    consumirCodigo_();
    // Preparar el resto del sistema en la primera instalación.
    Object.keys(WH_TABLAS).forEach(pestana_);
    prepararDrive_();
    auditar_(u.id, 'instalar', 'usuarios', u.id, 'Contraseña administrativa creada');
    return crearSesion_(u, datos.dispositivo);
  });
}
function login_(datos) {
  var usuario = String(datos.usuario || 'admin').trim().toLowerCase() || 'admin';
  bloqueado_('global'); bloqueado_('u_' + usuario);
  var u = filas_('usuarios').filter(function (x) { return x.usuario === usuario && x.estado === 'activo'; })[0];
  var valido = !!u && igualSeguro_(hashClave_(String(datos.clave || ''), u.sal, u.iter || WH_ITERACIONES), u.hash);
  if (!u) hashClave_(String(datos.clave || ''), 'x', WH_ITERACIONES); // mismo tiempo aunque el usuario no exista
  if (!valido) { registrarFallo_('u_' + usuario); throw new Error('Usuario o contraseña incorrectos.'); }
  limpiarFallos_('u_' + usuario);
  return conBloqueo_(function () { return crearSesion_(buscar_('usuarios', u.id), datos.dispositivo); });
}
function crearSesion_(u, dispositivo) {
  var token = aleatorioHex_(48), horas = Number(ajustes_().sesionHoras) || 12;
  var s = insertar_('sesiones', [{ usuarioId: u.id, tokenHash: sha256_(token), creado: ahoraIso_(), expira: new Date(Date.now() + horas * 3600000).toISOString(), ultimo: ahoraIso_(), dispositivo: String(dispositivo || '').slice(0, 120), estado: 'activa' }])[0];
  auditar_(u.id, 'iniciar-sesion', 'sesiones', s.id, String(dispositivo || '').slice(0, 120));
  return { sesion: token, expira: s.expira, usuario: perfilUsuario_(u) };
}
function perfilUsuario_(u) {
  return { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, permisos: u.rol === 'admin' ? WH_MODULOS : (u.permisos || []).filter(function (m) { return WH_SOLO_ADMIN.indexOf(m) < 0; }) };
}
/** Valida la sesión de una solicitud administrativa y devuelve el usuario. */
function sesionValida_(token) {
  if (!/^[a-f0-9]{48}$/.test(String(token || ''))) throw errorSesion_();
  var h = sha256_(token);
  var s = filas_('sesiones').filter(function (x) { return x.tokenHash === h; })[0];
  if (!s || s.estado !== 'activa' || tiempo_(s.expira) < Date.now()) throw errorSesion_();
  var u = buscar_('usuarios', s.usuarioId);
  if (!u || u.estado !== 'activo') throw errorSesion_();
  return { usuario: u, sesion: s };
}
function errorSesion_() { var e = new Error('Tu sesión terminó. Vuelve a iniciar sesión.'); e.sesion = true; return e; }
function permitir_(ctx, modulo) {
  var p = perfilUsuario_(ctx.usuario).permisos;
  if (p.indexOf(modulo) < 0) throw new Error('Tu usuario no tiene permiso para esta sección.');
}
function cerrarSesion_(ctx, todas) {
  return conBloqueo_(function () {
    var lista = filas_('sesiones').filter(function (s) { return s.estado === 'activa' && (todas ? s.usuarioId === ctx.usuario.id : s.id === ctx.sesion.id); });
    lista.forEach(function (s) { actualizar_('sesiones', buscar_('sesiones', s.id), { estado: 'cerrada' }); });
    auditar_(ctx.usuario.id, todas ? 'cerrar-todas-las-sesiones' : 'cerrar-sesion', 'sesiones', ctx.sesion.id, '');
    return { cerradas: lista.length };
  });
}
function cambiarClave_(ctx, datos) {
  var u = ctx.usuario;
  if (!igualSeguro_(hashClave_(String(datos.actual || ''), u.sal, u.iter || WH_ITERACIONES), u.hash)) { registrarFallo_('u_' + u.usuario); throw new Error('La contraseña actual no es correcta.'); }
  var nueva = validarClaveNueva_(datos.nueva);
  return conBloqueo_(function () {
    var sal = aleatorioHex_(32), fila = buscar_('usuarios', u.id);
    actualizar_('usuarios', fila, { hash: hashClave_(nueva, sal, WH_ITERACIONES), sal: sal, iter: WH_ITERACIONES, claveCambiada: ahoraIso_() });
    // Cerrar las demás sesiones de este usuario.
    filas_('sesiones').filter(function (s) { return s.usuarioId === u.id && s.estado === 'activa' && s.id !== ctx.sesion.id; })
      .forEach(function (s) { actualizar_('sesiones', s, { estado: 'cerrada' }); });
    auditar_(u.id, 'cambiar-contrasena', 'usuarios', u.id, '');
    return { ok: true };
  });
}
function solicitarRecuperacion_() {
  if (!instalado_()) return estadoAcceso_();
  var c = CacheService.getScriptCache();
  if (c.get('recuperacion')) throw new Error('Ya se generó un código hace poco. Revisa la hoja privada o espera 5 minutos.');
  c.put('recuperacion', '1', 300);
  conBloqueo_(function () { emitirCodigo_('recuperacion', 30); auditar_('sistema', 'solicitar-recuperacion', 'usuarios', '', ''); });
  return { ok: true };
}
function confirmarRecuperacion_(datos) {
  return conBloqueo_(function () {
    bloqueado_('global'); bloqueado_('codigo');
    verificarCodigo_(datos.codigo, 'recuperacion');
    var nueva = validarClaveNueva_(datos.clave);
    var u = filas_('usuarios').filter(function (x) { return x.rol === 'admin' && x.usuario === 'admin'; })[0];
    if (!u) throw new Error('No existe la cuenta administradora.');
    var sal = aleatorioHex_(32);
    actualizar_('usuarios', u, { hash: hashClave_(nueva, sal, WH_ITERACIONES), sal: sal, iter: WH_ITERACIONES, estado: 'activo', claveCambiada: ahoraIso_() });
    filas_('sesiones').filter(function (s) { return s.usuarioId === u.id && s.estado === 'activa'; }).forEach(function (s) { actualizar_('sesiones', s, { estado: 'cerrada' }); });
    consumirCodigo_();
    limpiarFallos_('u_admin');
    auditar_(u.id, 'recuperar-contrasena', 'usuarios', u.id, '');
    return crearSesion_(u, datos.dispositivo);
  });
}

/* ------------------------------------------------------------------ empleados (permisos limitados) */
function listarUsuarios_() {
  return filas_('usuarios').filter(function (u) { return u.estado !== 'eliminado'; }).map(function (u) { return { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, permisos: perfilUsuario_(u).permisos, estado: u.estado, creado: u.creado }; });
}
/** Eliminar empleado: ya no puede entrar y desaparece de la lista. La cuenta de la administradora no se puede eliminar. */
function eliminarUsuario_(ctx, d) {
  return conBloqueo_(function () {
    var u = requerido_('usuarios', d.id, 'No se encontró el empleado.');
    if (u.rol === 'admin') throw new Error('La cuenta de administradora no se puede eliminar.');
    actualizar_('usuarios', u, { estado: 'eliminado' });
    filas_('sesiones').filter(function (x) { return x.usuarioId === u.id && x.estado === 'activa'; }).forEach(function (x) { actualizar_('sesiones', x, { estado: 'cerrada' }); });
    auditar_(ctx.usuario.id, 'eliminar-empleado', 'usuarios', u.id, u.usuario);
    return { eliminado: true };
  });
}
function guardarUsuario_(ctx, d) {
  return conBloqueo_(function () {
    var permisos = lista_(d.permisos, 20).filter(function (m) { return WH_MODULOS.indexOf(m) >= 0 && WH_SOLO_ADMIN.indexOf(m) < 0; });
    if (d.id) {
      var u = requerido_('usuarios', d.id);
      if (u.rol === 'admin') throw new Error('La cuenta principal no se edita desde aquí.');
      var cambios = { nombre: texto_(d.nombre, 60, 'Escribe el nombre.'), permisos: permisos, estado: d.estado === 'inactivo' ? 'inactivo' : 'activo' };
      if (d.clave) { var sal = aleatorioHex_(32); cambios.hash = hashClave_(validarClaveNueva_(d.clave), sal, WH_ITERACIONES); cambios.sal = sal; cambios.iter = WH_ITERACIONES; cambios.claveCambiada = ahoraIso_(); }
      actualizar_('usuarios', u, cambios);
      if (cambios.estado === 'inactivo') filas_('sesiones').filter(function (s) { return s.usuarioId === u.id && s.estado === 'activa'; }).forEach(function (s) { actualizar_('sesiones', s, { estado: 'cerrada' }); });
      auditar_(ctx.usuario.id, 'editar-empleado', 'usuarios', u.id, { permisos: permisos, estado: cambios.estado });
      return { id: u.id };
    }
    var usuario = slug_(d.usuario).replace(/-/g, '.');
    if (!usuario || usuario === 'admin') throw new Error('Elige otro nombre de usuario.');
    if (filas_('usuarios').some(function (x) { return x.usuario === usuario; })) throw new Error('Ese nombre de usuario ya existe.');
    var s2 = aleatorioHex_(32);
    var nuevo = insertar_('usuarios', [{ usuario: usuario, nombre: texto_(d.nombre, 60, 'Escribe el nombre.'), rol: 'empleado', permisos: permisos, hash: hashClave_(validarClaveNueva_(d.clave), s2, WH_ITERACIONES), sal: s2, iter: WH_ITERACIONES, estado: 'activo', creado: ahoraIso_(), claveCambiada: ahoraIso_() }])[0];
    auditar_(ctx.usuario.id, 'crear-empleado', 'usuarios', nuevo.id, { usuario: usuario, permisos: permisos });
    return { id: nuevo.id, usuario: usuario };
  });
}
