/* Numeric control contract shared by the main inspector and the camera panel. */
(function(w) {
  'use strict';
  function parse(text) {
    var s = String(text).trim().replace(/[０-９]/g, function(x) { return String.fromCharCode(x.charCodeAt(0) - 65248); })
      .replace(/[−－]/g,'-').replace(/＋/g,'+').replace(/．/g,'.');
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) return null;
    var x = Number(s);
    return isFinite(x) ? x : null;
  }
  function fallback(d,preset) {
    var value = preset && preset.params && preset.params[d.key];
    return typeof value === 'number' && isFinite(value) && value >= d.min && value <= d.max ? value : d.def;
  }
  function attach(options) {
    var d = options.spec, field = options.field, range = options.range, name = options.name || d.label;
    var step = Math.pow(10, -(d.digits || 0)), reset = fallback(d,options.preset), aborted = false, initial = '';
    var row = options.row, label = options.label, button = document.createElement('button');
    var hint = '双击滑杆恢复 ' + reset + '。数值框用 ↑ ↓ 微调，Shift 加速，Esc 取消';
    button.type = 'button'; button.className = 'restore-param'; button.textContent = '↺';
    button.title = '恢复 ' + name + ' 到 ' + reset;
    button.setAttribute('aria-label', button.title);
    label.appendChild(button);
    field.setAttribute('aria-label',name+' 数值'); range.setAttribute('aria-label',name);
    field.setAttribute('inputmode','decimal'); field.title = range.title = hint;
    function end(value) {
      if (options.current && !options.current()) return;
      if (range.disabled || field.disabled || value === null || !isFinite(value) || value === options.get()) {options.paint();return;}
      options.set(value,true); if (row.after) row.after();
    }
    function restore() { end(reset); }
    range.addEventListener('dblclick', restore);
    button.addEventListener('click',restore);
    field.addEventListener('focus',function() {
      aborted=false;if(options.editing) options.editing(true);
      field.value=String(Number(Number(options.get()).toFixed(d.digits || 0)));
      initial=field.value;field.select();
    });
    field.addEventListener('keydown',function(e){
      if (e.isComposing) return;
      if (e.key === 'Enter' || e.key === 'Escape') {
        aborted = e.key === 'Escape'; e.preventDefault();field.blur();return;
      }
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      var x = parse(field.value); if (x === null) x = options.get();
      x += (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
      field.value = String(Number(Math.max(d.min,Math.min(d.max,x)).toFixed(d.digits || 0)));
    });
    field.addEventListener('blur',function(){
      if(options.editing) options.editing(false);
      var next = aborted || initial === field.value ? null : parse(field.value);
      aborted = false;end(next);
    });
    return function(v){
      var customized = typeof reset === 'number' && isFinite(reset) && Math.abs(v-reset) >= step/2;
      button.disabled = !!field.disabled || !customized;
      row.classList.toggle('is-edited', customized);
      range.setAttribute('aria-valuetext',field.value);
    };
  }
  function frameCounts(p,b) {
    var n=p.durationFrames, pre=Math.max(1,Math.min(n-2,Math.round((n-1)*p.peak/100)));
    // The host may shift the window to stay within the shot. Its actual
    // frame limits take precedence once the latest gesture is committed.
    if (b && b.window && b.fps && b.cue && typeof b.cue.peak==='number' && b.params &&
        b.params.durationFrames===n && b.params.peak===p.peak) {
      var a=Math.round(b.window[0]*b.fps), z=Math.round(b.window[1]*b.fps);
      if (z>=a && a<=b.cue.peak && b.cue.peak<=z) {
        n=z-a+1;pre=b.cue.peak-a;
      }
    }
    return {n:n,pre:pre,post:n-1-pre};
  }
  w.DoveParameter = {parse:parse,fallback:fallback,attach:attach,frameCounts:frameCounts};
})(window);
