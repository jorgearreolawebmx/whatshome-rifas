/* WhatsHome frontend. Point API_URL at the deployed Apps Script web app. */
const API_URL = "https://script.google.com/macros/s/AKfycbxeE9dKBWncjg1C6abQSRMjzyxPEyuHr4XkN-tQhivRpSGMrm6D6dprBkPxkilAvyKg7w/exec";
const DEMO = !API_URL;
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const state = { config: null, serverOffset: 0, adminKey: "", busy: false };
const demoConfig = { title: "Un nuevo capítulo para tu hogar", description: "Participa por premios que transforman espacios y abren nuevas posibilidades. Asegura tus boletos para la primera rifa WhatsHome.", price: "150", currency: "MXN", totalTickets: "500", drawAt: new Date(Date.now() + 5 * 86400000).toISOString(), status: "Abierta", winner: null, ticketsSold: 0 };

function jsonp(params) {
  if (!API_URL) return Promise.reject(new Error("La API no está configurada."));
  return new Promise((resolve, reject) => {
    const callback = `whCallback_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement("script");
    const timer = setTimeout(() => finish(new Error("El servidor tardó demasiado en responder.")), 12000);
    function finish(error, data) { clearTimeout(timer); delete window[callback]; script.remove(); error ? reject(error) : resolve(data); }
    window[callback] = data => finish(null, data);
    script.onerror = () => finish(new Error("No se pudo conectar con el servidor."));
    const query = new URLSearchParams({ ...params, callback });
    script.src = `${API_URL}?${query}`;
    document.head.appendChild(script);
  });
}

function eventId() { return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`; }
const DEMO_STORAGE_KEY = "whatshome-raffle-demo-v1";
let volatileDemoStore = null;
function demoStore() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_STORAGE_KEY) || "null");
    if (saved?.config && Array.isArray(saved.participants) && Array.isArray(saved.tickets)) { volatileDemoStore = saved; return saved; }
  } catch { if (volatileDemoStore) return volatileDemoStore; }
  if (volatileDemoStore) return volatileDemoStore;
  const initial = { config: { ...demoConfig }, participants: [], tickets: [], draw: null };
  volatileDemoStore = initial;
  try { localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(initial)); } catch { /* the demo still works for this page session */ }
  return initial;
}
function saveDemoStore(store) { volatileDemoStore = store; try { localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(store)); } catch { /* keep the current page usable */ } }
function demoId() { return crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : `${Date.now()}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`; }
function demoAdminData(adminKey) {
  if (adminKey !== "whatsdemo2026") throw new Error("Clave demo incorrecta. Usa la clave indicada debajo del campo.");
  const store = demoStore(), ticketsSold = store.tickets.length;
  return { config: store.config, ticketsSold, ticketsAvailable: Math.max(0, Number(store.config.totalTickets) - ticketsSold), participants: [...store.participants].reverse().map(p => ({ name: p.name, email: p.email, ticketNumbers: p.ticketNumbers, createdAt: p.createdAt })), draw: store.draw };
}
async function demoOperation(payload) {
  await new Promise(resolve => setTimeout(resolve, 250));
  const store = demoStore();
  if (payload.action === "register") {
    const config = store.config, participant = payload.participant || {}, quantity = Number(participant.quantity);
    if (config.status !== "Abierta") throw new Error("El registro de esta rifa está cerrado.");
    if (new Date(config.drawAt).getTime() <= Date.now()) throw new Error("La fecha de la rifa ya pasó; actualiza la fecha desde el panel demo.");
    if (!String(participant.name || "").trim() || !String(participant.email || "").includes("@") || !String(participant.phone || "").trim()) throw new Error("Completa nombre, correo y teléfono.");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) throw new Error("Elige entre 1 y 10 boletos.");
    const total = Number(config.totalTickets), taken = new Set(store.tickets.map(ticket => Number(ticket.number))), available = [];
    for (let number = 1; number <= total; number++) if (!taken.has(number)) available.push(number);
    if (available.length < quantity) throw new Error("No quedan suficientes boletos disponibles.");
    const numbers = [];
    for (let index = 0; index < quantity; index++) { const pick = index + Math.floor(Math.random() * (available.length - index)); [available[index], available[pick]] = [available[pick], available[index]]; numbers.push(available[index]); }
    numbers.sort((a, b) => a - b);
    const token = demoId() + demoId(), name = String(participant.name).trim();
    const record = { name, email: String(participant.email).trim(), phone: String(participant.phone).trim(), token, quantity, ticketNumbers: numbers.map(n => String(n).padStart(String(total).length, "0")), createdAt: new Date().toLocaleString("es-MX") };
    store.participants.push(record); numbers.forEach((number, index) => store.tickets.push({ number, ticketNumber: record.ticketNumbers[index], token })); saveDemoStore(store);
    return { name, token, ticketNumbers: record.ticketNumbers };
  }
  if (payload.action === "participant") {
    const participant = store.participants.find(item => item.token === payload.token);
    if (!participant) throw new Error("No encontramos ese enlace personal en este navegador.");
    return { name: participant.name, ticketNumbers: participant.ticketNumbers };
  }
  if (payload.action === "adminData") return demoAdminData(payload.adminKey);
  if (payload.action === "updateConfig") {
    demoAdminData(payload.adminKey);
    if (store.draw) throw new Error("La rifa ya tiene resultado oficial y no se puede modificar.");
    const config = payload.config, total = Number(config.totalTickets), price = Number(config.price), drawAt = new Date(config.drawAt);
    if (!String(config.title || "").trim() || !Number.isInteger(total) || total < 1 || total > 100000 || !Number.isFinite(price) || price < 0 || Number.isNaN(drawAt.getTime())) throw new Error("Revisa el nombre, precio, total de boletos y fecha.");
    if (total < store.tickets.length) throw new Error(`Ya hay ${store.tickets.length} boletos asignados; el total no puede ser menor.`);
    store.config = { ...store.config, title: String(config.title).trim(), description: String(config.description || ""), price: String(price), totalTickets: String(total), drawAt: drawAt.toISOString(), status: config.status === "Abierta" ? "Abierta" : "Cerrada" };
    saveDemoStore(store); return store.config;
  }
  if (payload.action === "draw") {
    demoAdminData(payload.adminKey);
    if (store.draw) throw new Error("El sorteo demo ya se realizó.");
    if (!store.tickets.length) throw new Error("Registra al menos un participante antes del sorteo.");
    const ticket = store.tickets[Math.floor(Math.random() * store.tickets.length)], winner = store.participants.find(p => p.token === ticket.token);
    store.draw = { ticketNumber: ticket.ticketNumber, name: winner?.name || "", drawnAt: new Date().toISOString() };
    saveDemoStore(store); return store.draw;
  }
  throw new Error("Acción demo desconocida.");
}
async function postOperation(payload) {
  if (DEMO) return demoOperation(payload);
  if (!API_URL) throw new Error("Configura la URL de Apps Script en app.js para conectar el sistema.");
  const id = eventId();
  await fetch(API_URL, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...payload, eventId: id }) });
  const until = Date.now() + 25000;
  while (Date.now() < until) {
    await new Promise(resolve => setTimeout(resolve, 900));
    const result = await jsonp({ action: "operation", id });
    if (result?.ready) {
      if (!result.ok) throw new Error(result.message || "No se pudo completar la operación.");
      return result.data;
    }
  }
  throw new Error("La operación sigue pendiente. Actualiza la página en unos segundos.");
}

function showMessage(el, message, success = false) { if (!el) return; el.textContent = message; el.style.color = success ? "#3e805a" : ""; }
function toast(message) { const el = $("#toast"); el.textContent = message; el.classList.add("visible"); setTimeout(() => el.classList.remove("visible"), 3200); }
function formatDate(value) { if (!value) return "Por anunciar"; const date = new Date(value); if (Number.isNaN(date.getTime())) return value; return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Mexico_City" }).format(date); }

function renderConfig(config) {
  state.config = config;
  $("#raffle-title").innerHTML = escapeHtml(config.title || "El siguiente capítulo puede ser tuyo.").replace(/\n/g, "<br>");
  $("#raffle-description").textContent = config.description || "Una oportunidad para hacer realidad eso que imaginas para tu hogar.";
  $("#hero-prize").innerHTML = escapeHtml(config.title || "Un nuevo hogar comienza aquí.").replace(/\n/g, "<br>");
  $("#ticket-price").textContent = config.price ? new Intl.NumberFormat("es-MX", { style: "currency", currency: config.currency || "MXN", maximumFractionDigits: 0 }).format(Number(config.price)) : "$—";
  const sold = Number(config.ticketsSold || 0), total = Number(config.totalTickets || 0);
  $("#tickets-left").innerHTML = `${Math.max(0, total - sold)} <small>de ${total || "—"}</small>`;
  $("#draw-date").textContent = formatDate(config.drawAt);
  $("#official-status").textContent = config.winner ? "Sorteo realizado · resultado registrado" : `Sorteo ${config.status === "Abierta" ? "abierto" : "pendiente"}`;
  const result = $("#official-result");
  if (config.winner) result.innerHTML = `<span>BOLETO GANADOR</span><strong>#${escapeHtml(config.winner.ticketNumber)}</strong>`;
  if (config.drawAt) startCountdown(new Date(config.drawAt).getTime());
}

function startCountdown(target) {
  if (window.countdownTimer) clearInterval(window.countdownTimer);
  const tick = () => {
    const delta = Math.max(0, target - (Date.now() + state.serverOffset));
    const days = Math.floor(delta / 86400000), hours = Math.floor(delta / 3600000) % 24, minutes = Math.floor(delta / 60000) % 60, seconds = Math.floor(delta / 1000) % 60;
    $("#cd-days").textContent = String(days).padStart(2, "0"); $("#cd-hours").textContent = String(hours).padStart(2, "0"); $("#cd-minutes").textContent = String(minutes).padStart(2, "0"); $("#cd-seconds").textContent = String(seconds).padStart(2, "0");
  };
  tick(); window.countdownTimer = setInterval(tick, 1000);
}

function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]); }

async function loadPublic() {
  if (DEMO) {
    const store = demoStore(), config = { ...store.config, ticketsSold: store.tickets.length, winner: store.draw };
    renderConfig(config); return;
  }
  try {
    const data = await jsonp({ action: "bootstrap" });
    if (!data.ok) throw new Error(data.message || "No se pudo cargar la rifa.");
    state.serverOffset = Number(data.serverNow) - Date.now(); renderConfig(data.config);
    if (data.draw) { state.config.winner = data.draw; renderConfig(state.config); }
  } catch (error) { toast(error.message); }
}

function spinDemo(name, button) {
  if (button.disabled) return;
  const wheel = $(`[data-wheel="${name}"]`), card = button.closest(".wheel-card"), result = $(".wheel-result", card);
  const options = [...wheel.querySelectorAll("span")].map(el => el.textContent);
  const selectedIndex = Math.floor(Math.random() * options.length), selected = options[selectedIndex];
  const currentRotation = Number(wheel.dataset.rotation || 0);
  const targetAngle = ((330 - selectedIndex * 360 / options.length) % 360 + 360) % 360;
  const extra = ((targetAngle - currentRotation % 360 + 360) % 360) + 360 * 5;
  const rotation = currentRotation + extra;
  wheel.dataset.rotation = String(rotation); wheel.style.transform = `rotate(${rotation}deg)`; button.disabled = true; result.textContent = "La ruleta está girando…";
  setTimeout(() => { result.textContent = `Tu resultado: ${selected}`; button.disabled = false; }, 4100);
}

function setParticipantBanner(data) {
  const banner = document.createElement("div"); banner.className = "wrap participant-banner";
  banner.innerHTML = `<strong>¡Hola, ${escapeHtml(data.name)}!</strong><br>Estos son tus boletos: ${data.ticketNumbers.map(n => `<b>#${escapeHtml(n)}</b>`).join(" · ")}<br><small>Tu enlace personal de WhatsHome está activo.</small>`;
  $(".hero").after(banner);
}

async function loadParticipant() {
  const token = new URLSearchParams(location.search).get("p"); if (!token) return;
  try {
    if (DEMO) { const participant = await demoOperation({ action: "participant", token }); setParticipantBanner(participant); return; }
    const data = await jsonp({ action: "participant", token });
    if (data?.ok) setParticipantBanner(data.participant); else toast(data?.message || "No encontramos ese enlace personal.");
  } catch (error) { toast(error.message); }
}

function adminPanelHtml(data) {
  const c = data.config || {};
  const rows = (data.participants || []).map(p => `<tr><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.email)}</td><td>${escapeHtml(p.ticketNumbers.join(", "))}</td><td>${escapeHtml(p.createdAt)}</td></tr>`).join("");
  return `<div class="admin-panel"><div class="admin-panel-head"><div><div class="section-kicker">WHATSHome · ADMINISTRACIÓN</div><h3>Panel de control</h3></div><button class="wheel-button" id="admin-logout" type="button">Cerrar sesión ×</button></div>
    <div class="admin-stats"><div><strong>${data.ticketsSold}</strong><span>Boletos asignados</span></div><div><strong>${data.ticketsAvailable}</strong><span>Boletos disponibles</span></div><div><strong>${data.participants.length}</strong><span>Participantes</span></div></div>
    <div class="admin-panel-grid"><form class="admin-box" id="config-form"><h4>Configuración de la rifa</h4><label>Nombre de la edición<input name="title" required maxlength="90" value="${escapeHtml(c.title || "")}"></label><label>Descripción<textarea name="description" rows="2" maxlength="500">${escapeHtml(c.description || "")}</textarea></label><label>Precio por boleto<input name="price" type="number" min="0" step="1" value="${escapeHtml(c.price || "0")}"></label><label>Total de boletos<input name="totalTickets" type="number" min="1" max="100000" value="${escapeHtml(c.totalTickets || "500")}"></label><label>Fecha y hora del sorteo<input name="drawAt" type="datetime-local" value="${escapeHtml(toLocalInput(c.drawAt))}"></label><label>Estado<select name="status"><option ${c.status === "Abierta" ? "selected" : ""}>Abierta</option><option ${c.status === "Cerrada" ? "selected" : ""}>Cerrada</option></select></label><button class="button button-dark" type="submit">Guardar cambios ↗</button><p class="form-message" id="config-message" aria-live="polite"></p></form>
    <div class="admin-box"><h4>${DEMO ? "Sorteo de demostración" : "Sorteo oficial"}</h4><p style="font-size:10px;line-height:1.6;color:#6e6962">${DEMO ? "Prueba local: resultado aleatorio guardado en este navegador. No es un sorteo real." : "El resultado se obtiene en el servidor entre los boletos asignados. El sorteo queda registrado y no se puede repetir."}</p><button class="button button-red" id="official-draw" type="button" ${data.ticketsSold === 0 || data.draw ? "disabled" : ""}>${data.draw ? "Sorteo ya realizado" : "Realizar sorteo oficial ✳"}</button><p class="form-message" id="draw-message" aria-live="polite"></p><h4 style="margin-top:20px">Participantes registrados</h4><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Nombre</th><th>Correo</th><th>Boletos</th><th>Registro</th></tr></thead><tbody>${rows || '<tr><td colspan="4">Aún no hay participantes.</td></tr>'}</tbody></table></div></div></div></div>`;
}

function toLocalInput(value) {
  if (!value) return ""; const date = new Date(value); if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const part = Object.fromEntries(parts.map(item => [item.type, item.value]));
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`;
}
function localToISO(value) {
  if (!value) return "";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/); if (!match) return "";
  const [, year, month, day, hour, minute] = match.map(Number);
  const desiredUtc = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = desiredUtc;
  for (let i = 0; i < 2; i++) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(candidate));
    const p = Object.fromEntries(parts.map(item => [item.type, Number(item.value)]));
    const representedUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    candidate = desiredUtc - (representedUtc - candidate);
  }
  return new Date(candidate).toISOString();
}

async function getAdminData() { return postOperation({ action: "adminData", adminKey: state.adminKey }); }
async function showAdminPanel() {
  const data = await getAdminData();
  if (data?.config) renderConfig({ ...data.config, ticketsSold: data.ticketsSold, winner: data.draw });
  const host = $("#admin-content"); host.innerHTML = adminPanelHtml(data);
  $("#admin-logout").addEventListener("click", () => { state.adminKey = ""; sessionStorage.removeItem("wh-admin-key"); location.reload(); });
  if (DEMO) {
    const reset = document.createElement("button"); reset.className = "wheel-button"; reset.type = "button"; reset.textContent = "Reiniciar demo ↺";
    $(".admin-panel-head").append(reset);
    reset.addEventListener("click", () => { if (confirm("¿Borrar los participantes y boletos guardados en este navegador?")) { try { localStorage.removeItem(DEMO_STORAGE_KEY); } catch { /* reset memory-only demo below */ } volatileDemoStore = null; location.reload(); } });
  }
  $("#config-form").addEventListener("submit", async event => {
    event.preventDefault(); const form = new FormData(event.currentTarget), message = $("#config-message");
    try { const config = Object.fromEntries(form); config.drawAt = localToISO(config.drawAt); await postOperation({ action: "updateConfig", adminKey: state.adminKey, config }); showMessage(message, "Cambios guardados.", true); await showAdminPanel(); toast("La rifa quedó actualizada."); }
    catch (error) { showMessage(message, error.message); }
  });
  $("#official-draw").addEventListener("click", async event => {
    const button = event.currentTarget, message = $("#draw-message");
    if (!window.confirm("¿Realizar el sorteo oficial ahora? Esta acción queda registrada y no se puede repetir.")) return;
    button.disabled = true; showMessage(message, "Seleccionando el boleto ganador…");
    const wheel = $(".official-wheel"); wheel.style.transition = "transform 7s cubic-bezier(.13,.72,.08,1)"; wheel.style.transform = `rotate(${3600 + Math.floor(Math.random() * 360)}deg)`; wheel.classList.add("official-spinning");
    try { const result = await postOperation({ action: "draw", adminKey: state.adminKey }); setTimeout(() => wheel.classList.remove("official-spinning"), 7200); showMessage(message, `Boleto ganador: #${result.ticketNumber}`, true); toast(`Sorteo oficial: boleto #${result.ticketNumber}`); await loadPublic(); await showAdminPanel(); }
    catch (error) { wheel.classList.remove("official-spinning"); wheel.style.transform = ""; button.disabled = false; showMessage(message, error.message); }
  });
}

async function initAdmin() {
  const form = $("#admin-login"), message = $("#admin-message");
  const savedKey = sessionStorage.getItem("wh-admin-key"); if (savedKey) { state.adminKey = savedKey; try { await showAdminPanel(); return; } catch { sessionStorage.removeItem("wh-admin-key"); state.adminKey = ""; } }
  if (DEMO) showMessage(message, "Clave para probar el panel: whatsdemo2026", true);
  form.addEventListener("submit", async event => {
    event.preventDefault(); const key = new FormData(form).get("adminKey"); state.adminKey = key; showMessage(message, "Verificando acceso…");
    try { await showAdminPanel(); sessionStorage.setItem("wh-admin-key", key); }
    catch (error) { state.adminKey = ""; showMessage(message, error.message || "Clave incorrecta."); }
  });
}

function setupInteractions() {
  $$("[data-spin]").forEach(button => button.addEventListener("click", () => spinDemo(button.dataset.spin, button)));
  $$("[data-qty]").forEach(button => button.addEventListener("click", () => { const input = $("#quantity"); input.value = Math.min(10, Math.max(1, Number(input.value || 1) + Number(button.dataset.qty))); }));
  $("#quantity").addEventListener("change", event => { event.target.value = Math.min(10, Math.max(1, Number(event.target.value || 1))); });
  $("#registration-form").addEventListener("submit", async event => {
    event.preventDefault(); const form = event.currentTarget, message = $("#registration-message"), submit = $(".form-submit", form), data = Object.fromEntries(new FormData(form));
    submit.disabled = true; showMessage(message, "Registrando tu participación…");
    try {
      const result = await postOperation({ action: "register", participant: data });
      form.reset(); $("#quantity").value = "1";
      const pageUrl = location.protocol === "file:" ? location.href.split("?")[0] : `${location.origin}${location.pathname}`;
      const url = `${pageUrl}?p=${encodeURIComponent(result.token)}`;
      showMessage(message, `¡Listo! Tus boletos son ${result.ticketNumbers.map(n => `#${n}`).join(", ")}. Tu enlace: ${url}`, true);
      setParticipantBanner({ name: result.name, ticketNumbers: result.ticketNumbers });
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(() => toast("Tu enlace personal se copió al portapapeles."));
      await loadPublic();
    } catch (error) { showMessage(message, error.message); }
    finally { submit.disabled = false; }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  $("#year").textContent = new Date().getFullYear();
  if (DEMO) $("#demo-banner").hidden = false;
  setupInteractions(); loadPublic(); loadParticipant(); initAdmin();
});
