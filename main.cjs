// Electron main process for DesktopCompanion.
// Transparent, frameless, always-on-top mascot window + tray + settings.
const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, screen, globalShortcut, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const isDev = !app.isPackaged;

// Ensure only one instance runs at a time.
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

// ---- Low-power hardening (must run before app.whenReady) ----
// Reduce background CPU/GPU + memory usage.
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService,CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
if (process.platform === 'win32') app.setAppUserModelId('dev.desktopcompanion');

// Linux transparency support
app.commandLine.appendSwitch('enable-transparent-visuals');
if (process.platform === 'linux' && process.env.DISPLAY) {
  // Wayland compositors without zcr_alpha_compositing_v1 (e.g. Hyprland) render
  // opaque backgrounds; XWayland supports ARGB transparent visuals reliably.
  app.commandLine.appendSwitch('ozone-platform', 'x11');
}

const rendererDir = path.join(__dirname, 'renderer', 'dist');
const bundledAvatarsDir = path.join(rendererDir, 'avatars');
const userDataDir = app.getPath('userData');
const settingsPath = path.join(userDataDir, 'settings.json');

const defaultSettings = {
  vrmPath: null,
  scale: 1.0,
  alwaysOnTop: true,
  fpsCap: 60,
  windowX: null,
  windowY: null,
  windowSize: 420,
  clickThrough: false,
  launchAtLogin: false,
};

let settings = { ...defaultSettings };
let mascotWindow = null;
let settingsWindow = null;
let tray = null;
let saveTimer = null;
let cursorTimer = null;

function defaultAvatarPath() {
  try {
    const first = fs.readdirSync(bundledAvatarsDir).find((f) => f.toLowerCase().endsWith('.vrm'));
    return first ? path.join(bundledAvatarsDir, first) : null;
  } catch {
    return null;
  }
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(settingsPath, 'utf-8');
    const parsed = JSON.parse(raw);
    const clean = sanitizePatch(parsed);
    return { ...defaultSettings, ...clean,
      windowX: Number.isFinite(parsed?.windowX) ? Math.round(parsed.windowX) : null,
      windowY: Number.isFinite(parsed?.windowY) ? Math.round(parsed.windowY) : null,
    };
  } catch {
    return { ...defaultSettings };
  }
}

function saveSettingsNow(s = settings) {
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(settingsPath, JSON.stringify(s, null, 2));
  } catch (err) {
    console.error('Failed to save settings', err);
  }
}

function scheduleSaveSettings() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveSettingsNow();
  }, 300);
}

function clampNumber(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizePatch(patch) {
  if (!patch || typeof patch !== 'object') return {};
  const next = {};
  if ('vrmPath' in patch && (patch.vrmPath === null || typeof patch.vrmPath === 'string')) {
    next.vrmPath = patch.vrmPath;
  }
  if ('scale' in patch) {
    next.scale = clampNumber(patch.scale, 0.4, 2.0, settings.scale);
  }
  if ('fpsCap' in patch) {
    next.fpsCap = Math.round(clampNumber(patch.fpsCap, 15, 120, settings.fpsCap));
  }
  if ('windowSize' in patch) {
    next.windowSize = Math.round(clampNumber(patch.windowSize, 240, 720, settings.windowSize));
  }
  if ('alwaysOnTop' in patch) {
    next.alwaysOnTop = Boolean(patch.alwaysOnTop);
  }
  if ('clickThrough' in patch) {
    next.clickThrough = Boolean(patch.clickThrough);
  }
  if ('launchAtLogin' in patch) {
    next.launchAtLogin = Boolean(patch.launchAtLogin);
  }
  return next;
}

function isPositionOnAnyDisplay(x, y, size) {
  const displays = screen.getAllDisplays();
  return displays.some((d) => {
    const area = d.workArea;
    const overlapX = Math.min(x + size, area.x + area.width) - Math.max(x, area.x);
    const overlapY = Math.min(y + size, area.y + area.height) - Math.max(y, area.y);
    return overlapX >= 60 && overlapY >= 60;
  });
}

function createMascotWindow() {
  const size = clampNumber(settings.windowSize, 240, 720, 420);
  const primary = screen.getPrimaryDisplay();
  let x = settings.windowX;
  let y = settings.windowY;

  if (!Number.isFinite(x) || !Number.isFinite(y) || !isPositionOnAnyDisplay(x, y, size)) {
    x = primary.workArea.x + primary.workArea.width - size - 40;
    y = primary.workArea.y + primary.workArea.height - size - 40;
  }

  mascotWindow = new BrowserWindow({
    width: size,
    height: size,
    x,
    y,
    transparent: true,
    frame: false,
    resizable: false,
    hasShadow: false,
    alwaysOnTop: settings.alwaysOnTop,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      devTools: isDev,
      spellcheck: false,
      webgl: true,
      autoplayPolicy: 'document-user-activation-required',
    },
  });

  if (settings.alwaysOnTop) {
    mascotWindow.setAlwaysOnTop(true, 'screen-saver');
  }
  if (settings.clickThrough) {
    mascotWindow.setIgnoreMouseEvents(true, { forward: true });
  }

  const indexHtml = path.join(rendererDir, 'index.html');
  if (isDev && process.env.RENDERER_URL) {
    mascotWindow.loadURL(process.env.RENDERER_URL);
  } else {
    mascotWindow.loadFile(indexHtml);
  }

  mascotWindow.on('moved', () => {
    if (!mascotWindow) return;
    const [wx, wy] = mascotWindow.getPosition();
    settings.windowX = wx;
    settings.windowY = wy;
    scheduleSaveSettings();
  });

  mascotWindow.on('closed', () => {
    mascotWindow = null;
  });
}

function createSettingsWindow() {
  if (settingsWindow) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 480,
    height: 600,
    resizable: false,
    autoHideMenuBar: true,
    title: 'DesktopCompanion Settings',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: isDev,
      spellcheck: false,
    },
  });
  settingsWindow.loadFile(path.join(rendererDir, 'settings.html'));
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function updateTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: 'Show / Hide',
      click: () => mascotWindow && (mascotWindow.isVisible() ? mascotWindow.hide() : mascotWindow.show()),
    },
    {
      label: 'Click-through',
      type: 'checkbox',
      checked: !!settings.clickThrough,
      click: (item) => applySettingsPatch({ clickThrough: item.checked }),
    },
    { label: 'Settings…', click: createSettingsWindow },
    { label: 'Choose VRM…', click: pickVrm },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
}

function buildTray() {
  const iconPath = path.join(__dirname, 'assets', 'tray.png');
  let img;
  try {
    img = nativeImage.createFromPath(iconPath);
    if (img.isEmpty()) throw new Error('empty');
  } catch {
    img = nativeImage.createEmpty();
  }
  tray = new Tray(img);
  tray.setToolTip('DesktopCompanion');
  updateTrayMenu();
  tray.on('click', () => mascotWindow && (mascotWindow.isVisible() ? mascotWindow.hide() : mascotWindow.show()));
}

async function pickVrm() {
  const result = await dialog.showOpenDialog({
    title: 'Choose a VRM avatar',
    filters: [{ name: 'VRM models', extensions: ['vrm'] }],
    properties: ['openFile'],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  applySettingsPatch({ vrmPath: result.filePaths[0] });
  return result.filePaths[0];
}

function broadcastSettings() {
  for (const w of BrowserWindow.getAllWindows()) {
    w.webContents.send('settings:updated', settings);
  }
}

function applySettingsPatch(patch) {
  const clean = sanitizePatch(patch);
  const prevSize = settings.windowSize;
  const prevClickThrough = settings.clickThrough;
  const prevLogin = settings.launchAtLogin;
  settings = { ...settings, ...clean };
  saveSettingsNow(settings);

  if (mascotWindow) {
    mascotWindow.setAlwaysOnTop(!!settings.alwaysOnTop, settings.alwaysOnTop ? 'screen-saver' : 'normal');
    if (settings.windowSize !== prevSize) {
      const size = settings.windowSize;
      mascotWindow.setResizable(true);
      mascotWindow.setSize(size, size);
      mascotWindow.setResizable(false);
    }
    if (settings.clickThrough !== prevClickThrough) {
      mascotWindow.setIgnoreMouseEvents(!!settings.clickThrough, { forward: true });
    }
  }

  if (settings.launchAtLogin !== prevLogin && app.isPackaged) {
    try {
      app.setLoginItemSettings({ openAtLogin: !!settings.launchAtLogin });
    } catch (err) {
      console.error('Failed to update login item settings', err);
    }
  }

  updateTrayMenu();
  broadcastSettings();
  return settings;
}

function isAllowedVrmPath(filePath) {
  if (typeof filePath !== 'string' || !filePath.toLowerCase().endsWith('.vrm')) {
    return false;
  }
  const resolved = path.resolve(filePath);
  const bundledRoot = path.resolve(bundledAvatarsDir) + path.sep;
  if (resolved.startsWith(bundledRoot)) return true;
  if (settings.vrmPath && resolved === path.resolve(settings.vrmPath)) return true;
  return false;
}

// ---- IPC ----
ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:set', (_e, patch) => applySettingsPatch(patch));
ipcMain.handle('vrm:pick', pickVrm);

ipcMain.handle('avatars:list', () => {
  try {
    return fs.readdirSync(bundledAvatarsDir)
      .filter((f) => f.toLowerCase().endsWith('.vrm'))
      .map((f) => ({ name: f.replace(/\.vrm$/i, ''), path: path.join(bundledAvatarsDir, f) }));
  } catch {
    return [];
  }
});

ipcMain.handle('vrm:readBytes', async (_e, filePath) => {
  if (!isAllowedVrmPath(filePath)) {
    console.warn('Blocked unauthorized VRM read:', filePath);
    return null;
  }
  try {
    const buf = fs.readFileSync(path.resolve(filePath));
    return new Uint8Array(buf);
  } catch (err) {
    console.error('vrm:readBytes failed', err);
    return null;
  }
});

ipcMain.on('window:drag', (_e, payload) => {
  const { dx, dy } = payload || {};
  if (!mascotWindow || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
  const [x, y] = mascotWindow.getPosition();
  mascotWindow.setPosition(Math.round(x + dx), Math.round(y + dy));
});

ipcMain.on('window:ignore-mouse', (_e, ignore, options) => {
  if (!mascotWindow) return;
  mascotWindow.setIgnoreMouseEvents(Boolean(ignore), options);
});

ipcMain.on('window:hide', () => mascotWindow && mascotWindow.hide());
ipcMain.on('app:quit', () => app.quit());
ipcMain.on('settings:open', () => createSettingsWindow());

app.on('second-instance', () => {
  if (mascotWindow) {
    if (!mascotWindow.isVisible()) mascotWindow.show();
    mascotWindow.focus();
  }
});

app.whenReady().then(() => {
  settings = loadSettings();
  if (!settings.vrmPath || !fs.existsSync(settings.vrmPath)) {
    settings.vrmPath = defaultAvatarPath();
    saveSettingsNow(settings);
  }
  createMascotWindow();
  buildTray();

  globalShortcut.register('CommandOrControl+Shift+M', () => {
    if (settingsWindow) settingsWindow.focus();
    else createSettingsWindow();
  });

  // Lightweight global cursor tracking for head/eye look-at across the desktop.
  let lastCx = -1;
  let lastCy = -1;
  cursorTimer = setInterval(() => {
    if (!mascotWindow || !mascotWindow.isVisible()) return;
    const pt = screen.getCursorScreenPoint();
    if (pt.x === lastCx && pt.y === lastCy) return;
    lastCx = pt.x;
    lastCy = pt.y;
    const [wx, wy, ww, wh] = mascotWindow.getBounds
      ? (() => { const b = mascotWindow.getBounds(); return [b.x, b.y, b.width, b.height]; })()
      : [0, 0, 420, 420];
    const nx = Math.max(-1, Math.min(2, (pt.x - wx) / ww));
    const ny = Math.max(-1, Math.min(2, (pt.y - wy) / wh));
    mascotWindow.webContents.send('cursor:move', { nx, ny });
  }, 50);
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (cursorTimer) clearInterval(cursorTimer);
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveSettingsNow();
  }
});

// Keep the tray app alive after its windows close. This event has no arguments.
app.on('window-all-closed', () => {});
