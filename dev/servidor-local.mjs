// Servidor de pruebas local de WhatsHome.
// Ejecuta el MISMO código de apps-script/ dentro de Node con imitaciones de Sheets, Drive,
// Cache, Lock y Properties, y sirve el sitio con config apuntando a este servidor.
//   node dev/servidor-local.mjs            (puerto 8791; datos en dev/.sim)
//   node dev/servidor-local.mjs --limpio   (borra los datos simulados antes de iniciar)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUERTO = Number(process.env.PORT || 8821);
const BASE = `http://localhost:${PUERTO}`;
const DIR_SIM = path.join(RAIZ, 'dev', '.sim');
if (process.argv.includes('--limpio')) fs.rmSync(DIR_SIM, { recursive: true, force: true });
fs.mkdirSync(path.join(DIR_SIM, 'blobs'), { recursive: true });

const ARCH = path.join(DIR_SIM, 'estado.json');
let E = { props: {}, drive: {}, sheets: {} };
if (fs.existsSync(ARCH)) E = JSON.parse(fs.readFileSync(ARCH, 'utf8'));
const guardar = () => fs.writeFileSync(ARCH, JSON.stringify(E));
const cache = new Map();
const nuevoId = () => crypto.randomBytes(20).toString('base64url').replace(/[^a-zA-Z0-9]/g, 'x').slice(0, 28);
const blobPath = (id) => path.join(DIR_SIM, 'blobs', id);
const toBuf = (d) => Buffer.isBuffer(d) ? d : Array.isArray(d) ? Buffer.from(Int8Array.from(d).buffer) : Buffer.from(String(d ?? ''), 'utf8');
const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };

class Blob {
  constructor(data, mime, name) { this.buf = toBuf(data); this.mime = mime || 'application/octet-stream'; this.name = name || 'blob'; }
  getBytes() { return [...new Int8Array(this.buf.buffer, this.buf.byteOffset, this.buf.length)]; }
  getContentType() { return this.mime; } getName() { return this.name; }
}
// ------------------------------------------------------------------ Drive
if (!E.drive.root) E.drive.root = { id: 'root', name: 'Mi unidad', folder: true, parents: [] };
const nodo = (id) => { const n = E.drive[id]; if (!n) throw new Error('No item with the given ID could be found'); return n; };
function Folder(id) {
  const n = () => nodo(id);
  return {
    getId: () => id, getName: () => n().name, getUrl: () => `https://drive.google.com/drive/folders/${id}`, isTrashed: () => !!n().trashed,
    createFolder: (name) => { const nid = nuevoId(); E.drive[nid] = { id: nid, name, folder: true, parents: [id] }; return Folder(nid); },
    createFile: (blob) => { const nid = nuevoId(); E.drive[nid] = { id: nid, name: blob.getName(), mime: blob.getContentType(), parents: [id], size: blob.buf.length, creado: new Date().toISOString() }; fs.writeFileSync(blobPath(nid), blob.buf); return File(nid); },
    getFoldersByName: (name) => iter(Object.values(E.drive).filter((x) => x.folder && !x.trashed && x.parents.includes(id) && x.name === name).map((x) => Folder(x.id))),
    getFiles: () => iter(Object.values(E.drive).filter((x) => !x.folder && !x.trashed && x.parents.includes(id)).map((x) => File(x.id)))
  };
}
function File(id) {
  const n = () => nodo(id);
  return {
    getId: () => id, getName: () => n().name, getUrl: () => `https://drive.google.com/file/d/${id}/view`, isTrashed: () => !!n().trashed,
    setTrashed: (v) => { n().trashed = !!v; }, getBlob: () => new Blob(fs.readFileSync(blobPath(id)), n().mime, n().name),
    setSharing: (a) => { n().sharing = a; }, getDateCreated: () => new Date(n().creado || Date.now()),
    makeCopy: (name, folder) => { const nid = nuevoId(); E.drive[nid] = { ...JSON.parse(JSON.stringify(n())), id: nid, name, parents: [folder.getId()], creado: new Date().toISOString() }; if (E.sheets[id]) E.sheets[nid] = JSON.parse(JSON.stringify(E.sheets[id])); return File(nid); }
  };
}
const DriveApp = {
  Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
  getRootFolder: () => Folder('root'),
  getFolderById: (id) => { if (!nodo(id).folder) throw new Error('no es carpeta'); return Folder(id); },
  getFileById: (id) => { if (nodo(id).folder) throw new Error('es carpeta'); return File(id); }
};
// ------------------------------------------------------------------ Sheets
function Sheet(ssId, nombre) {
  const sh = () => E.sheets[ssId].tabs.find((t) => t.name === nombre);
  const rango = (r, c, nr = 1, nc = 1) => {
    for (const [n, v] of [["fila", r], ["columna", c], ["filas", nr], ["columnas", nc]]) if (!Number.isInteger(v) || v < 1) throw new Error(`Los parámetros (${r},${c}) no coinciden con la firma del método getRange (${n} inválido)`);
    const api = {
      setValues: (vals) => { const rows = sh().rows; for (let i = 0; i < nr; i++) { rows[r - 1 + i] = rows[r - 1 + i] || []; for (let j = 0; j < nc; j++) rows[r - 1 + i][c - 1 + j] = vals[i][j]; } return api; },
      setValue: (v) => api.setValues([[v]]),
      getValues: () => { const rows = sh().rows; const out = []; for (let i = 0; i < nr; i++) { const row = rows[r - 1 + i] || []; const o = []; for (let j = 0; j < nc; j++) o.push(row[c - 1 + j] ?? ''); out.push(o); } return out; },
      getValue: () => api.getValues()[0][0],
      setFontWeight: () => api, setBackground: () => api, setFontColor: () => api, setNumberFormat: () => api,
      createTextFinder: (t) => ({ matchEntireCell: () => ({ findNext: () => { const rows = sh().rows; for (let i = 0; i < nr; i++) { const row = rows[r - 1 + i] || []; for (let j = 0; j < nc; j++) if (String(row[c - 1 + j] ?? '') === String(t)) return { getRow: () => r + i }; } return null; } }) })
    };
    return api;
  };
  return {
    getRange: rango, setFrozenRows: () => {}, getMaxRows: () => 1000, getLastColumn: () => sh().rows.reduce((m, r) => Math.max(m, (r || []).length), 0), clear: () => { sh().rows = []; },
    getLastRow: () => { const rows = sh().rows; let n = rows.length; while (n > 0 && (!rows[n - 1] || rows[n - 1].every((v) => v === '' || v == null))) n--; return n; },
    deleteRow: (n) => { sh().rows.splice(n - 1, 1); }
  };
}
function Spreadsheet(id) {
  return {
    getId: () => id, getUrl: () => `https://docs.google.com/spreadsheets/d/${id}/edit`,
    getSheetByName: (n) => (E.sheets[id].tabs.some((t) => t.name === n) ? Sheet(id, n) : null),
    insertSheet: (n) => { E.sheets[id].tabs.push({ name: n, rows: [] }); return Sheet(id, n); }
  };
}
const ID_HOJA = '1CkEAFgM_OtottQPVmnK0isMeMuLdrhhmXxdcbaeU1EY';
if (!E.sheets[ID_HOJA]) { E.sheets[ID_HOJA] = { name: 'WhatsHome Rifas - Base de datos', tabs: [{ name: 'Config', rows: [['Key', 'Value']] }] }; E.drive[ID_HOJA] = { id: ID_HOJA, name: 'WhatsHome Rifas - Base de datos', parents: ['root'] }; }
const SpreadsheetApp = { openById: (id) => { if (!E.sheets[id]) throw new Error('hoja no existe'); return Spreadsheet(id); } };
// ------------------------------------------------------------------ utilidades
const partes = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(d)).map((p) => [p.type, p.value]));
const Utilities = {
  DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
  getUuid: () => crypto.randomUUID(),
  computeDigest: (alg, s) => [...new Int8Array(crypto.createHash('sha256').update(String(s), 'utf8').digest())],
  computeHmacSha256Signature: (v, k) => [...new Int8Array(crypto.createHmac('sha256', String(k)).update(String(v), 'utf8').digest())],
  base64Decode: (s) => [...new Int8Array(Buffer.from(String(s), 'base64'))],
  base64Encode: (b) => toBuf(b).toString('base64'),
  newBlob: (d, m, n) => new Blob(d, m, n),
  formatDate: (d, tz, f) => { const p = partes(d); return f.replace('yyyy', p.year).replace('yy', p.year.slice(2)).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second); }
};
const cacheApi = {
  get: (k) => { const v = cache.get(k); if (!v || v.exp < Date.now()) return null; return v.v; },
  put: (k, v, s = 600) => { if (String(v).length > 100000) throw new Error('Argument too large'); cache.set(k, { v: String(v), exp: Date.now() + s * 1000 }); },
  putAll: (o, s) => Object.entries(o).forEach(([k, v]) => cacheApi.put(k, v, s)),
  getAll: (ks) => Object.fromEntries(ks.map((k) => [k, cacheApi.get(k)]).filter(([, v]) => v != null)),
  remove: (k) => cache.delete(k)
};
const ctx = vm.createContext({
  console, JSON, Math, Date, Number, String, Object, Array, RegExp, Error, isFinite, isNaN, parseInt, Infinity,
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in E.props ? E.props[k] : null), setProperty: (k, v) => { E.props[k] = String(v); }, deleteProperty: (k) => { delete E.props[k]; }, getProperties: () => ({ ...E.props }) }) },
  CacheService: { getScriptCache: () => cacheApi },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ contenido: s, setMimeType() { return this; } }) },
  DriveApp, SpreadsheetApp, Utilities
});
for (const f of ['Base.js', 'Acceso.js', 'Negocio.js', 'Api.js']) vm.runInContext(fs.readFileSync(path.join(RAIZ, 'apps-script', f), 'utf8'), ctx, { filename: f });
ctx.autorizar(); guardar();

// ------------------------------------------------------------------ HTTP
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.txt': 'text/plain' };
const cuerpo = (req) => new Promise((ok) => { const ch = []; req.on('data', (c) => ch.push(c)); req.on('end', () => ok(Buffer.concat(ch))); });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  try {
    if (url.pathname === '/exec') {
      await espera(Number(process.env.LATENCIA || 80));
      const out = req.method === 'POST' ? ctx.doPost({ postData: { contents: (await cuerpo(req)).toString('utf8') } }) : ctx.doGet({ parameter: Object.fromEntries(url.searchParams) });
      guardar();
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      return res.end(out.contenido);
    }
    if (url.pathname === '/__sim/hoja') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(E.sheets[ID_HOJA].tabs.map((t) => ({ name: t.name, rows: t.rows.length })))); }
    if (url.pathname === '/__sim/codigo') { const t = E.sheets[ID_HOJA].tabs.find((x) => x.name === 'Instalacion'); res.writeHead(200); return res.end(t && t.rows[0] ? String(t.rows[0][1]) : ''); }
    if (url.pathname.startsWith('/__drive/')) {
      const id = url.pathname.split('/')[2], n = E.drive[id];
      if (!n || n.trashed || n.sharing !== 'ANYONE_WITH_LINK') { res.writeHead(404); return res.end('no público'); }
      res.writeHead(200, { 'Content-Type': n.mime, 'Cache-Control': 'max-age=3600' });
      return fs.createReadStream(blobPath(id)).pipe(res);
    }
    if (url.pathname === '/js/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(`window.WH_CONFIG = { API: '${BASE}/exec', IMG: '${BASE}/__drive/{id}', LOCAL: true };`); }
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const archivo = path.join(RAIZ, rel);
    if (!archivo.startsWith(RAIZ) || rel.includes('/dev/') || rel.includes('/apps-script/') || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(archivo)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(archivo).pipe(res);
  } catch (e) { console.error(e); res.writeHead(500); res.end(String(e && e.message)); }
}).listen(PUERTO, () => console.log(`WhatsHome local en ${BASE}`));
