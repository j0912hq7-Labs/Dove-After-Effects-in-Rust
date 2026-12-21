/* 德芙 运镜 — card and live previews: the demo scene (a background and its subject on two cards at different
   depths) drawn through the same camera model AE gets (js/cam-math.js), in WebGL for real perspective. */
(function (w) {
  'use strict';
  var M = w.DoveCamMath, FPS = 30, HOLD0 = 0.35, HOLD1 = 0.7, TEX = 512, MIRROR = 0.45;
  var images = null, loading = null;
  function load() {
    if (loading) return loading;
    var P = w.DoveCamPresets.scene;
    loading = Promise.resolve().then(function () {
      if (!w.DoveArt) throw new Error('德芙预览画面未加载');
      var shot = w.DoveArt.layers(P.shot);
      images = {scene:shot.scene, subject:shot.subject}; return images;
    });
    return loading;
  }
  var VS = 'attribute vec4 aP;attribute vec2 aT;varying vec2 vT;void main(){vT=aT;gl_Position=aP;}';
  var FS = 'precision mediump float;uniform sampler2D uTex;uniform float uFade;varying vec2 vT;void main(){vec4 c=texture2D(uTex,vT);gl_FragColor=vec4(c.rgb*uFade,c.a);}';

  function Renderer(width, height) {
    var canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    var gl = canvas.getContext('webgl', {preserveDrawingBuffer:true, antialias:true, premultipliedAlpha:true});
    if (!gl) throw new Error('WebGL unavailable');
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
    var prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    this.bufP = gl.createBuffer(); this.bufT = gl.createBuffer();
    this.aP = gl.getAttribLocation(prog, 'aP'); this.aT = gl.getAttribLocation(prog, 'aT');
    this.uTex = gl.getUniformLocation(prog, 'uTex'); this.uFade = gl.getUniformLocation(prog, 'uFade');
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.canvas = canvas; this.gl = gl; this.tex = null;
    var self = this;
    load().then(function (im) { if (im && im.scene) self.upload(im); });
  }
  // textures are stretched onto power-of-two squares (WebGL 1 needs that for mirrored wrapping)
  Renderer.prototype.upload = function (im) {
    var gl = this.gl;
    function tex(img, wrap) {
      var c = document.createElement('canvas'); c.width = TEX; c.height = TEX;
      var g = c.getContext('2d'); g.clearRect(0, 0, TEX, TEX); g.drawImage(img, 0, 0, TEX, TEX);
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      return t;
    }
    this.tex = {scene:tex(im.scene, gl.MIRRORED_REPEAT), subject:im.subject ? tex(im.subject, gl.CLAMP_TO_EDGE) : null};
  };
  function v(p, k, d) { return typeof p[k] === 'number' ? p[k] : d; }
  function spanOf(p) { return Math.max(4, Math.round(v(p, 'durationFrames', 20))) / FPS; }
  // the move as cam-math sees it, on the demo scene
  function moveOf(p, t0) {
    return M.extendMotion(p, {type:p.type || 'push', amount:v(p, 'amount', 50), window:[t0, t0 + spanOf(p)], hold:v(p, 'hold', 1) !== 0, curve:p.curve || w.DoveCamPresets.curves[0].pts,
      angle:v(p, 'angle', 0), side:v(p, 'side', 0), roll:v(p, 'roll', 6), bounce:v(p, 'bounce', 40), freq:v(p, 'freq', 1.6), seed:v(p, 'seed', 1), enabled:true}, p.type);
  }
  function rigOf(p) { var S = w.DoveCamPresets.scene; return {W:S.W, H:S.H, focal:v(p, 'focal', 40), parallax:v(p, 'parallax', 50), subject:S.subject}; }
  // Loop: hold, the move, hold at its end, then back (so the loop never jumps).
  function loopLength(p) { return (HOLD0 + spanOf(p) + HOLD1) * 2; }
  function stillTime(p) { return HOLD0 + spanOf(p) * 0.75; }
  Renderer.prototype.frame = function (p, t) {
    var gl = this.gl, W = this.canvas.width, H = this.canvas.height;
    gl.viewport(0, 0, W, H); gl.clearColor(0.16, 0.1, 0.06, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!this.tex) return this.canvas;
    var half = HOLD0 + spanOf(p) + HOLD1, lt = ((t % (half * 2)) + half * 2) % (half * 2), local = lt < half ? lt : half * 2 - lt;
    var rig = rigOf(p), mv = moveOf(p, HOLD0), moves = [mv], g = M.geometry(rig), cam = M.pose(rig, moves, local);
    // overscan the way the engine does: a mirrored margin first, then a zoom when that is not enough
    var edge = v(p, 'edge', 0), need = Math.max(M.coverageAt(cam, g.db), M.coverageAt(cam, 0)), o = 1, margin = 0;
    if (edge !== 1) { margin = MIRROR; o = Math.max(1, need / (1 + MIRROR)); } else o = Math.max(1, need);
    this.card(cam, g.db, this.tex.scene, margin, o, 1);
    if (this.tex.subject) this.card(cam, -g.ds, this.tex.subject, 0, o, 1);
    return this.canvas;
  };
  // A card at depth z0: a quad in world pixels, projected by the camera (perspective-correct via w).
  Renderer.prototype.card = function (cam, z0, tex, margin, overscan, fade) {
    var gl = this.gl, g = cam.g, s = (g.Z + z0) / g.Z * overscan, hw = g.W / 2 * s * (1 + margin), hh = g.H / 2 * s * (1 + margin);
    var corners = [[g.W / 2 - hw, g.H / 2 - hh, z0], [g.W / 2 + hw, g.H / 2 - hh, z0], [g.W / 2 - hw, g.H / 2 + hh, z0], [g.W / 2 + hw, g.H / 2 + hh, z0]];
    var pos = [], uv = [], i, q, u0 = -margin / 2, u1 = 1 + margin / 2;
    for (i = 0; i < 4; i++) {
      q = M.toCamera(cam, corners[i]);
      if (q[2] < 1) q[2] = 1;
      pos.push(2 * cam.zoom * q[0] / g.W, -2 * cam.zoom * q[1] / g.H, 0, q[2]);
    }
    uv = [u0, u0, u1, u0, u0, u1, u1, u1];
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufP); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.aP); gl.vertexAttribPointer(this.aP, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufT); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.aT); gl.vertexAttribPointer(this.aT, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(this.uTex, 0); gl.uniform1f(this.uFade, fade);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  w.DoveCamPreview = {Renderer:Renderer, loopLength:loopLength, stillTime:stillTime, fps:FPS, load:load,
    supported:function () { try { var c = document.createElement('canvas'); return !!c.getContext('webgl'); } catch (e) { return false; } }};
})(window);
