// Narrow bridge between the page and the Electron main process.
const { contextBridge, ipcRenderer } = require('electron');
const trayListeners = new Set();
ipcRenderer.on('tray-click', (_e, id) => trayListeners.forEach(f => f(id)));

contextBridge.exposeInMainWorld('aiu', {
  load: name => ipcRenderer.invoke('store:get', name),
  save: (name, o) => ipcRenderer.invoke('store:set', name, o),
  keys: () => ipcRenderer.invoke('key:has'),
  setKey: (k, v) => ipcRenderer.invoke('key:set', k, v),
  api: (k, query) => ipcRenderer.invoke('key:get-json', k, query),
  onRefresh: cb => ipcRenderer.on('refresh', () => cb()),
  size: h => ipcRenderer.invoke('win:size', h),
  found: () => ipcRenderer.invoke('limits:found'),
  limits: (service, project) => ipcRenderer.invoke('limits', service, project),
  signIn: service => ipcRenderer.invoke('limits:signin', service),
  getTool: service => ipcRenderer.invoke('limits:get', service),
  usage: since => ipcRenderer.invoke('usage', since),
  update: () => ipcRenderer.invoke('update:get'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  autoUpdate: on => ipcRenderer.invoke('update:auto', on),
  onUpdate: cb => ipcRenderer.on('update', (_e, s) => cb(s)),
  sessions: () => ipcRenderer.invoke('sessions'),
  onSessions: cb => ipcRenderer.on('sessions', (_e, s) => cb(s)),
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
