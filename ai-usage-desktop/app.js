// The page: one tab per AI app, an add/remove screen and settings.
import { LOGOS } from './logos.js';

const W = window.aiu, $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const logo = k => `<span class="logo">${LOGOS[k]}</span>`;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const H = 3600e3, DAY = 864e5;

// ---------- the apps that can be tracked ----------
// tool: read through the maker's own program, which holds the sign-in. key: read from the maker's API with a key.
// every: minutes between reads (1 if not given). manual: only read when the person opens the tab or refreshes.
const APPS = {
  claude: { name: 'Claude', by: 'Claude plan limits', tool: 'Claude Code' },
  chatgpt: { name: 'ChatGPT', by: 'ChatGPT plan limits', tool: 'Codex' },
  gemini: { name: 'Gemini', by: 'Google AI plan limits', tool: 'Antigravity CLI', manual: true },
  copilot: { name: 'Copilot', by: 'GitHub Copilot allowance', tool: 'Copilot CLI', every: 5 },
  grok: { name: 'Grok', by: 'SuperGrok weekly limit', tool: 'Grok Build', every: 10 },
  openrouter: { name: 'OpenRouter', by: 'Spend on your key', key: 'API key', every: 5, site: 'openrouter.ai/settings/keys', read: readOpenRouter },
  ant: { name: 'Claude API', by: 'Anthropic API spend', key: 'admin key (sk-ant-admin…)', every: 5, site: 'console.anthropic.com/settings/admin-keys', read: readAnthropic },
  oai: { name: 'OpenAI API', by: 'OpenAI API spend', key: 'admin key', every: 5, site: 'platform.openai.com/settings/organization/admin-keys', read: readOpenAI },
};
const DEF = { warn: 75, crit: 90, apps: null, openrouter: { key: '', budget: 20 }, ant: { key: '', budget: 50 }, oai: { key: '', budget: 50 } };
let cfg = structuredClone(DEF), log = { fired: {} }, tokens = null, view = '', lastAt = 0, busy = false, again = 0;
const A = Object.fromEntries(Object.keys(APPS).map(k => [k, { at: 0, tried: 0, data: null, err: '', code: '' }]));

// ---------- numbers and dates ----------
const usd = v => '$' + (v >= 100 ? v.toFixed(0) : v.toFixed(2));
const tok = v => v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'K' : String(Math.round(v));
const dkey = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const monthStart = (n = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); };
const ago = t => { const m = Math.floor((Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
const until = t => { const m = Math.max(0, Math.round((t - Date.now()) / 6e4)); return m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h ' + m % 60 + ' min' : Math.floor(m / 1440) + ' d ' + Math.floor(m % 1440 / 60) + ' h'; };
const clock = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const daysTo = t => Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY);
const wkday = t => new Date(t).toLocaleDateString('en-US', { weekday: 'long' }), date = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
// The same wording as Claude's own usage page.
const whichReset = t => { const d = daysTo(t); return d <= 0 ? "today's" : d === 1 ? "tomorrow's" : d < 7 ? wkday(t) + "'s" : 'the ' + date(t); };
const resetsAt = t => { const d = daysTo(t); return 'Resets ' + (d <= 0 || t - Date.now() < DAY / 2 ? 'at ' : d < 7 ? wkday(t) + ' ' : date(t) + ', ') + clock(t); };
const hm = x => [x >= 60 ? Math.floor(x / 60) + ' hr' : '', x % 60 || x < 60 ? x % 60 + ' min' : ''].filter(Boolean).join(' ');

// How full: the same green, yellow, red scale as --lv in glass.css, as a colour for 0 to 1.
const STOPS = [[0, 34, 197, 94], [.28, 163, 217, 47], [.5, 250, 204, 21], [.72, 251, 140, 35], [.9, 239, 68, 68], [1, 239, 68, 68]];
const heat = f => { f = Math.max(0, Math.min(1, f)); const i = Math.max(1, STOPS.findIndex(s => s[0] >= f)), a = STOPS[i - 1], b = STOPS[i], t = (f - a[0]) / (b[0] - a[0]); return 'rgb(' + [1, 2, 3].map(k => Math.round(a[k] + (b[k] - a[k]) * t)) + ')'; };
const lvl = p => p >= cfg.crit ? 'crit' : p >= cfg.warn ? 'warn' : 'ok';
// How far through its window a limit is, and whether the present pace would use it up before the reset.
const through = l => l.mins && l.reset ? Math.max(0, Math.min(1, 1 - (l.reset - Date.now()) / (l.mins * 6e4))) : null;
const tooFast = l => { const f = through(l); return f > .1 && l.pct >= 10 && l.pct / f > 100; };
const nowAt = l => { const f = through(l); if (f == null) return ''; const m = Math.floor(f * l.mins), n = Math.round(l.mins / 1440); return 'Now: ' + (l.mins <= 1440 ? hm(m) + ' of ' + hm(l.mins) : 'day ' + Math.min(n, Math.floor(m / 1440) + 1) + ' of ' + n); };

// ---------- saved settings ----------
const DIR = '~/.ai-usage-widget';
const load = async (name, fb) => { try { return JSON.parse(await W.read(DIR + '/' + name)); } catch { return fb; } };
const save = async (name, o) => { try { await W.mkdir(DIR); await W.write(DIR + '/' + name, JSON.stringify(o, null, 1)); } catch (e) { note('Could not save: ' + e.message); } };
const note = t => { $('note').textContent = t; fit(); };

async function loadConfig() {
  const c = await load('config.json', null);
  for (const k in c || {}) cfg[k] = c[k] && typeof c[k] === 'object' && !Array.isArray(c[k]) ? { ...DEF[k], ...c[k] } : c[k];
  if (Array.isArray(cfg.apps)) { cfg.apps = cfg.apps.filter(k => APPS[k]); return; }
  if (c) { // from a version before apps could be added and removed
    cfg.apps = [c.plan?.on !== false && 'claude', c.gptplan?.on !== false && 'chatgpt', c.ant?.on && c.ant.key && 'ant', c.oai?.on && c.oai.key && 'oai'].filter(Boolean);
  } else { // first run: start with whatever is installed
    const found = await W.found().catch(() => ({}));
    cfg.apps = Object.keys(found).filter(k => found[k] && APPS[k]);
  }
  await save('config.json', cfg);
}

// ---------- reading ----------
async function getJSON(url, headers) {
  const j = await W.json(url, headers);
  if (j?.error) throw new Error(j.error.message || j.error.type || (typeof j.error === 'string' ? j.error : 'The API refused'));
  return j;
}
async function pages(base, headers, each) {
  let url = base; const ev = [];
  for (let i = 0; i < 4 && url; i++) {
    const j = await getJSON(url, headers);
    for (const b of j.data || []) ev.push(each(b));
    url = j.has_more && j.next_page ? base + '&page=' + encodeURIComponent(j.next_page) : null;
  }
  return ev;
}
const daily = ev => { const m = {}; for (const [t, v] of ev) m[dkey(t)] = (m[dkey(t)] || 0) + v; return m; };
function monthSpend(k, ev) {
  const used = ev.reduce((a, [t, v]) => t >= monthStart() ? a + v : a, 0), budget = cfg[k].budget;
  return { days: daily(ev), limits: [{ id: k, name: APPS[k].name, label: 'This month', pct: budget > 0 ? used / budget * 100 : 0, reset: monthStart(1), mins: (monthStart(1) - monthStart()) / 6e4, text: usd(used) + ' of your ' + usd(budget) + ' budget' }] };
}
const since = () => Math.min(monthStart(), Date.now() - 14 * DAY);
async function readAnthropic(key) {
  const base = `https://api.anthropic.com/v1/organizations/cost_report?starting_at=${encodeURIComponent(new Date(since()).toISOString().slice(0, 10) + 'T00:00:00Z')}&bucket_width=1d&limit=31`;
  return monthSpend('ant', await pages(base, ['x-api-key: ' + key, 'anthropic-version: 2023-06-01'], b => [Date.parse(b.starting_at) + 12 * H, (b.results || []).reduce((s, r) => s + (parseFloat(r.amount) || 0), 0) / 100]));
}
async function readOpenAI(key) {
  const base = `https://api.openai.com/v1/organization/costs?start_time=${Math.floor(since() / 1000)}&bucket_width=1d&limit=31`;
  return monthSpend('oai', await pages(base, ['Authorization: Bearer ' + key], b => [b.start_time * 1000 + 12 * H, (b.results || []).reduce((s, r) => s + (Number(r.amount?.value) || 0), 0)]));
}
async function readOpenRouter(key) {
  const d = (await getJSON('https://openrouter.ai/api/v1/key', ['Authorization: Bearer ' + key])).data;
  if (!d || !Number.isFinite(d.usage_monthly)) throw new Error('OpenRouter sent something unexpected');
  const out = [], budget = cfg.openrouter.budget;
  if (d.limit > 0 && Number.isFinite(d.limit_remaining)) out.push({ id: 'or_key', name: 'OpenRouter key limit', label: 'Key limit', pct: (d.limit - d.limit_remaining) / d.limit * 100, text: usd(d.limit - d.limit_remaining) + ' of ' + usd(d.limit) + (d.limit_reset ? ', resets ' + d.limit_reset : '') });
  out.push({ id: 'or_month', name: 'OpenRouter this month', label: 'This month', pct: budget > 0 ? d.usage_monthly / budget * 100 : 0, text: usd(d.usage_monthly) + ' of your ' + usd(budget) + ' budget' });
  return { limits: out };
}

// Claude Code tokens per day, from its logs on this computer. Cached re-reads are left out.
const logCache = new Map();
async function readTokens() {
  const cut = Date.now() - 15 * DAY, byId = new Map();
  for (const [f, m] of await W.logs(cut)) {
    let c = logCache.get(f);
    if (!c || c.m !== m) {
      let txt; try { txt = await W.read(f); } catch { continue; }
      const ev = [];
      for (const line of txt.split('\n')) {
        if (!line.includes('"usage"')) continue;
        let o; try { o = JSON.parse(line); } catch { continue; }
        const u = o.message?.usage, t = Date.parse(o.timestamp);
        if (u && t > cut) ev.push([o.message.id || o.uuid || t + f, t, (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0)]);
      }
      c = { m, ev }; logCache.set(f, c);
    }
    for (const e of c.ev) byId.set(e[0], [e[1], e[2]]);
  }
  tokens = daily(byId.values());
}

const live = k => { const a = A[k], app = APPS[k]; return a.data && !['signedout', 'missing', 'nokey'].includes(a.code) && (app.manual ? !a.code : Date.now() - a.at < ((app.every || 1) + 5) * 60e3); };
async function readApp(k, force) {
  const a = A[k], app = APPS[k];
  if (!force && (app.manual || Date.now() - a.tried < (app.every ? app.every * 60e3 - 10e3 : 20e3))) return;
  a.tried = Date.now();
  let r;
  if (app.key) {
    if (!cfg[k].key) r = { error: 'No key yet', code: 'nokey' };
    else try { r = await app.read(cfg[k].key); } catch (e) { r = { error: e.message.replace(/^Error invoking.*?Error: /, ''), code: 'failed' }; }
  } else r = await W.limits(k).catch(e => ({ error: e.message, code: 'failed' }));
  if (r.error) { a.err = r.error; a.code = r.code || 'failed'; } else { a.data = r; a.at = Date.now(); a.err = a.code = ''; }
}
async function refresh(force) {
  if (busy) { again = Math.max(again, force ? 2 : 1); return; }
  busy = true; $('upd').textContent = 'Refreshing…';
  await Promise.all([
    ...cfg.apps.map(k => readApp(k, force).then(render)),
    cfg.apps.includes('claude') && readTokens().catch(() => {}).then(render),
  ]);
  busy = false; lastAt = Date.now();
  render(); alerts(); tray();
  if (again) { const f = again === 2; again = 0; refresh(f); }
}

// ---------- drawing ----------
const limitsOf = k => live(k) ? A[k].data.limits : [];
const top = k => limitsOf(k).reduce((w, l) => !w || l.pct > w.pct ? l : w, null);
function ring(p) {
  const at = x => { const a = x * 2 * Math.PI - Math.PI / 2; return [60 + 50 * Math.cos(a), 60 + 50 * Math.sin(a)]; };
  const dot = x => { const [cx, cy] = at(x); return `<circle cx="${cx}" cy="${cy}" r="7" fill="${heat(x)}"/>`; };
  const f = Math.min(1, (p || 0) / 100), n = Math.max(1, Math.ceil(f * 90));
  let arc = f > 0 ? dot(0) : ''; // short pieces, since SVG has no gradient that follows a circle
  if (f > 0) { for (let i = 0; i < n; i++) arc += `<path d="M${at(i / n * f)}A50 50 0 0 1 ${at(Math.min(f, (i + 1.3) / n * f))}" fill="none" stroke="${heat((i + .5) / n * f)}" stroke-width="14"/>`; arc += dot(f); }
  return `<svg viewBox="0 0 120 120" role="img" aria-label="${p == null ? 'No reading' : Math.round(p) + ' percent used'}"><circle cx="60" cy="60" r="50" fill="none" stroke="var(--track)" stroke-width="14"/>${arc}<text x="60" y="70" text-anchor="middle">${p == null ? '–' : Math.round(p) + '%'}</text></svg>`;
}
const full = p => Math.max(1, Math.min(100, p));
function row(l) {
  const f = through(l), left = l.text || (l.reset ? resetsAt(l.reset) : l.pct ? '' : 'Not started'), right = l.text && l.reset ? resetsAt(l.reset) : nowAt(l);
  return `<div class="r ${lvl(l.pct)}"><div class="t"><span>${esc(l.label)}</span><span>${Math.round(l.pct)}%</span></div>
    <div class="b"><i style="width:${Math.min(100, l.pct)}%;background-size:${1e4 / full(l.pct)}% 100%"></i>${f != null ? `<u style="left:${f * 100}%"></u>` : ''}</div>
    <div class="s"><span>${esc(left)}</span><span>${esc(right)}</span></div>${l.detail ? `<div class="s">${esc(l.detail)}</div>` : ''}</div>`;
}
function chart(days, f, unit) {
  const v = [...Array(14)].map((_, i) => days[dkey(Date.now() - (13 - i) * DAY)] || 0), max = Math.max(...v, 0);
  if (!max) return '';
  return `<div class="chart"><div class="s"><span>${f(v[13])}${unit} today</span><span>14 days, peak ${f(max)}</span></div>
    <div class="plot" role="img" aria-label="Daily use, last 14 days, peak ${f(max)}">${v.map((x, i) => `<i style="height:${x / max * 100}%;background-size:100% ${x ? max / x * 100 : 1e5}%" title="${date(Date.now() - (13 - i) * DAY)}: ${f(x)}"></i>`).join('')}</div></div>`;
}
const HINT = {
  claude: `Duet credit, holiday usage and limit resets are only on <a href="https://claude.ai/settings/usage" target="_blank">Claude's usage page</a>.`,
  gemini: () => `Read ${ago(A.gemini.at)}. Gemini is only checked when you open this tab or press refresh, because Google hasn't clearly allowed background checks.`,
  chatgpt: plan => /plus|pro|business/i.test(plan) ? '' : `This is your Codex allowance, the only usage OpenAI reports to other apps. On ${esc(cap(plan) || 'this')} plans it may not include ordinary chats: see Settings, then Usage in <a href="https://chatgpt.com/" target="_blank">ChatGPT</a>.`,
};
function appView(k) {
  const a = A[k], app = APPS[k];
  if (!live(k)) return setup(k);
  const { limits, plan } = a.data, w = top(k), l = w ? lvl(w.pct) : 'ok', fast = limits.find(tooFast);
  const main = limits.find(x => x.id === 'plwk')?.reset || w?.reset;
  const head = l === 'crit' ? 'Almost out' : l === 'warn' ? 'Getting close' : fast ? 'Using it quickly' : 'On track';
  const say = l !== 'ok' ? `${w.label}: ${Math.max(0, Math.round(100 - w.pct))}% left${w.reset ? ', resets in ' + until(w.reset) : ''}.`
    : fast ? `At this pace ${fast.label.toLowerCase()} runs out before it resets.` : main ? `You should reach ${whichReset(main)} reset with room to spare.` : w?.pct ? 'Plenty left.' : 'Nothing used yet.';
  const hint = typeof HINT[k] === 'function' ? HINT[k](plan) : HINT[k];
  return `<div class="hero">${ring(w?.pct)}<div>${plan ? `<span class="plan">${esc(cap(plan))} plan</span>` : ''}<h1>${head}</h1><p>${esc(say)}</p></div></div>
    <div class="card">${limits.map(row).join('')}</div>
    ${k === 'claude' && tokens ? chart(tokens, tok, ' tokens') : a.data.days ? chart(a.data.days, usd, '') : ''}
    ${hint ? `<p class="hint">${hint}</p>` : ''}${app.key ? `<p class="hint"><button data-key="${k}">Change key or budget</button></p>` : ''}`;
}
let editKey = '';
function setup(k) {
  const a = A[k], app = APPS[k], c = a.code;
  if (app.key && (c === 'nokey' || !cfg[k].key)) return keyForm(k);
  if (!c) return `<div class="setup"><h1>Checking ${app.name}</h1><p>This takes a few seconds.</p></div>`;
  const [h, p, b] = c === 'missing' ? [`Set up ${app.name}`, `Usage is read through ${app.tool}, a free program from the makers of ${app.name}. Install it, sign in, and your usage appears here within a minute.`, `<button class="go" data-get="${k}">Get ${app.tool}</button>`]
    : c === 'old' ? [`Update ${app.tool}`, esc(a.err) + '.', `<button class="go" data-get="${k}">Get the update</button>`]
    : c === 'signedout' ? [`Sign in to ${app.name}`, `${esc(a.err)}. A sign-in window from ${app.tool} opens. Wedgetail never sees your password.`, `<button class="go" data-in="${k}">Sign in</button>`]
    : [`Can't read ${app.name}`, esc(a.err) + '. It tries again every minute.', app.key ? `<button data-key="${k}">Change key or budget</button>` : ''];
  return `<div class="setup"><h1>${h}</h1><p>${p}</p><div class="btns">${b}<button data-remove="${k}">Remove ${app.name}</button></div></div>`;
}
const keyForm = k => `<form class="setup" data-form="${k}"><h1>${cfg[k].key ? APPS[k].name : 'Connect ' + APPS[k].name}</h1><p>Create an ${esc(APPS[k].key)} at <a href="https://${APPS[k].site}" target="_blank">${APPS[k].site.split('/')[0]}</a>. It stays in a file on this computer and is only sent to ${k === 'ant' ? 'Anthropic' : k === 'oai' ? 'OpenAI' : 'OpenRouter'}.</p>
  <div class="f col"><label for="key">Key</label><input id="key" type="password" autocomplete="off" spellcheck="false" placeholder="${cfg[k].key ? 'Saved. Paste a new one to replace it' : 'Paste your key'}"></div>
  <div class="f"><label for="bud">Monthly budget ($)</label><input id="bud" type="number" min="1" value="${cfg[k].budget}"></div>
  <div class="btns"><button class="go">Save</button><button type="button" data-remove="${k}">Remove ${APPS[k].name}</button></div></form>`;

const status = k => { const a = A[k]; return live(k) ? 'Connected' + (a.data.plan ? ', ' + cap(a.data.plan) + ' plan' : '') : a.code === 'missing' ? `Needs ${APPS[k].tool}` : a.err || (APPS[k].manual && !a.tried ? 'Read when you open its tab' : 'Checking…'); };
const appsView = () => `<h2 class="view-t">Add or remove apps</h2><div class="card">${Object.entries(APPS).map(([k, v]) => { const on = cfg.apps.includes(k);
  return `<div class="app">${logo(k)}<div><b>${v.name}</b><span>${esc(on ? status(k) : v.by)}</span></div>${on ? `<button data-remove="${k}" aria-label="Remove ${v.name}">Remove</button>` : `<button class="go" data-add="${k}" aria-label="Add ${v.name}">Add</button>`}</div>`; }).join('')}</div>
  <p class="hint">Removing an app stops tracking it and deletes any key you saved for it here. Your account isn't touched.</p>`;
const settingsView = () => `<h2 class="view-t">Settings</h2><div class="card">
  <div class="f"><label for="theme">Colours</label><select id="theme"><option value="system">Match Windows</option><option value="light">Light</option><option value="dark">Dark</option></select></div>
  <div class="f"><label for="warn">Warn me at (%)</label><input type="number" id="warn" min="10" max="99" value="${cfg.warn}"></div>
  <div class="f"><label for="crit">Urgent warning at (%)</label><input type="number" id="crit" min="10" max="100" value="${cfg.crit}"></div>
  <div class="f"><span>Tracked apps</span><button data-view="+">Add or remove</button></div></div>
  <p class="hint">Start with Windows and Quit are in the tray icon's right-click menu.</p>`;

function render(force) {
  if (!['+', 'set'].includes(view) && !cfg.apps.includes(view)) view = cfg.apps[0] || '+';
  $('tabs').innerHTML = cfg.apps.map(k => { const w = top(k); return `<button role="tab" data-view="${k}" aria-selected="${view === k}">${logo(k)}${APPS[k].name}<i style="${w ? 'background:' + heat(w.pct / 100) : ''}"></i></button>`; }).join('')
    + `<button class="add" data-view="+" aria-label="Add or remove apps" title="Add or remove apps" role="tab" aria-selected="${view === '+'}"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>`;
  $('bSet').setAttribute('aria-pressed', view === 'set');
  $('upd').textContent = busy && !lastAt ? 'Loading…' : lastAt ? 'Updated ' + ago(lastAt) : '';
  // A background refresh must not wipe a form someone is filling in.
  const typing = $('view').querySelector('form,#warn') && $('view').dataset.v === view;
  if (force === true || !typing) {
    $('view').innerHTML = view === '+' ? appsView() : view === 'set' ? settingsView() : editKey === view ? keyForm(view) : appView(view);
    $('view').dataset.v = view;
    if (view === 'set') W.theme().then(t => { if ($('theme')) $('theme').value = t; });
  }
  fit();
}
function fit() { requestAnimationFrame(() => W.size(Math.ceil($('app').scrollHeight))); }
new ResizeObserver(fit).observe($('view')); document.fonts?.ready.then(fit);

// ---------- clicks ----------
const show = v => { view = v; editKey = ''; $('note').textContent = ''; $('app').scrollTop = 0; try { localStorage.setItem('tab', v); } catch { /* not saved */ } render(true); openManual(v); };
// Reads an app that is never read in the background, at most once a minute.
const openManual = k => { if (APPS[k]?.manual && Date.now() - A[k].tried > 60e3) readApp(k, true).then(() => { render(); alerts(); tray(); }); };
$('app').addEventListener('click', async e => {
  const d = e.target.closest('button')?.dataset; if (!d) return;
  if (d.view) show(d.view);
  if (d.key) { editKey = d.key; render(true); }
  if (d.get) W.getTool(d.get);
  if (d.in) { const r = await W.signIn(d.in); note(r.error || 'Finish signing in in the window that opened.'); }
  if (d.add) { cfg.apps.push(d.add); A[d.add].tried = 0; await save('config.json', cfg); show(d.add); refresh(); openManual(d.add); }
  if (d.remove) {
    cfg.apps = cfg.apps.filter(k => k !== d.remove);
    if (cfg[d.remove]?.key) cfg[d.remove].key = '';
    Object.assign(A[d.remove], { at: 0, tried: 0, data: null, err: '', code: '' });
    await save('config.json', cfg); show('+'); tray();
  }
});
$('view').addEventListener('submit', async e => {
  e.preventDefault(); const k = e.target.dataset.form, key = $('key').value.trim();
  if (key) cfg[k].key = key;
  cfg[k].budget = Math.max(1, +$('bud').value || DEF[k].budget);
  await save('config.json', cfg);
  if (cfg[k].key) { Object.assign(A[k], { data: null, code: '', err: '' }); editKey = ''; render(true); refresh(true); }
});
$('view').addEventListener('change', async e => {
  const id = e.target.id;
  if (id === 'theme') return W.setTheme(e.target.value);
  if (id === 'warn' || id === 'crit') { cfg[id] = Math.max(1, Math.min(100, +e.target.value || DEF[id])); await save('config.json', cfg); alerts(); tray(); }
});
$('bRefresh').onclick = () => refresh(true);
$('bSet').onclick = () => show(view === 'set' ? cfg.apps[0] || '+' : 'set');
$('bBack').onclick = () => W.back();
$('bClose').onclick = () => W.hide();
const pinned = on => $('bPin').setAttribute('aria-pressed', on);
$('bPin').onclick = () => W.top($('bPin').getAttribute('aria-pressed') !== 'true');

// ---------- warnings and tray ----------
const tracked = () => cfg.apps.flatMap(k => limitsOf(k));
async function alerts() {
  let changed = false;
  for (const l of tracked()) {
    const now = lvl(l.pct), was = log.fired[l.id];
    if (now === 'ok') { if (was) { delete log.fired[l.id]; changed = true; } continue; }
    if (was === now || (was === 'crit' && now === 'warn')) continue;
    log.fired[l.id] = now; changed = true;
    W.notify(`${now === 'crit' ? '⚠ ' : ''}${l.name} is at ${Math.round(l.pct)}%. ${Math.max(0, Math.round(100 - l.pct))}% left${l.reset ? ', resets in ' + until(l.reset) : ''}.`).catch(() => {});
  }
  if (changed) save('log.json', log);
}
function trayIcon(p) {
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
  g.lineCap = 'round'; g.lineWidth = 5; g.strokeStyle = 'rgba(128,128,128,.45)'; g.beginPath(); g.arc(16, 16, 12, 0, Math.PI * 2); g.stroke();
  const cg = g.createConicGradient(-Math.PI / 2 - .35, 16, 16); for (let i = 0; i <= 20; i++) cg.addColorStop(i / 20, heat(i / 20));
  g.strokeStyle = cg; g.beginPath(); g.arc(16, 16, 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(.03, Math.min(1, p / 100))); g.stroke();
  return c.toDataURL('image/png');
}
function tray() {
  const all = tracked(), w = all.reduce((a, l) => !a || l.pct > a.pct ? l : a, null);
  W.tray({ icon: trayIcon(w?.pct || 0), toolTip: w ? `${w.name}: ${Math.round(w.pct)}% used` : 'Wedgetail AI usage tracker',
    menu: [...all.map(l => ({ label: `${l.name}: ${Math.round(l.pct)}%`, enabled: false })), { type: 'separator' }, { id: 'refresh', label: 'Refresh now' }] }).catch(() => {});
}

// ---------- start ----------
W.onTray(id => { if (id === 'refresh') refresh(true); });
W.onRefresh(() => refresh()); W.onTop(pinned); W.isTop().then(pinned);
W.onTheme(t => { if ($('theme')) $('theme').value = t; });
await loadConfig();
log = { fired: {}, ...await load('log.json', {}) };
try { view = localStorage.getItem('tab') || ''; } catch { /* start on the first tab */ }
if (view === 'set' || view === '+') view = '';
render(); refresh();
setInterval(refresh, 60e3);
setInterval(() => { if (lastAt && !busy) $('upd').textContent = 'Updated ' + ago(lastAt); }, 30e3);
