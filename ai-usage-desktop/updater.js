// Keeps the app up to date from its GitHub releases. A new version downloads in the background and is
// put in place when the person presses "Restart to update", or the next time the app quits.
const { app } = require('electron');
const { autoUpdater } = require('electron-updater');

let state = { status: app.isPackaged ? 'idle' : 'off', version: '', at: 0 }, tell = () => {}, wanted = () => true;
const set = s => { state = { ...state, ...s }; tell(state); };

// The library sends an id made up for each installation with every check. Everyone gets the same blank one instead.
autoUpdater.getOrCreateStagingUserId = async () => '00000000-0000-0000-0000-000000000000';
autoUpdater.logger = null;
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.allowDowngrade = false;
autoUpdater.on('update-available', i => set({ status: 'downloading', version: i.version }));
autoUpdater.on('update-not-available', () => set({ status: 'latest', version: '', at: Date.now() }));
autoUpdater.on('update-downloaded', i => set({ status: 'ready', version: i.version, at: Date.now() }));
autoUpdater.on('error', () => { if (state.status !== 'ready') set({ status: 'failed' }); });

async function check() {
  if (!app.isPackaged || ['checking', 'downloading', 'ready'].includes(state.status)) return;
  set({ status: 'checking' });
  await autoUpdater.checkForUpdates().catch(() => {}); // the error event has already set the state
}
function start(onState, isWanted) {
  tell = onState; wanted = isWanted;
  if (!app.isPackaged) return;
  const auto = () => { if (wanted()) check(); };
  setTimeout(auto, 20e3); setInterval(auto, 6 * 3600e3);
}
module.exports = { start, check, state: () => state, install: () => { if (state.status === 'ready') autoUpdater.quitAndInstall(true, true); } };
