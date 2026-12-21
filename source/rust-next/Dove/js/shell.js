/* Dove 2.7.4FIX: one CEP entry, one host connection, three persistent workspaces. */
(function (w) {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var names = {transition:'转场', camera:'运镜'};
  var titles = {library:'', adjust:'调节', curves:'曲线', settings:'设置'};
  var active = 'transition', page = 'library', modules = {}, frames = {}, rootStatus = null;
  function paint() {
    document.body.dataset.module = active;
    document.body.classList.toggle('module-open', active !== 'transition');
    $('moduleHost').hidden = active === 'transition';
    $('pageTitle').textContent = page === 'library' ? names[active] : titles[page];
    $('moduleLabel').textContent = names[active];
    $('moduleLabel').hidden = page === 'library';
    document.querySelectorAll('.rail .nav').forEach(function (n) {
      var selected = n.dataset.page === (page === 'library' ? (active === 'transition' ? 'library' : active) : page);
      n.classList.toggle('is-active', selected);
      n.setAttribute('aria-current', selected ? 'page' : 'false');
      n.classList.toggle('is-module', page !== 'library' && n.dataset.page === (active === 'transition' ? 'library' : active));
    });
    Object.keys(frames).forEach(function (id) { frames[id].hidden = id !== active; });
    syncChrome();
  }
  function syncChrome() {
    if (active === 'transition') {
      $('moduleChip').hidden = true;
      if (rootStatus) { $('conn').className = rootStatus.kind; $('conn').title = rootStatus.text; }
      return;
    }
    var frame = frames[active], doc = frame && frame.contentDocument, c = doc && doc.getElementById('chip');
    $('moduleChip').hidden = !c || c.hidden;
    if (c) {
      $('moduleChipText').textContent = c.textContent;
      $('moduleChip').title = c.title;
      $('moduleChip').classList.toggle('is-free', c.classList.contains('is-free'));
    }
    var conn = doc && doc.getElementById('conn');
    if (conn) { $('conn').className = conn.className; $('conn').title = conn.title; }
    var adjust = doc && doc.querySelector('.nav[data-page="adjust"]');
    if (adjust) document.querySelector('.rail .nav[data-page="adjust"]').classList.toggle('has-dot', adjust.classList.contains('has-dot'));
  }
  function ensure(id) {
    if (id === 'transition' || frames[id]) return;
    var f = document.createElement('iframe');
    f.className = 'module-frame'; f.title = '德芙 ' + names[id];
    f.id = 'module-' + id;
    f.src = id + '.html?embedded=1' + (/[?&]preview=1(?:&|$)/.test(location.search) ? '&preview=1' : '');
    frames[id] = f; $('moduleHost').appendChild(f);
    f.addEventListener('load', function () {
      var doc = f.contentDocument;
      if (!doc) return;
      var observer = new MutationObserver(function () { if (active === id) syncChrome(); });
      ['chip', 'conn'].forEach(function (key) {
        var node = doc.getElementById(key);
        if (node) observer.observe(node, {attributes:true, childList:true, subtree:true, characterData:true});
      });
      var adjust = doc.querySelector('.nav[data-page="adjust"]');
      if (adjust) observer.observe(adjust, {attributes:true});
      syncChrome();
    });
  }
  function navigate(target) {
    if (target === 'library' || target === 'camera') {
      active = target === 'library' ? 'transition' : target; page = 'library';
    } else if (Object.prototype.hasOwnProperty.call(titles, target)) page = target;
    else return;
    ensure(active);
    Object.keys(modules).forEach(function (id) { modules[id].activate(id === active); });
    paint();
    if (modules[active]) modules[active].go(page);
  }
  w.DoveShell = {
    navigate:navigate,
    register:function (id, api) {
      modules[id] = api; api.activate(id === active);
      if (id === active) { api.go(page); paint(); }
    },
    modulePage:function (id, next) { if (id !== active) return; page = next; paint(); },
    rootStatus:function (kind, text) { rootStatus = {kind:'conn is-' + kind, text:text}; if (active === 'transition') syncChrome(); },
    active:function () { return active; },
    info:function () { return {module:active, page:page, loaded:Object.keys(modules)}; }
  };
})(window);
