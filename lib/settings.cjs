const defaults = Object.freeze({
  vrmPath: null, scale: 1, alwaysOnTop: true, fpsCap: 60,
  windowX: null, windowY: null, windowSize: 420, clickThrough: false,
  transparentPassthrough: true, launchAtLogin: false, positionLocked: false,
  cursorTracking: true, quietMode: false, behaviour: 'idle',
  shortcut: 'CommandOrControl+Shift+M', focusMinutes: 25, breakMinutes: 5,
});

function sanitizePatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Invalid settings');
  const clean = {};
  for (const [key, min, max] of [['scale', .4, 2], ['fpsCap', 15, 120], ['windowSize', 240, 720], ['focusMinutes', 1, 180], ['breakMinutes', 1, 60]]) {
    if (!Object.hasOwn(patch, key)) continue;
    if (typeof patch[key] !== 'number' || !Number.isFinite(patch[key])) throw new Error(`Invalid ${key}`);
    clean[key] = key === 'scale' ? Math.max(min, Math.min(max, patch[key])) : Math.round(Math.max(min, Math.min(max, patch[key])));
  }
  for (const key of ['alwaysOnTop', 'clickThrough', 'transparentPassthrough', 'launchAtLogin', 'positionLocked', 'cursorTracking', 'quietMode']) {
    if (!Object.hasOwn(patch, key)) continue;
    if (typeof patch[key] !== 'boolean') throw new Error(`Invalid ${key}`);
    clean[key] = patch[key];
  }
  if (Object.hasOwn(patch, 'vrmPath')) {
    if (patch.vrmPath !== null && typeof patch.vrmPath !== 'string') throw new Error('Invalid avatar path');
    clean.vrmPath = patch.vrmPath;
  }
  if (Object.hasOwn(patch, 'behaviour')) {
    if (!['idle', 'wave', 'sit', 'sleep', 'happy'].includes(patch.behaviour)) throw new Error('Invalid behaviour');
    clean.behaviour = patch.behaviour;
  }
  if (Object.hasOwn(patch, 'shortcut')) {
    // Require a modifier to avoid stealing normal typing. Electron validates key names.
    if (typeof patch.shortcut !== 'string' || patch.shortcut.length > 80 || !/(?:^|\+)(?:CommandOrControl|Control|Command|Alt|Super)\+/.test(patch.shortcut) || !/^(?:(?:CommandOrControl|Control|Command|Alt|Shift|Super)\+)+(?:[A-Za-z0-9]|F(?:[1-9]|1[0-9]|2[0-4]))$/.test(patch.shortcut)) throw new Error('Use a modified shortcut such as Control+Shift+M');
    clean.shortcut = patch.shortcut;
  }
  return clean;
}

function fitBounds(bounds, displays, preferredId) {
  const areas = displays.map(d => ({ id: d.id, ...d.workArea }));
  const overlap = a => Math.max(0, Math.min(bounds.x + bounds.width, a.x + a.width) - Math.max(bounds.x, a.x)) * Math.max(0, Math.min(bounds.y + bounds.height, a.y + a.height) - Math.max(bounds.y, a.y));
  const area = areas.find(a => a.id === preferredId) || [...areas].sort((a, b) => overlap(b) - overlap(a))[0];
  const width = Math.min(bounds.width, area.width, area.height);
  const height = Math.min(bounds.height, area.height, area.width);
  return {
    x: Math.round(Math.max(area.x, Math.min(area.x + area.width - width, bounds.x))),
    y: Math.round(Math.max(area.y, Math.min(area.y + area.height - height, bounds.y))),
    width, height,
  };
}
module.exports = { defaults, sanitizePatch, fitBounds };
