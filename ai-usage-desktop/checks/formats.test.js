// Checks the readers against sample answers, good and bad. Run with: npm test
const test = require('node:test'), a = require('node:assert/strict');
const L = require('../limits');
const iso = h => new Date(Date.now() + h * 36e5).toISOString(), secs = h => Math.floor(Date.now() / 1000 + h * 3600);
const code = c => e => e.code === c;

const claude = (x = {}) => ({ subscription_type: 'max', rate_limits: {
  five_hour: { utilization: 4, resets_at: iso(4) }, seven_day: { utilization: 20, resets_at: iso(21) },
  limits: [{ kind: 'session', group: 'session', percent: 4, resets_at: iso(4) }, { kind: 'weekly_all', group: 'weekly', percent: 20, resets_at: iso(21) },
    { kind: 'weekly_scoped', group: 'weekly', percent: 6, resets_at: iso(21), scope: { model: { display_name: 'Fable' } } }],
  spend: { used: { amount_minor: 0, exponent: 2, currency: 'AUD' }, limit: { amount_minor: 5000, exponent: 2, currency: 'AUD' }, percent: 0 }, ...x } });
test('Claude', () => {
  const r = L.sane(L.parseClaude(claude()));
  a.deepEqual(r.limits.map(l => [l.label, l.pct]), [['Current session', 4], ['This week', 20], ['This week, Fable', 6], ['Usage credits', 0]]);
  a.deepEqual(L.parseClaude(claude({ limits: [] })).limits.slice(0, 2).map(l => l.pct), [4, 20]); // the older form
  a.throws(() => L.parseClaude({ rate_limits: null }), code('signedout'));
  a.throws(() => L.parseClaude(claude({ limits: [], five_hour: null, seven_day: null })), code('none'));
  a.throws(() => L.parseClaude(claude({ five_hour: { utilization: 60, resets_at: iso(4) } })), code('odd')); // its two figures disagree
});
test('ChatGPT', () => {
  const r = L.sane(L.parseChatGPT({ rateLimits: { planType: 'plus' }, rateLimitsByLimitId: { codex: { primary: { usedPercent: 12, windowDurationMins: 300, resetsAt: secs(3) }, secondary: { usedPercent: 40, windowDurationMins: 10080, resetsAt: secs(70) } } } }));
  a.deepEqual(r.limits.map(l => [l.label, l.pct]), [['5-hour', 12], ['This week', 40]]);
  a.throws(() => L.parseChatGPT({}), code('none'));
});
test('Copilot', () => {
  const r = L.sane(L.parseCopilot({ quotaSnapshots: { chat: { entitlementRequests: 200, usedRequests: 50, remainingPercentage: 75, hasQuota: true, resetDate: iso(70) }, completions: { isUnlimitedEntitlement: true, entitlementRequests: -1, remainingPercentage: 100 } } }));
  a.deepEqual(r.limits.map(l => [l.label, l.pct, l.text]), [['Chat and agents', 25, '50 of 200 used']]);
});
test('Grok', () => {
  a.equal(L.sane(L.parseGrok({ status: 'ok', period: 'weekly', usedPercent: 42.5, resetsAt: iso(70) })).limits[0].pct, 42.5);
  a.throws(() => L.parseGrok({ status: 'ok' }), code('failed'));
});
test('Gemini', () => {
  const r = L.sane(L.parseGemini({ status: 'SUCCESS', command: { name: 'usage', data: { groups: [{ name: 'Gemini Models', buckets: [{ id: 'w', window: 'weekly', remaining_fraction: .63, reset_time: iso(50) }, { id: 'x', window: '5h', disabled: true }] }] } } }));
  a.deepEqual(r.limits.map(l => [l.label, Math.round(l.pct)]), [['This week', 37]]);
  a.throws(() => L.parseGemini({ status: 'ERROR' }), code('failed'));
});
test('Numbers that cannot be right are refused', () => {
  const one = x => () => L.sane({ limits: [{ id: 'a', pct: 10, reset: null, mins: 300, ...x }] });
  a.doesNotThrow(one({})); a.doesNotThrow(one({ pct: 104, reset: Date.now() + 4 * 36e5 }));
  for (const x of [{ pct: -3 }, { pct: 4200 }, { pct: NaN }, { reset: Date.now() + 40 * 864e5 }, { reset: Date.now() - 3 * 864e5 }]) a.throws(one(x), code('odd'));
});
test('Gemini API', async () => {
  const { parseGapi, readGapi } = require('../gapi'), now = new Date(2026, 5, 15, 12).getTime(), H = 36e5;
  const s = (model, limit, ...v) => ({ metric: { labels: { model, limit_name: limit } }, points: v.map(([ago, n]) => ({ interval: { startTime: new Date(now - (ago + 1) * H).toISOString(), endTime: new Date(now - ago * H).toISOString() }, value: { int64Value: String(n) } })) });
  const r = parseGapi([{ kind: 'req', series: [s('models/flash', 'PerMinute', [0, 5], [24, 7]), s('models/flash', 'PerDay', [0, 5], [24, 7])] }, { kind: 'req', series: [] }, { kind: 'out', series: [s('flash', '', [0, 900])] }], now);
  a.deepEqual(r.models, [{ model: 'flash', req: 12, in: 0, out: 900, today: 5 }]); // the same requests under two limits count once
  a.equal(r.days['2026-06-14'].req, 7);
  a.throws(() => parseGapi([{ kind: 'req', series: [s('x', '', [0, 'many'])] }]), code('odd'));
  // The whole read, with a stand-in for Google's tool and service.
  const real = globalThis.fetch, sent = []; let status = 200, body = { timeSeries: [] };
  globalThis.fetch = async (u, o) => { sent.push([new URL(u), o]); return new Response(JSON.stringify(body), { status }); };
  const run = projects => async args => args[0] === 'projects' ? { json: projects, text: '' } : { out: 'fake-pass-for-the-test-only\r\n', text: '' };
  try {
    a.deepEqual((await readGapi(run(), 'my-project')).models, []);
    a.ok(sent.every(([u, o]) => u.hostname === 'monitoring.googleapis.com' && !u.href.includes('fake-pass') && o.redirect === 'error'));
    a.equal((await readGapi(run([{ projectId: 'only-one' }]), '')).project, 'only-one');
    await a.rejects(readGapi(run([{ projectId: 'one-a' }, { projectId: 'two-b' }]), ''), e => e.code === 'project' && e.projects.length === 2);
    await a.rejects(readGapi(run(), '../etc'), code('failed'));
    await a.rejects(readGapi(async () => ({ out: '', text: 'gcloud auth login' }), 'my-project'), code('signedout'));
    status = 404; a.deepEqual((await readGapi(run(), 'my-project')).models, []);
    status = 401; await a.rejects(readGapi(run(), 'my-project'), code('signedout'));
    status = 403; body = { error: { details: [{ reason: 'SERVICE_DISABLED' }] } }; await a.rejects(readGapi(run(), 'my-project'), code('off'));
    body = {}; await a.rejects(readGapi(run(), 'my-project'), code('denied'));
  } finally { globalThis.fetch = real; }
});
