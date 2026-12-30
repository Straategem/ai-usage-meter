// Updates are only trusted if they carry a signature made with the project's private key, which is kept off GitHub.
// So someone who broke into the GitHub account still could not get this app to install anything.
const crypto = require('crypto'), fs = require('fs');
const PUBLIC = 'MCowBQYDK2VwAyEART0iJymSY/sHAHBLXbgo7CUHtaq8VLvfdTRYIHtMejo=';
const message = (version, sha512) => Buffer.from(`Wedgetail AI update\n${version}\n${sha512}`);

// info: what latest.yml says. Gives the fingerprint the installer must have, or throws.
function trusted(info, key = PUBLIC) {
  const f = info?.files?.[0];
  // Exactly one installer, described in the one way that is checked. Anything extra could bring in an unchecked file.
  if (info?.files?.length !== 1 || info.packages || f.sha2 || f.isAdminRightsRequired || !/^[\w.-]+\.exe$/.test(f.url) || !/^[A-Za-z0-9+/]{86}==$/.test(f.sha512) || typeof info.version !== 'string') throw new Error('Unexpected update');
  const pub = crypto.createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' });
  if (typeof info.signature !== 'string' || !crypto.verify(null, message(info.version, f.sha512), pub, Buffer.from(info.signature, 'base64'))) throw new Error('Not signed by Wedgetail');
  return f.sha512;
}
function fingerprint(file) {
  const h = crypto.createHash('sha512'), fd = fs.openSync(file, 'r'), b = Buffer.allocUnsafe(1 << 20);
  try { for (let n; (n = fs.readSync(fd, b)) > 0;) h.update(b.subarray(0, n)); } finally { fs.closeSync(fd); }
  return h.digest('base64');
}
module.exports = { trusted, fingerprint, message, PUBLIC };
