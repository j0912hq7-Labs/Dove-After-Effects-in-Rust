/* Optional local Windows helper. The panel falls back to the previous OS query
   if the compiled build is absent, different, late or unreadable. */
'use strict';
var fs = require('fs'), path = require('path'), crypto = require('crypto');
var verifiedSha = '7bdd4f08db44344b52e300e2fc68c0ffe46c47983635a8ca7347fbf6fb0a5525';
function parse(s) {
  var m = /^DOVE_MEM_V1 (\d{1,16}) (\d{1,16})$/.exec(String(s).trim());
  if (!m || !Number.isSafeInteger(+m[1]) || !Number.isSafeInteger(+m[2])) throw Error('Malformed memory snapshot');
  return [+m[1], +m[2]];
}
async function read(root, cp) {
  if (!root || !path.isAbsolute(root)) throw Error('Missing extension directory');
  var file = path.join(root, 'bin', 'win', 'dove-headroom.exe');
  var st = await fs.promises.lstat(file);
  if (!st.isFile() || st.size > 4194304) throw Error('Unexpected memory helper');
  var bytes = await fs.promises.readFile(file);
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== verifiedSha) throw Error('Unknown memory helper build');
  return new Promise(function(resolve, reject) {
    cp.execFile(file, [], {windowsHide:true, timeout:1000, maxBuffer:256, encoding:'utf8', shell:false}, function(err,out) {
      if (err) { reject(err);return; }
      try { resolve(parse(out)); } catch (invalid) { reject(invalid); }
    });
  });
}
module.exports = {parse:parse,read:read};
