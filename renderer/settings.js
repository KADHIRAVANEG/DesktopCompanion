import { createPreview } from './preview.js';
const api = window.companion;
const el = id => document.getElementById(id);
let presets = [], selected = null, sequence = 0;
const message = error => { el('status').textContent = error?.message || String(error); };
async function patch(value) { try { await api.setSettings(value); el('status').textContent = ''; } catch (error) { message(error); paint(await api.getSettings()); } }
const preview = createPreview(el('preview'), api, (path, url) => {
  const card = [...el('cards').children].find(child => child.dataset.path === path);
  if (!card) return;
  const placeholder = card.querySelector('.monogram');
  let image = card.querySelector('img');
  if (!image) { image = document.createElement('img'); image.alt = ''; card.prepend(image); }
  image.src = url; placeholder?.remove();
});
async function select(path) {
  const item = presets.find(p => p.path === path); if (!item) return;
  selected = path; el('preset').value = path;
  const token = ++sequence;
  for (const card of el('cards').children) card.setAttribute('aria-pressed', String(card.dataset.path === path));
  el('apply-avatar').disabled = true; el('preview-status').textContent = 'Loading preview…';
  el('metadata').replaceChildren();
  for (const [label, value] of [['Author', item.meta.author], ['License', item.meta.license], ['Avatar permission', item.meta.usage], ['Commercial usage', item.meta.commercial], ['Size', `${(item.size / 1048576).toFixed(1)} MiB`]]) {
    const paragraph = document.createElement('p'); paragraph.textContent = `${label}: ${value || 'Unspecified'}`; el('metadata').append(paragraph);
  }
  try {
    if (await preview.load(path) && token === sequence) { el('preview-status').textContent = item.name; el('apply-avatar').disabled = false; }
  } catch (error) { if (token === sequence) el('preview-status').textContent = `Preview failed: ${error.message}`; }
}
async function loadCatalog() {
  presets = await api.listAvatars();
  el('cards').replaceChildren(); el('preset').replaceChildren(new Option('Choose an avatar', ''));
  for (const item of presets) {
    el('preset').append(new Option(item.name, item.path));
    const card = document.createElement('button'); card.className = 'avatar-card'; card.dataset.path = item.path;
    card.setAttribute('aria-pressed', 'false'); card.setAttribute('aria-label', `Preview ${item.name}`);
    const icon = document.createElement('span'); icon.className = 'monogram'; icon.textContent = item.name.slice(0, 1); icon.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span'); name.textContent = item.name;
    card.append(icon, name); card.addEventListener('click', () => select(item.path)); el('cards').append(card);
  }
}
function paint(s) {
  el('vrm-path').textContent = `Current avatar: ${s.vrmPath || 'None'}`;
  for (const [id, key] of [['scale', 'scale'], ['size', 'windowSize'], ['fps', 'fpsCap']]) {
    el(id).value = s[key]; el(`${id}-val`).textContent = id === 'scale' ? s[key].toFixed(2) : s[key];
  }
  for (const [id, key] of [['ontop', 'alwaysOnTop'], ['clickthrough', 'clickThrough'], ['passthrough', 'transparentPassthrough'], ['autostart', 'launchAtLogin'], ['locked', 'positionLocked'], ['tracking', 'cursorTracking'], ['quiet', 'quietMode']]) el(id).checked = s[key];
  el('behaviour').value = s.behaviour;
  el('focus-minutes').value = s.focusMinutes; el('break-minutes').value = s.breakMinutes;
  if (document.activeElement !== el('shortcut')) el('shortcut').value = s.shortcut;
  el('active-shortcut').textContent = `Settings: ${s.shortcut}`;
}
function paintFocus(s) {
  const seconds = Math.ceil(s.remaining / 1000);
  el('timer').textContent = s.phase === 'stopped' ? 'Ready' : `${s.paused ? 'Paused · ' : ''}${s.phase === 'focus' ? 'Focus' : 'Break'} ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  el('focus-pause').disabled = el('focus-stop').disabled = s.phase === 'stopped';
  el('focus-start').disabled = s.phase !== 'stopped';
}
for (const [id, key] of [['scale', 'scale'], ['size', 'windowSize'], ['fps', 'fpsCap']]) {
  el(id).addEventListener('input', () => { el(`${id}-val`).textContent = id === 'scale' ? Number(el(id).value).toFixed(2) : el(id).value; });
  el(id).addEventListener('change', () => patch({ [key]: Number(el(id).value) }));
}
for (const [id, key] of [['ontop', 'alwaysOnTop'], ['clickthrough', 'clickThrough'], ['passthrough', 'transparentPassthrough'], ['autostart', 'launchAtLogin'], ['locked', 'positionLocked'], ['tracking', 'cursorTracking'], ['quiet', 'quietMode']]) el(id).addEventListener('change', () => patch({ [key]: el(id).checked }));
for (const [id, key] of [['focus-minutes', 'focusMinutes'], ['break-minutes', 'breakMinutes']]) el(id).addEventListener('change', () => patch({ [key]: Number(el(id).value) }));
el('behaviour').addEventListener('change', () => patch({ behaviour: el('behaviour').value }));
el('preset').addEventListener('change', () => select(el('preset').value));
el('apply-avatar').addEventListener('click', () => patch({ vrmPath: selected }));
el('pick-vrm').addEventListener('click', async () => {
  try { const path = await api.pickVrm(); if (path) { await loadCatalog(); if (presets.some(p => p.path === path)) await select(path); } } catch (error) { message(error); }
});
el('reset').addEventListener('click', () => api.resetPosition(Number(el('monitor').value)).catch(message));
el('save-shortcut').addEventListener('click', () => patch({ shortcut: el('shortcut').value.trim() }));
for (const command of ['start', 'pause', 'stop']) el(`focus-${command}`).addEventListener('click', () => api.focusCommand(command).then(paintFocus).catch(message));
el('close').addEventListener('click', () => window.close()); el('quit').addEventListener('click', () => api.quit());
const offSettings = api.onSettingsUpdated(paint), offFocus = api.onFocusUpdated(paintFocus);
window.addEventListener('beforeunload', () => { preview.dispose(); offSettings(); offFocus(); });
(async () => {
  const runtime = await api.getRuntime();
  el('autostart').disabled = !runtime.canAutostart;
  el('autostart-hint').textContent = runtime.canAutostart ? 'Start this app when you sign in.' : 'Available in packaged Windows and macOS builds. On Linux, use your desktop’s Startup Applications.';
  for (const display of runtime.displays) el('monitor').append(new Option(display.label, display.id));
  paintFocus(runtime.focus); await loadCatalog();
  const settings = await api.getSettings(); paint(settings);
  if (settings.vrmPath && presets.some(p => p.path === settings.vrmPath)) await select(settings.vrmPath);
  if (!runtime.activeShortcut) message('The settings shortcut is unavailable; use the tray or save another combination.');
})().catch(message);
