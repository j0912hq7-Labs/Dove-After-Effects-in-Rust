/* Optional controls for compiled motion. The caller owns the instance and the
   single commit. Reading an old instance must not create default fields. */
(function (w, doc) {
  'use strict';
  function el(parent, tag, cls, label) {
    var node = doc.createElement(tag);
    node.className = cls;
    if (label) node.textContent = label;
    parent.appendChild(node);
    return node;
  }
  function line(parent, title) {
    var row = el(parent, 'div', 'dove-motion-line');
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', title);
    return row;
  }
  function paint(btn, selected) {
    btn.classList.toggle('is-active', !!selected);
    btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
  }
  function button(parent, id, label, title) {
    var btn = el(parent, 'button', 'chip-btn', label);
    btn.type = 'button'; btn.id = id; btn.title = title;
    return btn;
  }
  function toggle(row, model, key, id, label, hint, valid, apply) {
    var btn = button(row, id, label, hint);
    paint(btn, model[key]);
    btn.addEventListener('click', function () {
      if (!valid()) return;
      model[key] = model[key] ? 0 : 1;
      paint(btn, model[key]); apply(true);
    });
  }
  function shake(content, p, changed) {
    function valid() { return content.isConnected !== false && !!p.shakeOn; }
    var row = line(content, '震动循环和单轴预览');
    toggle(row, p, 'shakeLoop', 'sh-loop', '循环', '让震动沿本段周期衔接，保留首尾淡入淡出', valid, changed);
    var group = el(row, 'div', 'seg small'); group.id = 'sh-iso-bar';
    group.setAttribute('role', 'group'); group.setAttribute('aria-label', '仅输出指定轴的位移和旋转');
    var choices = ['全轴', 'X', 'Y', 'Z'].map(function (label, axis) {
      var btn = button(group, 'sh-iso-' + axis, label, axis ?
        '仅输出 ' + label + ' 位移和旋转，保留其他轴的数值' : '恢复所有轴');
      btn.setAttribute('data-iso', String(axis));
      paint(btn, (p.shakeIso || 0) === axis);
      btn.addEventListener('click', function () {
        if (!valid() || (p.shakeIso || 0) === axis) return;
        p.shakeIso = axis;
        choices.forEach(function (other, i) { paint(other, i === axis); });
        changed(true);
      });
      return btn;
    });
  }

  var poseKeys = ['camYaw', 'camPitch', 'camRoll'];
  function angle(v) { return Math.round(Math.max(-45, Math.min(45, v)) * 10) / 10; }
  function camera(body, pose, p, type, valid, apply) {
    var tools = line(body, '轨迹');
    function current() { return body.isConnected !== false && pose.isConnected !== false && valid(); }
    toggle(tools, p, 'camRev', 'cam-rev', '反向', '反向采样整段轨迹，保留曲线和参数', current, apply);
    if (type === 'handheld') toggle(tools, p, 'camLoop', 'cam-loop', '循环手持', '让手持运动在本段周期内平滑衔接', current, apply);
    var holder = el(pose, 'div', 'dove-pose');
    var face = el(holder, 'div', 'dove-pose-face');
    face.id = 'camPose'; face.tabIndex = 0;
    face.setAttribute('role', 'group');
    face.setAttribute('aria-label', '相机姿态。拖动或方向键调节偏航和俯仰，Shift 精调，双击复位');
    var orbit = el(face, 'div', 'dove-pose-orbit');
    var point = el(orbit, 'span', 'dove-pose-point');
    var info = el(holder, 'div', 'dove-pose-info');
    var read = el(info, 'output', 'dove-pose-values');
    var reset = button(info, 'cam-pose-reset', '姿态归零', '归零三轴，保留当前运镜轨迹');
    var gesture = null;
    function values() { return poseKeys.map(function (k) { return p[k] || 0; }); }
    function repaint() {
      var v = values();
      // Project the camera forward vector, keeping the roll ring independent.
      var yaw = v[0] * Math.PI / 180, pitch = v[1] * Math.PI / 180;
      point.style.left = (50 + 53 * Math.sin(yaw) * Math.cos(pitch)) + '%';
      point.style.top = (50 - 53 * Math.sin(pitch)) + '%';
      face.style.setProperty('--bank', v[2] + 'deg');
      read.textContent = '偏航 ' + v[0] + '°　俯仰 ' + v[1] + '°　滚转 ' + v[2] + '°';
      reset.disabled = !v.some(function (x) { return x !== 0; });
    }
    function update(v, commit) {
      if (!current()) return;
      var before = values(), dirty = false;
      poseKeys.forEach(function (key, i) {
        var x = angle(v[i]); if (before[i] !== x) { p[key] = x; dirty = true; }
      });
      if (dirty) { repaint(); apply(commit); }
    }
    function zero() { if (!gesture) update([0, 0, 0], true); }
    function move(e) {
      if (!gesture || gesture.key) return;
      if (!current()) return end(true);
      var f = e.shiftKey ? 0.1 : 1, v = gesture.v;
      var scale = 90 / Math.max(40, gesture.width);
      update([v[0] + (e.clientX - gesture.x) * scale * f, v[1] - (e.clientY - gesture.y) * scale * f, v[2]], false);
    }
    function abort() { end(true); }
    function release() { end(false); }
    function end(canceled) {
      if (!gesture) return;
      var g = gesture; gesture = null;
      w.removeEventListener('mousemove', move); w.removeEventListener('mouseup', release);
      w.removeEventListener('blur', abort);
      var dirty = g.v.join() !== values().join();
      if (canceled || !current() || !dirty) {
        poseKeys.forEach(function (k, i) { if (g.had[i]) p[k] = g.v[i]; else delete p[k]; });
        if (current() && dirty) { repaint(); apply(false); }
      } else apply(true);
    }
    face.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || !current() || gesture) return;
      e.preventDefault(); face.focus({preventScroll:true});
      if (!current()) return;
      gesture = {v:values(), x:e.clientX, y:e.clientY, width:face.getBoundingClientRect().width,
        had:poseKeys.map(function (k) { return Object.prototype.hasOwnProperty.call(p, k); })};
      w.addEventListener('mousemove', move); w.addEventListener('mouseup', release);
      w.addEventListener('blur', abort);
    });
    face.addEventListener('blur', abort);
    face.addEventListener('keydown', function (e) {
      if (e.isComposing || e.keyCode === 229 || !current()) return;
      if (gesture && e.key === 'Escape') { e.preventDefault(); abort(); return; }
      if (gesture && gesture.key !== e.key) return;
      var v = values(), k = e.key, f = e.shiftKey ? 0.1 : 1;
      if (k === 'ArrowUp') v[1] += f; else if (k === 'ArrowDown') v[1] -= f;
      else if (k === 'ArrowRight') v[0] += f; else if (k === 'ArrowLeft') v[0] -= f;
      else if (k === 'Home') v = [0, 0, 0]; else return;
      e.preventDefault();
      if (!gesture) {
        gesture = {key:k, v:values(), had:poseKeys.map(function (key) { return Object.prototype.hasOwnProperty.call(p, key); })};
        w.addEventListener('blur', abort);
      }
      update(v, false);
    });
    face.addEventListener('keyup', function (e) {
      if (gesture && gesture.key === e.key) { e.preventDefault(); release(); }
    });
    face.addEventListener('dblclick', zero);
    reset.addEventListener('click', zero);
    repaint();
    return repaint;
  }
  w.DoveMotionUI = {shake:shake, camera:camera};
})(window, document);
