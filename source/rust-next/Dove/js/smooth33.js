/* 德芙 Dove 3.3 — 丝滑模式的数据图, in the panel's Node (window.cep_node.require). The frames AE rendered for the
   window (f_%06d.png as jsx/capture.jsx writes them: 16-bit, a tenth as bright at 32 bpc) become four small PNG
   sequences the live engine's writers take as ordinary footage, each kind in a folder of its own so AE's sequence
   import never mixes them (2026-10-29), the file numbers the capture's absolute frame numbers so an import starts at
   the window's first frame:
     analysis/mask/mask_%06d.png      8-bit grey, long side <= 1024, 255 = the subject (ISNet; a 3-frame median
                                      steadies the outline. On the helper path it is applied twice: js/roto-seg-onnx.js
                                      median3 on the model side, then the one here; in-process (tests) only the one
                                      here. A steady mover comes out the same either way, a subject that speeds up,
                                      appears or vanishes is blurred by a frame more than in-process)
     analysis/dist/dist_%06d.png      16-bit grey, the mask's size: the Euclidean distance to the subject in mask
                                      pixels (0 inside), 65535 = the mask's long side (js/subject-fields32.js)
     analysis/depth/depth_%06d.png    16-bit grey, long side <= 1024, 65535 = that frame's own nearest point (Depth
                                      Anything V2 small): the helper normalises every frame to its own min/max
                                      (js/depth-onnx.js upsample), there is no scale common to the sequence, so the
                                      values jump when the nearest thing enters or leaves the frame
     analysis/motion/motion_%06d.png  8-bit RGB, long side <= 256: R = 128 + dx * 8, G = 128 + dy * 8 (pixels of the
                                      motion image per frame, from frame i to i + 1; the last frame repeats the flow
                                      before it), B = confidence * 255 (block matching, js/subject-temporal32.js)
     analysis/guidance.json           per frame: coverage, centroid (0..1 of the frame), velocity (frame fractions per
                                      frame), confidence
     analysis/manifest.json           what was made of what: sha-256 of every input frame and output file, the scales,
                                      the models
   The same frames give the same bytes (only manifest.created differs). The models run through js/roto-runner.js, one
   helper process per model for the whole window (as Roto does), unless o.infer brings them in-process (tests). The
   pictures are built in a private job directory and validated before publication. Existing outputs are immutable. */
(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('fs'), require('path'), require('crypto'), require('./png.js'), require('./stills.js'), require('./subject-fields32.js'), require('./subject-temporal32.js'));
})(function (fs, path, crypto, PNG, stills, fields, temporal) {
  'use strict';
  var VERSION = '3.4.0', SCHEMA = 'dove-smooth-1', KINDS = ['mask', 'dist', 'depth', 'motion'], EDGE = {mask:1024, depth:1024, motion:256};
  var MOTION_K = 8;   // motion png: 128 + dx * MOTION_K, so +-16 px of the motion image fit (the block search reaches +-14)
  // [name, file, what js/roto-runner.js (win/mac/depth) says when the file is missing: it looks only as the helper starts]
  var MODELS = {win32:{mask:['isnet-general-use', 'bin/win/model/isnet-general-use.onnx', '缺少 Roto 运行组件（isnet-general-use.onnx），请重新安装 Windows 版德芙。'],
      depth:['depth-anything-v2-small', 'bin/win/model/depth-anything-v2-small.onnx', '缺少深度模型组件（depth-anything-v2-small.onnx），请重新安装 Windows 版德芙。']},
    darwin:{mask:['apple-vision', 'bin/mac/PeiBaoFlowRoto', '缺少抠图程序，请重新安装德芙。'], depth:['depth-anything-v2-small', 'bin/mac/depth/DepthAnythingV2SmallF16.mlpackage', '缺少深度模型，请重新安装德芙。']}};

  function kindsFor(o) { return o.sortMap === true ? KINDS.concat(['sort']) : KINDS; }
  function fail(message, code) { var e = new Error(message); e.code = code; return e; }
  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
  function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
  function round6(v) { return Math.round(v * 1e6) / 1e6; }
  function clamp8(v) { return Math.max(0, Math.min(255, Math.round(v))); }
  function median3(a, b, c) { return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c)); }
  // Exclusively created staging directory. Never follow links or erase an
  // unknown file that appeared during a model run. Any uncertainty leaves
  // the directory for diagnosis instead of widening the cleanup scope.
  function discard(dir, expected) {
    try {
      var stat = fs.lstatSync(dir);
      if (!expected || stat.dev !== expected.dev || stat.ino !== expected.ino || stat.birthtimeMs !== expected.birthtimeMs || !stat.isDirectory() || stat.isSymbolicLink()) return false;
      function clean(where) {
        fs.readdirSync(where, {withFileTypes:true}).forEach(function (entry) {
          var name = entry.name, file = path.join(where, name);
          if (entry.isDirectory() && /^(?:\.model|in|in-depth|mask|dist|motion|depth|sort)$/.test(name)) clean(file);
          else if (entry.isFile() && /^(?:(?:a|amask|mask|dist|depth|motion|sort)_[0-9]{4,12}\.png|depth_preview\.png|(?:seg|depth|manifest|guidance)\.json)$/.test(name)) fs.unlinkSync(file);
        });
        fs.rmdirSync(where);
      }
      clean(dir); return true;
    } catch (ignore) { return false; }
  }
  // one turn of the event loop (ms later): cep_node shares the page's thread, so only between turns can the panel repaint
  // its progress and take the 取消 click that stopped() then reports; every per-frame loop breathes once a frame
  function breathe(ms) { return new Promise(function (r) { setTimeout(r, ms || 0); }); }
  // the frame's shape with its long side at most edge, never enlarged (stills.smallSize with another bound)
  function sizeAt(W, H, edge) { var k = Math.min(1, edge / Math.max(W, H)); return [Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k))]; }
  // a complete PNG's size from its first 33 bytes (signature, IHDR) and its last 8 (the IEND chunk, as PNG.complete reads
  // it), the rest unread: the frame is read whole once, when it is decoded. A missing, unfinished or foreign frame is
  // SMOOTH_INPUT (render it again)
  function header(file) {
    var fd = null, size = 0, head = Buffer.alloc(33), tail = Buffer.alloc(8), got = 0;
    try { fd = fs.openSync(file, 'r'); size = fs.fstatSync(fd).size; if (size > 64) got = fs.readSync(fd, head, 0, 33, 0) + fs.readSync(fd, tail, 0, 8, size - 8); } catch (e) { throw fail('找不到画面：' + path.basename(file), 'SMOOTH_INPUT'); } finally { if (fd !== null) fs.closeSync(fd); }
    if (got !== 41 || head.readUInt32BE(0) !== 0x89504e47 || head.readUInt32BE(12) !== 0x49484452 || tail.readUInt32BE(0) !== 0x49454e44) throw fail('画面还没写完或不是 PNG：' + path.basename(file), 'SMOOTH_INPUT');
    return {width:head.readUInt32BE(16), height:head.readUInt32BE(20), bitDepth:head[24], colorType:head[25]};
  }
  function decode(buf, name) { try { return PNG.decode(buf); } catch (e) { throw fail('画面无法解码：' + name + '（' + e.message + '）', 'SMOOTH_INPUT'); } }
  // a small 8-bit RGB copy (the gain applied): what the models see
  function small(img, w, h, gain) { return {width:w, height:h, channels:3, depth:8, data:stills.shrink(img, w, h, gain)}; }
  // one value per pixel, 0..1 (anything else reads 0)
  function plane(a, n, what) {
    var out = new Float32Array(n), v, i;
    if (!a || a.length !== n) throw fail(what + '没有给出每个像素一个值。', 'SMOOTH_MODEL');
    for (i = 0; i < n; i++) { v = a[i]; out[i] = v > 0 ? (v < 1 ? v : 1) : 0; }
    return out;
  }
  // a helper's answer for one frame, from its grey PNG (8- or 16-bit), 0..1
  function planeFile(file, w, h, what) {
    var img, max, n, i, a;
    try { img = PNG.decode(fs.readFileSync(file)); } catch (e) { throw fail(what + '的结果不完整：' + path.basename(file), 'SMOOTH_MODEL'); }
    if (img.width !== w || img.height !== h) throw fail(what + '的结果尺寸不对：' + path.basename(file), 'SMOOTH_MODEL');
    max = img.depth === 16 ? 65535 : 255; n = w * h; a = new Float32Array(n);
    for (i = 0; i < n; i++) a[i] = img.data[i * img.channels] / max;
    return a;
  }
  function quantize(a, max) { var out = max > 255 ? new Uint16Array(a.length) : new Uint8Array(a.length), i; for (i = 0; i < a.length; i++) out[i] = Math.round(a[i] * max); return out; }
  function modelInfo(root, kind) {
    var m = (MODELS[process.platform] || MODELS.win32)[kind], file = path.join(root || '', m[1]), isFile = false;
    try { isFile = fs.statSync(file).isFile(); } catch (ignore) {}
    return {name:m[0], file:file, sha256:isFile ? temporal.sha(file) : null};
  }
  function modelError(e, what) { return e && e.code === 'CANCELLED' ? e : fail(what + '失败：' + (e && e.message ? e.message : e), 'SMOOTH_MODEL'); }
  // before the long preparation loop: the model the helper would load must be there (js/roto-runner.js would only say so
  // as the helper starts, after the loop), in its words and with the late path's code (modelError); the Mac depth model
  // is a folder, so existence, not modelInfo's sha
  function requireModel(root, kind) {
    var m = (MODELS[process.platform] || MODELS.win32)[kind];
    if (!fs.existsSync(path.join(root || '', m[1]))) throw fail((kind === 'mask' ? '主体模型' : '深度模型') + '失败：' + m[2], 'SMOOTH_MODEL');
  }

  // o: {root, dir, first, last, cutFrame, fps, size:[W, H], gain, runner, stopped, progress, maxEdge, infer}
  //   →  {dir, manifest, kinds, frames, sizes, input:[{frame, file, sha256}], inputSha, content, sha:{manifest}}; errors carry code
  //      CANCELLED | SMOOTH_INPUT | SMOOTH_MODEL | SMOOTH_IO
  //   progress(stage, done, total): prepare (the helper path's small frames) | mask | dist | depth | motion | write, each frame;
  //      queued | load as the helper reports them (behind another model process; loading the model)
  async function run(o) {
    var jobKinds=kindsFor(o);
    var W = o.size && o.size[0], H = o.size && o.size[1], first = o.first, last = o.last, N = last - first + 1, gain = o.gain || 1, edge = o.maxEdge || {};
    var progress = o.progress || function () {}, maskFn = o.infer && o.infer.mask, depthFn = o.infer && o.infer.depth;
    var inputs = [], planes = [], masks = [], guidance = [], provider = {mask:null, depth:null}, outputs = {mask:[], dist:[], depth:[], motion:[]}, depths = {mask:8, dist:16, depth:16, motion:8};
    var vision = o.vision, stageOwner, modelOwner, validHash, computed, visionStats = {}, ms, ds, xs, out, tmp, model, inDir, inDepth, sizes, maskEdge, i, k, f, h, img, sm, r, a, b, c, m, site, sq, d16, n, xn, p, v, cover, cx, cy, g, prev, flow, rel, gbuf, mbuf, manifest, buf, pending = null;
    function check() { if (o.stopped && o.stopped()) throw fail('已取消丝滑分析。', 'CANCELLED'); }
    function frameOf(dir, i) { return path.join(dir, 'a_' + pad(i, 4) + '.png'); }
    function call(fn, image, what) { return new Promise(function (res) { res(fn(image)); }).then(null, function (e) { throw modelError(e, what); }); }
    // one helper process for the window, as Roto and stills.depth do (js/roto-runner.js: the panel's queue, its stop):
    // the small frames a_%04d.png in, amask_%04d.png (8-bit) / depth_%04d.png (16-bit) out
    function helper(kind, inDir, outDir, n) {
      var what = kind === 'mask' ? '主体模型' : '深度模型', stop = null, done = false, watch, job;
      fs.mkdirSync(outDir, {recursive:true});
      job = {root:o.root, cpu:o.cpu === true, job:{job:'smooth-' + kind, dir:o.dir, inDir:inDir, outDir:outDir, frames:n}, sides:'a', version:o.version || '', stopped:function () { return !!(o.stopped && o.stopped()); }, attach:function (s) { stop = s; },
        // the helper's frames as the kind's progress; its wait behind another model process (runProcess 'queued') and the
        // model's loading ('load', 10 s and more the first time) as stages of their own, for the panel to say so
        progress:function (msg) {
          if (!msg) return;
          if (typeof msg.done === 'number' && msg.stage === (kind === 'mask' ? 'subject-a' : 'depth')) progress(kind, msg.done, msg.total || n);
          else if (msg.stage === 'queued' || msg.stage === 'load') progress(msg.stage, msg.done || 0, msg.total || 1);
        }};
      if (kind === 'mask') { job.fields = false; job.subject = false; }
      watch = o.stopped ? setInterval(function () { if (!done && o.stopped() && stop) stop(); }, 200) : null;
      pending = new Promise(function (res) { res(kind === 'mask' ? o.runner.run(job) : o.runner.depth(job)); })
        .then(function (r) { done = true; if (watch) clearInterval(watch); return r; }, function (e) { done = true; if (watch) clearInterval(watch); throw modelError(e, what); });
      return pending;
    }
    function writeMotion(i, f) {
      var rgb = new Uint8Array(xn * 3), p, x, y, m, c, w, sx = 0, sy = 0, sw = 0, sm = 0;
      for (p = 0; p < xn; p++) {
        x = p % xs[0]; y = Math.floor(p / xs[0]); c = f[2 * xn + p];
        rgb[p * 3] = clamp8(128 + f[p] * MOTION_K); rgb[p * 3 + 1] = clamp8(128 + f[xn + p] * MOTION_K); rgb[p * 3 + 2] = clamp8(c * 255);
        m = masks[i][Math.floor((y + 0.5) * ms[1] / xs[1]) * ms[0] + Math.floor((x + 0.5) * ms[0] / xs[0])] / 255; w = m * c;
        sx += f[p] * w; sy += f[xn + p] * w; sw += w; sm += m;
      }
      guidance[i].velocity = sw ? [round6(sx / sw / xs[0]), round6(sy / sw / xs[1])] : [0, 0]; guidance[i].confidence = sm ? round6(sw / sm) : 0;
      fs.writeFileSync(path.join(tmp, 'motion', 'motion_' + pad(first + i, 6) + '.png'), PNG.encode(xs[0], xs[1], 'rgb', rgb));
      progress('motion', i + 1, N);
    }

    if (!Number.isSafeInteger(W) || !Number.isSafeInteger(H) || W < 1 || H < 1 || W > 16384 || H > 16384 || W*H>33554432 || N>4096 || !Number.isSafeInteger(first) || !Number.isSafeInteger(last) || typeof first !== 'number' || typeof last !== 'number' || first !== Math.floor(first) || last !== Math.floor(last) || N < 1) throw fail('丝滑分析的窗口或尺寸无效。', 'SMOOTH_INPUT');
    if ((!maskFn || !depthFn) && !o.runner) throw fail('丝滑模式需要主体与深度模型，但没有可用的模型运行器（roto-runner）。', 'SMOOTH_MODEL');
    if (!maskFn) requireModel(o.root, 'mask');
    if (!depthFn) requireModel(o.root, 'depth');
    // (R3, 07 §7.2) and the runner's own no-process check (node.exe, roto-win.js, the ONNX runtime on Windows; the helper on the
    // Mac), before any frame is read — js/roto-runner.js would only say so as the helper starts, after the loop — in the late
    // path's words and order (modelError's prefix; the mask's needs first, then the depth's: review r1 F7)
    if (o.runner && typeof o.runner.check === 'function') {
      if (!maskFn) { try { o.runner.check({root:o.root, depth:false}); } catch (eMask) { throw modelError(eMask, '主体模型'); } }
      if (!depthFn) { try { o.runner.check({root:o.root, depth:true}); } catch (eDepth) { throw modelError(eDepth, '深度模型'); } }
    }
    ms = sizeAt(W, H, edge.mask || EDGE.mask); ds = sizeAt(W, H, edge.depth || EDGE.depth); xs = sizeAt(W, H, Math.min(256, edge.motion || EDGE.motion));   // smallGray never goes above 256
    sizes = {mask:ms, dist:ms, depth:ds, motion:xs}; maskEdge = Math.max(ms[0], ms[1]); n = ms[0] * ms[1]; xn = xs[0] * xs[1];
    if(o.sortMap===true){
      if(!vision || !vision.rankMap)throw fail('缺少排序分析组件，已保留当前结果。','SMOOTH_MODEL');
      outputs.sort = []; depths.sort = 8; sizes.sort=ms;
    }
    out = path.join(o.dir, 'analysis');
    if (n > 4194304 || n * N > 384 * 1024 * 1024) throw fail('窗口所需内存超出当前预算，请分段分析。', 'SMOOTH_INPUT');
    if (fs.existsSync(out)) throw fail('同名分析目录已有结果，已保留原文件。请重新取帧。', 'SMOOTH_IO');
    // every frame must be there, complete and the composition's size before anything is written (its head and tail only:
    // the frame is read whole once, in the mask loop, which fills in its sha-256)
    for (i = 0; i < N; i++) {
      // (R3, 07 §7.1) the pre-scan reads 41 bytes a frame: one yield every 16 frames, not every frame (a Windows timer tick is
      // ~15 ms, so 600 frames spent 8 s waiting before the first progress change); check() still runs every frame
      if (i % 16 === 0) await breathe(); check();
      f = stills.frameFile(o.dir, first + i); h = header(f);
      try { regular(f,false); } catch(ignore) { throw fail('源画面已移动。', 'SMOOTH_INPUT'); }
      if (h.width !== W || h.height !== H) throw fail('画面尺寸与合成不符：' + path.basename(f) + '（' + h.width + '×' + h.height + '，应为 ' + W + '×' + H + '）', 'SMOOTH_INPUT');
      inputs.push({frame:first + i, file:path.basename(f), sha256:null});
    }
    check();
    try {
      regular(o.dir, true);
      tmp = fs.mkdtempSync(path.join(o.dir, '.dove-analysis-')); stageOwner = fs.lstatSync(tmp);
      model = path.join(tmp, '.model'); fs.mkdirSync(model); modelOwner = fs.lstatSync(model);
      inDir = path.join(model, 'in'); inDepth = ms[0] === ds[0] && ms[1] === ds[1] ? inDir : path.join(model, 'in-depth');
      fs.mkdirSync(inDir, {recursive:true}); if (inDepth !== inDir) fs.mkdirSync(inDepth);
      for (k = 0; k < jobKinds.length; k++) fs.mkdirSync(path.join(tmp, jobKinds[k]));
      // mask: the small frames (what the models see), and in-process the subject of each; a helper does the window at once
      for (i = 0; i < N; i++) {
        await breathe(); check();
        buf = fs.readFileSync(path.join(o.dir, inputs[i].file)); inputs[i].sha256 = sha256(buf);
        img = decode(buf, inputs[i].file); img.rawAlpha = o.rawAlpha; buf = null;
        sm = vision ? {width:ms[0], height:ms[1], channels:3, depth:8, data:vision.resize(img,ms[0],ms[1],gain,o.stopped)} : small(img, ms[0], ms[1], gain);
        if (o.sortMap===true) fs.writeFileSync(path.join(tmp,'sort','sort_'+pad(first+i,6)+'.png'),PNG.encode(ms[0],ms[1],'rgb',vision.rankMap(sm.data,ms[0],ms[1])),{flag:'wx'});
        fs.writeFileSync(frameOf(inDir, i), PNG.encode(ms[0], ms[1], 'rgb', sm.data));
        if (inDepth !== inDir) fs.writeFileSync(frameOf(inDepth, i), PNG.encode(ds[0], ds[1], 'rgb', vision ? vision.resize(img,ds[0],ds[1],gain,o.stopped) : stills.shrink(img, ds[0], ds[1], gain)));
        img = null;
        if (maskFn) planes.push(quantize(plane(await call(maskFn, sm, '主体模型'), n, '主体模型'), 255));
        progress(maskFn ? 'mask' : 'prepare', i + 1, N);   // the helper path's masks come after this, from the helper, as 'mask'
      }
      if (maskFn) provider.mask = 'in-process';
      else { r = await helper('mask', inDir, path.join(model, 'mask'), N); provider.mask = (r && r.seg && r.seg.backend) || 'runner'; visionStats.mask = r && r.seg && r.seg.vision || null; for (i = 0; i < N; i++) planes.push(quantize(planeFile(path.join(model, 'mask', 'amask_' + pad(i, 4) + '.png'), ms[0], ms[1], '主体模型'), 255)); }
      // dist: the 3-frame median, then the exact Euclidean distance transform; coverage and centroid for the guidance
      for (i = 0; i < N; i++) {
        await breathe(); check();
        a = planes[Math.max(0, i - 1)]; b = planes[i]; c = planes[Math.min(N - 1, i + 1)];
        if (vision) {
          computed = vision.fields(a,b,c,ms[0],ms[1]); m = computed.mask; d16 = computed.dist;
          masks.push(m);
          guidance.push({frame:first+i,coverage:round6(computed.coverage),centroid:[round6(computed.cx),round6(computed.cy)],velocity:[0,0],confidence:0});
        } else {
        m = new Uint8Array(n); site = new Uint16Array(n); cover = 0; cx = 0; cy = 0;
        for (p = 0; p < n; p++) { v = median3(a[p], b[p], c[p]); m[p] = v; site[p] = v >= 128 ? 65535 : 0; cover += v; cx += (p % ms[0] + 0.5) * v; cy += (Math.floor(p / ms[0]) + 0.5) * v; }
        masks.push(m);
        guidance.push({frame:first + i, coverage:round6(cover / 255 / n), centroid:cover ? [round6(cx / cover / ms[0]), round6(cy / cover / ms[1])] : [0.5, 0.5], velocity:[0, 0], confidence:0});
        sq = fields.distances(site, ms[0], ms[1], true); d16 = new Uint16Array(n);
        for (p = 0; p < n; p++) d16[p] = Math.round(Math.min(1, Math.sqrt(sq[p]) / maskEdge) * 65535);
        }
        fs.writeFileSync(path.join(tmp, 'mask', 'mask_' + pad(first + i, 6) + '.png'), PNG.encode(ms[0], ms[1], 'gray8', m));
        fs.writeFileSync(path.join(tmp, 'dist', 'dist_' + pad(first + i, 6) + '.png'), PNG.encode(ms[0], ms[1], 'gray16', d16));
        progress('dist', i + 1, N);
        if (i) planes[i - 1] = null;   // done with (frame i + 1 reads i, i + 1, i + 2): N masks and three planes resident, not 2 N
      }
      planes = null;
      // depth: per frame, from the small frames the depth model is given; each frame normalised to its own min/max on the
      // model side (the header: no scale common to the sequence)
      if (depthFn) provider.depth = 'in-process';
      else { r = await helper('depth', inDepth, path.join(model, 'depth'), N); provider.depth = (r && r.backend) || 'runner'; visionStats.depth = r && r.vision || null; }
      for (i = 0; i < N; i++) {
        await breathe(); check();
        a = depthFn ? plane(await call(depthFn, decode(fs.readFileSync(frameOf(inDepth, i)), 'a_' + pad(i, 4)), '深度模型'), ds[0] * ds[1], '深度模型') : planeFile(path.join(model, 'depth', 'depth_' + pad(i, 4) + '.png'), ds[0], ds[1], '深度模型');
        fs.writeFileSync(path.join(tmp, 'depth', 'depth_' + pad(first + i, 6) + '.png'), PNG.encode(ds[0], ds[1], 'gray16', quantize(a, 65535)));
        if (depthFn) progress('depth', i + 1, N);
      }
      // motion: block matching between consecutive small frames at the motion size (smallGray/blockFlow/expandFlow of
      // js/subject-temporal32.js); frame i holds the flow from i to i + 1, the last frame repeats the one before it
      prev = null; flow = null;
      for (i = 0; i < N; i++) {
        await breathe(); check();
        g = temporal.smallGray(small(decode(fs.readFileSync(frameOf(inDir, i)), 'a_' + pad(i, 4)), xs[0], xs[1], 1)).data;
        if (i > 0) { flow = vision ? vision.forward(prev,g,xs[0],xs[1]) : temporal.expandFlow(temporal.blockFlow(prev, g, xs[0], xs[1]), xs[0], xs[1], xs[0], xs[1]); writeMotion(i - 1, flow); }
        prev = g;
      }
      writeMotion(N - 1, flow || new Float32Array(xn * 3));
      // write: the manifest from the files as they are on disk, guidance.json, manifest.json; then the swap
      for (i = 0; i < N; i++) {
        await breathe(); check();
        for (k = 0; k < jobKinds.length; k++) { rel = jobKinds[k] + '/' + jobKinds[k] + '_' + pad(first + i, 6) + '.png'; outputs[jobKinds[k]].push({frame:first + i, file:rel, sha256:sha256(fs.readFileSync(path.join(tmp, rel))), width:sizes[jobKinds[k]][0], height:sizes[jobKinds[k]][1], bitDepth:depths[jobKinds[k]]}); }
        progress('write', i + 1, N);
      }
      gbuf = Buffer.from(JSON.stringify({frames:[first, last], perFrame:guidance}, null, 1));
      fs.writeFileSync(path.join(tmp, 'guidance.json'), gbuf);
      manifest = {schema:SCHEMA, version:VERSION, created:new Date().toISOString(), frames:[first, last], cutFrame:typeof o.cutFrame === 'number' ? o.cutFrame : null, fps:typeof o.fps === 'number' ? o.fps : null, size:[W, H],
        input:inputs, outputs:outputs, guidance:{file:'guidance.json', sha256:sha256(gbuf)},
        scales:{dist:{value:65535, pixels:maskEdge, unit:'pixels of the mask image to the nearest subject pixel; 0 inside the subject'},
          motion:{center:128, perPixel:MOTION_K, unit:'pixels of the motion image per frame, from this frame to the next', range:[-128 / MOTION_K, 127 / MOTION_K], confidence:'B, 0..255'}},
        models:{mask:maskFn ? null : modelInfo(o.root, 'mask'), depth:depthFn ? null : modelInfo(o.root, 'depth')}, provider:provider};
      if(o.sortMap===true)manifest.scales.sort={center:128,span:Math.max(1,Math.min(127,Math.round(maskEdge/8))),unit:'RGB: horizontal rank, vertical rank, source luma'};
      mbuf = Buffer.from(JSON.stringify(manifest, null, 1));
      fs.writeFileSync(path.join(tmp, 'manifest.json'), mbuf);
      if (!discard(model, modelOwner)) throw fail('分析目录中有未知或仍在写入的文件，未发布结果。', 'SMOOTH_IO');
      if (o.verifyBeforePublish) {
        progress('verify',0,1);
        validHash = await verifySet(o, receipt(tmp), tmp);
      }
      check();
      if (fs.existsSync(out)) throw fail('已有同名分析结果，已保留。', 'SMOOTH_IO');
      fs.renameSync(tmp, out); tmp = null;
    } catch (e) {
      // after a cancel the killed helper may hold its files a moment longer: its promise is let settle first, and a folder
      // Windows refuses once is tried again half a second later
      if (e && e.code === 'CANCELLED' && pending) await pending.then(null, function () {});
      if (tmp && e && !e.unknownOutcome && !discard(tmp,stageOwner)) { await breathe(500); discard(tmp,stageOwner); }
      if (e && /^(CANCELLED|SMOOTH_)/.test(String(e.code))) throw e;
      throw fail(e && e.message ? e.message : String(e), 'SMOOTH_IO');
    }
    // input as the manifest has it and content, the identity of the analysis (02 §2.3): the same frames and pictures give
    // the same content run after run, while sha.manifest differs every run (manifest.created)
    return receipt(out);
    function receipt(dir) {
      return {dir:dir, manifest:path.join(dir, 'manifest.json'), verifiedManifest:validHash, vision:visionStats, kinds:jobKinds.slice(), frames:[first, last], sizes:sizes, input:inputs, inputSha:sha256(JSON.stringify(inputs)),
      content:sha256(JSON.stringify([inputs, outputs, manifest.guidance.sha256])), sha:{manifest:sha256(mbuf)}};
    }
  }
  // Re-open the published files, including every source frame. Compare to the in-memory
  // digests before handing the job to AE. Keep at most one 512 KiB stream active.
  function digestFile(o, file) {
    checkReuse(o);
    return new Promise(function (resolve, reject) {
      var stream = fs.createReadStream(file, {highWaterMark:524288}), digest = crypto.createHash('sha256');
      stream.on('data', function (block) {
        try { checkReuse(o); digest.update(block); } catch (error) { stream.destroy(error); }
      });
      stream.on('error', reject);
      stream.on('end', function () { resolve(digest.digest('hex')); });
    });
  }
  // Only successful, verified jobs from the current CEP session are candidates.
  // No imported item, temporary directory or frame buffer is shared between edits.
  var recent = [];
  function checkReuse(o) {
    if (o.stopped && o.stopped()) throw fail('已取消丝滑复核。', 'CANCELLED');
  }
  function identity(o) {
    if (!o.sessionKey || o.infer || !o.runner || typeof o.runner.check !== 'function' ||
        !fs.promises || !o.root || !o.dir || !path.isAbsolute(o.dir) ||
        !(o.size && o.size[0] > 0 && o.size[1] > 0 && isFinite(o.fps) && o.fps > 0) ||
        o.first !== Math.floor(o.first) || o.last !== Math.floor(o.last) || o.last < o.first ||
        o.last - o.first > 4095 || !MODELS[process.platform]) return '';
    return JSON.stringify([o.sessionKey, path.resolve(o.root), o.version || '', VERSION, SCHEMA,
      process.platform, process.arch, o.first, o.last, o.size, o.cutFrame, o.fps, o.gain || 1, o.rawAlpha || "straight", o.maxEdge || null, o.cpu === true, o.sortMap === true, o.vision && o.vision.sha || null]);
  }
  async function runtimeIdentity(o) {
    var entries = [], files = 0;
    async function scan(sub) {
      checkReuse(o);
      var file = path.join(o.root, sub), st = fs.lstatSync(file);
      if (st.isSymbolicLink() || ++files > 2048) throw Error('unverified analysis dependency');
      if (st.isDirectory()) {
        var names = fs.readdirSync(file).sort();
        if (!names.length) throw Error('analysis component is empty');
        for (var j = 0; j < names.length; j++) await scan(path.join(sub, names[j]));
      } else if (st.isFile() && st.size > 0) entries.push([sub, await digestFile(o, file)]);
      else throw Error('unverified analysis dependency');
    }
    var cfg = MODELS[process.platform];
    if (process.platform === 'win32') {
      var filesOnWin = ['js/roto-win.js','js/depth-onnx.js','js/roto-seg-onnx.js','bin/win/node/node.exe',
        'bin/win/ort/node_modules/onnxruntime-node/bin'];
      for (var i = 0; i < filesOnWin.length; i++) await scan(filesOnWin[i]);
    }
    if (o.vision) { await scan('wasm/vision.wasm'); await scan('js/vision-engine.cjs'); }
    await scan(cfg.mask[1]); await scan(cfg.depth[1]);
    return sha256(JSON.stringify(entries));
  }
  function canUse(o, row, key) {
    return row.key === key && row.run === o.runner.run && row.depth === o.runner.depth &&
      path.resolve(row.result.dir) !== path.resolve(o.dir, 'analysis');
  }
  function regular(file, isDir) {
    var s = fs.lstatSync(file);
    if (s.isSymbolicLink() || (isDir ? !s.isDirectory() : !s.isFile())) throw Error('analysis entry moved');
  }
  async function cloneVerified(o, row) {
    var jobKinds=kindsFor(o);
    var entry = row.result, from = entry.dir, to = path.join(o.dir,'analysis');
    regular(o.dir, true); regular(from, true);
    if (fs.existsSync(to)) return null;
    var staged = null, files = [], folders = [];
    async function copy(name) {
      checkReuse(o);
      var a = path.join(from,name), b = path.join(staged,name);
      regular(a, false); await fs.promises.copyFile(a,b,fs.constants.COPYFILE_EXCL); files.push(b);
    }
    try {
      // All names come from the format, never from the cached manifest.
      staged = await fs.promises.mkdtemp(path.join(o.dir, '.dove-verified-'));
      await copy('manifest.json'); await copy('guidance.json');
      for (var i = 0; i < jobKinds.length; i++) {
        var k = jobKinds[i], dir = path.join(staged,k);
        regular(path.join(from,k), true); await fs.promises.mkdir(dir); folders.push(dir);
      }
      for (var j = o.first; j <= o.last; j++) {
        for (i = 0; i < jobKinds.length; i++) {
          k = jobKinds[i]; await copy(path.join(k, k+'_'+pad(j,6)+'.png'));
        }
        if (o.progress) o.progress('reuse', j-o.first+1, o.last-o.first+1);
      }
      var r = JSON.parse(JSON.stringify(entry));
      r.dir = staged; r.manifest = path.join(staged,'manifest.json');
      r.verifiedManifest = await verifySet(o, r, staged);
      checkReuse(o);
      if (fs.existsSync(to)) throw Error('another result exists');
      fs.renameSync(staged, to); staged = null;
      r.dir = to; r.manifest = path.join(to,'manifest.json'); r.reused = true;
      return r;
    } finally {
      // Never rename, remove or repair the source job. Clean just the
      // unpublished files this call made, even after cancellation.
      if (staged) {
        files.forEach(function (f) { try { fs.unlinkSync(f); } catch (ignored) {} });
        folders.forEach(function (d) { try { fs.rmdirSync(d); } catch (ignored) {} });
        try { fs.rmdirSync(staged); } catch (ignored) {}
      }
    }
  }
  async function runVerified(o) {
    checkReuse(o);
    var key = identity(o), runtime = '', cached = null, r, i;
    if (key) {
      try {
        o.runner.check({root:o.root, depth:false});
        o.runner.check({root:o.root, depth:true});
        // The helper and the actual models are part of the identity too.
        runtime = await runtimeIdentity(o);
      } catch (e) {
        if (e.code === 'CANCELLED') throw e;
        key = '';
      }
    }
    if (key && !fs.existsSync(path.join(o.dir,'analysis'))) {
      var choices = recent.filter(function (row) { return row.runtime === runtime && canUse(o,row,key); });
      if (choices.length) {
        var matches = choices;
        for (i = o.first; i <= o.last && matches.length; i++) {
          var f = stills.frameFile(o.dir,i), want;
          try { regular(f,false); want = await digestFile(o,f); }
          catch (err) { if (err.code === 'CANCELLED') throw err; matches = []; break; }
          matches = matches.filter(function (x) { return x.result.input[i-o.first].sha256 === want; });
          if (o.progress) o.progress('compare', i-o.first+1, o.last-o.first+1);
        }
        for (i = 0; i < matches.length && !cached; i++) {
          try { cached = await cloneVerified(o,matches[i]); }
          catch (failure) {
            if (failure.code === 'CANCELLED') throw failure;
            var dead = recent.indexOf(matches[i]); if (dead >= 0) recent.splice(dead,1);
          }
        }
      }
    }
    if (cached) r = cached;
    else {
      checkReuse(o); r = await run(Object.assign({},o,{verifyBeforePublish:true}));
      r.reused = false;
    }
    if (key) {
      // An entry includes only the receipt, independent of the caller's copy.
      recent = recent.filter(function (v) { return v.result.dir !== r.dir; });
      recent.unshift({key:key, runtime:runtime, run:o.runner.run, depth:o.runner.depth,
        result:JSON.parse(JSON.stringify(r))});
      if (recent.length > 4) recent.length = 4;
    }
    return r;
  }
  async function verify(o, r) { return verifySet(o,r,null); }
  async function verifySet(o, r, staged) {
    var jobKinds=kindsFor(o);
    function check() { if (o.stopped && o.stopped()) throw fail('已取消丝滑校验。', 'CANCELLED'); }
    function need(ok, name) { if (!ok) throw fail('丝滑文件与本次分析不一致，已保留原画面。' + name, 'SMOOTH_INTEGRITY'); }
    function same(a,b) { return JSON.stringify(a) === JSON.stringify(b); }
    function fileHash(file) { return digestFile(o, file); }
    var dir = staged || path.join(o.dir, 'analysis'), first = o.first, last = o.last, count = last - first + 1;
    var mf = path.join(dir, 'manifest.json'), m, guide, n, i, frame, a, b, k, f, head, dims, name, content;
    try {
      check();
      need(r && r.dir === dir && r.manifest === mf && same(r.frames,[first,last]) && same(r.kinds,jobKinds) && count > 0, '任务窗口');
      var raw = fs.readFileSync(mf);
      need(r.sha && sha256(raw) === r.sha.manifest, 'manifest.json');
      m = JSON.parse(raw.toString('utf8'));
      need(m.schema === SCHEMA && m.version === VERSION && same(m.frames,r.frames) && same(m.size,o.size) &&
        m.cutFrame === (typeof o.cutFrame === 'number' ? o.cutFrame : null) && m.fps === (typeof o.fps === 'number' ? o.fps : null), '画面与帧率');
      need(m.input.length === count && same(m.input,r.input) && sha256(JSON.stringify(m.input)) === r.inputSha, '原画面清单');
      content = sha256(JSON.stringify([m.input,m.outputs,m.guidance.sha256]));
      need(r.content === content && m.guidance.file === 'guidance.json', '内容标识');
      raw = fs.readFileSync(path.join(dir,'guidance.json'));
      need(sha256(raw) === m.guidance.sha256, 'guidance.json');
      guide = JSON.parse(raw.toString('utf8'));
      need(same(guide.frames,r.frames) && guide.perFrame.length === count, '引导帧数');
      for (n = 0; n < count; n++) {
        check();
        frame = first + n; f = stills.frameFile(o.dir,frame); name = path.basename(f); a = m.input[n];
        need(guide.perFrame[n].frame === frame && a.frame === frame && a.file === name, name);
        need(await fileHash(f) === a.sha256, name);
        for (i = 0; i < jobKinds.length; i++) {
          k = jobKinds[i]; b = m.outputs[k][n]; dims = r.sizes[k]; name = k + '/' + k + '_' + pad(frame,6) + '.png';
          need(m.outputs[k].length === count && b.frame === frame && b.file === name && same(dims,[b.width,b.height]), name);
          f = path.join(dir,name); head = header(f);
          need(head.width === b.width && head.height === b.height && head.bitDepth === b.bitDepth &&
            head.bitDepth === (k === 'dist' || k === 'depth' ? 16 : 8) && head.colorType === (k === 'motion' || k === 'sort' ? 2 : 0), name);
          need(await fileHash(f) === b.sha256, name);
        }
      }
      check();
      return r.sha.manifest;
    } catch (error) {
      if (error && /^(SMOOTH_INTEGRITY|CANCELLED)$/.test(error.code)) throw error;
      throw fail('丝滑校验没能读完全部画面，请重新取帧。', 'SMOOTH_INTEGRITY');
    }
  }
  return {run:run, runVerified:runVerified, verify:verify, kinds:KINDS, version:VERSION};
});
