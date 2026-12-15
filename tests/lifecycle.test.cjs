const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { createRequire } = require('node:module');
const projectRequire = createRequire(path.resolve(__dirname, '../main.cjs'));

test('closing the last window keeps the tray app alive without an event argument', () => {
  const handlers = new Map();
  let quitCount = 0;
  const app = {
    isPackaged: false,
    requestSingleInstanceLock: () => true,
    commandLine: { appendSwitch() {} },
    getPath: () => '/tmp/desktopcompanion-test',
    on: (name, callback) => handlers.set(name, callback),
    whenReady: () => new Promise(() => {}),
    quit: () => { quitCount++; },
  };
  const electron = { app, ipcMain: { handle() {}, on() {} } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../main.cjs'), 'utf8'), {
    require: (name) => name === 'electron' ? electron : projectRequire(name),
    __dirname: path.join(__dirname, '..'),
    process: { platform: 'linux', env: {} },
  });
  assert.equal(typeof handlers.get('window-all-closed'), 'function');
  assert.doesNotThrow(() => handlers.get('window-all-closed')());
  assert.equal(quitCount, 0);
});
