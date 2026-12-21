/* 德芙 Dove — a small PNG codec for the panel's Node (no dependencies). Reads the frames AE renders
   (8-bit RGB/RGBA/gray, non-interlaced; 16-bit gray too) and writes 8-bit gray, 16-bit gray and RGB.
   Used by the Roto pipeline: masks and fields in, fields and previews out. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('zlib'));
  else root.DovePNG = factory(null);
})(typeof window !== 'undefined' ? window : this, function (zlib) {
  'use strict';
  var SIG = [137, 80, 78, 71, 13, 10, 26, 10];
  var CRC = (function () { var t = new Uint32Array(256), n, k, c; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(buf, start, end) { var c = 0xFFFFFFFF, i; for (i = start; i < end; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function u32(buf, o) { return ((buf[o] << 24) | (buf[o + 1] << 16) | (buf[o + 2] << 8) | buf[o + 3]) >>> 0; }
  function paeth(a, b, c) { var p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }

  // → {width, height, channels, depth, data} with data a Uint8Array (8-bit) or Uint16Array (16-bit), channels 1–4
  function decode(buf) {
    var i;
    for (i = 0; i < 8; i++) if (buf[i] !== SIG[i]) throw new Error('not a PNG');
    var pos = 8, width = 0, height = 0, depth = 8, type = 0, interlace = 0, idat = [], palette = null, done = false;
    while (pos + 8 <= buf.length && !done) {
      var len = u32(buf, pos), name = String.fromCharCode(buf[pos + 4], buf[pos + 5], buf[pos + 6], buf[pos + 7]), start = pos + 8;
      if (name === 'IHDR') { width = u32(buf, start); height = u32(buf, start + 4); depth = buf[start + 8]; type = buf[start + 9]; interlace = buf[start + 12]; }
      else if (name === 'PLTE') palette = buf.subarray(start, start + len);
      else if (name === 'IDAT') idat.push(buf.subarray(start, start + len));
      else if (name === 'IEND') done = true;
      pos = start + len + 4;
    }
    if (!width || !height) throw new Error('PNG header missing');
    if (interlace) throw new Error('interlaced PNG not supported');
    if (depth !== 8 && depth !== 16) throw new Error('PNG depth ' + depth + ' not supported');
    var channels = type === 0 ? 1 : type === 2 ? 3 : type === 3 ? 1 : type === 4 ? 2 : 4;
    var raw = zlib.inflateSync(Buffer.concat(idat.map(function (c) { return Buffer.from(c.buffer, c.byteOffset, c.length); })));
    var bpp = channels * depth / 8, stride = width * bpp, out = new Uint8Array(stride * height), y, x, f, prev = null, line, src = 0;
    for (y = 0; y < height; y++) {
      f = raw[src++]; line = out.subarray(y * stride, (y + 1) * stride);
      for (x = 0; x < stride; x++) {
        var v = raw[src++], a = x >= bpp ? line[x - bpp] : 0, b = prev ? prev[x] : 0, c = prev && x >= bpp ? prev[x - bpp] : 0;
        if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) v += paeth(a, b, c);
        line[x] = v & 255;
      }
      prev = line;
    }
    if (type === 3) {   // palette → RGB
      var rgb = new Uint8Array(width * height * 3);
      for (i = 0; i < width * height; i++) { rgb[i * 3] = palette[out[i] * 3]; rgb[i * 3 + 1] = palette[out[i] * 3 + 1]; rgb[i * 3 + 2] = palette[out[i] * 3 + 2]; }
      return {width:width, height:height, channels:3, depth:8, data:rgb};
    }
    if (depth === 16) {
      var d16 = new Uint16Array(width * height * channels);
      for (i = 0; i < d16.length; i++) d16[i] = (out[i * 2] << 8) | out[i * 2 + 1];
      return {width:width, height:height, channels:channels, depth:16, data:d16};
    }
    return {width:width, height:height, channels:channels, depth:8, data:out};
  }
  // Luminance 0..1 (Float32Array) of a decoded image, whatever its layout.
  function luma(img) {
    var n = img.width * img.height, out = new Float32Array(n), c = img.channels, d = img.data, max = img.depth === 16 ? 65535 : 255, i;
    for (i = 0; i < n; i++) {
      if (c >= 3) out[i] = (0.2126 * d[i * c] + 0.7152 * d[i * c + 1] + 0.0722 * d[i * c + 2]) / max;
      else out[i] = d[i * c] / max;
    }
    return out;
  }

  function chunk(name, data) {
    var len = data.length, out = Buffer.alloc(len + 12);
    out.writeUInt32BE(len, 0); out.write(name, 4, 'ascii'); Buffer.from(data.buffer, data.byteOffset, data.length).copy(out, 8);
    out.writeUInt32BE(crc32(out, 4, 8 + len), 8 + len);
    return out;
  }
  // gray8: Uint8Array | gray16: Uint16Array (values 0..65535) | rgb: Uint8Array (3 per pixel)
  function encode(width, height, kind, data) {
    var channels = kind === 'rgba' ? 4 : (kind === 'rgb' ? 3 : 1), depth = kind === 'gray16' ? 16 : 8, bpp = channels * depth / 8, stride = width * bpp;
    var raw = Buffer.alloc((stride + 1) * height), y, x, o = 0, i;
    for (y = 0; y < height; y++) {
      raw[o++] = 0;
      if (depth === 16) for (x = 0; x < width; x++) { var v = data[y * width + x]; raw[o++] = v >> 8; raw[o++] = v & 255; }
      else for (x = 0; x < stride; x++) raw[o++] = data[y * stride + x];
    }
    var ihdr = new Uint8Array(13);
    ihdr[0] = width >>> 24; ihdr[1] = width >>> 16; ihdr[2] = width >>> 8; ihdr[3] = width; ihdr[4] = height >>> 24; ihdr[5] = height >>> 16; ihdr[6] = height >>> 8; ihdr[7] = height;
    ihdr[8] = depth; ihdr[9] = kind === 'rgba' ? 6 : (kind === 'rgb' ? 2 : 0); ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    var idat = zlib.deflateSync(raw, {level:6});
    return Buffer.concat([Buffer.from(SIG), chunk('IHDR', ihdr), chunk('IDAT', new Uint8Array(idat.buffer, idat.byteOffset, idat.length)), chunk('IEND', new Uint8Array(0))]);
  }
  // A PNG is complete once its IEND chunk is at the end (AE writes frames after the call returns).
  function complete(buf) {
    var n = buf.length;
    return n > 64 && buf[n - 8] === 0x49 && buf[n - 7] === 0x45 && buf[n - 6] === 0x4E && buf[n - 5] === 0x44;
  }
  return {decode:decode, encode:encode, luma:luma, complete:complete, crc32:crc32};
});
