// Wedgetail: Electron shell. Tray icon, notifications, local file reads and API calls.
const { app, BrowserWindow, Tray, Menu, Notification, nativeImage, ipcMain, shell, screen, powerMonitor, nativeTheme, session } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const os = require('os');
const { pathToFileURL } = require('url');
const { SERVICES, signIn, sane } = require('./limits');
const updater = require('./updater');
const { readUsage } = require('./usage');
const { pinToDesktop, keepBehind, dragAtOnce } = require('./desktop-pin');
const { glass } = require('./glass');
const files = require('./files');

// The folder keeps the name it had before 1.8: it holds what Windows needs to unlock the saved API keys.
const DATA = 'Wedgetail AI usage tracker';
if (app.isPackaged) app.setPath('userData', path.join(app.getPath('appData'), DATA));
app.enableSandbox(); // for every page, whatever its own settings say
if (!app.requestSingleInstanceLock()) { app.quit(); return; }
// The id and the settings folder keep the app's first name, so updates replace it and settings carry over.
app.setAppUserModelId('local.aiusage.meter'); // Windows needs this for notifications

const NAME = 'Wedgetail AI';
const VERSION = require('./package.json').version.replace(/\.0$/, ''); // 0.5.0 is shown as 0.5
const TITLE = `${NAME} BETA ${VERSION}`;
const HOME = os.homedir();
const OWN = path.join(HOME, '.ai-usage-widget'); // settings
const keys = require('./keys')(OWN);
const ICON = path.join(__dirname, 'build', 'icon.png');
// Windows only reports the startup entry when asked with the same path and args it was saved with.
const LOGIN = { path: process.execPath, args: ['--hidden'] };
const autostartOff = () => path.join(app.getPath('userData'), 'autostart-off');
// on: shown on the desktop, top: floats above other windows, x and y: where it was dragged to.
// updates: whether new versions download by themselves.
let view = { on: true, top: false, theme: 'system', updates: true };
let win = null, tray = null, quitting = false, lastTray = null;

// The page may only call these, only from the app's own window, and only opens links to these sites.
const LINKS = ['claude.ai', 'chatgpt.com', 'openrouter.ai', 'console.anthropic.com', 'platform.openai.com', 'platform.claude.com', 'aistudio.google.com', 'console.cloud.google.com', 'github.com', 'wedgetailai.app', 'ko-fi.com'];
const HERE = pathToFileURL(__dirname + path.sep).href;
const ownFile = url => /^data:/.test(url) || (!app.isPackaged && /^devtools:/.test(url)) || new URL(url).href.toLowerCase().startsWith(HERE.toLowerCase());
function openLink(url) { try { const u = new URL(url); if (u.protocol === 'https:' && LINKS.includes(u.hostname)) shell.openExternal(u.href); } catch { /* not a link */ } }
const handle = (channel, f) => ipcMain.handle(channel, (e, ...a) => {
  if (!win || e.senderFrame !== win.webContents.mainFrame) throw new Error('Not allowed');
  return f(e, ...a);
});

// ---------- the window ----------
// There is one. It sits on the desktop behind everything else, comes forward when clicked or opened
// from the tray, and drops back once another window is in use, unless it is set to float on top.
const WIDTH = 420;
const viewFile = () => path.join(app.getPath('userData'), 'widget.json');
const saveView = () => files.write(viewFile(), JSON.stringify(view)).catch(e => console.error(e));

// The saved spot, moved fully onto the screen that holds most of it. If that screen is gone, the top right of
// the main one. Tall pages move up to fit.
const within = (v, low, high) => Math.max(low, Math.min(v, high));
function spot(h) {
  const { x, y } = view;
  const over = d => { const a = d.workArea; return Math.max(0, Math.min(x + WIDTH, a.x + a.width) - Math.max(x, a.x)) * Math.max(0, Math.min(y + h, a.y + a.height) - Math.max(y, a.y)); };
  const best = Number.isFinite(x) && Number.isFinite(y) ? screen.getAllDisplays().sort((p, q) => over(q) - over(p))[0] : null;
  const on = best && over(best) > 0, a = (on ? best : screen.getPrimaryDisplay()).workArea;
  h = Math.min(h, a.height - 16);
  return { x: on ? within(x, a.x, a.x + a.width - WIDTH) : a.x + a.width - WIDTH - 24, y: within(on ? y : a.y + 24, a.y, a.y + a.height - h - 8), width: WIDTH, height: h };
}

// While it is being dragged nothing else may move or resize it: doing so pulled it back to where the drag began,
// which showed as flashing. The page's latest height is kept and used once it is dropped.
let dragging = false, tall = 420;
function place() {
  if (!win || dragging) return;
  const b = spot(tall), now = win.getBounds();
  // One pixel over is rounding on a scaled screen. One pixel short would bring up a scrollbar.
  if (Object.keys(b).some(k => Math.abs(now[k] - b[k]) > 1) || now.height < b.height) win.setBounds(b);
}
function dragStart() { dragging = true; win?.webContents.send('dragging', true); }
function dragEnd() {
  if (!win) return;
  const b = win.getBounds();
  dragging = false; view.x = b.x; view.y = b.y; place();
  const now = win.getBounds(); view.x = now.x; view.y = now.y; saveView();
  win.webContents.send('dragging', false);
}
function toCorner() { delete view.x; delete view.y; place(); saveView(); showWindow(); }

function createWindow() {
  const w = win = new BrowserWindow({
    ...spot(420), show: false, frame: false, transparent: true, hasShadow: true, resizable: false, minimizable: false,
    maximizable: false, fullscreenable: false, skipTaskbar: true, title: TITLE, icon: ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false, spellcheck: false, devTools: !app.isPackaged },
  });
  glass(w);
  w.loadFile(path.join(__dirname, 'index.html'));
  w.once('ready-to-show', () => {
    if (w.isDestroyed()) return;
    if (!process.argv.includes('--hidden')) return showWindow();
    if (view.on) { w.showInactive(); pinToDesktop(w); applyTop(); }
  });
  w.on('blur', () => setTimeout(settle, 120));
  if (process.platform === 'win32') { // the start and end of a drag
    w.hookWindowMessage(0x0231, dragStart); w.hookWindowMessage(0x0232, dragEnd); dragAtOnce(w);
  } else { w.on('will-move', dragStart); w.on('moved', dragEnd); }
  w.on('close', e => { if (!quitting) { e.preventDefault(); hideWindow(); } });
  // Windows closes it with the desktop when Explorer restarts, so bring it back.
  w.on('closed', () => { if (win === w) win = null; dragging = false; if (!quitting) setTimeout(() => { if (!win) createWindow(); }, 4000); });
  w.on('system-context-menu', e => e.preventDefault());
  w.webContents.setWindowOpenHandler(({ url }) => { openLink(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { e.preventDefault(); openLink(url); });
}

const settle = () => { if (win && !dragging && win.isVisible() && !win.isFocused() && !view.top) keepBehind(win); };
function applyTop() { win?.setAlwaysOnTop(!!view.top, 'floating'); }
function showWindow() {
  if (!win) return;
  win.show(); pinToDesktop(win); applyTop(); win.moveTop(); win.focus();
  if (!view.on) { view.on = true; saveView(); tray?.setContextMenu(buildTrayMenu()); }
}
function hideWindow() {
  win?.hide(); view.on = false; saveView(); tray?.setContextMenu(buildTrayMenu());
}
handle('refresh', () => win?.webContents.send('refresh'));
handle('win:size', (_e, h) => {
  if (!win || !(h > 40 && h < 4000)) return;
  tall = Math.ceil(h); place();
});

const THEMES = { system: 'Match Windows', light: 'Light', dark: 'Dark' };
function setTheme(t) {
  if (!Object.hasOwn(THEMES, t)) return;
  view.theme = t; saveView();
  nativeTheme.themeSource = t; // both pages and the glass follow this
  win?.webContents.send('theme', t);
  tray?.setContextMenu(buildTrayMenu());
}
handle('theme:get', () => view.theme);
handle('theme:set', (_e, t) => setTheme(t));

// Earlier versions had other names and kept their window settings under those.
async function moveOldSettings() {
  const now = app.getPath('userData'), data = app.getPath('appData');
  if (!app.isPackaged || now !== path.join(data, DATA)) return;
  for (const old of ['Wedgetail']) for (const f of ['widget.json', 'autostart-off']) {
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

// ---------- updates ----------
let updateSaid = '';
function onUpdate(s) {
  win?.webContents.send('update', s);
  tray?.setContextMenu(buildTrayMenu());
  if (s.status === 'ready' && updateSaid !== s.version) { updateSaid = s.version; notify(`Version ${s.version} is ready. Open Wedgetail AI and press Restart to update.`); }
}
function installUpdate(reopen = true) { quitting = true; const going = updater.install(reopen); if (!going) quitting = false; return going; }
handle('update:get', () => ({ ...updater.state(), auto: view.updates !== false, current: VERSION }));
handle('update:check', () => updater.check());
handle('update:install', () => { if (updater.state().status === 'ready') installUpdate(); });
handle('update:auto', (_e, on) => { view.updates = !!on; saveView(); if (on) updater.check(); });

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
    { label: 'Move to the top right corner', click: toCorner },
    { label: 'Colours', submenu: Object.entries(THEMES).map(([t, label]) => ({ label, type: 'radio', checked: view.theme === t, click: () => setTheme(t) })) },
    { label: 'Start with Windows', type: 'checkbox', checked: login,
      click: mi => setAutostart(mi.checked) },
    { label: TITLE, enabled: false },
    ...(updater.state().status === 'ready' ? [{ label: `Restart to update to ${updater.state().version}`, click: () => installUpdate() }] : []),
    { label: 'Quit', click: () => { if (view.updates === false || !installUpdate(false)) { quitting = true; app.quit(); } } },
  ]);
}

function ensureTray() {
  if (tray) return;
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip(TITLE);
  tray.on('click', showWindow);
  tray.setContextMenu(buildTrayMenu());
}

// Three small files are all the page can read or write.
const store = n => { if (!['config', 'log', 'history'].includes(n)) throw new Error('Not allowed'); return path.join(OWN, n + '.json'); };
handle('store:get', async (_e, n) => files.readJSON(store(n)));
handle('store:set', async (_e, n, o) => files.write(store(n), JSON.stringify(o, null, 1)));
handle('key:has', () => keys.has());
handle('key:set', (_e, k, v) => keys.set(k, v));
handle('key:get-json', (_e, k, query) => keys.get(k, query));

// ---------- plan limits ----------
const GET = Object.fromEntries(Object.entries(SERVICES).map(([k, v]) => [k, v.get]));
handle('limits:found', () => Object.fromEntries(Object.entries(SERVICES).map(([k, v]) => [k, !!v.find()])));
handle('limits', async (_e, service, project) => {
  // Errors go back as data: Electron prefixes rejected calls with internal text.
  try { return sane(await SERVICES[service].read(app.getPath('userData'), String(project || ''))); } catch (e) { return { error: e.message, code: e.code || 'failed', projects: e.projects, project: e.project }; }
});
handle('limits:signin', (_e, service) => { try { signIn(service); return {}; } catch (e) { return { error: e.message }; } });
handle('limits:get', (_e, service) => { if (GET[service]) shell.openExternal(GET[service]); });

// Token counts from Claude Code's logs.
handle('usage', (_e, since) => readUsage(path.join(HOME, '.claude', 'projects'), Math.max(+since || 0, Date.now() - 40 * 864e5)));

// Claude Code keeps one small file per open session, with its name and whether it is working.
// Only those facts are passed on, and only .json files are opened: the .key files beside them are private.
async function readSessions() {
  const dir = path.join(HOME, '.claude', 'sessions'), names = await fs.readdir(dir).catch(() => []);
  const all = await Promise.all(names.filter(n => /^\d+\.json$/.test(n)).map(async n => {
    try {
      const s = JSON.parse(await fs.readFile(path.join(dir, n), 'utf8'));
      if (!s.sessionId || s.spare || path.resolve(s.cwd || '') === app.getPath('userData')) return null; // the last is this app's own usage check
      try { process.kill(s.pid, 0); } catch (e) { if (e.code !== 'EPERM') return null; } // left behind by a crash
      return { id: s.sessionId, name: String(s.name || path.basename(s.cwd || '') || 'Session').slice(0, 120), status: String(s.status || ''), since: s.statusUpdatedAt || s.startedAt || 0 };
    } catch { return null; } // being rewritten just now
  }));
  return all.filter(Boolean).sort((a, b) => a.id < b.id ? -1 : 1);
}
let sessions = [], sessionsKey = '';
async function watchSessions() {
  const now = await readSessions(), key = JSON.stringify(now);
  if (key !== sessionsKey) { sessionsKey = key; sessions = now; win?.webContents.send('sessions', now); }
}
handle('sessions', () => sessions);

handle('notify', (_e, body) => notify(body));
function notify(body) {
  if (!Notification.isSupported()) return false;
  const n = new Notification({ title: NAME, body: String(body).slice(0, 300), icon: ICON });
  n.on('click', showWindow);
  n.show();
  return true;
}

handle('tray:set', (_e, opts) => {
  ensureTray();
  lastTray = opts || {};
  if (opts?.icon) { const img = nativeImage.createFromDataURL(opts.icon); if (!img.isEmpty()) tray.setImage(img.resize({ width: 16, height: 16 })); }
  tray.setToolTip(String(opts?.toolTip || NAME).slice(0, 120));
  tray.setContextMenu(buildTrayMenu());
  return true;
});

handle('startup:get', () => ({ on: app.getLoginItemSettings(LOGIN).openAtLogin, can: app.isPackaged }));
handle('startup:set', async (_e, on) => { if (app.isPackaged) await setAutostart(!!on); tray?.setContextMenu(buildTrayMenu()); });
handle('win:hide', hideWindow);
handle('win:back', () => { if (view.top) setTop(false); win?.blur(); if (win) pinToDesktop(win); });
function setTop(on) { view.top = !!on; saveView(); applyTop(); win?.webContents.send('top', view.top); }
handle('win:top', (_e, on) => setTop(on));
handle('win:istop', () => !!view.top);

app.on('second-instance', showWindow);
app.on('before-quit', () => { quitting = true; });
app.whenReady().then(async () => {
  // The page has no business on the network or with the camera, microphone and so on: everything it needs is on disk.
  session.defaultSession.setPermissionRequestHandler((_w, _p, answer) => answer(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest((d, go) => go({ cancel: !ownFile(d.url) }));
  Menu.setApplicationMenu(null); // the built-in one has shortcuts that reload the page or open developer tools
  await moveOldSettings();
  await keys.move().catch(e => console.error(e));
  await ensureAutostart();
  view = { ...view, ...await files.readJSON(viewFile()).catch(() => null) };
  if (!Object.hasOwn(THEMES, view.theme)) view.theme = 'system';
  nativeTheme.themeSource = view.theme;
  createWindow();
  ensureTray();
  // Restoring windows after "Show desktop" can slip one behind it.
  setInterval(settle, 3000);
  updater.start(onUpdate, () => view.updates !== false);
  watchSessions(); setInterval(watchSessions, 2000);
  for (const ev of ['resume', 'unlock-screen']) powerMonitor.on(ev, () => win?.webContents.send('refresh'));
  const refit = () => { place(); settle(); };
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, refit);
});
app.on('window-all-closed', () => { /* keep running in the tray */ });
