const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, screen, globalShortcut, nativeImage, Notification } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { defaults, sanitizePatch, fitBounds } = require('./lib/settings.cjs');
const { createAvatarStore } = require('./lib/avatars.cjs');
const { FocusTimer } = require('./lib/focus.cjs');

const isDev = !app.isPackaged;
if (isDev && process.env.DESKTOP_COMPANION_TEST_USER_DATA) app.setPath('userData', process.env.DESKTOP_COMPANION_TEST_USER_DATA);
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
if (process.platform === 'win32') app.setAppUserModelId('dev.desktopcompanion');
app.commandLine.appendSwitch('enable-transparent-visuals');
if (process.platform === 'linux' && process.env.DISPLAY) app.commandLine.appendSwitch('ozone-platform', 'x11');

const rendererDir = path.join(__dirname, 'renderer', 'dist');
const userDataDir = app.getPath('userData');
const settingsPath = path.join(userDataDir, 'settings.json');
const avatars = createAvatarStore(path.join(rendererDir, 'avatars'), path.join(userDataDir, 'avatars'));
const focus = new FocusTimer();
const canAutostart = app.isPackaged && ['win32', 'darwin'].includes(process.platform);
let settings = { ...defaults };
let mascotWindow, settingsWindow, tray, saveTimer, cursorTimer, focusTimer;
let writeQueue = Promise.resolve();
let quitting = false;
let activeShortcut = null;
let ignoringMouse = false;
let avatarCatalog = [];
const trustedPages = new Map();

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; persistSettings(); }, 300);
}
function persistSettings() {
  const contents = JSON.stringify(settings, null, 2);
  writeQueue = writeQueue.then(async () => {
    await fsp.mkdir(userDataDir, { recursive: true });
    const temporary = `${settingsPath}.tmp`;
    await fsp.writeFile(temporary, contents, { mode: 0o600 });
    await fsp.rename(temporary, settingsPath);
  }).catch(error => console.error('Failed to save settings:', error));
  return writeQueue;
}
async function loadSettings() {
  try {
    const parsed = JSON.parse(await fsp.readFile(settingsPath, 'utf8'));
    // A bad field should not discard unrelated preferences.
    for (const [key, value] of Object.entries(parsed || {})) {
      try { Object.assign(settings, sanitizePatch({ [key]: value })); } catch { /* use the default */ }
    }
    settings.windowX = Number.isFinite(parsed.windowX) ? Math.round(parsed.windowX) : null;
    settings.windowY = Number.isFinite(parsed.windowY) ? Math.round(parsed.windowY) : null;
    if (settings.vrmPath) {
      try { settings.vrmPath = await avatars.approve(settings.vrmPath); } catch { settings.vrmPath = null; }
    }
  } catch { /* first start or damaged settings */ }
}
function send(channel, value, windows = BrowserWindow.getAllWindows()) {
  for (const win of windows) if (win && !win.isDestroyed()) win.webContents.send(channel, value);
}
function visibility() {
  return !!mascotWindow && !mascotWindow.isDestroyed() && mascotWindow.isVisible() && !mascotWindow.isMinimized();
}
function setIgnoring(ignore) {
  ignore = Boolean(ignore);
  if (!mascotWindow || ignore === ignoringMouse) return;
  mascotWindow.setIgnoreMouseEvents(ignore, { forward: true });
  ignoringMouse = ignore;
}
function trusted(event, mascotOnly = false) {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || (mascotOnly && win !== mascotWindow) || event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== trustedPages.get(event.sender.id)) throw new Error('Untrusted IPC sender');
}
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => { trusted(event); return fn(...args); });
}
function on(channel, fn, mascotOnly = false) {
  ipcMain.on(channel, (event, ...args) => {
    try { trusted(event, mascotOnly); fn(...args); } catch (error) { console.warn(`${channel}: ${error.message}`); }
  });
}
function secureWindow(win, page) {
  const url = isDev && process.env.RENDERER_URL ? new URL(page, process.env.RENDERER_URL).href : pathToFileURL(path.join(rendererDir, page)).href;
  const id = win.webContents.id;
  trustedPages.set(id, url);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  for (const event of ['will-navigate', 'will-frame-navigate', 'will-redirect']) win.webContents.on(event, details => details.preventDefault());
  // Recover special-scheme navigations that Chromium may commit without a cancellable event.
  win.webContents.on('did-navigate', (_event, destination) => { if (destination !== url) win.loadURL(url); });
  win.webContents.on('will-attach-webview', event => event.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  win.on('closed', () => trustedPages.delete(id));
  win.webContents.on('did-finish-load', () => {
    send('settings:updated', settings, [win]);
    send('window:visibility', visibility(), [win]);
    send('focus:updated', focus.snapshot(), [win]);
  });
  win.loadURL(url);
}
function safeBounds(preferredId, reset = false) {
  const primary = screen.getPrimaryDisplay();
  const display = screen.getAllDisplays().find(d => d.id === preferredId) || primary;
  const size = settings.windowSize;
  const current = mascotWindow?.getBounds();
  return fitBounds({
    x: reset ? display.workArea.x + display.workArea.width - size - 40 : current?.x ?? settings.windowX ?? display.workArea.x + display.workArea.width - size - 40,
    y: reset ? display.workArea.y + display.workArea.height - size - 40 : current?.y ?? settings.windowY ?? display.workArea.y + display.workArea.height - size - 40,
    width: size, height: size,
  }, screen.getAllDisplays(), preferredId);
}
function recoverPosition(preferredId, reset = false) {
  if (!mascotWindow) return;
  mascotWindow.setBounds(safeBounds(preferredId, reset));
  const bounds = mascotWindow.getBounds();
  settings.windowX = bounds.x; settings.windowY = bounds.y;
  scheduleSave();
}
function createMascotWindow() {
  ignoringMouse = false;
  mascotWindow = new BrowserWindow({
    ...safeBounds(), transparent: true, frame: false, resizable: false, hasShadow: false,
    alwaysOnTop: settings.alwaysOnTop, skipTaskbar: true, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: true, devTools: isDev, spellcheck: false, webgl: true },
  });
  if (settings.alwaysOnTop) mascotWindow.setAlwaysOnTop(true, 'floating');
  setIgnoring(settings.clickThrough);
  for (const event of ['show', 'hide', 'minimize', 'restore']) mascotWindow.on(event, () => {
    send('window:visibility', visibility(), [mascotWindow]);
    updateCursorPolling();
  });
  mascotWindow.on('moved', () => {
    if (!mascotWindow) return;
    const bounds = mascotWindow.getBounds();
    settings.windowX = bounds.x; settings.windowY = bounds.y;
    scheduleSave();
  });
  mascotWindow.on('closed', () => { mascotWindow = null; updateCursorPolling(); });
  secureWindow(mascotWindow, 'index.html');
}
function createSettingsWindow() {
  if (settingsWindow) { settingsWindow.show(); settingsWindow.focus(); return; }
  settingsWindow = new BrowserWindow({
    width: 720, height: 820, minWidth: 540, minHeight: 500, autoHideMenuBar: true, title: 'DesktopCompanion Settings',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: isDev, spellcheck: false },
  });
  settingsWindow.on('closed', () => { settingsWindow = null; });
  secureWindow(settingsWindow, 'settings.html');
}
function showMascot() { if (!mascotWindow) createMascotWindow(); mascotWindow.show(); recoverPosition(); }
function toggleMascot() { if (visibility()) mascotWindow.hide(); else showMascot(); }
function updateTray() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show / Hide', click: toggleMascot },
    { label: 'Settings…', click: createSettingsWindow },
    { label: 'Choose VRM…', click: () => pickVrm().catch(showError) },
    { label: 'Ignore all mouse input', type: 'checkbox', checked: settings.clickThrough, click: item => applySettings({ clickThrough: item.checked }).catch(showError) },
    { label: 'Lock position', type: 'checkbox', checked: settings.positionLocked, click: item => applySettings({ positionLocked: item.checked }).catch(showError) },
    { label: 'Reset position', click: () => { showMascot(); recoverPosition(screen.getPrimaryDisplay().id, true); } },
    { label: 'Move to monitor', submenu: screen.getAllDisplays().map((d, i) => ({ label: d.label || `Monitor ${i + 1}`, click: () => recoverPosition(d.id, true) })) },
    { type: 'separator' },
    { label: focus.phase === 'stopped' ? 'Start focus timer' : 'Stop focus timer', click: () => focusCommand(focus.phase === 'stopped' ? 'start' : 'stop') },
    { label: 'Quiet mode', type: 'checkbox', checked: settings.quietMode, click: item => applySettings({ quietMode: item.checked }).catch(showError) },
    { type: 'separator' }, { label: 'Quit', click: () => app.quit() },
  ]));
}
function showError(error) { dialog.showErrorBox('DesktopCompanion', error.message); }
function buildTray() {
  let img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'));
  if (img.isEmpty()) img = nativeImage.createFromDataURL('data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'assets', 'tray-fallback.png')).toString('base64'));
  if (process.platform === 'darwin') img.setTemplateImage(true);
  tray = new Tray(img); tray.setToolTip('DesktopCompanion');
  tray.on('click', toggleMascot); updateTray();
}
function registerShortcut(shortcut) {
  if (shortcut === activeShortcut) return;
  let success = false;
  try { success = globalShortcut.register(shortcut, createSettingsWindow); } catch { /* invalid accelerator */ }
  if (!success) throw new Error('Shortcut is unavailable. Choose another combination.');
  if (activeShortcut) globalShortcut.unregister(activeShortcut);
  activeShortcut = shortcut;
}
async function applySettings(patch) {
  const clean = sanitizePatch(patch);
  if (clean.vrmPath !== undefined && clean.vrmPath !== null && !(await avatars.isAllowed(clean.vrmPath))) throw new Error('Select an avatar through the picker or catalog first');
  if (clean.launchAtLogin !== undefined && clean.launchAtLogin !== settings.launchAtLogin && !canAutostart) throw new Error('Launch at login is supported in packaged Windows and macOS builds');
  if (clean.shortcut !== undefined) registerShortcut(clean.shortcut);
  if (clean.launchAtLogin !== undefined && clean.launchAtLogin !== settings.launchAtLogin) app.setLoginItemSettings({ openAtLogin: clean.launchAtLogin });
  const previous = settings;
  settings = { ...settings, ...clean };
  scheduleSave();
  if (mascotWindow) {
    if (settings.alwaysOnTop !== previous.alwaysOnTop) mascotWindow.setAlwaysOnTop(settings.alwaysOnTop, settings.alwaysOnTop ? 'floating' : 'normal');
    if (settings.windowSize !== previous.windowSize) recoverPosition();
    if (settings.clickThrough !== previous.clickThrough || settings.transparentPassthrough !== previous.transparentPassthrough) setIgnoring(settings.clickThrough);
  }
  updateCursorPolling(); updateTray(); send('settings:updated', settings);
  return settings;
}
async function pickVrm() {
  const result = await dialog.showOpenDialog({ title: 'Choose a VRM avatar', filters: [{ name: 'VRM models', extensions: ['vrm'] }], properties: ['openFile'] });
  if (result.canceled || !result.filePaths[0]) return null;
  const real = await avatars.approve(result.filePaths[0]);
  if (!avatarCatalog.some(item => item.path === real)) avatarCatalog.push(await avatars.describe(real));
  await applySettings({ vrmPath: real });
  return real;
}
function updateCursorPolling() {
  clearInterval(cursorTimer); cursorTimer = null;
  if (!visibility() || (!settings.cursorTracking && (!settings.transparentPassthrough || settings.clickThrough))) return;
  let lastKey = '';
  cursorTimer = setInterval(() => {
    if (!visibility()) return;
    const pt = screen.getCursorScreenPoint();
    const b = mascotWindow.getBounds();
    const key = `${pt.x},${pt.y},${b.x},${b.y},${b.width},${b.height}`;
    if (key === lastKey) return;
    lastKey = key;
    send('cursor:move', { nx: (pt.x - b.x) / b.width, ny: (pt.y - b.y) / b.height }, [mascotWindow]);
  }, 50);
}
function focusCommand(command) {
  if (command === 'start') focus.start(settings.focusMinutes);
  else if (command === 'pause') focus.togglePause();
  else if (command === 'stop') focus.stop();
  else throw new Error('Invalid focus command');
  clearInterval(focusTimer); focusTimer = null;
  if (focus.phase !== 'stopped') focusTimer = setInterval(() => {
    if (focus.tick(settings.focusMinutes, settings.breakMinutes) && !settings.quietMode) {
      const message = focus.phase === 'break' ? 'Time for a break. Stretch and rest your eyes.' : 'Break finished. Ready for another focus session?';
      send('companion:message', message);
      if (Notification.isSupported()) new Notification({ title: 'DesktopCompanion', body: message }).show();
    }
    send('focus:updated', focus.snapshot());
  }, 1000);
  updateTray(); send('focus:updated', focus.snapshot());
  return focus.snapshot();
}

handle('settings:get', () => settings);
handle('settings:set', applySettings);
handle('runtime:get', () => ({ canAutostart, activeShortcut, visible: visibility(), focus: focus.snapshot(), displays: screen.getAllDisplays().map(d => ({ id: d.id, label: d.label || `${d.workArea.width}×${d.workArea.height}` })) }));
handle('vrm:pick', pickVrm);
handle('avatars:list', () => avatarCatalog);
handle('vrm:readBytes', async filePath => new Uint8Array(await avatars.read(filePath)));
handle('vrm:import', async bytes => {
  const real = await avatars.importBytes(bytes);
  avatarCatalog = await avatars.list();
  await applySettings({ vrmPath: real });
  return real;
});
handle('focus:command', focusCommand);
handle('window:reset', displayId => {
  if (displayId !== undefined && !screen.getAllDisplays().some(d => d.id === displayId)) throw new Error('Unknown monitor');
  showMascot(); recoverPosition(displayId, true);
});
on('window:drag', payload => {
  if (!mascotWindow || settings.positionLocked || !Number.isFinite(payload?.dx) || !Number.isFinite(payload?.dy)) return;
  const b = mascotWindow.getBounds();
  const proposed = { ...b, x: Math.round(b.x + Math.max(-2000, Math.min(2000, payload.dx))), y: Math.round(b.y + Math.max(-2000, Math.min(2000, payload.dy))) };
  // Permit crossing monitor edges while dragging; fit fully on release.
  const touchesDisplay = screen.getAllDisplays().some(({ workArea: a }) => proposed.x < a.x + a.width && proposed.x + proposed.width > a.x && proposed.y < a.y + a.height && proposed.y + proposed.height > a.y);
  mascotWindow.setBounds(touchesDisplay ? proposed : fitBounds(proposed, screen.getAllDisplays()));
}, true);
on('window:drag-end', () => recoverPosition(), true);
on('window:hit', hit => {
  if (typeof hit !== 'boolean') return;
  setIgnoring(settings.clickThrough || (settings.transparentPassthrough && !hit));
}, true);
on('window:hide', () => mascotWindow?.hide());
on('app:quit', () => app.quit());
on('settings:open', createSettingsWindow);
app.on('second-instance', showMascot);
app.on('activate', showMascot);
app.whenReady().then(async () => {
  await loadSettings();
  avatarCatalog = await avatars.list();
  if (!settings.vrmPath) settings.vrmPath = avatarCatalog[0]?.path || null;
  if (settings.vrmPath && !avatarCatalog.some(item => item.path === settings.vrmPath)) avatarCatalog.push(await avatars.describe(settings.vrmPath));
  try { registerShortcut(settings.shortcut); } catch (error) { console.warn(error.message); }
  createMascotWindow(); buildTray(); updateCursorPolling();
  for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(event, () => { recoverPosition(); updateTray(); });
  scheduleSave();
}).catch(showError);
app.on('before-quit', event => {
  if (quitting) return;
  event.preventDefault(); quitting = true;
  clearTimeout(saveTimer); clearInterval(cursorTimer); clearInterval(focusTimer);
  persistSettings().finally(() => app.quit());
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { /* the tray keeps the app alive */ });
