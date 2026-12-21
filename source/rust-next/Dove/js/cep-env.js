/* Share the panel's own Node environment in a local CEP page. Never
   expose browser globals or a network fallback to a detached preview. */
(function (w) {
    if (w.cep_node && typeof w.cep_node.require === 'function') return;
    if (!w.__adobe_cep__ || !w.location || w.location.protocol !== 'file:' ||
        typeof require !== 'function' || typeof process !== 'object' || !process.versions || !process.versions.node) return;
    w.cep_node = {require:require,process:process};
})(window);
