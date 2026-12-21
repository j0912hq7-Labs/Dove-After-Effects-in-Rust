/* 德芙 Dove — the Roto pipeline after segmentation, in plain JavaScript (runs in the panel's Node on every
   platform). From the frames AE rendered and the subject masks (Apple Vision on the Mac, an ONNX model on
   Windows) it writes what the AE side needs:
     afield_####.png   signed distance around A's subject: 0 deep inside, EDGE on the outline, 1 farthest (16-bit, half size)
     bfield_####.png   distance from B's subject: 0–0.12 on it, 1 farthest away (16-bit, half size)
     tfield.png        when A's subject first covered each pixel, 0..1; never covered → above 1 (16-bit, half size)
     preview_a/b.png   thumbnails with the subject lit, for the panel
     info.json         subjects, overlap, motion (pan/rotation of A at its end and B at its start, per-frame speed)
   Masks come in as 8-bit PNGs (amask_####.png, bmask_####.png) at the working size. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('fs'), require('path'), require('./png.js'));
  else root.DoveRotoFields = factory(null, null, root.DovePNG);
})(typeof window !== 'undefined' ? window : this, function (fs, path, PNG) {
  'use strict';
  var EDGE = 0.25, BIG = 1e20;

  // ---------- exact Euclidean distance transform (Felzenszwalb–Huttenlocher) ----------
  function edt1d(f, off, n, stride, d, v, z) {
    var k = 0, q, s;
    v[0] = 0; z[0] = -BIG; z[1] = BIG;
    for (q = 1; q < n; q++) {
      s = ((f[off + q * stride] + q * q) - (f[off + v[k] * stride] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[off + q * stride] + q * q) - (f[off + v[k] * stride] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = BIG;
    }
    k = 0;
    for (q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[off + v[k] * stride]; }
    for (q = 0; q < n; q++) f[off + q * stride] = d[q];
  }
  // distance (px) from every pixel to the nearest pixel where on[i] is truthy
  function distance(on, w, h) {
    var f = new Float64Array(w * h), n = Math.max(w, h), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), i;
    for (i = 0; i < w * h; i++) f[i] = on[i] ? 0 : BIG;
    for (i = 0; i < w; i++) edt1d(f, i, h, w, d, v, z);
    for (i = 0; i < h; i++) edt1d(f, i * w, w, 1, d, v, z);
    var out = new Float32Array(w * h);
    for (i = 0; i < w * h; i++) out[i] = f[i] >= BIG / 2 ? n * 2 : Math.sqrt(f[i]);
    return out;
  }
  function downsample(m, w, h, f) {
    var w2 = Math.max(1, Math.floor(w / f)), h2 = Math.max(1, Math.floor(h / f)), out = new Float32Array(w2 * h2), x, y, xx, yy, s;
    for (y = 0; y < h2; y++) for (x = 0; x < w2; x++) {
      s = 0;
      for (yy = 0; yy < f; yy++) for (xx = 0; xx < f; xx++) s += m[Math.min(h - 1, y * f + yy) * w + Math.min(w - 1, x * f + xx)];
      out[y * w2 + x] = s / (f * f);
    }
    return {data:out, w:w2, h:h2};
  }
  function boxBlur(a, w, h, r) {
    if (r < 1) return a;
    var tmp = new Float32Array(a.length), out = new Float32Array(a.length), x, y, k, acc, n;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { acc = 0; n = 0; for (k = -r; k <= r; k++) { acc += a[y * w + Math.min(w - 1, Math.max(0, x + k))]; n++; } tmp[y * w + x] = acc / n; }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { acc = 0; n = 0; for (k = -r; k <= r; k++) { acc += tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x]; n++; } out[y * w + x] = acc / n; }
    return out;
  }
  function to16(a) { var out = new Uint16Array(a.length), i; for (i = 0; i < a.length; i++) out[i] = Math.round(Math.max(0, Math.min(1, a[i])) * 65535); return out; }

  // ---------- masks ----------
  function pad(i) { var s = String(i); while (s.length < 4) s = '0' + s; return s; }
  function readMask(file) {
    var img = PNG.decode(fs.readFileSync(file)), n = img.width * img.height, out = new Float32Array(n), c = img.channels, max = img.depth === 16 ? 65535 : 255, i;
    for (i = 0; i < n; i++) out[i] = img.data[i * c] / max;
    return {data:out, w:img.width, h:img.height};
  }
  // Verify the mask returned by either platform against the actual
  // thumbnail reference frame, including 16-bit Vision output.
  function picked(file, point) {
    var m = readMask(file);
    var x = Math.min(m.w - 1, Math.floor(point[0] * m.w));
    var y = Math.min(m.h - 1, Math.floor(point[1] * m.h));
    var r = Math.max(1,Math.min(6,Math.floor(Math.min(m.w,m.h) / 160)));
    for (var j = Math.max(0,y-r); j <= Math.min(m.h-1,y+r); j++) {
      for (var i = Math.max(0,x-r); i <= Math.min(m.w-1,x+r); i++) {
        if ((j-y)*(j-y)+(i-x)*(i-x) <= r*r && m.data[j*m.w+i] >= 0.5) return true;
      }
    }
    return false;
  }
  function coverage(m) { var n = 0, i; for (i = 0; i < m.data.length; i++) if (m.data[i] > 0.5) n++; return n / Math.max(1, m.data.length); }
  function centroid(m) {
    var sx = 0, sy = 0, n = 0, i, x, y;
    for (i = 0; i < m.data.length; i++) if (m.data[i] > 0.5) { x = i % m.w; y = (i / m.w) | 0; sx += x; sy += y; n++; }
    return n ? [(sx / n + 0.5) / m.w, (sy / n + 0.5) / m.h] : null;
  }

  // ---------- global motion: block matching on a small grayscale copy, a similarity transform fitted to the blocks ----------
  function gray(img, w2, h2) {
    var max = img.depth === 16 ? 65535 : 255, out = new Float32Array(w2 * h2), c = img.channels, W = img.width, H = img.height, x, y, sx, sy, i;
    for (y = 0; y < h2; y++) for (x = 0; x < w2; x++) {
      sx = Math.min(W - 1, Math.floor((x + 0.5) * W / w2)); sy = Math.min(H - 1, Math.floor((y + 0.5) * H / h2)); i = (sy * W + sx) * c;
      out[y * w2 + x] = c >= 3 ? (0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2]) / max : img.data[i] / max;
    }
    return out;
  }
  function blockShift(a, b, w, h, cx, cy, half, range) {
    var best = 1e30, bx = 0, by = 0, dx, dy, x, y, s, d, va, vb;
    for (dy = -range; dy <= range; dy++) for (dx = -range; dx <= range; dx++) {
      s = 0;
      for (y = -half; y <= half; y += 2) for (x = -half; x <= half; x += 2) {
        va = a[(cy + y) * w + cx + x]; vb = b[(Math.min(h - 1, Math.max(0, cy + y + dy))) * w + Math.min(w - 1, Math.max(0, cx + x + dx))];
        d = va - vb; s += d * d;
      }
      if (s < best) { best = s; bx = dx; by = dy; }
    }
    return [bx, by, best];
  }
  // motion of frame b relative to frame a (small grayscale), as a similarity: rotation (deg), scale, pan (px of the small frame)
  function motionBetween(a, b, w, h) {
    var half = 10, range = 7, pts = [], gx, gy, cx, cy, r, i;
    for (gy = 0; gy < 4; gy++) for (gx = 0; gx < 3; gx++) {
      cx = Math.round(w * (0.2 + 0.3 * gx)); cy = Math.round(h * (0.14 + 0.24 * gy));
      if (cx - half - range < 0 || cy - half - range < 0 || cx + half + range >= w || cy + half + range >= h) continue;
      r = blockShift(a, b, w, h, cx, cy, half, range);
      pts.push({x:cx - w / 2, y:cy - h / 2, dx:r[0], dy:r[1], err:r[2]});
    }
    if (pts.length < 4) return {rot:0, scale:1, pan:[0, 0], inliers:0};
    // least squares similarity: [x',y'] = s R [x,y] + t, with the worst third of the blocks dropped
    pts.sort(function (p, q) { return p.err - q.err; }); pts = pts.slice(0, Math.max(4, Math.ceil(pts.length * 0.7)));
    var n = pts.length, mx = 0, my = 0, mu = 0, mv = 0, p;
    for (i = 0; i < n; i++) { p = pts[i]; mx += p.x; my += p.y; mu += p.x + p.dx; mv += p.y + p.dy; }
    mx /= n; my /= n; mu /= n; mv /= n;
    var sxx = 0, sxy = 0, syx = 0, syy = 0, sq = 0, x0, y0, u0, v0;
    for (i = 0; i < n; i++) { p = pts[i]; x0 = p.x - mx; y0 = p.y - my; u0 = p.x + p.dx - mu; v0 = p.y + p.dy - mv; sxx += x0 * u0; sxy += x0 * v0; syx += y0 * u0; syy += y0 * v0; sq += x0 * x0 + y0 * y0; }
    var ca = (sxx + syy) / Math.max(1e-6, sq), sa = (sxy - syx) / Math.max(1e-6, sq), scale = Math.sqrt(ca * ca + sa * sa), rot = Math.atan2(sa, ca) * 180 / Math.PI;
    var tx = mu - (ca * mx - sa * my), ty = mv - (sa * mx + ca * my);
    return {rot:rot, scale:scale, pan:[tx, ty], inliers:n};
  }
  // per-frame motion of a shot (frames sampled at the working size), returned in working-size pixels
  function motionOf(frames, W, H) {
    var w = 160, h = Math.max(8, Math.round(160 * H / W)), prev = null, out = [], i, g, m, k = W / w;
    for (i = 0; i < frames.length; i++) {
      g = gray(PNG.decode(fs.readFileSync(frames[i])), w, h);
      if (prev) { m = motionBetween(prev, g, w, h); out.push({rot:m.rot, scale:m.scale, pan:[m.pan[0] * k, m.pan[1] * k], inliers:m.inliers}); }
      prev = g;
    }
    return out;
  }
  function average(list, from, to, key) { var s = 0, n = 0, i; for (i = Math.max(0, from); i < Math.min(list.length, to); i++) { s += key(list[i]); n++; } return n ? s / n : 0; }

  // ---------- previews ----------
  function preview(framePath, mask, out) {
    var img = PNG.decode(fs.readFileSync(framePath)), unit = img.depth === 16 ? 257 : 1, tw = 320, th = Math.max(1, Math.round(img.height / img.width * 320)), rgb = new Uint8Array(tw * th * 3), x, y, sx, sy, i, m, k, c;
    for (y = 0; y < th; y++) for (x = 0; x < tw; x++) {
      sx = Math.min(img.width - 1, Math.floor((x + 0.5) * img.width / tw)); sy = Math.min(img.height - 1, Math.floor((y + 0.5) * img.height / th)); i = (sy * img.width + sx) * img.channels;
      m = mask.data[Math.min(mask.h - 1, Math.floor((y + 0.5) * mask.h / th)) * mask.w + Math.min(mask.w - 1, Math.floor((x + 0.5) * mask.w / tw))]; k = 0.28 + 0.72 * m;
      for (c = 0; c < 3; c++) rgb[(y * tw + x) * 3 + c] = Math.round((img.channels >= 3 ? img.data[i + c] : img.data[i]) / unit * k);
    }
    fs.writeFileSync(out, PNG.encode(tw, th, 'rgb', rgb));
  }

  // ---------- the run ----------
  // opts: {inDir, outDir, count, progress(stage, done, total), seg (what the segmenter reported: instances/found per side)}
  function run(opts) {
    var inDir = opts.inDir, outDir = opts.outDir, n = opts.count, progress = opts.progress || function () {}, t0 = Date.now(), i, p;
    var A = [], B = [], covA = [], covB = [];
    for (i = 0; i < n; i++) { A.push(readMask(path.join(outDir, 'amask_' + pad(i) + '.png'))); B.push(readMask(path.join(outDir, 'bmask_' + pad(i) + '.png'))); covA.push(coverage(A[i])); covB.push(coverage(B[i])); }
    var W = A[0].w, H = A[0].h, F = Math.max(1, Math.floor(Math.min(W, H) / 540));
    // fields at half size; one normalisation per shot so the front moves evenly from frame to frame
    var aIn = [], aOut = [], bOut = [], aSoft = [], bSoft = [], fw = 0, fh = 0, maxAIn = 1, maxAOut = 1, maxBOut = 1, onA, onB, ma, mb, dIn, dOut, dB;
    for (i = 0; i < n; i++) {
      ma = downsample(A[i].data, W, H, F); mb = downsample(B[i].data, W, H, F); fw = ma.w; fh = ma.h;
      onA = new Uint8Array(fw * fh); onB = new Uint8Array(fw * fh);
      for (p = 0; p < fw * fh; p++) { onA[p] = ma.data[p] >= 0.5 ? 1 : 0; onB[p] = mb.data[p] >= 0.5 ? 1 : 0; }
      var offA = new Uint8Array(fw * fh); for (p = 0; p < fw * fh; p++) offA[p] = 1 - onA[p];
      dIn = distance(offA, fw, fh); dOut = distance(onA, fw, fh); dB = distance(onB, fw, fh);
      aIn.push(dIn); aOut.push(dOut); bOut.push(dB); aSoft.push(ma.data); bSoft.push(mb.data);
      var anyA = false, anyB = false;
      for (p = 0; p < fw * fh; p++) { if (onA[p]) { anyA = true; maxAIn = Math.max(maxAIn, dIn[p]); } if (onB[p]) anyB = true; }
      if (anyA) for (p = 0; p < fw * fh; p++) maxAOut = Math.max(maxAOut, dOut[p]);
      if (anyB) for (p = 0; p < fw * fh; p++) maxBOut = Math.max(maxBOut, dB[p]);
      progress('fields', i + 1, n);
    }
    for (i = 0; i < n; i++) {
      var fa = new Float32Array(fw * fh), fb = new Float32Array(fw * fh), hasA = covA[i] > 0.0005, hasB = covB[i] > 0.0005, m;
      for (p = 0; p < fw * fh; p++) {
        fa[p] = 1; fb[p] = 1;
        if (hasA) { m = aSoft[i][p]; fa[p] = m >= 0.5 ? EDGE * (1 - Math.min(1, aIn[i][p] / maxAIn)) : EDGE + (1 - EDGE) * Math.min(1, aOut[i][p] / maxAOut); }
        if (hasB) fb[p] = 0.12 * (1 - bSoft[i][p]) + 0.88 * Math.min(1, bOut[i][p] / maxBOut);
      }
      fa = boxBlur(fa, fw, fh, 2); fb = boxBlur(fb, fw, fh, 2);
      fs.writeFileSync(path.join(outDir, 'afield_' + pad(i) + '.png'), PNG.encode(fw, fh, 'gray16', to16(fa)));
      fs.writeFileSync(path.join(outDir, 'bfield_' + pad(i) + '.png'), PNG.encode(fw, fh, 'gray16', to16(fb)));
      progress('write', i + 1, n);
    }
    // tfield: when A's subject first covered each pixel (the trail of a passing object); never covered → 1 + distance to the trail
    var first = new Float32Array(fw * fh).fill(-1), covered = new Uint8Array(fw * fh);
    for (i = 0; i < n; i++) for (p = 0; p < fw * fh; p++) if (first[p] < 0 && aSoft[i][p] >= 0.5) { first[p] = n > 1 ? i / (n - 1) : 0; covered[p] = 1; }
    var dT = distance(covered, fw, fh), maxT = 1, tf = new Float32Array(fw * fh), anyT = false;
    for (p = 0; p < fw * fh; p++) if (covered[p]) anyT = true;
    if (anyT) { for (p = 0; p < fw * fh; p++) maxT = Math.max(maxT, dT[p]); for (p = 0; p < fw * fh; p++) tf[p] = covered[p] ? first[p] * 0.75 : 0.75 + 0.25 * Math.min(1, dT[p] / maxT); }
    else for (p = 0; p < fw * fh; p++) tf[p] = 0.75 + 0.25 * Math.sqrt(Math.pow((p % fw) / fw - 0.5, 2) + Math.pow(Math.floor(p / fw) / fh - 0.5, 2)) / 0.71;
    tf = boxBlur(tf, fw, fh, 2);
    fs.writeFileSync(path.join(outDir, 'tfield.png'), PNG.encode(fw, fh, 'gray16', to16(tf)));
    // previews
    preview(path.join(inDir, 'a_0000.png'), A[0], path.join(outDir, 'preview_a.png'));
    preview(path.join(inDir, 'b_' + pad(n - 1) + '.png'), B[n - 1], path.join(outDir, 'preview_b.png'));
    // motion: A over its last frames, B over its first; speed per frame for the whole window
    var framesA = [], framesB = [];
    for (i = 0; i < n; i++) { framesA.push(path.join(inDir, 'a_' + pad(i) + '.png')); framesB.push(path.join(inDir, 'b_' + pad(i) + '.png')); }
    var mA = motionOf(framesA, W, H), mB = motionOf(framesB, W, H), tail = Math.min(4, mA.length), head = Math.min(4, mB.length);
    progress('motion', n, n);
    var speed = [];
    for (i = 0; i < mA.length; i++) speed.push(Math.round(Math.hypot(mA[i].pan[0], mA[i].pan[1]) + Math.abs(mA[i].rot) * W / 120));
    var motion = {
      size:[W, H],
      a:{rot:average(mA, mA.length - tail, mA.length, function (m) { return m.rot; }), pan:[average(mA, mA.length - tail, mA.length, function (m) { return m.pan[0]; }), average(mA, mA.length - tail, mA.length, function (m) { return m.pan[1]; })],
         scale:average(mA, mA.length - tail, mA.length, function (m) { return m.scale; })},
      b:{rot:average(mB, 0, head, function (m) { return m.rot; }), pan:[average(mB, 0, head, function (m) { return m.pan[0]; }), average(mB, 0, head, function (m) { return m.pan[1]; })],
         scale:average(mB, 0, head, function (m) { return m.scale; })},
      speed:speed
    };
    // overlap of the two subjects where they meet
    var inter = 0, uni = 0, ma0 = A[n - 1].data, mb0 = B[0].data;
    for (p = 0; p < ma0.length; p++) { var x1 = ma0[p] > 0.5, y1 = mb0[p] > 0.5; if (x1 && y1) inter++; if (x1 || y1) uni++; }
    var seg = opts.seg || {};
    function side(masks, cov, ref, s) {
      var c = centroid(masks[ref]);
      return {found:!!(s && s.found !== undefined ? s.found : cov[ref] > 0.0005), instances:(s && s.instances) || (cov[ref] > 0.0005 ? 1 : 0), center:c, coverage:cov.map(function (v) { return Math.round(v * 1000) / 1000; })};
    }
    var info = {version:opts.version || '', count:n, fieldSize:[fw, fh], edge:EDGE, backend:opts.backend || '', a:side(A, covA, 0, seg.a), b:side(B, covB, n - 1, seg.b),
      overlap:uni ? inter / uni : 0, motion:motion, ms:Date.now() - t0};
    fs.writeFileSync(path.join(outDir, 'info.json'), JSON.stringify(info, null, 1));
    return info;
  }
  return {run:run, distance:distance, motionBetween:motionBetween, EDGE:EDGE, picked:picked};
});
