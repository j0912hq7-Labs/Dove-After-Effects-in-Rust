'use strict';
// The analysis pictures as js/smooth33.js (S4b) writes them under data.dir, made for the AE mock's disk: one PNG per comp
// frame and kind (mask 8-bit grey, dist/depth 16-bit grey, motion 8-bit RGB), a manifest and the guidance summary. Returns
// the description S4a stores as m.data and hands live.build as extra.data. host: a tests/host-harness.cjs edit() (its
// writeFile puts the bytes on the mock's disk, where live.jsx imports them as sequences). under: the capture folder
// (job.dir) the pictures belong to, written as js/smooth33.js writes them (<dir>/analysis, R2b: what 清理 and dropDir
// sweep); without it a folder of their own.
const PNG = require('../Dove/js/png.js');
const KINDS = ['mask', 'dist', 'depth', 'motion'];
const SIZES = {mask:[1024, 576], dist:[1024, 576], depth:[1024, 576], motion:[256, 144]};   // long side 1024 of a 1920x1080 frame, 256 for the motion
const pad6 = n => String(n).padStart(6, '0');
let serial = 0;
function analysis(host, frames, kinds = KINDS, under = null) {
  const dir = under ? String(under).replace(/\\/g, '/') + '/analysis' : '/virtual/Temp/dove_analysis_' + (++serial), [first, last] = frames;
  for (const kind of kinds) for (let f = first; f <= last; f++) {
    const [w, h] = SIZES[kind]; let buf;
    if (kind === 'mask') { const px = new Uint8Array(w * h); for (let y = h / 4; y < h * 3 / 4; y++) px.fill(255, y * w + w / 4, y * w + w * 3 / 4); buf = PNG.encode(w, h, 'gray8', px); }
    else if (kind === 'motion') { const px = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) { px[i * 3] = 140; px[i * 3 + 1] = 120; px[i * 3 + 2] = 200; } buf = PNG.encode(w, h, 'rgb', px); }
    else { const px = new Uint16Array(w * h); for (let i = 0; i < w * h; i++) px[i] = (i % w) * 64; buf = PNG.encode(w, h, 'gray16', px); }
    host.writeFile(dir + '/' + kind + '/' + kind + '_' + pad6(f) + '.png', buf.toString('latin1'));
  }
  const sizes = {}; for (const k of kinds) sizes[k] = SIZES[k];
  host.writeFile(dir + '/manifest.json', JSON.stringify({version:1, frames:[first, last], kinds, sizes}));
  host.writeFile(dir + '/guidance.json', JSON.stringify({frames:last - first + 1, coverage:[], centroid:[], speed:[], confidence:[]}));
  const input = []; for (let f = first; f <= last; f++) input.push({frame:f, file:'f_' + pad6(f) + '.png', sha256:'1'.repeat(64)});   // (R3) the identity js/smooth33.js returns
  return {dir, manifest:dir + '/manifest.json', kinds:kinds.slice(), frames:[first, last], sizes, sha:'0'.repeat(64), input, inputSha:'2'.repeat(64), content:'3'.repeat(64)};
}
function forCapture(host, job) {
  if (job.rawSequence || job.picture !== 'sequence') return undefined;
  const data=analysis(host,[job.first,job.last],KINDS,job.dir);
  data.inputs=data.input.length;
  data.sha={manifest:'0'.repeat(64)};
  data.verifiedManifest=data.sha.manifest;
  delete data.input;
  return data;
}
module.exports = {analysis, KINDS, SIZES, forCapture};
