const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { mkdtemp, rm, readFile } = require('node:fs/promises');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
async function boot(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'companion-main-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const timers = new Map(); let timerId = 0, ready = false;
  const handlers = new Map(), listeners = new Map(), registered = new Set(), notifications = [];
  const windows = [];
  class Window extends EventEmitter {
    constructor(options) {
      super(); this.options = options; this.bounds = { x: options.x || 0, y: options.y || 0, width: options.width, height: options.height };
      this.visible = true; this.destroyed = false; this.sends = []; this.topChanges = 0;
      this.webContents = new EventEmitter(); this.webContents.id = windows.length + 1;
      this.webContents.mainFrame = { url: '' };
      this.webContents.send = (channel, value) => this.sends.push([channel, value]);
      this.webContents.session = { setPermissionRequestHandler: callback => { this.permissionHandler = callback; } };
      this.webContents.setWindowOpenHandler = callback => { this.openHandler = callback; };
      windows.push(this);
    }
    static getAllWindows() { return windows.filter(win => !win.destroyed); }
    static fromWebContents(contents) { return windows.find(win => win.webContents === contents); }
    loadURL(url) { this.webContents.mainFrame.url = url; queueMicrotask(() => this.webContents.emit('did-finish-load')); }
    isDestroyed() { return this.destroyed; }
    getBounds() { return { ...this.bounds }; }
    setBounds(bounds) { Object.assign(this.bounds, bounds); this.emit('moved'); }
    isVisible() { return this.visible; }
    isMinimized() { return false; }
    show() { this.visible = true; this.emit('show'); }
    hide() { this.visible = false; this.emit('hide'); }
    focus() {}
    setAlwaysOnTop() { this.topChanges++; }
    setIgnoreMouseEvents(value) { this.ignoring = value; }
  }
  const app = new EventEmitter();
  Object.assign(app, { isPackaged: false, setAppUserModelId() {}, requestSingleInstanceLock: () => true, getPath: () => dir, commandLine: { appendSwitch() {} }, whenReady: () => Promise.resolve(), quit() {} });
  const screen = new EventEmitter();
  const display = { id: 1, label: 'Test monitor', workArea: { x: 0, y: 0, width: 1920, height: 1080 } };
  Object.assign(screen, { getAllDisplays: () => [display], getPrimaryDisplay: () => display, getCursorScreenPoint: () => ({ x: 100, y: 100 }) });
  const electron = {
    app, BrowserWindow: Window, screen,
    Tray: class { constructor() { ready = true; } setToolTip() {} on() {} setContextMenu() {} },
    Menu: { buildFromTemplate: items => items },
    ipcMain: { handle: (name, fn) => handlers.set(name, fn), on: (name, fn) => listeners.set(name, fn) },
    nativeImage: { createFromPath: () => ({ isEmpty: () => false, setTemplateImage() {} }), createFromDataURL: () => ({}) },
    dialog: { showErrorBox: (_title, message) => { throw new Error(message); } },
    globalShortcut: { register: shortcut => { if (shortcut === 'Control+Q') return false; registered.add(shortcut); return true; }, unregister: shortcut => registered.delete(shortcut), unregisterAll: () => registered.clear() },
    Notification: class { static isSupported() { return true; } constructor(options) { notifications.push(options); } show() {} },
  };
  const localRequire = createRequire(path.join(root, 'main.cjs'));
  vm.runInNewContext(readFileSync(path.join(root, 'main.cjs'), 'utf8'), {
    require: name => name === 'electron' ? electron : name === './lib/avatars.cjs' ? { createAvatarStore: (_bundled, imported) => localRequire(name).createAvatarStore(path.join(root, 'renderer/public/avatars'), imported) } : localRequire(name), __dirname: root,
    process: { platform: process.platform, env: {}, exit() {} }, console, queueMicrotask,
    setTimeout: fn => { timers.set(++timerId, fn); return timerId; }, clearTimeout: id => timers.delete(id),
    setInterval: () => ++timerId, clearInterval() {},
  }, { filename: 'main.cjs' });
  const deadline = Date.now() + 10000;
  while (!ready && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(ready, 'main process becomes ready');
  const event = win => ({ sender: win.webContents, senderFrame: win.webContents.mainFrame });
  const invoke = (name, ...args) => handlers.get(name)(event(windows[0]), ...args);
  return { app, windows, invoke, event, handlers, listeners, timers, registered, dir, display, screen };
}
test('main process validates senders, settings and avatar permissions', async t => {
  const { windows, invoke, handlers, event } = await boot(t);
  const [mascot] = windows;
  const settings = await invoke('settings:get');
  assert.ok(settings.vrmPath.endsWith('.vrm'));
  await assert.rejects(invoke('settings:set', { vrmPath: '/tmp/private.vrm' }), /picker|catalog/);
  await assert.rejects(invoke('settings:set', { clickThrough: 'false' }), /Invalid/);
  await assert.rejects(handlers.get('settings:get')({ ...event(mascot), senderFrame: { url: mascot.webContents.mainFrame.url } }), /Untrusted/);
  const original = mascot.webContents.mainFrame.url;
  mascot.webContents.mainFrame.url = 'about:blank';
  await assert.rejects(invoke('settings:get'), /Untrusted/);
  mascot.webContents.mainFrame.url = original;
  assert.ok((await invoke('vrm:readBytes', settings.vrmPath)).length > 0);
  let denied = false; mascot.permissionHandler(null, 'camera', allowed => { denied = !allowed; }); assert.ok(denied);
  assert.equal(mascot.openHandler().action, 'deny');
});
test('window settings resize immediately, lock dragging and recover after display changes', async t => {
  const { windows, invoke, listeners, event, display, screen } = await boot(t); const mascot = windows[0];
  await invoke('settings:set', { windowSize: 500, positionLocked: true });
  assert.equal(mascot.bounds.width, 500); assert.ok(mascot.bounds.x + 500 <= 1920);
  const before = mascot.bounds.x;
  listeners.get('window:drag')(event(mascot), { dx: -100, dy: 0 }); assert.equal(mascot.bounds.x, before);
  await invoke('settings:set', { positionLocked: false });
  listeners.get('window:drag')(event(mascot), { dx: -100, dy: 0 }); assert.equal(mascot.bounds.x, before - 100);
  listeners.get('window:drag-end')(event(mascot));
  display.workArea = { x: -1000, y: 0, width: 1000, height: 700 };
  screen.emit('display-removed'); assert.ok(mascot.bounds.x + 500 <= 0);
});
test('click-through honours full passthrough and native visibility emits pause signals', async t => {
  const { windows, invoke, listeners, event } = await boot(t); const mascot = windows[0];
  listeners.get('window:hit')(event(mascot), false); assert.equal(mascot.ignoring, true);
  listeners.get('window:hit')(event(mascot), true); assert.equal(mascot.ignoring, false);
  await invoke('settings:set', { clickThrough: true });
  listeners.get('window:hit')(event(mascot), true); assert.equal(mascot.ignoring, true);
  mascot.hide(); assert.ok(mascot.sends.some(([name, value]) => name === 'window:visibility' && value === false));
});
test('settings saves are debounced and unavailable shortcuts retain the working binding', async t => {
  const { invoke, timers, dir, registered } = await boot(t);
  await invoke('settings:set', { scale: .7 }); await invoke('settings:set', { scale: .8 });
  assert.equal(timers.size, 1);
  await assert.rejects(invoke('settings:set', { shortcut: 'Control+Q' }), /unavailable/);
  assert.ok(registered.has('CommandOrControl+Shift+M'));
  for (const callback of timers.values()) callback();
  let saved;
  for (let attempt = 0; attempt < 100; attempt++) {
    try { saved = JSON.parse(await readFile(path.join(dir, 'settings.json'), 'utf8')); if (saved.scale === .8) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(saved.scale, .8);
});
