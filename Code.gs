/**
 * WhatsHome – Sistema de Rifas
 * Google Apps Script web app bound to the raffle's Google Sheet.
 * Read actions use JSONP for the GitHub Pages frontend; writes use POST.
 */
const WH = {
  SHEETS: { config: "Config", participants: "Participants", tickets: "Tickets", draws: "Draws", operations: "Operations" },
  PROPERTY_ADMIN_KEY: "WHATS_HOME_ADMIN_KEY",
  MAX_TICKETS: 100000,
  TIMEZONE: "America/Mexico_City"
};

/** Add an initialization menu when the spreadsheet is opened. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu("WhatsHome Rifas").addItem("Preparar / revisar sistema", "setupWhatsHome").addToUi();
}

/** Create the storage tabs and ask the owner to set the private admin key. */
function setupWhatsHome() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(WH.TIMEZONE);
  const specs = [
    [WH.SHEETS.config, ["Key", "Value"], [["title", "El siguiente capítulo puede ser tuyo"], ["description", "Participa por premios que transforman espacios y abren nuevas posibilidades. Asegura tus boletos para la primera rifa WhatsHome."], ["price", "150"], ["currency", "MXN"], ["totalTickets", "500"], ["drawAt", ""], ["status", "Cerrada"]]],
    [WH.SHEETS.participants, ["ParticipantID", "Name", "Email", "Phone", "Quantity", "Token", "CreatedAt"], []],
    [WH.SHEETS.tickets, ["TicketNumber", "ParticipantID", "Token", "Status", "CreatedAt"], []],
    [WH.SHEETS.draws, ["DrawID", "TicketNumber", "ParticipantID", "ParticipantName", "DrawnAt", "Method", "AuditEventID"], []],
    [WH.SHEETS.operations, ["EventID", "Ready", "OK", "Message", "DataJSON", "CreatedAt"], []]
  ];
  specs.forEach(([name, headers, defaults]) => {
    let sheet = ss.getSheetByName(name);
    if (!sheet) sheet = ss.insertSheet(name);
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      if (defaults.length) sheet.getRange(2, 1, defaults.length, 2).setValues(defaults);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#171717").setFontColor("#ffffff");
      sheet.autoResizeColumns(1, headers.length);
    }
  });
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty(WH.PROPERTY_ADMIN_KEY)) {
    const ui = SpreadsheetApp.getUi();
    const answer = ui.prompt("Clave privada de administración", "Crea una frase secreta larga (12 caracteres o más). La necesitarás para entrar al panel privado de WhatsHome.", ui.ButtonSet.OK_CANCEL);
    if (answer.getSelectedButton() === ui.Button.OK) {
      const key = answer.getResponseText().trim();
      if (key.length < 12) throw new Error("La clave debe tener al menos 12 caracteres. Vuelve a ejecutar Preparar / revisar sistema.");
      props.setProperty(WH.PROPERTY_ADMIN_KEY, key);
      ui.alert("Sistema preparado", "Las hojas están listas y la clave administrativa quedó guardada en las propiedades privadas del script.", ui.ButtonSet.OK);
    }
  } else {
    SpreadsheetApp.getUi().alert("WhatsHome está listo", "Las hojas de datos ya están preparadas. La clave administrativa se conserva en las propiedades privadas del script.", SpreadsheetApp.getUi().ButtonSet.OK);
  }
}

/** Public read endpoints and operation-result polling (JSONP). */
function doGet(e) {
  const p = (e && e.parameter) || {};
  const action = p.action || "bootstrap";
  let result;
  try {
    if (action === "bootstrap") result = publicBootstrap_();
    else if (action === "participant") result = publicParticipant_(String(p.token || ""));
    else if (action === "operation") result = getOperation_(String(p.id || ""));
    else result = { ok: false, message: "Acción desconocida." };
  } catch (error) {
    result = { ok: false, message: safeMessage_(error) };
  }
  const json = JSON.stringify(result);
  const callback = String(p.callback || "");
  if (callback) {
    if (!/^[A-Za-z_$][\w$]{0,100}$/.test(callback)) return ContentService.createTextOutput("invalid callback").setMimeType(ContentService.MimeType.TEXT);
    const safeJson = json.replace(/[<>&\u2028\u2029]/g, character => ({ "<": "\\u003c", ">": "\\u003e", "&": "\\u0026", "\u2028": "\\u2028", "\u2029": "\\u2029" }[character]));
    return ContentService.createTextOutput(callback + "(" + safeJson + ");").setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

/** Mutations are POSTed as text/plain, avoiding browser CORS preflight. */
function doPost(e) {
  let request, id;
  try {
    request = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    id = String(request.eventId || "");
    if (!/^[\w-]{16,100}$/.test(id)) throw new Error("Identificador de solicitud inválido.");
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const existing = findOperation_(id);
      if (existing) return jsonOutput_({ ok: true, duplicate: true });
      const result = dispatchPost_(request);
      saveOperation_(id, true, true, "", result);
      return jsonOutput_({ ok: true });
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    if (id) {
      try { saveOperation_(id, true, false, safeMessage_(error), null); } catch (ignored) { /* polling will report timeout */ }
    }
    return jsonOutput_({ ok: false, message: safeMessage_(error) });
  }
}

function dispatchPost_(request) {
  switch (String(request.action || "")) {
    case "register": return registerParticipant_(request.participant || {});
    case "adminData": requireAdmin_(request.adminKey); return adminData_();
    case "updateConfig": requireAdmin_(request.adminKey); return updateConfig_(request.config || {});
    case "draw": requireAdmin_(request.adminKey); return conductDraw_(request.eventId);
    default: throw new Error("Acción desconocida.");
  }
}

function registerParticipant_(input) {
  const config = readConfig_();
  const total = positiveInt_(config.totalTickets, "El total de boletos no está configurado.", WH.MAX_TICKETS);
  if (config.status !== "Abierta") throw new Error("El registro de la rifa está cerrado.");
  if (!config.drawAt || new Date(config.drawAt).getTime() <= Date.now()) throw new Error("La fecha del sorteo ya llegó o no está configurada; el registro está cerrado.");
  const name = cleanText_(input.name, 100, "Escribe tu nombre completo.");
  const email = cleanText_(input.email, 150, "Escribe un correo válido.").toLowerCase();
  const phone = cleanText_(input.phone, 30, "Escribe tu teléfono.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Escribe un correo electrónico válido.");
  const quantity = positiveInt_(input.quantity, "Elige entre 1 y 10 boletos.", 10);
  const ss = SpreadsheetApp.getActive();
  const ticketSheet = ss.getSheetByName(WH.SHEETS.tickets);
  const last = ticketSheet.getLastRow();
  const rows = last > 1 ? ticketSheet.getRange(2, 1, last - 1, 5).getValues() : [];
  const assigned = new Set(rows.map(row => Number(row[0])).filter(Boolean));
  const available = [];
  for (let n = 1; n <= total; n++) if (!assigned.has(n)) available.push(n);
  if (available.length < quantity) throw new Error("No quedan suficientes boletos disponibles.");
  const picks = [];
  for (let i = 0; i < quantity; i++) {
    const j = i + secureIndex_(available.length - i);
    [available[i], available[j]] = [available[j], available[i]];
    picks.push(available[i]);
  }
  picks.sort((a, b) => a - b);
  const participantId = Utilities.getUuid();
  const token = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
  const now = new Date();
  ss.getSheetByName(WH.SHEETS.participants).appendRow([participantId, name, email, phone, quantity, token, now]);
  ticketSheet.getRange(ticketSheet.getLastRow() + 1, 1, picks.length, 5).setValues(picks.map(number => [number, participantId, token, "Asignado", now]));
  return { name, ticketNumbers: picks.map(n => String(n).padStart(String(total).length, "0")), token };
}

function adminData_() {
  const config = readConfig_();
  const ss = SpreadsheetApp.getActive();
  const participantSheet = ss.getSheetByName(WH.SHEETS.participants);
  const ticketSheet = ss.getSheetByName(WH.SHEETS.tickets);
  const participants = participantSheet.getLastRow() > 1 ? participantSheet.getRange(2, 1, participantSheet.getLastRow() - 1, 7).getValues() : [];
  const tickets = ticketSheet.getLastRow() > 1 ? ticketSheet.getRange(2, 1, ticketSheet.getLastRow() - 1, 5).getValues() : [];
  const byParticipant = new Map();
  tickets.forEach(row => { const key = String(row[1]); if (!byParticipant.has(key)) byParticipant.set(key, []); byParticipant.get(key).push(String(row[0]).padStart(String(config.totalTickets).length, "0")); });
  const latestParticipants = participants.slice(-100).reverse().map(row => ({ name: String(row[1]), email: String(row[2]), ticketNumbers: byParticipant.get(String(row[0])) || [], createdAt: formatDate_(row[6]) }));
  const draws = readDraws_();
  const sold = tickets.filter(row => row[3] === "Asignado").length;
  return { config, ticketsSold: sold, ticketsAvailable: Math.max(0, Number(config.totalTickets) - sold), participants: latestParticipants, draw: draws.length ? publicDraw_(draws[draws.length - 1]) : null };
}

function updateConfig_(input) {
  const current = readConfig_();
  const title = cleanText_(input.title, 90, "Escribe el nombre de la edición.");
  const description = cleanText_(input.description || "", 500, "Descripción inválida.", true);
  const price = positiveNumber_(input.price, "El precio debe ser cero o mayor.");
  const total = positiveInt_(input.totalTickets, "El total debe ser de 1 a 100,000.", WH.MAX_TICKETS);
  const drawDate = new Date(input.drawAt);
  if (!input.drawAt || isNaN(drawDate.getTime())) throw new Error("Configura una fecha y hora válida para el sorteo.");
  const status = input.status === "Abierta" ? "Abierta" : "Cerrada";
  const tickets = SpreadsheetApp.getActive().getSheetByName(WH.SHEETS.tickets);
  const sold = tickets.getLastRow() > 1 ? tickets.getLastRow() - 1 : 0;
  if (total < sold) throw new Error(`Ya hay ${sold} boletos asignados; el total no puede ser menor.`);
  if (readDraws_().length) throw new Error("La rifa ya tiene un resultado oficial y no se puede modificar.");
  writeConfig_({ title, description, price: String(price), currency: "MXN", totalTickets: String(total), drawAt: drawDate.toISOString(), status });
  return readConfig_();
}

function conductDraw_(eventId) {
  if (readDraws_().length) throw new Error("El sorteo oficial ya se realizó.");
  const config = readConfig_();
  if (!config.drawAt || new Date(config.drawAt).getTime() > Date.now()) throw new Error("El sorteo solo se puede realizar cuando llegue la fecha y hora configuradas.");
  const sheet = SpreadsheetApp.getActive().getSheetByName(WH.SHEETS.tickets);
  const last = sheet.getLastRow();
  if (last < 2) throw new Error("No hay boletos registrados para el sorteo.");
  const rows = sheet.getRange(2, 1, last - 1, 5).getValues().filter(row => row[3] === "Asignado");
  if (!rows.length) throw new Error("No hay boletos participantes.");
  const winner = rows[secureIndex_(rows.length)];
  const participants = SpreadsheetApp.getActive().getSheetByName(WH.SHEETS.participants);
  const pLast = participants.getLastRow();
  const participantRows = pLast > 1 ? participants.getRange(2, 1, pLast - 1, 7).getValues() : [];
  const participant = participantRows.find(row => String(row[0]) === String(winner[1]));
  const drawnAt = new Date();
  SpreadsheetApp.getActive().getSheetByName(WH.SHEETS.draws).appendRow([Utilities.getUuid(), winner[0], winner[1], participant ? participant[1] : "", drawnAt, "Utilities.getUuid + rejection sampling", String(eventId || "")]);
  return { ticketNumber: String(winner[0]).padStart(String(config.totalTickets).length, "0"), name: participant ? String(participant[1]) : "", drawnAt: drawnAt.toISOString() };
}

/** Rejection-sampled selection from the random digits in a UUID (no modulo bias). */
function secureIndex_(upperBound) {
  if (!Number.isSafeInteger(upperBound) || upperBound < 1) throw new Error("No hay elementos para seleccionar.");
  const range = 0x10000000; // 28 bits, safely represented by JavaScript numbers.
  const limit = Math.floor(range / upperBound) * upperBound;
  for (let attempt = 0; attempt < 100; attempt++) {
    const uuid = Utilities.getUuid().replace(/-/g, "");
    const digits = uuid.slice(0, 12) + uuid.slice(13, 16) + uuid.slice(17); // omit fixed UUID version and variant bits
    for (let offset = 0; offset + 7 <= digits.length; offset += 7) {
      const value = parseInt(digits.slice(offset, offset + 7), 16);
      if (value < limit) return value % upperBound;
    }
  }
  throw new Error("No se pudo obtener un valor aleatorio; vuelve a intentar el sorteo.");
}

function publicBootstrap_() {
  const config = readConfig_();
  const ticketSheet = SpreadsheetApp.getActive().getSheetByName(WH.SHEETS.tickets);
  const last = ticketSheet.getLastRow();
  const rows = last > 1 ? ticketSheet.getRange(2, 1, last - 1, 4).getValues() : [];
  config.ticketsSold = rows.filter(row => row[3] === "Asignado").length;
  const draws = readDraws_();
  return { ok: true, config, draw: draws.length ? publicDraw_(draws[draws.length - 1]) : null, serverNow: Date.now() };
}

function publicParticipant_(token) {
  if (!/^[a-f0-9]{50,80}$/i.test(token)) return { ok: false, message: "Enlace personal inválido." };
  const ss = SpreadsheetApp.getActive();
  const sheet = ss.getSheetByName(WH.SHEETS.participants);
  const last = sheet.getLastRow();
  if (last < 2) return { ok: false, message: "No encontramos ese enlace personal." };
  const rows = sheet.getRange(2, 1, last - 1, 7).getValues();
  const row = rows.find(item => String(item[5]) === token);
  if (!row) return { ok: false, message: "No encontramos ese enlace personal." };
  const ticketSheet = ss.getSheetByName(WH.SHEETS.tickets);
  const tLast = ticketSheet.getLastRow();
  const tickets = tLast > 1 ? ticketSheet.getRange(2, 1, tLast - 1, 3).getValues().filter(item => String(item[2]) === token).map(item => String(item[0]).padStart(String(readConfig_().totalTickets).length, "0")) : [];
  return { ok: true, participant: { name: String(row[1]), ticketNumbers: tickets } };
}

function publicDraw_(row) { return { ticketNumber: String(row[1]).padStart(String(readConfig_().totalTickets).length, "0"), name: String(row[3] || ""), drawnAt: row[4] instanceof Date ? row[4].toISOString() : String(row[4]) }; }
function readDraws_() { const sheet = SpreadsheetApp.getActive().getSheetByName(WH.SHEETS.draws); return sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 7).getValues() : []; }

function readConfig_() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(WH.SHEETS.config);
  if (!sheet || sheet.getLastRow() < 2) throw new Error("Primero ejecuta Preparar / revisar sistema en la hoja de cálculo.");
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  const config = {}; rows.forEach(row => { if (row[0]) config[String(row[0])] = row[1] instanceof Date ? row[1].toISOString() : String(row[1] ?? ""); });
  return { title: config.title || "Rifa WhatsHome", description: config.description || "", price: config.price || "0", currency: config.currency || "MXN", totalTickets: config.totalTickets || "500", drawAt: config.drawAt || "", status: config.status || "Cerrada" };
}

function writeConfig_(config) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(WH.SHEETS.config);
  const existing = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues() : [];
  const rows = new Map(existing.filter(row => row[0]).map(row => [String(row[0]), row[1]]));
  Object.keys(config).forEach(key => rows.set(key, config[key]));
  const output = [...rows.entries()];
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).clearContent();
  sheet.getRange(2, 1, output.length, 2).setValues(output);
}

function requireAdmin_(provided) {
  const expected = PropertiesService.getScriptProperties().getProperty(WH.PROPERTY_ADMIN_KEY);
  if (!expected) throw new Error("La clave administrativa no está configurada. Ejecuta setupWhatsHome desde la hoja.");
  if (!constantTimeEqual_(String(provided || ""), expected)) throw new Error("Clave de administración incorrecta.");
}
function constantTimeEqual_(a, b) { let diff = a.length ^ b.length; const n = Math.max(a.length, b.length); for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i % (a.length || 1)) || 0) ^ (b.charCodeAt(i % (b.length || 1)) || 0); return diff === 0; }
function saveOperation_(id, ready, ok, message, data) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(WH.SHEETS.operations);
  if (!sheet) throw new Error("No se han preparado las hojas del sistema.");
  sheet.appendRow([id, ready, ok, message, data == null ? "" : JSON.stringify(data), new Date()]);
}
function findOperation_(id) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(WH.SHEETS.operations);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const cell = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
  return cell ? cell.getRow() : null;
}
function getOperation_(id) {
  if (!/^[\w-]{16,100}$/.test(id)) return { ready: false };
  const sheet = SpreadsheetApp.getActive().getSheetByName(WH.SHEETS.operations);
  const rowNumber = findOperation_(id);
  if (!rowNumber) return { ready: false };
  const row = sheet.getRange(rowNumber, 1, 1, 6).getValues()[0];
  let data = null;
  try { data = row[4] ? JSON.parse(String(row[4])) : null; } catch (ignored) { data = null; }
  return { ready: row[1] === true, ok: row[2] === true, message: String(row[3] || ""), data };
}
function positiveInt_(value, message, max) { const number = Number(value); if (!Number.isInteger(number) || number < 1 || number > max) throw new Error(message); return number; }
function positiveNumber_(value, message) { const number = Number(value); if (!Number.isFinite(number) || number < 0 || number > 100000000) throw new Error(message); return number; }
function cleanText_(value, maxLength, message, optional) { const text = String(value ?? "").trim(); if (!optional && !text) throw new Error(message); if (text.length > maxLength) throw new Error(message); return text; }
function formatDate_(value) { return value instanceof Date ? Utilities.formatDate(value, WH.TIMEZONE, "dd/MM/yyyy HH:mm") : String(value || ""); }
function safeMessage_(error) { return error && error.message ? String(error.message).slice(0, 300) : "Ocurrió un error inesperado."; }
function jsonOutput_(value) { return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON); }
