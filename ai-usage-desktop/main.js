// AI Usage Meter: Electron shell. Tray icon, notifications, local file reads and API calls.
const { app, BrowserWindow, Tray, Menu, Notification, nativeImage, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const os = require('os');

if (!app.requestSingleInstanceLock()) { app.quit(); return; }
app.setAppUserModelId('local.aiusage.meter'); // Windows needs this for notifications

const HOME = os.homedir();
const ALLOWED_DIRS = [path.join(HOME, '.claude'), path.join(HOME, '.ai-usage-widget')];
const ALLOWED_HOSTS = ['api.anthropic.com', 'api.openai.com'];
const ICON = path.join(__dirname, 'build', 'icon.png');
let win = null, tray = null, quitting = false, lastTray = null;

// Only let the page touch Claude Code's logs and the app's own config folder.
function safePath(p) {
  if (p.startsWith('~/')) p = path.join(HOME, p.slice(2));
  p = path.resolve(p);
  if (!ALLOWED_DIRS.some(d => p === d || p.startsWith(d + path.sep))) throw new Error('EPERM: path not allowed');
  return p;
}

function createWindow() {
  win = new BrowserWindow({
    width: 400, height: 680, minWidth: 340, minHeight: 420, show: false,
    title: 'AI Usage Meter', backgroundColor: '#faf9f5', autoHideMenuBar: true, icon: ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) win.show(); });
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { e.preventDefault(); if (url.startsWith('https://')) shell.openExternal(url); });
}

function showWindow() { if (!win) return; win.show(); win.focus(); }

function buildTrayMenu() {
  const items = (lastTray?.menu || []).map(m => m.type === 'separator' ? { type: 'separator' } : {
    label: String(m.label || ''), enabled: m.enabled !== false,
    click: () => win?.webContents.send('tray-click', m.id),
  });
  const login = app.getLoginItemSettings().openAtLogin;
  return Menu.buildFromTemplate([
    ...items,
    { type: 'separator' },
    { label: 'Show meter', click: showWindow },
    { label: 'Start with Windows', type: 'checkbox', checked: login,
      click: mi => app.setLoginItemSettings({ openAtLogin: mi.checked, args: ['--hidden'] }) },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]);
}

function ensureTray() {
  if (tray) return;
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('AI Usage Meter');
  tray.on('click', () => (win?.isVisible() && win.isFocused() ? win.hide() : showWindow()));
  tray.setContextMenu(buildTrayMenu());
}

ipcMain.handle('fs:read', (_e, p) => fs.readFile(safePath(p), 'utf8'));
ipcMain.handle('fs:write', (_e, p, data) => fs.writeFile(safePath(p), String(data), 'utf8'));
ipcMain.handle('fs:mkdir', (_e, p) => fs.mkdir(safePath(p), { recursive: true }));
ipcMain.handle('fs:readdir', async (_e, p) =>
  (await fs.readdir(safePath(p), { withFileTypes: true })).map(d => ({ name: d.name, isFile: d.isFile(), isDirectory: d.isDirectory() })));
ipcMain.handle('fs:stat', async (_e, p) => { const s = await fs.stat(safePath(p)); return { mtimeMs: s.mtimeMs, size: s.size }; });

ipcMain.handle('net:json', async (_e, url, headers) => {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.includes(u.hostname)) throw new Error('EPERM: host not allowed');
  const h = {};
  for (const line of headers || []) { const i = line.indexOf(':'); if (i > 0) h[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  const r = await fetch(url, { headers: h, signal: AbortSignal.timeout(25000) });
  const text = await r.text();
  try { return JSON.parse(text); } catch { throw new Error('HTTP ' + r.status + ': not JSON'); }
});

ipcMain.handle('notify', (_e, body) => {
  if (!Notification.isSupported()) return false;
  const n = new Notification({ title: 'AI Usage Meter', body: String(body).slice(0, 300), icon: ICON });
  n.on('click', showWindow);
  n.show();
  return true;
});

ipcMain.handle('tray:set', (_e, opts) => {
  ensureTray();
  lastTray = opts || {};
  if (opts?.icon) { const img = nativeImage.createFromDataURL(opts.icon); if (!img.isEmpty()) tray.setImage(img.resize({ width: 16, height: 16 })); }
  tray.setToolTip(String(opts?.toolTip || 'AI Usage Meter').slice(0, 120));
  tray.setContextMenu(buildTrayMenu());
  return true;
});

ipcMain.handle('win:show', () => showWindow());
ipcMain.handle('win:hide', () => win?.hide());
ipcMain.handle('win:top', (_e, on) => win?.setAlwaysOnTop(!!on, 'floating'));
ipcMain.handle('win:icon', (_e, dataUrl) => { const img = nativeImage.createFromDataURL(dataUrl); if (!img.isEmpty()) win?.setIcon(img); });

app.on('second-instance', showWindow);
app.on('before-quit', () => { quitting = true; });
app.whenReady().then(() => {
  // First run: start with Windows, minimised to the tray. The tray menu turns this off.
  if (app.isPackaged && !app.getLoginItemSettings().openAtLogin && !process.argv.includes('--no-autostart')) {
    const flag = path.join(app.getPath('userData'), 'autostart-set');
    fs.access(flag).catch(() => { app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] }); return fs.writeFile(flag, '1'); }).catch(() => {});
  }
  createWindow();
  ensureTray();
});
app.on('window-all-closed', () => { /* keep running in the tray */ });
