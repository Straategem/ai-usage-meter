// How fast a limit is being used. l: { pct, reset, mins }, where mins is how long the whole limit lasts.
export const through = (l, now = Date.now()) => l.mins && l.reset ? Math.max(0, Math.min(1, 1 - (l.reset - now) / (l.mins * 6e4))) : null;
// When it would run out at the average pace so far, or null if the reset comes first or it is too early to say.
export function runsOut(l, now = Date.now()) {
  const f = through(l, now);
  if (!(f > .1) || l.pct < 10 || l.pct >= 100) return null;
  const at = now + (100 - l.pct) * (f * l.mins * 6e4 / l.pct);
  return at < l.reset ? at : null;
}
export const tooFast = l => runsOut(l) != null; // one argument only, so it is safe in find() and filter()
// Notes the fullest reading of the day. Keeps two months. Says whether anything changed.
export function notePeak(peaks, app, day, pct, keep = 60) {
  const own = peaks[app] ||= {}, p = Math.round(pct);
  if (!(p >= 0) || own[day] >= p) return false;
  own[day] = p;
  for (const old of Object.keys(own).sort().slice(0, -keep)) delete own[old];
  return true;
}
