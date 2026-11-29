const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('companion', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  pickVrm: () => ipcRenderer.invoke('vrm:pick'),
  listAvatars: () => ipcRenderer.invoke('avatars:list'),
  readVrmBytes: (filePath) => ipcRenderer.invoke('vrm:readBytes', filePath),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || null;
    } catch {
      return null;
    }
  },
  dragBy: (dx, dy) => ipcRenderer.send('window:drag', { dx, dy }),
  setIgnoreMouseEvents: (ignore, options) => ipcRenderer.send('window:ignore-mouse', ignore, options),
  hideMascot: () => ipcRenderer.send('window:hide'),
  quit: () => ipcRenderer.send('app:quit'),
  openSettings: () => ipcRenderer.send('settings:open'),
  onSettingsUpdated: (cb) => {
    const handler = (_e, s) => cb(s);
    ipcRenderer.on('settings:updated', handler);
    return () => ipcRenderer.removeListener('settings:updated', handler);
  },
  onCursorMove: (cb) => {
    const handler = (_e, pos) => cb(pos);
    ipcRenderer.on('cursor:move', handler);
    return () => ipcRenderer.removeListener('cursor:move', handler);
  },
});
