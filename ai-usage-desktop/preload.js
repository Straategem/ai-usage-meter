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
  onRefresh: cb => ipcRenderer.on('refresh', () => cb()),
  size: h => ipcRenderer.invoke('win:size', h),
  found: () => ipcRenderer.invoke('limits:found'),
  limits: service => ipcRenderer.invoke('limits', service),
  signIn: service => ipcRenderer.invoke('limits:signin', service),
  getTool: service => ipcRenderer.invoke('limits:get', service),
  logs: since => ipcRenderer.invoke('logs:list', since),
  notify: body => ipcRenderer.invoke('notify', body),
  tray: opts => ipcRenderer.invoke('tray:set', opts),
  onTray: f => { trayListeners.add(f); },
  hide: () => ipcRenderer.invoke('win:hide'),
  back: () => ipcRenderer.invoke('win:back'),
  top: on => ipcRenderer.invoke('win:top', on),
  theme: () => ipcRenderer.invoke('theme:get'),
  setTheme: t => ipcRenderer.invoke('theme:set', t),
  onTheme: cb => ipcRenderer.on('theme', (_e, t) => cb(t)),
  isTop: () => ipcRenderer.invoke('win:istop'),
  onTop: cb => ipcRenderer.on('top', (_e, on) => cb(on)),
});
