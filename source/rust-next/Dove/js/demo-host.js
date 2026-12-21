/* 德芙 Dove 2.8.2 — in-browser stand-in for AE, used only by ?preview=1 (design review without AE). No frames are
   rendered here: prepare replies with a job the panel does not wait for in the preview, build makes the layer.
   Layers are kept top first, like AE's timeline; FX is DoveStack.definitions() from jsx/stack.jsx. */
(function (w) {
  'use strict';
  var defs = [["durationFrames", "时长", 4, 120, 18, 0, "time"], ["peak", "切点位置", 20, 80, 50, 0, "time"], ["reveal", "显露方式", 0, 1, 0, 0, "reveal", "toggle"], ["mapSimilar", "相似先融", 0, 100, 55, 0, "map"], ["mapLuma", "灰度图引导", 0, 100, 30, 0, "map"], ["lumaBright", "亮部先行", 0, 1, 1, 0, "map", "toggle"], ["mapColor", "颜色先行", 0, 100, 0, 0, "map"], ["colorRange", "颜色范围", 1, 100, 24, 0, "map"], ["mapEdges", "轮廓先行", 0, 100, 0, 0, "map"], ["mapDepth", "深度图引导", 0, 100, 0, 0, "map"], ["depthNear", "近处先行", 0, 1, 1, 0, "map", "toggle"], ["mapSlices", "切片先行", 0, 100, 0, 0, "map"], ["sliceCount", "切片数量", 3, 40, 12, 0, "map"], ["silhouette", "剪影先行", 0, 100, 0, 0, "map"], ["organic", "自然蠕动", 0, 100, 35, 0, "map"], ["softness", "柔和度", 0, 100, 45, 0, "map"], ["smooth", "平滑", 0, 100, 45, 0, "map"], ["levelsLow", "衔接起点", 0, 100, 0, 1, "map", "auto"], ["levelsHigh", "衔接终点", 0, 100, 100, 1, "map", "auto"], ["winShape", "窗口形状", 0, 2, 0, 0, "window", "choice"], ["winX", "窗口位置 X", 0, 100, 50, 1, "window", "auto"], ["winY", "窗口位置 Y", 0, 100, 50, 1, "window", "auto"], ["winSize", "窗口大小", 5, 60, 22, 0, "window"], ["winHold", "停留", 0, 70, 35, 0, "window"], ["winZoom", "穿越", 0, 100, 45, 0, "window"], ["edgeGlow", "边缘发光", 0, 100, 0, 0, "light"], ["edgeWidth", "发光宽度", 2, 40, 12, 0, "light"], ["flash", "闪白", 0, 100, 0, 0, "light"], ["leak", "漏光", 0, 100, 0, 0, "light"], ["flow", "液态流动", 0, 100, 25, 0, "texture"], ["flowAngle", "流动方向", -180, 180, 0, 0, "texture"], ["flowSize", "流动尺度", 10, 100, 55, 0, "texture"], ["wriggle", "画面扭动", 0, 100, 18, 0, "texture"], ["rgb", "色彩分离", 0, 100, 18, 0, "texture"], ["sliceShift", "切片错位", 0, 100, 0, 0, "texture"], ["blur", "柔焦", 0, 100, 12, 0, "texture"], ["lensCA", "边缘色散", 0, 100, 0, 0, "texture"], ["bloom", "柔光", 0, 100, 0, 0, "texture"], ["glow", "光感", 0, 100, 0, 0, "texture"], ["match", "物体匹配", 0, 100, 0, 0, "match"], ["matchAX", "A 匹配点 X", 0, 100, 50, 1, "match", "auto"], ["matchAY", "A 匹配点 Y", 0, 100, 50, 1, "match", "auto"], ["matchBX", "B 匹配点 X", 0, 100, 50, 1, "match", "auto"], ["matchBY", "B 匹配点 Y", 0, 100, 50, 1, "match", "auto"], ["matchScale", "大小比例", 40, 250, 100, 0, "match"],
    ["shakeOn", "抖动", 0, 1, 1, 0, "shake", "toggle"], ["shakePos", "位移通道", 0, 1, 1, 0, "shake", "toggle"], ["shakeRot", "旋转通道", 0, 1, 1, 0, "shake", "toggle"], ["shakeAmp", "强度", 0, 200, 100, 0, "shake"], ["shakeX", "抖动 X", -50, 50, 0, 1, "shake"], ["shakeY", "抖动 Y", -50, 50, 10, 1, "shake"], ["shakeZ", "抖动深度", -50, 50, 3, 1, "shake"],
    ["shakeRx", "俯仰", -30, 30, 0, 1, "shake"], ["shakeRy", "偏航", -30, 30, 0, 1, "shake"], ["shakeRz", "滚转", -30, 30, 0, 1, "shake"], ["shakeFreq", "快慢", 2, 30, 10, 0, "shake"], ["shakeSeed", "随机", 0, 1000000, 1, 0, "shake"]];
  var FX = {"order":["flash","leak","glow","slices","blur"],"types":{"flash":{"name":"闪白","defs":[["durationFrames","时长",4,100000,16,0],["peak","峰值位置",10,90,50,0],["amount","强度",0,100,60,0],["sustain","持续",0,100,0,0],["veil","白色覆盖",0,100,40,0],["sharp","锐度",0,100,45,0]],"defaults":{"durationFrames":16,"peak":50,"amount":60,"sustain":0,"veil":40,"sharp":45,"color":[1,0.96,0.9,1]}},"leak":{"name":"漏光","defs":[["durationFrames","时长",4,100000,16,0],["peak","峰值位置",10,90,50,0],["amount","强度",0,100,60,0],["sustain","持续",0,100,0,0],["size","大小",10,100,60,0],["angle","方向",-180,180,-20,0,"dir"]],"defaults":{"durationFrames":16,"peak":50,"amount":60,"sustain":0,"size":60,"angle":-20,"color":[1,0.55,0.22,1]}},"glow":{"name":"柔光","defs":[["durationFrames","时长",4,100000,16,0],["peak","峰值位置",10,90,50,0],["amount","强度",0,100,60,0],["sustain","持续",0,100,0,0],["threshold","阈值",0,100,55,0],["radius","半径",1,100,35,0]],"defaults":{"durationFrames":16,"peak":50,"amount":60,"sustain":0,"threshold":55,"radius":35}},"slices":{"name":"切片","defs":[["durationFrames","时长",4,100000,16,0],["peak","峰值位置",10,90,50,0],["amount","强度",0,100,60,0],["sustain","持续",0,100,0,0],["count","切片数量",2,30,9,0],["shift","错位距离",0,100,35,0],["seed","随机",1,99,7,0]],"defaults":{"durationFrames":16,"peak":50,"amount":60,"sustain":0,"count":9,"shift":35,"seed":7}},"blur":{"name":"柔焦","defs":[["durationFrames","时长",4,100000,16,0],["peak","峰值位置",10,90,50,0],["amount","强度",0,100,60,0],["sustain","持续",0,100,0,0],["style","方式",0,2,0,0,"choice"]],"defaults":{"durationFrames":16,"peak":50,"amount":60,"sustain":0,"style":0}}}};
  // Roto parameters (jsx/roto.jsx D)
  defs.push(['master','主强度',0,200,100,3,'envelope']);
  var ROTO = {definitions:[['style', '过渡方式', 0, 3, 0, 0, 'choice'], ['hold', '主体停留', 10, 70, 35, 0], ['feather', '羽化', 0, 100, 45, 0],
    ['turbulence', '湍流', 0, 100, 40, 0], ['defocus', '虚化', 0, 100, 50, 0], ['glow', '雾光', 0, 100, 25, 0], ['glowWidth', '边缘宽度', 2, 40, 14, 0],
    ['momentum', '动势延续', 0, 100, 0, 0], ['durationFrames', '时长', 6, 120, 20, 0], ['peak', '切点位置', 20, 80, 50, 0]],
    styles:['主体先行', '剪影穿越', '主体留存', '遮挡擦除']};
  var MOTION = {size:[1920, 1080], a:{rot:-0.6, pan:[9.2, 1.1], scale:1.002}, b:{rot:0.1, pan:[-2.0, 0.4], scale:1}, speed:[4, 5, 9, 14, 22, 31, 38, 35, 27, 16, 9, 6, 4, 3, 3, 3, 2, 2, 2]};
  ROTO.defaults = (function () { var p = {}; ROTO.definitions.forEach(function (d) { p[d[0]] = d[4]; }); p.lightColor = [1, 0.95, 0.88, 1]; p.curve = [[0, 0], [0.25, 0.12], [0.75, 0.88], [1, 1]]; return p; })();
  // what the helper's thumbnails look like: the shot with its subject lit (the bar in A, the heart in B)
  function rotoThumb(side) {
    var s = w.DovePreview.shots(), c = document.createElement('canvas'), g = c.getContext('2d'), W = 320, H = 180, k = W / 640;
    c.width = W; c.height = H; g.drawImage(side === 'a' ? s.a : s.b, 0, 0, W, H);
    var o = document.createElement('canvas'), q = o.getContext('2d'); o.width = W; o.height = H;
    q.fillStyle = 'rgba(0,0,0,0.62)'; q.fillRect(0, 0, W, H); q.globalCompositeOperation = 'destination-out'; q.scale(k, k); q.beginPath();
    if (side === 'a') { q.translate(640 * 0.42, 360 * 0.55); q.rotate(-0.2); q.rect(-640 * 0.29, -360 * 0.25, 640 * 0.58, 360 * 0.5); }
    else { q.translate(640 * 0.8, 360 * 0.74); q.rotate(-0.15); q.moveTo(0, 42); q.bezierCurveTo(-62, 4, -44, -46, 0, -20); q.bezierCurveTo(44, -46, 62, 4, 0, 42); }
    q.fill(); g.drawImage(o, 0, 0);
    return c.toDataURL('image/png');
  }
  var jobs = {}, nextJob = 1;
  // ---------- 运镜 (jsx/camera.jsx) in the demo: one picture under the playhead, a scene, moves on top ----------
  var CAM = {moves:[['amount', '幅度', 0, 100, 50, 0], ['durationFrames', '时长', 4, 600, 24, 0], ['hold', '之后保持', 0, 1, 1, 0, 'toggle'], ['angle', '方向', -180, 180, 0, 0, 'dir'],
      ['side', '侧向', 0, 1, 0, 0, 'choice'], ['roll', '旋转', 0, 30, 6, 0], ['bounce', '回弹', 0, 100, 40, 0], ['freq', '频率', 0.2, 6, 1.6, 1], ['seed', '随机', 1, 99, 1, 0]],
    rig:[['focal', '焦距', 18, 120, 40, 0], ['parallax', '视差', 0, 100, 50, 0], ['dof', '景深', 0, 1, 0, 0, 'toggle'], ['aperture', '光圈', 0, 100, 40, 0], ['edge', '补边', 0, 1, 0, 0, 'choice'],
      ['split', '主体分层', 0, 1, 1, 0, 'toggle'], ['blur', '运动模糊', 0, 1, 1, 0, 'toggle'], ['layers', '深度分层', 0, 1, 0, 0, 'toggle'], ['fog', '深度雾', 0, 100, 0, 0], ['lensBlur', '后期景深', 0, 100, 0, 0]],
    types:{push:'推近', pull:'拉远', impact:'冲击推镜', rotatePush:'旋转推进', dollyZoom:'希区柯克', zoom:'镜头变焦', pan:'平移', rise:'升降', orbit:'环绕', breathe:'呼吸漂移', handheld:'3D 手持', whip:'甩镜'}};
  var camTarget = {id:7, name:'B · 丝滑缎带', inPoint:5, outPoint:9};
  function isCam(l) { return !!(l.kind && l.kind.indexOf('cam') === 0); }
  function camRig() { return comp.layers.filter(function (l) { return l.kind === 'cam-rig'; })[0] || null; }
  function camMoves(rig) { return comp.layers.filter(function (l) { return l.kind === 'cam-move' && l.rig === rig.id; }); }
  function camDefaults(D) { var p = {}; D.forEach(function (d) { p[d[0]] = d[4]; }); return p; }
  function camInfo(l) {
    var rig = l.kind === 'cam-rig' ? l : find(l.rig), moves = camMoves(rig).map(function (m) { return {id:m.id, name:m.name, type:m.type, active:m.active, window:m.window}; });
    var ri = {id:rig.id, name:rig.name, sourceName:camTarget.name, params:clone(rig.params), split:!!rig.params.split, masks:!!rig.masks, span:rig.span, moves:moves, backend:'demo', depth:rig.depth || null, depthError:''};
    if (l.kind === 'cam-move') return {targetId:l.id, compId:1, name:l.name, mode:'cam-move', type:l.type, active:l.active, fps:comp.fps, params:clone(l.params), preset:l.preset, window:l.window, span:rig.span, rig:ri, state:'ready', reason:'', depth:moves.length};
    return {targetId:l.id, compId:1, name:l.name, mode:'cam-rig', type:'', active:l.active, fps:comp.fps, params:clone(l.params), preset:'rig', window:rig.span, span:rig.span, rig:ri, state:'ready', reason:'', depth:moves.length};
  }
  function camAddMove(rig, mv, frames) {
    var p = merge(camDefaults(CAM.moves), mv.params || {}); if (!p.curve) p.curve = [[0, 0], [0.25, 0.12], [0.75, 0.88], [1, 1]];
    var n = Math.max(4, Math.min(600, Math.round(frames || p.durationFrames))), t0 = Math.max(rig.span[0], Math.round(comp.time * comp.fps) / comp.fps), t1 = Math.min(rig.span[1], t0 + (n - 1) / comp.fps);
    p.durationFrames = Math.round((t1 - t0) * comp.fps) + 1;
    var l = {id:nextId++, kind:'cam-move', rig:rig.id, type:mv.type, preset:mv.preset || mv.type, name:'德芙 运镜 · ' + (mv.name || mv.type), active:true, params:p, window:[t0, t1]};
    comp.layers.unshift(l); comp.selected = l.id; return l;
  }
  function camUpdate(l, r) {
    l.params = merge(l.params, r.params);
    if (l.kind === 'cam-rig' && !l.params.layers) l.depth = null;
    if (l.kind === 'cam-move') { var rig = find(l.rig), n = Math.max(4, Math.round(l.params.durationFrames)); l.window = [l.window[0], Math.min(rig.span[1], l.window[0] + (n - 1) / comp.fps)]; }
    return camInfo(l);
  }
  function camRemove(l) {
    if (l.kind === 'cam-rig') comp.layers = comp.layers.filter(function (x) { return !(x.kind === 'cam-move' && x.rig === l.id); });
    comp.layers.splice(comp.layers.indexOf(l), 1); if (comp.selected === l.id) comp.selected = null;
    return {removed:true, targetId:l.id};
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function defaults() {
    var p = {}; defs.forEach(function (d) { p[d[0]] = d[4]; });
    p.shakeEnv = '0,0,2,15,3,0,0';
    p.bridgeColor = [0.85, 0.62, 0.4, 1]; p.lightColor = [1, 0.95, 0.88, 1]; p.leakColor = [1, 0.52, 0.22, 1];
    p.curve = [[0, 0], [0.25, 0.12], [0.75, 0.88], [1, 1]]; return p;
  }
  // what the analysis would say about the two chocolate shots
  var analysed = {durationFrames:20, mapSimilar:55, mapLuma:35, lumaBright:0, mapColor:30, softness:58, organic:38, flowAngle:-20, rgb:16, wriggle:16, flow:24,
    lensCA:20, bloom:22, winX:44, winY:50, matchAX:44, matchAY:50, matchBX:72, matchBY:60, matchScale:60,
    bridgeColor:[0.62, 0.38, 0.22, 1], lightColor:[1, 0.94, 0.86, 1], leakColor:[1, 0.55, 0.25, 1]};
  var AUTO = ['winX', 'winY', 'matchAX', 'matchAY', 'matchBX', 'matchBY', 'matchScale'];
  function autoOf(p) { var o = {}; AUTO.forEach(function (k) { o[k] = p[k]; }); return o; }
  var comp = {id:1, fps:24, time:4.9, layers:[], selected:null}, nextId = 100;
  // Explicit simulated AE selection; it exists without creating a Dove layer.
  // Browser checks can change selection to exercise the same stale-selection flow.
  var demoKeyframes = {revision:0, curves:{}, selection:[
    {layerId:20,layerIndex:1,layerName:'演示图层 A（非 AE）',propertyPath:[[1,'ADBE Transform Group'],[1,'ADBE Position']],propertyName:'位置（演示）',matchName:'ADBE Position',type:'TwoD',selectedKeyIndices:[1,2],times:[0,2],values:[[0,0],[100,50]]},
    {layerId:21,layerIndex:2,layerName:'演示图层 B（非 AE）',propertyPath:[[1,'ADBE Transform Group'],[2,'ADBE Rotate Z']],propertyName:'旋转（演示）',matchName:'ADBE Rotate Z',type:'OneD',selectedKeyIndices:[1,2],times:[0,2],values:[0,90]}
  ]};
  function demoKeyframeId(t) { return String(t.layerId) + ':' + JSON.stringify(t.propertyPath); }
  function demoKeyframeToken() { return 'demo:' + comp.id + ':' + demoKeyframes.revision + ':' + JSON.stringify(demoKeyframes.selection); }
  function demoKeyframeError(code, message) { var e = new Error(message); e.code = code; return e; }
  function inspectDemoKeyframes() {
    var targets = [], skipped = [];
    demoKeyframes.selection.forEach(function (source) {
      var t = clone(source), indices = t.selectedKeyIndices || [], segments = [], begin = 0, i;
      for (i = 1; i <= indices.length; i++) {
        if (i < indices.length && indices[i] === indices[i - 1] + 1) continue;
        if (i - begin >= 2) segments.push({firstKey:indices[begin],lastKey:indices[i-1],startTime:t.times[indices[begin]-1],endTime:t.times[indices[i-1]-1],keyCount:i-begin});
        begin = i;
      }
      if (!segments.length) { skipped.push({layerName:t.layerName,propertyName:t.propertyName,code:'INSUFFICIENT_KEYS',reason:'演示属性需要至少两个相邻的所选关键帧。'}); return; }
      t.keyCount = indices.length; t.segments = segments; t.owned = !!demoKeyframes.curves[demoKeyframeId(t)];
      delete t.times; delete t.values; targets.push(t);
    });
    return {demo:true,compId:comp.id,selectionToken:demoKeyframeToken(),targets:targets,skipped:skipped};
  }
  function checkedDemoKeyframes(r) {
    if (r.compId !== undefined && r.compId !== comp.id) throw demoKeyframeError('COMP_CHANGED','演示合成已切换，请重新读取选择。');
    if (r.selectionToken !== demoKeyframeToken()) throw demoKeyframeError('STALE_SELECTION','演示属性、关键帧或曲线状态已更改，请重新读取选择。');
    return inspectDemoKeyframes();
  }
  demoKeyframes.sample = function (index, u) {
    var t = demoKeyframes.selection[index], curve = demoKeyframes.curves[demoKeyframeId(t)], a = t.values[0], b = t.values[t.values.length-1];
    var progress = curve ? w.DoveCurve.evaluate(curve, u) : Math.max(0,Math.min(1,u));
    if (Array.isArray(a)) return a.map(function (v,i) { return v + (b[i]-v)*progress; });
    return a + (b-a)*progress;
  };
  var cuts = [{time:5, aName:'A · 巧克力', bName:'B · 丝滑缎带'}, {time:9, aName:'B · 丝滑缎带', bName:'C · 松露'}];
  function nearest(t) { var best = null; cuts.forEach(function (c) { if (Math.abs(c.time - t) <= 1 && (!best || Math.abs(c.time - t) < Math.abs(best.time - t))) best = c; }); return best; }
  function gone() { var e = new Error('这个德芙转场已被删除。'); e.code = 'TARGET_GONE'; return e; }
  function find(id) { for (var i = 0; i < comp.layers.length; i++) if (comp.layers[i].id === id) return comp.layers[i]; throw gone(); }
  function bridgeAt(c) { return comp.layers.filter(function (l) { return l.kind === 'bridge' && l.cut === c; })[0] || null; }
  function stackOf(c) { return comp.layers.filter(function (l) { return l.cut === c; }).map(function (l) { return {id:l.id, kind:l.kind, type:l.kind === 'fx' ? l.fx : l.kind === 'roto' ? l.params.style : l.preset, name:l.name, active:l.active}; }); }
  function info(l, extra) {
    var f = l.params.durationFrames, pre = Math.round((f - 1) * l.params.peak / 100);
    var o = {targetId:l.id, compId:1, name:l.name, mode:l.kind, active:l.active, fps:comp.fps, width:1080, height:1920, params:clone(l.params), preset:l.preset, cut:l.cut.time,
      window:[l.cut.time - pre / comp.fps, l.cut.time + (f - 1 - pre) / comp.fps], aName:l.cut.aName, bName:l.cut.bName, state:'ready', reason:'', holds:[],
      analysis:null, auto:l.auto || null, stack:stackOf(l.cut)};
    if (l.kind === 'bridge') {
      var a = Math.round(comp.time * comp.fps), c = Math.round(l.cut.time * comp.fps);
      if (typeof o.params.master !== 'number') o.params.master = 100;
      o.cue = {anchor:a,cut:c,peak:a,beat:null,startFrame:0,drop:false};
      o.envelope = {constant:true,peak:o.params.master,state:'linked',time:a/comp.fps};
    }
    if (l.kind === 'bridge') { o.engine = 'live'; o.struct = 5; o.stills = {dir:'D:/演示工程 德芙画面/Dove_demo', hasDepth:false, small:[540, 960], gain:1}; }   // 2.8.3: the live engine
    if (l.kind === 'fx') o.fx = l.fx;
    if (l.kind === 'roto') {
      var nf = l.params.durationFrames || 20;
      o.window = [l.cut.time, l.cut.time + (nf - 1) / comp.fps]; o.preset = 'roto-' + l.params.style;
      o.roto = {mode:'overlap', frames:nf, picks:l.picks || null, outDir:'', previews:{a:rotoThumb('a'), b:rotoThumb('b')}, backend:'demo',
        info:{a:{found:true, instances:1}, b:{found:true, instances:2}, overlap:0.2, ms:2400, backend:'demo', motion:MOTION}};
    }
    for (var k in extra || {}) o[k] = extra[k];
    return o;
  }
  function merge(p, style) { for (var k in style || {}) p[k] = clone(style[k]); return p; }
  // pickers: small colour grids of the two chocolate shots, like AE's sampleImage grids
  function grid(canvas, cols, rows) {
    var c = document.createElement('canvas'), g = c.getContext('2d'), out = [], d, i;
    c.width = cols; c.height = rows; g.drawImage(canvas, 0, 0, cols, rows); d = g.getImageData(0, 0, cols, rows).data;
    for (i = 0; i < cols * rows; i++) out.push(d[i * 4] / 255, d[i * 4 + 1] / 255, d[i * 4 + 2] / 255);
    return out;
  }
  var COMMANDS = {mutations:['prepare', 'build', 'cancel', 'stack', 'rotoCapture', 'rotoPrepare', 'rotoBuild', 'rotoCancel', 'update', 'adapt', 'toggle', 'remove', 'sample', 'frames',
    'camSync', 'repairRenderer', 'camPrepare', 'camBuild', 'camAdd', 'camCancel', 'camDepthPrepare', 'camDepthBuild', 'keyframeApply', 'keyframeRemove', 'checkAll', 'clean', 'audioRender'],
    reads:['hello', 'status', 'read', 'outcome', 'staleList', 'keyframeInspect', 'camStatus', 'audioSources', 'audioInspect', 'remapCurve', 'select']};
  var handlers = {
    keyframeInspect:function () { return inspectDemoKeyframes(); },
    keyframeApply:function (r) {
      var selection = checkedDemoKeyframes(r), curve = w.DoveCurve.clean(r.curve);
      if (r.boundaryPolicy !== 'hold' && r.boundaryPolicy !== 'reject') throw demoKeyframeError('BOUNDARY_POLICY','请选择素材时间越界策略。');
      selection.targets.forEach(function (t) { demoKeyframes.curves[demoKeyframeId(t)] = clone(curve); });
      demoKeyframes.revision++;
      return {demo:true,applied:selection.targets,skipped:selection.skipped,warnings:[{code:'DEMO_ONLY',reason:'当前仅为浏览器演示，未修改 AE 属性。'}],undoLabel:'Dove · AE keyframes'};
    },
    keyframeRemove:function (r) {
      var selection = checkedDemoKeyframes(r), restored = [], skipped = selection.skipped.slice();
      selection.targets.forEach(function (t) {
        var id = demoKeyframeId(t);
        if (demoKeyframes.curves[id]) { delete demoKeyframes.curves[id]; restored.push(t); }
        else skipped.push({layerName:t.layerName,propertyName:t.propertyName,code:'NOT_OWNED',reason:'此演示属性没有德芙关键帧曲线。'});
      });
      demoKeyframes.revision++;
      return {demo:true,restored:restored,conflicts:[],skipped:skipped,warnings:[{code:'DEMO_ONLY',reason:'当前仅为浏览器演示，未修改 AE 属性。'}],undoLabel:'Dove · AE keyframes'};
    },
    hello:function (r) { return {version:'3.4.0', protocol:2, capture:{root:'D:/演示工程 德芙画面', saved:true}, commands:COMMANDS, camera:{version:'3.4.0', moves:CAM.moves, rig:CAM.rig, types:CAM.types, moveDefaults:camDefaults(CAM.moves), rigDefaults:camDefaults(CAM.rig)}, renderer:{software:false, compat:!!(r && r.compat), repaired:0}, hostVersion:'26.5x89', definitions:defs, defaults:defaults(), capabilities:{rgb:true}, fx:FX, roto:ROTO}; },
    status:function (r) {
      var c = nearest(comp.time), existing = c && bridgeAt(c), alive = null;
      if (typeof r.targetId === 'number') alive = comp.layers.some(function (l) { return l.id === r.targetId; });
      return {compId:1, compName:'德芙 演示', time:comp.time, fps:comp.fps, doveId:comp.selected, legacyId:null, targetAlive:alive,
        cut:c ? {time:c.time, aName:c.aName, bName:c.bName, bId:c.time, existingId:existing ? existing.id : null, existing:existing ? {struct:4, state:'ready', code:'', mode:existing.scope || 'full'} : null, aAboveB:true, source:'playhead'} : null,
        watch:{ready:comp.layers.filter(function (l) { return l.kind === 'bridge'; }).length, stale:0, broken:0, legacy:0, roto:0, rotoStale:0, unknown:0}};
    },
    read:function (r) { var l = find(r.targetId); return isCam(l) ? camInfo(l) : info(l); },
    checkAll:function () { var n = comp.layers.filter(function (l) { return l.kind === 'bridge'; }).length; return {items:[], ready:n, stale:0, broken:0, legacy:0, roto:0, rotoStale:0, changed:0, repaired:0}; },
    staleList:function (r) { return {items:r.force ? comp.layers.filter(function (l) { return l.kind === 'bridge'; }).map(function (l) { return {id:l.id, name:l.name, reason:'', code:'', legacy:false}; }) : [], skipped:[]}; },
    clean:function () { return {folders:2, files:46, bytes:31457280, kept:1, items:0, root:'D:/演示工程 德芙画面', saved:true, others:{count:1, names:['演示工程_02.aep']}}; },
    repairRenderer:function () { return {repaired:0}; },
    camSync:function () { return {fixed:0}; },
    audioSources:function () { return {sources:[{id:'mix', name:'合成混音'}, {id:31, name:'音乐 · 丝滑节拍.wav', enabled:true}]}; },
    audioInspect:function () { return {available:false, warning:'预览模式没有音频'}; },
    camStatus:function (r) {
      var rig = camRig(), sel = comp.layers.filter(function (l) { return l.id === comp.selected && isCam(l); })[0], alive = typeof r.targetId === 'number' ? comp.layers.some(function (l) { return l.id === r.targetId; }) : null;
      return {compId:1, compName:'德芙 演示', time:comp.time, fps:comp.fps, target:camTarget, rig:rig ? {id:rig.id, name:rig.name, moves:camMoves(rig).length} : null, camId:sel ? sel.id : null, targetAlive:alive};
    },
    camPrepare:function (r) {
      if (camRig()) throw new Error('这段画面已经有空间了，直接加运镜即可。');
      var id = 'demo-cam-' + (nextJob++), params = merge(camDefaults(CAM.rig), r.params || {});
      jobs[id] = {cam:true, params:params};
      return {job:id, dir:'', inDir:params.split ? 'demo' : null, outDir:'', frames:20, stride:1, size:[640, 360], span:[camTarget.inPoint, camTarget.outPoint - 1 / comp.fps], noMasks:!params.split, targetName:camTarget.name};
    },
    camBuild:function (r) {
      var job = jobs[r.job]; if (!job) throw new Error('这次识别已经过期，请重新点一次。');
      var rig = {id:nextId++, kind:'cam-rig', name:'德芙 运镜 · ' + camTarget.name, active:true, params:job.params, masks:!!job.params.split, span:[camTarget.inPoint, camTarget.outPoint - 1 / comp.fps]};
      if (job.params.layers) rig.depth = {thresholds:{near:0.55, far:0.2}, subject:0.4, backend:'demo'};
      comp.layers.unshift(rig); delete jobs[r.job];
      var mv = camAddMove(rig, r.move || {type:'push'}, r.frames); var o = camInfo(mv); o.added = true; o.built = true; return o;
    },
    camAdd:function (r) { var rig = find(r.rigId); if (rig.kind !== 'cam-rig') throw gone(); var o = camInfo(camAddMove(rig, r.move, r.frames)); o.added = true; return o; },
    camCancel:function (r) { delete jobs[r.job]; return {cancelled:true}; },
    camDepthPrepare:function (r) { var rig = find(r.rigId); var id = 'demo-depth-' + (nextJob++); jobs[id] = {depth:true, rig:rig.id}; return {job:id, dir:'', inDir:'demo-depth', outDir:'', frames:20, stride:1, size:[640, 360], subject:{center:[0.5, 0.5]}}; },
    camDepthBuild:function (r) { var rig = find(r.rigId); rig.depth = {thresholds:{near:0.55, far:0.2}, subject:0.4, backend:'demo'}; rig.params.layers = 1; delete jobs[r.job]; comp.selected = rig.id; var o = camInfo(rig); o.depthAdded = true; return o; },
    // 2.8.2: step 1 of a card. A card on a cut that has a transition of the same scope changes its look in place
    // (done:true); otherwise a job whose frames the demo does not render
    prepare:function (r) {
      var id = 'demo-cap-' + (nextJob++);
      if (typeof r.refreshId === 'number') { var old = find(r.refreshId); jobs[id] = {refresh:old.id, frames:r.frames}; return {done:false, data:{job:{id:id, dir:'', first:0, last:old.params.durationFrames - 1, fps:comp.fps, mode:old.scope || 'full'}, refresh:true, legacy:false}}; }
      var c0 = nearest(comp.time), here0 = c0 && !r.stack ? bridgeAt(c0) : null;
      if (!c0) { var e0 = new Error('播放头附近没有切点，把播放头移到两个镜头的交接处再试。'); e0.code = 'NO_CUT'; throw e0; }
      if (here0 && (here0.scope || 'full') === (r.scope || 'full')) return {done:true, data:handlers.apply(r)};
      var n = typeof r.frames === 'number' ? r.frames : Math.round(Math.max(8, Math.min(48, 0.7 * comp.fps * (r.tempo || 1))));
      jobs[id] = {request:r, cut:c0, replace:here0 ? here0.id : null, frames:n};
      return {done:false, data:{job:{id:id, dir:'', first:0, last:n - 1, fps:comp.fps, mode:r.scope || 'full', hidden:r.scope === 'layer' ? 2 : 0}, cut:c0.time, aName:c0.aName, bName:c0.bName, replaceId:here0 ? here0.id : null, frames:n}};
    },
    build:function (r) {
      var job = jobs[r.job];
      if (!job) { var e1 = new Error('这次准备的画面已经过期，请重新点一次卡片。'); e1.code = 'JOB_GONE'; throw e1; }
      delete jobs[r.job];
      if (job.refresh) { var old = find(job.refresh); if (job.frames) old.params.durationFrames = job.frames; return info(old, {refreshed:true, seconds:1.2}); }
      if (job.replace) { var rep = find(job.replace); comp.layers.splice(comp.layers.indexOf(rep), 1); }
      var req = clone(job.request); req.stack = true; req.frames = job.frames;
      var made = handlers.apply(req); find(made.targetId).scope = req.scope || 'full'; made.replaced = !!job.replace;
      return made;
    },
    cancel:function (r) { if (r.all) { var n = Object.keys(jobs).length; jobs = {}; return {cancelled:n}; } var had = !!jobs[r.job]; delete jobs[r.job]; return {cancelled:had}; },
    apply:function (r) {
      var c = nearest(comp.time);
      if (!c) { var e = new Error('播放头附近没有切点，把播放头移到两个镜头的交接处再试。'); e.code = 'NO_CUT'; throw e; }
      var here = r.stack ? null : bridgeAt(c);   // 2.8.1: a card replaces the transition at the cut; Shift-click adds one
      if (here) {
        here.params = merge(here.params, r.params); here.preset = r.preset.id; here.name = '德芙 · ' + r.preset.name;
        if (typeof r.frames === 'number') here.params.durationFrames = Math.max(4, Math.min(120, Math.round(r.frames)));
        return info(here, {replaced:true, depth:stackOf(c).length});
      }
      var l = {id:nextId++, kind:'bridge', cut:c, active:true, params:merge(merge(defaults(), analysed), r.params)};
      if (typeof r.frames === 'number') l.params.durationFrames = Math.max(4, Math.min(120, Math.round(r.frames)));
      else if (typeof r.tempo === 'number') l.params.durationFrames = Math.round(l.params.durationFrames * r.tempo);
      l.auto = autoOf(l.params); l.preset = r.preset.id; l.name = '德芙 · ' + r.preset.name;
      var top = comp.layers.filter(function (x) { return x.cut === c; })[0];     // on top of the Dove layers here
      comp.layers.splice(top ? comp.layers.indexOf(top) : 0, 0, l); comp.selected = l.id;
      return info(l, {replaced:false, analysisSummary:'暗部先行 · 柔和 · 20 帧', depth:stackOf(c).length});
    },
    stack:function (r) {
      var t = FX.types[r.fx]; if (!t) throw new Error('不支持的叠加效果。');
      var c = nearest(comp.time) || {time:comp.time, aName:'', bName:''}, under = bridgeAt(c);
      var p = merge(clone(t.defaults), r.params);
      if (typeof r.frames === 'number') p.durationFrames = Math.max(4, Math.round(r.frames));
      else if (under) { p.durationFrames = under.params.durationFrames; p.peak = under.params.peak; }
      var l = {id:nextId++, kind:'fx', fx:r.fx, cut:c, active:true, params:p, preset:'fx-' + r.fx, name:'德芙 + ' + t.name};
      var top = comp.layers.filter(function (x) { return x.cut === c; })[0];
      comp.layers.splice(top ? comp.layers.indexOf(top) : 0, 0, l); comp.selected = l.id;
      return info(l, {added:true, depth:stackOf(c).length});
    },
    select:function (r) { var l = find(r.targetId); comp.selected = l.id; return isCam(l) ? camInfo(l) : info(l); },
    // Roto (2.8.2): the window's frames first (not rendered in the demo), then the helper's job
    rotoCapture:function (r) { var id = 'demo-rcap-' + (nextJob++); jobs[id] = {roto:r}; return {job:{id:id, dir:'', first:0, last:19, fps:comp.fps}, window:[comp.time, comp.time + 19 / comp.fps], cut:comp.time, mode:'overlap'}; },
    rotoPrepare:function (r) {
      var capJob = jobs[r.capture], src = capJob ? capJob.roto : r; delete jobs[r.capture]; r = Object.assign({}, src, {params:r.params || src.params});
      var from = typeof r.targetId === 'number' ? find(r.targetId) : null, c = from ? from.cut : nearest(comp.time);
      if (!c) { var e = new Error('播放头附近没有重叠的两个镜头。'); e.code = 'NO_CUT'; throw e; }
      var nf = Math.max(6, Math.min(120, Math.round((typeof r.frames === 'number' ? r.frames : (from ? from.params.durationFrames : (r.params && r.params.durationFrames))) || 20)));
      var id = 'demo-' + (nextJob++), reuse = !from && comp.layers.some(function (l) { return l.kind === 'roto' && l.cut === c && (l.params.durationFrames || 20) === nf; });
      jobs[id] = {cut:c, replace:from ? from.id : null, frames:nf};
      return {job:id, inDir:'', outDir:'', frames:nf, mode:'overlap', window:[c.time, c.time + (nf - 1) / comp.fps], aName:c.aName, bName:c.bName, size:[1920, 1080], reuse:reuse};
    },
    rotoBuild:function (r) {
      var job = jobs[r.job]; if (!job) throw new Error('这次识别已经过期，请重新点一次。');
      delete jobs[r.job];
      var p = merge(clone(ROTO.defaults), r.params), old = job.replace ? find(job.replace) : null;
      p.durationFrames = job.frames;
      if (old) { old.params = merge(old.params, r.params); old.params.durationFrames = job.frames; old.picks = r.picks || old.picks; comp.selected = old.id; return info(old); }
      var l = {id:nextId++, kind:'roto', cut:job.cut, active:true, params:p, picks:r.picks || null, name:'德芙 Roto · ' + ROTO.styles[p.style]};
      var top = comp.layers.filter(function (x) { return x.cut === job.cut; })[0];     // on top of the Dove layers here
      comp.layers.splice(top ? comp.layers.indexOf(top) : 0, 0, l);
      comp.selected = l.id;
      return info(l, {added:true, depth:stackOf(job.cut).length});
    },
    rotoCancel:function (r) { delete jobs[r.job]; return {cancelled:true}; },
    update:function (r) { var l = find(r.targetId); if (isCam(l)) return camUpdate(l, r); l.params = merge(l.params, clone(r.params)); if (l.kind === 'roto') l.name = '德芙 Roto · ' + ROTO.styles[l.params.style]; return info(l); },
    adapt:function (r) {
      var l = find(r.targetId), keep = {durationFrames:l.params.durationFrames, peak:l.params.peak, curve:l.params.curve};
      l.params = merge(merge(merge(defaults(), analysed), r.params), r.keepCurve ? keep : {durationFrames:keep.durationFrames, peak:keep.peak});
      l.auto = autoOf(l.params);
      return info(l, {analysisSummary:'暗部先行 · 柔和'});
    },
    frames:function () {
      var s = w.DovePreview.shots(), cols = 32, rows = 18;
      return {cols:cols, rows:rows, aspect:16 / 9, a:grid(s.a, cols, rows), b:grid(s.b, cols, rows)};
    },
    sample:function (r) { return {color:r.side === 'A' ? [0.42, 0.24, 0.13, 1] : [0.87, 0.6, 0.38, 1], side:r.side, shot:r.side}; },
    remapCurve:function () { return {curve:[[0, 0], [0.33, 0.08], [0.5, 0.42], [0.67, 0.9], [1, 1]], keys:3, layerName:'B · 丝滑缎带'}; },
    toggle:function (r) { var l = find(r.targetId); l.active = r.enabled; return isCam(l) ? camInfo(l) : info(l); },
    remove:function (r) { var l = find(r.targetId); if (isCam(l)) return camRemove(l); comp.layers.splice(comp.layers.indexOf(l), 1); if (comp.selected === l.id) comp.selected = null; return {removed:true, targetId:l.id}; }
  };
  w.DoveDemoHost = {
    comp:comp,
    keyframes:demoKeyframes,
    // stands in for the PeiBaoFlow Roto helper: the same progress lines, a little faster
    helper:function (job, onProgress) {
      return new Promise(function (resolve) {
        var steps = job && job.inDir === 'demo' ? [['frames', 20], ['load', 1], ['subject-a', 20], ['subject', 1]] : [['frames', 40], ['subject-a', 20], ['subject-b', 20], ['fields', 20], ['write', 20]], i = 0, k = 0;
        (function tick() {
          if (i >= steps.length) { resolve({done:true, ms:900}); return; }
          k += steps[i][1] / 4; onProgress({stage:steps[i][0], done:Math.min(k, steps[i][1]), total:steps[i][1]});
          if (k >= steps[i][1]) { i++; k = 0; }
          setTimeout(tick, 40);
        })();
      });
    },
    request:function (action, payload) {
      return new Promise(function (resolve, reject) {
        setTimeout(function () {
          try { if (!handlers[action]) throw new Error('unknown action ' + action); resolve(handlers[action](clone(payload || {}))); } catch (e) { reject(e); }
        }, action === 'prepare' || action === 'build' || action === 'stack' || action === 'rotoBuild' || action === 'adapt' || action === 'frames' || action === 'camBuild' || action === 'camAdd' ? 260 : 60);
      });
    }
  };
})(window);
