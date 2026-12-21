/* 德芙 运镜 — where the subject is, from the masks the Roto engine wrote (amask_####.png): the centre of mass
   and the box, over a few frames of the span. Runs in Node (the panel's, or the bundled one on Windows). */
(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('fs'), require('path'), require('./png.js'));
})(function (fs, path, PNG) {
  'use strict';
  function pad(i) { var s = String(i); while (s.length < 4) s = '0' + s; return s; }
  function measure(file) {
    var img = PNG.decode(fs.readFileSync(file)), W = img.width, H = img.height, c = img.channels, d = img.data, i, x, y, v, n = 0, sx = 0, sy = 0, x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      i = (y * W + x) * c; v = d[i];
      if (v >= (img.depth === 16 ? 32768 : 128)) { n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (!n) return {area:0, center:null, box:null};
    return {area:n / (W * H), center:[(sx / n + 0.5) / W, (sy / n + 0.5) / H], box:[x0 / W, y0 / H, (x1 + 1) / W, (y1 + 1) / H]};
  }
  // opts: {outDir, count, backend}; writes subject.json and returns it
  function run(opts) {
    var count = opts.count, picks = [], k, i, frames = [], found = [], out;
    var samples = Math.min(count, 9);
    for (k = 0; k < samples; k++) { i = Math.round(k * (count - 1) / Math.max(1, samples - 1)); if (picks.length === 0 || picks[picks.length - 1] !== i) picks.push(i); }
    for (k = 0; k < picks.length; k++) {
      var file = path.join(opts.outDir, 'amask_' + pad(picks[k]) + '.png');
      if (!fs.existsSync(file)) continue;
      var m = measure(file); m.frame = picks[k]; frames.push(m);
      if (m.area > 0.004) found.push(m);
    }
    if (found.length) {
      // the median centre over the sampled frames: steadier than any single frame
      var xs = found.map(function (f) { return f.center[0]; }).sort(function (a, b) { return a - b; }), ys = found.map(function (f) { return f.center[1]; }).sort(function (a, b) { return a - b; });
      var mid = Math.floor(found.length / 2), area = found.reduce(function (s, f) { return s + f.area; }, 0) / found.length;
      out = {found:true, center:[round(xs[mid]), round(ys[mid])], box:found[0].box.map(round), area:round(area), frames:frames, backend:opts.backend || ''};
    } else out = {found:false, center:null, box:null, area:0, frames:frames, backend:opts.backend || ''};
    fs.writeFileSync(path.join(opts.outDir, 'subject.json'), JSON.stringify(out));
    return out;
  }
  function round(v) { return Math.round(v * 10000) / 10000; }
  return {run:run, measure:measure};
});
