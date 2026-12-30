const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const LOGO_STORAGE_PREFIX = "pizarra_tuprofe_logo_";
const AUTOSAVE_STORAGE_KEY = "pizarra_tuprofe_autosave_v1";
const PROPS_COLLAPSED_KEY = "pizarra_tuprofe_props_collapsed_v1";
const BARS_STATE_KEY = "mateboard_bars_state_v1";
const GRID_STEP = 24;

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.remove("show"), 3000);
}

// Minimizar / expandir panel lateral izquierdo
const propertiesPanel = document.getElementById("properties-panel");
const togglePropsBtn = document.getElementById("toggle-props-btn");

function setPropertiesCollapsed(collapsed, persist = true) {
  if (!propertiesPanel || !togglePropsBtn) return;
  propertiesPanel.classList.toggle("collapsed", collapsed);
  togglePropsBtn.textContent = collapsed ? "➕" : "➖";
  togglePropsBtn.title = collapsed ? "Expandir panel" : "Minimizar panel";
  if (persist) {
    try {
      localStorage.setItem(PROPS_COLLAPSED_KEY, collapsed ? "1" : "0");
    } catch {}
  }
}

if (togglePropsBtn) {
  togglePropsBtn.addEventListener("click", () => {
    const isCollapsed = propertiesPanel.classList.contains("collapsed");
    setPropertiesCollapsed(!isCollapsed, true);
  });
}

try {
  setPropertiesCollapsed(localStorage.getItem(PROPS_COLLAPSED_KEY) === "1", false);
} catch {}

// Minimizar / expandir barras (superior, inferior y zoom)
const toggleTopBarBtn = document.getElementById("toggle-top-bar-btn");
const toggleBottomBarBtn = document.getElementById("toggle-bottom-bar-btn");
const toggleZoomBarBtn = document.getElementById("toggle-zoom-bar-btn");

const barsState = { top: false, bottom: false, zoom: false };

function syncBarButton(btn, hidden, label) {
  if (!btn) return;
  btn.textContent = hidden ? "➕" : "➖";
  btn.title = hidden ? `Expandir ${label}` : `Minimizar ${label}`;
}

function applyBarsState(persist = true) {
  document.body.classList.toggle("hide-top-bar", barsState.top);
  document.body.classList.toggle("hide-bottom-bar", barsState.bottom);
  document.body.classList.toggle("hide-zoom-bar", barsState.zoom);

  syncBarButton(toggleTopBarBtn, barsState.top, "barra superior");
  syncBarButton(toggleBottomBarBtn, barsState.bottom, "barra inferior");
  syncBarButton(toggleZoomBarBtn, barsState.zoom, "barra de zoom");

  if (barsState.top) closeAllDropdowns();

  if (persist) {
    try {
      localStorage.setItem(BARS_STATE_KEY, JSON.stringify(barsState));
    } catch {}
  }
}

toggleTopBarBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  barsState.top = !barsState.top;
  applyBarsState(true);
});

toggleBottomBarBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  barsState.bottom = !barsState.bottom;
  applyBarsState(true);
});

toggleZoomBarBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  barsState.zoom = !barsState.zoom;
  applyBarsState(true);
});

try {
  const savedBars = JSON.parse(localStorage.getItem(BARS_STATE_KEY) || "null");
  if (savedBars && typeof savedBars === "object") {
    barsState.top = Boolean(savedBars.top);
    barsState.bottom = Boolean(savedBars.bottom);
    barsState.zoom = Boolean(savedBars.zoom);
  }
} catch {}
applyBarsState(false);

let tool = "pencil";
let color = "#1e1e1e";
let strokeWidth = 2;
let isSketchy = true;
let snapToGrid = false;
let showMeasurements = true;
let showCompassDiameter = false;
let gridType = "lines";

let panX = 0;
let panY = 0;
let zoom = 1;
let isPanning = false;
let isSpacePressed = false;
let panStart = { x: 0, y: 0 };

function createEmptyPage(name = "Pág 1") {
  return {
    id: `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    gridType: "lines",
    panX: 0,
    panY: 0,
    zoom: 1,
    elements: [],
    redoStack: []
  };
}

let pages = [createEmptyPage("Pág 1")];
let currentPageIndex = 0;

let elements = pages[0].elements;
let redoStack = pages[0].redoStack;

let isDrawing = false;
let currentElement = null;
let selectedElement = null;
let isDraggingElement = false;
let dragStartWorld = { x: 0, y: 0 };

let compassCenter = null;
let compassGuideEnd = null;

let laserPoints = [];
let laserAnimId = null;

const loadedLogos = { left: null, right: null };

// Desplegables de la barra superior
function closeAllDropdowns() {
  document.querySelectorAll(".dropdown").forEach(d => d.classList.remove("open"));
}

document.querySelectorAll("[data-dropdown-toggle]").forEach(btn => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const id = btn.dataset.dropdownToggle;
    const dd = document.getElementById(id);
    const wasOpen = dd.classList.contains("open");
    closeAllDropdowns();
    if (!wasOpen) dd.classList.add("open");
  });
});

window.addEventListener("click", closeAllDropdowns);

function applySnap(pt) {
  if (!snapToGrid) return pt;
  return {
    x: Math.round(pt.x / GRID_STEP) * GRID_STEP,
    y: Math.round(pt.y / GRID_STEP) * GRID_STEP
  };
}

function hydrateElement(el) {
  if (el && el.type === "image" && el.src) {
    const img = new Image();
    img.onload = () => redraw();
    img.src = el.src;
    return { ...el, img };
  }
  return el;
}

function serializeElement(el) {
  if (el.type === "image") {
    const { img, ...rest } = el;
    return rest;
  }
  return el;
}

function syncCurrentPageState() {
  const page = pages[currentPageIndex];
  if (!page) return;
  page.elements = elements;
  page.redoStack = redoStack;
  page.gridType = gridType;
  page.panX = panX;
  page.panY = panY;
  page.zoom = zoom;
}

function saveAutosaveToStorage() {
  try {
    syncCurrentPageState();
    const payload = {
      version: 2,
      savedAt: new Date().toISOString(),
      currentPageIndex,
      isSketchy,
      snapToGrid,
      showMeasurements,
      showCompassDiameter,
      color,
      strokeWidth,
      pages: pages.map(p => ({
        id: p.id,
        name: p.name,
        gridType: p.gridType,
        panX: p.panX,
        panY: p.panY,
        zoom: p.zoom,
        elements: (p.elements || []).map(serializeElement),
        redoStack: (p.redoStack || []).map(serializeElement)
      }))
    };
    localStorage.setItem(AUTOSAVE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignorado si supera cuota de localStorage
  }
}

function loadAutosaveFromStorage() {
  try {
    const raw = localStorage.getItem(AUTOSAVE_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.pages) || parsed.pages.length === 0) return false;

    pages = parsed.pages.map((p, idx) => ({
      id: p.id || `page-${idx + 1}`,
      name: p.name || `Pág ${idx + 1}`,
      gridType: p.gridType || "lines",
      panX: Number(p.panX) || 0,
      panY: Number(p.panY) || 0,
      zoom: Number(p.zoom) || 1,
      elements: (p.elements || []).map(hydrateElement),
      redoStack: (p.redoStack || []).map(hydrateElement)
    }));

    currentPageIndex = Math.min(Math.max(Number(parsed.currentPageIndex) || 0, 0), pages.length - 1);
    if (typeof parsed.isSketchy === "boolean") {
      isSketchy = parsed.isSketchy;
      document.getElementById("sketchy-toggle").checked = isSketchy;
    }
    if (typeof parsed.snapToGrid === "boolean") {
      snapToGrid = parsed.snapToGrid;
      document.getElementById("snap-toggle").checked = snapToGrid;
    }
    if (typeof parsed.showMeasurements === "boolean") {
      showMeasurements = parsed.showMeasurements;
      document.getElementById("measure-toggle").checked = showMeasurements;
    }
    if (typeof parsed.showCompassDiameter === "boolean") {
      showCompassDiameter = parsed.showCompassDiameter;
      document.getElementById("diameter-toggle").checked = showCompassDiameter;
    }
    if (parsed.color) {
      color = parsed.color;
      document.querySelectorAll(".color-swatch").forEach(s => {
        s.classList.toggle("active", s.dataset.color === color);
      });
    }
    if (parsed.strokeWidth) {
      strokeWidth = Number(parsed.strokeWidth) || 2;
      document.getElementById("stroke-width").value = strokeWidth;
      document.getElementById("width-val").textContent = strokeWidth;
    }

    applyPageToWorkspace(currentPageIndex);
    return true;
  } catch {
    return false;
  }
}

function renderPagesBar() {
  const bar = document.getElementById("pages-bar");
  bar.innerHTML = "";
  pages.forEach((p, idx) => {
    const btn = document.createElement("button");
    btn.className = `page-tab ${idx === currentPageIndex ? "active" : ""}`;
    btn.textContent = p.name || `Pág ${idx + 1}`;
    btn.title = "Clic para cambiar de página (doble clic para renombrar)";
    btn.addEventListener("click", () => switchToPage(idx));
    btn.addEventListener("dblclick", () => {
      const nextName = window.prompt("Nombre de la página:", p.name);
      if (nextName && nextName.trim()) {
        p.name = nextName.trim().slice(0, 16);
        renderPagesBar();
        saveAutosaveToStorage();
      }
    });
    bar.appendChild(btn);
  });
}

function applyPageToWorkspace(index) {
  currentPageIndex = index;
  const page = pages[currentPageIndex];
  elements = page.elements;
  redoStack = page.redoStack;
  gridType = page.gridType || "lines";
  panX = page.panX || 0;
  panY = page.panY || 0;
  zoom = page.zoom || 1;
  selectedElement = null;
  compassCenter = null;
  compassGuideEnd = null;
  currentElement = null;
  document.getElementById("grid-type").value = gridType;
  renderPagesBar();
  redraw();
}

function switchToPage(index) {
  if (index === currentPageIndex || index < 0 || index >= pages.length) return;
  syncCurrentPageState();
  applyPageToWorkspace(index);
  saveAutosaveToStorage();
}

document.getElementById("add-page-btn").addEventListener("click", () => {
  syncCurrentPageState();
  const newPage = createEmptyPage(`Pág ${pages.length + 1}`);
  pages.push(newPage);
  applyPageToWorkspace(pages.length - 1);
  saveAutosaveToStorage();
  showToast(`Creada ${newPage.name}`);
});

document.getElementById("del-page-btn").addEventListener("click", () => {
  if (pages.length <= 1) {
    showToast("Debe quedar al menos una página");
    return;
  }
  pages.splice(currentPageIndex, 1);
  pages.forEach((p, i) => {
    if (/^Pág \d+$/.test(p.name)) p.name = `Pág ${i + 1}`;
  });
  const nextIdx = Math.min(currentPageIndex, pages.length - 1);
  applyPageToWorkspace(nextIdx);
  saveAutosaveToStorage();
  showToast("Página eliminada");
});

document.getElementById("export-json-btn").addEventListener("click", () => {
  try {
    syncCurrentPageState();
    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}_${String(now.getHours()).padStart(2, "0")}h`;
    const payload = {
      app: "MateBoard",
      version: 2,
      exportedAt: now.toISOString(),
      currentPageIndex,
      isSketchy,
      snapToGrid,
      showMeasurements,
      showCompassDiameter,
      pages: pages.map(p => ({
        id: p.id,
        name: p.name,
        gridType: p.gridType,
        panX: p.panX,
        panY: p.panY,
        zoom: p.zoom,
        elements: (p.elements || []).map(serializeElement)
      }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${stamp}-mateboard.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("Proyecto JSON exportado");
  } catch (err) {
    console.error(err);
    showToast("Error al exportar JSON");
  }
});

const jsonInput = document.getElementById("json-input");
document.getElementById("import-json-btn").addEventListener("click", () => {
  closeAllDropdowns();
  jsonInput.click();
});
jsonInput.addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed.pages) || parsed.pages.length === 0) {
      showToast("Archivo JSON sin páginas válidas");
      return;
    }
    pages = parsed.pages.map((p, idx) => ({
      id: p.id || `page-${idx + 1}`,
      name: p.name || `Pág ${idx + 1}`,
      gridType: p.gridType || "lines",
      panX: Number(p.panX) || 0,
      panY: Number(p.panY) || 0,
      zoom: Number(p.zoom) || 1,
      elements: (p.elements || []).map(hydrateElement),
      redoStack: []
    }));
    const targetIdx = Math.min(Math.max(Number(parsed.currentPageIndex) || 0, 0), pages.length - 1);
    applyPageToWorkspace(targetIdx);
    saveAutosaveToStorage();
    showToast(`Importadas ${pages.length} página(s)`);
  } catch (err) {
    console.error(err);
    showToast("No se pudo importar el JSON");
  } finally {
    jsonInput.value = "";
  }
});

// Insertar plano cartesiano XY numerado
document.getElementById("insert-axes-btn").addEventListener("click", () => {
  closeAllDropdowns();
  const center = applySnap(screenToWorld(canvas.width / 2, canvas.height / 2));
  const step = GRID_STEP * 2;
  const range = 6;
  redoStack = [];
  const axesEl = {
    type: "axes",
    cx: center.x,
    cy: center.y,
    step,
    range,
    color: "#1e1e1e",
    strokeWidth: 2
  };
  elements.push(axesEl);
  selectedElement = axesEl;
  saveAutosaveToStorage();
  redraw();
  showToast("Plano cartesiano XY insertado");
});

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function saveLogoToStorage(side, dataUrl) {
  try {
    localStorage.setItem(`${LOGO_STORAGE_PREFIX}${side}`, dataUrl);
  } catch {}
}

function applyLogoDataUrl(side, dataUrl, persist = true) {
  const imgEl = document.getElementById(side === "left" ? "logo-left" : "logo-right");
  if (imgEl) imgEl.src = dataUrl;
  if (persist) saveLogoToStorage(side, dataUrl);
  const img = new Image();
  img.onload = () => { loadedLogos[side] = img; };
  img.src = dataUrl;
}

function restoreLogosFromStorage() {
  for (const side of ["left", "right"]) {
    try {
      const saved = localStorage.getItem(`${LOGO_STORAGE_PREFIX}${side}`);
      if (saved) applyLogoDataUrl(side, saved, false);
    } catch {}
  }
}

function captureDomImgToDataUrl(imgEl, side) {
  if (!imgEl || !imgEl.complete || imgEl.naturalWidth === 0) return;
  try {
    const temp = document.createElement("canvas");
    temp.width = imgEl.naturalWidth;
    temp.height = imgEl.naturalHeight;
    temp.getContext("2d").drawImage(imgEl, 0, 0);
    applyLogoDataUrl(side, temp.toDataURL("image/png"));
  } catch {}
}

async function tryPreloadLocalLogos() {
  restoreLogosFromStorage();
  const pairs = [
    { side: "left", file: "logo-izq.png", id: "logo-left" },
    { side: "right", file: "logo-der.png", id: "logo-right" }
  ];
  for (const { side, file, id } of pairs) {
    const imgEl = document.getElementById(id);
    if (!imgEl) continue;
    imgEl.addEventListener("load", () => captureDomImgToDataUrl(imgEl, side), { once: true });
    try {
      const res = await fetch(file);
      if (!res.ok) continue;
      const dataUrl = await readAsDataURL(await res.blob());
      applyLogoDataUrl(side, dataUrl);
    } catch {}
  }
}
tryPreloadLocalLogos();

function pickLogosInteractive() {
  return new Promise((resolve) => {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = "image/*";
    picker.multiple = true;
    picker.onchange = async () => {
      const files = Array.from(picker.files || []);
      for (const file of files) {
        const dataUrl = await readAsDataURL(file);
        const name = file.name.toLowerCase();
        if (name.includes("izq")) applyLogoDataUrl("left", dataUrl);
        else if (name.includes("der")) applyLogoDataUrl("right", dataUrl);
        else if (!loadedLogos.left) applyLogoDataUrl("left", dataUrl);
        else applyLogoDataUrl("right", dataUrl);
      }
      setTimeout(() => resolve(files.length > 0), 80);
    };
    picker.click();
  });
}

async function ensureLogosReadyForExport() {
  if (!document.getElementById("export-logos-toggle").checked) return true;
  for (const [side, id] of [["left", "logo-left"], ["right", "logo-right"]]) {
    if (!loadedLogos[side]) {
      const el = document.getElementById(id);
      if (el && el.complete && el.naturalWidth > 0) captureDomImgToDataUrl(el, side);
    }
  }
  if (!loadedLogos.left && !loadedLogos.right) {
    showToast("Selecciona los logos para el encabezado");
    await pickLogosInteractive();
  }
  return true;
}

function updateCursor() {
  if (tool === "hand" || isSpacePressed) canvas.style.cursor = isPanning ? "grabbing" : "grab";
  else if (tool === "select") canvas.style.cursor = isDraggingElement ? "grabbing" : "default";
  else if (tool === "laser") canvas.style.cursor = "none";
  else canvas.style.cursor = "crosshair";
}

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  redraw();
}
window.addEventListener("resize", resizeCanvas);

function screenToWorld(sx, sy) {
  return { x: (sx - panX) / zoom, y: (sy - panY) / zoom };
}

function selectTool(nextTool) {
  tool = nextTool;
  compassCenter = null;
  compassGuideEnd = null;
  currentElement = null;
  if (tool !== "select") selectedElement = null;

  document.querySelectorAll("[data-tool]").forEach(b => b.classList.remove("active"));
  const targetBtn = document.querySelector(`[data-tool="${nextTool}"]`);
  if (targetBtn) {
    targetBtn.classList.add("active");
    const groupId = targetBtn.dataset.group;
    if (groupId) {
      const trigger = document.getElementById(`${groupId}-trigger`);
      if (trigger) {
        trigger.textContent = `${targetBtn.textContent.trim()} ▾`;
        trigger.classList.add("active");
      }
    }
  }

  document.querySelectorAll("[data-dropdown-toggle]").forEach(trig => {
    const ddId = trig.dataset.dropdownToggle;
    if (ddId === "dd-insert") return;
    const hasActive = document.querySelector(`.dropdown-menu [data-group="${ddId}"].active`);
    if (!hasActive) trig.classList.remove("active");
  });

  if (tool === "highlighter" && color === "#1e1e1e") {
    const yellow = document.querySelector('[data-color="#ffd43b"]');
    if (yellow) yellow.click();
  }
  updateCursor();
  redraw();
}

document.querySelectorAll("[data-tool]").forEach(btn => {
  btn.addEventListener("click", () => {
    closeAllDropdowns();
    selectTool(btn.dataset.tool);
  });
});

document.getElementById("grid-type").addEventListener("change", (e) => {
  gridType = e.target.value;
  saveAutosaveToStorage();
  redraw();
});

document.getElementById("snap-toggle").addEventListener("change", (e) => {
  snapToGrid = e.target.checked;
  saveAutosaveToStorage();
  showToast(snapToGrid ? "Imán a cuadrícula activado" : "Imán a cuadrícula desactivado");
});

document.getElementById("measure-toggle").addEventListener("change", (e) => {
  showMeasurements = e.target.checked;
  saveAutosaveToStorage();
  redraw();
});

document.getElementById("diameter-toggle").addEventListener("change", (e) => {
  showCompassDiameter = e.target.checked;
  saveAutosaveToStorage();
  redraw();
});

document.querySelectorAll(".color-swatch").forEach(swatch => {
  swatch.addEventListener("click", () => {
    document.querySelectorAll(".color-swatch").forEach(s => s.classList.remove("active"));
    swatch.classList.add("active");
    color = swatch.dataset.color;
    if (selectedElement && selectedElement.type !== "image") {
      selectedElement.color = color;
      saveAutosaveToStorage();
      redraw();
    }
  });
});

const widthInput = document.getElementById("stroke-width");
const widthVal = document.getElementById("width-val");
widthInput.addEventListener("input", () => {
  strokeWidth = Number(widthInput.value);
  widthVal.textContent = strokeWidth;
  if (selectedElement && selectedElement.type !== "image") {
    selectedElement.strokeWidth = strokeWidth;
    saveAutosaveToStorage();
    redraw();
  }
});

document.getElementById("sketchy-toggle").addEventListener("change", (e) => {
  isSketchy = e.target.checked;
  saveAutosaveToStorage();
  redraw();
});

function applyZoom(newZoom, centerX = canvas.width / 2, centerY = canvas.height / 2) {
  const clamped = Math.min(Math.max(newZoom, 0.2), 4);
  const worldX = (centerX - panX) / zoom;
  const worldY = (centerY - panY) / zoom;
  zoom = clamped;
  panX = centerX - worldX * zoom;
  panY = centerY - worldY * zoom;
  saveAutosaveToStorage();
  redraw();
}

canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  applyZoom(zoom * (e.deltaY < 0 ? 1.1 : 0.9), e.clientX, e.clientY);
}, { passive: false });

document.getElementById("zoom-in-btn").addEventListener("click", () => applyZoom(zoom * 1.2));
document.getElementById("zoom-out-btn").addEventListener("click", () => applyZoom(zoom / 1.2));
document.getElementById("zoom-level").addEventListener("click", () => {
  zoom = 1; panX = 0; panY = 0;
  saveAutosaveToStorage();
  redraw();
  showToast("Vista restablecida al 100%");
});

function animateLaser() {
  const now = performance.now();
  laserPoints = laserPoints.filter(p => now - p.t < 900);
  redraw();
  if (laserPoints.length > 0) laserAnimId = requestAnimationFrame(animateLaser);
  else laserAnimId = null;
}

function addLaserPoint(wx, wy) {
  laserPoints.push({ x: wx, y: wy, t: performance.now() });
  if (!laserAnimId) laserAnimId = requestAnimationFrame(animateLaser);
}

function getElementBounds(el) {
  const pad = el.type === "highlighter" ? 12 : 6;
  if (el.type === "image") return { x: el.x, y: el.y, w: el.w, h: el.h };
  if (el.type === "axes") {
    const span = el.step * el.range;
    return { x: el.cx - span - 16, y: el.cy - span - 16, w: span * 2 + 32, h: span * 2 + 32 };
  }
  if (el.type === "compass") {
    return { x: el.cx - el.radius - pad, y: el.cy - el.radius - pad, w: el.radius * 2 + pad * 2, h: el.radius * 2 + pad * 2 };
  }
  if (
    el.type === "rect" ||
    el.type === "ellipse" ||
    el.type === "triangle" ||
    el.type === "arrow" ||
    el.type === "segment" ||
    el.type === "line"
  ) {
    const minX = Math.min(el.x1, el.x2), minY = Math.min(el.y1, el.y2);
    const maxX = Math.max(el.x1, el.x2), maxY = Math.max(el.y1, el.y2);
    return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
  }
  if (el.type === "pencil" || el.type === "highlighter" || el.type === "eraser") {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    el.points.forEach(p => {
      if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y;
    });
    return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
  }
  if (el.type === "text") {
    ctx.save();
    ctx.font = `${18 + el.strokeWidth * 2}px "Comic Sans MS", "Segoe Print", cursive`;
    const w = ctx.measureText(el.text).width;
    const h = 22 + el.strokeWidth * 2;
    ctx.restore();
    return { x: el.x1 - pad, y: el.y1 - h, w: w + pad * 2, h: h + pad };
  }
  return { x: 0, y: 0, w: 0, h: 0 };
}

function getAllElementsBounds() {
  let minX = -panX / zoom, minY = -panY / zoom;
  let maxX = (canvas.width - panX) / zoom, maxY = (canvas.height - panY) / zoom;

  elements.forEach((el) => {
    if (el.type === "eraser") return;
    const b = getElementBounds(el);
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) return;
    minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
  });

  const margin = 48;
  return { minX: minX - margin, minY: minY - margin, maxX: maxX + margin, maxY: maxY + margin };
}

function hitTest(wx, wy) {
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.type === "eraser") continue;
    const b = getElementBounds(el);
    if (wx >= b.x && wx <= b.x + b.w && wy >= b.y && wy <= b.y + b.h) return el;
  }
  return null;
}

function moveElement(el, dx, dy) {
  if (el.type === "image") { el.x += dx; el.y += dy; }
  else if (el.type === "compass" || el.type === "axes") { el.cx += dx; el.cy += dy; }
  else if (el.type === "pencil" || el.type === "highlighter" || el.type === "eraser") {
    el.points.forEach(p => { p.x += dx; p.y += dy; });
  } else if (el.type === "text") { el.x1 += dx; el.y1 += dy; }
  else { el.x1 += dx; el.y1 += dy; el.x2 += dx; el.y2 += dy; }
}

function addImageToCanvas(blobOrFile) {
  if (!blobOrFile) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const dataUrl = ev.target.result;
    const img = new Image();
    img.onload = () => {
      const maxW = (canvas.width * 0.78) / zoom;
      const maxH = (canvas.height * 0.72) / zoom;
      let w = img.width, h = img.height;
      if (w > maxW || h > maxH) {
        const ratio = Math.min(maxW / w, maxH / h);
        w *= ratio; h *= ratio;
      }
      const center = screenToWorld(canvas.width / 2, canvas.height / 2);
      redoStack = [];
      const imgEl = { type: "image", img, src: dataUrl, x: center.x - w / 2, y: center.y - h / 2, w, h };
      elements.push(imgEl);
      selectedElement = imgEl;
      saveAutosaveToStorage();
      redraw();
      showToast("Captura añadida a la pizarra");
    };
    img.src = dataUrl;
  };
  reader.readAsDataURL(blobOrFile);
}

window.addEventListener("paste", (e) => {
  if (document.activeElement && document.activeElement.tagName === "INPUT" && document.activeElement.type === "text") return;
  const data = e.clipboardData || window.clipboardData;
  if (!data) return;
  const items = data.items ? Array.from(data.items) : [];
  for (const item of items) {
    if (item.type && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) { addImageToCanvas(file); break; }
    }
  }
});

document.getElementById("paste-btn").addEventListener("click", async () => {
  closeAllDropdowns();
  if (!navigator.clipboard || !navigator.clipboard.read) return showToast("Usa Ctrl + V para pegar tu captura");
  try {
    const clipboardItems = await navigator.clipboard.read();
    for (const item of clipboardItems) {
      const imageType = item.types.find(t => t.startsWith("image/"));
      if (imageType) { addImageToCanvas(await item.getType(imageType)); return; }
    }
    showToast("No hay ninguna imagen en el portapapeles");
  } catch {
    showToast("Permiso denegado. Usa Ctrl + V para pegar.");
  }
});

window.addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("dragging"); });
window.addEventListener("dragleave", (e) => { if (e.relatedTarget === null) document.body.classList.remove("dragging"); });
window.addEventListener("drop", (e) => {
  e.preventDefault();
  document.body.classList.remove("dragging");
  if (e.dataTransfer && e.dataTransfer.files) {
    for (const file of e.dataTransfer.files) {
      if (file.type.startsWith("image/")) { addImageToCanvas(file); break; }
    }
  }
});

const imgInput = document.getElementById("img-input");
document.getElementById("upload-img-btn").addEventListener("click", () => { closeAllDropdowns(); imgInput.click(); });
imgInput.addEventListener("change", (e) => {
  if (e.target.files && e.target.files[0]) { addImageToCanvas(e.target.files[0]); imgInput.value = ""; }
});

const logosInput = document.getElementById("logos-input");
document.getElementById("load-logos-btn").addEventListener("click", () => { closeAllDropdowns(); logosInput.click(); });
logosInput.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files || []);
  for (const file of files) {
    const dataUrl = await readAsDataURL(file);
    const name = file.name.toLowerCase();
    if (name.includes("izq")) applyLogoDataUrl("left", dataUrl);
    else if (name.includes("der")) applyLogoDataUrl("right", dataUrl);
    else if (!loadedLogos.left) applyLogoDataUrl("left", dataUrl);
    else applyLogoDataUrl("right", dataUrl);
  }
  logosInput.value = "";
  showToast("Logos guardados para pantalla y exportación");
});

window.addEventListener("keydown", (e) => {
  if (document.activeElement && document.activeElement.tagName === "INPUT" && document.activeElement.type === "text") {
    if (e.key === "Escape") document.activeElement.blur();
    return;
  }
  if (e.altKey && e.key.toLowerCase() === "b") {
    e.preventDefault();
    const allHidden = barsState.top && barsState.bottom && barsState.zoom;
    const next = !allHidden;
    barsState.top = next;
    barsState.bottom = next;
    barsState.zoom = next;
    applyBarsState(true);
    return;
  }
  if (e.key === "Escape") {
    closeAllDropdowns();
    if (compassCenter) {
      compassCenter = null; compassGuideEnd = null; currentElement = null;
      redraw(); showToast("Compás cancelado");
    }
    return;
  }
  if (e.code === "Space" && !isSpacePressed) { isSpacePressed = true; updateCursor(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
  else if ((e.key === "Delete" || e.key === "Backspace") && selectedElement) {
    elements = elements.filter(el => el !== selectedElement);
    pages[currentPageIndex].elements = elements;
    selectedElement = null;
    saveAutosaveToStorage(); redraw();
  } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
    const keyMap = {
      v: "select", h: "hand", p: "pencil", m: "highlighter",
      l: "laser", r: "rect", o: "ellipse", u: "triangle", c: "compass",
      a: "arrow", t: "text", e: "eraser"
    };
    const mapped = keyMap[e.key.toLowerCase()];
    if (mapped) selectTool(mapped);
  }
});

window.addEventListener("keyup", (e) => {
  if (e.code === "Space") { isSpacePressed = false; updateCursor(); }
});

document.getElementById("undo-btn").addEventListener("click", undo);
document.getElementById("redo-btn").addEventListener("click", redo);
document.getElementById("clear-btn").addEventListener("click", () => {
  if (elements.length === 0) return;
  redoStack = []; elements = [];
  pages[currentPageIndex].elements = elements;
  pages[currentPageIndex].redoStack = redoStack;
  selectedElement = null; compassCenter = null; compassGuideEnd = null; currentElement = null;
  saveAutosaveToStorage(); redraw();
});

function promptExportFilename(ext) {
  const now = new Date();
  const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}_${String(now.getHours()).padStart(2, "0")}h`;
  const input = window.prompt(`Nombre para agregar al final del archivo (${prefix}-...):`, "");
  if (input === null) return null;
  const safeName = input.trim().replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "-");
  return safeName ? `${prefix}-${safeName}.${ext}` : `${prefix}.${ext}`;
}

function drawHeaderLogos(eCtx, exportWidth, headerHeight, scale) {
  const pairs = [
    { side: "left", domId: "logo-left", defaultH: 48 },
    { side: "right", domId: "logo-right", defaultH: 42 }
  ];
  const padX = 20 * scale;
  let drawnAny = false;

  eCtx.save();
  eCtx.fillStyle = "#ffffff";
  eCtx.fillRect(0, 0, exportWidth, headerHeight);
  eCtx.strokeStyle = "#e2e2e2";
  eCtx.lineWidth = Math.max(1, scale * 0.75);
  eCtx.beginPath(); eCtx.moveTo(0, headerHeight); eCtx.lineTo(exportWidth, headerHeight); eCtx.stroke();
  eCtx.restore();

  for (const { side, domId, defaultH } of pairs) {
    const imgEl = document.getElementById(domId);
    const source = loadedLogos[side] || (imgEl && imgEl.complete && imgEl.naturalWidth > 0 ? imgEl : null);
    if (!source) continue;
    const rect = imgEl ? imgEl.getBoundingClientRect() : null;
    const targetH = (rect && rect.height ? rect.height : defaultH) * scale;
    const ratio = (source.naturalWidth && source.naturalHeight)
      ? source.naturalWidth / source.naturalHeight
      : ((rect && rect.width ? rect.width : 80) / (rect && rect.height ? rect.height : defaultH));
    const targetW = targetH * ratio;
    const x = side === "left" ? padX : exportWidth - targetW - padX;
    const y = (headerHeight - targetH) / 2;
    try { eCtx.drawImage(source, x, y, targetW, targetH); drawnAny = true; } catch {}
  }
  return drawnAny;
}

function drawSketchLineOn(targetCtx, x1, y1, x2, y2, seed) {
  if (!isSketchy) {
    targetCtx.beginPath(); targetCtx.moveTo(x1, y1); targetCtx.lineTo(x2, y2); targetCtx.stroke(); return;
  }
  for (let pass = 0; pass < 2; pass++) {
    const s = seed + pass * 17;
    const offset = (n) => (seededRandom(s + n) - 0.5) * 3;
    targetCtx.beginPath();
    targetCtx.moveTo(x1 + offset(3), y1 + offset(4));
    targetCtx.quadraticCurveTo((x1 + x2) / 2 + offset(1) * 1.5, (y1 + y2) / 2 + offset(2) * 1.5, x2 + offset(5), y2 + offset(6));
    targetCtx.stroke();
  }
}

function drawLabelPill(targetCtx, text, x, y, accent = "#6965db") {
  targetCtx.save();
  targetCtx.font = "600 11px -apple-system, sans-serif";
  const padX = 5;
  const w = targetCtx.measureText(text).width + padX * 2;
  const h = 17;
  targetCtx.fillStyle = "rgba(255,255,255,0.92)";
  targetCtx.strokeStyle = accent;
  targetCtx.lineWidth = 1;
  targetCtx.beginPath();
  targetCtx.roundRect(x - w / 2, y - h / 2, w, h, 4);
  targetCtx.fill();
  targetCtx.stroke();
  targetCtx.fillStyle = accent;
  targetCtx.textAlign = "center";
  targetCtx.textBaseline = "middle";
  targetCtx.fillText(text, x, y + 0.5);
  targetCtx.restore();
}

function drawElementOnContext(targetCtx, el) {
  targetCtx.save();
  targetCtx.strokeStyle = el.color;
  targetCtx.fillStyle = el.color;
  targetCtx.lineWidth = el.strokeWidth;
  targetCtx.lineCap = "round";
  targetCtx.lineJoin = "round";
  const seed = el.seed || 1;

  if (el.type === "image") {
    const srcImg = el.img || (el.src ? (() => { const i = new Image(); i.src = el.src; return i; })() : null);
    if (srcImg && srcImg.complete && srcImg.naturalWidth > 0) targetCtx.drawImage(srcImg, el.x, el.y, el.w, el.h);
  } else if (el.type === "axes") {
    const span = el.step * el.range;
    targetCtx.strokeStyle = "#eceef2";
    targetCtx.lineWidth = 1;
    for (let k = -el.range; k <= el.range; k++) {
      const d = k * el.step;
      targetCtx.beginPath(); targetCtx.moveTo(el.cx + d, el.cy - span); targetCtx.lineTo(el.cx + d, el.cy + span); targetCtx.stroke();
      targetCtx.beginPath(); targetCtx.moveTo(el.cx - span, el.cy + d); targetCtx.lineTo(el.cx + span, el.cy + d); targetCtx.stroke();
    }
    targetCtx.strokeStyle = el.color;
    targetCtx.lineWidth = el.strokeWidth;
    targetCtx.beginPath(); targetCtx.moveTo(el.cx - span, el.cy); targetCtx.lineTo(el.cx + span, el.cy); targetCtx.stroke();
    targetCtx.beginPath(); targetCtx.moveTo(el.cx, el.cy + span); targetCtx.lineTo(el.cx, el.cy - span); targetCtx.stroke();
    targetCtx.fillStyle = "#444";
    targetCtx.font = "11px sans-serif";
    targetCtx.textAlign = "center";
    targetCtx.textBaseline = "top";
    for (let k = -el.range; k <= el.range; k++) {
      if (k === 0) continue;
      const x = el.cx + k * el.step;
      targetCtx.beginPath(); targetCtx.moveTo(x, el.cy - 4); targetCtx.lineTo(x, el.cy + 4); targetCtx.stroke();
      targetCtx.fillText(String(k), x, el.cy + 6);
    }
    targetCtx.textAlign = "right";
    targetCtx.textBaseline = "middle";
    for (let k = -el.range; k <= el.range; k++) {
      if (k === 0) continue;
      const y = el.cy - k * el.step;
      targetCtx.beginPath(); targetCtx.moveTo(el.cx - 4, y); targetCtx.lineTo(el.cx + 4, y); targetCtx.stroke();
      targetCtx.fillText(String(k), el.cx - 7, y);
    }
    targetCtx.fillStyle = el.color;
    targetCtx.font = "bold 12px sans-serif";
    targetCtx.fillText("Y", el.cx - 10, el.cy - span - 4);
    targetCtx.textAlign = "left";
    targetCtx.fillText("X", el.cx + span + 6, el.cy);
  } else if (el.type === "highlighter") {
    targetCtx.globalAlpha = 0.35;
    targetCtx.lineWidth = Math.max(14, el.strokeWidth * 6);
    targetCtx.beginPath();
    el.points.forEach((pt, i) => i === 0 ? targetCtx.moveTo(pt.x, pt.y) : targetCtx.lineTo(pt.x, pt.y));
    targetCtx.stroke();
  } else if (el.type === "pencil" || el.type === "eraser") {
    if (el.type === "eraser") { targetCtx.globalCompositeOperation = "destination-out"; targetCtx.lineWidth = el.strokeWidth * 6; }
    targetCtx.beginPath();
    el.points.forEach((pt, i) => i === 0 ? targetCtx.moveTo(pt.x, pt.y) : targetCtx.lineTo(pt.x, pt.y));
    targetCtx.stroke();
  } else if (el.type === "rect") {
    drawSketchLineOn(targetCtx, el.x1, el.y1, el.x2, el.y1, seed + 1);
    drawSketchLineOn(targetCtx, el.x2, el.y1, el.x2, el.y2, seed + 2);
    drawSketchLineOn(targetCtx, el.x2, el.y2, el.x1, el.y2, seed + 3);
    drawSketchLineOn(targetCtx, el.x1, el.y2, el.x1, el.y1, seed + 4);
    if (showMeasurements) {
      const w = Math.round(Math.abs(el.x2 - el.x1));
      const h = Math.round(Math.abs(el.y2 - el.y1));
      if (w > 12 && h > 12) {
        drawLabelPill(targetCtx, `${w} × ${h} px`, (el.x1 + el.x2) / 2, Math.min(el.y1, el.y2) - 12);
      }
    }
  } else if (el.type === "ellipse") {
    const cx = (el.x1 + el.x2) / 2, cy = (el.y1 + el.y2) / 2;
    const rx = Math.abs(el.x2 - el.x1) / 2, ry = Math.abs(el.y2 - el.y1) / 2;
    const passes = isSketchy ? 2 : 1;
    for (let p = 0; p < passes; p++) {
      targetCtx.beginPath();
      const ox = isSketchy ? (seededRandom(seed + p) - 0.5) * 3 : 0;
      const oy = isSketchy ? (seededRandom(seed + p + 9) - 0.5) * 3 : 0;
      targetCtx.ellipse(cx + ox, cy + oy, rx, ry, 0, 0, Math.PI * 2);
      targetCtx.stroke();
    }
  } else if (el.type === "triangle") {
    const ax = el.x1, ay = el.y1, bx = el.x1, by = el.y2, cx = el.x2, cy = el.y2;
    drawSketchLineOn(targetCtx, ax, ay, bx, by, seed + 1);
    drawSketchLineOn(targetCtx, bx, by, cx, cy, seed + 2);
    drawSketchLineOn(targetCtx, cx, cy, ax, ay, seed + 3);
    const sq = 12;
    const dirX = cx >= bx ? 1 : -1;
    const dirY = ay >= by ? 1 : -1;
    targetCtx.beginPath();
    targetCtx.moveTo(bx, by + dirY * sq);
    targetCtx.lineTo(bx + dirX * sq, by + dirY * sq);
    targetCtx.lineTo(bx + dirX * sq, by);
    targetCtx.stroke();
    if (showMeasurements) {
      const legV = Math.abs(by - ay);
      const legH = Math.abs(cx - bx);
      const hyp = Math.hypot(legH, legV);
      if (hyp > 20) {
        const angleDeg = Math.round((Math.atan2(legV, legH) * 180) / Math.PI);
        drawLabelPill(targetCtx, `∠ ${angleDeg}° · h=${Math.round(hyp)}px`, (ax + cx) / 2, (ay + cy) / 2 - 12);
      }
    }
  } else if (el.type === "compass") {
    const passes = isSketchy ? 2 : 1;
    for (let p = 0; p < passes; p++) {
      targetCtx.beginPath();
      const ox = isSketchy ? (seededRandom(seed + p) - 0.5) * 3 : 0;
      const oy = isSketchy ? (seededRandom(seed + p + 9) - 0.5) * 3 : 0;
      targetCtx.arc(el.cx + ox, el.cy + oy, el.radius, 0, Math.PI * 2);
      targetCtx.stroke();
    }
    targetCtx.beginPath();
    targetCtx.arc(el.cx, el.cy, Math.max(2, el.strokeWidth * 0.9), 0, Math.PI * 2);
    targetCtx.fill();
    if (showMeasurements && el.radius > 10) {
      const r = Math.round(el.radius);
      const label = showCompassDiameter ? `Ø = ${r * 2}px` : `r = ${r}px`;
      drawLabelPill(targetCtx, label, el.cx, el.cy - el.radius - 12);
    }
  } else if (el.type === "arrow") {
    drawSketchLineOn(targetCtx, el.x1, el.y1, el.x2, el.y2, seed);
    const angle = Math.atan2(el.y2 - el.y1, el.x2 - el.x1);
    const headLen = 14 + el.strokeWidth * 2;
    drawSketchLineOn(targetCtx, el.x2, el.y2, el.x2 - headLen * Math.cos(angle - Math.PI / 6), el.y2 - headLen * Math.sin(angle - Math.PI / 6), seed + 5);
    drawSketchLineOn(targetCtx, el.x2, el.y2, el.x2 - headLen * Math.cos(angle + Math.PI / 6), el.y2 - headLen * Math.sin(angle + Math.PI / 6), seed + 6);
    if (showMeasurements) {
      const len = Math.round(Math.hypot(el.x2 - el.x1, el.y2 - el.y1));
      if (len > 20) drawLabelPill(targetCtx, `${len} px`, (el.x1 + el.x2) / 2, (el.y1 + el.y2) / 2 - 12);
    }
  } else if (el.type === "segment") {
    drawSketchLineOn(targetCtx, el.x1, el.y1, el.x2, el.y2, seed);
    if (showMeasurements) {
      const len = Math.round(Math.hypot(el.x2 - el.x1, el.y2 - el.y1));
      if (len > 16) drawLabelPill(targetCtx, `${len} px`, (el.x1 + el.x2) / 2, (el.y1 + el.y2) / 2 - 12);
    }
  } else if (el.type === "line") {
    drawSketchLineOn(targetCtx, el.x1, el.y1, el.x2, el.y2, seed);
    const angle = Math.atan2(el.y2 - el.y1, el.x2 - el.x1);
    const headLen = 14 + el.strokeWidth * 2;
    drawSketchLineOn(targetCtx, el.x2, el.y2, el.x2 - headLen * Math.cos(angle - Math.PI / 6), el.y2 - headLen * Math.sin(angle - Math.PI / 6), seed + 5);
    drawSketchLineOn(targetCtx, el.x2, el.y2, el.x2 - headLen * Math.cos(angle + Math.PI / 6), el.y2 - headLen * Math.sin(angle + Math.PI / 6), seed + 6);
    drawSketchLineOn(targetCtx, el.x1, el.y1, el.x1 + headLen * Math.cos(angle - Math.PI / 6), el.y1 + headLen * Math.sin(angle - Math.PI / 6), seed + 7);
    drawSketchLineOn(targetCtx, el.x1, el.y1, el.x1 + headLen * Math.cos(angle + Math.PI / 6), el.y1 + headLen * Math.sin(angle + Math.PI / 6), seed + 8);
    if (showMeasurements) {
      const len = Math.round(Math.hypot(el.x2 - el.x1, el.y2 - el.y1));
      if (len > 20) drawLabelPill(targetCtx, `${len} px`, (el.x1 + el.x2) / 2, (el.y1 + el.y2) / 2 - 12);
    }
  } else if (el.type === "text") {
    targetCtx.font = `${18 + el.strokeWidth * 2}px "Comic Sans MS", "Segoe Print", cursive`;
    targetCtx.fillText(el.text, el.x1, el.y1);
  }
  targetCtx.restore();
}

function drawCompassGuide() {
  if (!compassCenter || !currentElement || currentElement.type !== "compass") return;
  ctx.save();
  ctx.strokeStyle = "#6965db";
  ctx.lineWidth = 1.5 / zoom;
  ctx.setLineDash([6 / zoom, 5 / zoom]);
  ctx.beginPath();
  ctx.moveTo(compassCenter.x, compassCenter.y);
  const end = compassGuideEnd || { x: compassCenter.x + currentElement.radius, y: compassCenter.y };
  ctx.lineTo(end.x, end.y);
  ctx.stroke();

  const r = Math.round(currentElement.radius);
  const text = showCompassDiameter ? `Ø = ${r * 2}px` : `r = ${r}px`;
  drawLabelPill(ctx, text, (compassCenter.x + end.x) / 2, (compassCenter.y + end.y) / 2 - 12 / zoom);
  ctx.restore();
}

function getFullExportCanvas(allowLogos = true, qualityScale = 2.5) {
  const bounds = getAllElementsBounds();
  const worldW = Math.max(canvas.width / zoom, bounds.maxX - bounds.minX);
  const worldH = Math.max(canvas.height / zoom, bounds.maxY - bounds.minY);
  const includeLogos = allowLogos && document.getElementById("export-logos-toggle").checked;
  const headerHeight = includeLogos ? 84 * qualityScale : 0;

  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = Math.round(worldW * qualityScale);
  exportCanvas.height = Math.round(worldH * qualityScale + headerHeight);

  const eCtx = exportCanvas.getContext("2d");
  eCtx.fillStyle = "#ffffff";
  eCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

  if (gridType !== "none") {
    eCtx.save();
    eCtx.beginPath();
    eCtx.rect(0, headerHeight, exportCanvas.width, exportCanvas.height - headerHeight);
    eCtx.clip();
    const step = GRID_STEP * qualityScale;
    const startX = ((-bounds.minX * qualityScale) % step + step) % step;
    const startY = headerHeight + ((-bounds.minY * qualityScale) % step + step) % step;
    if (gridType === "lines") {
      eCtx.strokeStyle = "#e8e8e8"; eCtx.lineWidth = Math.max(1, qualityScale * 0.5);
      for (let x = startX; x < exportCanvas.width; x += step) { eCtx.beginPath(); eCtx.moveTo(x, headerHeight); eCtx.lineTo(x, exportCanvas.height); eCtx.stroke(); }
      for (let y = startY; y < exportCanvas.height; y += step) { eCtx.beginPath(); eCtx.moveTo(0, y); eCtx.lineTo(exportCanvas.width, y); eCtx.stroke(); }
    } else {
      eCtx.fillStyle = "#cccccc";
      for (let x = startX; x < exportCanvas.width; x += step) {
        for (let y = startY; y < exportCanvas.height; y += step) { eCtx.beginPath(); eCtx.arc(x, y, 1.2 * qualityScale, 0, Math.PI * 2); eCtx.fill(); }
      }
    }
    eCtx.restore();
  }

  eCtx.save();
  eCtx.translate(0, headerHeight);
  eCtx.scale(qualityScale, qualityScale);
  eCtx.translate(-bounds.minX, -bounds.minY);
  elements.forEach((el) => { try { drawElementOnContext(eCtx, el); } catch {} });
  eCtx.restore();

  const logosDrawn = includeLogos ? drawHeaderLogos(eCtx, exportCanvas.width, headerHeight, qualityScale) : false;
  return { exportCanvas, logosDrawn };
}

function toSafeDataURL(exportResult, type, quality) {
  try { return exportResult.exportCanvas.toDataURL(type, quality); }
  catch {
    const fallback = getFullExportCanvas(false, 2.5);
    showToast("Exportado sin logos por bloqueo del navegador");
    return fallback.exportCanvas.toDataURL(type, quality);
  }
}

document.getElementById("export-png-btn").addEventListener("click", async () => {
  const filename = promptExportFilename("png");
  if (!filename) return;
  await ensureLogosReadyForExport();
  const result = getFullExportCanvas(true, 2.5);
  const link = document.createElement("a");
  link.download = filename;
  link.href = toSafeDataURL(result, "image/png");
  document.body.appendChild(link); link.click(); link.remove();
  showToast(`Descargado: ${filename}`);
});

document.getElementById("export-pdf-btn").addEventListener("click", async () => {
  const filename = promptExportFilename("pdf");
  if (!filename) return;
  await ensureLogosReadyForExport();
  const jsPDFCtor = window.jspdf && window.jspdf.jsPDF;
  const result = getFullExportCanvas(true, 3);
  if (!jsPDFCtor) { window.print(); return; }
  const imgData = toSafeDataURL(result, "image/png");
  const w = result.exportCanvas.width, h = result.exportCanvas.height;
  const pdf = new jsPDFCtor({ orientation: w >= h ? "l" : "p", unit: "px", format: [w, h], compress: true });
  pdf.addImage(imgData, "PNG", 0, 0, w, h, undefined, "SLOW");
  pdf.save(filename);
  showToast(`PDF descargado: ${filename}`);
});

function undo() {
  if (elements.length === 0) return;
  redoStack.push(elements.pop());
  selectedElement = null;
  saveAutosaveToStorage(); redraw();
}

function redo() {
  if (redoStack.length === 0) return;
  elements.push(redoStack.pop());
  saveAutosaveToStorage(); redraw();
}

function seededRandom(seed) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

function drawLaser() {
  if (laserPoints.length === 0) return;
  const now = performance.now();
  ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (let i = 1; i < laserPoints.length; i++) {
    const p0 = laserPoints[i - 1], p1 = laserPoints[i];
    const life = Math.max(0, 1 - (now - p1.t) / 900);
    ctx.strokeStyle = `rgba(255, 45, 45, ${life})`;
    ctx.lineWidth = (2 + 6 * life) / zoom;
    ctx.shadowColor = "rgba(255, 0, 0, 0.8)"; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
  }
  const head = laserPoints[laserPoints.length - 1];
  ctx.fillStyle = "#ff2d2d"; ctx.shadowColor = "#ff0000"; ctx.shadowBlur = 14;
  ctx.beginPath(); ctx.arc(head.x, head.y, 5 / zoom, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawBackgroundGrid() {
  if (gridType === "none") return;
  ctx.save();
  const step = GRID_STEP * zoom;
  const startX = ((panX % step) + step) % step;
  const startY = ((panY % step) + step) % step;
  if (gridType === "lines") {
    ctx.strokeStyle = "#e8e8e8"; ctx.lineWidth = 1;
    for (let x = startX; x < canvas.width; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke(); }
    for (let y = startY; y < canvas.height; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke(); }
  } else {
    ctx.fillStyle = "#cccccc";
    for (let x = startX; x < canvas.width; x += step) {
      for (let y = startY; y < canvas.height; y += step) { ctx.beginPath(); ctx.arc(x, y, 1.2 * zoom, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  ctx.restore();
}

function redraw() {
  document.getElementById("zoom-level").textContent = `${Math.round(zoom * 100)}%`;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawBackgroundGrid();

  ctx.save();
  ctx.translate(panX, panY);
  ctx.scale(zoom, zoom);

  elements.forEach(el => drawElementOnContext(ctx, el));
  if (currentElement) drawElementOnContext(ctx, currentElement);
  drawCompassGuide();

  if (selectedElement) {
    const b = getElementBounds(selectedElement);
    ctx.save();
    ctx.strokeStyle = "#6965db"; ctx.lineWidth = 1.5 / zoom;
    ctx.setLineDash([6 / zoom, 4 / zoom]);
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.restore();
  }

  drawLaser();
  ctx.restore();
}

function getScreenPos(e) {
  return e.touches && e.touches.length > 0
    ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
    : { x: e.clientX, y: e.clientY };
}

function startPointer(e) {
  closeAllDropdowns();
  const sPos = getScreenPos(e);
  const rawWorld = screenToWorld(sPos.x, sPos.y);
  const wPos = applySnap(rawWorld);

  if (tool === "hand" || isSpacePressed) {
    isPanning = true; panStart = { x: sPos.x - panX, y: sPos.y - panY }; updateCursor(); return;
  }
  if (tool === "laser") { isDrawing = true; addLaserPoint(rawWorld.x, rawWorld.y); return; }
  if (tool === "select") {
    const hit = hitTest(rawWorld.x, rawWorld.y);
    selectedElement = hit;
    if (hit) { isDraggingElement = true; dragStartWorld = wPos; }
    updateCursor(); redraw(); return;
  }
  if (tool === "text") {
    const text = prompt("Escribe el texto:");
    if (text && text.trim() !== "") {
      redoStack = [];
      elements.push({ type: "text", x1: wPos.x, y1: wPos.y, text, color, strokeWidth });
      saveAutosaveToStorage(); redraw();
    }
    return;
  }
  if (tool === "compass") {
    const seed = Math.random() * 1000;
    if (!compassCenter) {
      compassCenter = { x: wPos.x, y: wPos.y, seed };
      compassGuideEnd = { x: wPos.x, y: wPos.y };
      currentElement = { type: "compass", cx: wPos.x, cy: wPos.y, radius: 2, color, strokeWidth, seed };
      showToast("Centro fijado: mueve o haz clic para fijar el radio (Esc para cancelar)");
      redraw(); return;
    }
    const radius = Math.hypot(wPos.x - compassCenter.x, wPos.y - compassCenter.y);
    redoStack = [];
    elements.push({ type: "compass", cx: compassCenter.x, cy: compassCenter.y, radius: Math.max(4, radius), color, strokeWidth, seed: compassCenter.seed });
    compassCenter = null; compassGuideEnd = null; currentElement = null;
    saveAutosaveToStorage(); redraw(); return;
  }

  isDrawing = true; redoStack = [];
  const seed = Math.random() * 1000;
  const startPt = (tool === "pencil" || tool === "highlighter" || tool === "eraser") ? rawWorld : wPos;
  if (tool === "pencil" || tool === "highlighter" || tool === "eraser") {
    currentElement = { type: tool, points: [startPt], color, strokeWidth, seed };
  } else {
    currentElement = { type: tool, x1: startPt.x, y1: startPt.y, x2: startPt.x, y2: startPt.y, color, strokeWidth, seed };
  }
  redraw();
}

function movePointer(e) {
  const sPos = getScreenPos(e);
  if (isPanning) { panX = sPos.x - panStart.x; panY = sPos.y - panStart.y; redraw(); return; }
  const rawWorld = screenToWorld(sPos.x, sPos.y);
  const wPos = applySnap(rawWorld);

  if (tool === "laser") { addLaserPoint(rawWorld.x, rawWorld.y); return; }
  if (tool === "compass" && compassCenter && currentElement) {
    compassGuideEnd = wPos;
    currentElement.radius = Math.max(2, Math.hypot(wPos.x - compassCenter.x, wPos.y - compassCenter.y));
    redraw(); return;
  }
  if (isDraggingElement && selectedElement) {
    moveElement(selectedElement, wPos.x - dragStartWorld.x, wPos.y - dragStartWorld.y);
    dragStartWorld = wPos;
    redraw(); return;
  }
  if (!isDrawing || !currentElement) return;
  if (currentElement.type === "pencil" || currentElement.type === "highlighter" || currentElement.type === "eraser") {
    currentElement.points.push(rawWorld);
  } else {
    currentElement.x2 = wPos.x; currentElement.y2 = wPos.y;
  }
  redraw();
}

function stopPointer() {
  if (isPanning) { isPanning = false; updateCursor(); saveAutosaveToStorage(); return; }
  if (isDraggingElement) { isDraggingElement = false; updateCursor(); saveAutosaveToStorage(); return; }
  if (tool === "laser" || tool === "compass") { isDrawing = false; return; }
  if (!isDrawing) return;
  isDrawing = false;
  if (currentElement) { elements.push(currentElement); currentElement = null; saveAutosaveToStorage(); redraw(); }
}

canvas.addEventListener("mousedown", startPointer);
canvas.addEventListener("mousemove", movePointer);
window.addEventListener("mouseup", stopPointer);
canvas.addEventListener("touchstart", (e) => { e.preventDefault(); startPointer(e); }, { passive: false });
canvas.addEventListener("touchmove", (e) => { e.preventDefault(); movePointer(e); }, { passive: false });
canvas.addEventListener("touchend", stopPointer);
window.addEventListener("beforeunload", saveAutosaveToStorage);

const restored = loadAutosaveFromStorage();
renderPagesBar();
resizeCanvas();
if (restored) showToast("Sesión recuperada automáticamente");
