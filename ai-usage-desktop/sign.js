// For the maker: signs dist/latest.yml after a build, so installed copies accept the update. Run: npm run sign
const crypto = require('crypto'), fs = require('fs'), path = require('path'), os = require('os');
const { trusted, fingerprint, message } = require('./signed');
const yml = path.join(__dirname, 'dist', 'latest.yml'), key = process.env.WEDGETAIL_SIGNING_KEY || path.join(os.homedir(), '.wedgetail-signing', 'update-key.pem');
const text = fs.readFileSync(yml, 'utf8').replace(/^signature:.*\r?\n?/m, ''), one = r => r.exec(text)[1];
const version = one(/^version: (\S+)/m), url = one(/^ +- url: (\S+)/m), sha512 = one(/^ +sha512: (\S+)/m);
if (fingerprint(path.join(__dirname, 'dist', url)) !== sha512) throw new Error('latest.yml does not match the installer');
const signature = crypto.sign(null, message(version, sha512), fs.readFileSync(key)).toString('base64');
trusted({ version, files: [{ url, sha512 }], signature }); // the same check the app makes
fs.writeFileSync(yml, text.trimEnd() + `\nsignature: '${signature}'\n`);
console.log('Signed', version);
