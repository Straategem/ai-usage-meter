// Counts tokens in Claude Code's logs on this computer. The logs hold whole conversations, so they are
// opened here and nowhere else, and only counts leave this file: never any text.
const fs = require('fs/promises'), path = require('path');
const files = new Map(); // path: { pos, rest, ev }, so that only what was added since last time is read
const LF = 10, STEP = 1 << 20;

function count(line) {
  if (!line.includes('"usage"')) return null;
  let o; try { o = JSON.parse(line); } catch { return null; }
  const m = o.message, u = m?.usage, t = Date.parse(o.timestamp), n = x => (Number.isFinite(x) ? x : 0);
  if (!u || !t) return null;
  const all = n(u.cache_creation_input_tokens), w1 = Math.min(all, n(u.cache_creation?.ephemeral_1h_input_tokens));
  return { id: String(m.id || o.uuid || t), t, ses: String(o.sessionId || ''), model: String(m.model || '').slice(0, 60), effort: String(o.effort || '').slice(0, 20),
    in: n(u.input_tokens), out: n(u.output_tokens), read: n(u.cache_read_input_tokens), w5: all - w1, w1, search: n(u.server_tool_use?.web_search_requests), fast: u.speed === 'fast', us: u.inference_geo === 'us' };
}
async function follow(f, size) {
  let s = files.get(f);
  if (!s || size < s.pos) files.set(f, s = { pos: 0, rest: Buffer.alloc(0), ev: [] });
  if (size === s.pos) return s;
  const h = await fs.open(f, 'r');
  try {
    for (;;) {
      const { bytesRead, buffer } = await h.read(Buffer.allocUnsafe(STEP), 0, STEP, s.pos);
      if (!bytesRead) break;
      s.pos += bytesRead;
      let b = Buffer.concat([s.rest, buffer.subarray(0, bytesRead)]), from = 0;
      for (let i; (i = b.indexOf(LF, from)) >= 0; from = i + 1) { const e = count(b.toString('utf8', from, i)); if (e) s.ev.push(e); }
      s.rest = Buffer.from(b.subarray(from));
    }
  } finally { await h.close(); }
  return s;
}
// Every reply since a time, once each: a reply can be written more than once, and the last one counts.
async function readUsage(root, since) {
  const byId = new Map(), names = await fs.readdir(root, { recursive: true }).catch(() => []);
  for (const n of names) {
    if (!n.endsWith('.jsonl')) continue;
    const f = path.join(root, n), st = await fs.lstat(f).catch(() => null);
    // Links are skipped, so nothing outside this folder is ever opened.
    if (!st?.isFile() || st.mtimeMs < since) { files.delete(f); continue; }
    try { const s = await follow(f, st.size); s.ev = s.ev.filter(e => e.t > since); for (const e of s.ev) byId.set(e.id, e); } catch { /* read next time */ }
  }
  return [...byId.values()];
}
module.exports = { readUsage };
