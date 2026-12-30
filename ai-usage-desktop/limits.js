// Real plan limits, asked from each maker's own command-line tool on this computer.
// The tools handle sign-in themselves, and this file never reads, stores or sends anyone's credentials.
// The Gemini API is the one exception, and has its own file: gapi.js.
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { readGapi } = require('./gapi');

const WIN = process.platform === 'win32';
// Windows' own programs by full path, so nothing else with the same name can run in their place.
const SYS = f => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', f);
const fail = (code, message) => Object.assign(new Error(message), { code });
const MOST = 8 << 20; // no real answer comes near 8 MB, so more than that is a fault and is cut off

// ---------- finding the tools ----------
// The user's saved Path as well as this process's own, so a tool installed while the app runs is found.
let saved = { at: 0, dirs: [] };
function savedPath() {
  if (!WIN || Date.now() - saved.at < 30e3) return saved.dirs;
  let dirs = [];
  try {
    const out = execFileSync(SYS('reg.exe'), ['query', 'HKCU\\Environment', '/v', 'Path'], { encoding: 'utf8', windowsHide: true, timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] });
    dirs = (/REG_(?:EXPAND_)?SZ\s+(.*)/.exec(out)?.[1] || '').trim().replace(/%([^%]+)%/g, (m, v) => process.env[v] || m).split(';').filter(Boolean);
  } catch { /* no saved Path */ }
  saved = { at: Date.now(), dirs };
  return dirs;
}
function onPath(name) {
  const dirs = [...(process.env.PATH || '').split(path.delimiter).filter(Boolean), ...savedPath()];
  for (const d of dirs) for (const ext of WIN ? ['.exe', '.cmd'] : ['']) {
    const dir = d.replace(/^"|"$/g, '');
    if (!path.isAbsolute(dir)) continue; // a relative one would mean whatever folder the app happens to be in
    const p = path.join(dir, name + ext);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
function findClaude() {
  const local = path.join(os.homedir(), '.local', 'bin', WIN ? 'claude.exe' : 'claude');
  return fs.existsSync(local) ? local : onPath('claude');
}
function findCodex() {
  const found = onPath('codex');
  if (found || !WIN) return found;
  // The Codex desktop app keeps its copy here, one folder per version.
  const bin = path.join(process.env.LOCALAPPDATA || '', 'OpenAI', 'Codex', 'bin');
  try {
    return fs.readdirSync(bin).map(d => path.join(bin, d, 'codex.exe')).filter(p => fs.existsSync(p))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || null;
  } catch { return null; }
}

const inHome = (...p) => { const f = path.join(os.homedir(), ...p); return fs.existsSync(f) ? f : null; };
function findCopilot() {
  const found = onPath('copilot');
  if (!found || !/\.cmd$/i.test(found)) return found;
  // npm's .cmd only starts the real program, so go straight to that.
  const mods = path.join(path.dirname(found), 'node_modules', '@github'), arch = `copilot-win32-${process.arch}`;
  return [path.join(mods, 'copilot', 'node_modules', '@github', arch, 'copilot.exe'), path.join(mods, arch, 'copilot.exe')].find(p => fs.existsSync(p)) || found;
}
const findGrok = () => inHome('.grok', 'bin', WIN ? 'grok.exe' : 'grok') || inHome('.local', 'bin', WIN ? 'grok.exe' : 'grok') || onPath('grok');
const findGemini = () => (WIN && [path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin', 'agy.exe')].find(p => path.isAbsolute(p) && fs.existsSync(p))) || onPath('agy');

// ---------- one short conversation over stdin/stdout, one JSON object per line,
// or with a Content-Length header before each (framed) ----------
function talk(exe, args, { cwd, env, first, onMessage, framed, timeout = 30000 }) {
  return new Promise((resolve, reject) => {
    const shell = /\.cmd$/i.test(exe); // npm installs a .cmd, which Windows only runs through a shell
    const child = spawn(shell ? `"${exe}"` : exe, args, { cwd, env, shell, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let buf = framed ? Buffer.alloc(0) : '', done = false;
    const finish = (err, value) => {
      if (done) return;
      done = true; clearTimeout(timer);
      child.stdin.end();
      setTimeout(() => { if (child.exitCode === null) kill(child, shell); }, err ? 0 : 1500); // a good answer earns a moment to close by itself
      if (err) reject(err); else resolve(value);
    };
    const timer = setTimeout(() => finish(fail('timeout', 'No answer in time')), timeout);
    const send = o => { const s = JSON.stringify(o); child.stdin.write(framed ? `Content-Length: ${Buffer.byteLength(s)}\r\n\r\n${s}` : s + '\n'); };
    const got = text => { let msg; try { msg = JSON.parse(text); } catch { return; } try { onMessage(msg, send, finish); } catch (e) { finish(e); } };
    child.stdin.on('error', () => {});
    child.on('error', e => finish(fail('failed', e.message)));
    child.on('exit', () => finish(fail('failed', 'Stopped without an answer')));
    if (!framed) child.stdout.setEncoding('utf8');
    let size = 0;
    child.stdout.on('data', d => {
      if (done) return;
      if ((size += d.length) > MOST) return finish(fail('failed', 'It sent far too much'));
      if (framed) {
        buf = Buffer.concat([buf, d]);
        for (let i; (i = buf.indexOf('\r\n\r\n')) >= 0;) {
          const n = +/Content-Length: *(\d+)/i.exec(buf.subarray(0, i))?.[1];
          if (!n) return finish(fail('failed', 'Unexpected answer'));
          if (buf.length < i + 4 + n) return;
          got(buf.toString('utf8', i + 4, i + 4 + n)); buf = buf.subarray(i + 4 + n);
        }
        return;
      }
      buf += d;
      for (let i; (i = buf.indexOf('\n')) >= 0;) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        got(line);
      }
    });
    send(first);
  });
}

// A tool started through a shell needs its whole process tree ended.
function kill(child, shell) {
  if (WIN && shell) spawn(SYS('taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
  else child.kill();
}

// ---------- one command that prints JSON and ends ----------
function ask(exe, args, { cwd, env, timeout = 30000 }) {
  return new Promise((resolve, reject) => {
    const shell = /\.cmd$/i.test(exe);
    const child = spawn(shell ? `"${exe}"` : exe, args, { cwd, env: { ...process.env, ...env }, shell, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    const timer = setTimeout(() => { kill(child, shell); reject(fail('timeout', 'No answer in time')); }, timeout);
    let size = 0;
    const more = d => { if ((size += d.length) <= MOST) return true; clearTimeout(timer); kill(child, shell); reject(fail('failed', 'It sent far too much')); return false; };
    child.stdout.on('data', d => { if (more(d)) out += d; }); child.stderr.on('data', d => { if (more(d)) err += d; });
    child.on('error', e => { clearTimeout(timer); reject(fail('failed', e.message)); });
    child.on('close', code => {
      clearTimeout(timer);
      let json = null; try { json = JSON.parse(out); } catch { /* handled by the caller */ }
      resolve({ code, json, out, text: out + err });
    });
  });
}

const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_');
const words = s => String(s || 'limit').replace(/_/g, ' ');

// ---------- Claude ----------
function money(m) {
  if (!m || !Number.isFinite(m.amount_minor)) return null;
  const value = m.amount_minor / 10 ** (m.exponent ?? 2);
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: m.currency, maximumFractionDigits: value % 1 ? 2 : 0 }).format(value);
}

function parseClaude(r) {
  const rl = r?.rate_limits;
  if (!rl) throw fail('signedout', 'Not signed in with a Claude plan');
  const at = t => (t ? Date.parse(t) || null : null);
  const named = label => ({ name: 'Claude ' + label[0].toLowerCase() + label.slice(1), label: label[0].toUpperCase() + label.slice(1) });
  let limits = (rl.limits || []).filter(l => Number.isFinite(l.percent)).map(l => {
    const weekly = l.group === 'weekly', scope = l.scope?.model?.display_name || l.scope?.surface?.display_name || (typeof l.scope?.surface === 'string' ? l.scope.surface : '');
    const base = { pct: l.percent, reset: at(l.resets_at), mins: l.group === 'session' ? 300 : weekly ? 10080 : null };
    if (l.kind === 'session') return { id: 'pl5h', name: 'Claude current session', label: 'Current session', ...base };
    if (l.kind === 'weekly_all') return { id: 'plwk', name: 'Claude this week', label: 'This week', ...base };
    return { id: 'pl_' + slug(l.kind + '_' + scope), ...named(scope ? `${weekly ? 'This week' : words(l.group)}, ${scope}` : words(l.kind)), ...base };
  });
  if (!limits.length) limits = [['pl5h', 'Current session', rl.five_hour, 300], ['plwk', 'This week', rl.seven_day, 10080]]
    .filter(x => Number.isFinite(x[2]?.utilization)).map(([id, label, w, mins]) => ({ id, ...named(label), pct: w.utilization, reset: at(w.resets_at), mins }));
  if (!limits.length) throw fail('none', 'No plan limits reported for this account');

  // The same figures are sent in two places. If they disagree, the format has changed and neither can be trusted.
  for (const [id, w] of [['pl5h', rl.five_hour], ['plwk', rl.seven_day]]) {
    const l = limits.find(x => x.id === id);
    if (l && Number.isFinite(w?.utilization) && Math.abs(l.pct - w.utilization) > 5) throw fail('odd', "Claude's figures don't agree with each other");
  }

  const parts = (rl.seven_day_breakdown?.rows || []).filter(x => x.percent_of_limit > 0).map(x => `${x.display_name} ${Math.round(x.percent_of_limit)}%`);
  const week = limits.find(l => l.id === 'plwk');
  if (week && parts.length) week.detail = parts.join(', ');

  const used = money(rl.spend?.used), cap = money(rl.spend?.limit);
  if (used && cap) limits.push({ id: 'plspend', name: 'Claude usage credits', label: 'Usage credits', pct: rl.spend.percent || 0, reset: null, mins: null, text: `${used} of ${cap} this month`, minor: !rl.spend.percent });
  return { plan: r.subscription_type || '', limits };
}

async function readClaude(cwd) {
  const exe = findClaude();
  if (!exe) throw fail('missing', 'Claude Code is not installed');
  // Drop variables a parent Claude session may have set, so the saved plan sign-in is used.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/i.test(k)));
  return talk(exe, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--strict-mcp-config', '--setting-sources='], {
    cwd, env,
    first: { type: 'control_request', request_id: 'usage', request: { subtype: 'get_usage', skip_behaviors: true } },
    onMessage(m, _send, finish) {
      if (m.type !== 'control_response' || m.response?.request_id !== 'usage') return;
      if (m.response.subtype !== 'success') return finish(fail('old', 'Update Claude Code to see limits'));
      const r = m.response.response;
      if (!r?.rate_limits && r?.subscription_type) return finish(fail('busy', 'Claude did not send the limits just now'));
      finish(null, parseClaude(r));
    },
  });
}

// ---------- ChatGPT ----------
function parseChatGPT(r) {
  const buckets = Object.entries(r?.rateLimitsByLimitId || {}), limits = [];
  if (!buckets.length && r?.rateLimits) buckets.push([r.rateLimits.limitId || 'codex', r.rateLimits]);
  for (const [key, b] of buckets) for (const which of ['primary', 'secondary']) {
    const w = b?.[which];
    if (!Number.isFinite(w?.usedPercent)) continue;
    const mins = w.windowDurationMins || null, days = mins / 1440;
    const span = !mins ? 'limit' : mins < 1440 ? Math.round(mins / 60) + '-hour' : days === 1 ? 'today' : days === 7 ? 'this week' : days >= 28 && days <= 31 ? 'this month' : Math.round(days) + '-day';
    // An unused window has not started: its reported reset just slides along with the clock.
    const idle = !w.usedPercent && mins && w.resetsAt * 1000 - Date.now() > mins * 6e4 - 3e5;
    const label = span + (key !== 'codex' ? ', ' + (b.limitName || words(key)) : '');
    limits.push({ id: 'gp_' + slug(key + '_' + which), name: 'ChatGPT ' + label, label: label[0].toUpperCase() + label.slice(1), pct: w.usedPercent, reset: w.resetsAt && !idle ? w.resetsAt * 1000 : null, mins });
  }
  if (!limits.length) throw fail('none', 'No plan limits reported for this account');
  return { plan: r.rateLimits?.planType || '', limits };
}

async function readChatGPT(cwd) {
  const exe = findCodex();
  if (!exe) throw fail('missing', 'Codex is not installed');
  return talk(exe, ['app-server'], {
    cwd, env: process.env,
    first: { method: 'initialize', id: 0, params: { clientInfo: { name: 'wedgetail', title: 'Wedgetail', version: require('./package.json').version } } },
    onMessage(m, send, finish) {
      if (m.id === 0) { send({ method: 'initialized', params: {} }); send({ method: 'account/read', id: 1, params: { refreshToken: false } }); }
      if (m.id === 1) {
        const a = m.result?.account;
        if (!a) return finish(fail('signedout', 'Not signed in to ChatGPT'));
        if (a.type !== 'chatgpt') return finish(fail('signedout', 'Codex is using an API key, not a ChatGPT plan'));
        send({ method: 'account/rateLimits/read', id: 2 });
      }
      if (m.id === 2) { if (m.error) finish(fail('failed', 'ChatGPT did not send the limits just now')); else finish(null, parseChatGPT(m.result)); }
    },
  });
}

// ---------- GitHub Copilot ----------
const COPILOT = { chat: 'Chat and agents', premium_interactions: 'Premium requests', completions: 'Code completions' };
function parseCopilot(r) {
  const limits = [];
  for (const [key, q] of Object.entries(r?.quotaSnapshots || {})) {
    if (q.isUnlimitedEntitlement || q.entitlementRequests === -1 || q.hasQuota === false || !(q.entitlementRequests > 0) || !Number.isFinite(q.remainingPercentage)) continue;
    const reset = Date.parse(q.resetDate), label = COPILOT[key] || words(key);
    limits.push({ id: 'cp_' + slug(key), name: 'Copilot ' + label.toLowerCase(), label, pct: Math.max(0, Math.min(100, 100 - q.remainingPercentage)),
      reset: reset > Date.now() + 6e4 ? reset : null, mins: null, text: `${Math.round(q.usedRequests || 0).toLocaleString('en-US')} of ${q.entitlementRequests.toLocaleString('en-US')} used` });
  }
  if (!limits.length) throw fail('none', 'No limited allowance reported for this account');
  return { plan: '', limits };
}
async function readCopilot(cwd) {
  const exe = findCopilot();
  if (!exe) throw fail('missing', 'Copilot CLI is not installed');
  // Only asks for the allowance: no conversation is started and no prompt is sent.
  return talk(exe, ['--headless', '--stdio', '--no-auto-update'], {
    cwd, env: process.env, framed: true,
    first: { jsonrpc: '2.0', id: 1, method: 'auth.getStatus', params: {} },
    onMessage(m, send, finish) {
      if (m.id === 1) {
        if (m.error) return finish(fail('old', 'Update Copilot CLI to see usage'));
        if (!m.result?.isAuthenticated) return finish(fail('signedout', 'Not signed in to GitHub Copilot'));
        send({ jsonrpc: '2.0', id: 2, method: 'account.getQuota', params: {} });
      }
      if (m.id === 2) { if (m.error) finish(fail('failed', 'Copilot did not send the allowance just now')); else finish(null, parseCopilot(m.result)); }
    },
  });
}

// ---------- Grok ----------
function parseGrok(j) {
  if (j?.status !== 'ok' || !Number.isFinite(j.usedPercent)) throw fail('failed', 'Grok did not send the limit just now');
  const label = { weekly: 'This week', monthly: 'This month', daily: 'Today' }[j.period] || 'Limit', mins = { weekly: 10080, daily: 1440 }[j.period] || null;
  return { plan: j.plan || '', limits: [{ id: 'gk_' + slug(j.period || 'limit'), name: 'Grok ' + label.toLowerCase(), label, pct: j.usedPercent, reset: Date.parse(j.resetsAt) || null, mins }] };
}
async function readGrok(cwd) {
  const exe = findGrok();
  if (!exe) throw fail('missing', 'Grok Build is not installed');
  const { code, json, text } = await ask(exe, ['usage', '--json'], { cwd, env: { GROK_DISABLE_AUTOUPDATER: '1' } });
  if (json) return parseGrok(json);
  if (code && (!text.trim() || /sign(ed)? ?in|log(ged)? ?in|authenticat/i.test(text))) throw fail('signedout', 'Not signed in to Grok');
  if (/managed by your team/i.test(text)) throw fail('none', 'Your team manages this limit');
  throw fail(code ? 'old' : 'failed', code ? 'Update Grok Build to see usage' : 'Grok did not send the limit just now');
}

// ---------- Gemini, through Google's Antigravity CLI ----------
function parseGemini(j) {
  if (j?.status !== 'SUCCESS' || j.command?.name !== 'usage') throw fail('failed', 'Google did not send the limits just now');
  const limits = [];
  for (const g of j.command.data?.groups || []) for (const b of g.buckets || []) {
    if (b.disabled || !Number.isFinite(b.remaining_fraction)) continue; // reported as what is LEFT, 0 to 1
    const span = { '5h': 'Current session', weekly: 'This week' }[b.window] || cap(words(b.window)), own = /^gemini models$/i.test(g.name || '');
    const label = span + (own ? '' : ', ' + String(g.name || 'other').replace(/ models$/i, '')), reset = Date.parse(b.reset_time);
    limits.push({ id: 'gm_' + slug(b.id || label), name: 'Gemini ' + label[0].toLowerCase() + label.slice(1), label, pct: Math.max(0, Math.min(100, 100 - b.remaining_fraction * 100)),
      reset: reset > Date.now() ? reset : null, mins: { '5h': 300, weekly: 10080 }[b.window] || null });
  }
  if (!limits.length) throw fail('none', 'No limits reported for this account');
  return { plan: '', limits };
}
async function readGemini(cwd) {
  const exe = findGemini();
  if (!exe) throw fail('missing', 'Antigravity CLI is not installed');
  const env = { AGY_CLI_DISABLE_AUTO_UPDATE: 'true' };
  // Checked first, because asking for usage while signed out can open a browser.
  if ((await ask(exe, ['login', '--status'], { cwd, env })).code) throw fail('signedout', 'Not signed in to Google Antigravity');
  const { json, code } = await ask(exe, ['--log-file', WIN ? 'NUL' : '/dev/null', 'usage', '--json'], { cwd, env, timeout: 90000 });
  if (!json) throw fail(code ? 'old' : 'failed', code ? 'Update Antigravity CLI to see usage' : 'Google did not send the limits just now');
  return parseGemini(json);
}

// ---------- Gemini API, through Google Cloud's own tool ----------
const findGcloud = () => onPath('gcloud') || (WIN ? [process.env.LOCALAPPDATA, process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
  .map(d => path.join(d || '', 'Google', 'Cloud SDK', 'google-cloud-sdk', 'bin', 'gcloud.cmd')).find(p => fs.existsSync(p)) || null : null);
async function readGeminiApi(cwd, project) {
  const exe = findGcloud();
  if (!exe) throw fail('missing', 'Google Cloud CLI is not installed');
  const env = { CLOUDSDK_CORE_DISABLE_PROMPTS: '1', CLOUDSDK_CORE_DISABLE_USAGE_REPORTING: 'true' };
  return readGapi(args => ask(exe, args, { cwd, env, timeout: 60000 }), project);
}

// Refuses numbers that cannot be right, so a change of format shows as a problem and not as a wrong bar.
function sane(r, now = Date.now()) {
  const DAY = 864e5;
  for (const l of r.limits) {
    const far = l.mins ? l.mins * 6e4 * 1.1 + DAY : 400 * DAY;
    if (!(l.pct >= 0 && l.pct <= 200) || (l.reset && !(l.reset > now - DAY && l.reset < now + far))) throw fail('odd', "The numbers it sent don't add up");
  }
  return r;
}

// Opens the tool's own sign-in in a new console window; the person completes it in their browser.
const SERVICES = {
  claude: { find: findClaude, read: readClaude, login: 'auth login', get: 'https://code.claude.com/docs/en/setup' },
  chatgpt: { find: findCodex, read: readChatGPT, login: 'login', get: 'https://developers.openai.com/codex/cli' },
  gemini: { find: findGemini, read: readGemini, login: 'login', get: 'https://antigravity.google/docs/cli/install' },
  copilot: { find: findCopilot, read: readCopilot, login: 'login', get: 'https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli' },
  grok: { find: findGrok, read: readGrok, login: 'login', get: 'https://docs.grok.com/build/overview' },
  gapi: { find: findGcloud, read: readGeminiApi, login: 'auth login', get: 'https://cloud.google.com/sdk/docs/install' },
};
function signIn(service) {
  const { find, login } = SERVICES[service] || {}, exe = find?.();
  if (!exe) throw fail('missing', 'Not installed');
  if (!WIN) throw fail('manual', `Run "${path.basename(exe)} ${login}" in a terminal`);
  spawn(`start "Sign in" "${exe}" ${login}`, { shell: true, windowsHide: true, stdio: 'ignore', detached: true }).unref();
}

module.exports = { SERVICES, signIn, sane, talk, ask, onPath, parseClaude, parseChatGPT, parseCopilot, parseGrok, parseGemini };
