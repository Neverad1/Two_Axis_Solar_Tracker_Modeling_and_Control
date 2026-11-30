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

const angleAValue = document.getElementById("angleA-value");
const angleBValue = document.getElementById("angleB-value");
const envTiltVal = document.getElementById("env-tilt-val");
const envRollVal = document.getElementById("env-roll-val");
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

// Application State Variables
let ws = null;
let db = null;
let running = true;
let isConnected = false;
let wantConnection = false;
let keepSendingSetpoint = false;
let isStopActive = false;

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

let dashboardStartTime = Date.now();
let totalCsvSamples = 0;

let currentTzOffset = -5; 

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

function getMechanicalLimits() {
  const minA = parseFloat(limAMin ? limAMin.value : 84);
  const maxA = parseFloat(limAMax ? limAMax.value : 150);
  const minB = parseFloat(limBMin ? limBMin.value : 50);
  const maxB = parseFloat(limBMax ? limBMax.value : 145);

  const safeMinA = isNaN(minA) ? 84 : minA;
  const safeMaxA = isNaN(maxA) ? 150 : maxA;
  const safeMinB = isNaN(minB) ? 50 : minB;
  const safeMaxB = isNaN(maxB) ? 145 : maxB;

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
  angleAValue.textContent = "--"; angleBValue.textContent = "--";
  totalCsvSamples = 0; updateSampleCounter();
  await dbClearSamples(); queueDraw();
}

// ============================================================================
// Kinematics and Coordinate Transformation Algorithms
// ============================================================================
function calcOrientacionSuperficie(motorTilt, motorRoll) {
  const DEG2RAD = Math.PI / 180.0;
  const RAD2DEG = 180.0 / Math.PI;
  const alpha = (motorTilt - 90) * DEG2RAD; 
  const beta  = -(motorRoll - 90) * DEG2RAD; 
  
  const Nx = Math.sin(alpha) * Math.cos(beta);  
  const Ny = Math.sin(beta);               
  const Nz = Math.cos(alpha) * Math.cos(beta);  
  
  const slopeRad = Math.acos(Nz);
  const azimuthRad = Math.atan2(Ny, Nx);
  
  let slopeDeg = slopeRad * RAD2DEG;
  let azimuthRotDeg = azimuthRad * RAD2DEG;
  
  if (azimuthRotDeg < 0) azimuthRotDeg += 360; 
  return { slopeDeg, azimuthRotDeg };
}

function getCenteredAzimuth(az, lat) {
  if (lat >= 0) {
    return az - 180;
  } else {
    let temp = (az + 180) % 360;
    if (temp < 0) temp += 360;
    return -(temp - 180);
  }
}

async function appendSample(angleA, angleB) {
  const { slopeDeg, azimuthRotDeg } = calcOrientacionSuperficie(angleA, angleB);
  liveCalculatedAzimuth = azimuthRotDeg;
  liveCalculatedZenith = slopeDeg;

  const DEG2RAD = Math.PI / 180;
  let cos_inc = Math.cos(theoreticalCalculatedZenith*DEG2RAD) * Math.cos(liveCalculatedZenith*DEG2RAD) + Math.sin(liveCalculatedZenith*DEG2RAD) * Math.sin(theoreticalCalculatedZenith*DEG2RAD) * Math.cos((theoreticalCalculatedAzimuth - liveCalculatedAzimuth)*DEG2RAD);
  cos_inc = Math.max(-1, Math.min(1, cos_inc)); 
  currentIncidenceReal = Math.acos(cos_inc) * (180 / Math.PI);

  const t = Date.now();
  const lat = parseFloat(document.getElementById("loc-lat").value) || 0;
  const centeredSunAz = getCenteredAzimuth(theoreticalCalculatedAzimuth, lat);
  const centeredPanAz = getCenteredAzimuth(liveCalculatedAzimuth, lat);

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

  angleAValue.textContent = angleA.toFixed(3);
  angleBValue.textContent = angleB.toFixed(3);

  if (isCalibratorMode && (spAInput.value === "--" || spBInput.value === "--")) {
    const limits = getMechanicalLimits();
    const clampedA = Math.max(limits.minA, Math.min(limits.maxA, angleA));
    const clampedB = Math.max(limits.minB, Math.min(limits.maxB, angleB));

    spAInput.type = "text";
    spBInput.type = "text";
    spAInput.value = clampedA.toFixed(1);
    spBInput.value = clampedB.toFixed(1);
    lastSetpointA = normalizeAngle(clampedA);
    lastSetpointB = normalizeAngle(clampedB);
    if (ws && ws.readyState === WebSocket.OPEN) {
      sendSetpointsNow();
      startSetpointHold();
    }
  }

  queueDraw();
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
      try { ws.send("PING"); } catch (_) {}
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
    const clampedA = Math.max(limits.minA, Math.min(limits.maxA, Number(lastSetpointA) || limits.minA));
    const clampedB = Math.max(limits.minB, Math.min(limits.maxB, Number(lastSetpointB) || limits.minB));
    lastSetpointA = clampedA;
    lastSetpointB = clampedB;

    ws.send(`SP,${clampedA.toFixed(1)},${clampedB.toFixed(1)}`); 
    envTiltVal.textContent = clampedA.toFixed(1) + "°";
    envRollVal.textContent = clampedB.toFixed(1) + "°";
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
  lastSetpointA = normalizeAngle(clampedA);
  lastSetpointB = normalizeAngle(clampedB);
  keepSendingSetpoint = true;
  
  if (ws && ws.readyState === WebSocket.OPEN) sendSetpointsNow();
  startSetpointHold();
}

function deactivateSetpointHold() {
  keepSendingSetpoint = false;
  envTiltVal.textContent = "--";
  envRollVal.textContent = "--";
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

  const rawA = angleAValue ? angleAValue.textContent.trim() : "--";
  const rawB = angleBValue ? angleBValue.textContent.trim() : "--";

  const liveA = parseFloat(rawA);
  const liveB = parseFloat(rawB);

  const hasReadingA = !isNaN(liveA) && isFinite(liveA) && rawA !== "--";
  const hasReadingB = !isNaN(liveB) && isFinite(liveB) && rawB !== "--";

  spAInput.type = "text";
  spBInput.type = "text";

  if (hasReadingA && hasReadingB) {
    const limits = getMechanicalLimits();
    const clampedA = Math.max(limits.minA, Math.min(limits.maxA, liveA));
    const clampedB = Math.max(limits.minB, Math.min(limits.maxB, liveB));

    spAInput.value = clampedA.toFixed(1);
    spBInput.value = clampedB.toFixed(1);
    lastSetpointA = normalizeAngle(clampedA);
    lastSetpointB = normalizeAngle(clampedB);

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

  lastSetpointA = normalizeAngle(parseFloat(spAInput.value));
  lastSetpointB = normalizeAngle(parseFloat(spBInput.value));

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
      const live = parseFloat(angleAValue.textContent);
      if (!isNaN(live) && isFinite(live)) currentVal = live;
      else return; // No sensor data available
    }
    let newVal = currentVal + (direction * step);
    newVal = Math.max(limits.minA, Math.min(limits.maxA, newVal));
    spAInput.type = "text";
    spAInput.value = newVal.toFixed(1);
    lastSetpointA = normalizeAngle(newVal);
  } else if (motor === 'B') {
    let currentVal = parseFloat(spBInput.value);
    if (isNaN(currentVal)) {
      const live = parseFloat(angleBValue.textContent);
      if (!isNaN(live) && isFinite(live)) currentVal = live;
      else return; // No sensor data available
    }
    let newVal = currentVal + (direction * step);
    newVal = Math.max(limits.minB, Math.min(limits.maxB, newVal));
    spBInput.type = "text";
    spBInput.value = newVal.toFixed(1);
    lastSetpointB = normalizeAngle(newVal);
  }

  keepSendingSetpoint = true;
  if (ws && ws.readyState === WebSocket.OPEN) {
    sendSetpointsNow();
    startSetpointHold();
  }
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
    const autoZen = Math.abs(latVal);
    
    const { motorXTilt, motorYRoll } = convertCoordsToMotorAngles(autoAz, autoZen, safeMinA, safeMaxA, safeMinB, safeMaxB);
    
    nightMotXInput.value = motorXTilt.toFixed(1);
    nightMotYInput.value = motorYRoll.toFixed(1);
    
    const displayAz = getCenteredAzimuth(autoAz, latVal);
    nightAzInput.value = displayAz.toFixed(1);
    nightZenInput.value = autoZen.toFixed(1);
  } else {
    nightMotXInput.disabled = false;
    nightMotYInput.disabled = false;
    
    const valX = parseFloat(nightMotXInput.value) || 90.0;
    const valY = parseFloat(nightMotYInput.value) || 90.0;
    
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
      if (keepSendingSetpoint) { sendSetpointsNow(); startSetpointHold(); }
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
    
    const angleA = Number(parts[1]); const angleB = Number(parts[2]);
    if (!Number.isFinite(angleA) || !Number.isFinite(angleB)) return;
    
    lastDataArrivalMs = Date.now();
    if (running) await appendSample(angleA, angleB);
  };
  
  socket.onerror = () => { if (ws === socket) setStatus("CONNECTION ERROR", "error"); };
  
  socket.onclose = () => {
    if (ws !== socket) return;
    cleanupSocket(); ws = null; isConnected = false; stopHeartbeat(); stopSetpointHold(); stopStopHold(); updateConnectButton();
    envTiltVal.textContent = "--";
    envRollVal.textContent = "--";
    if (wantConnection) { setStatus("DISCONNECTED. RECONNECTING...", "warn"); scheduleReconnect(); } 
    else { setStatus("DISCONNECTED", "error"); statusNote.textContent = "Connection closed"; }
  };
}

function disconnectWebSocket() {
  wantConnection = false;
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  stopHeartbeat(); stopSetpointHold(); stopStopHold();
  if (ws) { const socket = ws; ws = null; cleanupSocket(); try { socket.close(); } catch (_) {} }
  isConnected = false; updateConnectButton(); setStatus("DISCONNECTED", "error"); statusNote.textContent = "Connection closed manually";
  envTiltVal.textContent = "--";
  envRollVal.textContent = "--";
}

function scheduleReconnect() {
  if (!wantConnection || reconnectTimer) return;
  const delay = reconnectDelayMs; reconnectDelayMs = Math.min(reconnectDelayMs * 2, 8000);
  statusNote.textContent = `Retrying in ${Math.round(delay / 1000)} s...`;
  reconnectTimer = setTimeout(() => { reconnectTimer = null; if (wantConnection) connectWebSocket(); }, delay);
}

function forceReconnect() {
  if (!wantConnection) return;
  if (ws) { const socket = ws; ws = null; cleanupSocket(); try { socket.close(); } catch (_) {} }
  isConnected = false; updateConnectButton(); stopHeartbeat(); stopSetpointHold(); stopStopHold();
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  scheduleReconnect();
  envTiltVal.textContent = "--";
  envRollVal.textContent = "--";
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
    "Setpoint_Motor_X_Tilt_deg",
    "Real_Motor_X_Tilt_deg",
    "Setpoint_Motor_Y_Roll_deg",
    "Real_Motor_Y_Roll_deg",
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
  const d = new Date(timestamp);
  const pad = (n) => String(n).padStart(2, '0');
  const timeStr = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  if (rangeMs > 24 * 3600 * 1000) {
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } else if (rangeMs > 60 * 1000) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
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
  const gridColor = isLight ? "#e2e8f0" : "#1c2936";
  const axisTextColor = isLight ? "#475569" : "#9db0c4";
  const borderLineColor = isLight ? "#cbd5e1" : "#425466";
  const noDataColor = isLight ? "#64748b" : "#627285";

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
  
  ctx.fillStyle = axisTextColor; ctx.font = "11px Segoe UI"; ctx.textAlign = "right";
  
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
    ctx.fillStyle = noDataColor; ctx.font = "13px Segoe UI"; ctx.textAlign = "center";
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
  
  ctx.textAlign = "right"; ctx.font = "12px Segoe UI"; ctx.fillStyle = lineColor;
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

  drawChart(ctxA, canvasA, graphDataA, cyanCol, "", 90, 175);
  drawChart(ctxB, canvasB, graphDataB, pinkCol, "", 25, 155);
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
  
  if (chartType === 'A') { title = "Motor X (Tilt) - Setpoint vs Real (Historical)"; color = cyanCol; yMin = 90; yMax = 175; }
  if (chartType === 'B') { title = "Motor Y (Roll) - Setpoint vs Real (Historical)"; color = pinkCol; yMin = 25; yMax = 155; }
  if (chartType === 'AZ') { title = "Sun Azimuth (Theoretical) - Full History"; color = yellowCol; yMin = -180; yMax = 180; }
  if (chartType === 'ZE') { title = "Sun Zenith (Theoretical) - Full History"; color = orangeCol; yMin = 0; yMax = 180; }
  if (chartType === 'PAZ') { title = "Panel Azimuth - Setpoint vs Real (Historical)"; color = yellowCol; yMin = -180; yMax = 180; }
  if (chartType === 'PZE') { title = "Panel Zenith - Setpoint vs Real (Historical)"; color = orangeCol; yMin = 0; yMax = 180; }
  if (chartType === 'INC') { title = "Incidence Angle - Full History"; color = greenCol; yMin = 0; yMax = 90; }
  
  document.getElementById('modal-title').textContent = title;
  
  const rows = await dbGetAllSamples();
  const mappedPoints = [];
  
  rows.forEach((r, i) => {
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
      
      let timestamp = Date.parse(r.date + "T" + r.time);
      if (isNaN(timestamp)) {
        const dParts = r.date.split("-");
        const tParts = r.time.split(":");
        if (dParts.length === 3 && tParts.length === 3) {
          timestamp = new Date(
            parseInt(dParts[0]),
            parseInt(dParts[1]) - 1,
            parseInt(dParts[2]),
            parseInt(tParts[0]),
            parseInt(tParts[1]),
            parseInt(tParts[2])
          ).getTime();
        } else {
          timestamp = i * 1000;
        }
      }
      
      mappedPoints.push({
        x: timestamp,
        yReal: yValReal,
        ySetpoint: yValSetpoint,
        timeStr: `${r.date} ${r.time}`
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
  const gridColor = isLight ? "#e2e8f0" : "#1c2936";
  const axisTextColor = isLight ? "#475569" : "#9db0c4";

  ctxModal.fillStyle = bgFill; ctxModal.fillRect(0, 0, width, height);
  ctxModal.strokeStyle = gridColor; ctxModal.lineWidth = 1;

  for (let i = 0; i <= 6; i++) {
    const y = padTop + (plotHeight * i) / 6; 
    ctxModal.beginPath(); ctxModal.moveTo(padLeft, y); ctxModal.lineTo(width - padRight, y); ctxModal.stroke();
  }
  
  const { xMin, xMax } = getXWindow(mappedPoints);
  const xScale = plotWidth / Math.max(0.0001, xMax - xMin || 1);
  const yScale = plotHeight / Math.max(0.0001, yMax - yMin);
  
  ctxModal.fillStyle = axisTextColor; ctxModal.font = "12px Segoe UI"; ctxModal.textAlign = "right";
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
  
  ctxModal.fillStyle = axisTextColor; ctxModal.font = "12px Segoe UI"; ctxModal.textAlign = "center";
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
  if(!modalRenderedPoints.length) return;
  const tooltip = document.getElementById('chart-tooltip');
  const mx = e.offsetX; const my = e.offsetY;
  
  let closest = null; let minDist = Infinity;
  modalRenderedPoints.forEach(p => {
     const dx = p.cssX - mx; const dy = p.cssY - my;
     const dist = Math.sqrt(dx*dx + dy*dy);
     if(dist < minDist) { minDist = dist; closest = p; }
  });
  
  if(closest && minDist < 40) {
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
        lastSetpointA = normalizeAngle(clampedA);
      }
    }
    if (spBInput && spBInput.value !== "--" && spBInput.value !== "") {
      const valB = parseFloat(spBInput.value);
      if (!isNaN(valB)) {
        const clampedB = Math.max(limits.minB, Math.min(limits.maxB, valB));
        spBInput.value = clampedB.toFixed(1);
        lastSetpointB = normalizeAngle(clampedB);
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
      if (isA) lastSetpointA = normalizeAngle(clamped);
      else lastSetpointB = normalizeAngle(clamped);
      if (ws && ws.readyState === WebSocket.OPEN && keepSendingSetpoint) {
        sendSetpointsNow();
      }
    }
  });
});

function saveMeta() {
  try {
    localStorage.setItem(META_KEY, JSON.stringify({
      ip: ipInput.value.trim(), running, wantConnection, keepSendingSetpoint,
      isAutoSolarMode, isCalibratorMode, isStopActive,
      isNightAuto: cbNightAuto.checked,
      nightMotX: parseFloat(nightMotXInput.value) || 106.4,
      nightMotY: parseFloat(nightMotYInput.value) || 90.0,
      lastSetpointA, lastSetpointB, totalCsvSamples,
      tzOffset: currentTzOffset,
      simSpeedIndex,
      lastTemp: document.getElementById("env-temp").textContent,
      lastPres: document.getElementById("env-pres").textContent,
      lA_min: limAMin.value, lA_max: limAMax.value,
      lB_min: limBMin.value, lB_max: limBMax.value
    }));
  } catch (_) {}
}

function loadMeta() {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return;
    const meta = JSON.parse(raw);
    if (!meta || typeof meta !== "object") return;
    if (typeof meta.ip === "string" && meta.ip.trim()) ipInput.value = meta.ip.trim();
    running = meta.running !== false; wantConnection = meta.wantConnection === true; keepSendingSetpoint = meta.keepSendingSetpoint === true;
    isAutoSolarMode = meta.isAutoSolarMode === true;
    isCalibratorMode = meta.isCalibratorMode === true;
    isStopActive = meta.isStopActive === true;
    if (isStopActive) keepSendingSetpoint = false;
    lastSetpointA = normalizeAngle(meta.lastSetpointA ?? 90); lastSetpointB = normalizeAngle(meta.lastSetpointB ?? 90);
    spAInput.value = String(lastSetpointA); spBInput.value = String(lastSetpointB);
    
    cbNightAuto.checked = meta.isNightAuto !== false;
    nightMotXInput.value = String(meta.nightMotX ?? 106.4);
    nightMotYInput.value = String(meta.nightMotY ?? 90.0);
    
    if (meta.tzOffset !== undefined) currentTzOffset = meta.tzOffset;
    if (typeof meta.simSpeedIndex === "number" && meta.simSpeedIndex >= 0 && meta.simSpeedIndex < SPEED_LEVELS.length) {
      simSpeedIndex = meta.simSpeedIndex;
    }
    updateSimSpeedDisplay();
    if (meta.lastTemp) document.getElementById("env-temp").textContent = meta.lastTemp;
    if (meta.lastPres) document.getElementById("env-pres").textContent = meta.lastPres;

    if (meta.lA_min) limAMin.value = meta.lA_min;
    if (meta.lA_max) limAMax.value = meta.lA_max;
    if (meta.lB_min) limBMin.value = meta.lB_min;
    if (meta.lB_max) limBMax.value = meta.lB_max;

    const limits = getMechanicalLimits();
    const clampedA = Math.max(limits.minA, Math.min(limits.maxA, lastSetpointA));
    const clampedB = Math.max(limits.minB, Math.min(limits.maxB, lastSetpointB));
    lastSetpointA = normalizeAngle(clampedA);
    lastSetpointB = normalizeAngle(clampedB);
    if (spAInput && spAInput.value !== "--" && spAInput.value !== "") {
      spAInput.value = String(clampedA.toFixed(1));
    }
    if (spBInput && spBInput.value !== "--" && spBInput.value !== "") {
      spBInput.value = String(clampedB.toFixed(1));
    }
    
    updateModeUI();
    updateNightUI();
  } catch (_) {}
}

async function initApp() {
  initTheme();
  loadMeta();
  if (currentTzOffset === null) {
      currentTzOffset = -(new Date().getTimezoneOffset() / 60);
  }
  document.getElementById("env-gmt").textContent = `GMT${currentTzOffset >= 0 ? '+' : ''}${currentTzOffset}`;

  updateModeUI();
  updateConnectButton(); updateToggleButton();
  db = await openDatabase(); totalCsvSamples = await dbCountSamples(); updateSampleCounter();
  
  drawAll();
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

const calcAzSol = document.getElementById("calc-az-sol");
const calcZenSol = document.getElementById("calc-zen-sol");
const calcIncidencia = document.getElementById("calc-incidencia");
const calcAzimutPanel = document.getElementById("calc-azimut");
const calcZenitPanel = document.getElementById("calc-zenit");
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
    if (simSpeedIndex > 0) {
        simSpeedIndex--;
        updateSimSpeedDisplay();
        saveMeta();
    }
});

btnSpeedPlus.addEventListener("click", () => {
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

cbManualTime.addEventListener("change", (e) => { 
  if (e.target.checked) {
      manualClockContainer.style.display = "block";
      const d = new Date();
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      testDate.value = `${yyyy}-${mm}-${dd}`;
      simHour = d.getHours(); 
      simMin = d.getMinutes();
      simSec = d.getSeconds();
      cbTimeSim.checked = false;
      isTimeSimulation = false;
      document.getElementById("dial-hour").classList.remove("locked-dial");
      document.getElementById("dial-min").classList.remove("locked-dial");
      renderDialHour();
      renderDialMin();
  } else {
      manualClockContainer.style.display = "none"; 
      cbTimeSim.checked = false;
      isTimeSimulation = false;
      document.getElementById("dial-hour").classList.remove("locked-dial");
      document.getElementById("dial-min").classList.remove("locked-dial");
  }
});

cbTimeSim.addEventListener("change", (e) => {
    isTimeSimulation = e.target.checked;
    if (isTimeSimulation) {
        document.getElementById("dial-hour").classList.add("locked-dial");
        document.getElementById("dial-min").classList.add("locked-dial");
    } else {
        document.getElementById("dial-hour").classList.remove("locked-dial");
        document.getElementById("dial-min").classList.remove("locked-dial");
    }
});

function setupDial(dialId, isHour) {
  const dial = document.getElementById(dialId);
  let isDragging = false; 
  let lastAngle = 0;

  function start(e) {
     if (isTimeSimulation) return; 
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
         let d = new Date(testDate.value + "T12:00:00");
         d.setDate(d.getDate() + 1);
         testDate.value = d.toISOString().split('T')[0];
     }
     while (simHour < 0) {
         simHour += 24;
         let d = new Date(testDate.value + "T12:00:00");
         d.setDate(d.getDate() - 1);
         testDate.value = d.toISOString().split('T')[0];
     }

     renderDialHour();
     renderDialMin();
  }

  function end() { isDragging = false; }
  dial.addEventListener("mousedown", start); dial.addEventListener("touchstart", start, {passive: false});
  window.addEventListener("mousemove", doDrag); window.addEventListener("touchmove", doDrag, {passive: false});
  window.addEventListener("mouseup", end); window.addEventListener("touchend", end);
}

setupDial("dial-hour", true);
setupDial("dial-min", false);

function convertCoordsToMotorAngles(azimuthDeg, zenithDeg, safeMinA, safeMaxA, safeMinB, safeMaxB) {
  const offsetTilt = 90;
  const offsetRoll = 90;
  
  const azRad = azimuthDeg * (Math.PI / 180.0);
  const zenRad = zenithDeg * (Math.PI / 180.0);
  const X = Math.sin(zenRad) * Math.cos(azRad);
  const Y = Math.sin(zenRad) * Math.sin(azRad);
  const Z = Math.cos(zenRad);
  
  const tiltCrudo = Math.atan2(X, Z) * (180.0 / Math.PI);
  const Y_seguro = Math.max(Math.min(Y, 1), -1);
  const rollCrudo = Math.asin(Y_seguro) * (180.0 / Math.PI);

  const tiltFisicoIdeal = offsetTilt + tiltCrudo;
  const rollFisicoIdeal = offsetRoll - rollCrudo; 

  const motorXTilt = Math.max(Math.min(tiltFisicoIdeal, safeMaxA), safeMinA);
  const motorYRoll = Math.max(Math.min(rollFisicoIdeal, safeMaxB), safeMinB);

  return { motorXTilt, motorYRoll };
}

function controlPanelLimitesAbsolutos(azimuthDeg, zenithDeg, currentDecHour, sunriseDec, sunsetDec) {
  const limits = getMechanicalLimits();
  const safeMinA = limits.minA;
  const safeMaxA = limits.maxA;
  const safeMinB = limits.minB;
  const safeMaxB = limits.maxB;

  if (currentDecHour < sunriseDec || currentDecHour > sunsetDec) {
    const rawX = parseFloat(nightMotXInput.value) || 90.0;
    const rawY = parseFloat(nightMotYInput.value) || 90.0;
    const motorXTilt = Math.max(Math.min(rawX, safeMaxA), safeMinA);
    const motorYRoll = Math.max(Math.min(rawY, safeMaxB), safeMinB);
    return { motorXTilt, motorYRoll };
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
  const L0 = [[175347046,0,0], [3341656,4.6692568,6283.07585], [34894,4.6261,12566.1517], [3497,2.7441,5753.3849]];
  const L1 = [[628331966747,0,0], [206059,2.678235,6283.07585]]; const L2 = [[52919,0,0], [8720,1.0721,6283.0758]];
  const L3 = [[289,5.844,6283.076]]; const L4 = [[114,3.142,0]]; const L5 = [[1,3.14,0]];
  let L_rad = (sumT(L0) + sumT(L1)*JME + sumT(L2)*Math.pow(JME, 2) + sumT(L3)*Math.pow(JME, 3) + sumT(L4)*Math.pow(JME, 4) + sumT(L5)*Math.pow(JME, 5)) / Math.pow(10, 8);
  let L_deg = mod(L_rad * RAD2DEG, 360);

  const B0 = [[280,3.199,84334.662], [102,5.422,5507.553]]; const B1 = [[9,3.9,5507.55]];
  let B_deg = ((sumT(B0) + sumT(B1)*JME) / Math.pow(10, 8)) * RAD2DEG;
  const R0 = [[100013989,0,0], [1670700,3.0984635,6283.07585]]; const R1 = [[103019,1.10749,6283.07585]]; const R2 = [[4359,5.7846,6283.0758]];
  let R = (sumT(R0) + sumT(R1)*JME + sumT(R2)*Math.pow(JME, 2)) / Math.pow(10, 8);

  let Theta = mod(L_deg + 180, 360); let Beta = -B_deg;
  let X4 = 125.04452 - 1934.136261 * JCE + 0.0020708 * Math.pow(JCE, 2);
  let Eps0_sec = 84381.448 - 4680.93*JME - 1.55*Math.pow(JME, 2) + 1999.25*Math.pow(JME, 3);
  let Del_Psi = (-171996 - 174.2 * JCE) * Math.sin(X4 * DEG2RAD) / 36000000;
  let Del_Eps = (92025 + 8.9 * JCE) * Math.cos(X4 * DEG2RAD) / 36000000;
  let Eps = (Eps0_sec / 3600) + Del_Eps;
  let Del_Tau = -20.4898 / (3600 * R); let Lambda = Theta + Del_Psi + Del_Tau;

  let Nu0 = 280.46061837 + 360.98564736629 * (JD - 2451545) + 0.000387933 * Math.pow(JC, 2);
  let Nu = mod(Nu0 + Del_Psi * cosd(Eps), 360);
  let Alpha = mod(atan2d(sind(Lambda)*cosd(Eps) - tand(Beta)*sind(Eps), cosd(Lambda)), 360);
  let Delta = asind(sind(Beta)*cosd(Eps) + cosd(Beta)*sind(Eps)*sind(Lambda));
  let H = mod(Nu + Lon - Alpha, 360);

  let Xi = 8.794 / (3600 * R); let u = Math.atan(0.99664719 * Math.tan(Lat * DEG2RAD));
  let x = Math.cos(u) + (Elev / 6378140) * cosd(Lat); let y = 0.99664719 * Math.sin(u) + (Elev / 6378140) * sind(Lat);
  let Del_Alpha = atan2d(-x * sind(Xi) * sind(H), cosd(Delta) - x * sind(Xi) * cosd(H));
  let H_prime = H - Del_Alpha; let Delta_prime = atan2d((sind(Delta) - y*sind(Xi)) * cosd(Del_Alpha), cosd(Delta) - x*sind(Xi)*cosd(H));

  let e0 = asind(sind(Lat)*sind(Delta_prime) + cosd(Lat)*cosd(Delta_prime)*cosd(H_prime));
  let Del_e = (Pres / 1010) * (283 / (273 + Temp)) * (1.02 / (60 * Math.tan((e0 + 10.3 / (e0 + 5.11)) * DEG2RAD)));
  let Zenith = 90 - (e0 + Del_e);
  let Gamma = atan2d(sind(H_prime), cosd(H_prime)*sind(Lat) - tand(Delta_prime)*cosd(Lat));
  let Azimuth = mod(Gamma + 180, 360);

  let argumento_acos = (sind(-0.8333) - sind(Lat)*sind(Delta)) / (cosd(Lat)*cosd(Delta));
  let H0 = 0; if (argumento_acos > 1) { H0 = 0; } else if (argumento_acos < -1) { H0 = 180; } else { H0 = acosd(argumento_acos); }

  let Duracion = (H0 * 2) / 15;
  let M_eot = mod(280.4664567 + 360007.6982779 * JME, 360); 
  let EoT = 4 * (M_eot - 0.0057183 - Alpha + Del_Psi * cosd(Eps)); 
  let Mediodia_Solar = 12 - (Lon - (Timezone * 15)) / 15 - EoT / 60;
  
  let Amanecer = Mediodia_Solar - (H0 / 15); 
  let Atardecer = Mediodia_Solar + (H0 / 15);

  const f_h = (dh) => { if (isNaN(dh) || dh < 0) return "--:--"; let h = Math.floor(dh); let m = Math.round((dh - h) * 60); if (m === 60) { h += 1; m = 0; } return String(h).padStart(2,'0') + ':' + String(m).padStart(2,'0'); };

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
    if(data && data.current) { 
      envTemp.textContent = data.current.temperature_2m; 
      envPres.textContent = data.current.surface_pressure; 
      if (data.utc_offset_seconds !== undefined) {
         currentTzOffset = data.utc_offset_seconds / 3600;
      }
      document.getElementById("env-gmt").textContent = `GMT${currentTzOffset >= 0 ? '+' : ''}${currentTzOffset}`;
      saveMeta();
    }
  } catch (err) {
    if (currentTzOffset === null) {
        currentTzOffset = -(new Date().getTimezoneOffset() / 60);
    }
    document.getElementById("env-gmt").textContent = `GMT${currentTzOffset >= 0 ? '+' : ''}${currentTzOffset} (Offline)`;
  }
}

function updateSolarLoop() {
  let now;
  
  if (cbManualTime.checked && testDate.value) {
    if (isTimeSimulation) {
        const stepSec = SPEED_LEVELS[simSpeedIndex] ? SPEED_LEVELS[simSpeedIndex].sec : 480;
        simSec += stepSec; 
        while (simSec >= 60) { simSec -= 60; simMin += 1; }
        while (simSec < 0) { simSec += 60; simMin -= 1; }
        while (simMin >= 60) { simMin -= 60; simHour += 1; }
        while (simMin < 0) { simMin += 60; simHour -= 1; }
        while (simHour >= 24) {
            simHour -= 24;
            let d = new Date(testDate.value + "T12:00:00");
            d.setDate(d.getDate() + 1);
            testDate.value = d.toISOString().split('T')[0];
        }
        while (simHour < 0) {
            simHour += 24;
            let d = new Date(testDate.value + "T12:00:00");
            d.setDate(d.getDate() - 1);
            testDate.value = d.toISOString().split('T')[0];
        }
        renderDialHour();
        renderDialMin();
    }
    now = new Date(`${testDate.value}T${String(Math.floor(simHour)).padStart(2,'0')}:${String(Math.floor(simMin)).padStart(2,'0')}:${String(Math.floor(simSec)).padStart(2,'0')}`);
  } else {
    now = new Date();
  }
  
  const formattedDate = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, '0') + "-" + String(now.getDate()).padStart(2, '0');
  const formattedTime = String(now.getHours()).padStart(2, '0') + ":" + String(now.getMinutes()).padStart(2, '0') + ":" + String(now.getSeconds()).padStart(2, '0');

  envTime.textContent = formattedTime; 
  envDate.textContent = formattedDate;
  
  const offset = currentTzOffset;
  
  const pos = SPA_Algoritmo(now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds(), offset, 69.0, parseFloat(locLat.value), parseFloat(locLon.value), parseFloat(locAlt.value), parseFloat(envPres.textContent)||1010, parseFloat(envTemp.textContent)||15);

  theoreticalCalculatedAzimuth = pos.Azimuth;
  theoreticalCalculatedZenith = pos.Zenith;

  const currentLat = parseFloat(locLat.value) || 0;
  const centeredSun = getCenteredAzimuth(pos.Azimuth, currentLat);

  calcAzSol.textContent = centeredSun.toFixed(2) + "°";
  document.getElementById("calc-az-sol-nrel").textContent = "NREL: " + pos.Azimuth.toFixed(2) + "°";

  calcZenSol.textContent = pos.Zenith.toFixed(2) + "°";
  envSunrise.textContent = pos.Amanecer;
  envSunset.textContent = pos.Atardecer;
  envDuration.textContent = pos.Duracion;

  if (isAutoSolarMode) {
    const currentDecHour = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    const cmds = controlPanelLimitesAbsolutos(pos.Azimuth, pos.Zenith, currentDecHour, pos.AmanecerDec, pos.AtardecerDec);

    spAInput.value = cmds.motorXTilt.toFixed(1);
    spBInput.value = cmds.motorYRoll.toFixed(1);
    lastSetpointA = normalizeAngle(cmds.motorXTilt);
    lastSetpointB = normalizeAngle(cmds.motorYRoll);
    
    if(ws && ws.readyState === WebSocket.OPEN) sendSetpointsNow(); 
  }

  const isReceivingData = isConnected && (Date.now() - lastDataArrivalMs < 2000);

  if (isReceivingData) {
      const currentLat = parseFloat(locLat.value) || 0;
      const centeredPan = getCenteredAzimuth(liveCalculatedAzimuth, currentLat);
      calcAzimutPanel.textContent = centeredPan.toFixed(2) + "°";
      document.getElementById("calc-azimut-nrel").textContent = "NREL: " + liveCalculatedAzimuth.toFixed(2) + "°";
      
      calcZenitPanel.textContent = liveCalculatedZenith.toFixed(2) + "°";
      calcIncidencia.textContent = currentIncidenceReal.toFixed(2) + "°";
      
      if (running && keepSendingSetpoint) {
          let mx = parseFloat(angleAValue.textContent) || 0;
          let my = parseFloat(angleBValue.textContent) || 0;

          const lat = parseFloat(locLat.value) || 0;
          const centeredSunAz = getCenteredAzimuth(pos.Azimuth, lat);
          const centeredPanAz = getCenteredAzimuth(liveCalculatedAzimuth, lat);

          const rowData = {
            date: formattedDate, time: formattedTime,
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
      calcAzimutPanel.textContent = "--";
      document.getElementById("calc-azimut-nrel").textContent = "NREL: --";
      calcZenitPanel.textContent = "--";
      calcIncidencia.textContent = "--";
      angleAValue.textContent = "--";
      angleBValue.textContent = "--";
      envTiltVal.textContent = "--";
      envRollVal.textContent = "--";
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
  if (ws && ws.readyState === WebSocket.OPEN) sendSetpointsNow();
  startSetpointHold();
  saveMeta();
});

btnStop.addEventListener("click", () => {
  toggleStopMode();
});

// Initialization
initApp().catch(() => { setStatus("INITIALIZATION ERROR", "error"); });
setInterval(updateSolarLoop, 1000); 
fetchWeather(); setInterval(fetchWeather, 15 * 60 * 1000);