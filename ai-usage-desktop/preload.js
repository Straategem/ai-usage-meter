// Narrow bridge between the page and the Electron main process.
const { contextBridge, ipcRenderer } = require('electron');
const trayListeners = new Set();
ipcRenderer.on('tray-click', (_e, id) => trayListeners.forEach(f => f(id)));

contextBridge.exposeInMainWorld('aiu', {
  read: p => ipcRenderer.invoke('fs:read', p),
  write: (p, d) => ipcRenderer.invoke('fs:write', p, d),
  mkdir: p => ipcRenderer.invoke('fs:mkdir', p),
  readdir: p => ipcRenderer.invoke('fs:readdir', p),
  stat: p => ipcRenderer.invoke('fs:stat', p),
  json: (url, headers) => ipcRenderer.invoke('net:json', url, headers),
  notify: body => ipcRenderer.invoke('notify', body),
  tray: opts => ipcRenderer.invoke('tray:set', opts),
  onTray: f => { trayListeners.add(f); },
  show: () => ipcRenderer.invoke('win:show'),
  hide: () => ipcRenderer.invoke('win:hide'),
  top: on => ipcRenderer.invoke('win:top', on),
  icon: dataUrl => ipcRenderer.invoke('win:icon', dataUrl),
});
