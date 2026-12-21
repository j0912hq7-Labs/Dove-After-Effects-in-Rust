/* Dove studio. One DOM control per parameter and one existing click handler
   per card. Search, ordering and favorites never post an AE request. */
(function (w, doc) {
  'use strict';
  if (w.DoveStudio || !doc.querySelector || !w.MutationObserver) return;
  function $(id) { return doc.getElementById(id); }
  function node(tag, cls, text) {
    var item = doc.createElement(tag);
    if (cls) item.className = cls;
    if (text) item.textContent = text;
    return item;
  }
  function button(cls, text, hint) {
    var el = node('button',cls,text);
    el.type = 'button';
    if (hint) { el.title = hint; el.setAttribute('aria-label',hint); }
    return el;
  }
  function each(list, action) { Array.prototype.forEach.call(list,action); }
  function put(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function attr(el, name, value) {
    if (el && el.getAttribute(name) !== String(value)) el.setAttribute(name, String(value));
  }
  function icon(path) {
    var svg = doc.createElementNS('http://www.w3.org/2000/svg','svg');
    var line = doc.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('viewBox','0 0 20 20'); svg.setAttribute('aria-hidden','true');
    line.setAttribute('d',path);
    svg.appendChild(line);
    return svg;
  }
  function normalize(text) { return String(text || '').trim().toLowerCase().replace(/\s+/g,''); }
  function typed(e) {
    return e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.target.isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  }
  var camera = doc.body.getAttribute('data-dove-module') === 'camera';
  var shell = w.DoveShell, catalog = camera ? w.DoveCamPresets : w.DovePresets;
  var preview = /[?&]preview=1(?:&|$)/.test(location.search);
  var library = $('page-library'), grid = $('grid'), groups = $('groups'), adjust = $('adjustBody');
  if (!library || !grid || !groups || !catalog) return;
  doc.body.classList.add('studio');
  if (camera) {
    attr($('frames'),'aria-label','运镜时长（帧），留空按合成帧率自动计算');
    // Keep camera layer switching and stale-image warnings ahead of both
    // controls and picture even when the inspector changes orientation.
    var meta = node('div','adjust-meta');
    adjust.insertBefore(meta,adjust.firstChild);
    meta.appendChild($('layers')); meta.appendChild($('staleBar'));
  }
  if (!camera) {
    var capture = library.querySelector('.capture-row'), modes = library.querySelector('.mode-row');
    if (capture && modes) {
      var setup = node('div','studio-setup');
      library.insertBefore(setup, capture);
      setup.appendChild(capture); setup.appendChild(modes);
    }
  }
  var proof = null, activeId = '', suspended = false, queued = false;
  var reduced = w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)');
  function quiet() { return doc.documentElement.classList.contains('reduce-motion') || !!(reduced && reduced.matches); }
  function page() {
    var live = doc.querySelector('.page.is-active');
    return shell && shell.info ? shell.info().page : (live ? live.id.slice(5) : '');
  }
  function state() {
    if (typeof w.DoveStudioState === 'function') return w.DoveStudioState() || {};
    // Camera modules and isolated legacy demo hosts do not expose target
    // revisions. They can use the library, never request unbound proofs.
    var info = w.DovePanelInfo && w.DovePanelInfo(), current = grid.querySelector('.is-current');
    return {scope:'full', stack:true,
      bound:info && info.bound ? {targetId:info.bound, preset:current && current.dataset.card,
        name:$('liveTitle').textContent} : null};
  }
  var status = node('div','studio-message'), clearNote = null;
  status.id = 'studioMessage'; status.hidden = true; status.setAttribute('role','status');
  doc.querySelector('.stage').appendChild(status);
  function note(text) {
    if (!text) { clearTimeout(clearNote); status.hidden = true; return; }
    put(status, String(text)); status.hidden = false;
    clearTimeout(clearNote); clearNote = setTimeout(function () {status.hidden = true;},3200);
  }
  function clearMessage() { if (!status.hidden) note(''); }
  doc.addEventListener('pointerdown',clearMessage,true);
  doc.addEventListener('input',clearMessage,true);
  doc.addEventListener('keydown',clearMessage,true);
  function observe(el, options, fn) {
    if (!el) return;
    new MutationObserver(fn || schedule).observe(el, options);
  }
  function schedule() {
    if (queued) return;
    queued = true;
    w.requestAnimationFrame(function () { queued = false; refresh(); });
  }

  // Status belongs to the selected instance on the inspector and to the
  // next insertion on the browser. Avoid labelling a past edit with the
  // current global smooth switch.
  var mode = node('span','studio-mode'), time = node('span','studio-frame');
  var scope = node('span','studio-scope'), source = node('span','studio-source');
  var identity = button('studio-instance'), context = node('div','studio-context');
  var receipt = node('span','studio-receipt');
  var quickGlow = button('studio-quick-glow','+ 柔光'), glowShown = '', glowDown = null, glowTimer = 0;
  var shortChip = node('span','studio-short-chip');
  var intent = node('span','studio-intent'), shift = false, hovering = null;
  if (!camera) {
    var brand = doc.querySelector('.brandbar');
    var top = doc.querySelector('.topbar');
    var jump = button('dove-screen-jump','看画面','滚动到当前效果画面');
    jump.id = 'studioJump'; jump.hidden = true;
    attr(jump,'aria-controls','adjustBody');
    top.appendChild(jump);
    var inspectorPage = $('page-adjust');
    // Resolve the actual scroll destinations. Compact paired layouts
    // can put both panels in one row, and some effects have no focus group.
    function compactTarget(top, limit, view, image, panel) {
      function offset(y) { return Math.max(0,Math.min(limit,top+y)); }
      var screenTop = offset(image.height>view.height ? image.bottom-view.bottom : image.top-view.top);
      var controlTop = panel && panel.height ? offset(panel.top-view.top) : screenTop;
      var visible = Math.min(image.bottom,view.bottom)-Math.max(image.top,view.top);
      var paired = Math.abs(screenTop-controlTop)<8 || (panel && Math.abs(panel.top-image.top)<8);
      if (paired) {
        var home = panel && panel.height ? Math.min(controlTop,screenTop) : screenTop;
        // Never label an offscreen picture as if it were in view.
        if (visible<8 || Math.abs(top-home)>8) return {label:'看画面', to:home};
        return null;
      }
      if (visible>=8 && Math.abs(top-screenTop)<Math.abs(top-controlTop))
        return {label:'调参数', to:controlTop};
      return {label:'看画面', to:screenTop};
    }
    var jumpLabel = function () {
      if (jump.hidden || w.innerHeight > 375 || w.innerWidth > 619) return;
      var screen = adjust.querySelector('.screen'), sliders = groups.querySelector('.focus-controls');
      var dest = screen && compactTarget(inspectorPage.scrollTop,
        inspectorPage.scrollHeight-inspectorPage.clientHeight,inspectorPage.getBoundingClientRect(),
        screen.getBoundingClientRect(),sliders && sliders.getBoundingClientRect());
      var label = dest ? dest.label : '看画面';
      jump.style.visibility = dest ? '' : 'hidden';
      put(jump,label);
      attr(jump,'aria-label',label==='调参数' ? '返回关键调节' : '滚动到当前效果画面');
      attr(jump,'title',jump.getAttribute('aria-label'));
      return dest;
    };
    inspectorPage.addEventListener('scroll',jumpLabel,{passive:true});
    jump.addEventListener('click',function() {
      if (jump.hidden || page() !== 'adjust' || adjust.hidden) return;
      var dest = jumpLabel();
      if (dest) inspectorPage.scrollTop = dest.to;
      jumpLabel();
    });
    brand.classList.toggle('is-demo',preview);
    doc.body.classList.toggle('is-demo',preview);
    context.appendChild(source); context.appendChild(scope); context.appendChild(time); context.appendChild(mode);
    quickGlow.id = 'studioAddGlow'; quickGlow.hidden = true;
    receipt.hidden = true;
    receipt.setAttribute('aria-hidden','true');
    brand.appendChild(context); top.appendChild(quickGlow); top.appendChild(receipt); top.appendChild(identity); top.appendChild(intent);
    shortChip.hidden = true;
    $('chip').appendChild(shortChip);
    identity.addEventListener('click', function () {
      if (identity.disabled || identity.hidden || (!doc.body.classList.contains('module-open') && !state().bound)) return;
      var target = doc.querySelector('.rail [data-page="adjust"]');
      if (target) target.click();
    });
    quickGlow.addEventListener('pointerdown',function (e) { if (e.button === 0) glowDown = glowShown; });
    quickGlow.addEventListener('pointercancel',function () { glowDown = null; });
    quickGlow.addEventListener('keydown',function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.repeat || typed(e)) { e.preventDefault(); return; }
      glowDown = glowShown;
    });
    quickGlow.addEventListener('click',function (e) {
      var armed = glowDown === null ? glowShown : glowDown;
      glowDown = null;
      if (quickGlow.hidden || quickGlow.disabled || e.detail > 1) return;
      var check = glowEntry(state());
      if (!check || check.blocked || !armed || armed !== check.key || armed !== glowShown) {
        note(check && check.blocked || '当前目标已变化。请确认指针和实例后再加柔光。');
        schedule(); return;
      }
      // The original card owns the operation, frozen host anchor, rollback,
      // binding, undo and feedback. This shortcut never sends an extra request.
      quickGlow.disabled = true;
      try { check.card.click(); } finally { schedule(); }
    });
  }
  function glowEntry(s) {
    var b = s.bound, p = b && catalog.find(b.preset);
    if (!p || b.fx || b.roto || p.fx || p.roto || page() !== 'adjust' || doc.body.classList.contains('module-open')) return;
    var match = cards && cards.find(function (v) { return v.preset.id === 'fx-glow' && v.card.isConnected; });
    if (!match) return;
    var range = b.scope && (b.scope.mode || b.scope);
    var blocked = (s.locked || s.uncertain) ? '请先确认 AE 连接和上次操作' :
      (s.busy || s.editing || match.card.disabled) ? '等待当前操作结束' :
      (b.active === false) ? '请先启用当前效果' :
      (s.outside || !s.compId || b.compId !== s.compId || !Number.isSafeInteger(s.frame)) ? '请将指针移到当前合成内' :
      (range && range !== s.scope) ? '请在转场库确认新建范围与当前实例一致' : '';
    return {card:match.card,blocked:blocked,key:JSON.stringify([s.session,s.projectKey,s.revision,
      s.compId,s.selection,s.scope,s.frame,s.frameDuration,b.targetId,b.uid,b.sig,b.preset,b.scope])};
  }
  function showGlow(s) {
    var entry = glowEntry(s);
    quickGlow.hidden = !entry;
    top.classList.toggle('has-quick-glow',!!entry);
    glowShown = entry ? entry.key : '';
    if (!entry) return;
    quickGlow.disabled = !!entry.blocked;
    var hint = entry.blocked || ('新增独立柔光层 · 指针 ' + s.frame + ' 帧 · ' + (s.scope === 'layer' ? '选层及下方' : '全画面'));
    attr(quickGlow,'title',hint);
    attr(quickGlow,'aria-label','加柔光 · ' + hint);
    // A commit can finish without changing the grid or the binding.
    if (s.busy && !glowTimer) glowTimer = setTimeout(function () { glowTimer = 0; schedule(); },240);
  }
  function copyTitle(el, value, title) {
    put(el,value);
    attr(el,'title',title || value);
  }
  function shorten(name, size) {
    var letters = Array.from(String(name || ''));
    if (letters.length <= size) return letters.join('');
    var head = Math.max(2,Math.floor(size * .48));
    return letters.slice(0,head).join('') + '…' + letters.slice(1 + head - size).join('');
  }
  var receiptFor = '';
  function receiptOwner(s) {
    var b = s && s.bound;
    return b ? JSON.stringify([s.session, s.projectKey, b.compId, b.targetId, b.uid, b.preset]) : '';
  }
  function showReceipt(s,name) {
    // The lower edge of a short dock contains the timing handles. A
    // routine confirmation fits beside the current instance instead.
    // Keep the host's full status and accessible live region intact.
    var t = $('toast'), text = t && t.textContent || '';
    var match = /^已(?:添加|替换|叠加) (.+?)(?: · 第 -?\d+ 帧)?(?: · (?:这里)?共 \d+ 层)?$/.exec(text);
    var simple = !!(match && match[1].indexOf(' · ') < 0 && t && t.classList.contains('is-on') &&
      t.classList.contains('is-ok') && !t.classList.contains('is-long'));
    var stale = simple && receiptFor && receiptFor !== receiptOwner(s);
    var ok = !!(simple && !stale && name && match[1] === name);
    receipt.hidden = !ok;
    doc.body.classList.toggle('studio-has-receipt',!!(ok || stale));
    if (!ok) return;
    var verb = text.slice(0,3), detail = text.slice(4 + name.length);
    copyTitle(receipt, w.innerWidth < 500 ? verb : verb + detail, text + (t.title ? '\n' + t.title : ''));
  }
  function paintContext(s) {
    if (camera) return;
    var inCamera = doc.body.classList.contains('module-open'), editing = page() !== 'library';
    var b = s.bound, p = b && catalog.find(b.preset), f = s.frame, text;
    var picking = b && editing;
    var cam = inCamera && $('module-camera'), view = cam && cam.contentWindow;
    var info = view && view.DovePanelInfo ? view.DovePanelInfo() : null;
    if (inCamera) f = info && info.fps && Number.isFinite(info.time) ? Math.round(info.time * info.fps) : null;
    time.hidden = !Number.isSafeInteger(f);
    if (!time.hidden) copyTitle(time, '指针 ' + f + ' 帧',
      '指针所在的合成相对帧 ' + f + (!inCamera && s.origin ? ' · AE 时间线 ' + (s.origin + f) : ''));
    var nameOfComp = inCamera ? info && info.compName : s.compName;
    var compLabel = nameOfComp ? ('合成 ' + nameOfComp) : inCamera ? '运镜' :
      (s.compId ? '合成 ' + s.compId : (preview ? '演示' : '等待合成'));
    copyTitle(source,shorten(compLabel,w.innerWidth < 410 ? 10 : 25),compLabel);
    var clip = '';
    if (!inCamera && !editing && s.compId && !s.outside && !$('chip').classList.contains('is-outside')) {
      var n = w.innerWidth < 410 ? 6 : (w.innerWidth < 750 ? 16 : 28);
      var shot = s.cutA && s.cutB ? shorten(s.cutA,n) + ' → ' + shorten(s.cutB,n) : shorten(s.headName,n*2);
      var fullShot = s.cutA && s.cutB ? s.cutA + ' → ' + s.cutB : s.headName;
      var cue = Number.isSafeInteger(s.cut) ? (s.cut === f ? '指针在剪口' : '剪口 ' + s.cut) : (s.beat ? '就近重音' : '指针定峰');
      clip = (shot ? shot + ' · ' : '') + (s.origin ? '时间线 ' + (s.origin + f) + ' · ' : '') + cue;
    }
    shortChip.hidden = !clip;
    $('chip').classList.toggle('with-studio-text',!!clip);
    if (clip) copyTitle(shortChip,clip,(fullShot ? fullShot + '\n' : '') + $('chip').title);
    var instanceScope = picking && b.scope;
    var range = picking ? (instanceScope && instanceScope.mode || instanceScope) : s.scope;
    scope.hidden = inCamera || (picking && !range && (b.roto || b.fx));
    if (!scope.hidden) copyTitle(scope,range === 'layer' ? '选层及下方' : (range === 'full' ? '全画面' : '原范围'),
      range === 'layer' && instanceScope && instanceScope.baseName ? instanceScope.baseName + ' 及下方' : '');
    mode.hidden = inCamera && !(info && info.bound && info.rigParams);
    if (inCamera && !mode.hidden) {
      var rig = info.rigParams;
      text = rig.layers ? '深度分层' : (rig.split ? '主体分层' : '平面');
      mode.classList.remove('is-on');
      copyTitle(mode,text,'当前运镜的空间设置 · ' + text);
    } else if (!inCamera) {
      text = picking ? (b.roto ? '主体' : (b.fx ? '叠加' : (b.picture === 'sequence' ?
        (b.dataState === 'ready' ? '丝滑' : '分析未完成') : '普通'))) : (s.silk ? '丝滑' : '普通');
      if (!picking && !s.silk && hovering && hovering.preset.requiresAnalysis)
        text = hovering.preset.heritageLabel || '需分析';
      mode.classList.toggle('is-on', text === '丝滑');
      copyTitle(mode,text,(picking ? '当前实例 · ' : '新建设置 · ') + text);
    }
    jump.hidden = inCamera || page() !== 'adjust' || !b || adjust.hidden;
    jumpLabel();
    identity.hidden = inCamera ? !(info && info.bound) : !b;
    if (!identity.hidden) {
      var move = inCamera && view.DoveCamPresets && view.DoveCamPresets.find(info.preset);
      var name = inCamera ? (move ? move.name : (info.mode === 'cam-rig' ? '镜头' : '运镜')) :
        (p && p.name || String(b.name || '效果').replace(/^德芙 (Roto )?[·+] /,''));
      var title = name + ' · #' + (inCamera ? info.bound : b.targetId);
      identity.disabled = page() === 'adjust';
      copyTitle(identity,title,(identity.disabled ? '正在调节 ' : '返回调节 ') + title + (!inCamera && b.active === false ? ' · 已停用' : ''));
      attr(identity, 'aria-label', identity.title);
    }
    showGlow(s);
    showReceipt(s,!inCamera && page() === 'adjust' && b && name);
    intent.hidden = inCamera || editing;
    if (!intent.hidden) {
      var preset = hovering && hovering.preset;
      var independent = preset && (preset.fx || preset.roto);
      var append = (s.stack !== false) !== shift;
      text = independent ? '每次新增' : (append ? '本次叠加' : '本次替换');
      if (preset && (preset.pair || preset.roto)) text += ' · 双镜头';
      copyTitle(intent,text, independent ? '独立叠加和主体效果每次新增' :
        text + '，按住 Shift 临时' + (append ? '替换' : '叠加'));
      intent.classList.toggle('is-shift',shift && !independent);
    }
    each(doc.querySelectorAll('#scopeSeg [data-v]'),function (b) {
      var selected = b.classList.contains('is-active');
      attr(b,'role','radio'); attr(b,'aria-checked',selected); b.tabIndex = selected ? 0 : -1;
    });
  }
  function shiftChanged(e) {
    if (e.key !== 'Shift') return;
    shift = e.type === 'keydown';
    paintContext(state());
  }
  w.addEventListener('keydown',shiftChanged); w.addEventListener('keyup',shiftChanged);
  function syncModifier(e) {
    if (typeof e.shiftKey !== 'boolean' || e.shiftKey === shift) return;
    shift = e.shiftKey; paintContext(state());
  }
  // CEP can pass a modified click without the matching keyup when focus moves to AE.
  w.addEventListener('mousemove',syncModifier,true);
  w.addEventListener('mouseup',syncModifier,true);
  w.addEventListener('mousedown',syncModifier,true);
  w.addEventListener('blur',function () { shift = false; paintContext(state()); stopMotion(); });
  if ($('scopeSeg')) $('scopeSeg').addEventListener('keydown',function (e) {
    if (typed(e) || !/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
    e.preventDefault();
    var other = this.querySelector('button:not(.is-active)');
    if (other) { other.click(); other.focus(); }
  });

  // Preferences are a card size switch and lists of catalogue IDs. No project names, file
  // paths, frames or layer identifiers are saved in the browser.
  var namespace = 'dove.studio.' + (camera ? 'camera' : 'cards') + '.';
  function load(key) {
    try {
      var values = JSON.parse(w.localStorage.getItem(namespace + key) || '[]');
      return Array.isArray(values) ? values.filter(function (id) { return typeof id === 'string' && !!catalog.find(id) && (camera || !catalog.available || catalog.available(id)); }) : [];
    } catch (ignored) { return []; }
  }
  function save(key, values) {
    try { w.localStorage.setItem(namespace + key, JSON.stringify(values)); }
    catch (ignored) { note('本次更改只保留到关闭面板。'); }
  }
  var favorites = load('favorites'), recent = load('recent'), cards = [], category = 'all', pending = null;
  var common = camera ? ['push','pull','impact','dollyZoom','whipL','whipR','handheld','breathe'] :
    ['bright','flash','rgb','timeslice','fx-glow','smart','leak','fx-blur','slices','mist','match','whip'];
  var normal = camera ? ['push','pull','impact','rotatePush','dollyZoom'] :
    ['bright','flash','rgb','timeslice','fx-glow','smart','slices','fx-blur'];
  var filters = node('div','studio-filters'), empty = node('div','studio-no-results');
  var search = $('cardSearch'), resultCount = $('searchCount');
  filters.setAttribute('role','group'); filters.setAttribute('aria-label','筛选效果');
  empty.hidden = true; empty.setAttribute('role','status');
  if (camera) {
    var finder = node('div','studio-camera-search search-field');
    search = node('input'); resultCount = node('span');
    search.id = 'cardSearch'; search.type = 'text'; search.placeholder = '搜索运镜';
    search.setAttribute('role','searchbox');search.setAttribute('enterkeyhint','search');search.setAttribute('autocomplete','off');
    search.setAttribute('aria-label','搜索运镜');
    var clear = button('tip-x','×','清除搜索'); clear.id = 'clearSearch'; clear.hidden = true;
    clear.addEventListener('click', function () { search.value = ''; search.dispatchEvent(new Event('input')); search.focus(); });
    finder.appendChild(icon('M14 14 18 18 M15 9 A6 6 0 1 1 3 9 A6 6 0 0 1 15 9'));
    finder.appendChild(search); finder.appendChild(clear); finder.appendChild(resultCount);
    library.insertBefore(finder,$('cats'));
  }
  // Outlines stay on the caption strip. The AE sample itself is never tinted.
  var pictograms = {
    all:'M3 3h5v5H3z M12 3h5v5h-5z M3 12h5v5H3z M12 12h5v5h-5z',
    common:'M10 2C10.5 7 13 9.5 18 10 13 10.5 10.5 13 10 18 9.5 13 7 10.5 2 10 7 9.5 9.5 7 10 2Z',
    recent:'M2.5 8A7.6 7.6 0 1 1 3.4 14 M1.9 3.8V8h4.3 M10 5.8V10l3.2 2',
    favorite:'M10 2l2.5 5.1 5.5.8-4 3.9.9 5.6L10 14.8l-4.9 2.6.9-5.6-4-3.9 5.5-.8z',
    live:'M2.4 4h7.7v12H2.4z M13.4 4h4.2v12h-4.2 M6 7.2 8 10 6 12.8',
    roto:'M2 7V4a2 2 0 0 1 2-2h3m6 0h3a2 2 0 0 1 2 2v3M2 13v3a2 2 0 0 0 2 2h3m6 0h3a2 2 0 0 0 2-2v-3 M12.4 7.5a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 1 1 4.8 0ZM5.5 14.5c.6-3.1 8.4-3.1 9 0',
    stack:'m1.7 7.1 8.3-4.5 8.3 4.5-8.3 4.5z M1.7 11l8.3 4.5 8.3-4.5 M4.3 15.2 10 18l5.7-2.8',
    bright:'M13.8 10a3.8 3.8 0 1 1-7.6 0 3.8 3.8 0 1 1 7.6 0ZM10 1v2m0 14v2M1 10h2m14 0h2M3.6 3.6 5 5m10 10 1.4 1.4M3.6 16.4 5 15M15 5l1.4-1.4',
    flash:'M11.6 1.5 4.1 11h5.3l-1 7.5L16 8.7h-5.5z',
    rgb:'M10 11a4.6 4.6 0 1 1 0-9.2 4.6 4.6 0 0 1 0 9.2ZM6.1 18a4.6 4.6 0 1 1 0-9.2 4.6 4.6 0 0 1 0 9.2ZM13.9 18a4.6 4.6 0 1 1 0-9.2 4.6 4.6 0 0 1 0 9.2Z',
    timeslice:'M3 5h2v10H3z M8 3h4v14H8z M15 5h2v10h-2z',
    dark:'M16.8 12.6A7.6 7.6 0 0 1 7.6 3a7.5 7.5 0 1 0 9.2 9.6Z',
    similar:'M11.4 10a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM18.6 10a5 5 0 1 1-10 0 5 5 0 1 1 10 0Z',
    focus:'M17.2 10A7.2 7.2 0 1 1 2.8 10a7.2 7.2 0 1 1 14.4 0ZM13 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
    wave:'M1 8c6-8 12 8 18 0M1 13c6-8 12 8 18 0',
    pulse:'M1.5 10h3.8l2.1-6.9 4.3 14L14 8l1.4 2h3',
    glitch:'M3 4h9m3 0h2M1 8h4m4 0h9M3 12h9m3 0h4M2 16h3m3 0h9',
    expand:'M3 8V3h5m4 0h5v5M3 12v5h5m4 0h5v-5M3 3l4 4m10-4-4 4M3 17l4-4m6 0 4 4',
    close:'M3 3l4.5 4.5m0-4.5v4.5H3 M17 3l-4.5 4.5m0-4.5v4.5H17M3 17l4.5-4.5m0 4.5v-4.5H3M17 17l-4.5-4.5m0 4.5v-4.5H17',
    left:'M17 10H3l6 6M3 10l6-6', right:'M3 10h14l-6 6m6-6-6-6',
    up:'M10 17V3l-6 6m6-6 6 6', down:'M10 3v14l6-6m-6 6-6-6',
    orbit:'M16 4v5h-5m5 0a6.4 6.4 0 1 0-.9 4M11 10a1 1 0 1 1-2 0',
    edges:'M2 15.5 7 7l4.2 4 2.2-2.2 4.6 6.7ZM12 4a1.6 1.6 0 1 0 .01 0',
    color:'M10 2a7.9 7.9 0 0 0 0 16c5.5 0-1.5-5.5 4.5-5.5C21 12.5 18.3 2 10 2ZM5 9h.3M8 5.7h.3M12 5.7h.3M14.5 9h.3',
    cross:'M3 5h3c4 0 4 10 8 10h3m-3-3 3 3-3 3M3 15h3c4 0 4-10 8-10h3m-3-3 3 3-3 3',
    spark:'M8 4c.45 5 1.65 6.55 6.5 7.1C9.65 11.55 8.45 13 8 18 7.55 13 6.35 11.55 1.5 11.1 6.35 10.55 7.55 9 8 4ZM15.2 1.5v6.2M12.1 4.6h6.2'
  };
  function sign(key) {
    var el = icon(pictograms[key] || pictograms.live);
    el.setAttribute('class','dove-icon');
    return el;
  }
  function cardSign(preset) {
    var id = preset.id;
    if (id === 'smart') return 'cross';
    if (id === 'push' || id === 'zoomIn') return 'expand';
    if (id === 'pull' || id === 'zoomOut') return 'close';
    if (pictograms[id]) return id;
    if (/^roto-/.test(id)) return 'roto';
    if (/^orbit|spin|rotatePush/.test(id)) return 'orbit';
    if (/(?:L|-l)$/.test(id)) return 'left';
    if (/(?:R|-r)$/.test(id)) return 'right';
    if (/(?:Up|-u)$/.test(id)) return 'up';
    if (/(?:Down|-d)$/.test(id)) return 'down';
    if (/flash|burn/.test(id)) return 'flash';
    if (/glow|light|glare|flare|leak|bokeh|halation/.test(id)) return 'spark';
    if (/slices|slice|louver|shutter/.test(id)) return 'timeslice';
    if (/focus|lens|optics|blur|dollyZoom|breathe/.test(id)) return 'focus';
    if (/zoom|parallax|supercar/.test(id)) return 'expand';
    if (/melt|elastic|dove-silk|mist|ink|liquid|ripple|wriggle|pour/.test(id)) return 'wave';
    if (/handheld|impact|whip/.test(id)) return 'pulse';
    if (/^fx-(?!ov-)|pixel|glitch|datamosh/.test(id)) return 'glitch';
    if (/match|rgb|gradient/.test(id)) return 'color';
    if (/mosaic|fracture|cells|facet|shatter/.test(id)) return 'all';
    return preset.fx ? 'stack' : 'live';
  }
  var switches = [['all','全部'], ['common','常用'], ['recent','最近'], ['favorite','收藏']];
  if (!camera) switches = switches.concat([['live','转场'],['roto','主体'],['stack','叠加']]);
  switches.forEach(function (pair) {
    var b = button('studio-filter',pair[1]);
    b.insertBefore(sign(pair[0]),b.firstChild);
    b.dataset.collection = pair[0]; attr(b,'aria-controls','grid');
    b.addEventListener('click',function () {
      showAllMoves();
      category = pair[0];
      stopMotion();
      filter();
      if (library.scrollTop > 0) library.scrollTop = 0;
    });
    filters.appendChild(b);
  });
  function showAllMoves() {
    if (!camera) return;
    var first = $('cats').firstElementChild;
    if (first && !first.classList.contains('is-active')) first.click();
  }
  if (camera) {
    var cameraKinds = $('cats');
    filters.classList.add('studio-moves');
    filters.appendChild(cameraKinds);
    cameraKinds.addEventListener('click',function (e) {
      if (e.target.classList.contains('cat')) category = e.target === this.firstElementChild ? 'all' : 'moves';
    },true);
  }
  library.insertBefore(filters,grid); library.insertBefore(empty,grid);
  if (!camera) {
    var toolbar = node('div','dove-tools');
    var searchBar = library.querySelector('.card-search');
    library.insertBefore(toolbar,searchBar);
    toolbar.appendChild(searchBar);
    toolbar.appendChild(filters);
    var shortToggle = button('dove-capture-toggle','选项','范围、帧数、震动、丝滑与音频卡点');
    setup.id = 'doveCapture'; filters.id = 'doveFilters';
    attr(shortToggle,'aria-controls','doveCapture doveFilters beatBox');
    attr(shortToggle,'aria-expanded',false);
    function openCapture(show) {
      library.classList.toggle('show-setup',show);
      attr(shortToggle,'aria-expanded',show);
      shortToggle.textContent = show ? '收起' : '选项';
    }
    shortToggle.addEventListener('click',function () {
      openCapture(!library.classList.contains('show-setup'));
      library.scrollTop = 0;
    });
    library.addEventListener('focusin',function(e) {
      if (w.innerHeight <= 355 && (setup.contains(e.target) || $('beatBox').contains(e.target))) openCapture(true);
    });
    searchBar.insertBefore(shortToggle,searchBar.firstChild);
    var shortcut = node('kbd','dove-shortcut','/');
    shortcut.setAttribute('aria-hidden','true');
    search.parentElement.insertBefore(shortcut,resultCount);
    search.placeholder = '搜索效果';
    var label = $('firstCutTip').querySelector('p');
    label.insertBefore(sign('spark'),label.firstChild);
  }
  // Switch the existing cards in place. Roving focus, filters and older settings
  // remain independent in camera and transition workspaces.
  var density = button('size-toggle','','大图预览');
  density.id = 'doveLargerCards';
  density.appendChild(sign('expand'));
  attr(density,'aria-controls','grid');
  function applySize(expanded) {
    grid.classList.toggle('is-expanded',expanded);
    attr(density,'aria-pressed',expanded);
    attr(density,'title',expanded ? '恢复标准卡片大小' : '放大预览卡片');
  }
  function loadSize() {
    try { return w.localStorage.getItem(namespace+'large') === 'true'; }
    catch (ignore) { return false; }
  }
  density.addEventListener('click',function () {
    var expanded = !grid.classList.contains('is-expanded');
    if (pinRaf) w.cancelAnimationFrame(pinRaf);
    rememberRow();
    applySize(expanded);
    save('large',expanded);
    reflowLibrary();
  });
  applySize(loadSize());
  if (camera) finder.appendChild(density);
  else searchBar.insertBefore(density,$('moreLibrary'));
  attr(search,'aria-keyshortcuts','/');
  attr(search,'aria-controls','grid');
  attr(search,'title','按 / 搜索，↓ 选择结果，回车应用，F 收藏。');
  function matches(v, query) {
    var p = v.preset;
    if (!query) return true;
    if (!camera && !v.card.hidden) return true;
    var terms = [p.id,p.name,p.hint,p.cat,p.heritageLabel, subject(p) ? 'roto主体' : (p.fx ? '经典叠加' : camera ? '运镜' : '转场')];
    var aliases = (w.DoveCardAliases || {})[p.id] || [];
    return terms.concat(p.aliases || [],aliases).some(function (term) {return normalize(term).indexOf(query) !== -1;});
  }
  function subject(p) { return !!p.roto || p.cat === 'roto'; }
  function byKind(p) {
    if (category === 'favorite') return favorites.indexOf(p.id) !== -1;
    if (category === 'recent') return recent.indexOf(p.id) !== -1;
    if (category === 'common') return common.indexOf(p.id) !== -1;
    if (category === 'live') return !subject(p) && !p.fx;
    if (category === 'stack') return !!p.fx && !subject(p);
    if (category === 'roto') return subject(p);
    return true;
  }
  function filter() {
    var query = normalize(search.value), shown = 0;
    library.classList.toggle('has-query',!!query);
    var order = category === 'recent' ? recent : category === 'common' ? common : normal;
    each(filters.querySelectorAll('[data-collection]'),function (b) { attr(b,'aria-pressed', b.dataset.collection === category); });
    if (camera) each($('cats').children,function (b) {attr(b,'aria-pressed',b.classList.contains('is-active'));});
    cards.forEach(function (v) {
      var show = byKind(v.preset) && matches(v, query);
      if (show && v.card.hidden) {
        v.card.hidden = false;
        v.fromAlias = true;
      } else if (!show && v.fromAlias) {
        v.card.hidden = !!query; v.fromAlias = false;
      }
      v.wrap.hidden = !show;
      if (show) shown++;
      var at = order.indexOf(v.preset.id);
      v.wrap.style.order = String(at === -1 ? order.length + v.index : at);
    });
    put(resultCount,shown + ' 张');
    rove();
    if (camera) $('clearSearch').hidden = !query;
    var classic = $('showClassic') && !$('showClassic').hidden;
    if ($('searchHint')) $('searchHint').hidden = !classic;
    empty.hidden = shown > 0 || classic;
    if (!empty.hidden) put(empty,query ? '没有匹配的卡，试试其他关键词。' :
      category === 'favorite' ? '点击卡片上的星标，即可在这里找到它。' :
      category === 'recent' ? '用过的效果会出现在这里。' : '此分类下暂无卡片。');
  }
  function resetSearch() {
    if (search.value) { showAllMoves(); category = 'all'; }
    cards.forEach(function (v) { v.fromAlias = false; });
    filter();
    // If a new query was typed deep in a long result set, the first match
    // must land below the pinned search bar. Don't scroll on page return.
    if (library.scrollTop && doc.activeElement === search) {
      var first = visibleCards()[0];
      if (first && normalize(search.value)) first.card.scrollIntoView({block:'nearest'});
      else search.scrollIntoView({block:'nearest'});
    }
  }
  search.addEventListener('input',resetSearch);
  $('clearSearch').addEventListener('click',function () {resetSearch();});
  // A WebKit search field may erase committed text while the IME is
  // dismissing its candidate. Leave candidate keys to the native input method.
  var composingSearch=false;
  search.addEventListener('compositionstart',function(){composingSearch=true;});
  search.addEventListener('compositionend',function(){composingSearch=false;});
  search.addEventListener('blur',function(){composingSearch=false;});
  search.addEventListener('keydown',function (e) {
    if (composingSearch || e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') { e.preventDefault(); $('clearSearch').click(); }
    if (e.key === 'ArrowDown') {
      var first = visibleCards()[0];
      if (first) { e.preventDefault(); first.card.focus(); }
    }
  });
  function visibleCards() {
    return cards.filter(function (v) {return !v.wrap.hidden && !v.card.hidden;})
      .sort(function (a,b) {return Number(a.wrap.style.order) - Number(b.wrap.style.order);});
  }
  // Keep a card, not the old pixel count, under the pinned filters when
  // the number of columns changes. Never focus a card on behalf of the user.
  var pin=null, pinRaf=0, restoring=false, sizedAt=w.innerWidth, lastRestored=-1;
  function rememberRow() {
    pinRaf=0;
    if (restoring || page()!=='library' || sizedAt!==w.innerWidth || !library.clientHeight) return;
    if (library.scrollTop<1) { pin=null;return; }
    var list=visibleCards(),lo=0,hi=list.length,mid,box=library.getBoundingClientRect();
    var edge=w.innerHeight<=355 ? box.top : Math.max(box.top,(toolbar || filters).getBoundingClientRect().bottom),v,rect;
    if(!list.length || grid.getBoundingClientRect().top>=edge) { pin=null;return; }
    // Card focus takes priority when it was visible before reflow.
    v=list.find(function(k){return k.card===doc.activeElement || k.star===doc.activeElement;});
    if(v) {
      rect=v.card.getBoundingClientRect();
      if(rect.bottom<edge+2 || rect.top>=box.bottom)v=null;
    }
    if (!v) {
      while(lo<hi) {
        mid=(lo+hi)>>1;rect=list[mid].card.getBoundingClientRect();
        if(rect.top<edge-1)lo=mid+1;else hi=mid;
      }
      v=list[lo] || list[list.length-1];
      rect=v.card.getBoundingClientRect();
      if(rect.top>=box.bottom) { pin=null;return; }
    }
    pin={v:v,dy:rect.top-edge,category:category,query:search.value};
  }
  function queueRow() {
    if(!restoring && !pinRaf)pinRaf=w.requestAnimationFrame(rememberRow);
  }
  library.addEventListener('scroll',function(){
    if(restoring || sizedAt!==w.innerWidth || Math.abs(lastRestored-library.scrollTop)<0.6)return;
    lastRestored=-1;queueRow();
  },{passive:true});
  grid.addEventListener('focusin',queueRow);
  function reflowLibrary() {
    sizedAt=w.innerWidth;
    if(!pin || restoring || page()!=='library')return;
    if(!pin.v.wrap.isConnected || pin.v.wrap.hidden || pin.category!==category || pin.query!==search.value) { pin=null;return; }
    restoring=true;
    w.requestAnimationFrame(function(){
      restoring=false;
      if(!pin || page()!=='library' || !pin.v.wrap.isConnected || pin.v.wrap.hidden || pin.category!==category || pin.query!==search.value)return;
      var bounds=library.getBoundingClientRect(),edge=w.innerHeight<=355 ? bounds.top : Math.max((toolbar || filters).getBoundingClientRect().bottom,bounds.top);
      var rect=pin.v.card.getBoundingClientRect();
      var offset=Math.min(Math.max(0,pin.dy),Math.max(0,bounds.bottom-edge-rect.height));
      if(rect.height && bounds.bottom>edge) {
        library.scrollTop+=rect.top-edge-offset;lastRestored=library.scrollTop;
      }
    });
  }
  function rove(next) {
    if (!next) {
      var list = visibleCards();
      next = list.find(function (v) {
        return v.card === doc.activeElement || v.star === doc.activeElement;
      }) || list.find(function (v) {return v.card.classList.contains('is-current');}) || list[0];
    }
    cards.forEach(function (v) {
      var tab = v === next ? 0 : -1;
      if (v.card.tabIndex !== tab) v.card.tabIndex = tab;
      if (v.star.tabIndex !== tab) v.star.tabIndex = tab;
    });
  }
  function star(v) {
    var yes = favorites.indexOf(v.preset.id) !== -1;
    attr(v.star,'aria-pressed',yes);
    var text = (yes ? '取消收藏 ' : '收藏 ') + v.preset.name;
    attr(v.star,'title',text); attr(v.star,'aria-label',text);
  }
  function favorite(v) {
    var at = favorites.indexOf(v.preset.id);
    if (at === -1) favorites.push(v.preset.id);
    else favorites.splice(at,1);
    save('favorites',favorites); star(v);
    if (category === 'favorite') {
      var order = visibleCards(), pos = order.indexOf(v);
      filter();
      var next = visibleCards();
      if (!next.length) filters.querySelector('[data-collection="favorite"]').focus();
      else next[Math.min(pos,next.length - 1)].star.focus();
    }
  }
  function record(id) {
    recent = [id].concat(recent.filter(function (v) { return v !== id; })).slice(0,16);
    save('recent',recent);
    if (category === 'recent') filter();
  }
  function movement(e) {
    if (typed(e) || e.metaKey || e.ctrlKey || e.altKey || page() !== 'library' ||
        (!camera && doc.body.classList.contains('module-open'))) return;
    if (e.key === '/') { e.preventDefault(); search.focus(); search.select(); return; }
    var list = visibleCards(), index = list.findIndex(function (v) {return v.card === e.target || v.star === e.target;});
    if (index < 0) return;
    if (e.key === 'f' || e.key === 'F') { e.preventDefault(); if (!e.repeat) favorite(list[index]); return; }
    if (e.key === 'Escape' && search.value) { e.preventDefault(); search.focus(); return; }
    if (!/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Home|End)$/.test(e.key)) return;
    var columns = w.getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    var next = {ArrowLeft:index - 1,ArrowRight:index + 1,ArrowUp:index - columns,
      ArrowDown:index + columns,Home:0,End:list.length - 1}[e.key];
    e.preventDefault();
    if (e.key === 'ArrowUp' && next < 0) search.focus();
    else if (next >= 0 && next < list.length) list[next].card.focus();
  }
  doc.addEventListener('keydown',movement);
  // Keyboard users can resume the selected result after opening the editor.
  // A pointer return leaves focus at the nav button and the list in place.
  if (!camera) doc.addEventListener('click',function (e) {
    if (e.detail !== 0 || !e.isTrusted) return;
    var nav = e.target.closest('.nav[data-page="library"],.nav[data-page="camera"]');
    if (!nav) return;
    w.requestAnimationFrame(function () {
      if (doc.activeElement !== nav || !nav.classList.contains('is-active')) return;
      var d = doc;
      if (nav.dataset.page === 'camera') d = $('module-camera') && $('module-camera').contentDocument;
      var field = d && d.getElementById('cardSearch');
      if (!field || !normalize(field.value)) return;
      var selected = d.querySelector('.studio-item:not([hidden]) .card:not([hidden])[tabindex="0"]');
      (selected || field).focus();
    });
  });

  // Only the hovered tile animates. A packaged sheet is an AE rendering of
  // this exact preset on a distributable fixture. If unavailable the original
  // illustrative canvas remains visible, and its provenance stays explicit.
  var motion = null, waitingSheets = [], decoding = 0;
  var deferred = new WeakMap();
  function poster(v, frame, bitmap) {
    var m = v.sheet, x = frame % m.columns, y = Math.floor(frame / m.columns);
    var width = v.art.width, height = v.art.height;
    if (bitmap.width === width && bitmap.height === height) x = y = 0;
    v.ctx.drawImage(bitmap, x * width, y * height, width, height, 0, 0, width, height);
    v.art.dataset.frame = String(frame);
    if (motion && motion.view === v) v.caption.style.setProperty('--play',String((frame+1)/m.frames));
  }
  function stopMotion() {
    if (!motion) return;
    w.cancelAnimationFrame(motion.raf);
    var run = motion, v = run.view;
    motion = null;
    v.caption.classList.remove('is-playing');
    v.caption.style.removeProperty('--play');
    try { if (v.art) poster(v,v.sheet.poster,run.bitmap); }
    finally { run.bitmap.close(); }
  }
  function animate(v, bitmap) {
    if (motion && motion.view === v) return;
    stopMotion();
    if (!bitmap || !v.art || quiet() || v.sheet.frames < 2) return;
    var run = motion = {view:v,bitmap:bitmap,start:performance.now(),frame:-1};
    v.caption.classList.add('is-playing');
    function tick(t) {
      if (run !== motion) return;
      if (doc.hidden || !v.wrap.isConnected || v.wrap.hidden || quiet() || page() !== 'library') { stopMotion(); return; }
      var frame = Math.floor(Math.max(0,t-run.start) * v.sheet.fps / 1000) % v.sheet.frames;
      if (frame !== run.frame) { poster(v,frame,run.bitmap); run.frame = frame; }
      run.raf = w.requestAnimationFrame(tick);
    }
    run.raf = w.requestAnimationFrame(tick);
  }
  // Keep only the poster crop per visible card. At most two sheets are
  // decoding and one is playing. No full-sheet CSS backgrounds remain live.
  function retireSheet(v) {
    if (motion && motion.view === v) stopMotion();
    v.near = false;
    var index = waitingSheets.indexOf(v);
    if (index >= 0) waitingSheets.splice(index,1);
    if (!v.art) return;
    v.art.width = v.art.height = 0;
    v.art.remove(); v.art = v.ctx = null;
    if (v.alphaBadge) { v.alphaBadge.remove(); v.alphaBadge = null; }
    v.card.classList.remove('has-sheet');
    v.card.dataset.example = '示意';
    v.card.title = v.baseTitle + ' · 动画示意';
  }
  var sheetObserver = w.IntersectionObserver && new w.IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      var v = deferred.get(entry.target);
      if (!v) return;
      if (!entry.isIntersecting) { retireSheet(v); return; }
      v.near = true;
      loadSheet(v,false);
    });
  },{root:library,rootMargin:'110px 0px'});
  function attachSheet(v) {
    var m = (w.DoveCardPreviews || {})[v.preset.id];
    if (!v.card.dataset.example) {
      v.baseTitle = v.card.title;
      v.card.title += ' · 动画示意';
      v.card.dataset.example = '示意';
    }
    if (v.sheet || !m || m.source !== 'ae' || typeof m.file !== 'string') return;
    var file = /^img\/studio\/([\w-]+)\.(?:png|webp|jpe?g)$/i.exec(m.file);
    if (!file || file[1] !== v.preset.id ||
        !Number.isInteger(m.frames) || m.frames < 2 || m.frames > 48 ||
        !(Number.isFinite(m.fps) && m.fps > 0 && m.fps <= 120) ||
        !Number.isInteger(m.columns) || m.columns < 1 || m.columns > Math.min(m.frames,12) ||
        !Number.isInteger(m.poster) || m.poster < 0 || m.poster >= m.frames) return;
    if (m.background !== undefined && !(v.preset.id === 'roto-cutout' && m.background === 'checker')) return;
    if (m.file !== 'img/studio/' + v.preset.id + '.png' || m.frames !== 12 || m.columns !== 6 ||
        m.sample !== 'chocolate-960' || m.inputDigest !== '9031a555b87f2897dd86da446b140f57bcfa4b18a174d2ffcf33907c0bde127a' ||
        !Array.isArray(m.cell) || m.cell.length !== 2 || m.cell[0] !== 288 || m.cell[1] !== 162 ||
        m.fps !== 30 || typeof m.sourceProof !== 'string' || !/^[0-9a-f]{64}$/.test(m.sourceProof)) {
      v.card.dataset.sheetError = 'index';
      v.card.title = v.baseTitle + ' · 样片索引不完整，显示动画示意';
      return;
    }
    v.sheet = {file:m.file,frames:m.frames,fps:m.fps,columns:m.columns,poster:m.poster,background:m.background,sha:m.sourceProof};
    if (sheetObserver) {
      deferred.set(v.card,v);
      sheetObserver.observe(v.card);
    }
  }
  function loadSheet(v, urgent) {
    if (!v.sheet || v.rejectedSheet || v.sheetLoading || (v.art && (!urgent || quiet() || (motion && motion.view === v)))) return;
    var index = waitingSheets.indexOf(v);
    if (index >= 0) waitingSheets.splice(index,1);
    if (urgent) { v.near = true; waitingSheets.unshift(v); }
    else waitingSheets.push(v);
    nextSheet();
  }
  function nextSheet() {
    if (decoding >= 2 || !waitingSheets.length || doc.hidden) return;
    var v = waitingSheets.shift(), m = v.sheet;
    if (!v.near || !v.card.isConnected || v.wrap.hidden || !m) { nextSheet(); return; }
    decoding++; v.sheetLoading = true;
    var unavailable = !w.cep_node || typeof w.cep_node.require !== 'function' || !w.DoveTransport ||
      typeof w.DoveTransport.root !== 'function' || typeof w.createImageBitmap !== 'function';
    function rejectSheet() {
      retireSheet(v);
      v.rejectedSheet = true;
      v.card.dataset.sheetError = unavailable ? 'local' : 'file';
      v.card.title = v.baseTitle + (unavailable ? ' · 无法在本地校验样片，显示动画示意' : ' · 样片校验或读取失败，显示动画示意');
    }
    function viable() {
      return v.near && v.card.isConnected && !v.wrap.hidden && v.sheet === m;
    }
    function done(image, failed) {
      decoding--; v.sheetLoading = false;
      try {
        if (failed) { rejectSheet(); return; }
        if (!viable()) return;
        if (doc.hidden || !image) {
          if (waitingSheets.indexOf(v) < 0) waitingSheets.push(v);
          return;
        }
        var width = 288, height = 162;
        var full = image.width === width*m.columns && image.height === height*2;
        if (!full && !(image.width === width && image.height === height)) { rejectSheet(); return; }
        if (!v.art) {
          v.art = node('canvas','studio-sheet');
          v.art.width = width; v.art.height = height;
          v.ctx = v.art.getContext('2d',{alpha:false,willReadFrequently:true});
          attr(v.art,'aria-hidden','true');
          poster(v,m.poster,image);
          v.card.insertBefore(v.art,v.card.querySelector('.name'));
          v.card.classList.add('has-sheet');
          v.card.dataset.example = 'AE 样片';
          v.card.title = v.baseTitle + ' · AE 渲染样片';
          if (m.background === 'checker') {
            v.alphaBadge = node('span','studio-alpha-badge','透明背景');
            v.card.querySelector('.name').appendChild(v.alphaBadge);
            v.card.title += ' · 棋盘格表示透明背景';
          }
        }
        if (v === hovering && !quiet()) {
          if (full) animate(v,image);
          else loadSheet(v,true);
        }
      } catch (error) {
        rejectSheet();
      } finally {
        if (image && (!motion || motion.bitmap !== image)) image.close();
        nextSheet();
      }
    }
    Promise.resolve().then(function () {
      if (unavailable) throw Error('local verification unavailable');
      if (!viable() || doc.hidden) return null;
      var reader = w.cep_node.require(w.DoveTransport.root() + '/js/card-reader.cjs');
      return reader.read(v.preset.id,m.sha).then(function (bytes) {
        if (!bytes || bytes.length < 45 || bytes.length > 2097152) throw Error('invalid verified bytes');
        return bytes;
      });
    }).then(function (bytes) {
      if (!bytes || !viable() || doc.hidden) return null;
      // Decode a private immutable copy of the already verified bytes. Reopening the URL
      // could otherwise display different data after the integrity check.
      var blob = new w.Blob([new Uint8Array(bytes)],{type:'image/png'});
      if (v === hovering && !quiet()) return w.createImageBitmap(blob);
      return w.createImageBitmap(blob,(m.poster % 6)*288,Math.floor(m.poster/6)*162,288,162);
    }).then(function (image) { done(image,false); },function () { done(null,true); });
  }
  function discardSheets() {
    if (titleObserver) titleObserver.disconnect();
    if (sheetObserver) sheetObserver.disconnect();
    waitingSheets.length = 0;
    cards.forEach(retireSheet);
  }
  // AE may round Chinese text and gaps up to whole CSS pixels. Keep the
  // name together and let the secondary label move before it crowds a title.
  function captionWidth(text) {
    var width=0;
    for (var i=0;i<text.length;i++) width+=text.charCodeAt(i)>255 ? 13 : text.charAt(i)===' ' ? 4 : 9;
    return width;
  }
  function titleFit(v,width) {
    if (!width || !v) return;
    var brief=width < v.titleWidth + v.noteWidth + 42;
    var raised=brief && v.noteWidth && width < v.titleWidth + v.noteWidth + 31;
    var bare=width < v.titleWidth + 31;
    var value=bare ? 'text' : raised ? 'tag' : brief ? 'slim' : 'normal';
    if (v.caption.dataset.fit !== value) v.caption.dataset.fit=value;
  }
  var titleCards = new WeakMap(), titleObserver = typeof w.ResizeObserver === 'function' ?
    new w.ResizeObserver(function (records) {
      for (var i=0;i<records.length;i++) titleFit(titleCards.get(records[i].target),records[i].contentRect.width);
    }) : null;
  function wrap(card, preset, index) {
    var box = node('div','studio-item'), mark = button('studio-star'), view = {card:card,preset:preset,wrap:box,star:mark,index:index};
    mark.appendChild(icon('M10 2 12.5 7.1 18 7.9 14 11.8 15 17.4 10 14.7 5 17.4 6 11.8 2 7.9 7.5 7.1Z'));
    box.dataset.type = preset.cat;
    mark.addEventListener('click',function () { favorite(view); });
    card.setAttribute('aria-keyshortcuts','F');
    view.caption = card.querySelector('.name');
    view.caption.insertBefore(sign(cardSign(preset)),view.caption.firstChild);
    var badge = card.querySelector('.name small');
    if (badge && preset.requiresAnalysis && preset.heritageLabel && badge.textContent === '特效')
      put(badge,preset.heritageLabel);
    if (badge) badge.classList.add(badge.textContent === '特效' ? 'dove-generic' : 'dove-category');
    if (badge && /^\+/.test(preset.name) && badge.textContent === '叠加') badge.dataset.duplicate='1';
    view.titleWidth=captionWidth(preset.name);
    view.noteWidth=badge && !badge.classList.contains('dove-generic') ? captionWidth(badge.textContent)+5 : 0;
    titleFit(view,120);
    if (titleObserver) { titleCards.set(card,view);titleObserver.observe(card); }
    if (camera) card.dataset.card = preset.id;
    star(view); attachSheet(view);
    card.addEventListener('mouseenter',function (e) {
      hovering = view; shift = e.shiftKey;
      loadSheet(view,true);
      if (view.art || view.sheetLoading || waitingSheets.indexOf(view) >= 0 || quiet()) e.stopImmediatePropagation();
      paintContext(state()); animate(view);
    },true);
    card.addEventListener('mouseleave',function () {
      if (hovering === view) {hovering = null; paintContext(state()); stopMotion();}
    });
    card.addEventListener('focus',function () { rove(view); hovering = view; loadSheet(view,true); paintContext(state()); animate(view); });
    mark.addEventListener('focus',function () { rove(view); });
    card.addEventListener('blur',function () {
      if (hovering === view) { hovering = null; paintContext(state()); stopMotion(); }
    });
    card.addEventListener('click',function (e) {
      shift = !!e.shiftKey; paintContext(state()); stopMotion();
      if (grid.classList.contains('is-waiting') && !preset.fx) return;
      var b = state().bound;
      pending = {id:preset.id, previous:b && b.targetId, at:Date.now()};
    },true);
    card.parentNode.insertBefore(box,card); box.appendChild(card); box.appendChild(mark);
    return view;
  }
  function prepareLibrary() {
    var children = Array.prototype.slice.call(grid.children);
    if (!children.length) { discardSheets(); cards = []; stopMotion(); return; }
    if (!children.some(function (el) {return el.classList.contains('card');})) return;
    discardSheets();
    stopMotion(); hovering = null; cards = [];
    children.forEach(function (item,index) {
      var card = item.classList.contains('card') ? item : item.querySelector('.card');
      if (!card) return;
      var p = camera ? catalog.moves.find(function (m) {return m.name === card.querySelector('.name span').textContent;}) :
        catalog.find(card.dataset.card);
      if (p && item === card) cards.push(wrap(card,p,index));
    });
    filter(); schedule();
  }
  observe(grid,{childList:true},prepareLibrary);
  w.addEventListener('dove-card-previews',function () { cards.forEach(attachSheet); });
  observe(grid,{attributes:true,attributeFilter:['class'],subtree:true});
  prepareLibrary();

  // Preserve the underlying sliders, their original listeners and keyboard
  // focus. No replacements, mirrors or observer-driven parameter writes.
  var collapsed = Object.create(null);
  function groupName(section) {
    var title = section.querySelector('h2');
    return title && title.firstChild ? title.firstChild.textContent : '';
  }
  function promote(rows, top) {
    rows.forEach(function (row) {
      if (!row || !row.parentElement || top.contains(row)) return;
      var source = row.parentElement;
      top.appendChild(row);
      if (source.classList.contains('body') && !source.childElementCount && source.parentElement.classList.contains('group'))
        source.parentElement.hidden = true;
    });
  }
  function leadControls(b) {
    if (camera) {
      var head = groups.firstElementChild, timing = head && head.nextElementSibling;
      if (head && head.querySelector('input[type=range]')) {
        head.classList.add('focus-controls');
        if (timing && groupName(timing) === '时间') timing.classList.add('studio-move-time');
        adjust.classList.add('paired-controls');
      } else adjust.classList.remove('paired-controls');
      return;
    }
    if (!b) return;
    var first = groups.querySelector('.focus-controls'), name = catalog.find(b.preset);
    var control = function (key) { return groups.querySelector('.row[data-param="' + key + '"]'); };
    function inspector(items,title) {
      if (!items.some(Boolean)) return;
      first = node('div','group focus-controls');
      var body = node('div','body');
      first.appendChild(node('h2','',title + ' · 常用')); first.appendChild(body);
      groups.insertBefore(first,groups.firstChild);
      promote(items,body);
    }
    if (!first && b.fx) {
      var main = groups.firstElementChild;
      // Preserve the heritage editor's channel locks, manual mix and history
      // as a distinct group. Its original rows keep every listener in place.
      if (main && main.querySelectorAll('.row[data-param]').length <= 5 &&
          main.querySelectorAll('button:not(.restore-param),.seg,.dirs').length < 10) {
        first = main;
        first.classList.add('focus-controls');
      } else if (main) {
        var mix = Array.prototype.slice.call(main.querySelectorAll('.body > .row[data-param]'),0,4);
        if (b.fx === 'leak') mix.push(main.querySelector('.dirs'));
        inspector(mix,name && name.name || '叠加');
      }
      if (first && b.fx === 'blur') {
        var sustain = control('sustain');
        if (sustain) {
          var tip = sustain.closest('.group').querySelector('h2 span');
          if (tip) sustain.title = tip.textContent;
          promote([sustain],first.querySelector('.body'));
        }
      }
    }
    if (!first && b.roto) {
      var duration = control('durationFrames');
      var style = duration && duration.parentElement.querySelector('.seg');
      inspector([style,control('hold'),duration,control('momentum'),control('feather')],name && name.name || '主体');
    }
    if (!first && name && name.adapter && control('master')) {
      // Long-lived recipes also carry the common texture defaults. Only the
      // writer's own controls describe what makes this particular shot move.
      var heritage = w.DoveHeritage && w.DoveHeritage.data && w.DoveHeritage.data.transitions;
      var recipe = heritage && heritage[name.id];
      var priorities = {
        'timeslice':'frames bandPace bandProtect count',
        'dove-silk-ribbon':'moveAngle meltDepth moveHalo',
        'elastic-chocolate-snap':'moveBounce moveZoom moveAngle',
        'bokeh-rack':'lensSize moveHalo lensDistance',
        'anamorphic-halation':'moveExposure moveHalo moveShutter',
        'depth-parallax-dive':'depthTravel moveZoom moveAngle',
        'roto-glass-cloak':'meltDepth moveHalo maskSoft',
        'roto-cutout':'maskRemove maskContract maskSoft',
        'roto-glow-edge':'moveHalo maskWidth maskSoft',
        'roto-bg-blur':'lensSize lensRound maskSoft',
        'roto-clone-echo':'echoFrames echoMix facetTravel'
      };
      var keys = priorities[name.id] ? priorities[name.id].split(' ') :
        (recipe ? recipe.defs.map(function (d) { return d[0]; }) : Object.keys(name.params || {}));
      keys = keys.filter(function (k) { return k !== 'master' && k !== 'durationFrames' && k !== 'peak'; });
      var items = keys.map(control).filter(Boolean).slice(0,name.id === 'timeslice' ? 4 : 3);
      // Preserve direction or axis when a card doesn't have enough numeric
      // controls (e.g. the shutter move). Do not substitute unrelated knobs.
      var sameGroup = items[0] && items[0].parentElement;
      if (sameGroup && items.length < 3) {
        var option = sameGroup.querySelector('.seg,.dirs');
        if (option) items.push(option);
      }
      inspector([control('master')].concat(items),name.name);
    }
    if (!first && control('master')) {
      var useful = ['softness','bloom','flow','mapSimilar'].map(control).filter(Boolean);
      inspector([control('master')].concat(useful.slice(0,2)),name && name.name || '转场');
    }
    if (first && name && /^(pip|portal|slit)$/.test(name.id) && control('winSize')) {
      var leader = first.querySelector('.body');
      var rim = control('softness');
      promote([control('winHold'),control('winZoom'),rim], leader);
      if (rim) rim.title = '开窗边缘的柔和度。0% 保留最小羽化，100% 最柔和。';
      var picker = groups.querySelector('.shot-picker.is-window');
      if (picker && !leader.querySelector('.studio-locate')) {
        var locate = button('studio-locate chip-btn','调整窗位','定位到可拖动的窗口画面');
        locate.addEventListener('click',function () {
          var section = picker.closest('.group');
          if (section) {
            var toggle = section.querySelector('.studio-disclosure');
            if (toggle && toggle.getAttribute('aria-expanded') === 'false') toggle.click();
          }
          picker.tabIndex = -1; picker.focus({preventScroll:true});
          picker.scrollIntoView({block:'center',behavior:'auto'});
        });
        var heading = first.querySelector('h2');
        first.classList.add('studio-has-locate');
        (heading || leader).appendChild(locate);
      }
    }
    if (first) {
      var help = first.querySelector('h2 small');
      if (help && help.textContent === '双击恢复本卡值') put(help,'双击滑块复位');
      if (!b.fx && !b.roto && first.querySelectorAll('.row[data-param],.seg,.dirs,.curve-chips').length < 3) {
        var rhythm = Array.prototype.find.call(groups.children,function (g) { return groupName(g) === '节奏'; });
        if (rhythm) promote([rhythm.querySelector('.curve-chips')],first.querySelector('.body'));
      }
      first.classList.toggle('studio-dense',first.querySelectorAll('.row[data-param]').length >= 4);
      adjust.classList.add('paired-controls');
    }
  }
  function setReset(g) {
    var reset = g && g.querySelector('.studio-reset');
    if (!reset) return;
    var n = g.querySelectorAll('.row.is-edited[data-param]:not([data-param="durationFrames"]):not([data-param="peak"]) .restore-param:not(:disabled)').length;
    reset.disabled = !n;
    reset.title = n ? '同时恢复这组的 ' + n + ' 个已改数值，保留时间和手改关键帧' : '没有已改数值';
    attr(reset,'aria-label',reset.title);
  }
  function enhanceSection(g,index) {
    var h = g.querySelector('h2'), body = g.querySelector('.body'), name = groupName(g);
    if (!h || !body || !name || g.dataset.studioReady) return;
    g.dataset.studioReady = '1';
    var focus = g.classList.contains('focus-controls');
    if (!focus) {
      var id = activeId + ':' + name;
      var toggle = button('studio-disclosure',name);
      toggle.insertBefore(icon('M6 3 13 10 6 17'),toggle.firstChild);
      h.replaceChild(toggle,h.firstChild);
      body.id = body.id || 'studioGroup-' + index;
      attr(toggle,'aria-controls',body.id);
      function fold(value) {
        body.hidden = value;
        g.classList.toggle('is-folded',value);
        attr(toggle,'aria-expanded',!value);
      }
      fold(!!collapsed[id]);
      toggle.addEventListener('click',function () {
        collapsed[id] = !body.hidden;
        fold(collapsed[id]);
        if (!body.hidden && body.querySelector('canvas')) w.dispatchEvent(new Event('resize'));
      });
    }
    var resetValues = camera ? w.DoveCameraResetGroup : w.DoveResetGroup;
    if (typeof resetValues === 'function' && body.querySelectorAll('.row[data-param]').length > 1) {
      var reset = button('studio-reset','组复位');
      reset.addEventListener('click',function () {
        if (!g.isConnected || g.parentElement !== groups || body.hidden) return;
        var byKey = doc.activeElement === reset && reset.matches(':focus-visible');
        if (resetValues(g) && byKey) {
          w.requestAnimationFrame(function () {
            var current = groups.children[index];
            var focus = current && current.querySelector('input:not(:disabled),button:not(:disabled)');
            if (focus) focus.focus({preventScroll:true});
          });
        }
      });
      h.appendChild(reset); setReset(g);
    }
  }
  // Sampling and typed swatches both use bounded RGB. State this at the
  // point of use without changing the effect, profile or saved colour.
  var swatches = [], swatchMessage = null;
  function prepareSwatches() {
    swatches = []; swatchMessage = null;
    each(groups.querySelectorAll('.swatches'),function (row,index) {
      var sw = row.querySelector('.swatch'), label = row.querySelector('.swatch-label');
      if (!sw || !label) return;
      attr(sw,'aria-label','选择' + label.textContent);
      var explanation = row.querySelector('.studio-color-note');
      if (!explanation) {
        explanation = node('span','studio-color-note');
        explanation.hidden = true;
        row.appendChild(explanation);
      }
      explanation.id = 'studioColorNote-' + index;
      swatches.push({note:explanation,buttons:row.querySelectorAll('button')});
    });
  }
  function updateSwatches(s) {
    if (!swatches.length) return;
    var p = s.displayProfile, bounded = p && p.bpc === 32;
    var unknown = p && typeof p.space !== 'string';
    var managed = p && (p.ocio || p.linear || /ocio|opencolorio/i.test(p.engine || '') ||
      (!unknown && !/^(?:none|无)?$/i.test(p.space.trim())));
    var message = bounded ? '32 位取色限 0–1，超白与负值截断。' : '';
    if (managed) message += '已启用色彩管理，请在 AE 核色。';
    else if (unknown) message += '色彩管理状态未知，请在 AE 核色。';
    if (swatchMessage === message) return;
    swatchMessage = message;
    swatches.forEach(function (v) {
      put(v.note,message); v.note.hidden = !message;
      each(v.buttons,function (b) {
        var ids = (b.getAttribute('aria-describedby') || '').split(/\s+/).filter(function (id) {
          return id && id !== v.note.id;
        });
        if (message) ids.push(v.note.id);
        if (ids.length) attr(b,'aria-describedby',ids.join(' '));
        else b.removeAttribute('aria-describedby');
      });
    });
  }
  function enhanceGroups() {
    var b = state().bound;
    prepareSwatches();
    if (!groups.childElementCount) return;
    activeId = b && b.preset || '';
    leadControls(b);
    each(groups.children,enhanceSection);
    each(groups.querySelectorAll('.row'),function (row) {
      var range = row.querySelector('input[type=range]'), field = row.querySelector('input.val');
      if (range && field) {
        row.classList.add('studio-slider');
        var channel = row.querySelector('label .chip-btn[aria-pressed]');
        if (channel) {
          row.classList.add('studio-channel');
          attr(channel,'aria-label',channel.textContent + ' ' + range.getAttribute('aria-label'));
        }
        var unit = {master:'%',frames:'帧',bandProtect:'%',winX:'%',winY:'%',winFeather:'%',angle:'°',flowAngle:'°'}[row.dataset.param];
        if (unit && !/[%°帧]/.test(field.value)) row.dataset.unit = unit;
      }
    });
    if (w.DoveStudioInput) w.DoveStudioInput.describe(groups);
    labels(groups);
    schedule();
  }
  function labels(part) {
    each(part.querySelectorAll('button.switch, button.icon, .seg > button, .dirs button'),function (btn) {
      if (btn.classList.contains('switch') && !btn.hasAttribute('aria-label')) {
        var name = btn.parentNode.querySelector('.label, label');
        if (name) attr(btn,'aria-label', name.textContent);
      } else if (btn.title && !btn.hasAttribute('aria-label')) attr(btn,'aria-label', btn.title);
      if (btn.parentElement.id !== 'scopeSeg' && (btn.parentElement.classList.contains('seg') || btn.parentElement.classList.contains('dirs')))
        attr(btn,'aria-pressed',btn.classList.contains('is-active'));
    });
  }
  observe(groups,{childList:true},enhanceGroups);
  observe(groups,{attributes:true,attributeFilter:['class'],subtree:true},function (records) {
    records.forEach(function (record) {
      var el = record.target;
      if (el.classList.contains('row')) setReset(el.closest('.group'));
      if (el.tagName === 'BUTTON' && el.closest('.seg,.dirs')) attr(el,'aria-pressed',el.classList.contains('is-active'));
    });
  });
  observe($('settingsBody'),{childList:true},function () { labels($('settingsBody')); });
  observe($('liveTitle'),{childList:true});
  observe($('chipText'),{childList:true});
  observe($('moduleChipText'),{childList:true});
  observe($('smoothSwitch'),{attributes:true,attributeFilter:['aria-checked']});
  observe($('scopeSeg'),{attributes:true,attributeFilter:['class'],subtree:true});
  observe($('pageTitle'),{childList:true});
  observe($('adjustBody'),{attributes:true,attributeFilter:['hidden']});
  var layerBox = $('layers'), layerFocus = false, layerKey = '', layerScroll = 0;
  function revealLayer(resized) {
    if (!layerBox || layerBox.hidden || !layerBox.clientHeight) return;
    var current = layerBox.querySelector('.layer-chip.is-current');
    if (!current) return;
    var focused = layerBox.contains(doc.activeElement) && doc.activeElement;
    var key = Array.prototype.map.call(layerBox.children,function (el) {
      return (el === current ? '*' : '') + el.textContent;
    }).join('\n');
    if (layerFocus && doc.activeElement === doc.body) current.focus({preventScroll:true});
    if (!resized && key === layerKey) { layerBox.scrollTop = layerScroll; return; }
    layerKey = key;
    var box = layerBox.getBoundingClientRect(), target = (focused || current).getBoundingClientRect();
    if (target.bottom > box.bottom) layerBox.scrollTop += target.bottom - box.bottom;
    else if (target.top < box.top) layerBox.scrollTop -= box.top - target.top;
    layerScroll = layerBox.scrollTop;
  }
  if (layerBox) {
    attr(layerBox,'role','group'); attr(layerBox,'aria-label','实例图层，从上到下');
    doc.addEventListener('focusin',function (e) { layerFocus = layerBox.contains(e.target); });
    layerBox.addEventListener('scroll',function () { layerScroll = layerBox.scrollTop; });
    observe(layerBox,{childList:true},function () {
      each(layerBox.querySelectorAll('.layer-chip'),function (chip) {
        attr(chip,'aria-pressed',chip.classList.contains('is-current'));
      });
      w.requestAnimationFrame(function () { revealLayer(false); });
    });
  }
  observe($('toast'),{childList:true,attributes:true,attributeFilter:['class','title']},function (records) {
    if (!camera && records.some(function (r) { return r.type === 'childList'; })) receiptFor = receiptOwner(state());
    schedule();
  });
  observe($('errorBar'),{attributes:true,attributeFilter:['hidden']});
  observe($('sync'),{attributes:true,attributeFilter:['class']});
  if (!camera) groups.addEventListener('focusout',schedule);
  w.addEventListener('dove-applied',function(e) {
    var result = e.detail;
    if (result && result.targetId && catalog.find(result.id)) { record(result.id); pending = null; }
  });
  if ($('progress')) { attr($('progress'),'role','status'); attr($('progress'),'aria-live','polite'); }
  function refresh() {
    if (suspended) return;
    var s = state(), b = s.bound;
    updateSwatches(s);
    paintContext(s);
    var pageName = page();
    attr(doc.body, 'data-studio-page', pageName);
    if (pageName !== 'library' || doc.body.classList.contains('module-open')) stopMotion();
    if (pending) {
      var success = b && (b.preset === pending.id || (camera && grid.querySelector('[data-card="' + pending.id + '"].is-current')));
      if (success && (b.targetId !== pending.previous || (pageName === 'adjust' && $('progress').hidden))) {
        record(pending.id); pending = null;
      } else if (Date.now() - pending.at > 180000 || ($('errorBar') && !$('errorBar').hidden)) pending = null;
    }
    var toggle = $('toggleBtn');
    if (toggle) {
      attr(toggle,'aria-pressed',!toggle.classList.contains('is-off'));
      attr(toggle,'aria-label',toggle.classList.contains('is-off') ? '启用当前效果' : '停用当前效果');
    }
    if (proof) proof.refresh();
  }
  w.addEventListener('resize',function () {
    reflowLibrary();
    var current = doc.activeElement;
    if (layerBox && !layerBox.hidden) w.requestAnimationFrame(function () { revealLayer(true); });
    if (current && current.matches('input.val:focus')) {
      w.requestAnimationFrame(function () {
        if (current.isConnected && current === doc.activeElement) current.scrollIntoView({block:'nearest',inline:'nearest'});
      });
    }
    schedule();
  });
  doc.addEventListener('visibilitychange',function () { if (doc.hidden) stopMotion(); else nextSheet(); });
  w.addEventListener('beforeunload',function () { suspended = true; stopMotion(); discardSheets(); });
  labels(doc);
  if (groups.childElementCount) enhanceGroups();
  w.DoveStudio = {state:state, note:note, refresh:schedule};
  if (!camera && w.DoveStudioProof) proof = w.DoveStudioProof.mount(w.DoveStudio);
  refresh();
})(window, document);
