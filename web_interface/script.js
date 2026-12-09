// ============================================================================
// ESP32 Wi-Fi Solar Tracker Monitoring Dashboard - Main Controller
// ============================================================================

// DOM Elements Initialization
const statusText = document.getElementById("status-text");
const statusPill = document.getElementById("status-pill");
const statusNote = document.getElementById("status-note");

const btnConnect = document.getElementById("btn-connect");
const btnDisconnect = document.getElementById("btn-disconnect");
const btnToggle = document.getElementById("btn-toggle");
const btnReset = document.getElementById("btn-reset");
const btnDownload = document.getElementById("btn-download");
const btnSend = document.getElementById("btn-send");
const btnStop = document.getElementById("btn-stop");

const btnModeManual = document.getElementById("btn-mode-manual");
const btnModeCalib = document.getElementById("btn-mode-calib");
const badgeSpALock = document.getElementById("badge-spA-lock");
const badgeSpBLock = document.getElementById("badge-spB-lock");
const btnSpAUp = document.getElementById("btn-spA-up");
const btnSpADown = document.getElementById("btn-spA-down");
const btnSpBUp = document.getElementById("btn-spB-up");
const btnSpBDown = document.getElementById("btn-spB-down");
const calibStepSelect = document.getElementById("calib-step");

const ipInput = document.getElementById("esp32-ip");
const spAInput = document.getElementById("spA");
const spBInput = document.getElementById("spB");
const experimentGmtInput = document.getElementById("experiment-gmt");

const envMotorXVal = document.getElementById("env-tilt-val");
const envMotorYVal = document.getElementById("env-roll-val");
const samplesValue = document.getElementById("samples-value");

const canvasA = document.getElementById("canvasA");
const canvasB = document.getElementById("canvasB");
const canvasAzimut = document.getElementById("canvasAzimut");
const canvasZenit = document.getElementById("canvasZenit");
const canvasPanelAzimut = document.getElementById("canvasPanelAzimut");
const canvasPanelZenit = document.getElementById("canvasPanelZenit");
const canvasIncidencia = document.getElementById("canvasIncidencia");

const ctxA = canvasA.getContext("2d");
const ctxB = canvasB.getContext("2d");
const ctxAzimut = canvasAzimut.getContext("2d");
const ctxZenit = canvasZenit.getContext("2d");
const ctxPanelAzimut = canvasPanelAzimut.getContext("2d");
const ctxPanelZenit = canvasPanelZenit.getContext("2d");
const ctxIncidencia = canvasIncidencia.getContext("2d");

const limAMin = document.getElementById("lim-a-min");
const limAMax = document.getElementById("lim-a-max");
const limBMin = document.getElementById("lim-b-min");
const limBMax = document.getElementById("lim-b-max");

const themeToggle = document.getElementById("theme-toggle");
const themeLabelText = document.getElementById("theme-label-text");

// Persistence & Database Keys
const META_KEY = "esp32_monitor_meta_v7";
const THEME_KEY = "solar_tracker_theme";
const DB_NAME = "esp32_monitor_db_v5";
const DB_VERSION = 1;
const STORE_NAME = "csv_samples";

// System Constants
const GRAPH_MAX_POINTS = 900;
const STALE_DATA_MS = 3000;
const HEARTBEAT_MS = 10000;
const CHECK_MS = 1000;
const SETPOINT_HOLD_MS = 400;
const STOP_HOLD_MS = 80;
// A es siempre motor X; B es siempre motor Y, igual que DATA y SP del ESP32.
const KINEMATICS_VERSION = 3;
const DEFAULT_MECHANICAL_LIMITS = Object.freeze({ minA: 84, maxA: 150, minB: 50, maxB: 145 });

// Application State Variables
let ws = null;
let db = null;
let running = true;
let isConnected = false;
let wantConnection = false;
let keepSendingSetpoint = false;
let isStopActive = false;
let isCalibratorMode = false;

let reconnectTimer = null;
let reconnectDelayMs = 1000;
let heartbeatTimer = null;
let staleCheckTimer = null;
let setpointHoldTimer = null;
let stopHoldTimer = null;
let drawPending = false;

let lastDataArrivalMs = 0;
let lastSetpointA = 90;
let lastSetpointB = 90;
let latestRealMotorX = null;
let latestRealMotorY = null;

let dashboardStartTime = Date.now();
let totalCsvSamples = 0;

let currentTzOffset = -5;
let liveGraphClockMode = null;

let theoreticalCalculatedAzimuth = 0;
let theoreticalCalculatedZenith = 0;
let liveCalculatedAzimuth = 0;
let liveCalculatedZenith = 0;
let currentIncidenceReal = 0;

// Data Series Buffers
const graphDataA = [];
const graphDataB = [];
const graphDataAzimut = [];
const graphDataZenit = [];
const graphDataPanelAzimut = [];
const graphDataPanelZenit = [];
const graphDataIncidencia = [];

// ============================================================================
// Theme Management (Light / Dark Mode)
// ============================================================================
function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  if (themeToggle) themeToggle.checked = (theme === "light");
  if (themeLabelText) themeLabelText.textContent = theme === "light" ? "Light" : "Dark";
  localStorage.setItem(THEME_KEY, theme);
  queueDraw();
  if (typeof update3DDiagramFromDashboard === "function") update3DDiagramFromDashboard();
}

function initTheme() {
  const savedTheme = localStorage.getItem(THEME_KEY) || "dark";
  setTheme(savedTheme);
  if (themeToggle) {
    themeToggle.addEventListener("change", () => {
      setTheme(themeToggle.checked ? "light" : "dark");
    });
  }
}

// ============================================================================
// Status Indicator and UI Helper Functions
// ============================================================================
function setStatus(text, mode = "neutral") {
  statusText.textContent = text;
  if (mode === "ok") {
    statusText.style.color = "#10b981"; statusPill.style.borderColor = "#059669";
  } else if (mode === "warn") {
    statusText.style.color = "#f59e0b"; statusPill.style.borderColor = "#d97706";
  } else if (mode === "error") {
    statusText.style.color = "#ef4444"; statusPill.style.borderColor = "#dc2626";
  } else {
    statusText.style.color = "var(--muted)"; statusPill.style.borderColor = "var(--border)";
  }
}

function normalizeAngle(angle) {
  let a = Number(angle);
  if (!Number.isFinite(a)) a = 0;
  while (a < 0) a += 360;
  while (a >= 360) a -= 360;
  return a;
}

function numberOr(value, fallback) {
  const missing = value == null || (typeof value === "string" && value.trim() === "");
  const number = missing ? NaN : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function getDashboardTime() {
  if (cbManualTime.checked && testDate.value) {
    const [year, month, day] = testDate.value.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day, Math.floor(simHour),
      Math.floor(simMin), Math.floor(simSec)) - currentTzOffset * 3600000);
  }
  return new Date();
}

function getExperimentParts(date) {
  const shifted = new Date(date.getTime() + currentTzOffset * 3600000);
  const year = shifted.getUTCFullYear(), month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate(), hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes(), second = shifted.getUTCSeconds();
  const pad = n => String(n).padStart(2, "0");
  return { year, month, day, hour, minute, second,
    date: `${year}-${pad(month)}-${pad(day)}`,
    time: `${pad(hour)}:${pad(minute)}:${pad(second)}` };
}

function shiftSimulationDate(days) {
  const date = new Date(testDate.value + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  testDate.value = date.toISOString().split("T")[0];
}

function getMechanicalLimits() {
  const minA = parseFloat(limAMin ? limAMin.value : DEFAULT_MECHANICAL_LIMITS.minA);
  const maxA = parseFloat(limAMax ? limAMax.value : DEFAULT_MECHANICAL_LIMITS.maxA);
  const minB = parseFloat(limBMin ? limBMin.value : DEFAULT_MECHANICAL_LIMITS.minB);
  const maxB = parseFloat(limBMax ? limBMax.value : DEFAULT_MECHANICAL_LIMITS.maxB);

  const safeMinA = Number.isFinite(minA) ? minA : DEFAULT_MECHANICAL_LIMITS.minA;
  const safeMaxA = Number.isFinite(maxA) ? maxA : DEFAULT_MECHANICAL_LIMITS.maxA;
  const safeMinB = Number.isFinite(minB) ? minB : DEFAULT_MECHANICAL_LIMITS.minB;
  const safeMaxB = Number.isFinite(maxB) ? maxB : DEFAULT_MECHANICAL_LIMITS.maxB;

  return {
    minA: Math.min(safeMinA, safeMaxA),
    maxA: Math.max(safeMinA, safeMaxA),
    minB: Math.min(safeMinB, safeMaxB),
    maxB: Math.max(safeMinB, safeMaxB)
  };
}

function updateConnectButton() {
  const isConnecting = ws && ws.readyState === WebSocket.CONNECTING;
  if (btnConnect) {
    btnConnect.textContent = isConnecting ? "CONNECTING..." : "CONNECT";
    btnConnect.disabled = isConnected || isConnecting;
  }
  if (btnDisconnect) {
    btnDisconnect.disabled = !isConnected && !isConnecting && !wantConnection;
  }
}
function updateToggleButton() { btnToggle.textContent = running ? "PAUSE" : "START"; }
function updateSampleCounter() { samplesValue.textContent = String(totalCsvSamples); }

function queueDraw() {
  if (drawPending) return;
  drawPending = true;
  requestAnimationFrame(() => { drawPending = false; drawAll(); });
}

// ============================================================================
// IndexedDB Database Manager
// ============================================================================
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: "id", autoIncrement: true }).createIndex("date", "date", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function dbAddSample(row) {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error("Database unavailable"));
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).add(row);
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  });
}

function dbClearSamples() {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error("Database unavailable"));
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  });
}

function dbCountSamples() {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error("Database unavailable"));
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).count();
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
}

function dbGetAllSamples() {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error("Database unavailable"));
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

async function clearAllData() {
  graphDataA.length = 0; graphDataB.length = 0; graphDataAzimut.length = 0; graphDataZenit.length = 0; graphDataPanelAzimut.length = 0; graphDataPanelZenit.length = 0; graphDataIncidencia.length = 0;
  dashboardStartTime = Date.now();
  latestRealMotorX = null; latestRealMotorY = null;
  totalCsvSamples = 0; updateSampleCounter();
  await dbClearSamples(); queueDraw();
  if (typeof update3DDiagramFromDashboard === "function") update3DDiagramFromDashboard();
}

// ============================================================================
// Kinematics and Coordinate Transformation Algorithms
// ============================================================================
function migrateAxisSettings(saved) {
  const meta = { ...saved };
  if (Number(meta.kinematicsVersion) >= KINEMATICS_VERSION) return meta;
  // Preserve the previous migration of the original default limits first.
  if (meta.kinematicsVersion !== 2 &&
      Number(meta.lA_min) === 84 && Number(meta.lA_max) === 150 &&
      Number(meta.lB_min) === 50 && Number(meta.lB_max) === 145) {
    Object.assign(meta, { lA_min: 50, lA_max: 145, lB_min: 84, lB_max: 150 });
  }
  for (const [x, y] of [
    ["lA_min", "lB_min"], ["lA_max", "lB_max"],
    ["lastSetpointA", "lastSetpointB"], ["nightMotX", "nightMotY"]
  ]) {
    [meta[x], meta[y]] = [meta[y], meta[x]];
  }
  meta.kinematicsVersion = KINEMATICS_VERSION;
  return meta;
}

function sampleWithCurrentAxes(saved) {
  // Convert explicitly tagged V9 rows back to north/east azimuth on read.
  // Keep stored samples intact; untagged version 3 rows already use this frame.
  if (saved.azimuthConvention === "experiment_v9") {
    saved = { ...saved };
    const lat = Number(saved.latitude);
    if (Number.isFinite(lat)) {
      for (const key of ["sunAzimuth", "panelAzimuth"]) {
        if (saved[key] === undefined || saved[key] === "") continue;
        const az = Number(saved[key]);
        if (Number.isFinite(az)) {
          const originalAz = lat < 0 ? -az : az + 180;
          saved[key] = getCenteredAzimuth(originalAz).toFixed(4);
        }
      }
      saved.azimuthConvention = "north_east_centered";
    }
  }
  if (Number(saved.kinematicsVersion) >= KINEMATICS_VERSION) return saved;
  // Read old samples with the new motor names without rewriting the database.
  // Legacy storage keys Tilt/Roll represent columns A/B for new samples.
  const sample = { ...saved, kinematicsVersion: KINEMATICS_VERSION };
  for (const [x, y] of [
    ["motorTilt", "motorRoll"], ["setpointTilt", "setpointRoll"],
    ["limitAMin", "limitBMin"], ["limitAMax", "limitBMax"]
  ]) {
    [sample[x], sample[y]] = [sample[y], sample[x]];
  }
  return sample;
}

function calcGeometriaPanel(motorX, motorY) {
  const rad = Math.PI / 180;
  const qx = motorX * rad, qy = motorY * rad;
  const psi = (motorY - 90) * rad, rho = (90 - motorX) * rad;
  // Misma DH que SurfaceOrientation de Simulink. Coordenadas del SVG: N, E, Arriba.
  // SurfaceOrientation: oeste=-cos(qy)*sin(qx), sur=cos(qx).
  // SVG: norte=-sur, este=-oeste; la vista conserva su marco N, E, Arriba.
  const n = [-Math.cos(qx), Math.cos(qy) * Math.sin(qx), Math.sin(qy) * Math.sin(qx)];
  // Y inferior fijo; X superior transportado por Y. Lado largo en v (E-O).
  const u = [Math.cos(rho), -Math.sin(psi) * Math.sin(rho), Math.cos(psi) * Math.sin(rho)];
  const v = [0, Math.cos(psi), Math.sin(psi)];
  const nY = [0, -Math.sin(psi), Math.cos(psi)];
  return { n, u, v, nY, psi, rho };
}

function calcOrientacionSuperficie(motorX, motorY) {
  const { n } = calcGeometriaPanel(motorX, motorY);
  const slopeDeg = Math.acos(Math.max(-1, Math.min(1, n[2]))) * 180 / Math.PI;
  const azimuthRotDeg = Math.hypot(n[0], n[1]) < 1e-12
    ? 0 : normalizeAngle(Math.atan2(n[1], n[0]) * 180 / Math.PI);
  return { slopeDeg, azimuthRotDeg };
}

function getCenteredAzimuth(az) {
  // Azimut desde el norte, positivo hacia el este, en [-180,180).
  // Solo cambia el rango; nunca invierte el signo segun la latitud.
  return ((normalizeAngle(az) + 180) % 360) - 180;
}

function syncRealPanelReadouts(angleA, angleB) {
  latestRealMotorX = angleA;
  latestRealMotorY = angleB;
  const { slopeDeg, azimuthRotDeg } = calcOrientacionSuperficie(angleA, angleB);
  liveCalculatedAzimuth = azimuthRotDeg;
  liveCalculatedZenith = slopeDeg;

  const DEG2RAD = Math.PI / 180;
  let cos_inc = Math.cos(theoreticalCalculatedZenith * DEG2RAD) * Math.cos(liveCalculatedZenith * DEG2RAD) +
    Math.sin(liveCalculatedZenith * DEG2RAD) * Math.sin(theoreticalCalculatedZenith * DEG2RAD) *
    Math.cos((theoreticalCalculatedAzimuth - liveCalculatedAzimuth) * DEG2RAD);
  cos_inc = Math.max(-1, Math.min(1, cos_inc));
  currentIncidenceReal = Math.acos(cos_inc) * (180 / Math.PI);

  const lat = parseFloat(document.getElementById("loc-lat").value) || 0;
  const centeredSunAz = getCenteredAzimuth(theoreticalCalculatedAzimuth, lat);
  const centeredPanAz = getCenteredAzimuth(liveCalculatedAzimuth, lat);

  return { centeredSunAz, centeredPanAz };
}

async function appendSample(angleA, angleB) {
  const { centeredSunAz, centeredPanAz } = syncRealPanelReadouts(angleA, angleB);
  const t = getDashboardTime().getTime();
  const clockMode = `${cbManualTime.checked ? "simulation" : "real"}:${currentTzOffset}`;
  const previous = graphDataA[graphDataA.length - 1];
  if (liveGraphClockMode !== clockMode || (previous && t < previous.x)) {
    // Restart only the live view when switching clocks or rewinding time.
    // Saved samples remain in IndexedDB.
    [graphDataA, graphDataB, graphDataAzimut, graphDataZenit,
      graphDataPanelAzimut, graphDataPanelZenit, graphDataIncidencia].forEach(points => { points.length = 0; });
  }
  liveGraphClockMode = clockMode;

  graphDataA.push({ x: t, y: angleA, sp: lastSetpointA });
  graphDataB.push({ x: t, y: angleB, sp: lastSetpointB });
  graphDataAzimut.push({ x: t, y: centeredSunAz });
  graphDataZenit.push({ x: t, y: theoreticalCalculatedZenith });
  graphDataPanelAzimut.push({ x: t, y: centeredPanAz, sp: centeredSunAz });
  graphDataPanelZenit.push({ x: t, y: liveCalculatedZenith, sp: theoreticalCalculatedZenith });
  graphDataIncidencia.push({ x: t, y: currentIncidenceReal });

  while (graphDataA.length > GRAPH_MAX_POINTS) graphDataA.shift();
  while (graphDataB.length > GRAPH_MAX_POINTS) graphDataB.shift();
  while (graphDataAzimut.length > GRAPH_MAX_POINTS) graphDataAzimut.shift();
  while (graphDataZenit.length > GRAPH_MAX_POINTS) graphDataZenit.shift();
  while (graphDataPanelAzimut.length > GRAPH_MAX_POINTS) graphDataPanelAzimut.shift();
  while (graphDataPanelZenit.length > GRAPH_MAX_POINTS) graphDataPanelZenit.shift();
  while (graphDataIncidencia.length > GRAPH_MAX_POINTS) graphDataIncidencia.shift();

  if (isCalibratorMode && (spAInput.value === "--" || spBInput.value === "--")) {
    const limits = getMechanicalLimits();
    const clampedA = Math.max(limits.minA, Math.min(limits.maxA, angleA));
    const clampedB = Math.max(limits.minB, Math.min(limits.maxB, angleB));

    spAInput.type = "text";
    spBInput.type = "text";
    spAInput.value = clampedA.toFixed(1);
    spBInput.value = clampedB.toFixed(1);
    lastSetpointA = clampedA;
    lastSetpointB = clampedB;
    if (ws && ws.readyState === WebSocket.OPEN) {
      sendSetpointsNow();
      startSetpointHold();
    }
  }

  queueDraw();
  if (typeof update3DDiagramFromDashboard === "function") update3DDiagramFromDashboard();
}

// ============================================================================
// WebSocket Connection and Communication Handlers
// ============================================================================
function buildWsUrl() { return ipInput.value.trim() ? `ws://${ipInput.value.trim()}:81` : null; }
function cleanupSocket() { if (ws) { ws.onopen = null; ws.onclose = null; ws.onerror = null; ws.onmessage = null; } }

function stopHeartbeat() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (staleCheckTimer) clearInterval(staleCheckTimer);
  heartbeatTimer = null; staleCheckTimer = null;
}

function startHeartbeat() {
  stopHeartbeat();
  heartbeatTimer = setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send("PING"); } catch (_) { }
    }
  }, HEARTBEAT_MS);

  staleCheckTimer = setInterval(() => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (Date.now() - lastDataArrivalMs > STALE_DATA_MS) {
      setStatus("NO DATA. RECONNECTING...", "warn");
      forceReconnect();
    }
  }, CHECK_MS);
}

function stopSetpointHold() {
  if (setpointHoldTimer) { clearInterval(setpointHoldTimer); setpointHoldTimer = null; }
}

function sendSetpointsNow() {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  try {
    const limits = getMechanicalLimits();
    const clampedA = Math.max(limits.minA, Math.min(limits.maxA, numberOr(lastSetpointA, limits.minA)));
    const clampedB = Math.max(limits.minB, Math.min(limits.maxB, numberOr(lastSetpointB, limits.minB)));
    lastSetpointA = clampedA;
    lastSetpointB = clampedB;

    ws.send(`SP,${clampedA.toFixed(1)},${clampedB.toFixed(1)}`);
    envMotorXVal.textContent = clampedA.toFixed(1) + "°";
    envMotorYVal.textContent = clampedB.toFixed(1) + "°";
    return true;
  } catch (_) { return false; }
}

function startSetpointHold() {
  stopSetpointHold();
  if (!keepSendingSetpoint) return;
  setpointHoldTimer = setInterval(() => {
    if (keepSendingSetpoint && ws && ws.readyState === WebSocket.OPEN) {
      if (!sendSetpointsNow()) forceReconnect();
    }
  }, SETPOINT_HOLD_MS);
}

function activateSetpointHold() {
  const limits = getMechanicalLimits();
  let rawA = parseFloat(spAInput.value);
  let rawB = parseFloat(spBInput.value);
  if (isNaN(rawA)) rawA = lastSetpointA ?? limits.minA;
  if (isNaN(rawB)) rawB = lastSetpointB ?? limits.minB;

  const clampedA = Math.max(limits.minA, Math.min(limits.maxA, rawA));
  const clampedB = Math.max(limits.minB, Math.min(limits.maxB, rawB));

  spAInput.value = String(clampedA.toFixed(1));
  spBInput.value = String(clampedB.toFixed(1));
  lastSetpointA = clampedA;
  lastSetpointB = clampedB;
  keepSendingSetpoint = true;

  if (ws && ws.readyState === WebSocket.OPEN) sendSetpointsNow();
  startSetpointHold();
}

function deactivateSetpointHold() {
  keepSendingSetpoint = false;
  envMotorXVal.textContent = "--";
  envMotorYVal.textContent = "--";
  stopSetpointHold();
}

function updateModeUI() {
  if (isStopActive) {
    spAInput.disabled = false;
    spBInput.disabled = false;
    spAInput.readOnly = false;
    spBInput.readOnly = false;
    spAInput.classList.remove("readonly-calib");
    spBInput.classList.remove("readonly-calib");
    if (badgeSpALock) badgeSpALock.classList.add("hidden");
    if (badgeSpBLock) badgeSpBLock.classList.add("hidden");
    btnSend.disabled = false;
    btnAutoSolar.disabled = false;
    btnAutoSolar.title = "Enable automatic solar tracking";
    if (btnModeManual) btnModeManual.classList.remove("active");
    if (btnModeCalib) btnModeCalib.classList.remove("active");

    if (btnStop) {
      btnStop.classList.add("active-stop");
      btnStop.textContent = "🛑 STOP ACTIVE (CLICK TO RESUME)";
      btnStop.title = "EMERGENCY STOP is actively transmitting STOP signals continuously. Click again or send a setpoint to deactivate.";
    }

    modeStatus.textContent = "Current mode: EMERGENCY STOP ACTIVE (Continuously sending STOP to motors until deactivated).";
    modeStatus.style.color = "#ef4444";
  } else {
    if (btnStop) {
      btnStop.classList.remove("active-stop");
      btnStop.textContent = "STOP";
      btnStop.title = "Halt motor movement immediately";
    }

    if (isAutoSolarMode) {
      spAInput.disabled = true;
      spBInput.disabled = true;
      spAInput.readOnly = false;
      spBInput.readOnly = false;
      spAInput.classList.remove("readonly-calib");
      spBInput.classList.remove("readonly-calib");
      if (badgeSpALock) badgeSpALock.classList.add("hidden");
      if (badgeSpBLock) badgeSpBLock.classList.add("hidden");
      btnSend.disabled = true;
      btnAutoSolar.disabled = true;
      btnAutoSolar.title = "AUTO SOLAR TRACKING active";
      if (btnModeManual) btnModeManual.classList.remove("active");
      if (btnModeCalib) btnModeCalib.classList.remove("active");
      modeStatus.textContent = "Current mode: AUTO-SOLAR. (CSV records ONLY when connected and actively sending commands)";
      modeStatus.style.color = "#f59e0b";
    } else if (isCalibratorMode) {
      spAInput.disabled = false;
      spBInput.disabled = false;
      spAInput.readOnly = true;
      spBInput.readOnly = true;
      spAInput.classList.add("readonly-calib");
      spBInput.classList.add("readonly-calib");
      if (badgeSpALock) badgeSpALock.classList.remove("hidden");
      if (badgeSpBLock) badgeSpBLock.classList.remove("hidden");
      btnSend.disabled = true; // Disabled in calibration mode
      btnAutoSolar.disabled = true; // DISABLE AUTO SOLAR IN CALIBRATOR MODE
      btnAutoSolar.title = "Auto-Solar disabled in Calibrator Mode";
      if (btnModeManual) btnModeManual.classList.remove("active");
      if (btnModeCalib) btnModeCalib.classList.add("active");
      modeStatus.textContent = "Current mode: CALIBRATOR (AUTO-SOLAR disabled. Use ▲ / ▼ to step fine-tune).";
      modeStatus.style.color = "#f59e0b";
    } else {
      spAInput.disabled = false;
      spBInput.disabled = false;
      spAInput.readOnly = false;
      spBInput.readOnly = false;
      spAInput.classList.remove("readonly-calib");
      spBInput.classList.remove("readonly-calib");
      if (badgeSpALock) badgeSpALock.classList.add("hidden");
      if (badgeSpBLock) badgeSpBLock.classList.add("hidden");
      btnSend.disabled = false;
      btnAutoSolar.disabled = false;
      btnAutoSolar.title = "Enable automatic solar tracking";
      if (btnModeManual) btnModeManual.classList.add("active");
      if (btnModeCalib) btnModeCalib.classList.remove("active");
      modeStatus.textContent = "Current mode: NORMAL. (CSV records ONLY when connected and actively sending commands)";
      modeStatus.style.color = "var(--muted)";
    }
  }
}

function enterCalibratorMode() {
  if (isStopActive) deactivateStopMode();
  isCalibratorMode = true;
  isAutoSolarMode = false;

  const liveA = latestRealMotorX;
  const liveB = latestRealMotorY;

  const hasReadingA = Number.isFinite(liveA);
  const hasReadingB = Number.isFinite(liveB);

  spAInput.type = "text";
  spBInput.type = "text";

  if (hasReadingA && hasReadingB) {
    const limits = getMechanicalLimits();
    const clampedA = Math.max(limits.minA, Math.min(limits.maxA, liveA));
    const clampedB = Math.max(limits.minB, Math.min(limits.maxB, liveB));

    spAInput.value = clampedA.toFixed(1);
    spBInput.value = clampedB.toFixed(1);
    lastSetpointA = clampedA;
    lastSetpointB = clampedB;

    if (ws && ws.readyState === WebSocket.OPEN) {
      sendSetpointsNow();
      startSetpointHold();
    }
  } else {
    // If sensor reading is unavailable, show "--"
    spAInput.value = "--";
    spBInput.value = "--";
  }

  updateModeUI();
  saveMeta();
}

function enterManualMode() {
  if (isStopActive) deactivateStopMode();
  isCalibratorMode = false;
  isAutoSolarMode = false;

  spAInput.type = "number";
  spBInput.type = "number";

  const limits = getMechanicalLimits();
  let defaultA = lastSetpointA ?? limits.minA;
  let defaultB = lastSetpointB ?? limits.minB;

  if (spAInput.value === "--" || !spAInput.value) {
    spAInput.value = String(Math.max(limits.minA, Math.min(limits.maxA, defaultA)).toFixed(1));
  } else {
    const valA = parseFloat(spAInput.value);
    if (!isNaN(valA)) spAInput.value = String(Math.max(limits.minA, Math.min(limits.maxA, valA)).toFixed(1));
  }

  if (spBInput.value === "--" || !spBInput.value) {
    spBInput.value = String(Math.max(limits.minB, Math.min(limits.maxB, defaultB)).toFixed(1));
  } else {
    const valB = parseFloat(spBInput.value);
    if (!isNaN(valB)) spBInput.value = String(Math.max(limits.minB, Math.min(limits.maxB, valB)).toFixed(1));
  }

  lastSetpointA = numberOr(spAInput.value, limits.minA);
  lastSetpointB = numberOr(spBInput.value, limits.minB);

  updateModeUI();
  saveMeta();
}

function nudgeSetpoint(motor, direction) {
  if (isStopActive) deactivateStopMode();
  const step = parseFloat(calibStepSelect ? calibStepSelect.value : 0.1) || 0.1;
  const limits = getMechanicalLimits();

  if (motor === 'A') {
    let currentVal = parseFloat(spAInput.value);
    if (isNaN(currentVal)) {
      if (Number.isFinite(latestRealMotorX)) currentVal = latestRealMotorX;
      else return; // No sensor data available
    }
    let newVal = currentVal + (direction * step);
    newVal = Math.max(limits.minA, Math.min(limits.maxA, newVal));
    spAInput.type = "text";
    spAInput.value = newVal.toFixed(1);
    lastSetpointA = newVal;
  } else if (motor === 'B') {
    let currentVal = parseFloat(spBInput.value);
    if (isNaN(currentVal)) {
      if (Number.isFinite(latestRealMotorY)) currentVal = latestRealMotorY;
      else return; // No sensor data available
    }
    let newVal = currentVal + (direction * step);
    newVal = Math.max(limits.minB, Math.min(limits.maxB, newVal));
    spBInput.type = "text";
    spBInput.value = newVal.toFixed(1);
    lastSetpointB = newVal;
  }

  keepSendingSetpoint = true;
  if (ws && ws.readyState === WebSocket.OPEN) {
    sendSetpointsNow();
    startSetpointHold();
  }
  if (typeof update3DDiagramFromDashboard === "function") update3DDiagramFromDashboard();
}

function attachHoldNudge(btn, motor, direction) {
  if (!btn) return;
  let timer = null;
  let delayTimer = null;

  const start = (e) => {
    e.preventDefault();
    nudgeSetpoint(motor, direction);
    delayTimer = setTimeout(() => {
      timer = setInterval(() => {
        nudgeSetpoint(motor, direction);
      }, 80);
    }, 300);
  };

  const stop = () => {
    if (delayTimer) clearTimeout(delayTimer);
    if (timer) clearInterval(timer);
    delayTimer = null;
    timer = null;
  };

  btn.addEventListener("mousedown", start);
  btn.addEventListener("mouseup", stop);
  btn.addEventListener("mouseleave", stop);
  btn.addEventListener("touchstart", start, { passive: false });
  btn.addEventListener("touchend", stop);
  btn.addEventListener("touchcancel", stop);
}

function updateNightUI() {
  const limits = getMechanicalLimits();
  const safeMinA = limits.minA;
  const safeMaxA = limits.maxA;
  const safeMinB = limits.minB;
  const safeMaxB = limits.maxB;

  const latVal = parseFloat(locLat.value) || 0;

  if (cbNightAuto.checked) {
    nightMotXInput.disabled = true;
    nightMotYInput.disabled = true;

    const autoAz = latVal >= 0 ? 180.0 : 0.0;
    const autoZen = Math.min(90, Math.abs(latVal));

    const { motorXAngle, motorYAngle } = convertCoordsToMotorAngles(autoAz, autoZen, safeMinA, safeMaxA, safeMinB, safeMaxB);

    nightMotXInput.value = motorXAngle.toFixed(1);
    nightMotYInput.value = motorYAngle.toFixed(1);

    const { slopeDeg, azimuthRotDeg } = calcOrientacionSuperficie(motorXAngle, motorYAngle);
    const displayAz = getCenteredAzimuth(azimuthRotDeg, latVal);
    nightAzInput.value = displayAz.toFixed(1);
    nightZenInput.value = slopeDeg.toFixed(1);
  } else {
    nightMotXInput.disabled = false;
    nightMotYInput.disabled = false;

    const valX = numberOr(nightMotXInput.value, 90.0);
    const valY = numberOr(nightMotYInput.value, 90.0);

    const clampedX = Math.max(Math.min(valX, safeMaxA), safeMinA);
    const clampedY = Math.max(Math.min(valY, safeMaxB), safeMinB);

    if (valX !== clampedX) nightMotXInput.value = clampedX.toFixed(1);
    if (valY !== clampedY) nightMotYInput.value = clampedY.toFixed(1);

    const { slopeDeg, azimuthRotDeg } = calcOrientacionSuperficie(clampedX, clampedY);

    const displayAz = getCenteredAzimuth(azimuthRotDeg, latVal);

    nightAzInput.value = displayAz.toFixed(1);
    nightZenInput.value = slopeDeg.toFixed(1);
  }
}

function stopStopHold() {
  if (stopHoldTimer) {
    clearInterval(stopHoldTimer);
    stopHoldTimer = null;
  }
}

function startStopHold() {
  stopStopHold();
  if (!isStopActive) return;

  // Immediate transmission upon activation
  if (ws && ws.readyState === WebSocket.OPEN) {
    try { ws.send("STOP"); } catch (_) { forceReconnect(); }
  }

  // Continuously transmit STOP command every STOP_HOLD_MS until user deactivates
  stopHoldTimer = setInterval(() => {
    if (isStopActive && ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send("STOP");
      } catch (_) {
        forceReconnect();
      }
    }
  }, STOP_HOLD_MS);
}

function activateStopMode() {
  isStopActive = true;
  isAutoSolarMode = false;
  isCalibratorMode = false;
  deactivateSetpointHold();
  startStopHold();
  updateModeUI();
  saveMeta();
}

function deactivateStopMode() {
  isStopActive = false;
  stopStopHold();
  updateModeUI();
  saveMeta();
}

function toggleStopMode() {
  if (isStopActive) {
    deactivateStopMode();
  } else {
    activateStopMode();
  }
}

function sendStop() {
  activateStopMode();
}

function connectWebSocket() {
  const url = buildWsUrl();
  if (!url) { alert("Please enter the ESP32 IP address."); return; }
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

  setStatus("CONNECTING...", "warn");
  statusNote.textContent = `Connecting to ${url}`;

  const socket = new WebSocket(url);
  ws = socket;
  updateConnectButton();

  socket.onopen = () => {
    if (ws !== socket) return;
    isConnected = true; reconnectDelayMs = 1000; lastDataArrivalMs = Date.now();
    dashboardStartTime = Date.now();

    updateConnectButton(); startHeartbeat();
    if (isStopActive) {
      startStopHold();
      setStatus(running ? "CONNECTED & STOPPING MOTORS" : "CONNECTED (PAUSED)", "warn");
      statusNote.textContent = `Connected to ${url} (Emergency STOP active)`;
    } else {
      if (keepSendingSetpoint) {
        if (isAutoSolarMode) updateSolarLoop(false);
        else sendSetpointsNow();
        startSetpointHold();
      }
      setStatus(running ? "CONNECTED & GRAPHING" : "CONNECTED (PAUSED)", "ok");
      statusNote.textContent = `Connected to ${url}`;
    }
  };

  socket.onmessage = async (event) => {
    if (ws !== socket) return;
    const msg = String(event.data).trim();
    if (!msg.startsWith("DATA,")) return;

    const parts = msg.split(",");
    if (parts.length < 4) return;

    if (parts[1].trim() === "" || parts[2].trim() === "") return;
    const angleA = Number(parts[1]); const angleB = Number(parts[2]);
    if (!Number.isFinite(angleA) || !Number.isFinite(angleB)) return;

    lastDataArrivalMs = Date.now();
    if (running) {
      await appendSample(angleA, angleB);
    } else {
      syncRealPanelReadouts(angleA, angleB);
      if (typeof update3DDiagramFromDashboard === "function") update3DDiagramFromDashboard();
    }
  };

  socket.onerror = () => { if (ws === socket) setStatus("CONNECTION ERROR", "error"); };

  socket.onclose = () => {
    if (ws !== socket) return;
    cleanupSocket(); ws = null; isConnected = false; latestRealMotorX = null; latestRealMotorY = null; stopHeartbeat(); stopSetpointHold(); stopStopHold(); updateConnectButton();
    envMotorXVal.textContent = "--";
    envMotorYVal.textContent = "--";
    if (typeof update3DDiagramFromDashboard === "function") update3DDiagramFromDashboard();
    if (wantConnection) { setStatus("DISCONNECTED. RECONNECTING...", "warn"); scheduleReconnect(); }
    else { setStatus("DISCONNECTED", "error"); statusNote.textContent = "Connection closed"; }
  };
}

function disconnectWebSocket() {
  wantConnection = false;
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  stopHeartbeat(); stopSetpointHold(); stopStopHold();
  if (ws) { const socket = ws; ws = null; cleanupSocket(); try { socket.close(); } catch (_) { } }
  isConnected = false; latestRealMotorX = null; latestRealMotorY = null; updateConnectButton(); setStatus("DISCONNECTED", "error"); statusNote.textContent = "Connection closed manually";
  envMotorXVal.textContent = "--";
  envMotorYVal.textContent = "--";
  if (typeof update3DDiagramFromDashboard === "function") update3DDiagramFromDashboard();
}

function scheduleReconnect() {
  if (!wantConnection || reconnectTimer) return;
  const delay = reconnectDelayMs; reconnectDelayMs = Math.min(reconnectDelayMs * 2, 8000);
  statusNote.textContent = `Retrying in ${Math.round(delay / 1000)} s...`;
  reconnectTimer = setTimeout(() => { reconnectTimer = null; if (wantConnection) connectWebSocket(); }, delay);
}

function forceReconnect() {
  if (!wantConnection) return;
  if (ws) { const socket = ws; ws = null; cleanupSocket(); try { socket.close(); } catch (_) { } }
  isConnected = false; latestRealMotorX = null; latestRealMotorY = null; updateConnectButton(); stopHeartbeat(); stopSetpointHold(); stopStopHold();
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  scheduleReconnect();
  envMotorXVal.textContent = "--";
  envMotorYVal.textContent = "--";
  if (typeof update3DDiagramFromDashboard === "function") update3DDiagramFromDashboard();
}

// ============================================================================
// Data Export (CSV)
// ============================================================================
async function downloadCSV() {
  const rows = await dbGetAllSamples();
  if (!rows.length) { alert("No data recorded in CSV. Ensure active commands are sent during transmission."); return; }

  const header = [
    "Date",
    "Time",
    "Setpoint_Motor_X_deg",
    "Real_Motor_X_deg",
    "Setpoint_Motor_Y_deg",
    "Real_Motor_Y_deg",
    "Sun_Azimuth_deg",
    "Panel_Azimuth_deg",
    "Sun_Zenith_deg",
    "Panel_Zenith_deg",
    "Incidence_Angle_deg",
    "Latitude",
    "Longitude",
    "DayLength_hrs",
    "Limit_X_Min_deg",
    "Limit_X_Max_deg",
    "Limit_Y_Min_deg",
    "Limit_Y_Max_deg",
    "Sunrise_DecHrs",
    "Sunset_DecHrs"
  ];
  let csvContent = header.join(",") + "\n";

  rows.forEach(r => {
    r = sampleWithCurrentAxes(r);
    const spTilt = r.setpointTilt !== undefined ? r.setpointTilt : "";
    const spRoll = r.setpointRoll !== undefined ? r.setpointRoll : "";
    const sAz = r.sunAzimuth !== undefined ? r.sunAzimuth : "";
    const pAz = r.panelAzimuth !== undefined ? r.panelAzimuth : "";
    const sZen = r.sunZenith !== undefined ? r.sunZenith : "";
    const pZen = r.panelTilt !== undefined ? r.panelTilt : "";
    const inc = r.incidence !== undefined ? r.incidence : "";
    const latitude = r.latitude !== undefined ? r.latitude : "";
    const longitude = r.longitude !== undefined ? r.longitude : "";
    const dayLength = r.dayLength !== undefined ? r.dayLength : "";
    const limitAMin = r.limitAMin !== undefined ? r.limitAMin : "";
    const limitAMax = r.limitAMax !== undefined ? r.limitAMax : "";
    const limitBMin = r.limitBMin !== undefined ? r.limitBMin : "";
    const limitBMax = r.limitBMax !== undefined ? r.limitBMax : "";
    const sunriseDec = r.sunriseDec !== undefined ? r.sunriseDec : "";
    const sunsetDec = r.sunsetDec !== undefined ? r.sunsetDec : "";
    csvContent += `${r.date},${r.time},${spTilt},${r.motorTilt},${spRoll},${r.motorRoll},${sAz},${pAz},${sZen},${pZen},${inc},${latitude},${longitude},${dayLength},${limitAMin},${limitAMax},${limitBMin},${limitBMax},${sunriseDec},${sunsetDec}\n`;
  });

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a"); link.href = url; link.setAttribute("download", "Solar_Tracker_Data.csv");
  document.body.appendChild(link); link.click(); document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

// ============================================================================
// Canvas Plotting Engine (Theme Aware)
// ============================================================================
function setupCanvasResolution(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const parent = canvas.parentElement;
  const rect = parent.getBoundingClientRect();
  const displayWidth = Math.max(320, Math.floor(rect.width));
  const displayHeight = Math.max(260, Math.floor(rect.height));

  if (canvas.width !== displayWidth * dpr || canvas.height !== displayHeight * dpr) {
    canvas.width = displayWidth * dpr; canvas.height = displayHeight * dpr;
  }
  return { dpr, width: displayWidth, height: displayHeight };
}

function formatChartTime(timestamp, rangeMs) {
  const d = getExperimentParts(new Date(timestamp));
  const pad = (n) => String(n).padStart(2, '0');
  const timeStr = d.time;
  if (rangeMs > 24 * 3600 * 1000) {
    return `${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}`;
  } else if (rangeMs > 60 * 1000) {
    return d.time;
  } else {
    return timeStr;
  }
}

function getXWindow(points) {
  const now = Date.now();
  if (!points.length) return { xMin: now - 30000, xMax: now };
  let xMin = points[0].x;
  let xMax = points[points.length - 1].x;
  if (xMax - xMin < 10000) {
    xMin = xMax - 10000;
  }
  return { xMin, xMax };
}

function drawChart(ctx, canvas, points, lineColor, title, customYMin, customYMax) {
  const { dpr, width, height } = setupCanvasResolution(canvas);

  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.scale(dpr, dpr);

  const padLeft = 70; const padRight = 20; const padTop = 15; const padBottom = 40;
  const plotWidth = width - padLeft - padRight; const plotHeight = height - padTop - padBottom;

  // Determine current theme colors dynamically
  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  const bgFill = isLight ? "#ffffff" : "#0c1218";
  const gridColor = isLight ? "#d1d5db" : "#1c2936";
  const axisTextColor = isLight ? "#000000" : "#9db0c4";
  const borderLineColor = isLight ? "#000000" : "#425466";
  const noDataColor = isLight ? "#1e293b" : "#627285";
  const chartFont = isLight ? '"Times New Roman", Times, serif' : '"Segoe UI", sans-serif';

  ctx.fillStyle = bgFill; ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = gridColor; ctx.lineWidth = 1;

  for (let i = 0; i <= 6; i++) {
    const y = padTop + (plotHeight * i) / 6;
    ctx.beginPath(); ctx.moveTo(padLeft, y); ctx.lineTo(width - padRight, y); ctx.stroke();
  }
  for (let i = 0; i <= 6; i++) {
    const x = padLeft + (plotWidth * i) / 6;
    ctx.beginPath(); ctx.moveTo(x, padTop); ctx.lineTo(x, height - padBottom); ctx.stroke();
  }

  ctx.strokeStyle = borderLineColor; ctx.lineWidth = 1.4; ctx.beginPath();
  ctx.moveTo(padLeft, padTop); ctx.lineTo(padLeft, height - padBottom); ctx.lineTo(width - padRight, height - padBottom); ctx.stroke();

  const yMin = customYMin !== undefined ? customYMin : 45;
  const yMax = customYMax !== undefined ? customYMax : 130;
  const { xMin, xMax } = getXWindow(points);

  ctx.fillStyle = axisTextColor; ctx.font = `12px ${chartFont}`; ctx.textAlign = "right";

  for (let i = 0; i <= 6; i++) {
    const value = yMax - ((yMax - yMin) * i) / 6; const y = padTop + (plotHeight * i) / 6;
    ctx.fillText(value.toFixed(1), padLeft - 8, y + 4);
  }

  ctx.textAlign = "center";
  const rangeMs = xMax - xMin;
  for (let i = 0; i <= 6; i++) {
    const timestamp = xMin + (rangeMs * i) / 6;
    const x = padLeft + (plotWidth * i) / 6;
    ctx.fillText(formatChartTime(timestamp, rangeMs), x, height - padBottom + 18);
  }

  if (!points.length) {
    ctx.fillStyle = noDataColor; ctx.font = `14px ${chartFont}`; ctx.textAlign = "center";
    ctx.fillText("No data available", padLeft + plotWidth / 2, padTop + plotHeight / 2); return;
  }

  const xScale = plotWidth / Math.max(0.0001, xMax - xMin || 1);
  const yScale = plotHeight / Math.max(0.0001, yMax - yMin);

  ctx.save(); ctx.beginPath(); ctx.rect(padLeft, padTop, plotWidth, plotHeight); ctx.clip();

  // Render Setpoint Line if available
  if (points.length && points[0].sp !== undefined) {
    ctx.strokeStyle = lineColor === "#00d4ff" || lineColor === "#0284c7" ? "rgba(2, 132, 199, 0.5)" : "rgba(225, 29, 72, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    points.forEach((p, index) => {
      const x = padLeft + (p.x - xMin) * xScale;
      const y = padTop + plotHeight - (p.sp - yMin) * yScale;
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Render Real Trajectory Line
  ctx.strokeStyle = lineColor; ctx.lineWidth = 2; ctx.beginPath();
  points.forEach((p, index) => {
    const x = padLeft + (p.x - xMin) * xScale; const y = padTop + plotHeight - (p.y - yMin) * yScale;
    if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();

  const last = points[points.length - 1];
  const lastX = padLeft + (last.x - xMin) * xScale;
  const lastY = padTop + plotHeight - (last.y - yMin) * yScale;
  ctx.fillStyle = lineColor; ctx.beginPath(); ctx.arc(lastX, lastY, 4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  ctx.textAlign = "right"; ctx.font = `13px ${chartFont}`; ctx.fillStyle = lineColor;
  let labelText = `Latest: ${last.y.toFixed(2)}°`;
  if (last.sp !== undefined) {
    labelText = `Setpoint: ${last.sp.toFixed(1)}° | Real: ${last.y.toFixed(2)}°`;
  }
  ctx.fillText(labelText, width - 22, 12);
}

function drawAll() {
  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  const cyanCol = isLight ? "#0284c7" : "#00d4ff";
  const pinkCol = isLight ? "#e11d48" : "#ff6f91";
  const yellowCol = isLight ? "#b45309" : "#f1c40f";
  const orangeCol = isLight ? "#d97706" : "#e67e22";
  const greenCol = isLight ? "#059669" : "#3ddc97";

  const limits = getMechanicalLimits();
  drawChart(ctxA, canvasA, graphDataA, cyanCol, "", limits.minA - 5, limits.maxA + 5);
  drawChart(ctxB, canvasB, graphDataB, pinkCol, "", limits.minB - 5, limits.maxB + 5);
  drawChart(ctxAzimut, canvasAzimut, graphDataAzimut, yellowCol, "", -180, 180);
  drawChart(ctxZenit, canvasZenit, graphDataZenit, orangeCol, "", 0, 180);
  drawChart(ctxPanelAzimut, canvasPanelAzimut, graphDataPanelAzimut, yellowCol, "", -180, 180);
  drawChart(ctxPanelZenit, canvasPanelZenit, graphDataPanelZenit, orangeCol, "", 0, 180);
  drawChart(ctxIncidencia, canvasIncidencia, graphDataIncidencia, greenCol, "", 0, 90);
}

// ============================================================================
// Interactive Modal Engine
// ============================================================================
let modalRenderedPoints = [];

async function openModal(chartType) {
  document.getElementById('chart-modal').style.display = 'flex';
  const modalCanvas = document.getElementById('modal-canvas');
  const ctxModal = modalCanvas.getContext('2d');

  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  const cyanCol = isLight ? "#0284c7" : "#00d4ff";
  const pinkCol = isLight ? "#e11d48" : "#ff6f91";
  const yellowCol = isLight ? "#b45309" : "#f1c40f";
  const orangeCol = isLight ? "#d97706" : "#e67e22";
  const greenCol = isLight ? "#059669" : "#3ddc97";

  let title = ""; let color = ""; let yMin = 0; let yMax = 360;

  const limits = getMechanicalLimits();
  if (chartType === 'A') { title = "Motor X - Setpoint vs Real (Historical)"; color = cyanCol; yMin = limits.minA - 5; yMax = limits.maxA + 5; }
  if (chartType === 'B') { title = "Motor Y - Setpoint vs Real (Historical)"; color = pinkCol; yMin = limits.minB - 5; yMax = limits.maxB + 5; }
  if (chartType === 'AZ') { title = "Sun Azimuth (Theoretical) - Full History"; color = yellowCol; yMin = -180; yMax = 180; }
  if (chartType === 'ZE') { title = "Sun Zenith (Theoretical) - Full History"; color = orangeCol; yMin = 0; yMax = 180; }
  if (chartType === 'PAZ') { title = "Panel Azimuth - Setpoint vs Real (Historical)"; color = yellowCol; yMin = -180; yMax = 180; }
  if (chartType === 'PZE') { title = "Panel Zenith - Setpoint vs Real (Historical)"; color = orangeCol; yMin = 0; yMax = 180; }
  if (chartType === 'INC') { title = "Incidence Angle - Full History"; color = greenCol; yMin = 0; yMax = 90; }

  document.getElementById('modal-title').textContent = title;

  const rows = await dbGetAllSamples();
  const mappedPoints = [];

  rows.forEach((r, i) => {
    r = sampleWithCurrentAxes(r);
    let yValReal = 0;
    let yValSetpoint = undefined;

    if (chartType === 'A') {
      yValReal = parseFloat(r.motorTilt);
      yValSetpoint = parseFloat(r.setpointTilt);
    } else if (chartType === 'B') {
      yValReal = parseFloat(r.motorRoll);
      yValSetpoint = parseFloat(r.setpointRoll);
    } else if (chartType === 'AZ') {
      yValReal = parseFloat(r.sunAzimuth);
    } else if (chartType === 'ZE') {
      yValReal = parseFloat(r.sunZenith);
    } else if (chartType === 'PAZ') {
      yValReal = parseFloat(r.panelAzimuth);
      yValSetpoint = parseFloat(r.sunAzimuth);
    } else if (chartType === 'PZE') {
      yValReal = parseFloat(r.panelTilt);
      yValSetpoint = parseFloat(r.sunZenith);
    } else if (chartType === 'INC') {
      yValReal = parseFloat(r.incidence);
    }

    // UTC instants are internal metadata only; exported CSV columns stay unchanged.
    let timestamp = Number.isFinite(r.recordedAtMs) ? r.recordedAtMs
      : Date.parse(r.date + "T" + r.time + "Z") - currentTzOffset * 3600000;
    if (isNaN(timestamp)) {
      const dParts = r.date.split("-");
      const tParts = r.time.split(":");
      if (dParts.length === 3 && tParts.length === 3) {
        timestamp = Date.UTC(
          parseInt(dParts[0]),
          parseInt(dParts[1]) - 1,
          parseInt(dParts[2]),
          parseInt(tParts[0]),
          parseInt(tParts[1]),
          parseInt(tParts[2])
        ) - currentTzOffset * 3600000;
      } else {
        timestamp = i * 1000;
      }
    }

    mappedPoints.push({
      x: timestamp,
      yReal: yValReal,
      ySetpoint: yValSetpoint,
      timeStr: `${getExperimentParts(new Date(timestamp)).date} ${getExperimentParts(new Date(timestamp)).time}`
    });
  });

  // Sort chronologically to prevent return line crossing
  mappedPoints.sort((a, b) => a.x - b.x);

  const { dpr, width, height } = setupCanvasResolution(modalCanvas);
  ctxModal.setTransform(1, 0, 0, 1, 0, 0);
  ctxModal.clearRect(0, 0, modalCanvas.width, modalCanvas.height);
  ctxModal.scale(dpr, dpr);

  const padLeft = 80; const padRight = 30; const padTop = 30; const padBottom = 60;
  const plotWidth = width - padLeft - padRight; const plotHeight = height - padTop - padBottom;

  const bgFill = isLight ? "#ffffff" : "#0c1218";
  const gridColor = isLight ? "#d1d5db" : "#1c2936";
  const axisTextColor = isLight ? "#000000" : "#9db0c4";
  const axisLineColor = isLight ? "#000000" : "#425466";
  const modalFont = isLight ? '"Times New Roman", Times, serif' : '"Segoe UI", sans-serif';

  ctxModal.fillStyle = bgFill; ctxModal.fillRect(0, 0, width, height);
  ctxModal.strokeStyle = gridColor; ctxModal.lineWidth = 1;

  for (let i = 0; i <= 6; i++) {
    const y = padTop + (plotHeight * i) / 6;
    ctxModal.beginPath(); ctxModal.moveTo(padLeft, y); ctxModal.lineTo(width - padRight, y); ctxModal.stroke();
  }

  ctxModal.strokeStyle = axisLineColor; ctxModal.lineWidth = 1.4; ctxModal.beginPath();
  ctxModal.moveTo(padLeft, padTop); ctxModal.lineTo(padLeft, height - padBottom); ctxModal.lineTo(width - padRight, height - padBottom); ctxModal.stroke();

  const { xMin, xMax } = getXWindow(mappedPoints);
  const xScale = plotWidth / Math.max(0.0001, xMax - xMin || 1);
  const yScale = plotHeight / Math.max(0.0001, yMax - yMin);

  ctxModal.fillStyle = axisTextColor; ctxModal.font = `13px ${modalFont}`; ctxModal.textAlign = "right";
  for (let i = 0; i <= 6; i++) {
    const value = yMax - ((yMax - yMin) * i) / 6;
    const y = padTop + (plotHeight * i) / 6;
    ctxModal.fillText(value.toFixed(1), padLeft - 10, y + 4);
  }

  ctxModal.textAlign = "center";
  const rangeMs = xMax - xMin;
  for (let i = 0; i <= 6; i++) {
    const timestamp = xMin + (rangeMs * i) / 6;
    const xPos = padLeft + (plotWidth * i) / 6;
    ctxModal.fillText(formatChartTime(timestamp, rangeMs), xPos, height - padBottom + 24);
  }

  ctxModal.fillStyle = axisTextColor; ctxModal.font = `13px ${modalFont}`; ctxModal.textAlign = "center";
  ctxModal.fillText("Timestamp", padLeft + plotWidth / 2, height - 12);

  modalRenderedPoints = [];

  if (mappedPoints.length) {
    ctxModal.save(); ctxModal.beginPath(); ctxModal.rect(padLeft, padTop, plotWidth, plotHeight); ctxModal.clip();

    // Draw Setpoint if available
    if (mappedPoints[0].ySetpoint !== undefined) {
      let spColor = "rgba(225, 29, 72, 0.4)";
      if (chartType === 'A') spColor = "rgba(2, 132, 199, 0.4)";
      else if (chartType === 'PAZ') spColor = "rgba(180, 83, 9, 0.4)";
      else if (chartType === 'PZE') spColor = "rgba(217, 119, 6, 0.4)";

      ctxModal.strokeStyle = spColor;
      ctxModal.lineWidth = 1.5;
      ctxModal.setLineDash([4, 4]);
      ctxModal.beginPath();
      mappedPoints.forEach((p, index) => {
        const px = padLeft + (p.x - xMin) * xScale;
        const py = padTop + plotHeight - (p.ySetpoint - yMin) * yScale;
        if (index === 0) ctxModal.moveTo(px, py); else ctxModal.lineTo(px, py);
      });
      ctxModal.stroke();
      ctxModal.setLineDash([]);
    }

    // Draw Real Trajectory
    ctxModal.strokeStyle = color; ctxModal.lineWidth = 2; ctxModal.beginPath();
    mappedPoints.forEach((p, index) => {
      const px = padLeft + (p.x - xMin) * xScale;
      const py = padTop + plotHeight - (p.yReal - yMin) * yScale;
      if (index === 0) ctxModal.moveTo(px, py); else ctxModal.lineTo(px, py);

      modalRenderedPoints.push({
        cssX: px / dpr,
        cssY: py / dpr,
        realX: p.timeStr,
        realY: p.yReal,
        setpointY: p.ySetpoint
      });
    });
    ctxModal.stroke(); ctxModal.restore();
  }
}

function closeModal() {
  document.getElementById('chart-modal').style.display = 'none';
  document.getElementById('chart-tooltip').style.display = 'none';
}

document.getElementById('modal-canvas').addEventListener('click', (e) => {
  if (!modalRenderedPoints.length) return;
  const tooltip = document.getElementById('chart-tooltip');
  const mx = e.offsetX; const my = e.offsetY;

  let closest = null; let minDist = Infinity;
  modalRenderedPoints.forEach(p => {
    const dx = p.cssX - mx; const dy = p.cssY - my;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < minDist) { minDist = dist; closest = p; }
  });

  if (closest && minDist < 40) {
    tooltip.style.display = 'block';
    tooltip.style.left = closest.cssX + 'px';
    tooltip.style.top = (closest.cssY - 20) + 'px';
    let htmlContent = `Time: ${closest.realX}<br>`;
    if (closest.setpointY !== undefined && !isNaN(closest.setpointY)) {
      htmlContent += `Setpoint: ${closest.setpointY.toFixed(2)}°<br>Real: ${closest.realY.toFixed(2)}°`;
    } else {
      htmlContent += `Value: ${closest.realY.toFixed(2)}°`;
    }
    tooltip.innerHTML = htmlContent;
  } else {
    tooltip.style.display = 'none';
  }
});

if (btnConnect) {
  btnConnect.addEventListener("click", () => {
    wantConnection = true;
    connectWebSocket();
  });
}

if (btnDisconnect) {
  btnDisconnect.addEventListener("click", () => {
    disconnectWebSocket();
  });
}

btnToggle.addEventListener("click", () => {
  running = !running; updateToggleButton();
  if (isConnected) setStatus(running ? "CONNECTED & GRAPHING" : "CONNECTED (PAUSED)", running ? "ok" : "warn");
  queueDraw();
});

btnReset.addEventListener("click", async () => { await clearAllData(); });
btnDownload.addEventListener("click", async () => { await downloadCSV(); });
btnSend.addEventListener("click", () => {
  if (isStopActive) deactivateStopMode();
  isAutoSolarMode = false;
  updateModeUI();
  activateSetpointHold();
  saveMeta();
});
window.addEventListener("resize", queueDraw);

[limAMin, limAMax, limBMin, limBMax].forEach(el => {
  el.addEventListener("input", () => {
    updateNightUI();
    const limits = getMechanicalLimits();

    if (spAInput && spAInput.type === "number") {
      spAInput.min = String(limits.minA); spAInput.max = String(limits.maxA);
    }
    if (spBInput && spBInput.type === "number") {
      spBInput.min = String(limits.minB); spBInput.max = String(limits.maxB);
    }

    if (spAInput && spAInput.value !== "--" && spAInput.value !== "") {
      const valA = parseFloat(spAInput.value);
      if (!isNaN(valA)) {
        const clampedA = Math.max(limits.minA, Math.min(limits.maxA, valA));
        spAInput.value = clampedA.toFixed(1);
        lastSetpointA = clampedA;
      }
    }
    if (spBInput && spBInput.value !== "--" && spBInput.value !== "") {
      const valB = parseFloat(spBInput.value);
      if (!isNaN(valB)) {
        const clampedB = Math.max(limits.minB, Math.min(limits.maxB, valB));
        spBInput.value = clampedB.toFixed(1);
        lastSetpointB = clampedB;
      }
    }
    if (ws && ws.readyState === WebSocket.OPEN && keepSendingSetpoint) {
      sendSetpointsNow();
    }
    saveMeta();
  });
});

[spAInput, spBInput].forEach(el => {
  if (!el) return;
  el.addEventListener("change", () => {
    if (el.value === "--" || !el.value) return;
    const isA = (el === spAInput);
    const limits = getMechanicalLimits();
    const minVal = isA ? limits.minA : limits.minB;
    const maxVal = isA ? limits.maxA : limits.maxB;
    const val = parseFloat(el.value);
    if (!isNaN(val)) {
      const clamped = Math.max(minVal, Math.min(maxVal, val));
      el.value = clamped.toFixed(1);
      if (isA) lastSetpointA = clamped;
      else lastSetpointB = clamped;
      if (ws && ws.readyState === WebSocket.OPEN && keepSendingSetpoint) {
        sendSetpointsNow();
      }
      if (typeof update3DDiagramFromDashboard === "function") update3DDiagramFromDashboard();
    }
  });
});

function saveMeta() {
  try {
    localStorage.setItem(META_KEY, JSON.stringify({
      ip: ipInput.value.trim(), running, wantConnection, keepSendingSetpoint,
      isAutoSolarMode, isCalibratorMode, isStopActive,
      kinematicsVersion: KINEMATICS_VERSION,
      isNightAuto: cbNightAuto.checked,
      nightMotX: numberOr(nightMotXInput.value, 106.4),
      nightMotY: numberOr(nightMotYInput.value, 90.0),
      lastSetpointA, lastSetpointB, totalCsvSamples,
      experimentGmt: currentTzOffset,
      simSpeedIndex,
      lastTemp: document.getElementById("env-temp").textContent,
      lastPres: document.getElementById("env-pres").textContent,
      lA_min: limAMin.value, lA_max: limAMax.value,
      lB_min: limBMin.value, lB_max: limBMax.value
    }));
  } catch (_) { }
}

function loadMeta() {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== "object") return;
    const meta = migrateAxisSettings(saved);
    const gmt = numberOr(meta.experimentGmt, -5);
    currentTzOffset = gmt >= -12 && gmt <= 14 && Math.abs(gmt * 4 - Math.round(gmt * 4)) < 1e-9 ? gmt : -5;
    experimentGmtInput.value = String(currentTzOffset);
    if (typeof meta.ip === "string" && meta.ip.trim()) ipInput.value = meta.ip.trim();
    running = meta.running !== false; wantConnection = meta.wantConnection === true; keepSendingSetpoint = meta.keepSendingSetpoint === true;
    isAutoSolarMode = meta.isAutoSolarMode === true;
    isCalibratorMode = meta.isCalibratorMode === true;
    isStopActive = meta.isStopActive === true;
    if (isStopActive) keepSendingSetpoint = false;
    lastSetpointA = numberOr(meta.lastSetpointA, 90); lastSetpointB = numberOr(meta.lastSetpointB, 90);
    spAInput.value = String(lastSetpointA); spBInput.value = String(lastSetpointB);

    cbNightAuto.checked = meta.isNightAuto !== false;
    nightMotXInput.value = String(meta.nightMotX ?? 106.4);
    nightMotYInput.value = String(meta.nightMotY ?? 90.0);

    if (typeof meta.simSpeedIndex === "number" && meta.simSpeedIndex >= 0 && meta.simSpeedIndex < SPEED_LEVELS.length) {
      simSpeedIndex = meta.simSpeedIndex;
    }
    updateSimSpeedDisplay();
    if (meta.lastTemp) document.getElementById("env-temp").textContent = meta.lastTemp;
    if (meta.lastPres) document.getElementById("env-pres").textContent = meta.lastPres;

    limAMin.value = String(numberOr(meta.lA_min, numberOr(limAMin.value, DEFAULT_MECHANICAL_LIMITS.minA)));
    limAMax.value = String(numberOr(meta.lA_max, numberOr(limAMax.value, DEFAULT_MECHANICAL_LIMITS.maxA)));
    limBMin.value = String(numberOr(meta.lB_min, numberOr(limBMin.value, DEFAULT_MECHANICAL_LIMITS.minB)));
    limBMax.value = String(numberOr(meta.lB_max, numberOr(limBMax.value, DEFAULT_MECHANICAL_LIMITS.maxB)));

    const limits = getMechanicalLimits();
    const clampedA = Math.max(limits.minA, Math.min(limits.maxA, lastSetpointA));
    const clampedB = Math.max(limits.minB, Math.min(limits.maxB, lastSetpointB));
    lastSetpointA = clampedA;
    lastSetpointB = clampedB;
    if (spAInput && spAInput.value !== "--" && spAInput.value !== "") {
      spAInput.value = String(clampedA.toFixed(1));
    }
    if (spBInput && spBInput.value !== "--" && spBInput.value !== "") {
      spBInput.value = String(clampedB.toFixed(1));
    }

    updateModeUI();
    updateNightUI();
    if (saved.kinematicsVersion !== meta.kinematicsVersion) saveMeta();
  } catch (_) { }
}

async function initApp() {
  initTheme();
  loadMeta();
  document.getElementById("env-gmt").textContent = `GMT${currentTzOffset >= 0 ? '+' : ''}${currentTzOffset}`;

  updateModeUI();
  updateConnectButton(); updateToggleButton();
  if (typeof updateTestModeLockUI === "function") updateTestModeLockUI();
  db = await openDatabase(); totalCsvSamples = await dbCountSamples(); updateSampleCounter();

  drawAll();
  updateSolarLoop();
}

// ============================================================================
// NREL SPA Solar Position Algorithm & Analog Test Clock Controls
// ============================================================================
const btnAutoSolar = document.getElementById("btn-auto-solar");
const locLat = document.getElementById("loc-lat");
const locLon = document.getElementById("loc-lon");
const locAlt = document.getElementById("loc-alt");

const envTime = document.getElementById("env-time");
const envDate = document.getElementById("env-date");
const envTemp = document.getElementById("env-temp");
const envPres = document.getElementById("env-pres");
const envSunrise = document.getElementById("env-sunrise");
const envSunset = document.getElementById("env-sunset");
const envDuration = document.getElementById("env-duration");

const modeStatus = document.getElementById("mode-status");

const cbNightAuto = document.getElementById("cb-night-auto");
const nightMotXInput = document.getElementById("night-mot-x");
const nightMotYInput = document.getElementById("night-mot-y");
const nightAzInput = document.getElementById("night-az");
const nightZenInput = document.getElementById("night-zen");

const cbManualTime = document.getElementById("cb-manual-time");
const cbTimeSim = document.getElementById("cb-time-sim");
const manualClockContainer = document.getElementById("manual-clock-container");
const testDate = document.getElementById("test-date");

const btnSpeedMinus = document.getElementById("btn-speed-minus");
const btnSpeedPlus = document.getElementById("btn-speed-plus");
const simSpeedDisp = document.getElementById("sim-speed-disp");

const SPEED_LEVELS = [
  { label: "1s", sec: 1 },
  { label: "2s", sec: 2 },
  { label: "5s", sec: 5 },
  { label: "10s", sec: 10 },
  { label: "30s", sec: 30 },
  { label: "1 min", sec: 60 },
  { label: "2 min", sec: 120 },
  { label: "3 min", sec: 180 },
  { label: "4 min", sec: 240 },
  { label: "5 min", sec: 300 },
  { label: "6 min", sec: 360 },
  { label: "7 min", sec: 420 },
  { label: "8 min", sec: 480 }
];

let isAutoSolarMode = false;
let isTimeSimulation = false;
let simHour = 12;
let simMin = 0;
let simSec = 0;
let simSpeedIndex = 12; // Defaults to "8 min"

function updateSimSpeedDisplay() {
  if (simSpeedDisp && SPEED_LEVELS[simSpeedIndex]) {
    simSpeedDisp.textContent = SPEED_LEVELS[simSpeedIndex].label;
  }
}

experimentGmtInput.addEventListener("change", () => {
  const value = numberOr(experimentGmtInput.value, NaN);
  if (!Number.isFinite(value) || value < -12 || value > 14 || Math.abs(value * 4 - Math.round(value * 4)) > 1e-9) {
    experimentGmtInput.value = String(currentTzOffset);
    return;
  }
  currentTzOffset = value;
  experimentGmtInput.value = String(value);
  updateSolarLoop(false);
  saveMeta();
});

locLat.addEventListener("change", fetchWeather);
locLat.addEventListener("change", () => { updateNightUI(); saveMeta(); });
locLon.addEventListener("change", fetchWeather);

cbNightAuto.addEventListener("change", () => {
  updateNightUI();
  saveMeta();
});

[nightMotXInput, nightMotYInput].forEach(el => {
  el.addEventListener("change", () => {
    updateNightUI();
    saveMeta();
  });
});

btnSpeedMinus.addEventListener("click", () => {
  if (!cbManualTime.checked) return;
  if (simSpeedIndex > 0) {
    simSpeedIndex--;
    updateSimSpeedDisplay();
    saveMeta();
  }
});

btnSpeedPlus.addEventListener("click", () => {
  if (!cbManualTime.checked) return;
  if (simSpeedIndex < SPEED_LEVELS.length - 1) {
    simSpeedIndex++;
    updateSimSpeedDisplay();
    saveMeta();
  }
});

function renderDialHour() {
  const hand = document.getElementById("hand-hour");
  const valDisp = document.getElementById("val-hour");
  let fractionalHour = simHour + (simMin / 60) + (simSec / 3600);
  let angle = (fractionalHour / 24) * 360;
  hand.style.transform = `rotate(${angle}deg)`;
  valDisp.textContent = String(Math.floor(simHour)).padStart(2, '0') + ' h';
}

function renderDialMin() {
  const hand = document.getElementById("hand-min");
  const valDisp = document.getElementById("val-min");
  let fractionalMin = simMin + (simSec / 60);
  let angle = (fractionalMin / 60) * 360;
  hand.style.transform = `rotate(${angle}deg)`;
  valDisp.textContent = String(Math.floor(simMin)).padStart(2, '0') + ' m';
}

function updateTestModeLockUI() {
  const enabled = Boolean(cbManualTime && cbManualTime.checked);
  if (manualClockContainer) {
    manualClockContainer.style.display = "block";
    manualClockContainer.classList.toggle("clock-locked", !enabled);
  }
  if (testDate) testDate.disabled = !enabled;
  if (btnSpeedMinus) btnSpeedMinus.disabled = !enabled;
  if (btnSpeedPlus) btnSpeedPlus.disabled = !enabled;
  if (cbTimeSim) {
    cbTimeSim.disabled = !enabled;
    if (!enabled) {
      cbTimeSim.checked = false;
      isTimeSimulation = false;
    }
  }
  const dialHour = document.getElementById("dial-hour");
  const dialMin = document.getElementById("dial-min");
  if (dialHour) dialHour.classList.toggle("locked-dial", !enabled || isTimeSimulation);
  if (dialMin) dialMin.classList.toggle("locked-dial", !enabled || isTimeSimulation);
}

cbManualTime.addEventListener("change", (e) => {
  if (e.target.checked) {
    const clock = getExperimentParts(new Date());
    if (!testDate.value) testDate.value = clock.date;
    simHour = clock.hour;
    simMin = clock.minute;
    simSec = clock.second;
    cbTimeSim.checked = false;
    isTimeSimulation = false;
    renderDialHour();
    renderDialMin();
  }
  updateTestModeLockUI();
  updateSolarLoop();
});

cbTimeSim.addEventListener("change", (e) => {
  if (!cbManualTime.checked) {
    e.target.checked = false;
    isTimeSimulation = false;
    updateTestModeLockUI();
    return;
  }
  isTimeSimulation = e.target.checked;
  updateTestModeLockUI();
});

if (testDate) {
  testDate.addEventListener("change", () => {
    if (!cbManualTime.checked) return;
    updateSolarLoop();
  });
}

function setupDial(dialId, isHour) {
  const dial = document.getElementById(dialId);
  let isDragging = false;
  let lastAngle = 0;

  function start(e) {
    if (!cbManualTime.checked || isTimeSimulation) return;
    isDragging = true;
    const rect = dial.getBoundingClientRect(); const cx = rect.left + rect.width / 2; const cy = rect.top + rect.height / 2;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX; const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    let angle = Math.atan2(clientY - cy, clientX - cx) * 180 / Math.PI + 90;
    if (angle < 0) angle += 360;
    lastAngle = angle;
  }

  function doDrag(e) {
    if (!isDragging) return;
    e.preventDefault();
    const rect = dial.getBoundingClientRect(); const cx = rect.left + rect.width / 2; const cy = rect.top + rect.height / 2;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX; const clientY = e.touches ? e.touches[0].clientY : e.clientY;

    let angle = Math.atan2(clientY - cy, clientX - cx) * 180 / Math.PI + 90;
    if (angle < 0) angle += 360;

    let delta = angle - lastAngle;
    if (delta > 180) delta -= 360; if (delta < -180) delta += 360;

    lastAngle = angle;

    let deltaMin = isHour ? (delta * 4) : (delta / 6);
    simMin += deltaMin;

    while (simMin >= 60) { simMin -= 60; simHour += 1; }
    while (simMin < 0) { simMin += 60; simHour -= 1; }

    while (simHour >= 24) {
      simHour -= 24;
      shiftSimulationDate(1);
    }
    while (simHour < 0) {
      simHour += 24;
      shiftSimulationDate(-1);
    }

    renderDialHour();
    renderDialMin();
    updateSolarLoop();
  }

  function end() { isDragging = false; }
  dial.addEventListener("mousedown", start); dial.addEventListener("touchstart", start, { passive: false });
  window.addEventListener("mousemove", doDrag); window.addEventListener("touchmove", doDrag, { passive: false });
  window.addEventListener("mouseup", end); window.addEventListener("touchend", end);
}

setupDial("dial-hour", true);
setupDial("dial-min", false);

function convertCoordsToMotorAngles(azimuthDeg, zenithDeg, safeMinA, safeMaxA, safeMinB, safeMaxB) {
  const rad = Math.PI / 180;
  const az = normalizeAngle(azimuthDeg) * rad;
  const zen = Math.max(0, Math.min(180, zenithDeg)) * rad;
  // Mismo marco y ecuaciones que InverseKinematics de Simulink: O, S, Arriba.
  const sx = -Math.sin(zen) * Math.sin(az);
  const sy = -Math.sin(zen) * Math.cos(az);
  const sz = Math.cos(zen);
  const idealY = Math.hypot(sx, sz) < 1e-12 ? 90 : Math.atan2(sz, -sx) / rad;
  const motorYAngle = Math.max(safeMinB, Math.min(safeMaxB, idealY));
  // Recalcular X teniendo en cuenta el limite alcanzado por Y.
  const proyeccion = Math.max(0, -sx * Math.cos(motorYAngle * rad) + sz * Math.sin(motorYAngle * rad));
  const idealX = Math.hypot(proyeccion, sy) < 1e-12 ? 90 : Math.atan2(proyeccion, sy) / rad;
  const motorXAngle = Math.max(safeMinA, Math.min(safeMaxA, idealX));

  return { motorXAngle, motorYAngle };
}

function controlPanelLimitesAbsolutos(azimuthDeg, zenithDeg, currentDecHour, sunriseDec, sunsetDec) {
  const limits = getMechanicalLimits();
  const safeMinA = limits.minA;
  const safeMaxA = limits.maxA;
  const safeMinB = limits.minB;
  const safeMaxB = limits.maxB;

  // A fixed experiment GMT may put sunrise or sunset on an adjacent date.
  // Compare civil hours on a 24-hour circle, including daylight across midnight.
  const wrapHour = hour => ((hour % 24) + 24) % 24;
  const hour = wrapHour(currentDecHour);
  const rise = wrapHour(sunriseDec), set = wrapHour(sunsetDec);
  const daylight = sunsetDec - sunriseDec >= 24 - 1e-9 ||
    (rise <= set ? hour >= rise && hour <= set : hour >= rise || hour <= set);
  if (!daylight || zenithDeg > 90) {
    if (cbNightAuto.checked) {
      const lat = parseFloat(locLat.value) || 0;
      return convertCoordsToMotorAngles(lat < 0 ? 0 : 180, Math.min(90, Math.abs(lat)),
        safeMinA, safeMaxA, safeMinB, safeMaxB);
    }
    const rawX = numberOr(nightMotXInput.value, 90.0);
    const rawY = numberOr(nightMotYInput.value, 90.0);
    const motorXAngle = Math.max(Math.min(rawX, safeMaxA), safeMinA);
    const motorYAngle = Math.max(Math.min(rawY, safeMaxB), safeMinB);
    return { motorXAngle, motorYAngle };
  }

  return convertCoordsToMotorAngles(azimuthDeg, zenithDeg, safeMinA, safeMaxA, safeMinB, safeMaxB);
}

function SPA_Algoritmo(Year, Month, Day, Hour, Minute, Second, Timezone, Delta_T, Lat, Lon, Elev, Pres, Temp) {
  const DEG2RAD = Math.PI / 180; const RAD2DEG = 180 / Math.PI;
  const sind = (deg) => Math.sin(deg * DEG2RAD); const cosd = (deg) => Math.cos(deg * DEG2RAD);
  const tand = (deg) => Math.tan(deg * DEG2RAD); const asind = (val) => Math.asin(val) * RAD2DEG;
  const acosd = (val) => Math.acos(val) * RAD2DEG; const atan2d = (y, x) => Math.atan2(y, x) * RAD2DEG;
  const mod = (a, b) => ((a % b) + b) % b;

  let UT_Hour = Hour - Timezone;
  let Y = Year, M = Month;
  if (M <= 2) { Y -= 1; M += 12; }
  let D = Day + (UT_Hour + Minute / 60 + Second / 3600) / 24;
  let A = Math.floor(Y / 100); let B = 2 - A + Math.floor(A / 4);
  let JD = Math.floor(365.25 * (Y + 4716)) + Math.floor(30.6001 * (M + 1)) + D + B - 1524.5;
  let JDE = JD + (Delta_T / 86400); let JC = (JD - 2451545) / 36525; let JCE = (JDE - 2451545) / 36525; let JME = JCE / 10;

  const sumT = (terms) => { let s = 0; for (let i = 0; i < terms.length; i++) s += terms[i][0] * Math.cos(terms[i][1] + terms[i][2] * JME); return s; };
  const L0 = [[175347046, 0, 0], [3341656, 4.6692568, 6283.07585], [34894, 4.6261, 12566.1517], [3497, 2.7441, 5753.3849]];
  const L1 = [[628331966747, 0, 0], [206059, 2.678235, 6283.07585]]; const L2 = [[52919, 0, 0], [8720, 1.0721, 6283.0758]];
  const L3 = [[289, 5.844, 6283.076]]; const L4 = [[114, 3.142, 0]]; const L5 = [[1, 3.14, 0]];
  let L_rad = (sumT(L0) + sumT(L1) * JME + sumT(L2) * Math.pow(JME, 2) + sumT(L3) * Math.pow(JME, 3) + sumT(L4) * Math.pow(JME, 4) + sumT(L5) * Math.pow(JME, 5)) / Math.pow(10, 8);
  let L_deg = mod(L_rad * RAD2DEG, 360);

  const B0 = [[280, 3.199, 84334.662], [102, 5.422, 5507.553]]; const B1 = [[9, 3.9, 5507.55]];
  let B_deg = ((sumT(B0) + sumT(B1) * JME) / Math.pow(10, 8)) * RAD2DEG;
  const R0 = [[100013989, 0, 0], [1670700, 3.0984635, 6283.07585]]; const R1 = [[103019, 1.10749, 6283.07585]]; const R2 = [[4359, 5.7846, 6283.0758]];
  let R = (sumT(R0) + sumT(R1) * JME + sumT(R2) * Math.pow(JME, 2)) / Math.pow(10, 8);

  let Theta = mod(L_deg + 180, 360); let Beta = -B_deg;
  let X4 = 125.04452 - 1934.136261 * JCE + 0.0020708 * Math.pow(JCE, 2);
  let Eps0_sec = 84381.448 - 4680.93 * JME - 1.55 * Math.pow(JME, 2) + 1999.25 * Math.pow(JME, 3);
  let Del_Psi = (-171996 - 174.2 * JCE) * Math.sin(X4 * DEG2RAD) / 36000000;
  let Del_Eps = (92025 + 8.9 * JCE) * Math.cos(X4 * DEG2RAD) / 36000000;
  let Eps = (Eps0_sec / 3600) + Del_Eps;
  let Del_Tau = -20.4898 / (3600 * R); let Lambda = Theta + Del_Psi + Del_Tau;

  let Nu0 = 280.46061837 + 360.98564736629 * (JD - 2451545) + 0.000387933 * Math.pow(JC, 2);
  let Nu = mod(Nu0 + Del_Psi * cosd(Eps), 360);
  let Alpha = mod(atan2d(sind(Lambda) * cosd(Eps) - tand(Beta) * sind(Eps), cosd(Lambda)), 360);
  let Delta = asind(sind(Beta) * cosd(Eps) + cosd(Beta) * sind(Eps) * sind(Lambda));
  let H = mod(Nu + Lon - Alpha, 360);

  let Xi = 8.794 / (3600 * R); let u = Math.atan(0.99664719 * Math.tan(Lat * DEG2RAD));
  let x = Math.cos(u) + (Elev / 6378140) * cosd(Lat); let y = 0.99664719 * Math.sin(u) + (Elev / 6378140) * sind(Lat);
  let Del_Alpha = atan2d(-x * sind(Xi) * sind(H), cosd(Delta) - x * sind(Xi) * cosd(H));
  let H_prime = H - Del_Alpha; let Delta_prime = atan2d((sind(Delta) - y * sind(Xi)) * cosd(Del_Alpha), cosd(Delta) - x * sind(Xi) * cosd(H));

  let e0 = asind(sind(Lat) * sind(Delta_prime) + cosd(Lat) * cosd(Delta_prime) * cosd(H_prime));
  let Del_e = (Pres / 1010) * (283 / (273 + Temp)) * (1.02 / (60 * Math.tan((e0 + 10.3 / (e0 + 5.11)) * DEG2RAD)));
  let Zenith = 90 - (e0 + Del_e);
  let Gamma = atan2d(sind(H_prime), cosd(H_prime) * sind(Lat) - tand(Delta_prime) * cosd(Lat));
  let Azimuth = mod(Gamma + 180, 360);

  let argumento_acos = (sind(-0.8333) - sind(Lat) * sind(Delta)) / (cosd(Lat) * cosd(Delta));
  let H0 = 0; if (argumento_acos > 1) { H0 = 0; } else if (argumento_acos < -1) { H0 = 180; } else { H0 = acosd(argumento_acos); }

  let Duracion = (H0 * 2) / 15;
  let M_eot = mod(280.4664567 + 360007.6982779 * JME, 360);
  // Wrap the angular difference before converting to minutes: crossing 360/0
  // must not shift sunrise and sunset by a full day near the equinox.
  let EoT = 4 * (mod(M_eot - 0.0057183 - Alpha + Del_Psi * cosd(Eps) + 180, 360) - 180);
  let Mediodia_Solar = 12 - (Lon - (Timezone * 15)) / 15 - EoT / 60;

  let Amanecer = Mediodia_Solar - (H0 / 15);
  let Atardecer = Mediodia_Solar + (H0 / 15);

  const f_h = (dh) => { if (isNaN(dh) || dh < 0) return "--:--"; let h = Math.floor(dh); let m = Math.round((dh - h) * 60); if (m === 60) { h += 1; m = 0; } return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); };

  return {
    Azimuth, Zenith,
    Duracion: f_h(Duracion),
    DuracionDec: Duracion,
    Amanecer: f_h(Amanecer),
    Atardecer: f_h(Atardecer),
    AmanecerDec: Amanecer,
    AtardecerDec: Atardecer
  };
}

async function fetchWeather() {
  const lat = locLat.value;
  const lon = locLon.value;
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,surface_pressure&timezone=auto`);
    const data = await res.json();
    if (data && data.current) {
      envTemp.textContent = data.current.temperature_2m;
      envPres.textContent = data.current.surface_pressure;
      // Weather belongs to the selected coordinates; the experiment GMT
      // remains the value selected by the user.
      document.getElementById("env-gmt").textContent = `GMT${currentTzOffset >= 0 ? '+' : ''}${currentTzOffset}`;
      saveMeta();
    }
  } catch (err) {
    document.getElementById("env-gmt").textContent = `GMT${currentTzOffset >= 0 ? '+' : ''}${currentTzOffset} (Offline)`;
  }
}

function updateSolarLoop(advanceSimulation = true) {
  let now;

  if (cbManualTime.checked && testDate.value) {
    if (isTimeSimulation && advanceSimulation) {
      const stepSec = SPEED_LEVELS[simSpeedIndex] ? SPEED_LEVELS[simSpeedIndex].sec : 480;
      simSec += stepSec;
      while (simSec >= 60) { simSec -= 60; simMin += 1; }
      while (simSec < 0) { simSec += 60; simMin -= 1; }
      while (simMin >= 60) { simMin -= 60; simHour += 1; }
      while (simMin < 0) { simMin += 60; simHour -= 1; }
      while (simHour >= 24) {
        simHour -= 24;
        shiftSimulationDate(1);
      }
      while (simHour < 0) {
        simHour += 24;
        shiftSimulationDate(-1);
      }
      renderDialHour();
      renderDialMin();
    }
    now = getDashboardTime();
  } else {
    now = getDashboardTime();
    const clock = getExperimentParts(now);
    simHour = clock.hour;
    simMin = clock.minute;
    simSec = clock.second;
    if (testDate) {
      testDate.value = clock.date;
    }
    renderDialHour();
    renderDialMin();
  }

  const clock = getExperimentParts(now);
  const formattedDate = clock.date;
  const formattedTime = clock.time;

  envTime.textContent = formattedTime;
  envDate.textContent = formattedDate;

  // Interpret both the wall clock and simulator in the experiment's fixed GMT.
  const offset = currentTzOffset;
  document.getElementById("env-gmt").textContent = `GMT${offset >= 0 ? '+' : ''}${offset}`;

  const latNum = parseFloat(locLat.value) || 0;
  const lonNum = parseFloat(locLon.value) || 0;
  const altNum = parseFloat(locAlt.value) || 0;
  const presNum = numberOr(envPres.textContent, 1010);
  const tempNum = numberOr(envTemp.textContent, 15);

  const pos = SPA_Algoritmo(clock.year, clock.month, clock.day, clock.hour, clock.minute, clock.second, offset, 69.0, latNum, lonNum, altNum, presNum, tempNum);

  theoreticalCalculatedAzimuth = pos.Azimuth;
  theoreticalCalculatedZenith = pos.Zenith;

  if (typeof d3dUpdateNightOrbitCache === "function") {
    d3dUpdateNightOrbitCache(now, formattedDate, offset, latNum, lonNum, altNum, presNum, tempNum);
  }

  envSunrise.textContent = pos.Amanecer;
  envSunset.textContent = pos.Atardecer;
  envDuration.textContent = pos.Duracion;

  if (isAutoSolarMode) {
    const currentDecHour = clock.hour + clock.minute / 60 + clock.second / 3600;
    const cmds = controlPanelLimitesAbsolutos(pos.Azimuth, pos.Zenith, currentDecHour, pos.AmanecerDec, pos.AtardecerDec);

    spAInput.value = cmds.motorXAngle.toFixed(1);
    spBInput.value = cmds.motorYAngle.toFixed(1);
    lastSetpointA = cmds.motorXAngle;
    lastSetpointB = cmds.motorYAngle;

    if (ws && ws.readyState === WebSocket.OPEN) sendSetpointsNow();
  }

  const isReceivingData = isConnected && (Date.now() - lastDataArrivalMs < 2000);

  if (isReceivingData) {
    if (running && keepSendingSetpoint && Number.isFinite(latestRealMotorX) && Number.isFinite(latestRealMotorY)) {
      const mx = latestRealMotorX;
      const my = latestRealMotorY;

      const lat = parseFloat(locLat.value) || 0;
      // Refresh panel orientation and incidence with this row's solar position.
      // Telemetry may have calculated incidence before the simulated clock advanced.
      const { centeredSunAz, centeredPanAz } = syncRealPanelReadouts(mx, my);

      const rowData = {
        date: formattedDate, time: formattedTime,
        recordedAtMs: now.getTime(),
        kinematicsVersion: KINEMATICS_VERSION,
        azimuthConvention: "north_east_centered",
        setpointTilt: lastSetpointA.toFixed(2), setpointRoll: lastSetpointB.toFixed(2),
        motorTilt: mx.toFixed(2), motorRoll: my.toFixed(2),
        sunAzimuth: centeredSunAz.toFixed(4), sunZenith: pos.Zenith.toFixed(4),
        panelAzimuth: centeredPanAz.toFixed(4), panelTilt: liveCalculatedZenith.toFixed(4),
        incidence: currentIncidenceReal.toFixed(4),
        latitude: lat.toFixed(4), longitude: (parseFloat(locLon.value) || 0).toFixed(4),
        dayLength: pos.DuracionDec !== undefined ? pos.DuracionDec.toFixed(4) : "",
        limitAMin: (parseFloat(limAMin.value) || 0).toFixed(1),
        limitAMax: (parseFloat(limAMax.value) || 0).toFixed(1),
        limitBMin: (parseFloat(limBMin.value) || 0).toFixed(1),
        limitBMax: (parseFloat(limBMax.value) || 0).toFixed(1),
        sunriseDec: pos.AmanecerDec !== undefined ? pos.AmanecerDec.toFixed(4) : "",
        sunsetDec: pos.AtardecerDec !== undefined ? pos.AtardecerDec.toFixed(4) : ""
      };

      dbAddSample(rowData).then(() => {
        totalCsvSamples++; updateSampleCounter();
      }).catch(e => console.log("Database write error", e));
    }
  } else {
    latestRealMotorX = null;
    latestRealMotorY = null;
    envMotorXVal.textContent = "--";
    envMotorYVal.textContent = "--";
  }

  if (typeof update3DDiagramFromDashboard === "function") {
    update3DDiagramFromDashboard();
  }
}

if (btnModeManual) btnModeManual.addEventListener("click", () => enterManualMode());
if (btnModeCalib) btnModeCalib.addEventListener("click", () => enterCalibratorMode());

attachHoldNudge(btnSpAUp, 'A', 1);
attachHoldNudge(btnSpADown, 'A', -1);
attachHoldNudge(btnSpBUp, 'B', 1);
attachHoldNudge(btnSpBDown, 'B', -1);

btnAutoSolar.addEventListener("click", () => {
  if (isStopActive) deactivateStopMode();
  isAutoSolarMode = true;
  isCalibratorMode = false;
  updateModeUI();
  keepSendingSetpoint = true;
  // Compute first: never send the previous manual target on entering AUTO.
  updateSolarLoop(false);
  startSetpointHold();
  saveMeta();
});

btnStop.addEventListener("click", () => {
  toggleStopMode();
});

// ============================================================================
// Live Synchronized 3D Geometric Solar Tracker Diagram
// ============================================================================
const diag3dSvg = document.getElementById("diagram-3d-svg");
const diag3dWrapper = document.getElementById("diag3d-svg-wrapper");
const diag3dSourceBadge = document.getElementById("diag3d-source-badge");
const diag3dSunState = document.getElementById("diag3d-sun-state");
const diag3dCamReadout = document.getElementById("diag3d-cam-readout");
const diag3dChkGimbal = document.getElementById("diag3d-chk-gimbal");
const diag3dChkSun = document.getElementById("diag3d-chk-sun");
const diag3dChkPlane = document.getElementById("diag3d-chk-plane");
const diag3dBtnAzGamma = document.getElementById("diag3d-az-gamma");
const diag3dBtnAzA = document.getElementById("diag3d-az-a");

const diag3dState = {
  thetaZS: 22.0,
  azimuthS: 22.0,
  thetaPX: 90.0,
  thetaPY: 90.0,
  lat: -16.4090,
  isEsp32Live: false,
  sourceMode: "disconnected",
  camYaw: -45,
  camPitch: 22,
  azNotation: "gamma",
  showGimbal: true,
  showSun: true,
  showPlane: true,
  nightOrbitPts: [],
  nightOrbitKey: ""
};

function d3dGetSunOrbitalPoint(sx, sy, sz, zPivot = 0.62, rDay = 1.84) {
  if (sz >= 0) {
    return [rDay * sx, rDay * sy, zPivot + rDay * sz];
  }
  const t = Math.min(1.0, -sz);
  const r = rDay * (1 - 0.28 * t);
  const pz = zPivot + 1.35 * sz;
  return [r * sx, r * sy, pz];
}

function d3dUpdateNightOrbitCache(now, dateKey, offset, lat, lon, alt, pres, temp) {
  const key = `${dateKey}_${offset}_${lat.toFixed(3)}_${lon.toFixed(3)}_${alt}_${pres}_${temp}`;
  if (diag3dState.nightOrbitKey === key && diag3dState.nightOrbitPts.length) return;
  diag3dState.nightOrbitKey = key;

  const samples = [];
  const clock = getExperimentParts(now);
  for (let i = 0; i <= 48; i++) {
    const h = 12 + i * 0.5;
    const p = SPA_Algoritmo(clock.year, clock.month, clock.day, h, 0, 0, offset, 69.0, lat, lon, alt, pres, temp);
    const tzsRad = p.Zenith * D3D_DEG;
    const asRad = p.Azimuth * D3D_DEG;
    samples.push({
      zen: p.Zenith,
      sx: Math.sin(tzsRad) * Math.cos(asRad),
      sy: Math.sin(tzsRad) * Math.sin(asRad),
      sz: Math.cos(tzsRad)
    });
  }

  const pts = [];
  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i];
    const prev = i > 0 ? samples[i - 1] : null;
    if (prev && ((prev.zen < 90 && cur.zen >= 90) || (prev.zen >= 90 && cur.zen < 90))) {
      const frac = (90 - prev.zen) / (cur.zen - prev.zen || 1e-6);
      const sx = prev.sx + frac * (cur.sx - prev.sx);
      const sy = prev.sy + frac * (cur.sy - prev.sy);
      const m = Math.hypot(sx, sy) || 1;
      pts.push(d3dGetSunOrbitalPoint(sx / m, sy / m, 0));
    }
    if (cur.zen >= 90) {
      pts.push(d3dGetSunOrbitalPoint(cur.sx, cur.sy, cur.sz));
    }
  }
  diag3dState.nightOrbitPts = pts;
}

const D3D_DEG = Math.PI / 180;
const D3D_RAD = 180 / Math.PI;
const D3D_SVG_NS = "http://www.w3.org/2000/svg";

function d3dClamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function d3dAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function d3dScale(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
function d3dDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

function d3dSlerp(v1, v2, t) {
  const dot = d3dClamp(d3dDot(v1, v2), -1, 1);
  const omega = Math.acos(dot);
  if (omega < 1e-4) return v1;
  const sinO = Math.sin(omega);
  const w1 = Math.sin((1 - t) * omega) / sinO;
  const w2 = Math.sin(t * omega) / sinO;
  return [w1 * v1[0] + w2 * v2[0], w1 * v1[1] + w2 * v2[1], w1 * v1[2] + w2 * v2[2]];
}

function d3dEl(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(D3D_SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (parent) parent.appendChild(node);
  return node;
}

function d3dDrawMathLabel(parent, x, y, mainChar, subText, options = {}) {
  const {
    fontSize = 21,
    subSize = 13,
    color = "#e8eef7",
    haloColor = "#0c1218",
    italic = true,
    bold = false,
    anchor = "middle"
  } = options;

  const baseAttrs = {
    x: x.toFixed(1),
    y: y.toFixed(1),
    "font-family": '"Times New Roman", Times, serif',
    "font-size": fontSize,
    "font-style": italic ? "italic" : "normal",
    "font-weight": bold ? "bold" : "normal",
    "text-anchor": anchor,
    fill: color
  };

  const halo = d3dEl("text", {
    ...baseAttrs,
    stroke: haloColor,
    "stroke-width": "5",
    "stroke-linejoin": "round",
    "paint-order": "stroke"
  }, parent);
  const hm = d3dEl("tspan", {}, halo);
  hm.textContent = mainChar;
  if (subText) {
    const hs = d3dEl("tspan", { dy: "5", "font-size": subSize, "font-style": "italic", "font-weight": "normal" }, halo);
    hs.textContent = subText;
  }

  const txt = d3dEl("text", baseAttrs, parent);
  const m = d3dEl("tspan", {}, txt);
  m.textContent = mainChar;
  if (subText) {
    const s = d3dEl("tspan", { dy: "5", "font-size": subSize, "font-style": "italic", "font-weight": "normal" }, txt);
    s.textContent = subText;
  }
  return txt;
}

function d3dDraw3DArc(parent, project, origin, dir1, dir2, radius, strokeColor, markerId, steps = 36) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const v = d3dSlerp(dir1, dir2, i / steps);
    const p3 = d3dAdd(origin, d3dScale(v, radius));
    pts.push(project(p3[0], p3[1], p3[2]));
  }
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  d3dEl("path", {
    d, fill: "none", stroke: strokeColor, "stroke-width": "1.5",
    "marker-start": `url(#${markerId}-start)`,
    "marker-end": `url(#${markerId}-end)`
  }, parent);

  const midVec = d3dSlerp(dir1, dir2, 0.5);
  const mid3 = d3dAdd(origin, d3dScale(midVec, radius));
  return { midPt: project(mid3[0], mid3[1], mid3[2]), midVec };
}

function d3dDrawAzimuthArc(parent, project, azDeg, radius, strokeColor, markerId, isSouth, steps = 48) {
  let startA = 0;
  let endA = azDeg;
  if (diag3dState.azNotation === "gamma") {
    // Gamma SPA siempre se mide desde el sur, en ambos hemisferios.
    startA = 180;
    endA = normalizeAngle(azDeg);
  }
  if (Math.abs(endA - startA) < 1.5) return null;

  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = (startA + (endA - startA) * (i / steps)) * D3D_DEG;
    pts.push(project(radius * Math.cos(a), radius * Math.sin(a), 0));
  }
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  d3dEl("path", {
    d, fill: "none", stroke: strokeColor, "stroke-width": "1.5",
    "marker-start": `url(#${markerId}-start)`,
    "marker-end": `url(#${markerId}-end)`
  }, parent);

  const midA = ((startA + endA) * 0.5) * D3D_DEG;
  const labelR = radius + 0.14;
  return project(labelR * Math.cos(midA), labelR * Math.sin(midA), 0);
}

function d3dDrawSunIcon(parent, cx, cy, isLight) {
  const g = d3dEl("g", {}, parent);
  const sunFill = isLight ? "#facc15" : "#fbbf24";
  const sunStroke = isLight ? "#b45309" : "#f59e0b";
  const rCore = 15, rRayIn = 18, rRayOut = 26, numRays = 10;

  for (let i = 0; i < numRays; i++) {
    const a = (i / numRays) * Math.PI * 2;
    const p1x = cx + rRayIn * Math.cos(a - 0.14), p1y = cy + rRayIn * Math.sin(a - 0.14);
    const p2x = cx + rRayOut * Math.cos(a), p2y = cy + rRayOut * Math.sin(a);
    const p3x = cx + rRayIn * Math.cos(a + 0.14), p3y = cy + rRayIn * Math.sin(a + 0.14);
    d3dEl("polygon", {
      points: `${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)} ${p3x.toFixed(1)},${p3y.toFixed(1)}`,
      fill: sunFill, stroke: sunStroke, "stroke-width": "1.4", "stroke-linejoin": "round"
    }, g);
  }
  d3dEl("circle", {
    cx: cx.toFixed(1), cy: cy.toFixed(1), r: rCore,
    fill: sunFill, stroke: sunStroke, "stroke-width": "1.8"
  }, g);
}

function compute3DKinematics() {
  const { n, u, v, nY, psi, rho } = calcGeometriaPanel(diag3dState.thetaPX, diag3dState.thetaPY);
  const orientacion = calcOrientacionSuperficie(diag3dState.thetaPX, diag3dState.thetaPY);
  const thetaZP = orientacion.slopeDeg;
  const azimuthP = orientacion.azimuthRotDeg;
  const gammaP = normalizeAngle(azimuthP) - 180;

  const tzsRad = diag3dState.thetaZS * D3D_DEG;
  const asRad = diag3dState.azimuthS * D3D_DEG;
  const sx = Math.sin(tzsRad) * Math.cos(asRad);
  const sy = Math.sin(tzsRad) * Math.sin(asRad);
  const sz = Math.cos(tzsRad);
  const s = [sx, sy, sz];
  const gammaS = normalizeAngle(diag3dState.azimuthS) - 180;

  const cosTi = d3dClamp(d3dDot(s, n), -1, 1);
  const thetaI = Math.acos(cosTi) * D3D_RAD;

  return {
    n, u, v, s, psi, rho, nY,
    thetaZP, azimuthP, gammaP,
    thetaZS: diag3dState.thetaZS, azimuthS: diag3dState.azimuthS, gammaS,
    thetaI, cosTi
  };
}

function render3DDiagram() {
  if (!diag3dSvg) return;
  const k = compute3DKinematics();
  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  const isSouth = !Number.isFinite(diag3dState.lat) || diag3dState.lat < 0;
  const isDaytime = k.thetaZS < 90;

  const phi = diag3dState.camYaw * D3D_DEG;
  const pitch = diag3dState.camPitch * D3D_DEG;
  const sinPhi = Math.sin(phi), cosPhi = Math.cos(phi);
  const sinP = Math.sin(pitch), cosP = Math.cos(pitch);
  const scale = 205, cx = 395, cy = 495;
  const project = (x, y, z) => {
    const rx = -x * sinPhi - y * cosPhi;
    const depth = x * cosPhi - y * sinPhi;
    return { x: cx + rx * scale, y: cy + (depth * sinP - z * cosP) * scale, depth };
  };

  while (diag3dSvg.firstChild) diag3dSvg.removeChild(diag3dSvg.firstChild);

  const pal = isLight ? {
    bg: "#ffffff", halo: "#ffffff", axis: "#000000", normal: "#000000",
    sun: "#b45309", sunProj: "#92400e", sunLabel: "#78350f",
    arc: "#000000", mech: "#0369a1", mechDark: "#075985",
    planeFill: "#f1f5f9", planeStroke: "#94a3b8",
    postOuter: "#334155", postInner: "#94a3b8", cradle: "#475569",
    bearingFill: "#cbd5e1", bearingStroke: "#1e293b",
    panelFill: "#60a5fa", panelStroke: "#1e3a8a", grid: "#eff6ff",
    refLine: "#000000"
  } : {
    bg: "#0c1218", halo: "#0c1218", axis: "#e2e8f0", normal: "#f8fafc",
    sun: "#f59e0b", sunProj: "#fbbf24", sunLabel: "#fcd34d",
    arc: "#cbd5e1", mech: "#38bdf8", mechDark: "#0ea5e9",
    planeFill: "#111b27", planeStroke: "#263445",
    postOuter: "#475569", postInner: "#94a3b8", cradle: "#64748b",
    bearingFill: "#1e293b", bearingStroke: "#94a3b8",
    panelFill: "#0284c7", panelStroke: "#38bdf8", grid: "#bae6fd",
    refLine: "#94a3b8"
  };

  const defs = d3dEl("defs", {}, diag3dSvg);
  function addMarker(id, color, size = 9, reverse = false) {
    const m = d3dEl("marker", {
      id, viewBox: "0 0 10 10", refX: reverse ? "1.5" : "8.5", refY: "5",
      markerWidth: size, markerHeight: size, orient: "auto"
    }, defs);
    d3dEl("path", { d: reverse ? "M 10 1.5 L 1 5 L 10 8.5 z" : "M 0 1.5 L 9 5 L 0 8.5 z", fill: color }, m);
  }
  addMarker("d3d-arrow-axis", pal.axis, 8, false);
  addMarker("d3d-arrow-n", pal.normal, 9, false);
  addMarker("d3d-arrow-s", pal.sun, 9, false);
  addMarker("d3d-arc-start", pal.arc, 6.5, true);
  addMarker("d3d-arc-end", pal.arc, 6.5, false);
  addMarker("d3d-sun-arc-start", pal.sunProj, 6.5, true);
  addMarker("d3d-sun-arc-end", pal.sunProj, 6.5, false);
  addMarker("d3d-mech-start", pal.mech, 6, true);
  addMarker("d3d-mech-end", pal.mech, 6, false);

  d3dEl("rect", { x: 0, y: 0, width: 760, height: 660, fill: pal.bg }, diag3dSvg);

  const layerNightOrbit = d3dEl("g", {}, diag3dSvg);
  const layerPlane = d3dEl("g", {}, diag3dSvg);
  const layerAxes = d3dEl("g", {}, diag3dSvg);
  const layerGroundProj = d3dEl("g", {}, diag3dSvg);
  const layerStructure = d3dEl("g", {}, diag3dSvg);
  const layerPanel = d3dEl("g", {}, diag3dSvg);
  const layerVectors = d3dEl("g", {}, diag3dSvg);
  const layerArcs = d3dEl("g", {}, diag3dSvg);
  const layerLabels = d3dEl("g", {}, diag3dSvg);

  // 1. Horizontal reference plane
  if (diag3dState.showPlane) {
    const rP = 1.15;
    const corners = [project(rP, rP, 0), project(-rP, rP, 0), project(-rP, -rP, 0), project(rP, -rP, 0)];
    d3dEl("polygon", {
      points: corners.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "),
      fill: pal.planeFill, "fill-opacity": "0.78", stroke: pal.planeStroke, "stroke-width": "1", "stroke-dasharray": "4,4"
    }, layerPlane);
  }

  // 2. Cardinal axes N, E, S, W at z = 0
  const axisLen = 1.32;
  const o0 = project(0, 0, 0);
  [
    { to: project(axisLen, 0, 0), label: "N", pad: [axisLen + 0.16, 0, 0] },
    { to: project(-axisLen, 0, 0), label: "S", pad: [-axisLen - 0.16, 0, 0] },
    { to: project(0, axisLen, 0), label: "E", pad: [0, axisLen + 0.16, 0] },
    { to: project(0, -axisLen, 0), label: "W", pad: [0, -axisLen - 0.16, 0] }
  ].forEach(ax => {
    d3dEl("line", {
      x1: o0.x.toFixed(1), y1: o0.y.toFixed(1), x2: ax.to.x.toFixed(1), y2: ax.to.y.toFixed(1),
      stroke: pal.axis, "stroke-width": "1.7", "marker-end": "url(#d3d-arrow-axis)"
    }, layerAxes);
    const lp = project(ax.pad[0], ax.pad[1], ax.pad[2]);
    d3dDrawMathLabel(layerLabels, lp.x, lp.y + 7, ax.label, "", {
      fontSize: 22, italic: false, bold: false, color: pal.axis, haloColor: pal.halo
    });
  });

  // 3. Misma separacion DH que Simulink: Y inferior a 60 cm;
  // X superior transportado por Y, separado 4.5 cm entre ejes.
  const pLower3 = [0, 0, 0.60];
  const origin3 = d3dAdd(pLower3, d3dScale(k.nY, 0.045));
  const zPivot = origin3[2];
  const oPivot = project(origin3[0], origin3[1], origin3[2]);

  const bLen = 0.34;
  [[project(bLen, 0, 0), project(-bLen, 0, 0)], [project(0, bLen, 0), project(0, -bLen, 0)]].forEach(([a, b]) => {
    d3dEl("line", { x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1), stroke: pal.postOuter, "stroke-width": "7" }, layerStructure);
    d3dEl("line", { x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1), stroke: pal.postInner, "stroke-width": "4" }, layerStructure);
  });

  const pPostTop = project(pLower3[0], pLower3[1], pLower3[2]);
  const pLower = project(pLower3[0], pLower3[1], pLower3[2]);

  d3dEl("line", { x1: o0.x.toFixed(1), y1: o0.y.toFixed(1), x2: pPostTop.x.toFixed(1), y2: pPostTop.y.toFixed(1), stroke: pal.postOuter, "stroke-width": "8" }, layerStructure);
  d3dEl("line", { x1: o0.x.toFixed(1), y1: o0.y.toFixed(1), x2: pPostTop.x.toFixed(1), y2: pPostTop.y.toFixed(1), stroke: pal.postInner, "stroke-width": "4.5" }, layerStructure);
  d3dEl("line", { x1: pPostTop.x.toFixed(1), y1: pPostTop.y.toFixed(1), x2: pLower.x.toFixed(1), y2: pLower.y.toFixed(1), stroke: pal.postOuter, "stroke-width": "6", "stroke-linecap": "round" }, layerStructure);

  // Eje Y inferior fijo (N-S), produce el movimiento Oeste-Este.
  const yShaftA = project(pLower3[0] - 0.17, pLower3[1], pLower3[2]);
  const yShaftB = project(pLower3[0] + 0.17, pLower3[1], pLower3[2]);
  d3dEl("line", { x1: yShaftA.x.toFixed(1), y1: yShaftA.y.toFixed(1), x2: yShaftB.x.toFixed(1), y2: yShaftB.y.toFixed(1), stroke: pal.mechDark, "stroke-width": "4.5", "stroke-linecap": "round" }, layerStructure);

  [-0.12, 0.12].forEach(d => {
    const bLower = project(pLower3[0] + d, pLower3[1], pLower3[2]);
    const cArmTop = project(origin3[0] + d, origin3[1], origin3[2]);
    d3dEl("line", { x1: bLower.x.toFixed(1), y1: bLower.y.toFixed(1), x2: cArmTop.x.toFixed(1), y2: cArmTop.y.toFixed(1), stroke: pal.cradle, "stroke-width": "3.5", "stroke-linecap": "round" }, layerStructure);
    d3dEl("circle", { cx: bLower.x.toFixed(1), cy: bLower.y.toFixed(1), r: "4", fill: pal.bearingFill, stroke: pal.bearingStroke, "stroke-width": "1.6" }, layerStructure);
  });

  // Eje X superior, transportado por Y (direccion k.v).
  const xShaftA3 = d3dAdd(origin3, d3dScale(k.v, -0.17));
  const xShaftB3 = d3dAdd(origin3, d3dScale(k.v, 0.17));
  const xShaftA = project(xShaftA3[0], xShaftA3[1], xShaftA3[2]);
  const xShaftB = project(xShaftB3[0], xShaftB3[1], xShaftB3[2]);
  d3dEl("line", { x1: xShaftA.x.toFixed(1), y1: xShaftA.y.toFixed(1), x2: xShaftB.x.toFixed(1), y2: xShaftB.y.toFixed(1), stroke: pal.mech, "stroke-width": "4.5", "stroke-linecap": "round" }, layerStructure);

  // Actuator arm
  const actBase = project(-0.08, -0.06, 0.16);
  const actTop3 = d3dAdd(origin3, d3dAdd(d3dScale(k.u, -0.14), d3dScale(k.n, -0.04)));
  const actTop = project(actTop3[0], actTop3[1], actTop3[2]);
  d3dEl("line", { x1: actBase.x.toFixed(1), y1: actBase.y.toFixed(1), x2: actTop.x.toFixed(1), y2: actTop.y.toFixed(1), stroke: pal.postOuter, "stroke-width": "5", "stroke-linecap": "round" }, layerStructure);

  // 4. PV Panel (long edge along v E-W, short edge along u N-S)
  const hasLivePanel = diag3dState.isEsp32Live;
  const halfU = 0.34, halfV = 0.56;
  const panelCorners3 = [
    d3dAdd(origin3, d3dAdd(d3dScale(k.u, halfU), d3dScale(k.v, halfV))),
    d3dAdd(origin3, d3dAdd(d3dScale(k.u, -halfU), d3dScale(k.v, halfV))),
    d3dAdd(origin3, d3dAdd(d3dScale(k.u, -halfU), d3dScale(k.v, -halfV))),
    d3dAdd(origin3, d3dAdd(d3dScale(k.u, halfU), d3dScale(k.v, -halfV)))
  ];
  const panelPts = panelCorners3.map(p => project(p[0], p[1], p[2]));
  const offlineColor = isLight ? "#94a3b8" : "#475569";
  const polyAttrs = {
    points: panelPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "),
    fill: hasLivePanel ? pal.panelFill : offlineColor,
    "fill-opacity": hasLivePanel ? (isLight ? "0.78" : "0.62") : "0.24",
    stroke: hasLivePanel ? pal.panelStroke : offlineColor,
    "stroke-width": hasLivePanel ? "2.6" : "2.0",
    "stroke-linejoin": "round"
  };
  if (!hasLivePanel) polyAttrs["stroke-dasharray"] = "6,4";
  d3dEl("polygon", polyAttrs, layerPanel);

  for (let i = 1; i < 4; i++) {
    const f = -1 + (2 * i) / 4;
    const a3 = d3dAdd(origin3, d3dAdd(d3dScale(k.u, f * halfU), d3dScale(k.v, halfV)));
    const b3 = d3dAdd(origin3, d3dAdd(d3dScale(k.u, f * halfU), d3dScale(k.v, -halfV)));
    const a = project(a3[0], a3[1], a3[2]), b = project(b3[0], b3[1], b3[2]);
    d3dEl("line", { x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1), stroke: hasLivePanel ? pal.grid : offlineColor, "stroke-width": "1.1", opacity: hasLivePanel ? "0.7" : "0.35" }, layerPanel);
  }
  for (let j = 1; j < 6; j++) {
    const f = -1 + (2 * j) / 6;
    const a3 = d3dAdd(origin3, d3dAdd(d3dScale(k.u, halfU), d3dScale(k.v, f * halfV)));
    const b3 = d3dAdd(origin3, d3dAdd(d3dScale(k.u, -halfU), d3dScale(k.v, f * halfV)));
    const a = project(a3[0], a3[1], a3[2]), b = project(b3[0], b3[1], b3[2]);
    d3dEl("line", { x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1), stroke: hasLivePanel ? pal.grid : offlineColor, "stroke-width": "1.1", opacity: hasLivePanel ? "0.7" : "0.35" }, layerPanel);
  }

  // 4b. Gimbal axes and mechanical angles (solo cuando hay telemetría real del ESP32)
  if (diag3dState.showGimbal && hasLivePanel) {
    const uExt = 0.52, vExt = 0.74;
    const uA3 = d3dAdd(origin3, d3dScale(k.u, -uExt)), uB3 = d3dAdd(origin3, d3dScale(k.u, uExt));
    const uA = project(uA3[0], uA3[1], uA3[2]), uB = project(uB3[0], uB3[1], uB3[2]);
    d3dEl("line", { x1: uA.x.toFixed(1), y1: uA.y.toFixed(1), x2: uB.x.toFixed(1), y2: uB.y.toFixed(1), stroke: pal.mech, "stroke-width": "1.6", "stroke-dasharray": "5,4" }, layerArcs);

    const vA3 = d3dAdd(origin3, d3dScale(k.v, -vExt)), vB3 = d3dAdd(origin3, d3dScale(k.v, vExt));
    const vA = project(vA3[0], vA3[1], vA3[2]), vB = project(vB3[0], vB3[1], vB3[2]);
    d3dEl("line", { x1: vA.x.toFixed(1), y1: vA.y.toFixed(1), x2: vB.x.toFixed(1), y2: vB.y.toFixed(1), stroke: pal.mech, "stroke-width": "1.6", "stroke-dasharray": "5,4" }, layerArcs);

    const lblX3 = d3dAdd(origin3, d3dScale(k.v, vExt + 0.08));
    const pLblX = project(lblX3[0], lblX3[1], lblX3[2]);
    d3dDrawMathLabel(layerLabels, pLblX.x - 10, pLblX.y + 12, "X (sup.)", "", { fontSize: 13, italic: false, bold: true, color: pal.mech, haloColor: pal.halo });

    if (Math.abs(k.psi) > 2 * D3D_DEG) {
      const uRef = project(pLower3[0], pLower3[1], pLower3[2] + uExt);
      d3dEl("line", { x1: pLower.x.toFixed(1), y1: pLower.y.toFixed(1), x2: uRef.x.toFixed(1), y2: uRef.y.toFixed(1), stroke: pal.refLine, "stroke-width": "1.3", "stroke-dasharray": "4,3", opacity: "0.8" }, layerArcs);
      const resPx = d3dDraw3DArc(layerArcs, project, pLower3, [0, 0, 1], k.nY, 0.48, pal.mech, "d3d-mech", 24);
      const lPx3 = d3dAdd(pLower3, d3dScale(resPx.midVec, 0.60));
      const pLx = project(lPx3[0], lPx3[1], lPx3[2]);
      d3dDrawMathLabel(layerLabels, pLx.x, pLx.y + 6, "θ", "p,y", { fontSize: 18, subSize: 12, color: pal.axis, haloColor: pal.halo });
    }

    if (Math.abs(k.rho) > 2 * D3D_DEG) {
      const vRef3 = d3dAdd(origin3, d3dScale(k.nY, vExt));
      const vRef = project(vRef3[0], vRef3[1], vRef3[2]);
      d3dEl("line", { x1: oPivot.x.toFixed(1), y1: oPivot.y.toFixed(1), x2: vRef.x.toFixed(1), y2: vRef.y.toFixed(1), stroke: pal.refLine, "stroke-width": "1.3", "stroke-dasharray": "4,3", opacity: "0.8" }, layerArcs);
      const resPy = d3dDraw3DArc(layerArcs, project, origin3, k.nY, k.n, 0.70, pal.mech, "d3d-mech", 24);
      const lPy3 = d3dAdd(origin3, d3dScale(resPy.midVec, 0.82));
      const pLy = project(lPy3[0], lPy3[1], lPy3[2]);
      d3dDrawMathLabel(layerLabels, pLy.x + 10, pLy.y + 4, "θ", "p,x", { fontSize: 18, subSize: 12, color: pal.axis, haloColor: pal.halo });
    }

    const pLowerBearing3 = d3dAdd(pLower3, [0.12, 0, 0]);
    const pYLabel3 = [0.26, -0.05, 0.34];
    const pLowB = project(pLowerBearing3[0], pLowerBearing3[1], pLowerBearing3[2]);
    const pYLbl = project(pYLabel3[0], pYLabel3[1], pYLabel3[2]);
    d3dEl("line", { x1: pLowB.x.toFixed(1), y1: pLowB.y.toFixed(1), x2: pYLbl.x.toFixed(1), y2: pYLbl.y.toFixed(1), stroke: pal.mechDark, "stroke-width": "1.3", "stroke-dasharray": "3,3" }, layerArcs);
    d3dDrawMathLabel(layerLabels, pYLbl.x, pYLbl.y + 14, "Y (inf.)", "", { fontSize: 13, italic: false, bold: true, color: pal.mechDark, haloColor: pal.halo });
  }

  // 5. Zenith axis
  const zAxisLen = 1.65;
  const pZenith = project(origin3[0], origin3[1], zPivot + zAxisLen);
  d3dEl("line", {
    x1: oPivot.x.toFixed(1), y1: oPivot.y.toFixed(1), x2: pZenith.x.toFixed(1), y2: pZenith.y.toFixed(1),
    stroke: pal.axis, "stroke-width": "2", "marker-end": "url(#d3d-arrow-axis)"
  }, layerVectors);
  d3dDrawMathLabel(layerLabels, pZenith.x + 42, pZenith.y + 8, "Zenith", "", { fontSize: 21, italic: false, bold: false, color: pal.axis, haloColor: pal.halo });

  // 6. Normal vector n & Solar ray vector s
  const lenS = 1.68, lenN = 1.48;

  d3dEl("circle", { cx: oPivot.x.toFixed(1), cy: oPivot.y.toFixed(1), r: "2.6", fill: pal.normal }, layerVectors);

  const zUp = [0, 0, 1];
  const azSym = diag3dState.azNotation === "gamma" ? "γ" : "A";

  // Solo dibuja normal n, proyecciones del panel y arcos de error cuando el ESP32 envía datos reales
  if (hasLivePanel) {
    const tipN3 = d3dAdd(origin3, d3dScale(k.n, lenN));
    const pTipN = project(tipN3[0], tipN3[1], tipN3[2]);

    d3dEl("line", {
      x1: oPivot.x.toFixed(1), y1: oPivot.y.toFixed(1), x2: pTipN.x.toFixed(1), y2: pTipN.y.toFixed(1),
      stroke: pal.normal, "stroke-width": "2.4", "marker-end": "url(#d3d-arrow-n)"
    }, layerVectors);
    const lblN3 = d3dAdd(origin3, d3dScale(k.n, lenN * 0.94));
    const pLblN = project(lblN3[0], lblN3[1], lblN3[2]);
    d3dDrawMathLabel(layerLabels, pLblN.x - 18, pLblN.y + 18, "n", "", { fontSize: 22, italic: true, bold: true, color: pal.normal, haloColor: pal.halo });

    const projN3 = [tipN3[0], tipN3[1], 0];
    const pProjN = project(projN3[0], projN3[1], 0);
    d3dEl("line", { x1: pTipN.x.toFixed(1), y1: pTipN.y.toFixed(1), x2: pProjN.x.toFixed(1), y2: pProjN.y.toFixed(1), stroke: pal.axis, "stroke-width": "1.5", "stroke-dasharray": "6,4" }, layerGroundProj);
    d3dEl("line", { x1: o0.x.toFixed(1), y1: o0.y.toFixed(1), x2: pProjN.x.toFixed(1), y2: pProjN.y.toFixed(1), stroke: pal.axis, "stroke-width": "1.6", "stroke-dasharray": "6,4" }, layerGroundProj);
    d3dEl("circle", { cx: pProjN.x.toFixed(1), cy: pProjN.y.toFixed(1), r: "2.8", fill: pal.axis }, layerGroundProj);

    if (k.thetaZP > 2) {
      const resTzp = d3dDraw3DArc(layerArcs, project, origin3, zUp, k.n, 1.12, pal.arc, "d3d-arc");
      const l3 = d3dAdd(origin3, d3dScale(resTzp.midVec, 1.28));
      const lp = project(l3[0], l3[1], l3[2]);
      d3dDrawMathLabel(layerLabels, lp.x, lp.y, "θ", "z,p", { fontSize: 20, subSize: 13, color: pal.axis, haloColor: pal.halo });
    }

    const projNRad = Math.hypot(projN3[0], projN3[1]);
    const rAzP = d3dClamp(projNRad * 0.78, 0.68, 0.96);
    if (projNRad > 0.05) {
      const midP = d3dDrawAzimuthArc(layerArcs, project, k.azimuthP, rAzP, pal.arc, "d3d-arc", isSouth);
      if (midP) {
        d3dDrawMathLabel(layerLabels, midP.x, midP.y + 6, azSym, "p", { fontSize: 20, subSize: 13, color: pal.axis, haloColor: pal.halo });
      }
    }
  }

  if (isDaytime) {
    const tipS3 = d3dAdd(origin3, d3dScale(k.s, lenS));
    const pTipS = project(tipS3[0], tipS3[1], tipS3[2]);
    d3dEl("line", {
      x1: pTipS.x.toFixed(1), y1: pTipS.y.toFixed(1), x2: oPivot.x.toFixed(1), y2: oPivot.y.toFixed(1),
      stroke: pal.sun, "stroke-width": "2.4", "marker-end": "url(#d3d-arrow-s)"
    }, layerVectors);

    if (diag3dState.showSun) {
      const sunPos3 = d3dAdd(origin3, d3dScale(k.s, lenS + 0.16));
      const pSun = project(sunPos3[0], sunPos3[1], sunPos3[2]);
      d3dDrawSunIcon(layerVectors, pSun.x, pSun.y, isLight);
    }

    const lblS3 = d3dAdd(origin3, d3dScale(k.s, lenS * 0.88));
    const pLblS = project(lblS3[0], lblS3[1], lblS3[2]);
    d3dDrawMathLabel(layerLabels, pLblS.x - 16, pLblS.y - 6, "s", "", { fontSize: 22, italic: true, bold: true, color: pal.sun, haloColor: pal.halo });

    const projS3 = [tipS3[0], tipS3[1], 0];
    const pProjS = project(projS3[0], projS3[1], 0);
    d3dEl("line", { x1: pTipS.x.toFixed(1), y1: pTipS.y.toFixed(1), x2: pProjS.x.toFixed(1), y2: pProjS.y.toFixed(1), stroke: pal.sunProj, "stroke-width": "1.5", "stroke-dasharray": "6,4" }, layerGroundProj);
    d3dEl("line", { x1: o0.x.toFixed(1), y1: o0.y.toFixed(1), x2: pProjS.x.toFixed(1), y2: pProjS.y.toFixed(1), stroke: pal.sunProj, "stroke-width": "1.6", "stroke-dasharray": "6,4" }, layerGroundProj);
    d3dEl("circle", { cx: pProjS.x.toFixed(1), cy: pProjS.y.toFixed(1), r: "2.8", fill: pal.sunProj }, layerGroundProj);

    if (k.thetaZS > 2) {
      const resTzs = d3dDraw3DArc(layerArcs, project, origin3, zUp, k.s, 0.78, pal.sunProj, "d3d-sun-arc");
      const l3 = d3dAdd(origin3, d3dScale(resTzs.midVec, 0.94));
      const lp = project(l3[0], l3[1], l3[2]);
      d3dDrawMathLabel(layerLabels, lp.x, lp.y, "θ", "z,s", { fontSize: 20, subSize: 13, color: pal.sunLabel, haloColor: pal.halo });
    }

    if (hasLivePanel && k.thetaI > 2.5) {
      const resTi = d3dDraw3DArc(layerArcs, project, origin3, k.s, k.n, 0.62, pal.arc, "d3d-arc");
      const l3 = d3dAdd(origin3, d3dScale(resTi.midVec, 0.77));
      const lp = project(l3[0], l3[1], l3[2]);
      d3dDrawMathLabel(layerLabels, lp.x, lp.y, "θ", "i", { fontSize: 20, subSize: 13, color: pal.axis, haloColor: pal.halo });
    }

    const projSRad = Math.hypot(projS3[0], projS3[1]);
    const rAzS = d3dClamp(projSRad * 0.72, 0.36, 0.62);
    if (projSRad > 0.05) {
      const midS = d3dDrawAzimuthArc(layerArcs, project, k.azimuthS, rAzS, pal.sunProj, "d3d-sun-arc", isSouth);
      if (midS) {
        d3dDrawMathLabel(layerLabels, midS.x, midS.y + 6, azSym, "s", { fontSize: 20, subSize: 13, color: pal.sunLabel, haloColor: pal.halo });
      }
    }
  } else {
    // Noche: sin flechas ni ángulos del Sol, pero dibujando el Sol como un punto pequeño siguiendo su órbita bajo el horizonte
    if (diag3dState.showSun) {
      if (diag3dState.nightOrbitPts.length >= 2) {
        const orbit2D = diag3dState.nightOrbitPts.map(pt => project(pt[0], pt[1], pt[2]));
        const orbitPath = orbit2D.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
        d3dEl("path", {
          d: orbitPath, fill: "none", stroke: pal.sun,
          "stroke-width": "1.3", "stroke-dasharray": "4,5", opacity: "0.45"
        }, layerNightOrbit);
      }

      const nightPos3 = d3dGetSunOrbitalPoint(k.s[0], k.s[1], k.s[2], zPivot, lenS + 0.16);
      const pNightSun = project(nightPos3[0], nightPos3[1], nightPos3[2]);
      d3dEl("circle", {
        cx: pNightSun.x.toFixed(1), cy: pNightSun.y.toFixed(1), r: "9.5",
        fill: pal.sun, "fill-opacity": "0.22",
        stroke: pal.sun, "stroke-width": "1", "stroke-dasharray": "2,2", "stroke-opacity": "0.6"
      }, layerNightOrbit);
      d3dEl("circle", {
        cx: pNightSun.x.toFixed(1), cy: pNightSun.y.toFixed(1), r: "4.6",
        fill: isLight ? "#facc15" : "#fbbf24",
        stroke: pal.sunProj, "stroke-width": "1.5"
      }, layerNightOrbit);
      d3dDrawMathLabel(layerNightOrbit, pNightSun.x + 13, pNightSun.y + 4, "s", "", {
        fontSize: 13, italic: true, bold: true, color: pal.sunLabel, haloColor: pal.halo
      });
    }

    const nightTxt = d3dEl("text", {
      x: "20", y: "34",
      "font-family": '"Segoe UI", Arial, sans-serif',
      "font-size": "13", "font-weight": "700",
      fill: isLight ? "#be123c" : "#ff6f91"
    }, layerLabels);
    nightTxt.textContent = "SUN BELOW HORIZON (NIGHT / STOW)";
  }

  if (!hasLivePanel) {
    const offTxt = d3dEl("text", {
      x: "20", y: isDaytime ? "34" : "56",
      "font-family": '"Segoe UI", Arial, sans-serif',
      "font-size": "12.5", "font-weight": "700",
      fill: isLight ? "#b45309" : "#f59e0b"
    }, layerLabels);
    offTxt.textContent = "ESP32 OFFLINE — PANEL STATIC (NO REAL SENSORS)";
  }

  // Update synchronized sidebar readouts (-- cuando ESP32 está desconectado)
  const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  setTxt("diag3d-tzs", `${k.thetaZS.toFixed(2)}°`);
  setTxt("diag3d-azs", `${k.gammaS.toFixed(1)}° / ${k.azimuthS.toFixed(1)}°`);
  setTxt("diag3d-vecs", `(${k.s[0].toFixed(3)}, ${k.s[1].toFixed(3)}, ${k.s[2].toFixed(3)})`);

  if (hasLivePanel) {
    setTxt("diag3d-px", `${diag3dState.thetaPX.toFixed(2)}°`);
    setTxt("diag3d-py", `${diag3dState.thetaPY.toFixed(2)}°`);
    setTxt("diag3d-tzp", `${k.thetaZP.toFixed(2)}°`);
    setTxt("diag3d-azp", `${k.gammaP.toFixed(1)}° / ${k.azimuthP.toFixed(1)}°`);
    setTxt("diag3d-ti", isDaytime ? `${k.thetaI.toFixed(2)}°` : "Night");
    setTxt("diag3d-cos", isDaytime ? k.cosTi.toFixed(5) : "--");
    setTxt("diag3d-vecn", `(${k.n[0].toFixed(3)}, ${k.n[1].toFixed(3)}, ${k.n[2].toFixed(3)})`);
  } else {
    setTxt("diag3d-px", "--");
    setTxt("diag3d-py", "--");
    setTxt("diag3d-tzp", "--");
    setTxt("diag3d-azp", "--");
    setTxt("diag3d-ti", "--");
    setTxt("diag3d-cos", "--");
    setTxt("diag3d-vecn", "--");
  }
  if (diag3dCamReadout) diag3dCamReadout.textContent = `Yaw ${diag3dState.camYaw}° / Pitch ${diag3dState.camPitch}°`;

  if (diag3dSourceBadge) {
    if (hasLivePanel) {
      diag3dSourceBadge.textContent = "LIVE ESP32 TELEMETRY";
      diag3dSourceBadge.className = "diag3d-badge mode-live";
    } else {
      diag3dSourceBadge.textContent = "ESP32 DISCONNECTED (PANEL STATIC)";
      diag3dSourceBadge.className = "diag3d-badge mode-sim";
    }
  }

  if (diag3dSunState) {
    diag3dSunState.textContent = isDaytime ? "DAYTIME" : "NIGHT / STOW";
    diag3dSunState.className = `diag3d-badge ${isDaytime ? "mode-day" : "mode-night"}`;
  }
}

function update3DDiagramFromDashboard() {
  const isEsp32Live = isConnected && (Date.now() - lastDataArrivalMs < 2000) && Number.isFinite(latestRealMotorX) && Number.isFinite(latestRealMotorY);
  const latVal = parseFloat(locLat ? locLat.value : -16.4090);

  diag3dState.lat = Number.isFinite(latVal) ? latVal : -16.4090;
  diag3dState.thetaZS = Number.isFinite(theoreticalCalculatedZenith) ? theoreticalCalculatedZenith : 22.0;
  diag3dState.azimuthS = Number.isFinite(theoreticalCalculatedAzimuth) ? theoreticalCalculatedAzimuth : 22.0;
  diag3dState.isEsp32Live = isEsp32Live;

  if (isEsp32Live) {
    diag3dState.thetaPX = latestRealMotorX;
    diag3dState.thetaPY = latestRealMotorY;
    diag3dState.sourceMode = "esp32";
  } else {
    // Sin ESP32 conectado: el panel permanece quieto en posición horizontal neutra (90°, 90°)
    diag3dState.thetaPX = 90.0;
    diag3dState.thetaPY = 90.0;
    diag3dState.sourceMode = "disconnected";
  }

  render3DDiagram();
}

// 3D Diagram Controls (Orbit camera, toggles, export)
if (diag3dChkGimbal) diag3dChkGimbal.addEventListener("change", () => { diag3dState.showGimbal = diag3dChkGimbal.checked; render3DDiagram(); });
if (diag3dChkSun) diag3dChkSun.addEventListener("change", () => { diag3dState.showSun = diag3dChkSun.checked; render3DDiagram(); });
if (diag3dChkPlane) diag3dChkPlane.addEventListener("change", () => { diag3dState.showPlane = diag3dChkPlane.checked; render3DDiagram(); });

if (diag3dBtnAzGamma && diag3dBtnAzA) {
  diag3dBtnAzGamma.addEventListener("click", () => {
    diag3dState.azNotation = "gamma";
    diag3dBtnAzGamma.classList.add("active");
    diag3dBtnAzA.classList.remove("active");
    render3DDiagram();
  });
  diag3dBtnAzA.addEventListener("click", () => {
    diag3dState.azNotation = "A";
    diag3dBtnAzA.classList.add("active");
    diag3dBtnAzGamma.classList.remove("active");
    render3DDiagram();
  });
}

const diag3dBtnReset = document.getElementById("diag3d-btn-reset");
if (diag3dBtnReset) {
  diag3dBtnReset.addEventListener("click", () => {
    diag3dState.camYaw = -45;
    diag3dState.camPitch = 22;
    render3DDiagram();
  });
}

if (diag3dWrapper) {
  let d3dDragging = false, d3dLastX = 0, d3dLastY = 0;
  diag3dWrapper.addEventListener("pointerdown", (e) => {
    d3dDragging = true; d3dLastX = e.clientX; d3dLastY = e.clientY;
    try { diag3dWrapper.setPointerCapture(e.pointerId); } catch (_) { }
  });
  diag3dWrapper.addEventListener("pointermove", (e) => {
    if (!d3dDragging) return;
    const dx = e.clientX - d3dLastX, dy = e.clientY - d3dLastY;
    d3dLastX = e.clientX; d3dLastY = e.clientY;
    diag3dState.camYaw = Math.round(((diag3dState.camYaw - dx * 0.45 + 180) % 360 + 360) % 360 - 180);
    diag3dState.camPitch = Math.round(d3dClamp(diag3dState.camPitch + dy * 0.35, 5, 75));
    render3DDiagram();
  });
  diag3dWrapper.addEventListener("pointerup", (e) => {
    d3dDragging = false;
    try { diag3dWrapper.releasePointerCapture(e.pointerId); } catch (_) { }
  });
}

// ============================================================================
// Chart Tabs Controller
// ============================================================================
const CHART_TAB_KEY = "solar_tracker_chart_tab";

function setActiveChartTab(tabId) {
  const buttons = document.querySelectorAll(".chart-tab-btn");
  const panes = document.querySelectorAll(".chart-tab-pane");
  if (!buttons.length || !panes.length) return;

  buttons.forEach(btn => {
    const isMatch = btn.dataset.tab === tabId;
    btn.classList.toggle("active", isMatch);
    btn.setAttribute("aria-selected", isMatch ? "true" : "false");
  });
  panes.forEach(pane => {
    pane.classList.toggle("active", pane.dataset.tabPane === tabId);
  });

  try { localStorage.setItem(CHART_TAB_KEY, tabId); } catch (_) {}
  queueDraw();
}

function initChartTabs() {
  const buttons = document.querySelectorAll(".chart-tab-btn");
  if (!buttons.length) return;
  buttons.forEach(btn => {
    btn.addEventListener("click", () => setActiveChartTab(btn.dataset.tab));
  });
  let savedTab = "motors";
  try {
    const stored = localStorage.getItem(CHART_TAB_KEY);
    if (stored && document.querySelector(`.chart-tab-pane[data-tab-pane="${stored}"]`)) {
      savedTab = stored;
    }
  } catch (_) {}
  setActiveChartTab(savedTab);
}

initChartTabs();

// Initialization
initApp().catch(() => { setStatus("INITIALIZATION ERROR", "error"); });
updateSolarLoop();
setInterval(updateSolarLoop, 1000);
fetchWeather(); setInterval(fetchWeather, 15 * 60 * 1000);
