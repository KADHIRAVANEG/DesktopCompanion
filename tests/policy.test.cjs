const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, writeFile, symlink, rm, realpath } = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { defaults, sanitizePatch, fitBounds } = require('../lib/settings.cjs');
const { createAvatarStore, metadata, MAX_AVATAR_BYTES } = require('../lib/avatars.cjs');
const { FocusTimer } = require('../lib/focus.cjs');
function glb(extra = {}) {
  const json = Buffer.from(JSON.stringify({ extensions: { VRM: { meta: { title: 'Test model', author: 'Test author', licenseName: 'CC0' } } }, ...extra }).padEnd(256, ' '));
  const header = Buffer.alloc(20); header.write('glTF'); header.writeUInt32LE(2, 4); header.writeUInt32LE(json.length + 20, 8); header.writeUInt32LE(json.length, 12); header.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([header, json]);
}

test('settings allow only known fields and preserve boolean types', () => {
  assert.deepEqual(sanitizePatch({ alwaysOnTop: false, windowX: 900, dangerous: true }), { alwaysOnTop: false });
  for (const value of ['false', 0, null, {}, []]) assert.throws(() => sanitizePatch({ clickThrough: value }));
  assert.throws(() => sanitizePatch([]));
});
test('numeric settings clamp finite numbers and reject coercion', () => {
  assert.deepEqual(sanitizePatch({ scale: 100, fpsCap: -1, windowSize: 900 }), { scale: 2, fpsCap: 15, windowSize: 720 });
  for (const value of [NaN, Infinity, '60', null]) assert.throws(() => sanitizePatch({ fpsCap: value }));
});
test('behaviours and shortcuts reject invalid input', () => {
  for (const shortcut of ['M', 'Shift+M', 'Escape', '', 'Control+garbage', 'Control+M;quit']) assert.throws(() => sanitizePatch({ shortcut }));
  assert.equal(sanitizePatch({ shortcut: 'CommandOrControl+Shift+M' }).shortcut, defaults.shortcut);
  assert.throws(() => sanitizePatch({ behaviour: 'anything' }));
});
const displays = [{ id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1080 } }, { id: 2, workArea: { x: -1280, y: 0, width: 1280, height: 720 } }];
test('unplugged monitor positions recover fully inside a connected display', () => {
  assert.deepEqual(fitBounds({ x: 4000, y: 4000, width: 420, height: 420 }, displays), { x: 1500, y: 660, width: 420, height: 420 });
});
test('negative coordinates are retained on a left-hand monitor', () => {
  assert.deepEqual(fitBounds({ x: -1000, y: 100, width: 420, height: 420 }, displays), { x: -1000, y: 100, width: 420, height: 420 });
});
test('monitor selection and small work areas keep all controls reachable', () => {
  const b = fitBounds({ x: 1800, y: 900, width: 720, height: 720 }, [{ id: 3, workArea: { x: -500, y: -200, width: 400, height: 300 } }], 3);
  assert.deepEqual(b, { x: -400, y: -200, width: 300, height: 300 });
});
test('VRM validation extracts metadata and rejects unsafe external resources', () => {
  assert.equal(metadata(glb()).author, 'Test author');
  for (const uri of ['file:///etc/passwd', '../texture.png', 'https://example.com/texture.png']) assert.throws(() => metadata(glb({ images: [{ uri }] })), /embed/);
  assert.throws(() => metadata(Buffer.from('not vrm')));
  assert.throws(() => metadata(glb({ extensions: {} })), /metadata/);
});
test('avatar access requires approval and prevents settings-path escalation', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'companion-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bundled = path.join(root, 'bundled'); await mkdir(bundled);
  const external = path.join(root, 'external.vrm'); await writeFile(external, glb());
  const store = createAvatarStore(bundled, path.join(root, 'imports'));
  assert.equal(await store.isAllowed(external), false);
  await assert.rejects(store.read(external), /not selected/);
  assert.equal(await store.approve(external), await realpath(external));
  assert.equal(await store.isAllowed(external), true);
  assert.equal((await store.read(external)).length, glb().length);
});
test('catalog ignores symlinks, includes metadata, and imports persist as owned files', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'companion-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bundled = path.join(root, 'bundled'); await mkdir(bundled);
  await writeFile(path.join(bundled, 'preset.vrm'), glb());
  if (process.platform !== 'win32') await symlink(path.join(bundled, 'preset.vrm'), path.join(bundled, 'link.vrm'));
  const imports = path.join(root, 'imports');
  const store = createAvatarStore(bundled, imports);
  assert.equal((await store.list()).length, 1);
  const owned = await store.importBytes(new Uint8Array(glb()));
  assert.equal(await store.importBytes(new Uint8Array(glb())), owned);
  const afterRestart = createAvatarStore(bundled, imports);
  assert.equal((await afterRestart.list()).length, 2);
  assert.equal(await afterRestart.isAllowed(owned), true);
  assert.equal(metadata(await afterRestart.read(owned)).title, 'Test model');
  await assert.rejects(store.importBytes('bad bytes'));
  assert.equal(MAX_AVATAR_BYTES, 67108864);
});
test('focus timer follows deadlines, pauses, resumes and alternates phases', () => {
  let now = 0; const timer = new FocusTimer(() => now);
  timer.start(25); now = 60000; timer.togglePause();
  now = 900000; assert.equal(timer.snapshot().remaining, 1440000);
  assert.equal(timer.tick(25, 5), false);
  timer.togglePause(); now += 1440000;
  assert.equal(timer.tick(25, 5), true); assert.equal(timer.snapshot().phase, 'break');
  now += 300000; assert.equal(timer.tick(25, 5), true); assert.equal(timer.snapshot().phase, 'focus');
  timer.stop(); assert.deepEqual(timer.snapshot(), { phase: 'stopped', paused: false, remaining: 0 });
});
