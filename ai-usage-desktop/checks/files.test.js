// Settings files must come through crashes, overlaps and damage without losing anything.
const test = require('node:test'), a = require('node:assert/strict'), fs = require('fs/promises'), path = require('path'), os = require('os');
const { write, readJSON } = require('../files');
const dir = fs.mkdtemp(path.join(os.tmpdir(), 'wedgetail-test-'));
const at = async n => path.join(await dir, n);
test.after(async () => fs.rm(await dir, { recursive: true, force: true }));

test('Saves and reads back, making the folder if needed', async () => {
  const f = await at('new/config.json');
  a.equal(await readJSON(f, 'none'), 'none');
  await write(f, '{"a":1}'); a.deepEqual(await readJSON(f), { a: 1 });
});
test('Many saves at once end with the last one, whole', async () => {
  const f = await at('many.json');
  await Promise.all([...Array(40)].map((_, i) => write(f, JSON.stringify({ i, fill: 'x'.repeat(5000 - i * 100) }))));
  a.equal((await readJSON(f)).i, 39);
  a.deepEqual((await fs.readdir(await dir)).filter(n => n.endsWith('.new')), []);
});
test('A save cut off half way leaves the old settings alone', async () => {
  const f = await at('cut.json');
  await write(f, '{"apps":["claude"]}'); await fs.writeFile(f + '.new', '{"apps":["cl');
  a.deepEqual(await readJSON(f), { apps: ['claude'] });
});
test('A damaged file is set aside, not written over', async () => {
  const f = await at('bad.json');
  await fs.writeFile(f, '{"ant":"abc'); a.equal(await readJSON(f), null);
  await write(f, '{}'); a.equal(await fs.readFile(f + '.broken', 'utf8'), '{"ant":"abc');
});
test('One failed save does not block the next', async () => {
  const f = await at('folder.json'); await fs.mkdir(path.join(f, 'inside'), { recursive: true });
  await a.rejects(write(f, '1')); await fs.rm(f, { recursive: true });
  await write(f, '2'); a.equal(await readJSON(f), 2);
});
