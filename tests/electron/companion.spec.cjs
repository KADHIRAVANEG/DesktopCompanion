const { test, expect, _electron } = require('@playwright/test');
const { mkdtemp, rm, readFile } = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '../..');
let application, mascot, settings, userData;
const launch = () => _electron.launch({
  args: [root, ...(process.env.CI ? ['--no-sandbox', '--enable-unsafe-swiftshader'] : [])],
  env: { ...process.env, DESKTOP_COMPANION_TEST_USER_DATA: userData },
});
test.beforeEach(async () => {
  userData = await mkdtemp(path.join(os.tmpdir(), 'companion-e2e-'));
  application = await launch(); mascot = await application.firstWindow();
  await mascot.waitForFunction(() => window.companion);
  const opened = application.waitForEvent('window', { predicate: page => page !== mascot });
  await mascot.evaluate(() => window.companion.openSettings());
  settings = await opened;
  await settings.waitForLoadState();
  await expect(settings.locator('#cards button')).toHaveCount(7, { timeout: 30000 });
});
test.afterEach(async () => { await application?.close(); await rm(userData, { recursive: true, force: true }); });

test('starts with a working avatar and previews without changing the current selection', async () => {
  await expect(mascot.locator('#empty')).toBeHidden();
  await expect(settings.locator('#apply-avatar')).toBeEnabled({ timeout: 30000 });
  const before = await mascot.evaluate(() => window.companion.getSettings());
  await settings.locator('#cards button').nth(2).click();
  await expect(settings.locator('#apply-avatar')).toBeEnabled({ timeout: 30000 });
  expect((await mascot.evaluate(() => window.companion.getSettings())).vrmPath).toBe(before.vrmPath);
  await settings.locator('#apply-avatar').click();
  await expect.poll(async () => (await mascot.evaluate(() => window.companion.getSettings())).vrmPath).not.toBe(before.vrmPath);
  await expect(mascot.locator('#loading')).toBeHidden();
  await expect(settings.locator('#metadata')).toContainText('Author:');
});
test('applies size, FPS and lock settings, and persists them across a restart', async () => {
  await mascot.evaluate(() => window.companion.setSettings({ windowSize: 500, fpsCap: 120, positionLocked: true }));
  expect(await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('/index.html')).getSize())).toEqual([500, 500]);
  await expect(settings.locator('#fps-val')).toHaveText('120');
  const before = await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('/index.html')).getPosition());
  await mascot.evaluate(() => window.companion.dragBy(100, 100));
  expect(await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('/index.html')).getPosition())).toEqual(before);
  await application.close();
  expect(JSON.parse(await readFile(path.join(userData, 'settings.json'), 'utf8')).fpsCap).toBe(120);
  application = await launch(); mascot = await application.firstWindow();
  await mascot.waitForFunction(() => window.companion);
  const saved = await mascot.evaluate(() => window.companion.getSettings());
  expect(saved.windowSize).toBe(500); expect(saved.positionLocked).toBe(true);
});
test('rejects arbitrary paths and invalid settings from the renderer', async () => {
  const outcome = await mascot.evaluate(async () => {
    const attempts = [() => window.companion.setSettings({ vrmPath: '/tmp/unapproved.vrm' }), () => window.companion.setSettings({ clickThrough: 'false' }), () => window.companion.readVrmBytes('/etc/passwd')];
    return Promise.all(attempts.map(async attempt => { try { await attempt(); return false; } catch { return true; } }));
  });
  expect(outcome).toEqual([true, true, true]);
});
test('blocks IPC from unexpected windows and denies navigation', async () => {
  const denied = await application.evaluate(async ({ BrowserWindow, ipcMain }) => {
    const win = new BrowserWindow({ show: false });
    await win.loadURL('about:blank');
    try { await ipcMain.emit('window:hide', { sender: win.webContents, senderFrame: win.webContents.mainFrame }); }
    finally { win.destroy(); }
    return BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('/index.html')).isVisible();
  });
  expect(denied).toBe(true);
  await mascot.evaluate(() => { window.location.href = 'about:blank'; });
  await expect(mascot).toHaveURL(/index\.html$/);
});
test('emits explicit hide/show signals and focus controls work in quiet mode', async () => {
  await mascot.evaluate(() => { window.visibilityEvents = []; window.companion.onVisibility(value => window.visibilityEvents.push(value)); window.companion.hideMascot(); });
  await expect.poll(() => application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('/index.html')).isVisible())).toBe(false);
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('/index.html')).show());
  await expect.poll(() => mascot.evaluate(() => window.visibilityEvents)).toContain(false);
  await settings.locator('#quiet').check();
  await settings.locator('#focus-start').click(); await expect(settings.locator('#timer')).toContainText('Focus');
  await settings.locator('#focus-pause').click(); await expect(settings.locator('#timer')).toContainText('Paused');
  await settings.locator('#focus-stop').click(); await expect(settings.locator('#timer')).toHaveText('Ready');
});
