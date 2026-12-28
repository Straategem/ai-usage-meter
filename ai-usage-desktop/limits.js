// Real plan limits for Claude and ChatGPT, asked from each provider's own command-line tool on this computer.
// The tools handle sign-in themselves: this app never reads, stores or sends anyone's credentials.
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

const WIN = process.platform === 'win32';
const fail = (code, message) => Object.assign(new Error(message), { code });

// ---------- finding the tools ----------
function onPath(name) {
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const ext of WIN ? ['.exe', '.cmd'] : ['']) for (const d of dirs) {
    const p = path.join(d.replace(/^"|"$/g, ''), name + ext);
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

// ---------- one short conversation over stdin/stdout, one JSON object per line ----------
function talk(exe, args, { cwd, env, first, onMessage, timeout = 30000 }) {
  return new Promise((resolve, reject) => {
    const shell = /\.cmd$/i.test(exe); // npm installs a .cmd, which Windows only runs through a shell
    const child = spawn(shell ? `"${exe}"` : exe, args, { cwd, env, shell, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let buf = '', done = false;
    const finish = (err, value) => {
      if (done) return;
      done = true; clearTimeout(timer);
      child.stdin.end();
      setTimeout(() => { if (child.exitCode === null) child.kill(); }, 1500);
      if (err) reject(err); else resolve(value);
    };
    const timer = setTimeout(() => finish(fail('timeout', 'No answer in time')), timeout);
    const send = o => child.stdin.write(JSON.stringify(o) + '\n');
    child.stdin.on('error', () => {});
    child.on('error', e => finish(fail('failed', e.message)));
    child.on('exit', () => finish(fail('failed', 'Stopped without an answer')));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', d => {
      buf += d;
      for (let i; (i = buf.indexOf('\n')) >= 0;) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let msg; try { msg = JSON.parse(line); } catch { continue; }
        try { onMessage(msg, send, finish); } catch (e) { finish(e); }
      }
    });
    send(first);
  });
}

const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_');
const words = s => String(s || 'limit').replace(/_/g, ' ');

// ---------- Claude ----------
function money(m) {
  if (!m || !Number.isFinite(m.amount_minor)) return null;
  const value = m.amount_minor / 10 ** (m.exponent ?? 2);
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: m.currency, maximumFractionDigits: value % 1 ? 2 : 0 }).format(value);
}

function parseClaude(r) {
  const rl = r?.rate_limits;
  if (!rl) throw fail('signedout', 'Not signed in with a Claude plan');
  const at = t => (t ? Date.parse(t) || null : null);
  let limits = (rl.limits || []).filter(l => Number.isFinite(l.percent)).map(l => {
    const weekly = l.group === 'weekly', scope = l.scope?.model?.display_name || l.scope?.surface?.display_name || (typeof l.scope?.surface === 'string' ? l.scope.surface : '');
    const base = { pct: l.percent, reset: at(l.resets_at), mins: l.group === 'session' ? 300 : weekly ? 10080 : null };
    if (l.kind === 'session') return { id: 'pl5h', name: 'Claude 5-hour', ...base };
    if (l.kind === 'weekly_all') return { id: 'plwk', name: 'Claude weekly', ...base };
    return { id: 'pl_' + slug(l.kind + '_' + scope), name: scope ? `Claude ${weekly ? 'weekly' : words(l.group)}, ${scope}` : 'Claude ' + words(l.kind), ...base };
  });
  if (!limits.length) limits = [['pl5h', 'Claude 5-hour', rl.five_hour, 300], ['plwk', 'Claude weekly', rl.seven_day, 10080]]
    .filter(x => Number.isFinite(x[2]?.utilization)).map(([id, name, w, mins]) => ({ id, name, pct: w.utilization, reset: at(w.resets_at), mins }));
  if (!limits.length) throw fail('none', 'No plan limits reported for this account');

  const parts = (rl.seven_day_breakdown?.rows || []).filter(x => x.percent_of_limit > 0).map(x => `${x.display_name} ${Math.round(x.percent_of_limit)}%`);
  const week = limits.find(l => l.id === 'plwk');
  if (week && parts.length) week.detail = parts.join(', ');

  const used = money(rl.spend?.used), cap = money(rl.spend?.limit);
  if (used && cap) limits.push({ id: 'plspend', name: 'Claude usage credits', pct: rl.spend.percent || 0, reset: null, mins: null, text: `${used} of ${cap} this month`, minor: !rl.spend.percent });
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
    const span = !mins ? 'limit' : mins < 1440 ? Math.round(mins / 60) + '-hour' : days === 1 ? 'daily' : days === 7 ? 'weekly' : days >= 28 && days <= 31 ? 'monthly' : Math.round(days) + '-day';
    // An unused window has not started: its reported reset just slides along with the clock.
    const idle = !w.usedPercent && mins && w.resetsAt * 1000 - Date.now() > mins * 6e4 - 3e5;
    limits.push({ id: 'gp_' + slug(key + '_' + which), name: `ChatGPT ${span}` + (key !== 'codex' ? ', ' + (b.limitName || words(key)) : ''), pct: w.usedPercent, reset: w.resetsAt && !idle ? w.resetsAt * 1000 : null, mins });
  }
  if (!limits.length) throw fail('none', 'No plan limits reported for this account');
  return { plan: r.rateLimits?.planType || '', limits };
}

async function readChatGPT(cwd) {
  const exe = findCodex();
  if (!exe) throw fail('missing', 'Codex is not installed');
  return talk(exe, ['app-server'], {
    cwd, env: process.env,
    first: { method: 'initialize', id: 0, params: { clientInfo: { name: 'ai_usage_meter', title: 'AI Usage Meter', version: require('./package.json').version } } },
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

// Opens the tool's own sign-in in a new console window; the person completes it in their browser.
const LOGIN_ARGS = { claude: 'auth login', chatgpt: 'login' };
function signIn(service) {
  const exe = service === 'claude' ? findClaude() : service === 'chatgpt' ? findCodex() : null;
  if (!exe) throw fail('missing', 'Not installed');
  if (!WIN) throw fail('manual', `Run "${service === 'claude' ? 'claude' : 'codex'} ${LOGIN_ARGS[service]}" in a terminal`);
  spawn(`start "Sign in" "${exe}" ${LOGIN_ARGS[service]}`, { shell: true, windowsHide: true, stdio: 'ignore', detached: true }).unref();
}

module.exports = { readClaude, readChatGPT, parseClaude, parseChatGPT, signIn, findClaude, findCodex };
