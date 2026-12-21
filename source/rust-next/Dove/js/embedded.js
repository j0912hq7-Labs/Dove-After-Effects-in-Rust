/* Embedded workspaces share the visible parent signature and CEP host session. */
(function (w) {
  'use strict';
  if (!/[?&]embedded=1(?:&|$)/.test(location.search) || w.parent === w) return;
  try {
    if (!w.parent.DoveShell || !w.parent.DoveKernel) return;
    w.DoveEmbedded = true;
    document.documentElement.classList.add('is-embedded');
    w.DoveKernel = w.parent.DoveKernel;
    if (w.parent.DoveDemoHost) w.DoveDemoHost = w.parent.DoveDemoHost;
  } catch (ignore) {}
})(window);
