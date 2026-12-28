// Wedgetail: Electron shell. Tray icon, notifications, local file reads and API calls.
const { app, BrowserWindow, Tray, Menu, Notification, nativeImage, ipcMain, shell, screen, powerMonitor, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const os = require('os');
const { SERVICES, signIn } = require('./limits');
const { pinToDesktop, keepBehind } = require('./desktop-pin');
const { glass } = require('./glass');

if (!app.requestSingleInstanceLock()) { app.quit(); return; }
// The id and the settings folder keep the app's first name, so updates replace it and settings carry over.
app.setAppUserModelId('local.aiusage.meter'); // Windows needs this for notifications

const NAME = 'Wedgetail AI usage tracker';
const HOME = os.homedir();
const ALLOWED_DIRS = [path.join(HOME, '.claude'), path.join(HOME, '.ai-usage-widget')];
const ALLOWED_HOSTS = ['api.anthropic.com', 'api.openai.com', 'openrouter.ai'];
const ICON = path.join(__dirname, 'build', 'icon.png');
// Windows only reports the startup entry when asked with the same path and args it was saved with.
const LOGIN = { path: process.execPath, args: ['--hidden'] };
const autostartOff = () => path.join(app.getPath('userData'), 'autostart-off');
// on: shown on the desktop, top: floats above other windows, x and y: where it was dragged to.
let view = { on: true, top: false, theme: 'system' };
let win = null, tray = null, quitting = false, lastTray = null;

// Only let the page touch Claude Code's logs and the app's own config folder.
function safePath(p) {
  if (p.startsWith('~/')) p = path.join(HOME, p.slice(2));
  p = path.resolve(p);
  if (!ALLOWED_DIRS.some(d => p === d || p.startsWith(d + path.sep))) throw new Error('EPERM: path not allowed');
  return p;
}

// ---------- the window ----------
// There is one. It sits on the desktop behind everything else, comes forward when clicked or opened
// from the tray, and drops back once another window is in use, unless it is set to float on top.
const WIDTH = 340;
const viewFile = () => path.join(app.getPath('userData'), 'widget.json');
const saveView = () => fs.writeFile(viewFile(), JSON.stringify(view)).catch(e => console.error(e));

// The saved spot if it is still on a screen, otherwise the top right of the main one. Tall pages move up to fit.
function spot(h) {
  const { x, y } = view;
  const on = Number.isFinite(x) && Number.isFinite(y) && screen.getAllDisplays().map(d => d.workArea).find(a =>
    x + WIDTH > a.x + 40 && x < a.x + a.width - 40 && y >= a.y - 10 && y < a.y + a.height - 40);
  const a = on || screen.getPrimaryDisplay().workArea;
  h = Math.min(h, a.height - 16);
  const top = on ? y : a.y + 24;
  return { x: on ? x : a.x + a.width - WIDTH - 24, y: Math.max(a.y, Math.min(top, a.y + a.height - h - 8)), width: WIDTH, height: h };
}

function createWindow() {
  const w = win = new BrowserWindow({
    ...spot(420), show: false, frame: false, transparent: true, hasShadow: true, resizable: false, minimizable: false,
    maximizable: false, fullscreenable: false, skipTaskbar: true, title: NAME, icon: ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  glass(w);
  w.loadFile(path.join(__dirname, 'index.html'));
  w.once('ready-to-show', () => {
    if (w.isDestroyed()) return;
    if (!process.argv.includes('--hidden')) return showWindow();
    if (view.on) { w.showInactive(); pinToDesktop(w); applyTop(); }
  });
  w.on('blur', () => setTimeout(settle, 120));
  w.on('moved', () => { const b = w.getBounds(); view.x = b.x; view.y = b.y; saveView(); });
  w.on('close', e => { if (!quitting) { e.preventDefault(); hideWindow(); } });
  // Windows closes it with the desktop when Explorer restarts, so bring it back.
  w.on('closed', () => { if (win === w) win = null; if (!quitting) setTimeout(() => { if (!win) createWindow(); }, 4000); });
  w.on('system-context-menu', e => e.preventDefault());
  w.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { e.preventDefault(); if (url.startsWith('https://')) shell.openExternal(url); });
}

const settle = () => { if (win && win.isVisible() && !win.isFocused() && !view.top) keepBehind(win); };
function applyTop() { win?.setAlwaysOnTop(!!view.top, 'floating'); }
function showWindow() {
  if (!win) return;
  win.show(); pinToDesktop(win); applyTop(); win.moveTop(); win.focus();
  if (!view.on) { view.on = true; saveView(); tray?.setContextMenu(buildTrayMenu()); }
}
function hideWindow() {
  win?.hide(); view.on = false; saveView(); tray?.setContextMenu(buildTrayMenu());
}
ipcMain.handle('refresh', () => win?.webContents.send('refresh'));
ipcMain.handle('win:size', (_e, h) => {
  if (!win || !(h > 40 && h < 4000)) return;
  const b = spot(Math.ceil(h)), now = win.getBounds();
  if (now.height !== b.height || now.y !== b.y) win.setBounds(b);
});

const THEMES = { system: 'Match Windows', light: 'Light', dark: 'Dark' };
function setTheme(t) {
  if (!Object.hasOwn(THEMES, t)) return;
  view.theme = t; saveView();
  nativeTheme.themeSource = t; // both pages and the glass follow this
  win?.webContents.send('theme', t);
  tray?.setContextMenu(buildTrayMenu());
}
ipcMain.handle('theme:get', () => view.theme);
ipcMain.handle('theme:set', (_e, t) => setTheme(t));

// Earlier versions had other names and kept their window settings under those.
async function moveOldSettings() {
  const now = app.getPath('userData'), data = app.getPath('appData');
  if (!app.isPackaged || now !== path.join(data, NAME)) return;
  for (const old of ['Wedgetail', 'AI Usage Meter']) for (const f of ['widget.json', 'autostart-off']) {
    const there = await fs.access(path.join(now, f)).then(() => true, () => false);
    if (!there) await fs.rename(path.join(data, old, f), path.join(now, f)).catch(() => {});
  }
}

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
    { label: 'Show on the desktop', type: 'checkbox', checked: view.on, click: mi => (mi.checked ? showWindow() : hideWindow()) },
    { label: 'Colours', submenu: Object.entries(THEMES).map(([t, label]) => ({ label, type: 'radio', checked: view.theme === t, click: () => setTheme(t) })) },
    { label: 'Start with Windows', type: 'checkbox', checked: login,
      click: mi => setAutostart(mi.checked) },
    { label: 'Version ' + app.getVersion(), enabled: false },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]);
}

function ensureTray() {
  if (tray) return;
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip(NAME);
  tray.on('click', showWindow);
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
const GET = Object.fromEntries(Object.entries(SERVICES).map(([k, v]) => [k, v.get]));
ipcMain.handle('limits:found', () => Object.fromEntries(Object.entries(SERVICES).map(([k, v]) => [k, !!v.find()])));
ipcMain.handle('limits', async (_e, service) => {
  // Errors go back as data: Electron prefixes rejected calls with internal text.
  try { return await SERVICES[service].read(app.getPath('userData')); } catch (e) { return { error: e.message, code: e.code || 'failed' }; }
});
ipcMain.handle('limits:signin', (_e, service) => { try { signIn(service); return {}; } catch (e) { return { error: e.message }; } });
ipcMain.handle('limits:get', (_e, service) => { if (GET[service]) shell.openExternal(GET[service]); });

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
  const n = new Notification({ title: NAME, body: String(body).slice(0, 300), icon: ICON });
  n.on('click', showWindow);
  n.show();
  return true;
});

ipcMain.handle('tray:set', (_e, opts) => {
  ensureTray();
  lastTray = opts || {};
  if (opts?.icon) { const img = nativeImage.createFromDataURL(opts.icon); if (!img.isEmpty()) tray.setImage(img.resize({ width: 16, height: 16 })); }
  tray.setToolTip(String(opts?.toolTip || NAME).slice(0, 120));
  tray.setContextMenu(buildTrayMenu());
  return true;
});

ipcMain.handle('win:hide', hideWindow);
ipcMain.handle('win:back', () => { if (view.top) setTop(false); win?.blur(); if (win) pinToDesktop(win); });
function setTop(on) { view.top = !!on; saveView(); applyTop(); win?.webContents.send('top', view.top); }
ipcMain.handle('win:top', (_e, on) => setTop(on));
ipcMain.handle('win:istop', () => !!view.top);

app.on('second-instance', showWindow);
app.on('before-quit', () => { quitting = true; });
app.whenReady().then(async () => {
  await moveOldSettings();
  await ensureAutostart();
  try { view = { ...view, ...JSON.parse(await fs.readFile(viewFile(), 'utf8')) }; } catch { /* first run */ }
  if (!Object.hasOwn(THEMES, view.theme)) view.theme = 'system';
  nativeTheme.themeSource = view.theme;
  createWindow();
  ensureTray();
  // Restoring windows after "Show desktop" can slip one behind it.
  setInterval(settle, 3000);
  for (const ev of ['resume', 'unlock-screen']) powerMonitor.on(ev, () => win?.webContents.send('refresh'));
  const refit = () => { if (win) { win.setBounds(spot(win.getBounds().height)); settle(); } };
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, refit);
});
app.on('window-all-closed', () => { /* keep running in the tray */ });
