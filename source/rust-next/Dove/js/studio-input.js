/* Range input in CEP. Preserve the panel's one owner and one release event.
   Relative fine motion also works on older engines with mouse events only. */
(function (w, doc) {
  'use strict';
  var camera = doc.body.getAttribute('data-dove-module') === 'camera';
  var drag = null, suppressed = null, emitting = false, composing = false, abandoning = null;
  var tap = null;
  function listen(name, fn) { w.addEventListener(name, fn, true); }
  function dial(el) {
    return el && el.tagName === 'INPUT' && el.type === 'range' && !el.disabled &&
      el.closest('#groups .row') && el.isConnected;
  }
  function fingerprint() {
    if (camera && w.DovePanelInfo) {
      var m = w.DovePanelInfo();
      return JSON.stringify([m.compName, m.bound, m.mode, m.preset, m.page, m.locked]);
    }
    var state = w.DoveStudioState && w.DoveStudioState(), bound = state && state.bound;
    if (!bound) return '';
    return JSON.stringify([state.session, state.projectKey, state.compId, bound.compId, bound.targetId,
      bound.uid, bound.preset || bound.fx, state.locked, state.uncertain]);
  }
  function active(g) {
    return g && dial(g.input) && g.key === fingerprint();
  }
  function emit(range, type) {
    var previous = emitting;
    emitting = type;
    try { range.dispatchEvent(new Event(type, {bubbles:true})); }
    finally { emitting = previous; }
  }
  function stop(e) { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); }
  function discard(g) {
    drag = null;
    g.input.classList.remove('fine-motion');
    if (!g.input.isConnected) return;
    // The controller retains the unrounded model value. Older slider owners
    // only expose the range, so let them paint the original value once.
    var fallback = g.input.dispatchEvent(new Event('dove-cancel', {cancelable:true}));
    if (fallback && active(g) && g.input.value !== g.start) {
      g.input.value = g.start;
      emit(g.input, 'input');
    }
    suppressed = {input:g.input, value:g.input.value};
  }
  function cancelTap() {
    if (!tap) return;
    var g = tap;
    clearTimeout(g.timer); tap = null;
    discard(g);
  }
  function deferTap(g) {
    // The native input event already updated the owner, readout and preview.
    // Keep only a stationary track tap open briefly for a second click.
    // A real drag and keyboard edits never pay this delay.
    drag = null; tap = g;
    suppressed = {input:g.input, value:g.input.value};
    g.timer = setTimeout(function () {
      if (tap !== g) return;
      if (!active(g) || doc.hidden || !g.input.getClientRects().length ||
          (!camera && doc.body.classList.contains('module-open'))) { cancelTap(); return; }
      tap = null;
      if (camera) emit(g.input,'change');
      else g.input.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,button:0}));
    },220);
  }
  function begin(e) {
    if (e.button !== 0) return;
    if (tap) {
      var second = tap.input === e.target && e.detail === 2;
      cancelTap();
      // Let the existing dblclick listener perform the only reset. A
      // second native jump before that listener would create an undo step.
      if (second) { e.preventDefault(); return; }
    }
    suppressed = null;
    if (drag) discard(drag);
    if (!dial(e.target)) return;
    var el = e.target;
    if (e.shiftKey) {
      // With a relative drag, pressing at x must not jump to x's full-scale
      // value before the first move.
      e.preventDefault();
      el.focus({preventScroll:true});
      if (!dial(el)) return;
    }
    var box = el.getBoundingClientRect(), span = Number(el.max) - Number(el.min);
    var track = Math.max(1,box.width - 12);
    var thumb = box.left + 6 + (Number(el.value) - Number(el.min)) / (span || 1) * track;
    drag = {input:el, key:fingerprint(), start:el.value, last:e.clientX, x:e.clientX, moved:false,
      thumb:Math.abs(e.clientX - thumb) <= 7,
      relative:e.shiftKey, current:Number(el.value), value:el.value,
      perPixel:span / track};
    el.classList.toggle('fine-motion', e.shiftKey);
  }
  function move(e) {
    var g = drag;
    if (!g) return;
    if (!active(g)) { discard(g); return; }
    if (e.type === 'mousemove' && e.buttons === 0) { finish(e); return; }
    // MouseEvent uses integral CSS pixels. PointerEvent can report a
    // fraction for the same position, especially at fractional DPI.
    var x = Math.floor(e.clientX), dx = x - g.last;
    g.last = x;
    if (x !== g.x) g.moved = true;
    g.pinned = g.moved && x === g.x;
    if (g.pinned) {
      g.current = Number(g.start); g.value = g.start;
      if (g.input.value !== g.start) {
        g.input.value = g.start;
        emit(g.input,'input');
      }
      return;
    }
    if (!g.relative && !e.shiftKey) return;
    if (!g.relative) {
      g.relative = true;
      g.current = Number(g.input.value);
      g.value = g.input.value;
    }
    if (e.cancelable) e.preventDefault();
    g.input.classList.toggle('fine-motion', !!e.shiftKey);
    g.current = Math.min(Number(g.input.max), Math.max(Number(g.input.min),
      g.current + dx * g.perPixel * (e.shiftKey ? 0.1 : 1)));
    // Delegate step rounding to the same browser input that drives the
    // regular gesture. Preserve the fraction left over from slow movements.
    g.input.value = String(g.current);
    if (g.input.value === g.value) return;
    g.value = g.input.value;
    emit(g.input, 'input');
  }
  function finish(e) {
    if (tap && e.type === 'mouseup' && e.button === 0 && e.target === tap.input) {
      e.stopPropagation(); return;
    }
    var g = drag;
    if (!g || (e.type === 'mouseup' && e.button !== 0) ||
        (e.type === 'pointerup' && (e.button !== 0 || e.isPrimary === false))) return;
    if (g.relative && (e.type === 'pointerup' || e.type === 'mouseup') && Number.isFinite(e.clientX)) move(e);
    if (!active(g)) { discard(g); return; }
    var atStart = Math.floor(e.clientX) === g.x;
    // The browser can recenter a thumb grabbed at its edge, changing the
    // numeric step even when the pointer returns to the exact press pixel.
    if (g.moved && atStart) { discard(g); return; }
    if (!g.relative && !g.thumb && !g.moved && atStart && g.start !== g.input.value &&
        (e.type === 'pointerup' || e.type === 'mouseup')) {
      e.stopPropagation(); deferTap(g); return;
    }
    drag = null;
    g.input.classList.remove('fine-motion');
    if (!active(g)) return;
    if (g.relative || g.early) suppressed = {input:g.input, value:g.input.value};
    // The transition controller owns native release on document capture.
    // The camera mixer (and the lost-mouseup fallback) relies on change.
    if ((camera && (g.relative || g.early)) || e.type === 'mousemove') {
      if (!camera || g.input.value !== g.start) emit(g.input,'change');
      if (!camera && e.type === 'mousemove')
        g.input.dispatchEvent(new MouseEvent('mouseup', {bubbles:true, button:0}));
    }
  }
  function nativeEcho(e) {
    if (emitting === e.type) return;
    var g = suppressed && suppressed.input === e.target ? suppressed : drag;
    if (!g || g.input !== e.target) return;
    // In a mouse-only CEP a change may precede mouseup, even several
    // times per drag. Keep the live input but release the owner just once.
    if (e.type === 'change' && g === drag) { g.early = true; stop(e); return; }
    if (!e.isTrusted || !(g.relative || g.pinned || g === suppressed)) return;
    // A native drag that switched to relative motion can still send its last
    // absolute position. It must not overwrite the precise release or Esc.
    g.input.value = g.value;
    stop(e);
  }
  function numberField(el) {
    return el && el.tagName === 'INPUT' && el.classList.contains('val') &&
      !el.disabled && el.closest('#groups .row') && el.parentElement.querySelector('input[type=range]');
  }
  function key(e) {
    if (composing || e.isComposing || e.keyCode === 229) {
      // Some IMEs clear isComposing just before the confirmation key.
      // Leave the browser default available to the IME, but keep the
      // shared field handler from committing or blurring on that key.
      if (!e.isComposing && numberField(e.target) && /^(Enter|Escape|ArrowUp|ArrowDown)$/.test(e.key))
        e.stopPropagation();
      return;
    }
    if (tap && e.key !== 'Shift' && e.key !== 'Control' && e.key !== 'Alt' && e.key !== 'Meta') {
      cancelTap();
      if (e.key === 'Escape') { stop(e); return; }
    }
    if (e.key === 'Escape' && drag) { stop(e); discard(drag); return; }
    if (suppressed && e.target === suppressed.input && !drag &&
        /^(Arrow|Home|End|Page)/.test(e.key)) suppressed = null;
    var range = numberField(e.target);
    if (range && e.key === 'Escape') {
      // The parameter owner restores its model on blur. An invalid draft
      // discarded intentionally is not an input error.
      abandoning = e.target;
      return;
    }
    if (!range || !e.shiftKey || e.altKey || e.metaKey || e.ctrlKey ||
        (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    var x = w.DoveParameter.parse(e.target.value);
    if (x === null) return;
    stop(e);
    var step = Number(range.step) || 1;
    var value = Math.max(Number(range.min), Math.min(Number(range.max), x + (e.key === 'ArrowUp' ? step : -step)));
    e.target.value = String(Number(value.toFixed(8)));
  }
  function validate(e) {
    var field = e.target, range = numberField(field);
    if (!range || !w.DoveParameter) return;
    if (field === abandoning) { abandoning = null; return; }
    var value = w.DoveParameter.parse(field.value);
    if (!composing && value !== null && value >= Number(range.min) && value <= Number(range.max)) return;
    // The shared editor ignores a null parse and repaints the live number.
    // An unfinished IME or a value outside the limits never mutates a layer.
    field.value = '';
    if (!composing && w.DoveStudio && w.DoveStudio.note)
      w.DoveStudio.note('请输入 ' + range.min + ' 到 ' + range.max + ' 之间的数值，已保留原值。');
    composing = false;
  }
  function describe(group) {
    if (!group) return;
    group.querySelectorAll('.row input[type=range]').forEach(function (el) {
      var field = el.parentElement.querySelector('input.val');
      if (!field) return;
      var param = el.parentElement.dataset.param;
      var name = el.getAttribute('aria-label') || '';
      var suffix = field.value.replace(/^[-+]?(?:\d+\.?\d*|\.\d+)\s*/,'').trim();
      var embedded = /\s·\s([^\s]+)$/.exec(name);
      var unit = el.parentElement.dataset.unit || suffix || (embedded && embedded[1]) || '';
      var info = el.min + ' – ' + el.max + (unit ? ' ' + unit : '') + '，步长 ' + (el.step || 1);
      var button = el.parentElement.querySelector('.restore-param');
      var initial = button && button.title && button.title.split(' 到 ').pop();
      if (initial) info += '，默认 ' + initial;
      if (el.disabled) info += param === 'mapSimilar' ? '，旧版权重模式下不可编辑' : '，当前包络不可直接编辑';
      else if (param === 'softness' && name === '窗口羽化') info += '，控制开窗边缘的柔和度';
      else if (param === 'bandPace') info += '，负值舒展，正值紧凑';
      else if (param === 'bandProtect') info += '，仅在有逐帧主体图的丝滑实例可用';
      el.title = info + '\n按住 Shift 拖动细调，双击复位，Esc 取消';
      field.title = info + '\n↑ ↓ 调节，回车提交，Esc 取消';
      field.setAttribute('aria-description', field.title);
      el.setAttribute('aria-description', el.title);
      el.setAttribute('aria-keyshortcuts','Escape');
    });
  }
  listen('compositionstart', function (e) { composing = e.target; });
  listen('focus', function (e) { abandoning = null; if (composing !== e.target) composing = false; });
  listen('compositionend', function () { composing = false; });
  listen('keydown', key);
  listen('mousedown', begin);
  listen('mousemove', move);
  listen('pointerup', finish);
  listen('mouseup', finish);
  function abandon() { cancelTap(); if (drag) discard(drag); }
  listen('pointercancel', function (e) { if (e.isPrimary !== false) abandon(); });
  listen('pagehide',abandon);
  doc.addEventListener('visibilitychange',function () { if (doc.hidden) abandon(); });
  listen('blur', function (e) {
    if (e.target === w || (tap && e.target === tap.input) || (drag && e.target === drag.input)) abandon();
    else validate(e);
  });
  listen('change', nativeEcho);
  listen('input', nativeEcho);
  w.DoveStudioInput = {describe:describe};
})(window, document);
