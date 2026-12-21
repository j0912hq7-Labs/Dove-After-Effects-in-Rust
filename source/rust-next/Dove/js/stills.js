/* 德芙 Dove 2.8.3 — the two stills of a live transition, in the panel's Node (window.cep_node.require).
   AE renders only A's last frame and B's first (jsx/capture.jsx); the transition map is made from small copies of them
   (long side 960, 8-bit, the 32 bpc gain applied: AE writes a 32 bpc frame a tenth as bright), so AE builds and renders
   the map in a blink. 深度图引导 adds B's depth from the bundled Depth Anything V2 model (js/roto-runner.js runs it
   in the bundled Node), brighter = nearer. Everything lands in the capture's own folder: 清理 knows these names. */
(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('fs'), require('path'), require('crypto'), require('./png.js'));
})(function (fs, path, crypto, PNG) {
  'use strict';
  var SMALL = 960;
  // the map's size: the frame's shape, long side at most 960 (jsx/live.jsx smallSize: the same rule)
  function smallSize(W, H) { var k = Math.min(1, SMALL / Math.max(W, H)); return [Math.max(16, Math.round(W * k)), Math.max(16, Math.round(H * k))]; }
  function pad(n) { var s = String(n); while (s.length < 6) s = '0' + s; return s; }
  function frameFile(dir, i) { return path.join(dir, 'f_' + pad(i) + '.png'); }
  function files(dir) { return {a:path.join(dir, 'A_small.png'), b:path.join(dir, 'B_small.png'), depth:path.join(dir, 'depth.png')}; }
  function fail(message, code) { var e = new Error(message); e.code = code; return e; }

  // A box filter over the source pixels each small pixel covers, composited over black (a transparent part of the
  // frame reads as dark), times the gain, to 8-bit RGB.
  function shrink(img, w, h, gain) {
    var W = img.width, H = img.height, c = img.channels, d = img.data, premultiplied = img.rawAlpha === "black-v1", max = img.depth === 16 ? 65535 : 255, out = new Uint8Array(w * h * 3);
    var k = (gain || 1) / max, x, y, sx, sy, x0, x1, y0, y1, r, g, b, n, i, a, v;
    for (y = 0; y < h; y++) {
      y0 = Math.floor(y * H / h); y1 = Math.max(y0 + 1, Math.floor((y + 1) * H / h));
      for (x = 0; x < w; x++) {
        x0 = Math.floor(x * W / w); x1 = Math.max(x0 + 1, Math.floor((x + 1) * W / w));
        r = 0; g = 0; b = 0; n = 0;
        for (sy = y0; sy < y1; sy++) for (sx = x0; sx < x1; sx++) {
          i = (sy * W + sx) * c;
          if (c >= 3) {
            a = c === 4 ? d[i + 3] / max : 1;
            if (premultiplied && a > 0) a = 1;
            r += d[i] * a; g += d[i + 1] * a; b += d[i + 2] * a;
          } else {
            a = c === 2 ? d[i + 1] / max : 1;
            if (premultiplied && a > 0) a = 1;
            v = d[i] * a; r += v; g += v; b += v;
          }
          n++;
        }
        i = (y * w + x) * 3;
        out[i] = Math.round(Math.min(1, r / n * k) * 255);
        out[i + 1] = Math.round(Math.min(1, g / n * k) * 255);
        out[i + 2] = Math.round(Math.min(1, b / n * k) * 255);
      }
    }
    return out;
  }
  function read(file) {
    var buf;
    try { buf = fs.readFileSync(file); } catch (e) { throw fail('找不到定格画面：' + path.basename(file), 'STILL_MISSING'); }
    if (!PNG.complete(buf)) throw fail('定格画面还没写完：' + path.basename(file), 'STILL_MISSING');
    return PNG.decode(buf);
  }
  // job: {dir, first, last, gain, small:[w, h]} as prepare replied → the two small stills on disk
  function prepare(job) {
    // 3.3 (deep, S4a): a sequence capture (丝滑) names the two frames the stills come from (stillFrames: the frame before the
    // cut and the cut frame); a two-frame capture's are its first and last
    var axis = null, vision = job.vision, size = job.small || null, out = files(job.dir), sf = job.stillFrames || [job.first, job.last], sides = [[sf[0], out.a], [sf[1], out.b]], i, img;
    for (i = 0; i < sides.length; i++) {
      if (i === 1 && sf[0] === sf[1]) {
        fs.copyFileSync(out.a, out.b, vision ? fs.constants.COPYFILE_EXCL : 0);
        continue;
      }
      img = read(frameFile(job.dir, sides[i][0]));
      img.rawAlpha = job.rawAlpha;
      if (!size) size = smallSize(img.width, img.height);
      var data = vision && size[0]<=img.width && size[1]<=img.height ? vision.resize(img,size[0],size[1],job.gain||1,job.stopped) : shrink(img,size[0],size[1],job.gain||1);
      if (i===0 && job.hub===true && vision && vision.hub) {
        // Only A before the cut. Keep this in pixel coordinates so the host
        // can check the dimensions and do one round to its 0.1% control.
        axis = vision.hub(data,size[0],size[1])[0] || null;
      }
      fs.writeFileSync(sides[i][1], PNG.encode(size[0], size[1], 'rgb', data), {flag:vision?'wx':'w'});
    }
    var answer={small:size, a:out.a, b:out.b};
    if (job.hub===true) answer.hub=axis;
    return answer;
  }
  // 2.8.5 (F09, Codex's review): a depth picture is known by what it was made of (B's small still, the model), not by a
  // file time; the same picture is computed once however many transitions or clicks ask for it (the model processes
  // themselves take turns in js/roto-runner.js); every asker can drop out (o.stopped), and the process stops only when
  // nobody waits for it any more.
  var MODEL = 'depth-anything-v2-small';
  var computing = {};   // by content key: {promise, waiting, stop, cancelled}
  function contentKey(file) { return crypto.createHash('sha1').update(MODEL + '|').update(fs.readFileSync(file)).digest('hex'); }
  function keyFile(f) { return f.depth + '.key'; }
  function made(f, key) { try { return fs.readFileSync(keyFile(f), 'utf8') === key && fs.statSync(f.depth).size > 0; } catch (e) { return false; } }
  function compute(o, f, key) {
    var inDir = path.join(o.dir, 'depth-in'), outDir = path.join(o.dir, 'depth-out'), job = {waiting:0, stop:null, cancelled:false};
    if (!fs.existsSync(inDir)) fs.mkdirSync(inDir, {recursive:true});
    fs.copyFileSync(f.b, path.join(inDir, 'a_0000.png'));
    job.promise = o.runner.depth({root:o.root, cpu:o.cpu===true, job:{job:'depth', dir:o.dir, inDir:inDir, outDir:outDir, frames:1}, sides:'a', version:o.version || '', progress:o.progress,
      stopped:function () { return job.cancelled; }, attach:function (stop) { job.stop = stop; }}).then(function () {
      var img = read(path.join(outDir, 'depth_0000.png')), n = img.width * img.height, g8 = new Uint8Array(n), max = img.depth === 16 ? 65535 : 255, i;
      for (i = 0; i < n; i++) g8[i] = Math.round(img.data[i * img.channels] / max * 255);
      fs.writeFileSync(f.depth, PNG.encode(img.width, img.height, 'gray8', g8));
      fs.writeFileSync(keyFile(f), key);
      return f.depth;
    });
    job.promise.then(function () { if (computing[key] === job) delete computing[key]; }, function () { if (computing[key] === job) delete computing[key]; });
    return job;
  }
  // B's depth (o: {root, dir, runner (js/roto-runner.js), version, progress, stopped}) → depth.png, 8-bit grey, brighter = nearer
  function depth(o) {
    var f = files(o.dir), key, job;
    if (!fs.existsSync(f.b)) return Promise.reject(fail('转场图还没准备好，不能计算深度。', 'STILL_MISSING'));
    try { key = contentKey(f.b); } catch (e) { return Promise.reject(e); }
    if (made(f, key)) return Promise.resolve(f.depth);   // made already for this picture
    try { job = computing[key] || (computing[key] = compute(o, f, key)); } catch (e2) { return Promise.reject(e2); }
    job.waiting++;
    return new Promise(function (resolve, reject) {
      var out = false, watch = o.stopped ? setInterval(function () {
        if (out || !o.stopped()) return;
        out = true; clearInterval(watch); job.waiting--;
        if (job.waiting <= 0) { job.cancelled = true; if (computing[key] === job) delete computing[key]; if (job.stop) job.stop(); }   // nobody else waits for this picture: the next asker starts anew
        reject(fail('已取消深度图计算。', 'CANCELLED'));
      }, 200) : null;
      job.promise.then(function (file) {
        if (out) return; out = true; if (watch) clearInterval(watch); job.waiting--;
        // the same picture asked for from another capture folder: a copy of it there
        try { if (path.resolve(file) !== path.resolve(f.depth)) { fs.copyFileSync(file, f.depth); fs.writeFileSync(keyFile(f), key); } } catch (e3) { reject(e3); return; }
        resolve(f.depth);
      }, function (e) { if (out) return; out = true; if (watch) clearInterval(watch); job.waiting--; reject(e); });
    });
  }
  return {smallSize:smallSize, shrink:shrink, prepare:prepare, depth:depth, files:files, frameFile:frameFile, SMALL:SMALL, contentKey:contentKey, computing:computing};
});
