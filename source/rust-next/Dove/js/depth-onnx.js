/* 德芙 — relative depth of a picture's frames with Depth Anything V2 (small) through onnxruntime-node, for
   Windows (and any platform without the Mac helper). Reads a_####.png, writes depth_####.png (16-bit, near = white),
   a preview, and depth.json (thresholds for the background bands, the subject's depth). Runs in the bundled Node. */
(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('fs'), require('path'), require('./png.js'));
})(function (fs, path, PNG) {
  'use strict';
  var N = 518, MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
  function pad(i) { var s = String(i); while (s.length < 4) s = '0' + s; return s; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  // bilinear resample of an image to N×N, normalised as the model expects, CHW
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
          out[ch * N * N + y * N + x] = (v / max - MEAN[ch]) / STD[ch];
        }
      }
    }
    return out;
  }
  function percentiles(a, qs) { var s = Array.prototype.slice.call(a).sort(function (p, q) { return p - q; }); return qs.map(function (q) { return s[Math.min(s.length - 1, Math.floor(q * s.length))]; }); }
  // opts: {ortDir, modelPath, inDir, outDir, count, sides, subject:{center:[nx,ny]}|null, progress(stage, done, total)}
  async function run(opts) {
    var ort = require(opts.ortDir), count = opts.count, progress = opts.progress || function () {}, t0 = Date.now(), side = (opts.sides || 'a').charAt(0);
    var providers = !opts.cpu && process.platform === 'win32' ? [['dml', 'cpu'], ['cpu']] : [['cpu']], session = null, used = '', i, k;
    var engine = require('./vision-engine.cjs').open();
    progress('load', 0, 1);
    for (k = 0; k < providers.length && !session; k++) {
      try { session = await ort.InferenceSession.create(opts.modelPath, {executionProviders:providers[k], graphOptimizationLevel:'all'}); used = providers[k][0]; }
      catch (e) { if (k === providers.length - 1) throw new Error('无法加载深度模型：' + (e.message || e)); }
    }
    try {
    progress('load', 1, 1);
    var inputName = session.inputNames[0], outputName = session.outputNames[0], W = 0, H = 0, prev = null, frames = [], mean = null, sub = opts.subject && opts.subject.center;
    if (!fs.existsSync(opts.outDir)) fs.mkdirSync(opts.outDir, {recursive:true});
    for (i = 0; i < count; i++) {
      var file = path.join(opts.inDir, side + '_' + pad(i) + '.png'), buf = null, tries = 0;
      while (tries++ < 600) { try { buf = fs.readFileSync(file); if (PNG.complete(buf)) break; } catch (ignore) {} buf = null; await wait(100); }
      if (!buf) throw new Error('等待 AE 渲染画面超时：' + side + '_' + i);
      var img = PNG.decode(buf);
      if (W && (img.width !== W || img.height !== H)) throw Error('深度分析序列尺寸不一致。');
      W = img.width; H = img.height;
      if (!mean) {
        var cs = img.channels, max = img.depth === 16 ? 65535 : 255, acc = [0, 0, 0], q2;
        for (q2 = 0; q2 < W * H; q2 += 5) {
          acc[0] += img.data[q2 * cs];
          acc[1] += img.data[q2 * cs + (cs < 3 ? 0 : 1)];
          acc[2] += img.data[q2 * cs + (cs < 3 ? 0 : 2)];
        }
        var cnt = Math.ceil(W * H / 5);
        mean = [round(acc[0] / cnt / max), round(acc[1] / cnt / max), round(acc[2] / cnt / max)];
      }
      var raw = await engine.infer(buf, W, H, async function () {
        var out = await session.run(objOf(inputName, new ort.Tensor('float32', prepare(img), [1, 3, N, N])));
        return engine.upsample(out[outputName].data, N, W, H);
      });
      var frame = engine.depth(raw, prev, W, H), dmap = frame.plane, g16 = frame.gray, p;
      prev = dmap;
      fs.writeFileSync(path.join(opts.outDir, 'depth_' + pad(i) + '.png'), PNG.encode(W, H, 'gray16', g16));
      var pc = percentiles(dmap.filter(function (v, idx) { return idx % 7 === 0; }), [0.35, 0.7]);
      var sd = sub ? dmap[Math.min(H - 1, Math.round(sub[1] * H)) * W + Math.min(W - 1, Math.round(sub[0] * W))] : null;
      frames.push({i:i, near:round(pc[1]), far:round(pc[0]), subject:sd === null ? null : round(sd)});
      if (i === 0) { var g8 = new Uint8Array(W * H); for (p = 0; p < W * H; p++) g8[p] = Math.round(Math.max(0, Math.min(1, dmap[p])) * 255); fs.writeFileSync(path.join(opts.outDir, 'depth_preview.png'), PNG.encode(W, H, 'gray8', g8)); }
      progress('depth', i + 1, count);
    }
    var near = median(frames.map(function (f) { return f.near; })), far = median(frames.map(function (f) { return f.far; })), subj = frames.filter(function (f) { return f.subject !== null; }).map(function (f) { return f.subject; });
    var info = {version:opts.version || '', count:count, size:[W, H], thresholds:{near:near, far:far}, subject:subj.length ? median(subj) : null, mean:mean, frames:frames, backend:'onnx-' + used, vision:engine.stats(), ms:Date.now() - t0};
    fs.writeFileSync(path.join(opts.outDir, 'depth.json'), JSON.stringify(info));
    return info;
    } finally {
      engine.reset();
      if(session && typeof session.release==='function')await session.release();
    }
  }
  function median(a) { var s = a.slice().sort(function (p, q) { return p - q; }); return s.length ? s[Math.floor(s.length / 2)] : 0; }
  function round(v) { return Math.round(v * 10000) / 10000; }
  function objOf(k, v) { var o = {}; o[k] = v; return o; }
  return {run:run, N:N};
});
