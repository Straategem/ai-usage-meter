// API keys: encrypted by Windows for this user, and only ever added to a request here. The page can save or
// remove a key and ask whether there is one, but can never read one back.
const { safeStorage } = require('electron');
const path = require('path'), files = require('./files'), body = require('./body');
const API = {
  openrouter: { url: 'https://openrouter.ai/api/v1/key', head: k => ({ authorization: 'Bearer ' + k }) },
  ant: { url: 'https://api.anthropic.com/v1/organizations/cost_report', head: k => ({ 'x-api-key': k, 'anthropic-version': '2023-06-01' }) },
  oai: { url: 'https://api.openai.com/v1/organization/costs', head: k => ({ authorization: 'Bearer ' + k }) },
};
module.exports = dir => {
  const file = path.join(dir, 'keys.json'), old = path.join(dir, 'config.json');
  const load = () => files.readJSON(file, {});
  const known = k => { if (!Object.hasOwn(API, k)) throw new Error('Unknown service'); };
  async function set(k, value) {
    known(k);
    const all = await load();
    if (value) {
      // Anything else can't be a key, and would be quoted back in an error when it is used.
      if (!/^[\x21-\x7e]{8,500}$/.test(value)) throw new Error('That does not look like a key');
      if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error('Windows could not encrypt the key, so it was not saved');
      all[k] = (await safeStorage.encryptStringAsync(String(value))).toString('base64');
    } else delete all[k];
    await files.write(file, JSON.stringify(all));
  }
  return {
    set,
    has: async () => { const all = await load(); return Object.fromEntries(Object.keys(API).map(k => [k, !!all[k]])); },
    // Versions before 1.7 kept keys as plain text in the settings file.
    async move() {
      const c = await files.readJSON(old); if (!c) return;
      let changed = false;
      for (const k in API) if (c[k] && 'key' in c[k]) { if (c[k].key) await set(k, c[k].key); delete c[k].key; changed = true; }
      if (changed) await files.write(old, JSON.stringify(c, null, 1));
    },
    async get(k, query) {
      known(k);
      const all = await load(); if (!all[k]) throw new Error('No key yet');
      const { result: key } = await safeStorage.decryptStringAsync(Buffer.from(all[k], 'base64'));
      const url = new URL(API[k].url); url.search = String(query || '');
      const r = await fetch(url, { headers: API[k].head(key), redirect: 'error', signal: AbortSignal.timeout(25000) }).catch(() => { throw new Error('No answer from ' + url.hostname); }); // never the original error, which can quote the key
      const text = await body(r);
      try { return JSON.parse(text); } catch { throw new Error('HTTP ' + r.status + ': not JSON'); }
    },
  };
};
