/* 德芙 Dove 2.8.5 — when to ask AE to drop its caches (the user's 编辑 → 清理 → 图像缓存内存, done for them).
   Pure decisions over numbers, so tests/memory-watch.test.cjs can run them in Node; js/panel.js reads the machine and
   sends the 'purge' request. A 4K 32 bpc edit with a few transitions fills AE's image cache in minutes and Windows's
   commit limit soon after (the user's AE took 25–28 GB of 32 and died); AE itself only purges when it is already out. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.DoveMemoryWatch = api;
  else if (typeof module === 'undefined' && root) root.DoveMemoryWatch = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var GB = 1048576;   // KB
  // The watch looks every TICK_MS; a purge is asked for at most once in COOLDOWN_MS (AE re-renders what it dropped, so a
  // purge every tick would only make the preview stutter) and never while AE is in the middle of a Dove operation.
  var TICK_MS = 2000, COOLDOWN_MS = 45000;
  // 'low': the free RAM or the free commit (whichever is smaller) is under 10 % of the RAM, or under 3 GB; 'critical': under 1.5 GB
  function level(freeKB, totalKB) {
    var low = Math.max(3 * GB, totalKB * 0.1), critical = 1.5 * GB;
    if (freeKB < critical) return 'critical';
    if (freeKB < low) return 'low';
    return 'ok';
  }
  // s: {mode:'auto'|'off', freeKB, totalKB, now, lastPurge, busy}. The answer: null, or {target:'image', why}.
  // Auto mode drops AE's image cache (never the undo history: 'all' is only the user's own button).
  function decide(s) {
    if (!s || s.mode === 'off' || s.busy) return null;
    var lv = level(s.freeKB, s.totalKB);
    if (lv === 'ok') return null;
    if (s.lastPurge && s.now - s.lastPurge < COOLDOWN_MS) return null;
    return {target:'image', why:lv, freeGB:Math.round(s.freeKB / GB * 10) / 10};
  }
  // Keep previews hot after a build unless RAM or commit is under pressure.
  function afterBuild(s) {
    return decide(s);
  }
  function words(r) {
    if (!r) return '';
    if (r.why === 'critical') return '电脑可用内存只剩 ' + r.freeGB + ' GB：已清理 AE 的图像缓存（相当于 编辑 → 清理 → 图像缓存内存）。还紧的话请保存工程。';
    if (r.why === 'low') return '可用内存只剩 ' + r.freeGB + ' GB：已清理 AE 的图像缓存。';
    return '';
  }
  return {TICK_MS:TICK_MS, COOLDOWN_MS:COOLDOWN_MS, level:level, decide:decide, afterBuild:afterBuild, words:words};
});
