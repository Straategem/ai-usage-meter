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
  snapshot: s => ipcRenderer.invoke('snapshot', s),
  onSnapshot: cb => ipcRenderer.on('snapshot', (_e, s) => cb(s)),
  refresh: () => ipcRenderer.invoke('refresh'),
  onRefresh: cb => ipcRenderer.on('refresh', () => cb()),
  widgetSize: h => ipcRenderer.invoke('widget:size', h),
  limits: service => ipcRenderer.invoke('limits', service),
  signIn: service => ipcRenderer.invoke('limits:signin', service),
  getTool: service => ipcRenderer.invoke('limits:get', service),
  logs: since => ipcRenderer.invoke('logs:list', since),
  notify: body => ipcRenderer.invoke('notify', body),
  tray: opts => ipcRenderer.invoke('tray:set', opts),
  onTray: f => { trayListeners.add(f); },
  show: () => ipcRenderer.invoke('win:show'),
  hide: () => ipcRenderer.invoke('win:hide'),
  top: on => ipcRenderer.invoke('win:top', on),
  icon: dataUrl => ipcRenderer.invoke('win:icon', dataUrl),
});
