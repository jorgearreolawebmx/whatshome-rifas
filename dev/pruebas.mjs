// Pruebas de punta a punta de la API de WhatsHome.
//   node dev/pruebas.mjs                    → contra el simulador local (http://localhost:8821, empezar con --limpio)
// La contraseña de prueba se genera aquí mismo y solo existe en el simulador.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.WH_BASE || 'http://localhost:8821';
const API = process.env.WH_API || BASE + '/exec';
const SEG = Number(process.env.WH_SEG || 10), CONC = Number(process.env.WH_CONC || 20), POR = Number(process.env.WH_POR || 1);
const SOLO_AUTOPRUEBA = process.env.WH_SOLO_AUTOPRUEBA === '1';
let ok = 0, fallos = 0;
const prueba = async (nombre, fn) => {
  try { await fn(); ok++; console.log('  ✔ ' + nombre); } catch (e) { fallos++; console.log('  ✘ ' + nombre + ' → ' + e.message); }
};
const cierto = (c, m) => { if (!c) throw new Error(m || 'condición falsa'); };
const op = () => 'op-' + crypto.randomUUID();
const post = async (accion, datos = {}, sesion, opId, n = 0) => {
  const r = await (await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ accion, datos, sesion, opId }) })).json();
  // Igual que la app: si el servidor está ocupado, reintentar con el mismo opId.
  if (r && r.ocupado && opId && n < 4) { await new Promise((ok) => setTimeout(ok, 2000 * (n + 1))); return post(accion, datos, sesion, opId, n + 1); }
  return r;
};
const get = async (q) => (await fetch(API + '?' + new URLSearchParams(q))).json();
const datos = (r) => { if (!r.ok) throw new Error(r.error); return r.datos; };
const falla = (r, patron) => { cierto(!r.ok, 'debía fallar y respondió ok'); if (patron) cierto(patron.test(r.error), 'mensaje inesperado: ' + r.error); };

const CLAVE = 'Prueba-' + crypto.randomBytes(6).toString('hex');
let S; // sesión
const A = (accion, d) => post(accion, d, S, op());

console.log('WhatsHome · pruebas contra ' + BASE);
await prueba('ping y estado de instalación', async () => { const p = datos(await get({ accion: 'ping' })); cierto(p.instalado === false, 'ya instalado'); });
await prueba('autoprueba disponible antes de instalar (crear/limpiar)', async () => {
  const img = fs.readFileSync(path.join(RAIZ, 'dev/fixtures/prueba.webp'));
  const c = datos(await post('autoprueba', { paso: 'crear', imagen: img.toString('base64'), hash: crypto.createHash('sha256').update(img).digest('hex'), ancho: 400, alto: 400, segundos: SEG }));
  const t0 = Date.now();
  cierto(c.token && c.compra.compra.puntos === 128, 'puntos de la compra: ' + (c.compra && c.compra.compra.puntos));
  const portal = datos(await get({ accion: 'portal', t: 'x-' + c.token }));
  cierto(portal.puntos.saldo === 148, 'saldo esperado 148, hay ' + portal.puntos.saldo);
  cierto(portal.productos.length === 1 && portal.promociones.length === 1 && portal.anuncios.length === 1, 'feed incompleto');
  const nuevo = datos(await get({ accion: 'portal', t: c.token2 }));
  cierto(nuevo.promociones.length === 1 && nuevo.puntos.saldo === 0, 'el cliente nuevo no ve la promoción');
  cierto(nuevo.compras.length === 0 && nuevo.boletos.length === 0, 'el cliente nuevo ve datos de otro');
  const ed = datos(await post('autoprueba', { paso: 'editar' }));
  cierto(ed.mismoId && ed.comprasAntes === ed.comprasDespues && ed.saldoAntes === ed.saldoDespues, 'editar perdió historial');
  // Canjes concurrentes: N solicitudes simultáneas de K boletos (10 puntos c/u) con 148 puntos.
  const rs = await Promise.all(Array.from({ length: CONC }, () => post('portal.canje', { t: c.token, sorteoId: c.sorteo, cantidad: POR }, null, op())));
  const aprobadas = rs.filter((r) => r.ok).length, esperadas = Math.min(CONC, Math.floor(148 / (10 * POR)));
  cierto(aprobadas === esperadas, 'canjes aprobados: ' + aprobadas + ' de ' + esperadas + ' · errores: ' + [...new Set(rs.filter((r) => !r.ok).map((r) => r.error))].join(' | '));
  const tras = datos(await get({ accion: 'portal', t: c.token }));
  const nums = tras.boletos.map((b) => b.numero);
  cierto(new Set(nums).size === nums.length && nums.length === 3 + aprobadas * POR, 'boletos duplicados o faltantes: ' + nums.length);
  cierto(tras.puntos.saldo === 148 - aprobadas * POR * 10, 'saldo tras canjes: ' + tras.puntos.saldo);
  console.log('    canjes simultáneos: ' + CONC + ' solicitudes, ' + aprobadas + ' aprobadas, boletos únicos: ' + nums.length);
  await new Promise((r) => setTimeout(r, Math.max(0, SEG * 1000 + 800 - (Date.now() - t0))));
  const s = datos(await post('autoprueba', { paso: 'sortear' }));
  cierto(s.resultado.ganadores.length === 2 && s.resultado.ganadores[0].numero !== s.resultado.ganadores[1].numero, 'resultado del sorteo');
  const can = datos(await post('autoprueba', { paso: 'cancelar' }));
  cierto(can.cancelacion.puntosRevertidos === 128 && can.auditoria.includes('cancelar-compra'), 'cancelación/auditoría');
  const rv = datos(await post('autoprueba', { paso: 'revocar' }));
  falla(await get({ accion: 'portal', t: rv.viejo }), /ya no está activo/);
  datos(await get({ accion: 'portal', t: rv.nuevo }));
  const l = datos(await post('autoprueba', { paso: 'limpiar' }));
  cierto(l.borrados.clientes === 2, 'limpieza incompleta');
  falla(await get({ accion: 'portal', t: rv.nuevo }), /no es válido/);
});
if (SOLO_AUTOPRUEBA) { console.log(`\n${ok} pruebas correctas, ${fallos} con error.`); process.exit(fallos ? 1 : 0); }
let codigo;
await prueba('el código de instalación se escribe en la hoja privada', async () => {
  datos(await post('acceso.estado'));
  codigo = await (await fetch(BASE + '/__sim/codigo')).text();
  cierto(/^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(codigo), 'código: ' + codigo);
});
await prueba('instalar con código incorrecto falla', async () => falla(await post('acceso.instalar', { codigo: 'AAAAA-BBBBB', clave: CLAVE }), /no es correcto/));
await prueba('contraseña débil rechazada', async () => falla(await post('acceso.instalar', { codigo, clave: '123' }), /al menos 10/));
await prueba('instalar con el código correcto crea la sesión', async () => { const r = datos(await post('acceso.instalar', { codigo, clave: CLAVE, nombre: 'Mari' })); S = r.sesion; cierto(S && r.usuario.rol === 'admin'); });
await prueba('el código no se puede reutilizar ni reinstalar', async () => falla(await post('acceso.instalar', { codigo, clave: CLAVE }), /ya tiene contraseña/));
await prueba('autoprueba deshabilitada después de instalar', async () => falla(await post('autoprueba', { paso: 'crear' }), /antes de la instalación/));
await prueba('visitante sin sesión no consulta datos', async () => {
  for (const a of ['resumen', 'clientes.listar', 'reportes', 'auditoria']) falla(await post(a, {}), /sesión/);
  falla(await post('clientes.listar', {}, 'a'.repeat(48)), /sesión/);
});
await prueba('contraseña incorrecta y bloqueo tras 5 intentos', async () => {
  for (let i = 0; i < 5; i++) falla(await post('acceso.login', { clave: 'equivocada-' + i }), /incorrectos|Demasiados/);
  falla(await post('acceso.login', { clave: CLAVE }), /Demasiados intentos/);
});
await prueba('ajustes y sesión existente siguen funcionando', async () => { const a = datos(await A('ajustes.guardar', { whatsapp: '2281234567', segmentos: ['VIP', 'Mayoreo'] })); cierto(a.whatsapp === '2281234567'); });

let cliA, cliB, cat, prod, prod2, foto, sorteo, promo, anuncio;
await prueba('crear clientes y evitar duplicados por teléfono', async () => {
  cliA = datos(await A('clientes.guardar', { nombre: 'Ana López Pérez', telefono: '228 111 2222', segmentos: ['VIP'] }));
  cliB = datos(await A('clientes.guardar', { nombre: 'Beto Ruiz', telefono: '2283334444' }));
  cierto(/^[a-f0-9]{40}$/.test(cliA.token) && cliA.alias === 'ana-lopez-perez', 'token/alias');
  falla(await A('clientes.guardar', { nombre: 'Otra Ana', telefono: '+52 228 111 2222' }), /Ya existe un cliente/);
});
await prueba('buscar clientes por nombre, teléfono y alias', async () => {
  cierto(datos(await A('clientes.listar', { q: 'ana' })).total === 1);
  cierto(datos(await A('clientes.listar', { q: '3334' })).total === 1);
  cierto(datos(await A('clientes.listar', { q: 'lopez-perez' })).total === 1);
});
await prueba('categoría con plantilla de especificaciones', async () => { cat = datos(await A('categorias.guardar', { nombre: 'Ollas', plantilla: ['Material', 'Capacidad', 'Diámetro'] })); cierto(cat.plantilla.length === 3); });
await prueba('subir foto (sin duplicar la misma imagen)', async () => {
  const img = fs.readFileSync(path.join(RAIZ, 'dev/fixtures/prueba.webp')).toString('base64');
  const hash = crypto.createHash('sha256').update(img).digest('hex');
  const r1 = await post('fotos.subir', { categoria: 'Productos', nombre: 'Olla roja', web: img, mini: img, hash, ancho: 400, alto: 400 }, S, op());
  foto = datos(r1).foto;
  const r2 = datos(await post('fotos.subir', { categoria: 'Productos', nombre: 'Olla roja', web: img, mini: img, hash, ancho: 400, alto: 400 }, S, op()));
  cierto(r2.repetida && r2.foto.id === foto.id, 'duplicó la foto');
  const pub = await fetch(BASE + '/__drive/' + foto.web); cierto(pub.ok, 'la versión web no es visible');
});
await prueba('foto de cliente queda privada', async () => {
  const img = fs.readFileSync(path.join(RAIZ, 'assets/logo.webp')).toString('base64');
  const f = datos(await A('fotos.subir', { categoria: 'Clientes', nombre: 'Ana', web: img, mini: img, hash: crypto.createHash('sha256').update('cliente' + img).digest('hex') })).foto;
  cierto(!f.publica && !f.web, 'se publicó');
  datos(await A('clientes.guardar', { ...cliA, fotoId: f.id }));
});
await prueba('producto con descuento, especificaciones y puntos', async () => {
  prod = datos(await A('productos.guardar', { nombre: 'Olla Express 6L', categoriaId: cat.id, precio: 1200, descTipo: 'porcentaje', descValor: 25, specs: [{ k: 'Material', v: 'Acero inoxidable' }, { k: 'Capacidad', v: '6 L' }], fotos: [foto.id], puntos: 40, estado: 'publicado', novedad: true }));
  cierto(prod.precio.final === 900 && prod.precio.porcentaje === 25, 'precio final ' + prod.precio.final);
  prod2 = datos(await A('productos.guardar', { nombre: 'Sartén 28 cm', precio: 500, puntos: 10, estado: 'borrador' }));
  falla(await A('productos.guardar', { nombre: 'X', precio: 100, descTipo: 'porcentaje', descValor: 150 }), /mayor a 100/);
});
await prueba('descuento vencido vuelve al precio normal', async () => {
  const p = datos(await A('productos.guardar', { nombre: 'Promo vencida', precio: 300, descTipo: 'monto', descValor: 50, descInicio: '2026-01-01T00:00:00Z', descFin: '2026-02-01T00:00:00Z', estado: 'publicado' }));
  cierto(p.precio.final === 300 && !p.oferta, 'sigue con descuento');
});
await prueba('reglas de puntos: por importe y multiplicador temporal', async () => {
  datos(await A('reglas.guardar', { nombre: '1 punto por cada $50', tipo: 'importe', valor: 1, monto: 50 }));
  datos(await A('reglas.guardar', { nombre: 'Doble puntos en Ollas', tipo: 'multiplicador', valor: 2, alcance: 'categoria', refId: cat.id, inicio: new Date(Date.now() - 3600e3).toISOString(), fin: new Date(Date.now() + 3600e3).toISOString() }));
  const c = datos(await A('compras.calcular', { items: [{ productoId: prod.id, cantidad: 2 }] }));
  // 2 × 900 = 1800 · 40×2 = 80 → ×2 = 160 · + 1800/50 = 36 → 196
  cierto(c.total === 1800 && c.puntos === 196, 'puntos calculados: ' + c.puntos + ' total ' + c.total);
});
await prueba('sorteo: crear, publicar y boletos por compra', async () => {
  sorteo = datos(await A('sorteos.guardar', { titulo: 'Gran sorteo navideño', premios: ['Refrigerador', 'Batería de cocina'], totalBoletos: 300, costoPuntos: 50, canjeModo: 'aprobacion', maxPorCliente: 20, boletosCompraMonto: 1000, boletosCompraCantidad: 1, fechaSorteo: new Date(Date.now() + 4000).toISOString() }));
  falla(await A('canjes.crear', { clienteId: cliA.id, sorteoId: sorteo.id, cantidad: 1 }), /no está recibiendo/);
  datos(await A('sorteos.estado', { id: sorteo.id, estado: 'publicado' }));
});
let compra1;
await prueba('registrar compra: puntos, boletos y valores congelados', async () => {
  const opId = op();
  const r = datos(await post('compras.registrar', { clienteId: cliA.id, items: [{ productoId: prod.id, cantidad: 2 }, { nombre: 'Envío', cantidad: 1, precio: 100 }] }, S, opId));
  compra1 = r.compra;
  cierto(r.compra.total === 1900 && r.compra.puntos === 198 && r.boletos.length === 1, 'compra: ' + JSON.stringify([r.compra.total, r.compra.puntos, r.boletos]));
  const dup = datos(await post('compras.registrar', { clienteId: cliA.id, items: [{ productoId: prod.id, cantidad: 2 }] }, S, opId));
  cierto(dup.compra.id === compra1.id, 'el reintento duplicó la compra');
  cierto(datos(await A('compras.listar', { clienteId: cliA.id })).total === 1, 'compras duplicadas');
  datos(await A('productos.guardar', { ...prod, fotos: prod.fotoIds, puntos: 999, precio: 5000, descTipo: 'ninguno' }));
  const v = datos(await A('clientes.ver', { id: cliA.id }));
  cierto(v.compras[0].puntos === 198 && v.compras[0].total === 1900, 'cambió el historial');
});
await prueba('canje con aprobación y reserva de puntos', async () => {
  const pa = datos(await get({ accion: 'portal', t: cliA.alias + '-' + cliA.token }));
  cierto(pa.puntos.saldo === 198, 'saldo ' + pa.puntos.saldo);
  const r = datos(await post('portal.canje', { t: cliA.token, sorteoId: sorteo.id, cantidad: 3 }, null, op()));
  cierto(r.pendiente, 'no quedó pendiente');
  falla(await post('portal.canje', { t: cliA.token, sorteoId: sorteo.id, cantidad: 1 }, null, op()), /insuficientes/);
  const pend = datos(await A('canjes.listar', { estado: 'pendiente' }));
  const ap = datos(await A('canjes.resolver', { id: pend[0].id, aprobar: true }));
  cierto(ap.numeros.length === 3, 'boletos del canje');
});
await prueba('asignación manual y promocional de boletos', async () => {
  const r = datos(await A('boletos.asignar', { sorteoId: sorteo.id, clienteId: cliB.id, cantidad: 2, origen: 'promocion', motivo: 'Cumpleaños' }));
  cierto(r.numeros.length === 2);
  const parts = datos(await A('sorteos.participantes', { id: sorteo.id }));
  const todos = parts.flatMap((p) => p.boletos.map((b) => b.numero));
  cierto(new Set(todos).size === todos.length && todos.length === 6, 'boletos: ' + todos.length);
});
await prueba('cancelar boleto con reintegro de puntos', async () => {
  const v = datos(await A('clientes.ver', { id: cliA.id }));
  const b = v.boletos.find((x) => x.origen === 'canje');
  const r = datos(await A('boletos.cancelar', { id: b.id, reintegrar: true, motivo: 'Solicitud de la clienta' }));
  cierto(r.reintegro === 50, 'reintegro ' + r.reintegro);
});
let rifa;
await prueba('rifa: elegir números exactos y evitar ocupados', async () => {
  rifa = datos(await A('sorteos.guardar', { titulo: 'Rifa de 50', premios: ['Licuadora'], totalBoletos: 50, costoPuntos: 10, canjeModo: 'aprobacion', boletosCompraMonto: 100, boletosCompraCantidad: 1, fechaSorteo: new Date(Date.now() + 3600e3).toISOString() }));
  datos(await A('sorteos.estado', { id: rifa.id, estado: 'publicado' }));
  const r = datos(await A('boletos.asignar', { sorteoId: rifa.id, clienteId: cliB.id, numeros: ['05', 7], origen: 'manual', motivo: 'Venta de boleto' }));
  cierto(r.numeros.join() === '05,07', 'números asignados: ' + r.numeros);
  falla(await A('boletos.asignar', { sorteoId: rifa.id, clienteId: cliA.id, numeros: ['07'] }), /07 ya está ocupado/);
  falla(await A('boletos.asignar', { sorteoId: rifa.id, clienteId: cliA.id, numeros: [51] }), /no existe/);
});
await prueba('tablero: el panel ve dueñas; el portal solo números libres/ocupados', async () => {
  const ta = datos(await A('sorteos.tablero', { id: rifa.id }));
  cierto(ta.total === 50 && ta.ocupados.some((o) => o.n === 5 && o.nombre === cliB.nombre), 'tablero del panel');
  const raw = await get({ accion: 'tablero', t: cliA.token, s: rifa.id });
  const tp = datos(raw);
  cierto(tp.ocupados.includes(5) && tp.ocupados.includes(7) && tp.mios.length === 0, 'tablero del portal');
  cierto(!JSON.stringify(raw).includes(cliB.nombre) && !JSON.stringify(raw).includes(cliB.id), 'el portal expone a otra clienta');
  falla(await get({ accion: 'tablero', t: 'f'.repeat(40), s: rifa.id }), /no es válido/);
});
await prueba('mismo número pedido a la vez: solo una solicitud lo obtiene', async () => {
  const rs = await Promise.all([1, 2, 3, 4].map(() => post('portal.canje', { t: cliA.token, sorteoId: rifa.id, numeros: ['10'] }, null, op())));
  const buenas = rs.filter((x) => x.ok);
  cierto(buenas.length === 1 && buenas[0].datos.pendiente, 'solicitudes aceptadas: ' + buenas.length);
  cierto(rs.filter((x) => !x.ok).every((x) => /10 ya está ocupado/.test(x.error)), 'errores: ' + rs.filter((x) => !x.ok).map((x) => x.error));
  const tp = datos(await get({ accion: 'tablero', t: cliA.token, s: rifa.id }));
  cierto(tp.mios.includes(10), 'el número apartado no aparece como suyo');
  falla(await A('boletos.asignar', { sorteoId: rifa.id, clienteId: cliB.id, numeros: ['10'] }), /ocupado/);
  const pend = datos(await A('canjes.listar', { estado: 'pendiente' })).find((x) => x.sorteoId === rifa.id);
  cierto(pend && pend.numeros.join() === '10', 'la solicitud no guardó el número');
  const ap = datos(await A('canjes.resolver', { id: pend.id, aprobar: true }));
  cierto(ap.numeros.join() === '10', 'aprobado con otro número: ' + ap.numeros);
});
await prueba('liberar un número lo deja disponible otra vez', async () => {
  const ta = datos(await A('sorteos.tablero', { id: rifa.id }));
  const b7 = ta.ocupados.find((o) => o.n === 7);
  datos(await A('boletos.cancelar', { id: b7.boletoId, motivo: 'Cambio de número' }));
  const r = datos(await A('boletos.asignar', { sorteoId: rifa.id, clienteId: cliA.id, numeros: ['07'], origen: 'promocion' }));
  cierto(r.numeros.join() === '07', 'no se reasignó el 07');
});
await prueba('compra con números elegidos (y validación antes de guardar)', async () => {
  const antes = datos(await A('compras.listar', { clienteId: cliB.id })).total;
  falla(await post('compras.registrar', { clienteId: cliB.id, items: [{ nombre: 'Mantel', cantidad: 1, precio: 150 }], numeros: { [rifa.id]: ['05'] } }, S, op()), /ocupado/);
  falla(await post('compras.registrar', { clienteId: cliB.id, items: [{ nombre: 'Mantel', cantidad: 1, precio: 150 }], numeros: { [rifa.id]: ['20', '21'] } }, S, op()), /exactamente 1/);
  cierto(datos(await A('compras.listar', { clienteId: cliB.id })).total === antes, 'una compra rechazada se guardó');
  const r = datos(await post('compras.registrar', { clienteId: cliB.id, items: [{ nombre: 'Mantel', cantidad: 1, precio: 150 }], numeros: { [rifa.id]: ['20'] } }, S, op()));
  cierto(r.boletos.includes('20'), 'boletos de la compra: ' + r.boletos);
  const tp = datos(await get({ accion: 'tablero', t: cliB.token, s: rifa.id }));
  cierto([5, 20].every((n) => tp.mios.includes(n)), 'mios de cliB: ' + tp.mios);
});
await prueba('promoción para todos y anuncio por segmento', async () => {
  promo = datos(await A('promociones.guardar', { titulo: '2x1 en sartenes', descripcion: 'Solo esta semana', productos: [prod.id], puntosExtra: 15, estado: 'publicado', fotoId: foto.id, fin: new Date(Date.now() + 86400e3).toISOString() }));
  anuncio = datos(await A('anuncios.guardar', { titulo: 'Clientes VIP', texto: 'Preventa exclusiva', prioridad: 'alta', estado: 'publicado', publico: 'segmentos', segmentos: ['VIP'] }));
  datos(await A('anuncios.guardar', { titulo: 'Aviso futuro', texto: 'Programado', estado: 'programado', publicarEn: new Date(Date.now() + 86400e3).toISOString() }));
});
let cliC;
await prueba('portales: cuentas antiguas y nuevas ven el feed; segmentos respetados', async () => {
  cliC = datos(await A('clientes.guardar', { nombre: 'Carla Nueva', telefono: '2285556666' }));
  const a = datos(await get({ accion: 'portal', t: cliA.token })), b = datos(await get({ accion: 'portal', t: cliB.token })), c = datos(await get({ accion: 'portal', t: cliC.token }));
  for (const p of [a, b, c]) cierto(p.promociones.some((x) => x.id === promo.id), 'falta la promoción');
  cierto(a.anuncios.some((x) => x.id === anuncio.id) && !b.anuncios.some((x) => x.id === anuncio.id), 'segmento VIP');
  cierto(!a.anuncios.some((x) => x.titulo === 'Aviso futuro'), 'se mostró un anuncio programado');
  cierto(a.productos.some((x) => x.id === prod.id) && !a.productos.some((x) => x.id === prod2.id), 'productos: borrador visible o publicado ausente');
  cierto(c.compras.length === 0 && c.boletos.length === 0 && c.puntos.saldo === 0, 'el cliente nuevo ve datos ajenos');
  // B: 2 boletos del sorteo principal + 05, 07 (liberado) y 20 de la rifa; 1 compra con número elegido.
  cierto(b.compras.length === 1 && b.boletos.length === 5, 'datos de B: ' + [b.compras.length, b.boletos.length]);
  cierto(a.cliente.foto && a.cliente.foto.startsWith('data:'), 'avatar privado de A');
  cierto(!JSON.stringify(b).includes(cliA.token) && !JSON.stringify(b).includes('Ana López'), 'B ve datos de A');
});
await prueba('anuncios leídos se registran', async () => { datos(await post('portal.leido', { t: cliA.token, anuncios: [anuncio.id] })); const a = datos(await get({ accion: 'portal', t: cliA.token })); cierto(a.anuncios.find((x) => x.id === anuncio.id).leido); });
await prueba('token alterado o adivinado no abre ninguna cuenta', async () => {
  falla(await get({ accion: 'portal', t: cliA.token.slice(0, -1) + (cliA.token.endsWith('0') ? '1' : '0') }), /no es válido/);
  falla(await get({ accion: 'portal', t: '1' }), /no es válido/);
  falla(await get({ accion: 'portal', t: cliA.alias }), /no es válido/);
});
await prueba('desactivar y reactivar acceso de un cliente', async () => {
  datos(await A('clientes.enlace', { id: cliB.id, op: 'desactivar' }));
  falla(await get({ accion: 'portal', t: cliB.token }), /desactivado/);
  datos(await A('clientes.enlace', { id: cliB.id, op: 'activar' }));
  datos(await get({ accion: 'portal', t: cliB.token }));
});
await prueba('actividad con puntos y participación única', async () => {
  const act = datos(await A('actividades.guardar', { titulo: 'Taller de cocina', descripcion: 'Sábado 10 am', puntos: 30, estado: 'publicado', cupo: 10 }));
  const r = datos(await A('actividades.participar', { actividadId: act.id, clienteId: cliC.id }));
  cierto(r.saldo.saldo === 30);
  falla(await A('actividades.participar', { actividadId: act.id, clienteId: cliC.id }), /ya está registrada/);
});
await prueba('sorteo oficial en el servidor (no antes de la fecha, una sola vez)', async () => {
  await new Promise((r) => setTimeout(r, 4200));
  const r = datos(await A('sorteos.realizar', { id: sorteo.id }));
  cierto(r.resultado.ganadores.length === 2 && r.resultado.ganadores[0].numero !== r.resultado.ganadores[1].numero, 'ganadores');
  const r2 = datos(await A('sorteos.realizar', { id: sorteo.id }));
  cierto(r2.yaRealizado && r2.resultado.ganadores[0].numero === r.resultado.ganadores[0].numero, 'se repitió el sorteo');
  falla(await A('sorteos.guardar', { id: sorteo.id, titulo: 'x', premios: ['x'], totalBoletos: 10, fechaSorteo: new Date().toISOString() }), /resultado oficial/);
});
await prueba('cancelar compra: movimientos compensatorios y auditoría', async () => {
  const r = datos(await A('compras.cancelar', { id: compra1.id, motivo: 'Devolución' }));
  cierto(r.puntosRevertidos === 198, 'revertidos ' + r.puntosRevertidos);
  const mov = datos(await A('puntos.movimientos', { clienteId: cliA.id }));
  cierto(mov.filas.some((m) => m.tipo === 'reverso' && m.puntos === -198) && mov.filas.some((m) => m.tipo === 'compra'), 'faltan movimientos');
  const aud = datos(await A('auditoria', {}));
  cierto(aud.filas.some((a) => a.accion === 'cancelar-compra'), 'sin auditoría');
});
await prueba('eliminar foto en uso pide confirmación', async () => { const r = datos(await A('fotos.estado', { id: foto.id, estado: 'eliminada' })); cierto(r.advertencia && r.usos.length >= 1); });
await prueba('eliminar producto con compras: desaparece y la compra conserva su nombre', async () => {
  datos(await A('productos.eliminar', { id: prod.id }));
  const todos = datos(await A('productos.listar', { estado: 'todos', lim: 100 })).filas;
  cierto(!todos.some((x) => x.id === prod.id), 'sigue en el catálogo');
  const v = datos(await A('clientes.ver', { id: cliA.id }));
  cierto(v.compras.some((c) => c.lineas.some((l) => l.nombre === prod.nombre)), 'la compra perdió el producto');
});
await prueba('reportes con filtro de fechas', async () => {
  const r = datos(await A('reportes', { desde: new Date(Date.now() - 86400e3).toISOString(), hasta: new Date(Date.now() + 86400e3).toISOString() }));
  cierto(r.clientesNuevos === 3 && r.puntosCanjeados === 160, JSON.stringify([r.clientesNuevos, r.puntosCanjeados]));
});
await prueba('empleado con permisos limitados', async () => {
  const clave = 'Empleado-' + crypto.randomBytes(4).toString('hex');
  datos(await A('usuarios.guardar', { usuario: 'lupita', nombre: 'Lupita', clave, permisos: ['clientes', 'compras', 'ajustes'] }));
  const s = datos(await post('acceso.login', { usuario: 'lupita', clave })).sesion;
  datos(await post('clientes.listar', {}, s));
  falla(await post('reportes', {}, s), /permiso/);
  falla(await post('ajustes.guardar', { negocio: 'X' }, s, op()), /permiso/);
});
await prueba('cambio de contraseña y cierre de sesión', async () => {
  const nueva = CLAVE + '-2';
  datos(await A('cuenta.clave', { actual: CLAVE, nueva }));
  datos(await A('sesion.cerrar', {}));
  falla(await post('resumen', {}, S), /sesión/);
});
await prueba('recuperación controlada con código de la hoja', async () => {
  datos(await post('acceso.recuperar'));
  const cod = await (await fetch(BASE + '/__sim/codigo')).text();
  const r = datos(await post('acceso.confirmarRecuperacion', { codigo: cod, clave: CLAVE + '-3' }));
  S = r.sesion;
  datos(await post('resumen', {}, S));
});
await prueba('respaldo manual en Drive', async () => { datos(await A('respaldos.crear', {})); cierto(datos(await A('respaldos.listar', {})).length >= 1); });
await prueba('inicio (resumen) responde', async () => { const r = datos(await post('resumen', {}, S)); cierto(r.clientes === 3, 'clientes ' + r.clientes); });

await prueba('control de Mari: sumar y quitar puntos sin dejar saldo negativo', async () => {
  const d = datos(await A('clientes.guardar', { nombre: 'Dora Prueba', telefono: '2289990001' }));
  datos(await A('puntos.ajuste', { clienteId: d.id, puntos: 80, tipo: 'bono', concepto: 'Regalo' }));
  falla(await A('puntos.ajuste', { clienteId: d.id, puntos: -81, concepto: 'Corrección' }), /como máximo 80/);
  const r = datos(await A('puntos.ajuste', { clienteId: d.id, puntos: -30, concepto: 'Corrección' }));
  cierto(r.saldo.saldo === 50, 'saldo ' + r.saldo.saldo);
  falla(await A('puntos.ajuste', { clienteId: d.id, puntos: 0, concepto: 'x' }), /cero/);
});
await prueba('eliminar cliente libera sus números y rechaza sus solicitudes', async () => {
  const e = datos(await A('clientes.guardar', { nombre: 'Elsa Prueba', telefono: '2289990002' }));
  datos(await A('boletos.asignar', { sorteoId: rifa.id, clienteId: e.id, numeros: ['40', '41'], origen: 'promocion' }));
  datos(await A('puntos.ajuste', { clienteId: e.id, puntos: 10, concepto: 'Para canje' }));
  datos(await post('portal.canje', { t: e.token, sorteoId: rifa.id, numeros: ['42'] }, null, op()));
  const x = datos(await A('clientes.eliminar', { id: e.id }));
  cierto(x.archivado && x.liberados === 2, 'liberados ' + x.liberados);
  const ta = datos(await A('sorteos.tablero', { id: rifa.id }));
  cierto(![40, 41].some((n) => ta.ocupados.some((o) => o.n === n)) && !(ta.apartados || []).some((o) => (o.n || o) === 42), 'los números siguen ocupados');
  cierto(!datos(await A('canjes.listar', { estado: 'pendiente' })).some((c) => c.clienteId === e.id), 'solicitud pendiente sin rechazar');
  falla(await get({ accion: 'portal', t: e.token }), /enlace|acceso/i);
  const lc = datos(await A('clientes.listar', {})); const arr = Array.isArray(lc) ? lc : Object.values(lc).find(Array.isArray);
  cierto(arr && !arr.some((c) => c.id === e.id), 'sigue en la lista');
});

await prueba('eliminar sorteo: sale de listas y portal, devuelve puntos', async () => {
  const f = datos(await A('clientes.guardar', { nombre: 'Fina Prueba', telefono: '2289990003' }));
  datos(await A('puntos.ajuste', { clienteId: f.id, puntos: 30, concepto: 'Para canje' }));
  const s2 = datos(await A('sorteos.guardar', { titulo: 'Rifa a borrar', premios: ['Taza'], totalBoletos: 20, costoPuntos: 10, canjeModo: 'directo', fechaSorteo: new Date(Date.now() + 3600e3).toISOString() }));
  datos(await A('sorteos.estado', { id: s2.id, estado: 'publicado' }));
  datos(await A('canjes.crear', { clienteId: f.id, sorteoId: s2.id, numeros: ['01', '02'] }));
  cierto(datos(await get({ accion: 'portal', t: f.token })).puntos.saldo === 10, 'canje no cobró');
  const r = datos(await A('sorteos.eliminar', { id: s2.id }));
  cierto(r.boletosCancelados === 2 && r.puntosReintegrados === 20, JSON.stringify(r));
  cierto(!datos(await A('sorteos.listar', {})).some((x) => x.id === s2.id), 'sigue en la lista');
  const pf = datos(await get({ accion: 'portal', t: f.token }));
  cierto(!pf.sorteos.some((x) => x.id === s2.id) && !pf.boletos.length && pf.puntos.saldo === 30, 'portal: ' + JSON.stringify([pf.sorteos.length, pf.boletos.length, pf.puntos.saldo]));
  const fin = datos(await A('sorteos.listar', {})).find((x) => x.resultado);
  datos(await A('sorteos.eliminar', { id: fin.id }));
  cierto(!datos(await A('sorteos.listar', {})).some((x) => x.id === fin.id), 'sorteo realizado sigue en la lista');
});
await prueba('eliminar compra: quita puntos y boletos y sale de listas', async () => {
  const g = datos(await A('clientes.guardar', { nombre: 'Gaby Prueba', telefono: '2289990004' }));
  const c = datos(await post('compras.registrar', { clienteId: g.id, items: [{ nombre: 'Vaso', cantidad: 1, precio: 300 }] }, S, op())).compra;
  cierto(c.puntos > 0, 'la compra no dio puntos');
  const r = datos(await A('compras.eliminar', { id: c.id, motivo: 'Error de captura' }));
  cierto(r.puntosRevertidos === c.puntos, 'revertidos ' + r.puntosRevertidos);
  const v = datos(await A('clientes.ver', { id: g.id }));
  cierto(!v.compras.length && v.cliente.saldo === 0, 'cliente: ' + JSON.stringify([v.compras.length, v.cliente.saldo]));
  cierto(!datos(await A('compras.listar', { clienteId: g.id })).total, 'sigue en compras');
  cierto(!datos(await get({ accion: 'portal', t: g.token })).compras.length, 'sigue en el portal');
});
await prueba('eliminar empleado: ya no entra y sale de la lista; la administradora no se elimina', async () => {
  const us = datos(await A('usuarios.listar', {}));
  const lupita = us.find((u) => u.usuario === 'lupita'), admin = us.find((u) => u.rol === 'admin');
  datos(await A('usuarios.eliminar', { id: lupita.id }));
  cierto(!datos(await A('usuarios.listar', {})).some((u) => u.id === lupita.id), 'sigue en la lista');
  falla(await post('acceso.login', { usuario: 'lupita', clave: 'cualquier-cosa-123' }));
  falla(await A('usuarios.eliminar', { id: admin.id }), /no se puede eliminar/);
});

console.log(`\n${ok} pruebas correctas, ${fallos} con error.`);
process.exit(fallos ? 1 : 0);
