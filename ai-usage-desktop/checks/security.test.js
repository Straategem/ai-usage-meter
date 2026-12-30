// The protections that must never quietly disappear.
const test = require('node:test'), a = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os');
const { talk, ask, onPath } = require('../limits'), { readUsage } = require('../usage');
const here = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(here, f), 'utf8'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wedgetail-sec-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
const flood = "const b='x'.repeat(1<<20);const go=()=>{while(process.stdout.write(b));process.stdout.once('drain',go)};go()";

test('A tool that never stops talking is cut off', async () => {
  await a.rejects(ask(process.execPath, ['-e', flood], { cwd: tmp, timeout: 20000 }), /far too much/);
  await a.rejects(talk(process.execPath, ['-e', flood], { cwd: tmp, env: process.env, first: {}, onMessage() {}, timeout: 20000 }), /far too much/);
  await a.rejects(talk(process.execPath, ['-e', "process.stdout.write('Content-Length: 9999999999\\r\\n\\r\\n');" + flood], { cwd: tmp, env: process.env, first: {}, onMessage() {}, framed: true, timeout: 20000 }), /far too much/);
});
test('Programs are only started from full paths', () => {
  const name = 'wedgetail-planted', ext = process.platform === 'win32' ? '.exe' : '', was = process.env.PATH, cwd = process.cwd();
  fs.writeFileSync(path.join(tmp, name + ext), '');
  try {
    process.chdir(tmp);
    process.env.PATH = ['.', ''].join(path.delimiter); a.equal(onPath(name), null);
    process.env.PATH = tmp; a.equal(onPath(name), path.join(tmp, name + ext));
  } finally { process.env.PATH = was; process.chdir(cwd); }
});
test('Links in the log folder are not followed', async t => {
  const logs = path.join(tmp, 'logs'), line = id => JSON.stringify({ timestamp: new Date().toISOString(), message: { id, usage: { input_tokens: 1 } } }) + '\n';
  fs.mkdirSync(logs); fs.writeFileSync(path.join(tmp, 'outside.jsonl'), line('outside')); fs.writeFileSync(path.join(logs, 'inside.jsonl'), line('inside'));
  try { fs.symlinkSync(path.join(tmp, 'outside.jsonl'), path.join(logs, 'link.jsonl')); } catch { return t.skip('This computer does not allow links to be made'); }
  a.deepEqual((await readUsage(logs, 0)).map(x => x.id), ['inside']);
});
test('The window stays locked down', () => {
  const main = read('main.js'), page = read('index.html'), pack = JSON.parse(read('package.json')).build;
  for (const s of ['contextIsolation: true', 'nodeIntegration: false', 'sandbox: true', 'app.enableSandbox()', 'devTools: !app.isPackaged', 'setPermissionRequestHandler', 'setPermissionCheckHandler', '!ownFile(d.url)']) a.ok(main.includes(s), s);
  a.ok(!/ipcMain\.(on|handle)\((?!channel)/.test(main), 'every request goes through the check on who is asking');
  const csp = /Content-Security-Policy" content="([^"]*)"/.exec(page)[1];
  a.match(csp, /default-src 'none'/); a.match(csp, /script-src 'self';/); a.ok(!/https?:|unsafe-eval/.test(csp));
  a.ok(!/<script(?![^>]*src="app\.js")|\son\w+=/.test(page), 'no script written into the page');
  a.deepEqual([pack.electronFuses.runAsNode, pack.electronFuses.enableNodeOptionsEnvironmentVariable, pack.electronFuses.enableNodeCliInspectArguments, pack.electronFuses.enableEmbeddedAsarIntegrityValidation, pack.electronFuses.onlyLoadAppFromAsar], [false, false, false, true, true]);
});
test('Only updates signed by the project are trusted', () => {
  const crypto = require('crypto'), { trusted, message, fingerprint, PUBLIC } = require('../signed');
  const mine = crypto.generateKeyPairSync('ed25519'), other = crypto.generateKeyPairSync('ed25519'), pub = mine.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const file = path.join(tmp, 'setup.exe'); fs.writeFileSync(file, 'an installer'); const sha512 = fingerprint(file);
  const make = (key, version = '1.2.3') => ({ version, files: [{ url: 'Setup-1.2.3.exe', sha512, size: 12 }], signature: crypto.sign(null, message(version, sha512), key).toString('base64') });
  const good = make(mine.privateKey);
  a.equal(trusted(good, pub), sha512);
  const no = (x, why) => a.throws(() => trusted(x, pub), undefined, why);
  no(make(other.privateKey), 'another key'); no({ ...good, signature: undefined }, 'no signature'); no({ ...good, signature: '' }, 'empty signature');
  no({ ...good, version: '9.9.9' }, 'an old installer passed off as a new version');
  no({ ...good, files: [{ ...good.files[0], sha512: crypto.createHash('sha512').update('another').digest('base64') }] }, 'another file');
  no({ ...good, packages: { x64: {} } }, 'an extra package'); no({ ...good, files: [...good.files, good.files[0]] }, 'a second file');
  no({ ...good, files: [{ ...good.files[0], sha2: 'x' }] }, 'a second fingerprint'); no({ ...good, files: [{ ...good.files[0], isAdminRightsRequired: true }] }, 'administrator rights');
  no({ ...good, files: [{ ...good.files[0], url: '../x.exe' }] }, 'a path'); no(null); no({});
  a.throws(() => trusted(good), undefined, "the app's own key refuses a stranger's"); a.equal(Buffer.from(PUBLIC, 'base64').length, 44);
  const up = read('updater.js'); for (const s of ['autoDownload = false', 'autoInstallOnAppQuit = false', 'trusted(info)', 'fingerprint(ready.file) !== ready.sha512']) a.ok(up.includes(s), s);
});
test('A web reply that never ends is cut off', async () => {
  const body = require('../body');
  a.equal(await body(new Response('héllo')), 'héllo');
  await a.rejects(body(new Response('x'.repeat(5000)), 4000), /too big/);
});
test('A model name cannot reach into the rest of the program', () => {
  const now = Date.now(), p = [{ interval: { startTime: new Date(now - 1e3).toISOString(), endTime: new Date(now).toISOString() }, value: { int64Value: '5' } }];
  const r = require('../gapi').parseGapi([{ kind: 'req', series: [{ metric: { labels: { model: '__proto__' } }, points: p }] }], now);
  a.equal(({}).req, undefined); a.equal(r.models[0].req, 5);
});
