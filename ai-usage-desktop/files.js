// Small settings files that survive a crash or power cut: each is written beside the old one, then swapped in.
// Writes to one file wait their turn. A file that can't be read is set aside, never written over.
const fs = require('fs/promises'), path = require('path');
const line = new Map();
const wait = ms => new Promise(r => setTimeout(r, ms));

async function swap(file, text) {
  const temp = file + '.new';
  await fs.mkdir(path.dirname(file), { recursive: true });
  const h = await fs.open(temp, 'w');
  try { await h.writeFile(text); await h.sync(); } finally { await h.close(); }
  for (let i = 0; ; i++) {
    try { return await fs.rename(temp, file); } catch (e) { // a virus scanner or sync tool may hold it for a moment
      if (i === 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      await wait(40 * (i + 1));
    }
  }
}
function write(file, text) {
  const next = (line.get(file) || Promise.resolve()).catch(() => {}).then(() => swap(file, text));
  line.set(file, next);
  return next;
}
async function readJSON(file, none = null) {
  await (line.get(file) || Promise.resolve()).catch(() => {});
  let text;
  try { text = await fs.readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return none; throw e; }
  try { return JSON.parse(text); } catch { await fs.rename(file, file + '.broken').catch(() => {}); return none; }
}
module.exports = { write, readJSON };
