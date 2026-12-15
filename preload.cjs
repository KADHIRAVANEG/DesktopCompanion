const { contextBridge, ipcRenderer } = require('electron');
const subscribe = (channel, cb) => {
  const handler = (_event, value) => cb(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};
contextBridge.exposeInMainWorld('companion', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: patch => ipcRenderer.invoke('settings:set', patch),
  getRuntime: () => ipcRenderer.invoke('runtime:get'),
  pickVrm: () => ipcRenderer.invoke('vrm:pick'),
  listAvatars: () => ipcRenderer.invoke('avatars:list'),
  readVrmBytes: filePath => ipcRenderer.invoke('vrm:readBytes', filePath),
  importVrm: bytes => ipcRenderer.invoke('vrm:import', bytes),
  dragBy: (dx, dy) => ipcRenderer.send('window:drag', { dx, dy }),
  finishDrag: () => ipcRenderer.send('window:drag-end'),
  reportHit: hit => ipcRenderer.send('window:hit', hit),
  resetPosition: displayId => ipcRenderer.invoke('window:reset', displayId),
  focusCommand: command => ipcRenderer.invoke('focus:command', command),
  hideMascot: () => ipcRenderer.send('window:hide'),
  quit: () => ipcRenderer.send('app:quit'),
  openSettings: () => ipcRenderer.send('settings:open'),
  onSettingsUpdated: cb => subscribe('settings:updated', cb),
  onCursorMove: cb => subscribe('cursor:move', cb),
  onVisibility: cb => subscribe('window:visibility', cb),
  onFocusUpdated: cb => subscribe('focus:updated', cb),
  onMessage: cb => subscribe('companion:message', cb),
});
