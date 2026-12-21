/* 德芙 Dove — how much memory a Mac has left before AE renders stills (2.8.3 macOS). macOS compresses and swaps instead
   of hitting a commit limit like Windows, and its "free" pages are always few: a card stops only when the system itself
   reports critical memory pressure; warning pressure, little reclaimable memory and a second After Effects are said.
   Only system tools with absolute paths (vm_stat, sysctl, ps); any of them failing just means nothing is said.
   In the panel's Node (window.cep_node.require), like js/stills.js. */
(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
})(function () {
  'use strict';
  // vm_stat → the memory the system can hand out without swapping (free + inactive + speculative + purgeable), in KB
  function reclaimableKB(text) {
    var t = String(text || ''), size = /page size of (\d+) bytes/.exec(t), keys = ['free', 'inactive', 'speculative', 'purgeable'], pages = 0, got = 0, i, m;
    if (!size) return null;
    for (i = 0; i < keys.length; i++) {
      m = new RegExp('Pages ' + keys[i] + ':\\s+(\\d+)').exec(t);
      if (m) { pages += Number(m[1]); got++; }
    }
    return got >= 2 ? pages * Number(size[1]) / 1024 : null;
  }
  // kern.memorystatus_vm_pressure_level: 1 normal, 2 warning, 4 critical (0 or anything else: unknown)
  function pressure(text) { var n = parseInt(String(text || '').trim(), 10); return n === 1 || n === 2 || n === 4 ? n : 0; }
  // ps -axco comm= lists executable names; AE's is "After Effects" (aerender and the Render Engine are not counted)
  function countAE(text) {
    return String(text || '').split(/\r?\n/).filter(function (l) { return /(^|\/)After Effects$/.test(l.trim()); }).length;
  }
  function run(cp, file, args, done) {
    try { cp.execFile(file, args, {timeout:4000}, function (err, out) { done(err ? null : String(out || '')); }); } catch (e) { done(null); }
  }
  // done({availKB: number|null, level: 0|1|2|4})
  function memory(cp, done) {
    run(cp, '/usr/bin/vm_stat', [], function (vm) {
      run(cp, '/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level'], function (lv) {
        done({availKB:vm === null ? null : reclaimableKB(vm), level:lv === null ? 0 : pressure(lv)});
      });
    });
  }
  function afterEffects(cp, done) { run(cp, '/bin/ps', ['-axco', 'comm='], function (out) { done(out === null ? 0 : countAE(out)); }); }
  return {memory:memory, afterEffects:afterEffects, reclaimableKB:reclaimableKB, pressure:pressure, countAE:countAE};
});
