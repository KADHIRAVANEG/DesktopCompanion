// Capture real application frames and process metrics in an isolated profile.
const { _electron } = require('@playwright/test');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
const { PNG } = require('pngjs');
const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'companion-demo-'));
  let application;
  try {
    application = await _electron.launch({ args: [root, ...(process.env.CI ? ['--no-sandbox', '--enable-unsafe-swiftshader'] : [])], env: { ...process.env, DESKTOP_COMPANION_TEST_USER_DATA: dir } });
    const mascot = await application.firstWindow();
    await mascot.waitForFunction(() => window.companion);
    await mascot.waitForFunction(() => document.getElementById('empty').hidden && document.getElementById('loading').hidden, null, { timeout: 60000 });
    await mascot.evaluate(() => window.companion.setSettings({ fpsCap: 30, behaviour: 'wave' }));
    const output = path.join(root, 'test-results', 'demo'); await mkdir(output, { recursive: true });
    const gif = GIFEncoder();
    for (let frame = 0; frame < 18; frame++) {
      await delay(100);
      const png = PNG.sync.read(await mascot.screenshot());
      const palette = quantize(png.data, 256);
      const index = applyPalette(png.data, palette);
      gif.writeFrame(index, png.width, png.height, { palette, delay: 100 });
    }
    gif.finish(); await writeFile(path.join(output, 'companion.gif'), gif.bytes());
    const opened = application.waitForEvent('window', { predicate: page => page !== mascot });
    await mascot.evaluate(() => window.companion.openSettings()); const settings = await opened;
    await settings.locator('#apply-avatar').waitFor({ state: 'visible' });
    await settings.waitForFunction(() => !document.getElementById('apply-avatar').disabled, null, { timeout: 60000 });
    await settings.screenshot({ path: path.join(output, 'settings.png'), fullPage: true });
    await settings.close();
    const samples = {};
    await mascot.evaluate(() => window.companion.setSettings({ behaviour: 'idle', fpsCap: 30 }));
    for (const state of ['visible', 'hidden']) {
      if (state === 'hidden') await mascot.evaluate(() => window.companion.hideMascot());
      await delay(2000); samples[state] = [];
      for (let i = 0; i < 5; i++) {
        await delay(1000);
        const metrics = await application.evaluate(({ app }) => app.getAppMetrics().map(m => ({ type: m.type, cpuPercent: m.cpu.percentCPUUsage, workingSetKiB: m.memory.workingSetSize })));
        samples[state].push(metrics);
      }
    }
    const environment = await application.evaluate(() => ({ electron: process.versions.electron, platform: process.platform, arch: process.arch }));
    await writeFile(path.join(output, 'metrics.json'), JSON.stringify({ environment, fpsCap: 30, note: 'Five samples per state after two-second settling; includes all app processes. CI may use software rendering.', samples }, null, 2));
    console.log('Saved test-results/demo/companion.gif, settings.png and metrics.json');
  } finally { await application?.close(); await rm(dir, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
