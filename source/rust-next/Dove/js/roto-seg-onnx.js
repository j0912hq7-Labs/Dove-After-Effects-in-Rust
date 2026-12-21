/* 德芙 Dove — subject masks with an ONNX model (ISNet, general use) through onnxruntime-node, for Windows
   (and any platform without Apple Vision). Runs in the panel's Node. A picked or salient subject per frame, steadied
   over time; writes amask_####.png / bmask_####.png (8-bit) and seg.json like the Mac helper's `segment`. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('fs'), require('path'), require('./png.js'));
  else root.DoveRotoSegONNX = factory(null, null, root.DovePNG);
})(typeof window !== 'undefined' ? window : this, function (fs, path, PNG) {
  'use strict';
  var N = 1024;   // ISNet takes a fixed 1024×1024 input

  function pad(i) { var s = String(i); while (s.length < 4) s = '0' + s; return s; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  // Bilinear resize to N×N, CHW, unit RGB minus 0.5 as ISNet expects.
  function prepare(img) {
    // PNG code depth describes the input. Capture and proxy generation already
    // handle exposure. Do not multiply alpha or apply a project gain here.
    var max = img.depth === 16 ? 65535 : 255, channel;
    var out = new Float32Array(3 * N * N), W = img.width, H = img.height, c = img.channels, d = img.data, x, y, ch, sx, sy, x0, x1, y0, y1, fx, fy, v;
    for (y = 0; y < N; y++) {
      sy = Math.max(0, (y + 0.5) * H / N - 0.5); y0 = Math.floor(sy); y1 = Math.min(H - 1, y0 + 1); fy = sy - y0;
      for (x = 0; x < N; x++) {
        sx = Math.max(0, (x + 0.5) * W / N - 0.5); x0 = Math.floor(sx); x1 = Math.min(W - 1, x0 + 1); fx = sx - x0;
        for (ch = 0; ch < 3; ch++) {
          channel = c < 3 ? 0 : ch;
          v = (d[(y0 * W + x0) * c + channel] * (1 - fx) + d[(y0 * W + x1) * c + channel] * fx) * (1 - fy) + (d[(y1 * W + x0) * c + channel] * (1 - fx) + d[(y1 * W + x1) * c + channel] * fx) * fy;
          out[ch * N * N + y * N + x] = v / max - 0.5;
        }
      }
    }
    return out;
  }
  // Auto-only compatibility path for a previous ABI 10004 without pick support.
  function largestBlob(mask, W, H) {
    var label = new Int32Array(W * H), stack = new Int32Array(W * H), sizes = [], n = 0, i, s, p, q, best = -1, bestN = 0;
    for (i = 0; i < W * H; i++) {
      if (label[i] || mask[i] < 0.5) continue;
      n++; s = 0; stack[s++] = i; label[i] = n; var cnt = 0;
      while (s) {
        p = stack[--s]; cnt++;
        var x = p % W, y = (p / W) | 0;
        if (x > 0) { q = p - 1; if (!label[q] && mask[q] >= 0.5) { label[q] = n; stack[s++] = q; } }
        if (x < W - 1) { q = p + 1; if (!label[q] && mask[q] >= 0.5) { label[q] = n; stack[s++] = q; } }
        if (y > 0) { q = p - W; if (!label[q] && mask[q] >= 0.5) { label[q] = n; stack[s++] = q; } }
        if (y < H - 1) { q = p + W; if (!label[q] && mask[q] >= 0.5) { label[q] = n; stack[s++] = q; } }
      }
      sizes[n] = cnt; if (cnt > bestN) { bestN = cnt; best = n; }
    }
    if (best < 0) return mask;
    var out = new Float32Array(W * H);
    for (i = 0; i < W * H; i++) out[i] = label[i] === best ? mask[i] : (mask[i] >= 0.5 ? 0 : mask[i]);
    return out;
  }
  function median3(a, b, c) { return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c)); }

  function autoSubject(engine, raw, W, H, state) {
    var free = engine.selectSubject(raw, W, H, null, null), prev = state.last;
    var n = free.mask.length, strong = false, i, next, dx, dy;
    if (free.instances && free.area >= Math.max(4, Math.ceil(n / 2000))) {
      for (i = 0; i < n; i++) if (free.mask[i] >= 153) { strong = true; break; }
    }
    if (!strong) {
      if (!state.empty) state.empty = new Uint8Array(n);
      if (prev) state.gap++;
      free.mask = state.empty; free.instances = 0;
      return free;
    }
    if (prev) {
      if (state.gap > 2) throw Object.assign(Error('主体离开画面后身份不确定，请点选主体。'), {code:'ROTO_PICK_LOST'});
      dx = free.cx - prev.cx; dy = free.cy - prev.cy;
      if (state.multi || free.instances > 1 || state.gap || dx * dx + dy * dy > 0.16 * prev.area ||
          free.area < prev.area * 0.72 || free.area > prev.area * 1.38) {
        // Tracking requires overlap, a plausible area and an unambiguous
        // winner. Do not silently switch to the largest object on failure.
        next = engine.selectSubject(raw, W, H, null, prev, true);
        if (prev.instances > next.instances && next.area > 1.28 * prev.area)
          throw Object.assign(Error('多个主体重叠，无法可靠区分，请重新选择。'), {code:'ROTO_PICK_AMBIGUOUS'});
        // When multiple subjects are present, keep only the selected
        // component and its anti-aliased fringe. Single-subject clips
        // stay on the original automatic soft-mask path.
        if (state.multi || free.instances > 1 || next.area !== free.area || next.cx !== free.cx || next.cy !== free.cy) free = next;
        else { free.dx = next.dx; free.dy = next.dy; }
      } else { free.dx = dx; free.dy = dy; }
    } else if (free.instances > 1) {
      // Keep the automatic winner. A self-match reuses the existing
      // Rust tracker to drop low-alpha traces of the other subjects.
      free = engine.selectSubject(raw, W, H, null, free, true);
    }
    state.multi = state.multi || free.instances > 1;
    state.last = free; state.gap = 0;
    return free;
  }

  // opts: {ortDir (the bundled onnxruntime-node package), modelPath, inDir, outDir, count, progress(stage, done, total)}
  async function run(opts) {
    var ort = require(opts.ortDir), count = opts.count, progress = opts.progress || function () {}, t0 = Date.now();
    var providers = !opts.cpu && process.platform === 'win32' ? [['dml', 'cpu'], ['cpu']] : [['cpu']], session = null, used = '', i, k;
    var engine = require('./vision-engine.cjs').open();
    var picks = opts.picks || {};
    if ((picks.a != null || picks.b != null) && !engine.canPick)
      throw Object.assign(Error('当前图像组件不支持主体重选，已保留原遮罩。'), {code:'ROTO_PICK_UNAVAILABLE'});
    progress('load', 0, 1);
    for (k = 0; k < providers.length && !session; k++) {
      try { session = await ort.InferenceSession.create(opts.modelPath, {executionProviders:providers[k], graphOptimizationLevel:'all'}); used = providers[k][0]; }
      catch (e) { if (k === providers.length - 1) throw new Error('无法加载抠图模型：' + (e.message || e)); }
    }
    try {
    progress('load', 1, 1);
    var inputName = session.inputNames[0], outputName = session.outputNames[0], seg = {a:null, b:null}, sides = (opts.sides || 'ab').split(''), W = 0, H = 0, side, masks, img, x, out, m, cover;
    function writeMedian(a, b, c, index) {
      var g8 = new Uint8Array(W * H), p, value, bytes = a instanceof Uint8Array; cover = 0;
      for (p = 0; p < W * H; p++) {
        value = b === automatic.empty ? 0 : median3(a[p], b[p], c[p]);
        g8[p] = bytes ? value : Math.round(Math.max(0, Math.min(1, value)) * 255);
        if (g8[p] > 127) cover++;
      }
      if (point && cover < Math.max(1,Math.ceil(W * H / 8000)))
        throw Object.assign(Error('所选主体在过渡中丢失，已保留原遮罩。'), {code:'ROTO_PICK_LOST'});
      if (point || cover / (W * H) > 0.002) found = true;
      fs.writeFileSync(path.join(opts.outDir, side + 'mask_' + pad(index) + '.png'), PNG.encode(W, H, 'gray8', g8), {flag:'wx'});
    }
    for (k = 0; k < sides.length; k++) {
      side = sides[k]; masks = [];
      // The previews are exactly A[0] and B[count-1]. Track away from
      // the clicked endpoint, retaining the original file numbering.
      var point = picks[side], ref = side === 'a' ? 0 : count - 1;
      var reverse = side === 'b' && point != null, pos, raw, previous = null;
      var found = false, instances = 0, cachedRaw = null, selected = null;
      var automatic = {last:null, gap:0, multi:false, empty:null};
      for (i = 0; i < count; i++) {
        pos = reverse ? count - 1 - i : i;
        var file = path.join(opts.inDir, side + '_' + pad(pos) + '.png'), buf = null, tries = 0;
        while (tries++ < 600) { try { buf = fs.readFileSync(file); if (PNG.complete(buf)) break; } catch (ignore) {} buf = null; await wait(100); }   // AE writes the frames in the background
        if (!buf) throw new Error('等待 AE 渲染画面超时：' + side + '_' + pos);
        if (tries > 1) progress('frames', k * count + i + 1, sides.length * count);
        img = PNG.decode(buf);
        if (W && (img.width !== W || img.height !== H)) throw Error('主体分析序列尺寸不一致。');
        W = img.width; H = img.height;
        raw = await engine.infer(buf, W, H, async function () {
          x = prepare(img);
          out = await session.run(objOf(inputName, new ort.Tensor('float32', x, [1, 3, N, N])));
          var map = engine.upsample(out[outputName].data, N, W, H);
          return engine.canPick ? map : largestBlob(map, W, H);
        });
        if (engine.canPick) {
          if (point != null || raw !== cachedRaw || automatic.gap) {
            selected = point == null ? autoSubject(engine, raw, W, H, automatic) :
              engine.selectSubject(raw, W, H, point, previous);
            cachedRaw = raw;
          }
          m = selected.mask;
          if (pos === ref) instances = selected.instances;
          if (point != null) previous = selected;
        } else m = raw;
        // Commit only once the right neighbour exists. A duplicate still gets
        // its own neighbours, timeline position and output PNG.
        masks.push(m);
        if (i === 0) writeMedian(m, m, m, pos);
        if (i >= 2) writeMedian(masks[0], masks[1], masks[2], pos + (reverse ? 1 : -1));
        if (i > 0 && i === count - 1) writeMedian(m, m, m, pos);
        if (masks.length === 3) masks.shift();
        progress('subject-' + side, i + 1, count);
      }
      seg[side] = {found:found, instances:instances || (found ? 1 : 0)};
      if (point != null) seg[side].selection = {point:point.slice(), reference:ref, frames:count};
    }
    var info = {version:opts.version || '', count:count, size:[W, H], a:seg.a, b:seg.b, backend:'onnx-' + used, vision:engine.stats(), ms:Date.now() - t0};
    fs.writeFileSync(path.join(opts.outDir, 'seg.json'), JSON.stringify(info, null, 1));
    return info;
    } finally {
      engine.reset();
      if(session && typeof session.release==='function')await session.release();
    }
  }
  function objOf(k, v) { var o = {}; o[k] = v; return o; }
  return {run:run, N:N};
});
