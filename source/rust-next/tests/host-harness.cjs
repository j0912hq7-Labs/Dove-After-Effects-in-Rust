'use strict';
// The real engine (cuts, capture, bridge, stack, roto, audio) behind the real entry point (host.jsx), driven with signed
// requests exactly as the panel sends them. Modules these tests do not exercise get version-matching stand-ins.
const {makeHost} = require('./ae-mock.cjs');

function fnv(value) {
  let n = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    n ^= value.charCodeAt(i);
    n = (n + (n << 1) + (n << 4) + (n << 7) + (n << 8) + (n << 24)) >>> 0;
  }
  return n.toString(16).padStart(8, '0');
}

// AE's renderer is the boundary: the mock has no pixels, so the sampler expression (cuts.jsx) is answered from this
// fake picture source. `pixels.fail` set to an Error makes every sample fail with it, as AE does when it runs out of
// memory (the expression reports the error); set to a function, it decides per sample from the comp being rendered.
// `pixels.log` records each sample's comp and resolution.
function makeDove(opts) {
  const h = makeHost(opts);
  for (const name of ['cuts.jsx', 'capture.jsx', 'bridge.jsx', 'finish51.jsx', 'stack.jsx', 'rust-clock.jsx', 'live.jsx', 'roto.jsx', 'audio.jsx', '../js/envelope-math.js', '../js/particle-layout32.js', 'native-extra33.jsx', 'native-style32.jsx', 'native-particles.jsx', 'adapter33.jsx']) h.load(name);   // (3.3 S5: the adapter and its writers, as bootstrap.jsx loads them)
  const pixels = {calls:0, fail:null, value:[0.5, 0.45, 0.4, 1], log:[]};
  h.renderer.expression = (prop, t) => {
    const src = String(prop.expression);
    if (src.indexOf('sampleImage') < 0) return undefined;
    const cols = Number(/C=(\d+)/.exec(src)[1]), rows = Number(/R=(\d+)/.exec(src)[1]), comp = prop.layer.containingComp;
    pixels.calls++; pixels.log.push({comp:comp.name, res:comp.resolutionFactor.slice(), t});
    const failure = typeof pixels.fail === 'function' ? pixels.fail(comp) : pixels.fail;
    if (failure) { prop.expressionError = failure.message; return {text:''}; }
    prop.expressionError = '';
    return {text:Array.from({length:cols * rows}, () => pixels.value.join(',')).join(';')};
  };
  const version = h.g.DoveBridge.version;
  h.g.DoveCamera = {version, isCam:() => false, isRig:() => false, moveDefinitions:[], rigDefinitions:[], types:{},
    moveDefaults:() => ({}), rigDefaults:() => ({}), repair() { return 0; }, needsSync:() => false, statusInfo:() => ({target:null, rig:null, camId:null})};
  h.g.DoveKeyframes = {version};
  h.load('host.jsx');
  let next = 1;
  function dispatch(action, request = {}, requestId) {
    const id = requestId || 'host-test-' + next++;
    const req = {action, requestId:id, sig:fnv('c10427ca:' + id + ':silk'), ...request};
    return JSON.parse(h.g.DoveCEP21.dispatch(encodeURIComponent(JSON.stringify(req))));
  }
  // What bootstrap does when the panel connects again: every engine module is evaluated anew, so what the modules held
  // (the panel's watch, for one) starts empty; what lives on $.global stays.
  function reconnect() { for (const name of ['cuts.jsx', 'capture.jsx', 'bridge.jsx', 'finish51.jsx', 'stack.jsx', 'rust-clock.jsx', 'live.jsx', 'roto.jsx', 'audio.jsx', '../js/envelope-math.js', '../js/particle-layout32.js', 'native-extra33.jsx', 'native-style32.jsx', 'native-particles.jsx', 'adapter33.jsx', 'host.jsx']) h.load(name); }
  // A card as the panel plays it (2.8.2): prepare renders the window (or changes the look in place), AE writes the
  // frames, build makes the transition. The reply has the shape of one request's ({ok, data} with the layer's info).
  function card(request = {}, ids = {}) {
    const p = dispatch('prepare', request, ids.prepare);
    if (!p.ok) return p;
    if (p.data.done) return {ok:true, data:p.data.data, inPlace:true};
    h.flushFrames();
    // the panel's step (js/stills.js): the small stills, and depth when the card uses it
    const depth = ids.depth !== undefined ? ids.depth : !!p.data.data.wantsDepth;
    h.panelStills(p.data.data.job, {depth});
    const b = dispatch('build', {job:p.data.data.job.id, compId:request.compId, params:request.params, preset:request.preset, depth}, ids.build);
    if (b.ok) b.prepared = p.data.data;
    return b;
  }
  // 刷新 as the panel plays it: the transition's window rendered again, then rebuilt on the new frames
  function refresh(targetId, compId, extra = {}) { return card({refreshId:targetId, compId, ...extra}); }
  return {...h, dispatch, pixels, reconnect, card, refresh};
}

// An edit of four abutting shots A 0–2, B 2–4, C 4–6, D 6–8 (24 fps), A on top, open in the viewer.
function edit() {
  const d = makeDove();
  d.AVLayer.prototype.hasVideo = true;
  d.AVLayer.prototype.blendingMode = 'NORMAL';   // (R1a) as in AE a layer blends normally unless set otherwise; capture.jsx perShot reads it
  const c = new d.CompItem('Sequence', 1920, 1080, 1, 8, 24), shots = {};
  for (const [name, inPoint, outPoint] of [['D', 6, 8], ['C', 4, 6], ['B', 2, 4], ['A', 0, 2]]) {
    const l = c.layers.add(new d.FootageItem(name + ' footage'));
    l.name = name; l.inPoint = inPoint; l.outPoint = outPoint; l.startTime = inPoint;
    l.property('ADBE Transform Group').property('ADBE Opacity').setValue(100);
    shots[name] = l;
  }
  d.project.activeItem = c;
  const select = (...layers) => { c._layers.forEach(l => { l.selected = layers.includes(l); }); };
  // Whether AE selects the layers a script adds is not observable here, so a test can make it do so.
  const aeSelectsWhatItAdds = () => {
    for (const key of Object.keys(c.layers)) {
      const add = c.layers[key];
      c.layers[key] = (...args) => { const l = add(...args); c._layers.forEach(x => { x.selected = x === l; }); return l; };
    }
  };
  const selection = () => c.selectedLayers.map(l => l.name);
  const transitions = () => c._layers.filter(l => d.g.DoveBridge.isBridge(l));
  return {...d, c, ...shots, select, selection, transitions, aeSelectsWhatItAdds};
}

// Two real full-frame clips with handles on both sides. The default edit()
// deliberately leaves B without a handle, forcing a captured sequence.
function editablePair(remap=false) {
  const e=edit();
  for(const l of [e.A,e.B]){
    l.startTime=0;l.stretch=100;l.source.mainSource.hasAlpha=false;l.source.frameDuration=e.c.frameDuration;
    const tr=l.property('ADBE Transform Group');
    for(const [k,v] of [['ADBE Anchor Point',[960,540]],['ADBE Position',[960,540]],['ADBE Scale',[100,100]],['ADBE Rotate Z',0]]) tr.property(k).setValue(v);
    if(remap){
      l.timeRemapEnabled=true;
      const r=l.property('ADBE Time Remapping');
      r.canSetExpression=true;r.setValueAtTime(0,0);r.setValueAtTime(4,3.4);r.valueAtTime=t=>.85*t;
    }
  }
  return e;
}
module.exports = {makeDove, edit, editablePair, fnv};
