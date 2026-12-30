// Keeps the app up to date from its GitHub releases. A new version downloads in the background and is put in place
// when the person presses "Restart to update" or quits from the tray. It must be signed by the project: see signed.js.
const { app } = require('electron');
const fs = require('fs');
const { autoUpdater } = require('electron-updater');
const { trusted, fingerprint } = require('./signed');

let state = { status: app.isPackaged ? 'idle' : 'off', version: '', at: 0 }, tell = () => {}, wanted = () => true;
let ready = null, busy = false; // ready: { file, sha512, version }
const set = s => { state = { ...state, ...s }; tell(state); };

// The library sends an id made up for each installation with every check. Everyone gets the same blank one instead.
autoUpdater.getOrCreateStagingUserId = async () => '00000000-0000-0000-0000-000000000000';
autoUpdater.logger = null;
autoUpdater.autoDownload = false; // nothing is fetched before its signature has been checked
autoUpdater.autoInstallOnAppQuit = false; // install() below is the only way in
autoUpdater.allowDowngrade = false;
autoUpdater.disableWebInstaller = true;
autoUpdater.on('error', () => {}); // check() deals with these

// A bad file is removed, or the library would offer the same one again.
const drop = file => { try { fs.rmSync(file, { force: true }); } catch { /* in use: it is checked again anyway */ } };

async function check() {
  if (!app.isPackaged || busy) return;
  busy = true;
  if (!ready) set({ status: 'checking' });
  try {
    const r = await autoUpdater.checkForUpdates(), info = r?.updateInfo;
    // Also when a version that was waiting here has since been withdrawn.
    if (!r?.isUpdateAvailable) { ready = null; set({ status: 'latest', version: '', at: Date.now() }); return; }
    const sha512 = trusted(info);
    if (ready?.sha512 === sha512) return;
    ready = null; set({ status: 'downloading', version: info.version });
    const [file] = await autoUpdater.downloadUpdate();
    if (fingerprint(file) !== sha512) { drop(file); throw new Error('The download is not what was signed'); }
    ready = { file, sha512, version: info.version };
    set({ status: 'ready', version: info.version, at: Date.now() });
  } catch { if (!ready) set({ status: 'failed' }); } finally { busy = false; }
}
// Checked once more at the last moment, in case the file was swapped while it waited.
function install(reopen) {
  if (!ready) return false;
  try { if (autoUpdater.installerPath !== ready.file || fingerprint(ready.file) !== ready.sha512) throw new Error('Changed'); } catch { drop(ready.file); ready = null; set({ status: 'failed' }); return false; }
  autoUpdater.quitAndInstall(true, !!reopen);
  return true;
}
function start(onState, isWanted) {
  tell = onState; wanted = isWanted;
  if (!app.isPackaged) return;
  const auto = () => { if (wanted()) check(); };
  setTimeout(auto, 20e3); setInterval(auto, 6 * 3600e3);
}
module.exports = { start, check, install, state: () => state };
