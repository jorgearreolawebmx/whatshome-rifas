/* WhatsHome · panel administrativo (núcleo, acceso, inicio, clientes y compras). */
(function () {
  'use strict';
  var W = window.WH, esc = W.esc;
  var raiz = document.getElementById('raiz');
  var CLAVE_SESION = 'wh_sesion';
  var A = W.admin = { vistas: {}, ajustes: {}, usuario: null };

  /* ---------------- sesión ---------------- */
  // El navegador solo guarda el token de sesión (nunca la contraseña). El servidor lo valida en cada operación.
  function leerSesion() { try { var s = JSON.parse(localStorage.getItem(CLAVE_SESION) || 'null'); if (s && new Date(s.expira) > new Date()) return s; } catch (e) { /* nada */ } return null; }
  function guardarSesion(r) { localStorage.setItem(CLAVE_SESION, JSON.stringify({ sesion: r.sesion, expira: r.expira })); A.sesion = r.sesion; A.usuario = r.usuario; }
  function borrarSesion() { localStorage.removeItem(CLAVE_SESION); A.sesion = null; A.usuario = null; }
  W.api = function (accion, datos, op) {
    op = op || {}; op.sesion = A.sesion;
    return W.enviar(accion, datos, op).catch(function (e) {
      if (e.sesion) { borrarSesion(); W.avisar('Tu sesión terminó. Vuelve a entrar.', 'error'); pantallaAcceso(); }
      throw e;
    });
  };
  A.puede = function (m) { return A.usuario && A.usuario.permisos.indexOf(m) >= 0; };
  var dispositivo = function () { return (navigator.userAgentData && navigator.userAgentData.platform ? navigator.userAgentData.platform + ' · ' : '') + navigator.userAgent.slice(0, 90); };

  /* ---------------- pantalla de acceso ---------------- */
  function pantallaAcceso() {
    document.title = 'WhatsHome · Acceso';
    raiz.innerHTML = '<main class="acceso"><img class="logo-grande" src="../assets/logo.webp" alt="Maritza Arreola · WhatsHome" width="200" height="121"><div class="tarjeta" id="acc">' + W.cargandoHtml() + '</div><p class="tiny muted centro" style="margin-top:18px">Panel privado de administración. Si eres cliente, abre el enlace personal que te enviaron.</p></main>';
    var caja = document.getElementById('acc');
    W.enviar('acceso.estado', {}).then(function (e) { if (e.instalado) formLogin(caja); else formInstalar(caja); })
      .catch(function (e) { caja.innerHTML = '<p class="error-campo">' + esc(e.message) + '</p><button class="btn bloque" onclick="location.reload()" style="margin-top:12px">Reintentar</button>'; });
  }
  function formLogin(caja, usuario) {
    caja.innerHTML = '<form class="pila" autocomplete="on"><h2>Entrar al panel</h2>' +
      '<label class="campo ' + (usuario ? '' : 'oculto') + '" data-usuario><span>Usuario</span><input type="text" name="usuario" autocomplete="username" autocapitalize="none" value="' + esc(usuario || 'admin') + '"></label>' +
      '<label class="campo"><span>Contraseña</span><input type="password" name="clave" autocomplete="current-password" required></label>' +
      '<p class="error-campo" data-err></p><button class="btn rojo bloque">Entrar</button>' +
      '<div class="fila sep"><button type="button" class="btn claro chico" data-emp>' + (usuario ? 'Soy la administradora' : 'Entrar como empleado') + '</button><button type="button" class="btn claro chico" data-olvido>Olvidé mi contraseña</button></div></form>';
    var f = caja.querySelector('form');
    f.clave.focus();
    caja.querySelector('[data-emp]').onclick = function () { formLogin(caja, usuario ? '' : ' '); if (!usuario) { var u = caja.querySelector('[name=usuario]'); u.value = ''; u.focus(); } };
    caja.querySelector('[data-olvido]').onclick = function () { formRecuperar(caja); };
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var b = f.querySelector('.btn.rojo');
      W.ocupado(b, function () {
        return W.enviar('acceso.login', { usuario: f.usuario.value.trim() || 'admin', clave: f.clave.value, dispositivo: dispositivo() }, { reintentos: 0 })
          .then(function (r) { guardarSesion(r); iniciar(); })
          .catch(function (e) { caja.querySelector('[data-err]').textContent = e.message; f.clave.value = ''; f.clave.focus(); });
      });
    };
  }
  function campoClaves() {
    return '<label class="campo"><span>Contraseña nueva</span><input type="password" name="clave" autocomplete="new-password" minlength="10" required><small>Mínimo 10 caracteres. Usa una frase que solo tú conozcas.</small></label>' +
      '<label class="campo"><span>Repite la contraseña</span><input type="password" name="clave2" autocomplete="new-password" required></label>';
  }
  function formInstalar(caja) {
    caja.innerHTML = '<form class="pila"><h2>Primer acceso</h2><p class="small muted">Crea la contraseña de la administradora. Para confirmar que eres la dueña, escribe el <b>código de instalación</b> que aparece en la hoja privada de Google <b>"WhatsHome Rifas - Base de datos"</b>, pestaña <b>Instalacion</b>.</p>' +
      '<label class="campo"><span>Código de instalación</span><input type="text" name="codigo" autocapitalize="characters" autocomplete="one-time-code" placeholder="XXXXX-XXXXX" required></label>' +
      '<label class="campo"><span>Tu nombre</span><input type="text" name="nombre" value="Mari" required></label>' + campoClaves() +
      '<p class="error-campo" data-err></p><button class="btn rojo bloque">Crear contraseña y entrar</button></form>';
    var f = caja.querySelector('form');
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var err = caja.querySelector('[data-err]');
      if (f.clave.value !== f.clave2.value) { err.textContent = 'Las contraseñas no coinciden.'; return; }
      W.ocupado(f.querySelector('.btn'), function () {
        return W.enviar('acceso.instalar', { codigo: f.codigo.value, nombre: f.nombre.value, clave: f.clave.value, dispositivo: dispositivo() }, { reintentos: 0 })
          .then(function (r) { guardarSesion(r); W.avisar('¡Listo! Tu panel quedó protegido con tu contraseña.', 'exito', 4000); iniciar(); })
          .catch(function (e) { err.textContent = e.message; });
      });
    };
  }
  function formRecuperar(caja) {
    caja.innerHTML = '<div class="pila"><h2>Recuperar acceso</h2><p class="small muted">Por seguridad, el código de recuperación se escribe en la hoja privada de Google <b>"WhatsHome Rifas - Base de datos"</b> (pestaña <b>Instalacion</b>), que solo la dueña de la cuenta puede abrir. Vale 30 minutos.</p>' +
      '<button class="btn bloque" data-pedir>Generar código</button><form class="pila oculto"><label class="campo"><span>Código</span><input type="text" name="codigo" autocapitalize="characters" required></label>' + campoClaves() +
      '<p class="error-campo" data-err></p><button class="btn rojo bloque">Cambiar contraseña y entrar</button></form><button class="btn claro bloque" data-volver>Volver</button></div>';
    var f = caja.querySelector('form'), err = caja.querySelector('[data-err]');
    caja.querySelector('[data-volver]').onclick = function () { formLogin(caja); };
    caja.querySelector('[data-pedir]').onclick = function () {
      var b = this;
      W.ocupado(b, function () { return W.enviar('acceso.recuperar', {}, { reintentos: 0 }).then(function () { b.classList.add('oculto'); f.classList.remove('oculto'); W.avisar('Código generado. Ábrelo en la hoja privada.', 'exito'); }).catch(function (e) { W.avisar(e.message, 'error'); f.classList.remove('oculto'); }); });
    };
    f.onsubmit = function (ev) {
      ev.preventDefault();
      if (f.clave.value !== f.clave2.value) { err.textContent = 'Las contraseñas no coinciden.'; return; }
      W.ocupado(f.querySelector('.btn.rojo'), function () {
        return W.enviar('acceso.confirmarRecuperacion', { codigo: f.codigo.value, clave: f.clave.value, dispositivo: dispositivo() }, { reintentos: 0 }).then(function (r) { guardarSesion(r); iniciar(); }).catch(function (e) { err.textContent = e.message; });
      });
    };
  }

  /* ---------------- estructura de la app ---------------- */
  var NAV = [['inicio', 'Inicio', 'inicio'], ['clientes', 'Clientes', 'clientes'], ['vender', 'Vender', 'mas2', 'principal'], ['sorteos', 'Sorteos', 'sorteo'], ['mas', 'Más', 'mas']];
  A.MODULOS = [
    ['productos', 'Catálogo', 'tienda', 'productos'], ['puntos', 'Puntos', 'puntos', 'puntos'], ['canjes', 'Canjes y boletos', 'boleto', 'canjes'], ['sorteos', 'Sorteos', 'sorteo', 'sorteos'], ['promociones', 'Promociones', 'promo', 'promociones'],
    ['anuncios', 'Anuncios', 'anuncio', 'anuncios'], ['actividades', 'Actividades', 'actividad', 'actividades'], ['fotos', 'Fotografías', 'galeria', 'fotos'], ['compras', 'Compras', 'bolsa', 'compras'],
    ['reportes', 'Reportes', 'reporte', 'reportes'], ['ajustes', 'Configuración', 'ajustes', 'inicio'], ['auditoria', 'Respaldos y auditoría', 'respaldo', 'auditoria']
  ];
  function estructura() {
    raiz.innerHTML = '<div class="app"><header class="cabecera"><img class="logo" src="../assets/logo.webp" alt="" width="50" height="30"><h1 id="titulo">WhatsHome</h1><div id="acciones" class="fila"></div></header><main class="contenido" id="vista"></main></div>' +
      '<nav class="nav" aria-label="Secciones">' + NAV.map(function (n) {
        return '<button data-ir="' + n[0] + '" class="' + (n[3] || '') + '">' + (n[3] ? '<span class="icono">' + W.icono(n[2]) + '</span>' : W.icono(n[2])) + '<span>' + n[1] + '</span>' + (n[0] === 'mas' ? '<i class="punto oculto" id="punto-mas"></i>' : '') + '</button>';
      }).join('') + '</nav>';
    document.querySelector('.nav').addEventListener('click', function (ev) { var b = ev.target.closest('[data-ir]'); if (b) A.ir(b.dataset.ir); });
    window.addEventListener('scroll', function () { document.querySelector('.cabecera').classList.toggle('sombra', scrollY > 4); }, { passive: true });
  }
  A.ir = function (ruta) { if (location.hash === '#/' + ruta) mostrar(); else location.hash = '#/' + ruta; };
  A.titulo = function (t, acciones) { document.getElementById('titulo').textContent = t; document.title = t + ' · WhatsHome'; document.getElementById('acciones').innerHTML = acciones || ''; };
  A.vista = function () { return document.getElementById('vista'); };
  function mostrar() {
    if (!A.sesion) return;
    var partes = (location.hash.replace(/^#\/?/, '') || 'inicio').split('/'), nombre = partes[0];
    var fn = A.vistas[nombre] || A.vistas.inicio;
    document.querySelectorAll('.nav [data-ir]').forEach(function (b) {
      var activo = b.dataset.ir === nombre || (b.dataset.ir === 'mas' && !NAV.some(function (n) { return n[0] === nombre; }) && nombre !== 'cliente') || (b.dataset.ir === 'clientes' && nombre === 'cliente');
      b.classList.toggle('activo', activo);
    });
    var fab = document.querySelector('.fab'); if (fab) fab.remove();
    A.vista().innerHTML = W.cargandoHtml();
    window.scrollTo(0, 0);
    Promise.resolve().then(function () { return fn(partes.slice(1)); }).catch(function (e) { A.vista().innerHTML = W.vacioHtml('No se pudo cargar', e.message); });
  }
  A.fab = function (texto, icono, fn) { var b = document.createElement('button'); b.className = 'fab'; b.innerHTML = W.icono(icono || 'mas2') + '<span>' + esc(texto) + '</span>'; b.onclick = fn; document.body.appendChild(b); };
  A.recargar = mostrar;
  function iniciar() {
    estructura();
    window.onhashchange = mostrar;
    W.api('sesion.yo', {}).then(function (r) {
      A.usuario = r.usuario;
      return W.api('ajustes.ver', {});
    }).then(function (aj) { A.ajustes = aj; mostrar(); }).catch(function (e) { if (!e.sesion) A.vista().innerHTML = W.vacioHtml('Sin conexión', e.message); });
    W.activarCuentas();
  }

  /* ---------------- ayudas de formularios ---------------- */
  A.campo = function (etiqueta, control, ayuda) { return '<label class="campo"><span>' + esc(etiqueta) + '</span>' + control + (ayuda ? '<small>' + ayuda + '</small>' : '') + '</label>'; };
  A.input = function (nombre, valor, tipo, extra) { return '<input type="' + (tipo || 'text') + '" name="' + nombre + '" value="' + esc(valor == null ? '' : valor) + '" ' + (extra || '') + '>'; };
  A.area = function (nombre, valor, extra) { return '<textarea name="' + nombre + '" ' + (extra || '') + '>' + esc(valor || '') + '</textarea>'; };
  A.select = function (nombre, opciones, valor) { return '<select name="' + nombre + '">' + opciones.map(function (o) { o = Array.isArray(o) ? o : [o, o]; return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(valor == null ? '' : valor) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; };
  A.interruptor = function (nombre, etiqueta, activo) { return '<label class="interruptor">' + esc(etiqueta) + '<input type="checkbox" name="' + nombre + '"' + (activo ? ' checked' : '') + '></label>'; };
  A.valores = function (el) {
    var o = {};
    el.querySelectorAll('[name]').forEach(function (i) {
      if (i.type === 'checkbox') o[i.name] = i.checked;
      else if (i.type === 'datetime-local') o[i.name] = W.deLocal(i.value);
      else if (i.type === 'radio') { if (i.checked) o[i.name] = i.value; }
      else o[i.name] = i.value.trim();
    });
    return o;
  };
  A.lista = function (s) { return String(s || '').split(/[,\n]/).map(function (x) { return x.trim(); }).filter(Boolean); };
  A.chipEstado = function (e) {
    var m = { publicado: ['verde', 'Publicado'], programado: ['azul', 'Programado'], borrador: ['', 'Borrador'], pausado: ['ambar', 'En pausa'], finalizado: ['oscuro', 'Finalizado'], archivado: ['', 'Archivado'], vencido: ['', 'Vencido'], activo: ['verde', 'Activo'], inactivo: ['ambar', 'Inactivo'], eliminado: ['', 'Eliminado'], cerrado: ['oscuro', 'Cerrado'], cancelado: ['rojo', 'Cancelado'], registrada: ['verde', 'Registrada'], cancelada: ['rojo', 'Cancelada'], pendiente: ['ambar', 'Pendiente'], aprobado: ['verde', 'Aprobado'], rechazado: ['rojo', 'Rechazado'], activa: ['verde', 'Activa'], inactiva: ['', 'Inactiva'] }[e] || ['', e];
    return '<span class="chip ' + m[0] + '">' + esc(m[1]) + '</span>';
  };
  /** Selector de cliente con búsqueda. Resuelve con el cliente elegido. */
  A.elegirCliente = function () {
    return new Promise(function (ok) {
      var elegido = null;
      var h = W.hoja('Elegir cliente', '<div class="buscador">' + W.icono('buscar') + '<input type="search" placeholder="Nombre, teléfono o alias" autofocus></div><div class="lista" style="margin-top:12px" data-res>' + W.cargandoHtml() + '</div><button class="btn claro bloque" style="margin-top:12px" data-nuevo>+ Registrar cliente nuevo</button>', { completa: true, alCerrar: function () { ok(elegido); } });
      var input = h.el.querySelector('input'), res = h.el.querySelector('[data-res]'), t;
      var buscar = function () {
        W.api('clientes.listar', { q: input.value, estado: 'activo', lim: 40 }).then(function (r) {
          res.innerHTML = r.filas.length ? r.filas.map(function (c) { return '<button class="item" data-id="' + c.id + '"><span class="avatar">' + esc(W.iniciales(c.nombre)) + '</span><span class="crece"><b>' + esc(c.nombre) + '</b><br><span class="small muted">' + esc(c.telefono || '@' + c.alias) + ' · ' + W.num(c.saldo) + ' pts</span></span></button>'; }).join('') : W.vacioHtml('Sin resultados', 'Prueba con otro nombre o regístralo.');
          res._filas = r.filas;
        });
      };
      input.oninput = function () { clearTimeout(t); t = setTimeout(buscar, 250); };
      res.onclick = function (ev) { var b = ev.target.closest('[data-id]'); if (!b) return; elegido = res._filas.filter(function (c) { return c.id === b.dataset.id; })[0]; h.cerrar(); };
      h.el.querySelector('[data-nuevo]').onclick = function () { A.editarCliente(null).then(function (c) { if (c) { elegido = c; h.cerrar(); } }); };
      buscar();
    });
  };

  /* ---------------- enlaces privados ---------------- */
  A.enlaceCliente = function (c) { return new URL('../cliente/', location.href).href + '#' + c.alias + '-' + c.token; };
  A.mensajeEnlace = function (c) { return 'Hola ' + c.nombre.split(' ')[0] + ', esta es tu cuenta personal de ' + (A.ajustes.negocio || 'WhatsHome') + ': consulta tus puntos, compras, boletos, promociones y sorteos aquí 👇\n' + A.enlaceCliente(c) + '\n\nEs un enlace privado: no lo compartas.'; };
  A.compartirCliente = function (c) {
    var link = A.enlaceCliente(c);
    var h = W.hoja('Enlace de ' + c.nombre.split(' ')[0], '<div class="pila"><div class="tarjeta plana small" style="word-break:break-all">' + esc(link) + '</div>' +
      (c.acceso !== 'activo' ? '<p class="chip ambar">El acceso está desactivado: el enlace no abrirá la cuenta.</p>' : '') +
      '<a class="btn verde bloque" target="_blank" rel="noopener" href="' + esc(W.whatsapp(c.telefono ? (String(c.telefono).replace(/\D/g, '').length === 10 ? '52' : '') + String(c.telefono).replace(/\D/g, '') : '', A.mensajeEnlace(c))) + '">' + W.icono('whatsapp') + ' Enviar por WhatsApp</a>' +
      '<div class="grid2"><button class="btn claro" data-copiar>' + W.icono('copiar') + ' Copiar</button><button class="btn claro" data-qr>' + W.icono('qr') + ' Ver QR</button></div>' +
      (navigator.share ? '<button class="btn claro bloque" data-compartir>Compartir…</button>' : '') + '<div data-qrbox></div></div>');
    h.el.querySelector('[data-copiar]').onclick = function () { W.copiar(link); };
    var sh = h.el.querySelector('[data-compartir]'); if (sh) sh.onclick = function () { navigator.share({ title: 'Tu cuenta WhatsHome', text: A.mensajeEnlace(c) }).catch(function () {}); };
    h.el.querySelector('[data-qr]').onclick = function () { var box = h.el.querySelector('[data-qrbox]'); box.innerHTML = W.cargandoHtml(); W.qrSvg(link).then(function (svg) { box.innerHTML = '<div class="qr">' + svg + '<p class="small muted centro">Escanéalo con la cámara para abrir la cuenta.</p></div>'; }).catch(function (e) { box.innerHTML = W.vacioHtml('Sin QR', e.message); }); };
  };

  /* ---------------- INICIO ---------------- */
  A.vistas.inicio = function () {
    A.titulo('Hola, ' + (A.usuario.nombre || '').split(' ')[0]);
    return W.api('resumen', {}).then(function (r) {
      var punto = document.getElementById('punto-mas'); if (punto) { punto.textContent = r.canjesPendientes; punto.classList.toggle('oculto', !r.canjesPendientes); }
      var acc = [['cliente-nuevo', 'Nuevo cliente', 'clientes'], ['vender', 'Registrar compra', 'bolsa'], ['producto-nuevo', 'Nuevo producto', 'tienda'], ['promo-nueva', 'Nueva promoción', 'promo'], ['anuncio-nuevo', 'Nuevo anuncio', 'anuncio'], ['fotos-nuevas', 'Agregar fotos', 'foto']];
      A.vista().innerHTML =
        (r.canjesPendientes ? '<button class="tarjeta roja fila" style="width:100%;border:0;text-align:left;margin-bottom:12px" data-ir="canjes">' + W.icono('boleto') + '<span class="crece"><b>' + r.canjesPendientes + ' solicitud' + (r.canjesPendientes > 1 ? 'es' : '') + ' de canje</b><br><span class="small">Toca para aprobar o rechazar</span></span></button>' : '') +
        (A.puede('sorteos') ? '<button class="btn rojo bloque" style="margin:0 0 14px;min-height:58px;font-size:1.05rem" data-rapida="sorteo-nuevo">' + W.icono('sorteo') + ' Nueva rifa / sorteo</button>' : '') +
        '<div class="kpis"><div class="kpi"><b>' + W.num(r.clientes) + '</b><span>Clientes activos</span></div><div class="kpi"><b>' + W.dinero(r.ventasMes) + '</b><span>Ventas del mes</span></div><div class="kpi"><b>' + W.num(r.comprasMes) + '</b><span>Compras del mes</span></div><div class="kpi"><b>' + W.num(r.puntosCirculacion) + '</b><span>Puntos de clientes</span></div></div>' +
        '<div class="seccion"><h2>Acciones rápidas</h2></div><div class="grid2">' + acc.map(function (a) { return '<button class="btn claro" style="justify-content:flex-start" data-rapida="' + a[0] + '">' + W.icono(a[2]) + esc(a[1]) + '</button>'; }).join('') + '</div>' +
        '<div class="seccion"><h2>Sorteos en curso</h2><button data-ir="sorteos">Ver y editar todos</button></div>' +
        (r.sorteos.length ? r.sorteos.map(function (s) { return '<div class="tarjeta oscura" style="margin-bottom:10px;cursor:pointer" data-ir="sorteos"><div class="fila sep"><b>' + esc(s.titulo) + '</b>' + A.chipEstado(s.estado) + '</div><p class="small" style="opacity:.8;margin:4px 0 0">' + W.num(s.asignados) + ' de ' + W.num(s.totalBoletos) + ' boletos asignados · ' + W.fecha(s.fechaSorteo, true) + '</p>' + W.cuentaHtml(s.fechaSorteo) + '</div>'; }).join('') : '<div class="tarjeta plana">' + W.vacioHtml('Sin sorteos activos', 'Toca “Nueva rifa / sorteo” para crear la primera.') + '</div>') +
        '<div class="seccion"><h2>Publicado ahora</h2></div><div class="kpis"><div class="kpi"><b>' + r.publicaciones.productos + '</b><span>Productos</span></div><div class="kpi"><b>' + r.publicaciones.promociones + '</b><span>Promociones</span></div><div class="kpi"><b>' + r.publicaciones.anuncios + '</b><span>Anuncios</span></div><div class="kpi"><b>' + r.publicaciones.actividades + '</b><span>Actividades</span></div></div>' +
        '<div class="seccion"><h2>Últimas compras</h2><button data-ir="compras">Ver todas</button></div>' +
        (r.ultimasCompras.length ? '<div class="lista">' + r.ultimasCompras.map(function (c) { return '<div class="item"><span class="crece"><b>' + esc(c.cliente) + '</b><br><span class="small muted">' + W.fecha(c.fecha, true) + '</span></span><span class="centro"><b>' + W.dinero(c.total) + '</b><br><span class="small muted">+' + W.num(c.puntos) + ' pts</span></span></div>'; }).join('') + '</div>' : '<div class="tarjeta plana">' + W.vacioHtml('Sin compras todavía', 'Registra la primera con el botón Vender.') + '</div>') +
        (r.sinRespaldoHoras == null || r.sinRespaldoHoras > 48 ? '<p class="small muted centro" style="margin-top:18px">El respaldo automático se crea con el primer cambio de cada día.</p>' : '');
      A.vista().onclick = function (ev) {
        var b = ev.target.closest('[data-ir]'); if (b) return A.ir(b.dataset.ir);
        var q = ev.target.closest('[data-rapida]'); if (!q) return;
        var k = q.dataset.rapida;
        if (k === 'sorteo-nuevo') A.editarSorteo(null, function () { setTimeout(function () { A.ir('sorteos'); }, 400); });
        else if (k === 'cliente-nuevo') A.editarCliente(null).then(function (c) { if (c) A.ir('cliente/' + c.id); });
        else if (k === 'vender') A.ir('vender');
        else if (k === 'producto-nuevo') A.editarProducto(null);
        else if (k === 'promo-nueva') A.editarPublicacion('promociones', null);
        else if (k === 'anuncio-nuevo') A.editarPublicacion('anuncios', null);
        else if (k === 'fotos-nuevas') W.Fotos.agregar({ categoria: 'Productos' }).then(function (f) { if (f.length) W.avisar(f.length + ' foto' + (f.length > 1 ? 's' : '') + ' en la biblioteca', 'exito'); });
      };
    });
  };

  /* ---------------- MÁS ---------------- */
  A.vistas.mas = function () {
    A.titulo('Más opciones');
    A.vista().innerHTML = '<div class="lista">' + A.MODULOS.filter(function (m) { return A.puede(m[3]); }).map(function (m) { return '<button class="item" data-ir="' + m[0] + '"><span class="avatar">' + W.icono(m[2]) + '</span><b class="crece">' + esc(m[1]) + '</b></button>'; }).join('') + '</div>' +
      '<div class="tarjeta plana" style="margin-top:16px"><div class="fila"><span class="avatar">' + esc(W.iniciales(A.usuario.nombre)) + '</span><span class="crece"><b>' + esc(A.usuario.nombre) + '</b><br><span class="small muted">' + (A.usuario.rol === 'admin' ? 'Administradora' : 'Empleado · @' + esc(A.usuario.usuario)) + '</span></span></div>' +
      '<div class="grid2" style="margin-top:12px"><button class="btn claro" data-clave>Cambiar contraseña</button><button class="btn peligro" data-salir>' + W.icono('salir') + ' Cerrar sesión</button></div></div>';
    A.vista().onclick = function (ev) {
      var b = ev.target.closest('[data-ir]'); if (b) return A.ir(b.dataset.ir);
      if (ev.target.closest('[data-salir]')) A.salir();
      if (ev.target.closest('[data-clave]')) A.cambiarClave();
    };
  };
  A.salir = function () { W.api('sesion.cerrar', {}).catch(function () {}).then(function () { borrarSesion(); location.hash = ''; pantallaAcceso(); }); };
  A.cambiarClave = function () {
    var h = W.hoja('Cambiar contraseña', '<form class="pila">' + A.campo('Contraseña actual', '<input type="password" name="actual" autocomplete="current-password" required>') + campoClaves() + '<p class="small muted">Al cambiarla se cierran tus sesiones en otros teléfonos o computadoras.</p></form>', { pie: '<button class="btn rojo bloque" data-ok>Guardar</button>' });
    h.el.querySelector('[data-ok]').onclick = function () {
      var f = h.el.querySelector('form');
      if (f.clave.value !== f.clave2.value) return W.avisar('Las contraseñas no coinciden.', 'error');
      W.ocupado(this, function () { return W.api('cuenta.clave', { actual: f.actual.value, nueva: f.clave.value }, { reintentos: 0 }).then(function () { W.avisar('Contraseña actualizada', 'exito'); h.cerrar(); }).catch(function (e) { W.avisar(e.message, 'error'); }); });
    };
  };

  /* ---------------- CLIENTES ---------------- */
  A.vistas.clientes = function () {
    A.titulo('Clientes');
    var estado = 'activo', q = '', off = 0, filas = [];
    A.vista().innerHTML = '<div class="buscador">' + W.icono('buscar') + '<input type="search" placeholder="Buscar por nombre, teléfono o alias" aria-label="Buscar clientes"></div>' +
      '<div class="filtros" style="margin-top:10px"><button data-e="activo" class="activo">Activos</button><button data-e="inactivo">Inactivos</button><button data-e="eliminado">Archivados</button></div><div data-lista></div><div data-mas></div>';
    var lista = A.vista().querySelector('[data-lista]'), mas = A.vista().querySelector('[data-mas]'), t;
    var cargar = function (agregar) {
      if (!agregar) { off = 0; filas = []; lista.innerHTML = W.cargandoHtml(); }
      return W.api('clientes.listar', { q: q, estado: estado, off: off, lim: 30 }).then(function (r) {
        filas = filas.concat(r.filas); off += r.filas.length;
        lista.innerHTML = filas.length ? '<p class="small muted">' + W.num(r.total) + ' cliente' + (r.total === 1 ? '' : 's') + '</p><div class="lista">' + filas.map(function (c) {
          return '<button class="item" data-id="' + c.id + '"><span class="avatar">' + esc(W.iniciales(c.nombre)) + '</span><span class="crece"><b>' + esc(c.nombre) + '</b><br><span class="small muted">' + esc(c.telefono || 'Sin teléfono') + '</span></span><span class="centro"><b>' + W.num(c.saldo) + '</b><br><span class="tiny muted">puntos</span></span></button>';
        }).join('') + '</div>' : W.vacioHtml(q ? 'Sin resultados' : 'Aún no hay clientes', q ? 'Prueba con otro dato.' : 'Registra a tu primer cliente con el botón de abajo.');
        mas.innerHTML = off < r.total ? '<button class="btn claro bloque" style="margin-top:12px">Cargar más</button>' : '';
      });
    };
    A.vista().querySelector('input').oninput = function () { q = this.value; clearTimeout(t); t = setTimeout(function () { cargar(); }, 280); };
    A.vista().querySelector('.filtros').onclick = function (ev) { var b = ev.target.closest('[data-e]'); if (!b) return; estado = b.dataset.e; this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('activo', x === b); }); cargar(); };
    lista.onclick = function (ev) { var b = ev.target.closest('[data-id]'); if (b) A.ir('cliente/' + b.dataset.id); };
    mas.onclick = function (ev) { if (ev.target.closest('button')) W.ocupado(ev.target.closest('button'), function () { return cargar(true); }); };
    A.fab('Nuevo cliente', 'mas2', function () { A.editarCliente(null).then(function (c) { if (c) A.ir('cliente/' + c.id); }); });
    return cargar();
  };
  A.editarCliente = function (c) {
    c = c || {};
    var segs = A.ajustes.segmentos || [];
    return new Promise(function (ok) {
      var guardado = null;
      var h = W.hoja(c.id ? 'Editar cliente' : 'Nuevo cliente', '<form class="pila" autocomplete="off">' +
        A.campo('Nombre completo', A.input('nombre', c.nombre, 'text', 'required maxlength="100" autocapitalize="words"')) +
        A.campo('Teléfono (WhatsApp)', A.input('telefono', c.telefono, 'tel', 'inputmode="tel" placeholder="228 123 4567"')) +
        A.campo('Correo (opcional)', A.input('correo', c.correo, 'email', 'inputmode="email"')) +
        A.campo('Alias del enlace', A.input('alias', c.alias, 'text', 'autocapitalize="none" placeholder="Se crea con el nombre"'), 'Aparece al inicio del enlace personal. El enlace sigue siendo privado.') +
        (segs.length ? '<div class="campo"><span>Segmentos</span><div class="fila envolver">' + segs.map(function (s) { return '<label class="chip"><input type="checkbox" data-seg value="' + esc(s) + '"' + ((c.segmentos || []).indexOf(s) >= 0 ? ' checked' : '') + '> ' + esc(s) + '</label>'; }).join('') + '</div></div>' : '') +
        '<div class="campo"><span>Fotografía (opcional, privada)</span><div class="fila"><span class="avatar" data-av>' + esc(W.iniciales(c.nombre)) + '</span><button type="button" class="btn claro chico" data-foto>' + (c.fotoId ? 'Cambiar foto' : 'Agregar foto') + '</button></div><input type="hidden" name="fotoId" value="' + esc(c.fotoId || '') + '"></div>' +
        A.campo('Observaciones', A.area('notas', c.notas, 'maxlength="1000"')) + '</form>', { completa: true, pie: '<button class="btn rojo bloque" data-ok>Guardar</button>', alCerrar: function () { ok(guardado); } });
      var f = h.el.querySelector('form');
      h.el.querySelector('[data-foto]').onclick = function () { W.Fotos.agregar({ categoria: 'Clientes', formato: '1:1', varias: false, biblioteca: false, nombre: f.nombre.value || 'cliente' }).then(function (fotos) { if (fotos[0]) { f.fotoId.value = fotos[0].id; h.el.querySelector('[data-av]').textContent = '✓'; } }); };
      h.el.querySelector('[data-ok]').onclick = function () {
        var d = A.valores(f); d.id = c.id; d.segmentos = Array.prototype.map.call(f.querySelectorAll('[data-seg]:checked'), function (x) { return x.value; });
        if (!d.nombre) return W.avisar('Escribe el nombre.', 'error');
        W.ocupado(this, function () { return W.api('clientes.guardar', d).then(function (r) { guardado = r; W.avisar(c.id ? 'Cliente actualizado' : 'Cliente registrado', 'exito'); h.cerrar(); }).catch(function (e) { W.avisar(e.message, 'error'); }); });
      };
    });
  };
  A.vistas.cliente = function (p) {
    var id = p[0];
    A.titulo('Cliente', '<button class="icono-btn" data-volver aria-label="Volver">' + W.icono('atras') + '</button>');
    document.querySelector('[data-volver]').onclick = function () { A.ir('clientes'); };
    return W.api('clientes.ver', { id: id }).then(function (r) {
      var c = r.cliente, tab = 'compras';
      A.titulo(c.nombre.split(' ')[0], '<button class="icono-btn" data-volver aria-label="Volver">' + W.icono('atras') + '</button>');
      document.querySelector('[data-volver]').onclick = function () { A.ir('clientes'); };
      var pintarTab = function () {
        var cont = A.vista().querySelector('[data-tab]');
        if (tab === 'compras') cont.innerHTML = r.compras.length ? '<div class="lista">' + r.compras.map(function (x) { return '<button class="item" data-compra="' + x.id + '"><span class="crece"><b>' + W.dinero(x.total) + '</b> ' + (x.estado === 'cancelada' ? A.chipEstado('cancelada') : '') + '<br><span class="small muted">' + W.fecha(x.fecha, true) + ' · ' + x.lineas.length + ' producto' + (x.lineas.length > 1 ? 's' : '') + '</span></span><span class="small"><b>+' + W.num(x.puntos) + '</b> pts</span></button>'; }).join('') + '</div>' : W.vacioHtml('Sin compras', '');
        if (tab === 'puntos') cont.innerHTML = r.movimientos.length ? '<div class="lista">' + r.movimientos.map(function (m) { return '<div class="item"><span class="crece">' + esc(m.concepto) + '<br><span class="small muted">' + W.fecha(m.fecha, true) + ' · ' + esc(m.tipo) + '</span></span><b style="color:' + (m.puntos < 0 ? 'var(--rojo)' : 'var(--verde)') + '">' + (m.puntos > 0 ? '+' : '') + W.num(m.puntos) + '</b></div>'; }).join('') + '</div>' : W.vacioHtml('Sin movimientos', '');
        if (tab === 'boletos') {
          var por = {}; r.boletos.forEach(function (b) { (por[b.sorteo] = por[b.sorteo] || []).push(b); });
          cont.innerHTML = r.boletos.length ? Object.keys(por).map(function (k) { return '<div class="tarjeta" style="margin-bottom:10px"><b>' + esc(k) + '</b><div class="boletos" style="margin-top:10px">' + por[k].map(function (b) { return '<button class="boleto ' + (b.estado !== 'activo' ? 'cancelado' : '') + (b.ganador ? ' ganador' : '') + '" data-boleto="' + b.id + '" title="' + esc(b.origen) + '">' + esc(b.numero) + '</button>'; }).join('') + '</div><p class="tiny muted" style="margin:8px 0 0">Toca un boleto para ver su origen o cancelarlo.</p></div>'; }).join('') : W.vacioHtml('Sin boletos', '');
        }
        if (tab === 'mas') cont.innerHTML = '<div class="tarjeta pila-s"><b>Canjes</b>' + (r.canjes.length ? r.canjes.map(function (x) { return '<div class="fila sep small"><span>' + W.fecha(x.creado) + ' · ' + x.cantidad + ' boleto(s) · ' + W.num(x.puntos) + ' pts</span>' + A.chipEstado(x.estado) + '</div>'; }).join('') : '<p class="small muted">Sin canjes.</p>') + '</div>' +
          '<div class="tarjeta pila-s" style="margin-top:10px"><b>Actividades</b><p class="small muted">' + r.actividades.filter(function (a) { return a.estado === 'registrada'; }).length + ' participación(es) registradas · ' + r.lecturas + ' anuncio(s) leído(s)</p></div>' +
          '<div class="tarjeta pila-s" style="margin-top:10px"><b>Historial de enlaces</b>' + r.enlaces.map(function (e) { return '<div class="fila sep small"><span>' + W.fecha(e.creado, true) + (e.revocado ? ' → ' + W.fecha(e.revocado) + ' (' + esc(e.motivo) + ')' : '') + '</span>' + A.chipEstado(e.estado === 'activo' ? 'activo' : 'cancelado') + '</div>'; }).join('') + '</div>' +
          (c.notas ? '<div class="tarjeta" style="margin-top:10px"><b>Observaciones</b><p class="small">' + esc(c.notas) + '</p></div>' : '') +
          '<div class="pila-s" style="margin-top:16px"><button class="btn claro bloque" data-acc="nuevoEnlace">Generar enlace nuevo (revoca el actual)</button>' +
          '<button class="btn claro bloque" data-acc="acceso">' + (c.acceso === 'activo' ? 'Desactivar acceso al portal' : 'Reactivar acceso al portal') + '</button>' +
          '<button class="btn claro bloque" data-acc="estado">' + (c.estado === 'activo' ? 'Desactivar cliente' : 'Reactivar cliente') + '</button></div>';
      };
      A.vista().innerHTML = '<div class="tarjeta"><div class="fila"><span class="avatar" style="width:56px;height:56px;font-size:20px">' + esc(W.iniciales(c.nombre)) + '</span><div class="crece"><h2>' + esc(c.nombre) + '</h2><p class="small muted" style="margin:2px 0 0">' + esc(c.telefono || 'Sin teléfono') + (c.correo ? ' · ' + esc(c.correo) : '') + '</p><div class="fila envolver" style="gap:6px;margin-top:6px">' + A.chipEstado(c.estado) + (c.acceso !== 'activo' ? '<span class="chip ambar">Acceso desactivado</span>' : '') + (c.segmentos || []).map(function (s) { return '<span class="chip rojo">' + esc(s) + '</span>'; }).join('') + '</div></div></div>' +
        '<div class="grid2" style="margin-top:14px"><div class="kpi" style="box-shadow:none;background:var(--papel)"><b>' + W.num(c.saldo) + '</b><span>Puntos disponibles</span></div><div class="kpi" style="box-shadow:none;background:var(--papel)"><b>' + r.boletos.filter(function (b) { return b.estado === 'activo'; }).length + '</b><span>Boletos activos</span></div></div>' +
        '<p class="tiny muted" style="margin:8px 0 0">Acumulado: ' + W.num(c.acumulado) + ' · Canjeado: ' + W.num(c.canjeado) + ' · Cliente desde ' + W.fecha(c.creado) + '</p></div>' +
        '<div class="grid2" style="margin-top:12px"><button class="btn verde" data-acc="compartir">' + W.icono('enlace') + ' Enlace</button><button class="btn rojo" data-acc="vender">' + W.icono('bolsa') + ' Compra</button></div>' +
        '<div class="tarjeta" style="margin-top:12px"><b>Control del cliente</b><div class="grid2" style="margin-top:10px">' +
        '<button class="btn claro" data-acc="puntos">' + W.icono('mas2') + ' Sumar puntos</button><button class="btn claro" data-acc="quitarPuntos">' + W.icono('menos') + ' Quitar puntos</button>' +
        '<button class="btn claro" data-acc="boletos">' + W.icono('mas2') + ' Dar boletos</button><button class="btn claro" data-acc="quitarBoletos">' + W.icono('menos') + ' Quitar boletos</button>' +
        '<button class="btn claro" data-acc="editar">' + W.icono('editar') + ' Editar datos</button><button class="btn claro" data-acc="actividad">' + W.icono('actividad') + ' Actividad</button></div>' +
        '<button class="btn peligro bloque" style="margin-top:10px" data-acc="eliminar">' + W.icono('basura') + ' Eliminar cliente</button></div>' +
        '<div class="segmentado" style="margin-top:16px" data-tabs><button data-t="compras" class="activo">Compras</button><button data-t="puntos">Puntos</button><button data-t="boletos">Boletos</button><button data-t="mas">Más</button></div><div data-tab style="margin-top:12px"></div>';
      pintarTab();
      A.vista().onclick = function (ev) {
        var t = ev.target.closest('[data-t]'); if (t) { tab = t.dataset.t; A.vista().querySelectorAll('[data-t]').forEach(function (x) { x.classList.toggle('activo', x === t); }); return pintarTab(); }
        var cp = ev.target.closest('[data-compra]'); if (cp) return A.verCompra(r.compras.filter(function (x) { return x.id === cp.dataset.compra; })[0], c).then(function (cambio) { if (cambio) A.recargar(); });
        var bo = ev.target.closest('[data-boleto]'); if (bo) return A.verBoleto(r.boletos.filter(function (x) { return x.id === bo.dataset.boleto; })[0]);
        var a = ev.target.closest('[data-acc]'); if (!a) return;
        var k = a.dataset.acc;
        if (k === 'compartir') A.compartirCliente(c);
        else if (k === 'vender') { A.clienteVenta = c; A.ir('vender'); }
        else if (k === 'editar') A.editarCliente(c).then(function (x) { if (x) A.recargar(); });
        else if (k === 'puntos') A.ajustarPuntos(c, 'sumar').then(function (x) { if (x) A.recargar(); });
        else if (k === 'quitarPuntos') A.ajustarPuntos(c, 'quitar').then(function (x) { if (x) A.recargar(); });
        else if (k === 'quitarBoletos') A.quitarBoletos(c, r.boletos).then(function (x) { if (x) A.recargar(); });
        else if (k === 'boletos') A.darBoletos(c).then(function (x) { if (x) A.recargar(); });
        else if (k === 'actividad') A.registrarActividad(c).then(function (x) { if (x) A.recargar(); });
        else if (k === 'nuevoEnlace') W.confirmar('Generar enlace nuevo', 'El enlace actual dejará de funcionar. El historial del cliente se conserva. Después envíale el enlace nuevo.', { campo: 'Motivo', boton: 'Generar' }).then(function (m) { if (m) W.api('clientes.enlace', { id: c.id, op: 'nuevo', motivo: m }).then(function (x) { W.avisar('Enlace nuevo listo', 'exito'); A.compartirCliente(x); A.recargar(); }).catch(function (e) { W.avisar(e.message, 'error'); }); });
        else if (k === 'acceso') W.api('clientes.enlace', { id: c.id, op: c.acceso === 'activo' ? 'desactivar' : 'activar' }).then(function () { W.avisar('Acceso actualizado', 'exito'); A.recargar(); }).catch(function (e) { W.avisar(e.message, 'error'); });
        else if (k === 'estado') W.confirmar(c.estado === 'activo' ? 'Desactivar cliente' : 'Reactivar cliente', c.estado === 'activo' ? 'No podrás registrarle compras mientras esté inactivo y su portal dejará de abrir. Su historial se conserva.' : 'El cliente volverá a estar activo.').then(function (s) { if (s) W.api('clientes.estado', { id: c.id, estado: c.estado === 'activo' ? 'inactivo' : 'activo' }).then(function () { A.recargar(); }).catch(function (e) { W.avisar(e.message, 'error'); }); });
        else if (k === 'eliminar') W.confirmar('Eliminar a ' + c.nombre, 'Desaparecerá de tu lista de clientes y su enlace dejará de funcionar. Sus números en sorteos que aún no se realizan quedarán libres. Si tenía compras, su historial se guarda en reportes y auditoría.', { peligro: true, boton: 'Eliminar' }).then(function (s) { if (s) W.api('clientes.eliminar', { id: c.id }).then(function (x) { W.avisar('Cliente eliminado' + (x.liberados ? ' · ' + x.liberados + ' número(s) liberado(s)' : ''), 'exito'); A.ir('clientes'); }).catch(function (e) { W.avisar(e.message, 'error'); }); });
      };
    });
  };
  A.ajustarPuntos = function (c, modo) {
    var quitar = modo === 'quitar';
    return new Promise(function (ok) {
      var hecho = false;
      var h = W.hoja((quitar ? 'Quitar puntos a ' : 'Sumar puntos a ') + c.nombre.split(' ')[0], '<form class="pila"><p class="small muted">Saldo actual: <b>' + W.num(c.saldo) + '</b> puntos</p>' +
        (quitar ? '' : A.campo('Tipo', A.select('tipo', [['bono', 'Bonificación'], ['promocion', 'Promoción'], ['ajuste', 'Ajuste / corrección']], 'bono'))) +
        A.campo(quitar ? 'Puntos a quitar' : 'Puntos a sumar', A.input('puntos', '', 'number', 'inputmode="numeric" min="1" step="1" required') + (quitar && c.saldo > 0 ? '<button type="button" class="btn claro" style="margin-top:8px" data-todos>Quitar todos (' + W.num(c.saldo) + ')</button>' : '')) +
        A.campo('Motivo', A.input('concepto', '', 'text', 'maxlength="200" required placeholder="' + (quitar ? 'Ej. corrección de captura' : 'Ej. regalo de cumpleaños') + '"'), 'Queda guardado en el historial de puntos.') + '</form>',
        { pie: '<button class="btn ' + (quitar ? 'peligro' : 'rojo') + ' bloque" data-ok>' + (quitar ? 'Quitar puntos' : 'Sumar puntos') + '</button>', alCerrar: function () { ok(hecho); } });
      var f = h.el.querySelector('form');
      var t = h.el.querySelector('[data-todos]'); if (t) t.onclick = function () { f.puntos.value = c.saldo; };
      h.el.querySelector('[data-ok]').onclick = function () {
        var d = A.valores(f); d.clienteId = c.id;
        var n = Math.abs(Math.round(Number(d.puntos) || 0));
        if (!n) return W.avisar('Escribe cuántos puntos.', 'error');
        if (!d.concepto) return W.avisar('Escribe el motivo.', 'error');
        d.puntos = quitar ? -n : n; if (quitar) d.tipo = 'ajuste';
        W.ocupado(this, function () { return W.api('puntos.ajuste', d).then(function (r) { hecho = true; W.avisar('Saldo nuevo: ' + W.num(r.saldo.saldo) + ' puntos', 'exito'); h.cerrar(); }).catch(function (e) { W.avisar(e.message, 'error'); }); });
      };
    });
  };
  /** Quitar varios boletos a la vez: se cancelan, el número queda libre y se pueden devolver los puntos. */
  A.quitarBoletos = function (c, boletos) {
    return new Promise(function (ok) {
      var activos = (boletos || []).filter(function (b) { return b.estado === 'activo' && !b.ganador; });
      if (!activos.length) { W.avisar('No tiene boletos activos para quitar.', 'info'); return ok(false); }
      var por = {}; activos.forEach(function (b) { (por[b.sorteo] = por[b.sorteo] || []).push(b); });
      var hecho = false, sel = {};
      var h = W.hoja('Quitar boletos a ' + c.nombre.split(' ')[0], '<div class="pila"><p class="small muted">Toca los boletos que quieres quitar. El número quedará libre para otra persona.</p>' +
        Object.keys(por).map(function (k) { return '<div class="tarjeta"><div class="fila"><b class="crece">' + esc(k) + '</b><button type="button" class="btn claro" style="min-height:34px;padding:4px 10px" data-todos="' + esc(k) + '">Todos</button></div><div class="boletos" style="margin-top:10px">' + por[k].map(function (b) { return '<button type="button" class="boleto" data-b="' + b.id + '">' + esc(b.numero) + '</button>'; }).join('') + '</div></div>'; }).join('') +
        '<label class="fila" style="gap:8px"><input type="checkbox" data-reint checked> <span class="small">Devolver los puntos que costaron (si fueron canjeados)</span></label>' +
        A.campo('Motivo', A.input('motivo', '', 'text', 'maxlength="200" placeholder="Ej. no pagó, cambio de número"'), 'Queda en la auditoría.') + '</div>',
        { pie: '<button class="btn peligro bloque" data-ok disabled>Quitar boletos</button>', alCerrar: function () { ok(hecho); } });
      var btn = h.el.querySelector('[data-ok]');
      var pintar = function () {
        h.el.querySelectorAll('[data-b]').forEach(function (x) { var on = !!sel[x.dataset.b]; x.classList.toggle('cancelado', on); x.setAttribute('aria-pressed', on); });
        var n = Object.keys(sel).length; btn.disabled = !n; btn.textContent = n ? 'Quitar ' + n + ' boleto' + (n > 1 ? 's' : '') : 'Quitar boletos';
      };
      h.cuerpo.onclick = function (ev) {
        var b = ev.target.closest('[data-b]'); if (b) { if (sel[b.dataset.b]) delete sel[b.dataset.b]; else sel[b.dataset.b] = true; return pintar(); }
        var t = ev.target.closest('[data-todos]'); if (t) { var lista = por[t.dataset.todos], todos = lista.every(function (x) { return sel[x.id]; }); lista.forEach(function (x) { if (todos) delete sel[x.id]; else sel[x.id] = true; }); pintar(); }
      };
      btn.onclick = function () {
        var ids = Object.keys(sel), motivo = h.el.querySelector('[name=motivo]').value.trim(), reint = h.el.querySelector('[data-reint]').checked;
        if (!motivo) return W.avisar('Escribe el motivo.', 'error');
        W.ocupado(this, function () {
          var hechos = 0, puntos = 0, errores = [];
          return ids.reduce(function (p, id) {
            return p.then(function () { return W.api('boletos.cancelar', { id: id, reintegrar: reint, motivo: motivo }).then(function (r) { hechos++; puntos += r.reintegro || 0; delete sel[id]; }).catch(function (e) { errores.push(e.message); }); });
          }, Promise.resolve()).then(function () {
            if (hechos) hecho = true;
            if (errores.length) { setTimeout(pintar, 0); W.avisar(hechos + ' quitado(s). No se pudo: ' + errores[0], 'error'); h.el.querySelectorAll('[data-b]').forEach(function (x) { if (!sel[x.dataset.b] && ids.indexOf(x.dataset.b) >= 0) x.remove(); }); pintar(); return; }
            W.avisar(hechos + ' boleto' + (hechos > 1 ? 's' : '') + ' quitado' + (hechos > 1 ? 's' : '') + (puntos ? ' y ' + W.num(puntos) + ' puntos devueltos' : ''), 'exito'); h.cerrar();
          });
        });
      };
    });
  };
  A.verBoleto = function (b) {
    var origen = { compra: 'Por compra', canje: 'Canje de puntos', promocion: 'Promocional', manual: 'Otorgado manualmente' }[b.origen] || b.origen;
    var h = W.hoja('Boleto ' + b.numero, '<div class="pila"><p><b>' + esc(b.sorteo) + '</b></p><p class="small">' + esc(origen) + ' · ' + W.fecha(b.creado, true) + (b.puntos ? ' · ' + b.puntos + ' puntos' : '') + '</p>' + A.chipEstado(b.estado === 'activo' ? 'activo' : 'cancelado') + (b.ganador ? ' <span class="chip verde">Ganador</span>' : '') + '</div>',
      b.estado === 'activo' && !b.ganador ? { pie: '<button class="btn peligro bloque" data-cancelar>Cancelar boleto</button>' } : {});
    var x = h.el.querySelector('[data-cancelar]');
    if (x) x.onclick = function () {
      W.confirmar('Cancelar boleto ' + b.numero, b.puntos ? '¿Devolver los ' + b.puntos + ' puntos que costó? Escribe el motivo; queda en la auditoría.' : 'El número quedará libre para otra persona. Escribe el motivo; queda en la auditoría.', { campo: 'Motivo', peligro: true, boton: 'Cancelar boleto' }).then(function (m) {
        if (m) W.api('boletos.cancelar', { id: b.id, reintegrar: true, motivo: m }).then(function (r) { W.avisar(r.reintegro ? 'Boleto cancelado y ' + r.reintegro + ' puntos devueltos' : 'Boleto cancelado', 'exito'); h.cerrar(); A.recargar(); }).catch(function (e) { W.avisar(e.message, 'error'); });
      });
    };
  };

  /* ---------------- VENDER (registrar compra) ---------------- */
  A.vistas.vender = function () {
    A.titulo('Registrar compra');
    var cliente = A.clienteVenta || null; A.clienteVenta = null;
    var items = [], calc = null, t, calcVersion = 0, numerosCompra = {};
    var pintar = function () {
      A.vista().innerHTML = '<div class="pila">' +
        '<button class="tarjeta fila" style="width:100%;border:0;text-align:left" data-cli>' + (cliente ? '<span class="avatar">' + esc(W.iniciales(cliente.nombre)) + '</span><span class="crece"><b>' + esc(cliente.nombre) + '</b><br><span class="small muted">' + W.num(cliente.saldo) + ' puntos · toca para cambiar</span></span>' : '<span class="avatar">' + W.icono('clientes') + '</span><span class="crece"><b>Elegir cliente</b><br><span class="small muted">Busca por nombre o teléfono</span></span>') + '</button>' +
        '<div class="seccion" style="margin-top:6px"><h2>Productos</h2></div>' +
        (items.length ? '<div class="lista">' + items.map(function (it, i) {
          return '<div class="item" style="flex-wrap:wrap"><span class="crece"><b>' + esc(it.nombre) + '</b><br><span class="small muted">' + W.dinero(it.precio) + ' c/u' + (it.descuento ? ' · desc. ' + W.dinero(it.descuento) : '') + '</span></span>' +
            '<span class="fila" style="gap:6px"><button class="icono-btn" data-menos="' + i + '" aria-label="Menos">−</button><b style="min-width:24px;text-align:center">' + it.cantidad + '</b><button class="icono-btn" data-mas="' + i + '" aria-label="Más">+</button></span>' +
            '<span class="fila" style="width:100%;gap:8px;margin-top:8px"><button class="btn claro chico" data-precio="' + i + '">Precio / descuento</button><button class="btn peligro chico" data-quitar="' + i + '">Quitar</button></span></div>';
        }).join('') + '</div>' : '') +
        '<div class="grid2"><button class="btn claro" data-agregar>' + W.icono('tienda') + ' Del catálogo</button><button class="btn claro" data-libre>+ Producto libre</button></div>' +
        '<div class="par">' + A.campo('Fecha', '<input type="datetime-local" name="fecha" value="' + W.aLocal(new Date().toISOString()) + '">') + A.campo('Notas', A.input('notas', '', 'text', 'maxlength="300"')) + '</div>' +
        '<div class="tarjeta oscura" data-resumen>' + resumenHtml() + '</div>' +
        '<button class="btn rojo bloque" data-registrar' + (cliente && items.length ? '' : ' disabled') + '>Registrar compra</button></div>';
    };
    var resumenHtml = function () {
      if (!items.length) return '<p class="small" style="margin:0;opacity:.8">Agrega productos para ver el total y los puntos.</p>';
      if (!calc) return '<div class="fila"><span class="giro"></span><span class="small">Calculando…</span></div>';
      if (calc.error) return '<p class="small" style="margin:0">' + esc(calc.error) + '</p>';
      return '<div class="fila sep"><span>Subtotal</span><b>' + W.dinero(calc.subtotal) + '</b></div>' + (calc.descuento ? '<div class="fila sep"><span>Descuentos</span><b>−' + W.dinero(calc.descuento) + '</b></div>' : '') +
        '<div class="fila sep" style="font-size:20px;margin-top:6px"><span>Total</span><b>' + W.dinero(calc.total) + '</b></div><hr style="border-color:rgba(255,255,255,.15)">' +
        '<div class="fila sep"><span>Puntos que gana</span><b style="font-size:20px">+' + W.num(calc.puntos) + '</b></div>' +
        (calc.desglose.length ? '<div class="small" style="opacity:.8;margin-top:6px">' + calc.desglose.map(function (d) { return esc(d.concepto) + ': +' + W.num(d.puntos); }).join('<br>') + '</div>' : '') +
        (calc.boletos.length ? '<label class="interruptor" style="border-color:rgba(255,255,255,.15);color:#fff;margin-top:8px">Dar ' + calc.boletos.map(function (b) { return b.cantidad + ' boleto(s) para ' + esc(b.titulo); }).join(', ') + '<input type="checkbox" data-boletos checked></label>' +
          calc.boletos.map(function (b) { var n = numerosCompra[b.sorteoId]; if (n && n.length !== b.cantidad) { delete numerosCompra[b.sorteoId]; n = null; } return '<button type="button" class="btn claro bloque" style="margin-top:8px" data-nums="' + b.sorteoId + '" data-cant="' + b.cantidad + '">' + (n ? 'Números: ' + esc(n.join(', ')) + ' · cambiar' : 'Elegir ' + (b.cantidad > 1 ? 'los ' + b.cantidad + ' números' : 'el número') + ' de ' + esc(b.titulo)) + '</button>'; }).join('') : '');
    };
    var recalcular = function () {
      calc = null; var r = A.vista().querySelector('[data-resumen]'); if (r) r.innerHTML = resumenHtml();
      if (!items.length) return;
      var v = ++calcVersion;
      clearTimeout(t);
      t = setTimeout(function () {
        W.api('compras.calcular', { items: items, fecha: W.deLocal(A.vista().querySelector('[name=fecha]').value) }).then(function (c) { if (v === calcVersion) { calc = c; var el = A.vista().querySelector('[data-resumen]'); if (el) el.innerHTML = resumenHtml(); } })
          .catch(function (e) { if (v === calcVersion) { calc = { error: e.message }; A.vista().querySelector('[data-resumen]').innerHTML = resumenHtml(); } });
      }, 350);
    };
    var refrescar = function () { pintar(); recalcular(); };
    var agregarDelCatalogo = function () {
      A.elegirProducto().then(function (p) {
        if (!p) return;
        var ya = items.filter(function (x) { return x.productoId === p.id; })[0];
        if (ya) ya.cantidad++; else items.push({ productoId: p.id, nombre: p.nombre, cantidad: 1, precio: p.precio.final, descuento: 0 });
        refrescar();
      });
    };
    pintar();
    A.vista().onchange = function (ev) { if (ev.target.name === 'fecha') recalcular(); };
    A.vista().onclick = function (ev) {
      var e = ev.target.closest('button'); if (!e) return;
      if (e.dataset.nums) {
        var sid = e.dataset.nums, cant = Number(e.dataset.cant);
        return A.elegirNumeros(sid, cant, 'Elige ' + cant + ' número' + (cant > 1 ? 's' : '')).then(function (n) {
          if (!n) return;
          return W.api('sorteos.tablero', { id: sid }).then(function (t2) { numerosCompra[sid] = n.map(function (k) { return W.numeroTxt(k, t2.digitos); }); var r = A.vista().querySelector('[data-resumen]'); if (r) r.innerHTML = resumenHtml(); });
        });
      }
      if (e.hasAttribute('data-cli')) return A.elegirCliente().then(function (c) { if (c) { cliente = c; pintar(); recalcular(); } });
      if (e.hasAttribute('data-agregar')) return agregarDelCatalogo();
      if (e.hasAttribute('data-libre')) {
        var h = W.hoja('Producto libre', '<form class="pila">' + A.campo('Descripción', A.input('nombre', '', 'text', 'required maxlength="120"')) + '<div class="par">' + A.campo('Precio unitario', A.input('precio', '', 'number', 'inputmode="decimal" step="0.01" min="0" required')) + A.campo('Cantidad', A.input('cantidad', '1', 'number', 'inputmode="numeric" min="1" step="1"')) + '</div>' + A.campo('Puntos por unidad', A.input('puntos', '0', 'number', 'inputmode="numeric" min="0" step="1"')) + '</form>', { pie: '<button class="btn rojo bloque" data-ok>Agregar</button>' });
        h.el.querySelector('[data-ok]').onclick = function () { var d = A.valores(h.el.querySelector('form')); if (!d.nombre || d.precio === '') return W.avisar('Escribe la descripción y el precio.', 'error'); items.push({ nombre: d.nombre, precio: Number(d.precio), cantidad: Number(d.cantidad) || 1, puntos: Number(d.puntos) || 0, descuento: 0 }); h.cerrar(); refrescar(); };
        return;
      }
      var i;
      if ((i = e.dataset.menos) != null) { items[i].cantidad = Math.max(1, items[i].cantidad - 1); return refrescar(); }
      if ((i = e.dataset.mas) != null) { items[i].cantidad++; return refrescar(); }
      if ((i = e.dataset.quitar) != null) { items.splice(i, 1); return refrescar(); }
      if ((i = e.dataset.precio) != null) {
        var it = items[i];
        var h2 = W.hoja(it.nombre, '<form class="pila">' + A.campo('Precio unitario', A.input('precio', it.precio, 'number', 'inputmode="decimal" step="0.01" min="0"'), 'El precio de catálogo ya incluye su descuento vigente.') + A.campo('Descuento adicional (pesos, toda la línea)', A.input('descuento', it.descuento || 0, 'number', 'inputmode="decimal" step="0.01" min="0"')) + '</form>', { pie: '<button class="btn rojo bloque" data-ok>Aplicar</button>' });
        h2.el.querySelector('[data-ok]').onclick = function () { var d = A.valores(h2.el.querySelector('form')); it.precio = Number(d.precio) || 0; it.descuento = Number(d.descuento) || 0; h2.cerrar(); refrescar(); };
        return;
      }
      if (e.hasAttribute('data-registrar')) {
        if (!calc || calc.error) return W.avisar('Espera a que termine el cálculo.', 'error');
        var opId = e.dataset.op || (e.dataset.op = W.idOp()); // mismo opId si se vuelve a tocar: no se duplica
        var bol = A.vista().querySelector('[data-boletos]');
        W.ocupado(e, function () {
          return W.api('compras.registrar', { clienteId: cliente.id, items: items, fecha: W.deLocal(A.vista().querySelector('[name=fecha]').value), notas: A.vista().querySelector('[name=notas]').value, otorgarBoletos: bol ? bol.checked : true, numeros: numerosCompra }, { opId: opId }).then(function (r) {
            items = []; calc = null; numerosCompra = {};
            var msg = 'Hola ' + cliente.nombre.split(' ')[0] + ', gracias por tu compra de ' + W.dinero(r.compra.total) + '. Ganaste ' + W.num(r.compra.puntos) + ' puntos' + (r.boletos.length ? ' y ' + r.boletos.length + ' boleto(s) para el sorteo' : '') + '. Tu saldo es de ' + W.num(r.saldo.saldo) + ' puntos. Consulta tu cuenta aquí: ' + A.enlaceCliente(cliente);
            A.vista().innerHTML = '<div class="tarjeta centro pila" style="padding:26px 18px"><div class="avatar" style="margin:0 auto;background:var(--verde2);color:var(--verde);width:64px;height:64px">' + W.icono('check') + '</div><h2>Compra registrada</h2><p>' + esc(cliente.nombre) + ' · <b>' + W.dinero(r.compra.total) + '</b></p><p class="saldo" style="font-size:34px">+' + W.num(r.compra.puntos) + ' pts</p>' +
              (r.boletos.length ? '<p>Boletos: <b>' + r.boletos.join(', ') + '</b></p>' : '') + (r.avisos.length ? '<p class="small chip ambar">' + esc(r.avisos.join(' · ')) + '</p>' : '') + '<p class="small muted">Saldo nuevo: ' + W.num(r.saldo.saldo) + ' puntos</p>' +
              '<a class="btn verde bloque" target="_blank" rel="noopener" href="' + esc(W.whatsapp(cliente.telefono ? (String(cliente.telefono).replace(/\D/g, '').length === 10 ? '52' : '') + String(cliente.telefono).replace(/\D/g, '') : '', msg)) + '">' + W.icono('whatsapp') + ' Avisar por WhatsApp</a><button class="btn claro bloque" data-otra>Registrar otra compra</button><button class="btn claro bloque" data-ver>Ver cliente</button></div>';
            A.vista().querySelector('[data-otra]').onclick = function () { cliente = null; refrescar(); };
            A.vista().querySelector('[data-ver]').onclick = function () { A.ir('cliente/' + cliente.id); };
          }).catch(function (er) { W.avisar(er.message, 'error'); });
        });
      }
    };
    if (cliente) recalcular();
  };
  /** Selector de producto del catálogo con fotos y búsqueda. */
  A.elegirProducto = function () {
    return new Promise(function (ok) {
      var elegido = null;
      var h = W.hoja('Agregar producto', '<div class="buscador">' + W.icono('buscar') + '<input type="search" placeholder="Nombre, código o etiqueta"></div><div data-res style="margin-top:12px">' + W.cargandoHtml() + '</div>', { completa: true, alCerrar: function () { ok(elegido); } });
      var input = h.el.querySelector('input'), res = h.el.querySelector('[data-res]'), filas = [], t;
      var buscar = function () { W.api('productos.listar', { q: input.value, lim: 40 }).then(function (r) { filas = r.filas; res.innerHTML = filas.length ? '<div class="lista">' + filas.map(function (p) { return '<button class="item" data-id="' + p.id + '"><span class="avatar" style="border-radius:10px">' + (p.fotos[0] ? W.fotoHtml(p.fotos[0], 120, '') : W.icono('tienda')) + '</span><span class="crece"><b>' + esc(p.nombre) + '</b><br><span class="small muted">' + W.dinero(p.precio.final) + (p.precio.ahorro ? ' <s>' + W.dinero(p.precio.precio) + '</s>' : '') + ' · ' + p.puntos + ' pts</span></span></button>'; }).join('') + '</div>' : W.vacioHtml('Sin productos', 'Agrégalos en Catálogo o usa “Producto libre”.'); }); };
      input.oninput = function () { clearTimeout(t); t = setTimeout(buscar, 250); };
      res.onclick = function (ev) { var b = ev.target.closest('[data-id]'); if (!b) return; elegido = filas.filter(function (p) { return p.id === b.dataset.id; })[0]; h.cerrar(); };
      buscar();
    });
  };
  A.verCompra = function (x, cliente) {
    return new Promise(function (ok) {
      var cambio = false;
      var h = W.hoja('Compra del ' + W.fecha(x.fecha), '<div class="pila"><div class="fila sep"><b>' + esc(cliente ? cliente.nombre : x.cliente || '') + '</b>' + A.chipEstado(x.estado) + '</div>' +
        '<table class="tabla"><tr><th>Producto</th><th class="num">Cant.</th><th class="num">Importe</th></tr>' + x.lineas.map(function (l) { return '<tr><td>' + esc(l.nombre) + (l.descuento ? '<br><span class="tiny muted">desc. ' + W.dinero(l.descuento) + '</span>' : '') + '</td><td class="num">' + l.cantidad + '</td><td class="num">' + W.dinero(l.importe) + '</td></tr>'; }).join('') + '<tr><td><b>Total</b></td><td></td><td class="num"><b>' + W.dinero(x.total) + '</b></td></tr></table>' +
        '<div class="tarjeta plana small"><b>Puntos: +' + W.num(x.puntos) + '</b><br>' + (x.desglose || []).map(function (d) { return esc(d.concepto) + ': +' + W.num(d.puntos); }).join('<br>') + (x.boletos ? '<br>Boletos otorgados: ' + x.boletos : '') + '</div>' +
        (x.notas ? '<p class="small">Notas: ' + esc(x.notas) + '</p>' : '') + (x.estado === 'cancelada' ? '<p class="small chip rojo">Cancelada ' + W.fecha(x.canceladaEn, true) + ': ' + esc(x.motivo) + '</p>' : '') + '</div>',
        { pie: (x.estado !== 'cancelada' ? '<button class="btn claro" data-cancelar>Cancelar compra</button>' : '') + '<button class="btn peligro" data-eliminar>' + W.icono('basura') + ' Eliminar</button>', alCerrar: function () { ok(cambio); } });
      h.el.querySelector('[data-eliminar]').onclick = function () {
        W.confirmar('Eliminar compra', (x.estado !== 'cancelada' ? 'Se quitarán los ' + x.puntos + ' puntos que generó y se cancelarán sus boletos. ' : '') + 'La compra desaparecerá de las listas y de los reportes. Queda registrada en la auditoría.', { campo: 'Motivo', peligro: true, boton: 'Eliminar compra' }).then(function (m) {
          if (m) W.api('compras.eliminar', { id: x.id, motivo: m }).then(function (r) { cambio = true; W.avisar('Compra eliminada' + (r.puntosRevertidos ? ': −' + r.puntosRevertidos + ' puntos' : ''), 'exito'); h.cerrar(); }).catch(function (e) { W.avisar(e.message, 'error'); });
        });
      };
      var b = h.el.querySelector('[data-cancelar]');
      if (b) b.onclick = function () {
        W.confirmar('Cancelar compra', 'Se descontarán los ' + x.puntos + ' puntos que generó y se cancelarán sus boletos. La compra queda en el historial como cancelada.', { campo: 'Motivo', peligro: true, boton: 'Cancelar compra' }).then(function (m) {
          if (m) W.api('compras.cancelar', { id: x.id, motivo: m }).then(function (r) { cambio = true; W.avisar('Compra cancelada: −' + r.puntosRevertidos + ' puntos' + (r.saldo.saldo < 0 ? ' (el saldo quedó negativo porque ya los había canjeado)' : ''), 'exito', 5000); h.cerrar(); }).catch(function (e) { W.avisar(e.message, 'error'); });
        });
      };
    });
  };

  /* ---------------- COMPRAS (lista) ---------------- */
  A.vistas.compras = function () {
    A.titulo('Compras');
    var rango = 'mes', off = 0, filas = [];
    var desde = function () { var d = new Date(); d.setHours(0, 0, 0, 0); if (rango === 'semana') d.setDate(d.getDate() - 6); else if (rango === 'mes') d.setDate(1); else if (rango === 'todo') return ''; return d.toISOString(); };
    A.vista().innerHTML = '<div class="filtros"><button data-r="hoy">Hoy</button><button data-r="semana">7 días</button><button data-r="mes" class="activo">Este mes</button><button data-r="todo">Todo</button></div><div data-lista></div><div data-mas></div>';
    var lista = A.vista().querySelector('[data-lista]'), mas = A.vista().querySelector('[data-mas]');
    var cargar = function (agregar) {
      if (!agregar) { off = 0; filas = []; lista.innerHTML = W.cargandoHtml(); }
      return W.api('compras.listar', { desde: desde(), off: off, lim: 30 }).then(function (r) {
        filas = filas.concat(r.filas); off += r.filas.length;
        var total = filas.filter(function (x) { return x.estado === 'registrada'; }).reduce(function (a, x) { return a + x.total; }, 0);
        lista.innerHTML = filas.length ? '<p class="small muted">' + r.total + ' compra(s) · ' + W.dinero(total) + ' en las mostradas</p><div class="lista">' + filas.map(function (x, i) { return '<button class="item" data-i="' + i + '"><span class="crece"><b>' + esc(x.cliente) + '</b> ' + (x.estado === 'cancelada' ? A.chipEstado('cancelada') : '') + '<br><span class="small muted">' + W.fecha(x.fecha, true) + '</span></span><span class="centro"><b>' + W.dinero(x.total) + '</b><br><span class="small muted">+' + W.num(x.puntos) + ' pts</span></span></button>'; }).join('') + '</div>' : W.vacioHtml('Sin compras en este periodo', '');
        mas.innerHTML = off < r.total ? '<button class="btn claro bloque" style="margin-top:12px">Cargar más</button>' : '';
      });
    };
    A.vista().querySelector('.filtros').onclick = function (ev) { var b = ev.target.closest('[data-r]'); if (!b) return; rango = b.dataset.r; this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('activo', x === b); }); cargar(); };
    lista.onclick = function (ev) { var b = ev.target.closest('[data-i]'); if (b) A.verCompra(filas[b.dataset.i]).then(function (c) { if (c) cargar(); }); };
    mas.onclick = function (ev) { if (ev.target.closest('button')) W.ocupado(ev.target.closest('button'), function () { return cargar(true); }); };
    A.fab('Registrar compra', 'bolsa', function () { A.ir('vender'); });
    return cargar();
  };

  /* ---------------- arranque ---------------- */
  var s = leerSesion();
  A.arrancar = function () { if (s) { A.sesion = s.sesion; iniciar(); } else pantallaAcceso(); };
  document.addEventListener('DOMContentLoaded', function () { A.arrancar(); });
})();
