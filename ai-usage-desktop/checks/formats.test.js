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
