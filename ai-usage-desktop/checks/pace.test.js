const test = require('node:test'), a = require('node:assert/strict');
const { through, runsOut, tooFast, notePeak } = require('../pace.js');
const now = Date.UTC(2026, 5, 15, 12), M = 6e4, five = (pct, gone) => ({ pct, mins: 300, reset: now + (300 - gone) * M });

test('How far through', () => {
  a.equal(through(five(0, 150), now), .5); a.equal(through({ pct: 5, reset: null, mins: 300 }, now), null);
  a.equal(through({ pct: 5, reset: now - M, mins: 300 }, now), 1);
});
test('When it runs out', () => {
  a.equal(runsOut(five(50, 100), now), now + 100 * M); // half in 100 minutes: the rest in another 100
  a.equal(runsOut(five(50, 150), now), null); // exactly on pace
  a.equal(runsOut(five(20, 150), now), null); // slow
  a.equal(runsOut(five(40, 20), now), null); // too early to say
  a.equal(runsOut(five(100, 100), now), null); // already gone
  a.equal(runsOut({ pct: 60, reset: null, mins: null }, now), null);
  const live = (pct, gone) => ({ pct, mins: 300, reset: Date.now() + (300 - gone) * M });
  a.deepEqual([live(5, 100), live(50, 100)].find(tooFast)?.pct, 50); // used in find(), which passes more than the limit
  a.equal([live(5, 100)].find(tooFast), undefined);
});
test('Daily history', () => {
  const p = {};
  a.equal(notePeak(p, 'chatgpt', '2026-06-01', 12.4), true); a.equal(notePeak(p, 'chatgpt', '2026-06-01', 11), false);
  a.equal(notePeak(p, 'chatgpt', '2026-06-01', 40), true); a.equal(p.chatgpt['2026-06-01'], 40);
  a.equal(notePeak(p, 'chatgpt', '2026-06-02', NaN), false);
  for (let i = 0; i < 80; i++) notePeak(p, 'grok', new Date(now + i * 864e5).toISOString().slice(0, 10), i);
  a.equal(Object.keys(p.grok).length, 60); a.equal(p.grok['2026-06-15'], undefined);
});
