// Asks each maker's newest tool for its limits through the app's own readers. Run with: npm run check
// On GitHub nobody is signed in, so the right answer is "not signed in", given in the form the app expects.
// It never prints anyone's numbers. Exits with 1 if a tool no longer answers as expected.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { SERVICES, sane } = require('../limits');

const run = (exe, args, cwd) => { const cmd = /\.cmd$/i.test(exe); return execFileSync(cmd ? `"${exe}"` : exe, args, { cwd, shell: cmd, encoding: 'utf8', timeout: 60000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); };
const TOOL = { claude: 'Claude Code', chatgpt: 'Codex', copilot: 'Copilot CLI', grok: 'Grok Build', gemini: 'Antigravity CLI', prices: 'Claude API prices' };
const MUST = {
  // Names of the fields the app reads, which a signed-out answer does not show.
  claude(exe) {
    const real = /\.cmd$/i.test(exe) ? path.join(path.dirname(exe), 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe') : exe;
    if (!fs.existsSync(real)) throw new Error('could not find the program file to look inside');
    const b = fs.readFileSync(real);
    return ['rate_limits_available', 'five_hour', 'seven_day', 'weekly_scoped', 'resets_at'].filter(w => !b.includes(w));
  },
  chatgpt(exe, dir) {
    const out = path.join(dir, 'schema');
    run(exe, ['app-server', 'generate-json-schema', '--out', out], dir);
    const s = fs.readFileSync(path.join(out, 'v2', 'GetAccountRateLimitsResponse.json'), 'utf8');
    return ['rateLimitsByLimitId', 'usedPercent', 'windowDurationMins', 'resetsAt', 'primary', 'secondary', 'planType'].filter(w => !s.includes(`"${w}"`));
  },
};

async function one(k, dir) {
  const exe = SERVICES[k].find();
  if (!exe) return { ok: false, version: '', say: 'could not be installed or found' };
  let version = ''; try { version = run(exe, ['--version'], dir).trim().split('\n')[0].slice(0, 60); } catch { /* shown as blank */ }
  let say = '';
  for (let i = 0; i < 3; i++) { // a slow start or a dropped connection is not a change of format
    try { sane(await SERVICES[k].read(dir)); say = ''; break; } catch (e) { say = e.code === 'signedout' ? '' : `${e.code || 'error'}: ${e.message}`; if (!say) break; }
  }
  if (!say && MUST[k]) try { const gone = MUST[k](exe, dir); if (gone.length) say = 'no longer mentions ' + gone.join(', '); } catch (e) { say = 'its format could not be checked: ' + e.message.split('\n')[0]; }
  return { ok: !say, version, say: say || 'answers as expected' };
}

// The cost estimate's price table against Anthropic's own page.
async function prices() {
  const { PRICES, LONG } = await import('../prices.js'), wrong = [], seen = new Set();
  let page; for (let i = 0; i < 3 && !page; i++) page = await fetch('https://platform.claude.com/docs/en/about-claude/pricing.md', { signal: AbortSignal.timeout(20000) }).then(r => r.ok ? r.text() : '').catch(() => '');
  if (!page) return { ok: false, version: '', say: "could not open Anthropic's price page" };
  for (const line of page.split('\n')) {
    const c = line.split('|').map(x => x.trim()), $ = i => +(/^\$([\d.]+) \/ MTok/.exec(c[i] || '')?.[1] ?? NaN), name = /^Claude (\w+) ([\d.]+)/.exec(c[1] || '');
    if (!name || c.length !== 8 || !Number.isFinite($(6)) || /retired/i.test(c[1])) continue;
    const m = (name[1] + '-' + name[2].replace('.', '-')).toLowerCase(), have = /prompts over/.test(c[1]) ? LONG[m]?.[1] : PRICES[m];
    seen.add(m);
    if (!have) wrong.push(m + ' is missing');
    else if ([$(2), $(6), $(5)].some((v, i) => Math.abs(v - have[i]) > 1e-9) || Math.abs($(3) - have[0] * 1.25) > 1e-9 || Math.abs($(4) - have[0] * 2) > 1e-9) wrong.push(m + ' has changed');
  }
  if (seen.size < 5) wrong.push('the page has a new layout');
  return { ok: !wrong.length, version: '', say: wrong.join(', ') || `${seen.size} models match` };
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wedgetail-')), want = process.argv[2] ? process.argv[2].split(',') : Object.keys(TOOL);
  const got = await Promise.all(want.map(async k => [k, k === 'prices' ? await prices() : await one(k, dir)]));
  const text = ['| Tool | Version | Result |', '| --- | --- | --- |', ...got.map(([k, r]) => `| ${TOOL[k]} | ${r.version.replace(/[|`<>]/g, '')} | ${r.ok ? 'OK' : '**Problem**'}: ${r.say.replace(/[|`<>]/g, '').slice(0, 300)} |`)].join('\n');
  console.log(text);
  fs.writeFileSync(path.join(__dirname, 'result.md'), text + '\n');
  process.exit(got.every(([, r]) => r.ok) ? 0 : 1);
})();
