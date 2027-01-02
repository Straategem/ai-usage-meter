// The page: one tab per AI app, an add/remove screen and settings.
import { LOGOS } from './logos.js';
import { cost } from './prices.js';
import { through, tooFast, runsOut, notePeak } from './pace.js';

const W = window.aiu, $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const logo = k => `<span class="logo">${LOGOS[k]}</span>`;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const H = 3600e3, DAY = 864e5;
const LOC = /^en/.test(navigator.language) ? navigator.language : 'en-US'; // dates the way this computer writes them, in English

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
  gapi: { name: 'Gemini API', by: 'Requests and tokens by model', tool: 'Google Cloud CLI', every: 10 },
};
const DEF = { warn: 75, crit: 90, back: true, apps: null, openrouter: { key: '', budget: 20 }, ant: { key: '', budget: 50 }, oai: { key: '', budget: 50 }, gapi: { project: '' } };
let cfg = structuredClone(DEF), log = { fired: {}, sick: {}, ok: {} }, peaks = {}, tokens = null, view = '', lastAt = 0, busy = false, again = 0;
const A = Object.fromEntries(Object.keys(APPS).map(k => [k, { at: 0, tried: 0, data: null, err: '', code: '' }]));

// ---------- numbers and dates ----------
const usd = v => '$' + (v >= 100 ? v.toFixed(0) : v.toFixed(2));
const tok = v => v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'K' : String(Math.round(v));
const dkey = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const monthStart = (n = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); };
const ago = t => { const m = Math.floor((Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
const until = t => { const m = Math.max(0, Math.round((t - Date.now()) / 6e4)); return m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h ' + m % 60 + ' min' : Math.floor(m / 1440) + ' d ' + Math.floor(m % 1440 / 60) + ' h'; };
const clock = t => new Date(t).toLocaleTimeString(LOC, { hour: 'numeric', minute: '2-digit' });
const daysTo = t => Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY);
const wkday = t => new Date(t).toLocaleDateString(LOC, { weekday: 'long' }), date = t => new Date(t).toLocaleDateString(LOC, { month: 'short', day: 'numeric' });
// The same wording as Claude's own usage page.
const whichReset = t => { const d = daysTo(t); return d <= 0 ? "today's" : d === 1 ? "tomorrow's" : d < 7 ? wkday(t) + "'s" : 'the ' + date(t); };
const resetsAt = t => { const d = daysTo(t); return 'Resets ' + (d <= 0 || t - Date.now() < DAY / 2 ? 'at ' : d < 7 ? wkday(t) + ' ' : date(t) + ', ') + clock(t); };
const hm = x => [x >= 60 ? Math.floor(x / 60) + ' hr' : '', x % 60 || x < 60 ? x % 60 + ' min' : ''].filter(Boolean).join(' ');

// How full: the same green, yellow, red scale as --lv in glass.css, as a colour for 0 to 1.
const STOPS = [[0, 26, 143, 71], [.28, 185, 207, 36], [.5, 255, 214, 10], [.72, 245, 132, 35], [.9, 200, 40, 58], [1, 200, 40, 58]]; // the eagle's own colours
const heat = f => { f = Math.max(0, Math.min(1, f)); const i = Math.max(1, STOPS.findIndex(s => s[0] >= f)), a = STOPS[i - 1], b = STOPS[i], t = (f - a[0]) / (b[0] - a[0]); return 'rgb(' + [1, 2, 3].map(k => Math.round(a[k] + (b[k] - a[k]) * t)) + ')'; };
const lvl = p => p >= cfg.crit ? 'crit' : p >= cfg.warn ? 'warn' : 'ok';
// When a limit resets or runs out, in a few words. The sums are in pace.js.
const outAt = l => { const t = runsOut(l); return t && (daysTo(t) < 1 ? 'about ' + clock(t) : daysTo(t) < 7 ? wkday(t) + ' about ' + clock(t) : date(t)); };
const nowAt = l => { const f = through(l); if (f == null) return ''; const m = Math.floor(f * l.mins), n = Math.round(l.mins / 1440); return 'Now: ' + (l.mins <= 1440 ? hm(m) + ' of ' + hm(l.mins) : 'day ' + Math.min(n, Math.floor(m / 1440) + 1) + ' of ' + n); };

// ---------- saved settings ----------
const locked = new Set(); // files that exist but couldn't be read: saving would lose what is in them
const load = async (name, fb) => { for (let i = 0; i < 4; i++) { try { return await W.load(name) ?? fb; } catch { await new Promise(r => setTimeout(r, 300)); } } locked.add(name); return fb; };
const save = async (name, o) => { if (locked.has(name)) return note('Your settings file is locked by another program, so changes last until you quit.'); try { await W.save(name, o); } catch (e) { note('Could not save: ' + clean(e)); } };
// cfg[app].key only says whether there is a key: the key itself stays with the main process, encrypted.
const saveConfig = () => save('config', Object.fromEntries(Object.entries(cfg).map(([k, v]) => { if (v && typeof v === 'object' && 'key' in v) { const { key, ...rest } = v; return [k, rest]; } return [k, v]; })));
const clean = e => e.message.replace(/^Error invoking.*?Error: /, '');
const note = t => { $('note').textContent = t; fit(); };

async function loadConfig() {
  const c = await load('config', null), has = await W.keys().catch(() => ({}));
  for (const k in c || {}) cfg[k] = c[k] && typeof c[k] === 'object' && !Array.isArray(c[k]) ? { ...DEF[k], ...c[k] } : c[k];
  for (const k in has) cfg[k].key = has[k];
  if (Array.isArray(cfg.apps)) { cfg.apps = cfg.apps.filter(k => APPS[k]); return; }
  if (c) { // from a version before apps could be added and removed
    cfg.apps = [c.plan?.on !== false && 'claude', c.gptplan?.on !== false && 'chatgpt', c.ant?.on && has.ant && 'ant', c.oai?.on && has.oai && 'oai'].filter(Boolean);
  } else { // first run: start with whatever is installed
    const found = await W.found().catch(() => ({}));
    cfg.apps = Object.keys(found).filter(k => found[k] && APPS[k] && k !== 'gapi'); // Google Cloud's tool has many other uses
  }
  await saveConfig();
}

// ---------- reading ----------
async function getJSON(k, query) {
  const j = await W.api(k, query);
  if (j?.error) throw new Error(j.error.message || j.error.type || (typeof j.error === 'string' ? j.error : 'The API refused'));
  return j;
}
async function pages(k, base, each) {
  let url = base; const ev = [];
  for (let i = 0; i < 4 && url; i++) {
    const j = await getJSON(k, url);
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
async function readAnthropic() {
  const base = `starting_at=${encodeURIComponent(new Date(since()).toISOString().slice(0, 10) + 'T00:00:00Z')}&bucket_width=1d&limit=31`;
  return monthSpend('ant', await pages('ant', base, b => [Date.parse(b.starting_at) + 12 * H, (b.results || []).reduce((s, r) => s + (parseFloat(r.amount) || 0), 0) / 100]));
}
async function readOpenAI() {
  const base = `start_time=${Math.floor(since() / 1000)}&bucket_width=1d&limit=31`;
  return monthSpend('oai', await pages('oai', base, b => [b.start_time * 1000 + 12 * H, (b.results || []).reduce((s, r) => s + (Number(r.amount?.value) || 0), 0)]));
}
async function readOpenRouter() {
  const d = (await getJSON('openrouter')).data;
  if (!d || !Number.isFinite(d.usage_monthly)) throw new Error('OpenRouter sent something unexpected');
  const out = [], budget = cfg.openrouter.budget;
  if (d.limit > 0 && Number.isFinite(d.limit_remaining)) out.push({ id: 'or_key', name: 'OpenRouter key limit', label: 'Key limit', pct: (d.limit - d.limit_remaining) / d.limit * 100, text: usd(d.limit - d.limit_remaining) + ' of ' + usd(d.limit) + (d.limit_reset ? ', resets ' + d.limit_reset : '') });
  out.push({ id: 'or_month', name: 'OpenRouter this month', label: 'This month', pct: budget > 0 ? d.usage_monthly / budget * 100 : 0, text: usd(d.usage_monthly) + ' of your ' + usd(budget) + ' budget' });
  return { limits: out };
}

// Claude Code tokens and what they would cost, from its logs on this computer. Cached re-reads cost little,
// so they count towards the cost but not the tokens.
const perSession = new Map(); // session id: { model, effort, at, ev: [[time, tokens]] }, recent use only
const perDay = {}; // day: { out, read, cost, models, hours, ids, blank }, for the chart's details
async function readTokens() {
  const all = await W.usage(Date.now() - 15 * DAY), days = [];
  perSession.clear();
  for (const k in perDay) delete perDay[k];
  for (const e of all) {
    const n = e.in + e.out + e.w5 + e.w1, real = /^claude-/.test(e.model), m = modelName(e.model), h = new Date(e.t).getHours();
    const d = perDay[dkey(e.t)] ||= { out: 0, read: 0, cost: 0, models: {}, hours: {}, ids: new Set(), blank: new Set() };
    days.push([e.t, n]); d.out += e.out; d.read += e.read; if (e.ses) d.ids.add(e.ses);
    if (real) { d.models[m] = (d.models[m] || 0) + n; const c = cost(e); if (c == null) d.blank.add(m); else d.cost += c; }
    d.hours[h] = (d.hours[h] || 0) + n;
    if (!e.ses || e.t < Date.now() - 6 * H) continue;
    const s = perSession.get(e.ses) || { at: 0, ev: [] };
    s.ev.push([e.t, n]);
    if (e.t >= s.at && real) Object.assign(s, { at: e.t, model: e.model, effort: e.effort });
    perSession.set(e.ses, s);
  }
  tokens = daily(days);
}
const usd2 = v => 'US$' + (v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(2));
function costCard() {
  const days = n => [...Array(n)].map((_, i) => perDay[dkey(Date.now() - i * DAY)]).filter(Boolean), sum = n => days(n).reduce((a, d) => a + d.cost, 0);
  const blank = [...new Set(days(14).flatMap(d => [...d.blank]))];
  if (!days(14).length) return '';
  return `<div class="card tile" data-p="cost" tabindex="0"><span>Estimated cost today</span><b class="z">${usd2(sum(1))}</b>
    ${tip('Real-world cost', usd2(sum(1)) + ' today', [['Last 7 days', usd2(sum(7))], ['Last 14 days', usd2(sum(14))]], "What this Claude Code use would cost at Anthropic's API prices. An estimate, not your bill." + (blank.length ? ` Leaves out ${blank.join(', ')}: no price known yet.` : ''))}</div>`;
}

// ---------- Claude sessions open on this computer ----------
let sessions = [];
const working = () => sessions.filter(s => s.status === 'busy');
const modelName = m => m ? cap(m.replace(/^claude-/, '').replace(/-\d{8}$/, '').replace(/-(\d+)-(\d+)$/, ' $1.$2').replace(/-/g, ' ')) : '';
function sessionList() {
  const on = working(), wait = sessions.filter(s => s.status === 'waiting'), idle = sessions.length - on.length - wait.length;
  const start = (limitsOf('claude').find(l => l.id === 'pl5h')?.reset || Date.now()) - 5 * H, sum = (s, from) => s.ev.reduce((a, [t, n]) => t >= from ? a + n : a, 0);
  const line = (s, state, cls) => {
    const u = perSession.get(s.id), rate = u && cls ? sum(u, Date.now() - 5 * 6e4) / 5 : 0;
    const what = u ? [modelName(u.model), u.effort && u.effort + ' effort'].filter(Boolean).join(', ') : '';
    const much = u ? tok(sum(u, start)) + ' tokens' + (rate >= 1 ? ', ' + tok(Math.round(rate)) + ' a minute' : '') : '';
    return `<div class="ses ${cls}"><i></i><div><u>${esc(s.name)}</u>${[state, what, much].filter(Boolean).map(x => `<small>${esc(x)}</small>`).join('')}</div></div>`;
  };
  const rows = [...wait.map(s => line(s, 'Waiting for you', '')), ...on.map(s => line(s, 'Working', 'on'))], more = rows.length - 4;
  const rest = [more > 0 && more + ' more active', idle && `${idle} open but idle`].filter(Boolean).join(', ');
  return `<div class="card tile${wait.length ? ' wait' : ''}" data-p="runs" tabindex="0"><span>${wait.length ? 'Waiting for you' : 'Running now'}</span><b class="z">${on.length ? `<i class="dot pulse" style="${beat()}"></i>` : ''}${many(wait.length || on.length, 'session')}</b>
    <div class="more"><b>Claude on this computer</b>${rows.slice(0, 4).join('')}<em>${cap(rest || (rows.length ? 'Tokens are counted since this 5-hour session began.' : 'Nothing is open.'))}</em></div></div>`;
}
// Which of Claude's bars are being used now. A limit for one model only counts while that model runs.
const inUse = l => working().length > 0 && (l.id === 'pl5h' || l.id === 'plwk' || (/^pl_/.test(l.id) && working().some(s => { const m = modelName(perSession.get(s.id)?.model).split(' ')[0]; return m && l.label.includes(m); })));
// Keeps every pulse in step, and unbroken when the page is redrawn.
const beat = () => `animation-delay:-${Date.now() % 2800}ms`;

const live = k => { const a = A[k], app = APPS[k]; return a.data && !['signedout', 'missing', 'nokey'].includes(a.code) && (app.manual ? !a.code : Date.now() - a.at < ((app.every || 1) + 5) * 60e3); };
// Claude's service sometimes leaves a one-model limit out of a reply for a few minutes.
// The last reading fills the gap for up to half an hour, and says how old it is.
const seen = new Map();
function fillGaps(limits) {
  const now = Date.now();
  for (const l of limits) if (/^pl_/.test(l.id)) seen.set(l.id, { l: { ...l }, at: now });
  for (const [id, { l, at }] of seen) {
    if (limits.some(x => x.id === id)) continue;
    if (now - at > 30 * 6e4 || (l.reset && l.reset <= now)) { seen.delete(id); continue; }
    const i = limits.findIndex(x => x.id === 'plspend');
    limits.splice(i < 0 ? limits.length : i, 0, { ...l, detail: now - at < 2 * 6e4 ? l.detail : 'Read ' + ago(at) });
  }
}
async function readApp(k, force) {
  const a = A[k], app = APPS[k];
  if (!force && (app.manual || Date.now() - a.tried < (app.every ? app.every * 60e3 - 10e3 : 20e3))) return;
  a.tried = Date.now();
  let r;
  if (app.key) {
    if (!cfg[k].key) r = { error: 'No key yet', code: 'nokey' };
    else try { r = await app.read(); } catch (e) { r = { error: clean(e), code: 'failed' }; }
  } else r = await W.limits(k, cfg[k]?.project).catch(e => ({ error: clean(e), code: 'failed' }));
  if (!r?.error && !Array.isArray(r?.limits) && k !== 'gapi') r = { error: `${app.name} sent something unexpected`, code: 'failed' };
  if (r.error) { a.err = r.error; a.code = r.code || 'failed'; a.projects = r.projects; a.project = r.project; a.badAt ||= Date.now(); a.bad = (a.bad || 0) + 1; } else { if (k === 'claude') fillGaps(r.limits); peak(k, r.limits); a.data = r; a.at = Date.now(); a.err = a.code = ''; a.badAt = a.bad = 0; }
}
// The fullest limit of each day, for the apps whose makers share no daily figures. Kept on this computer only.
function peak(k, limits) {
  if (k === 'claude' || APPS[k].key || !limits?.length) return;
  if (notePeak(peaks, k, dkey(Date.now()), Math.max(...limits.map(l => l.pct)))) save('history', peaks);
}
async function refresh(force) {
  if (busy) { again = Math.max(again, force ? 2 : 1); return; }
  busy = true; $('upd').textContent = 'Refreshing…';
  await Promise.all([
    ...cfg.apps.map(k => readApp(k, force).catch(e => console.error(k, e)).then(render)),
    cfg.apps.includes('claude') && readTokens().catch(() => {}).then(render),
  ]).catch(e => console.error(e)); // one bad reading must never stop the next refresh
  busy = false; lastAt = Date.now();
  render(); alerts(); health(); tray();
  if (again) { const f = again === 2; again = 0; refresh(f); }
}

// ---------- drawing ----------
const limitsOf = k => live(k) ? A[k].data.limits : [];
const top = k => limitsOf(k).reduce((w, l) => !w || l.pct > w.pct ? l : w, null);
// ---------- a hint of the eagle's feathers: a few pale facets in the top corner ----------
const tri = (pts, fill) => `<polygon points="${pts.map(p => p.map(n => +n.toFixed(2))).join(' ')}" fill="${fill}" stroke="${fill}" stroke-width=".3"/>`;
const art = (w, h, body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none">${body}</svg>`)}")`;
function facets() {
  const f = [[[90, 0], [170, 0], [140, 62], .05], [[170, 0], [140, 62], [218, 84], .3], [[170, 0], [250, 0], [218, 84], .5], [[250, 0], [218, 84], [300, 58], .62], [[250, 0], [300, 0], [300, 58], .75], [[218, 84], [300, 58], [300, 150], .9]];
  document.documentElement.style.setProperty('--field', art(300, 150, f.map(([p, q, r, x], i) => `<g opacity="${i % 2 ? .6 : 1}">${tri([p, q, r], heat(x))}</g>`).join('')));
}
facets();
// The eagle's eye from the website: ten wedges, 10% each, light up from green round to red. The middle and the background are clear, so the window shows through.
function ring(p) {
  const at = (x, r) => { const a = x * 2 * Math.PI - Math.PI / 2; return (60 + r * Math.cos(a)).toFixed(2) + ' ' + (60 + r * Math.sin(a)).toFixed(2); };
  const wedge = (x, y, r, q, more) => `<path d="M${at(x, r)}A${r} ${r} 0 0 1 ${at(y, r)}L${at(y, q)}A${q} ${q} 0 0 0 ${at(x, q)}Z" ${more}/>`;
  const f = Math.min(1, (p || 0) / 100), N = 10; let dim = '', lit = '';
  for (let i = 0; i < N; i++) {
    const x = i / N, y = Math.min(f, (i + 1) / N), c = heat(i / (N - 1) * .95);
    dim += wedge(x, (i + 1) / N, 59, 38, `fill="${c}" opacity=".24"`);
    if (y > x) lit += wedge(x, y, 59, 38, `fill="${c}"`) + wedge(x, y, 48, 38, 'fill="#fff" opacity=".2"');
  }
  return `<svg viewBox="0 0 120 120" role="img" aria-label="${p == null ? 'No reading' : Math.round(p) + ' percent used'}">${dim}<g>${lit}</g><text x="60" y="69" text-anchor="middle">${p == null ? '–' : Math.round(p) + '%'}</text></svg>`;
}
// The hover card for one thing: a small heading, the main figure, pairs of facts and a closing note.
const tip = (head, main, rows, foot) => `<div class="more"><b>${esc(head)}</b><strong>${esc(main)}</strong>${rows.filter(Boolean).map(([a, b]) => `<span>${esc(a)}</span><span>${esc(b)}</span>`).join('')}${foot ? `<em>${esc(foot)}</em>` : ''}</div>`;
const full = p => Math.max(1, Math.min(100, p));
function row(l) {
  const f = through(l);
  return `<div class="card r ${lvl(l.pct)}" data-p="l-${esc(l.id)}" tabindex="0"><div class="t"><span>${esc(l.label)}</span><span class="z">${Math.round(l.pct)}%</span></div>
    <div class="b"><i${inUse(l) ? ' class="pulse"' : ''} style="${beat()};width:${Math.min(100, l.pct)}%;background-size:${1e4 / full(l.pct)}% 100%"></i>${f != null ? `<u style="left:${f * 100}%"></u>` : ''}</div>
    ${tip(l.label, Math.max(0, Math.round(100 - l.pct)) + '% left', [l.text && ['Used', l.text], l.reset ? ['Resets', cap(resetsAt(l.reset).replace('Resets ', ''))] : !l.text && !l.pct && ['Resets', 'Not started'], l.reset && ['Time to go', until(l.reset)], f != null && ['Time gone', nowAt(l).replace('Now: ', '')], tooFast(l) && ['At this pace', 'Runs out ' + outAt(l)]], l.detail)}</div>`;
}
// What one day's bar shows when the mouse is over it.
function dayTip(t, x, f, unit, mean) {
  const d = unit && perDay[dkey(t)], most = o => Object.entries(o).sort((a, b) => b[1] - a[1]), rows = [];
  if (x && d) {
    const m = most(d.models), rest = m.slice(3).reduce((a, e) => a + e[1], 0);
    rows.push(...m.slice(0, 3).map(([k, n]) => [k, f(n)]), rest && ['Other models', f(rest)], ['Written by Claude', f(d.out)], ['From cache', f(d.read)], ['Cost at API prices', usd2(d.cost)], ['Sessions', d.ids.size]);
    const h = +most(d.hours)[0][0], hr = n => new Date(2026, 0, 1, n).toLocaleTimeString(LOC, { hour: 'numeric' });
    rows.push(['Busiest hour', hr(h) + ' to ' + hr(h + 1)]);
  }
  if (x && mean) { const r = x / mean; rows.push(['Against average', r >= 1.95 ? r.toFixed(1) + ' times' : Math.abs(r - 1) < .05 ? 'about the same' : Math.round(Math.abs(r - 1) * 100) + '% ' + (r > 1 ? 'more' : 'less')]); }
  return tip(`${wkday(t)}, ${date(t)}`, x ? f(x) + unit : 'Nothing used', rows);
}
function chart(days, f, unit, full) {
  const v = [...Array(14)].map((_, i) => days[dkey(Date.now() - (13 - i) * DAY)] || 0), max = v.some(Boolean) ? full || Math.max(...v) : 0;
  if (!max) return '';
  const used = v.filter(Boolean), mean = used.length > 1 ? used.reduce((a, b) => a + b) / used.length : 0; // days with any use
  return `<div class="chart"><div class="s"><span>${full ? 'Fullest limit each day' : f(v[13]) + unit + ' today'}</span><span>14 days</span></div>
    <div class="plot" role="img" aria-label="Daily use, last 14 days, peak ${f(max)}">${v.map((x, i) => `<div class="day" data-p="d${i}"><i style="height:${Math.min(100, x / max * 100)}%;background-size:100% ${x ? max / x * 100 : 1e5}%"></i>${dayTip(Date.now() - (13 - i) * DAY, x, f, unit, mean)}</div>`).join('')}</div></div>`;
}
// The one line under each tab, and what its hover card adds.
const HINT = {
  claude: () => ['<a href="https://claude.ai/settings/usage" target="_blank">Open Claude\'s usage page</a>', 'Duet credit, holiday usage and limit resets are only shown there.'],
  gemini: () => ['Read ' + ago(A.gemini.at), "Gemini is only checked when you open this tab or press refresh, because Google hasn't clearly allowed background checks."],
  chatgpt: plan => ['Codex allowance only. <a href="https://chatgpt.com/" target="_blank">Open ChatGPT</a>', 'This is the only usage OpenAI reports to other apps.' + (/plus|pro|business/i.test(plan) ? '' : ` On ${cap(plan) || 'this'} plans it may not include ordinary chats: see Settings, then Usage in ChatGPT.`)],
  gapi: () => ['<a href="https://aistudio.google.com/spend" target="_blank">See your spend in Google AI Studio</a>', "Google counts these a few minutes late, and doesn't share spend or credit with other apps."],
};
const hintLine = (k, plan) => { const h = HINT[k]?.(plan); return h ? `<p class="hint" data-p="hint">${h[0]}<span class="more"><em>${esc(h[1])}</em></span></p>` : ''; };
function appView(k) {
  const a = A[k], app = APPS[k];
  if (!live(k)) return setup(k);
  if (k === 'gapi') return countsView(a.data);
  const { limits, plan } = a.data, w = top(k), l = w ? lvl(w.pct) : 'ok', fast = limits.find(tooFast);
  const main = limits.find(x => x.id === 'plwk')?.reset || w?.reset;
  const head = l === 'crit' ? 'Almost out' : l === 'warn' ? 'Getting close' : fast ? 'Using it quickly' : 'On track';
  const say = l !== 'ok' ? `${w.label}: ${Math.max(0, Math.round(100 - w.pct))}% left${w.reset ? ', resets in ' + until(w.reset) : ''}.`
    : fast ? `${fast.label}: at this pace it runs out ${outAt(fast)}, ${until(fast.reset - runsOut(fast) + Date.now())} before it resets.` : main ? `You should reach ${whichReset(main)} reset with room to spare.` : w?.pct ? 'Plenty left.' : 'Nothing used yet.';
  return `<div class="hero${k === 'claude' && w && inUse(w) ? ' pulse' : ''}" data-p="hero" style="--d:-${Date.now() % 2800}ms"><div class="z">${ring(w?.pct)}</div><div><h1>${head}</h1><p>${esc(say)}</p></div>
    ${tip(APPS[k].name + (plan ? ', ' + cap(plan) + ' plan' : ''), w ? w.label + ' is the fullest' : 'Nothing used yet', [w && ['Left', Math.max(0, Math.round(100 - w.pct)) + '%'], w?.reset && ['Resets', cap(resetsAt(w.reset).replace('Resets ', ''))], ['Last read', ago(a.at)]])}</div>
    <div class="rows">${limits.map(row).join('')}</div>
    ${k === 'claude' ? `<div class="tiles">${sessionList()}${costCard()}</div>` : ''}
    ${k === 'claude' && tokens ? chart(tokens, tok, ' tokens') : a.data.days ? chart(a.data.days, usd, '') : Object.keys(peaks[k] || {}).length > 1 ? chart(peaks[k], v => v + '%', '', 100) : ''}
    ${hintLine(k, plan)}${app.key ? `<p class="hint"><button data-key="${k}">Change key or budget</button></p>` : ''}`;
}
// The Gemini API has no limit to fill, so its tab counts instead.
const many = (n, what) => `${n.toLocaleString('en-US')} ${what}${n === 1 ? '' : 's'}`;
function countsView({ models, days, project }) {
  const d = days[dkey(Date.now())] || { req: 0, in: 0, out: 0 }, kind = Object.values(days).some(x => x.out) ? 'out' : 'req';
  const rows = models.slice(0, 6).map((m, i) => `<div class="card r" data-p="m${i}" tabindex="0"><div class="t"><span>${esc(m.model)}</span><span class="z">${m.req.toLocaleString('en-US')}</span></div>${tip(m.model, many(m.req, 'request'), [['Today', m.today.toLocaleString('en-US')], ['Tokens in', tok(m.in)], ['Tokens out', tok(m.out)]], 'Last 14 days')}</div>`).join('');
  return `<div class="hero"><div><span class="plan">${esc(project)}</span><h1>${many(d.req, 'request')} today</h1><p>${tok(d.in)} tokens in, ${tok(d.out)} tokens out.</p></div></div>
    <div class="rows">${rows ? `<div class="s"><span>Last 14 days</span><span>Requests</span></div>${rows}` : '<div class="card r"><div class="t"><span>No use in the last 14 days</span></div></div>'}${models.length > 6 ? `<div class="s">${many(models.length - 6, 'more model')}</div>` : ''}</div>
    ${chart(Object.fromEntries(Object.entries(days).map(([t, x]) => [t, x[kind]])), v => kind === 'out' ? tok(v) + ' tokens out' : many(v, 'request'), '')}
    ${hintLine('gapi')}
    <p class="hint"><button data-project="">Change project</button></p>`;
}
let editKey = '';
function setup(k) {
  const a = A[k], app = APPS[k], c = a.code;
  if (app.key && (c === 'nokey' || !cfg[k].key)) return keyForm(k);
  if (!c) return `<div class="setup"><h1>Checking ${app.name}</h1><p>This takes a few seconds.</p></div>`;
  if (c === 'project') return `<form class="setup" data-form="gapi"><h1>Choose a project</h1><p>Pick the Google project your Gemini API key belongs to. Google AI Studio lists it beside the key.</p>
    <div class="f col"><label for="proj">Project</label><select id="proj">${(a.projects || []).map(p => `<option value="${esc(p.id)}">${esc(p.name === p.id ? p.id : `${p.name} (${p.id})`)}</option>`).join('')}</select></div>
    <div class="btns"><button class="go">Save</button><button type="button" data-remove="gapi">Remove Gemini API</button></div></form>`;
  const other = '<button data-project="">Change project</button>';
  const [h, p, b] = c === 'off' ? ['Turn on Cloud Monitoring', `Google keeps the counts in Cloud Monitoring, which is off for this project. <a href="https://console.cloud.google.com/apis/library/monitoring.googleapis.com?project=${encodeURIComponent(a.project || '')}" target="_blank">Turn it on in Google Cloud</a>, then press refresh.`, other]
    : c === 'denied' ? ["Can't see that project", esc(a.err) + '.', other]
    : c === 'missing' ? [`Set up ${app.name}`, `Usage is read through ${app.tool}, a free program from the makers of ${app.name}. Install it, sign in, and your usage appears here within a minute.`, `<button class="go" data-get="${k}">Get ${app.tool}</button>`]
    : c === 'old' ? [`Update ${app.tool}`, esc(a.err) + '.', `<button class="go" data-get="${k}">Get the update</button>`]
    : c === 'signedout' ? [`Sign in to ${app.name}`, `${esc(a.err)}. A sign-in window from ${app.tool} opens. Wedgetail never sees your password.${k === 'gapi' ? ' It asks Google\'s tool for a short-lived pass to read the counts, and never saves it.' : ''}`, `<button class="go" data-in="${k}">Sign in</button>`]
    : [`Can't read ${app.name}`, esc(a.err) + '. It tries again every minute.', app.key ? `<button data-key="${k}">Change key or budget</button>` : ''];
  return `<div class="setup"><h1>${h}</h1><p>${p}</p><div class="btns">${b}<button data-remove="${k}">Remove ${app.name}</button></div></div>`;
}
const keyForm = k => `<form class="setup" data-form="${k}"><h1>${cfg[k].key ? APPS[k].name : 'Connect ' + APPS[k].name}</h1><p>Create an ${esc(APPS[k].key)} at <a href="https://${APPS[k].site}" target="_blank">${APPS[k].site.split('/')[0]}</a>. It is encrypted on this computer and only sent to ${k === 'ant' ? 'Anthropic' : k === 'oai' ? 'OpenAI' : 'OpenRouter'}.</p>
  <div class="f col"><label for="key">Key</label><input id="key" type="password" autocomplete="off" spellcheck="false" placeholder="${cfg[k].key ? 'Saved. Paste a new one to replace it' : 'Paste your key'}"></div>
  <div class="f"><label for="bud">Monthly budget ($)</label><input id="bud" type="number" min="1" value="${cfg[k].budget}"></div>
  <div class="btns"><button class="go">Save</button><button type="button" data-remove="${k}">Remove ${APPS[k].name}</button></div></form>`;

const status = k => { const a = A[k]; return live(k) ? 'Connected' + (a.data.plan ? ', ' + cap(a.data.plan) + ' plan' : '') : a.code === 'missing' ? `Needs ${APPS[k].tool}` : a.err || (APPS[k].manual && !a.tried ? 'Read when you open its tab' : 'Checking…'); };
const appsView = () => `${cfg.apps.length ? '<h2 class="view-t">Add or remove apps</h2>' : '<h2 class="view-t">Which AI apps do you use?</h2><p class="hint">Add one to see how much of its limit you have used. You sign in with your own account, and nothing about you is collected.</p>'}<div class="card">${Object.entries(APPS).map(([k, v]) => { const on = cfg.apps.includes(k);
  return `<div class="app" data-p="a-${k}">${logo(k)}<div><b>${v.name}</b><span>${esc(on ? status(k) : v.by)}</span></div>${on ? `<button data-remove="${k}" aria-label="Remove ${v.name}">Remove</button>` : `<button class="go" data-add="${k}" aria-label="Add ${v.name}">Add</button>`}</div>`; }).join('')}</div>
  ${cfg.apps.length ? '<p class="hint">Removing an app stops tracking it and deletes any key and history kept for it here. Your account isn\'t touched.</p>' : ''}`;
const settingsView = () => `<h2 class="view-t">Settings</h2><div class="card">
  <div class="f"><label for="theme">Colours</label><select id="theme"><option value="system">Match Windows</option><option value="light">Light</option><option value="dark">Dark</option></select></div>
  <div class="f"><label for="warn">Warn me at (%)</label><input type="number" id="warn" min="10" max="99" value="${cfg.warn}"></div>
  <div class="f"><label for="crit">Urgent warning at (%)</label><input type="number" id="crit" min="10" max="100" value="${cfg.crit}"></div>
  <div class="f"><label for="back">Tell me when a used-up limit is back</label><select id="back"><option value="1">On</option><option value=""${cfg.back ? '' : ' selected'}>Off</option></select></div>
  <div class="f"><label for="boot">Start with Windows</label><select id="boot"><option value="1">On</option><option value="">Off</option></select></div>
  <div class="f"><label for="auto">Update by itself</label><select id="auto"><option value="1">On</option><option value="">Off</option></select></div>
  <div class="f"><span id="upsay" class="mut"></span><button id="upnow" data-check="1">Check now</button></div>
  <div class="f"><span>Tracked apps</span><button data-view="+">Add or remove</button></div>
  <div class="f"><span>Something wrong?</span><button data-bug="1" title="Opens the report form on GitHub. Nothing is sent until you submit it.">Report a bug</button></div></div>
  <p class="hint">To move the window, drag the bar at the top. Quit is in the tray icon's right-click menu.</p>
  <p class="hint">This is a beta. Claude is the best tested; the other AI apps have had little or no testing with real accounts, so please report anything that looks wrong.</p>
  <p class="hint">Private by design: a standalone app that collects no data about you. <a href="https://wedgetailai.app" target="_blank">Wedgetail AI</a> is open source, and <a href="https://github.com/Straategem/wedgetail-ai-usage-tracker/issues/new/choose" target="_blank">ideas for making it better</a> are welcome.</p>`;

// A redraw replaces every button, so the one in use by keyboard gets its focus back.
function held() {
  const f = document.activeElement; if (!f || f === document.body || f.closest('nav,footer')) return () => {};
  const at = f.id ? '#' + CSS.escape(f.id) : ['data-p', 'data-view', 'data-remove', 'data-add', 'data-key', 'data-get', 'data-in'].filter(n => f.hasAttribute(n)).map(n => `[${n}="${CSS.escape(f.getAttribute(n))}"]`).join('');
  return () => { if (at && !f.isConnected) document.querySelector(at)?.focus({ preventScroll: true }); };
}
function render(force) {
  const refocus = held();
  if (!['+', 'set'].includes(view) && !cfg.apps.includes(view)) view = cfg.apps[0] || '+';
  $('tabs').innerHTML = cfg.apps.map(k => { const w = top(k); return `<button role="tab" data-view="${k}" data-p="t-${k}" aria-label="${APPS[k].name}${w ? `, ${Math.round(w.pct)}% used` : ''}" aria-selected="${view === k}">${logo(k)}${view === k ? APPS[k].name : ''}<i${k === 'claude' && working().length ? ' class="pulse"' : ''} style="${beat()};${w ? 'background:' + heat(w.pct / 100) : ''}"></i>${view === k ? '' : tip(APPS[k].name, w ? Math.round(w.pct) + '% used' : status(k), [w && ['Fullest limit', w.label], w?.reset && ['Resets', cap(resetsAt(w.reset).replace('Resets ', ''))]])}</button>`; }).join('')
    + `<button class="add" data-view="+" data-p="t-add" aria-label="Add or remove apps" title="Add or remove apps" role="tab" aria-selected="${view === '+'}"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>`;
  $('bSet').setAttribute('aria-pressed', view === 'set');
  $('upd').textContent = busy && !lastAt ? 'Loading…' : lastAt ? 'Updated ' + ago(lastAt) : '';
  // A background refresh must not wipe a form someone is filling in.
  const typing = $('view').querySelector('form,#warn') && $('view').dataset.v === view;
  if (force === true || !typing) {
    $('view').innerHTML = view === '+' ? appsView() : view === 'set' ? settingsView() : editKey === view ? keyForm(view) : appView(view);
    $('view').dataset.v = view;
    if (view === 'set') showUpdate();
    if (view === 'set') W.startup().then(s => { if ($('boot')) { $('boot').value = s.on ? '1' : ''; $('boot').disabled = !s.can; } });
    if (view === 'set') W.theme().then(t => { if ($('theme')) $('theme').value = t; });
  }
  refocus(); relift();
  fit();
}
async function showUpdate() {
  const u = await W.update().catch(() => null); if (!u) return;
  const ready = u.status === 'ready';
  $('up').hidden = !ready; $('up').firstElementChild.textContent = ready ? `Version ${u.version} is ready` : '';
  if ($('auto')) {
    $('auto').value = u.auto ? '1' : '';
    $('upsay').textContent = `Version ${u.current}` + ({ checking: ', checking…', downloading: `, downloading ${u.version}…`, ready: `, ${u.version} is ready`, latest: ', up to date', failed: ", couldn't check just now" }[u.status] || '');
    $('upnow').disabled = ['checking', 'downloading', 'ready', 'off'].includes(u.status);
  }
  fit();
}
function fit() { requestAnimationFrame(() => W.size(Math.ceil($('app').scrollHeight))); }
new ResizeObserver(fit).observe($('view')); document.fonts?.ready.then(fit);

// ---------- hovering ----------
// Anything marked data-p tilts towards the mouse and stands out. If it holds a .more, that shows in the hover card.
let up = null, box = null, mouse = null;
const pop = $('pop');
function lift(el, at) {
  if (el !== up) {
    up?.classList.remove('up'); up = el;
    const more = el?.querySelector(':scope > .more');
    if (el) { box = el.getBoundingClientRect(); el.classList.add('up'); }
    pop.classList.toggle('on', !!more);
    if (more) {
      pop.innerHTML = more.innerHTML;
      const w = pop.offsetWidth, h = pop.offsetHeight, W0 = innerWidth, H0 = innerHeight, gap = 12;
      const over = box.top - h - gap, under = box.bottom + gap, below = over < 8 && under + h <= H0 - 8;
      pop.style.left = Math.max(12, Math.min(W0 - w - 12, box.left + box.width / 2 - w / 2)) + 'px';
      pop.style.top = (below ? under : Math.max(8, over)) + 'px';
    }
  }
  if (el) {
    const x = at ? (at.x - box.left) / box.width - .5 : 0, y = at ? (at.y - box.top) / box.height - .5 : 0;
    el.style.setProperty('--ry', (x * 12).toFixed(1) + 'deg'); el.style.setProperty('--rx', (-y * 16).toFixed(1) + 'deg');
  }
}
// A redraw replaces what was lifted, so lift its replacement at once.
function relift() {
  if (!up || up.isConnected) return;
  const same = document.querySelector(`[data-p="${CSS.escape(up.dataset.p)}"]`);
  up = null; lift(same, mouse);
}
$('app').addEventListener('mousemove', e => { mouse = { x: e.clientX, y: e.clientY }; lift(e.target.closest('[data-p]'), mouse); });
document.documentElement.addEventListener('mouseleave', () => { mouse = null; lift(null); });
$('app').addEventListener('scroll', () => lift(null));
$('app').addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) { mouse = null; lift(e.target.closest('[data-p]')); } });
$('app').addEventListener('focusout', () => { if (!mouse) lift(null); });
addEventListener('keydown', e => {
  if (e.key === 'Escape') lift(null);
  if (e.key === 'F5' || (e.ctrlKey && e.key === 'r')) { e.preventDefault(); refresh(true); }
  if (e.ctrlKey && e.key === ',') show('set');
  const all = [...cfg.apps, '+'];
  if (e.ctrlKey && /^[1-9]$/.test(e.key) && all[e.key - 1]) show(all[e.key - 1]);
  const on = e.target.closest?.('#tabs [data-view]'), step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (on && step) { const v = all[(all.indexOf(on.dataset.view) + step + all.length) % all.length]; show(v); document.querySelector(`#tabs [data-view="${v}"]`)?.focus(); }
});

// ---------- clicks ----------
const show = v => { view = v; lift(null); editKey = ''; $('note').textContent = ''; $('app').scrollTop = 0; try { localStorage.setItem('tab', v); } catch { /* not saved */ } render(true); openManual(v); };
// Reads an app that is never read in the background, at most once a minute.
const openManual = k => { if (APPS[k]?.manual && Date.now() - A[k].tried > 60e3) readApp(k, true).then(() => { render(); alerts(); tray(); }); };
$('app').addEventListener('click', async e => {
  const d = e.target.closest('button')?.dataset; if (!d) return;
  if (d.view) show(d.view);
  if (d.project != null) { cfg.gapi.project = ''; Object.assign(A.gapi, { data: null, code: '', err: '' }); await saveConfig(); render(true); refresh(true); }
  if (d.key) { editKey = d.key; render(true); }
  if (d.get) W.getTool(d.get);
  if (d.check) W.checkUpdate();
  if (d.bug) $('bug').click();
  if (d.install) W.installUpdate();
  if (d.in) { const r = await W.signIn(d.in); note(r.error || 'Finish signing in in the window that opened.'); }
  if (d.add) { cfg.apps.push(d.add); A[d.add].tried = 0; await saveConfig(); show(d.add); refresh(); openManual(d.add); }
  if (d.remove) {
    cfg.apps = cfg.apps.filter(k => k !== d.remove);
    if (cfg[d.remove]?.key) { cfg[d.remove].key = false; await W.setKey(d.remove, ''); }
    if (d.remove === 'gapi') cfg.gapi.project = '';
    if (peaks[d.remove]) { delete peaks[d.remove]; save('history', peaks); }
    Object.assign(A[d.remove], { at: 0, tried: 0, data: null, err: '', code: '' });
    await saveConfig(); show('+'); tray();
  }
});
$('view').addEventListener('submit', async e => {
  e.preventDefault(); const k = e.target.dataset.form;
  if (k === 'gapi') { cfg.gapi.project = $('proj').value; Object.assign(A.gapi, { data: null, code: '', err: '' }); await saveConfig(); render(true); return refresh(true); }
  const key = $('key').value.trim();
  if (key) try { await W.setKey(k, key); cfg[k].key = true; } catch (err) { return note(clean(err)); }
  cfg[k].budget = Math.max(1, +$('bud').value || DEF[k].budget);
  await saveConfig();
  if (cfg[k].key) { Object.assign(A[k], { data: null, code: '', err: '' }); editKey = ''; render(true); refresh(true); }
});
$('view').addEventListener('change', async e => {
  const id = e.target.id;
  if (id === 'auto') { await W.autoUpdate(!!e.target.value); return showUpdate(); }
  if (id === 'theme') return W.setTheme(e.target.value);
  if (id === 'back') { cfg.back = !!e.target.value; return saveConfig(); }
  if (id === 'boot') return W.setStartup(!!e.target.value);
  if (id === 'warn' || id === 'crit') { // the urgent one always comes after the first
    cfg[id] = Math.round(Math.max(id === 'warn' ? 10 : 11, Math.min(id === 'warn' ? 99 : 100, +e.target.value || DEF[id])));
    if (cfg.crit <= cfg.warn) { if (id === 'warn') cfg.crit = cfg.warn + 1; else cfg.warn = cfg.crit - 1; }
    $('warn').value = cfg.warn; $('crit').value = cfg.crit;
    await saveConfig(); alerts(); tray();
  }
});
$('bRefresh').onclick = () => refresh(true);
$('bSet').onclick = () => show(view === 'set' ? cfg.apps[0] || '+' : 'set');
$('bBack').onclick = () => W.back();
$('bClose').onclick = () => W.hide();
W.onDrag(on => { document.body.classList.toggle('dragging', on); if (on) lift(null); });
const pinned = on => $('bPin').setAttribute('aria-pressed', on);
$('bPin').onclick = () => W.top($('bPin').getAttribute('aria-pressed') !== 'true');

// ---------- warnings and tray ----------
const tracked = () => cfg.apps.flatMap(k => limitsOf(k));
async function alerts() {
  let changed = false;
  for (const l of tracked()) {
    const now = lvl(l.pct), was = log.fired[l.id];
    if (now === 'ok') {
      if (was === 'crit' && cfg.back) W.notify(`${l.name} is back: ${Math.max(0, Math.round(100 - l.pct))}% left.`).catch(() => {});
      if (was) { delete log.fired[l.id]; changed = true; }
      continue;
    }
    if (was === now || (was === 'crit' && now === 'warn')) continue;
    log.fired[l.id] = now; changed = true;
    W.notify(`${now === 'crit' ? '⚠ ' : ''}${l.name} is at ${Math.round(l.pct)}%. ${Math.max(0, Math.round(100 - l.pct))}% left${l.reset ? ', resets in ' + until(l.reset) : ''}.`).catch(() => {});
  }
  if (changed) save('log', log);
}
// Says so when an app that used to work has had no good reading for an hour: at most once a day for each app.
function health(now = Date.now(), online = navigator.onLine) {
  let changed = false;
  for (const k of cfg.apps) {
    const a = A[k], name = APPS[k].name;
    if (a.at && !a.code) { if (!log.ok[k] || log.sick[k]) { log.ok[k] = 1; delete log.sick[k]; changed = true; } continue; }
    if (!online || !log.ok[k] || APPS[k].manual || !a.badAt || a.bad < 4 || now - a.badAt < H || now - (log.sick[k] || 0) < DAY) continue;
    log.sick[k] = now; changed = true;
    W.notify(`${name} hasn't been read for an hour. Open its tab to see why.${['signedout', 'nokey', 'missing'].includes(a.code) ? '' : ` ${APPS[k].tool || name} may have changed, so check for a Wedgetail update in Settings.`}`).catch(() => {});
  }
  if (changed) save('log', log);
}
// A tiny version of the eye: a navy disc, the colours up to the figure, and the pupil.
function trayIcon(p) {
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), a = x => (x * 2 - .5) * Math.PI;
  const disc = (r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(16, 16, r, 0, Math.PI * 2); g.fill(); };
  const f = Math.max(.03, Math.min(1, p / 100)), N = 10;
  disc(16, '#1f4f82');
  for (let i = 0; i < N && i / N < f; i++) { g.fillStyle = heat(i / (N - 1) * .95); g.beginPath(); g.moveTo(16, 16); g.arc(16, 16, 14.5, a(i / N), a(Math.min(f, (i + 1) / N))); g.fill(); }
  disc(7, '#101f45');
  return c.toDataURL('image/png');
}
function tray() {
  const all = tracked(), w = all.reduce((a, l) => !a || l.pct > a.pct ? l : a, null);
  const n = cfg.apps.includes('claude') ? working().length : 0;
  W.tray({ icon: trayIcon(w?.pct || 0), toolTip: w ? `${w.name}: ${Math.round(w.pct)}% used${n ? `, ${n} Claude session${n > 1 ? 's' : ''} working` : ''}` : 'Wedgetail AI',
    menu: [...all.map(l => ({ label: `${l.name}: ${Math.round(l.pct)}%`, enabled: false })), { type: 'separator' }, { id: 'refresh', label: 'Refresh now' }] }).catch(() => {});
}

// ---------- start ----------
W.onTray(id => { if (id === 'refresh') refresh(true); });
W.onRefresh(() => refresh()); W.onTop(pinned); W.isTop().then(pinned);
W.onUpdate(showUpdate); showUpdate();
W.onTheme(t => { if ($('theme')) $('theme').value = t; });
await loadConfig();
W.onSessions(s => { const was = working().length; sessions = s; render(); tray(); if (working().length > was && !busy) readTokens().then(render, () => {}); });
sessions = await W.sessions().catch(() => []);
log = { fired: {}, sick: {}, ok: {}, ...await load('log', {}) }; peaks = await load('history', {});
try { view = localStorage.getItem('tab') || ''; } catch { /* start on the first tab */ }
if (view === 'set' || view === '+') view = '';
render(); refresh();
setInterval(refresh, 60e3);
W.update().then(u => { $('ver').textContent = 'BETA ' + u.current; document.title = 'Wedgetail AI BETA ' + u.current; }).catch(() => {});
setInterval(() => { if (lastAt && !busy) $('upd').textContent = 'Updated ' + ago(lastAt); }, 30e3);
