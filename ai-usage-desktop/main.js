// AI Usage Meter: Electron shell. Tray icon, notifications, local file reads and API calls.
const { app, BrowserWindow, Tray, Menu, Notification, nativeImage, ipcMain, shell, screen, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const os = require('os');
const { readClaude, readChatGPT, signIn } = require('./limits');
const { pinToDesktop, keepBehind } = require('./desktop-pin');

if (!app.requestSingleInstanceLock()) { app.quit(); return; }
app.setAppUserModelId('local.aiusage.meter'); // Windows needs this for notifications

const HOME = os.homedir();
const ALLOWED_DIRS = [path.join(HOME, '.claude'), path.join(HOME, '.ai-usage-widget')];
const ALLOWED_HOSTS = ['api.anthropic.com', 'api.openai.com'];
const ICON = path.join(__dirname, 'build', 'icon.png');
// Windows only reports the startup entry when asked with the same path and args it was saved with.
const LOGIN = { path: process.execPath, args: ['--hidden'] };
const autostartOff = () => path.join(app.getPath('userData'), 'autostart-off');
let widget = null, widgetCfg = { on: true }, snapshot = null;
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

// ---------- desktop widget ----------
const WIDGET_W = 290;
const widgetFile = () => path.join(app.getPath('userData'), 'widget.json');
const saveWidget = () => fs.writeFile(widgetFile(), JSON.stringify(widgetCfg)).catch(e => console.error(e));

// The saved spot if it is still on a screen, otherwise the top right of the main one.
function widgetSpot(h) {
  const { x, y } = widgetCfg;
  const seen = Number.isFinite(x) && Number.isFinite(y) && screen.getAllDisplays().some(({ workArea: a }) =>
    x + WIDGET_W > a.x + 40 && x < a.x + a.width - 40 && y >= a.y - 10 && y < a.y + a.height - 40);
  if (seen) return { x, y, width: WIDGET_W, height: h };
  const a = screen.getPrimaryDisplay().workArea;
  return { x: a.x + a.width - WIDGET_W - 24, y: a.y + 24, width: WIDGET_W, height: h };
}

function createWidget() {
  if (widget || !widgetCfg.on) return;
  const w = widget = new BrowserWindow({
    ...widgetSpot(300), show: false, frame: false, transparent: true, hasShadow: false, resizable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, focusable: false,
    title: 'AI usage widget', icon: ICON, ...(process.platform === 'win32' ? {} : { type: 'desktop' }),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  w.loadFile(path.join(__dirname, 'widget.html'));
  w.once('ready-to-show', () => { if (w.isDestroyed()) return; w.showInactive(); pinToDesktop(w); });
  w.webContents.on('did-finish-load', () => { if (snapshot) w.webContents.send('snapshot', snapshot); });
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.on('system-context-menu', e => e.preventDefault());
  w.on('moved', () => { const b = w.getBounds(); widgetCfg.x = b.x; widgetCfg.y = b.y; saveWidget(); pinToDesktop(w); });
  // Windows closes it with the desktop when Explorer restarts, so bring it back.
  w.on('closed', () => { if (widget === w) widget = null; if (!quitting && widgetCfg.on) setTimeout(createWidget, 4000); });
}

function setWidget(on) {
  widgetCfg.on = on; saveWidget();
  if (on) createWidget(); else widget?.destroy();
  tray?.setContextMenu(buildTrayMenu());
}

ipcMain.handle('snapshot', (_e, s) => { snapshot = s; if (widget && !widget.isDestroyed()) widget.webContents.send('snapshot', s); });
ipcMain.handle('refresh', () => win?.webContents.send('refresh'));
ipcMain.handle('widget:size', (e, h) => {
  if (!widget || e.sender !== widget.webContents || !(h > 40 && h < 1200)) return;
  if (widget.getBounds().height !== h) { widget.setBounds(widgetSpot(h)); pinToDesktop(widget); }
});

function showWindow() { if (!win) return; win.show(); win.focus(); }

async function setAutostart(on) {
  app.setLoginItemSettings({ ...LOGIN, openAtLogin: on });
  try { if (on) await fs.rm(autostartOff(), { force: true }); else await fs.writeFile(autostartOff(), '1'); } catch (e) { console.error(e); }
}

// On by default; repairs a missing entry unless the user turned it off in the tray menu.
async function ensureAutostart() {
  if (!app.isPackaged || process.argv.includes('--no-autostart')) return;
  if (app.getLoginItemSettings(LOGIN).openAtLogin) return;
  const off = await fs.access(autostartOff()).then(() => true, () => false);
  if (!off) await setAutostart(true);
}

function buildTrayMenu() {
  const items = (lastTray?.menu || []).map(m => m.type === 'separator' ? { type: 'separator' } : {
    label: String(m.label || ''), enabled: m.enabled !== false,
    click: () => win?.webContents.send('tray-click', m.id),
  });
  const login = app.getLoginItemSettings(LOGIN).openAtLogin;
  return Menu.buildFromTemplate([
    ...items,
    { type: 'separator' },
    { label: 'Open full meter', click: showWindow },
    { label: 'Desktop widget', type: 'checkbox', checked: widgetCfg.on, click: mi => setWidget(mi.checked) },
    { label: 'Start with Windows', type: 'checkbox', checked: login,
      click: mi => setAutostart(mi.checked) },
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

// ---------- plan limits ----------
const READERS = { claude: readClaude, chatgpt: readChatGPT };
const GET_TOOL = { claude: 'https://code.claude.com/docs/en/setup', chatgpt: 'https://developers.openai.com/codex/cli' };
ipcMain.handle('limits', async (_e, service) => {
  // Errors go back as data: Electron prefixes rejected calls with internal text.
  try { return await READERS[service](app.getPath('userData')); } catch (e) { return { error: e.message, code: e.code || 'failed' }; }
});
ipcMain.handle('limits:signin', (_e, service) => { try { signIn(service); return {}; } catch (e) { return { error: e.message }; } });
ipcMain.handle('limits:get', (_e, service) => { if (GET_TOOL[service]) shell.openExternal(GET_TOOL[service]); });

// Claude Code log files changed since a given time, listed in one go.
ipcMain.handle('logs:list', async (_e, since) => {
  const root = path.join(HOME, '.claude', 'projects'), out = [];
  const names = await fs.readdir(root, { recursive: true }).catch(() => []);
  await Promise.all(names.filter(n => n.endsWith('.jsonl')).map(async n => {
    const p = path.join(root, n), s = await fs.stat(p).catch(() => null);
    if (s?.isFile() && s.mtimeMs >= since) out.push([p, s.mtimeMs]);
  }));
  return out;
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
app.whenReady().then(async () => {
  await ensureAutostart();
  try { widgetCfg = { ...widgetCfg, ...JSON.parse(await fs.readFile(widgetFile(), 'utf8')) }; } catch { /* first run */ }
  createWindow();
  ensureTray();
  createWidget();
  // Restoring windows after "Show desktop" can slip one behind the widget.
  setInterval(() => { if (widget) keepBehind(widget); }, 3000);
  for (const ev of ['resume', 'unlock-screen']) powerMonitor.on(ev, () => win?.webContents.send('refresh'));
  const refit = () => { if (widget) { widget.setBounds(widgetSpot(widget.getBounds().height)); pinToDesktop(widget); } };
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, refit);
});
app.on('window-all-closed', () => { /* keep running in the tray */ });
