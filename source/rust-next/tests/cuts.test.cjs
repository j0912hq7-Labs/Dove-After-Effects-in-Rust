#!/usr/bin/env node
'use strict';

// Contract tests for Dove's ExtendScript cut resolver. These execute the shipped
// JSX unchanged in a VM with AE's layer/item types mocked, not a reimplementation
// of the resolver. They validate routing and selection, not AE rendering.
// 2.7.2 semantics: with a selection the cut is B's in-point on the frame grid and only
// B itself can fail; the preceding shot A is named for display and may be absent.
// Usage: node cuts.test.cjs /path/to/Dove
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const doveRoot = path.resolve(process.argv[2] || path.join(__dirname, '../Dove'));
let nextId = 100;
class SolidSource {}
class FootageItem {
  constructor({solid = false} = {}) {
    this.id = nextId++;
    this.mainSource = solid ? new SolidSource() : {};
    this.width = 1920; this.height = 1080; this.duration = 30;
  }
}
class CompItem {
  constructor(name = 'Main', duration = 8, fps = 25) {
    this.id = nextId++; this.name = name; this.duration = duration;
    this.frameDuration = 1 / fps; this.frameRate = fps;
    this.width = 1920; this.height = 1080; this.pixelAspect = 1;
    this.time = 2; this._layers = []; this.selectedLayers = [];
  }
  get numLayers() { return this._layers.length; }
  layer(index) { return this._layers[index - 1]; }
  arrange(layers) {
    this._layers = layers;
    layers.forEach((l, i) => { l.index = i + 1; l.containingComp = this; });
    return this;
  }
}
class AVLayer {
  constructor(name, inPoint, outPoint, options = {}) {
    this.id = nextId++; this.name = name; this.inPoint = inPoint; this.outPoint = outPoint;
    this.startTime = inPoint; this.enabled = true; this.hasVideo = true;
    this.adjustmentLayer = false; this.guideLayer = false; this.nullLayer = false;
    this.isTrackMatte = false; this.comment = ''; this.opacity = 100; this.solo = false;
    this.source = options.precomp ? new CompItem(name + ' source') : new FootageItem({solid:options.solid});
    Object.assign(this, options);
  }
  property(name) {
    assert.equal(name, 'ADBE Transform Group', 'The cut resolver may only inspect transform opacity in these mocks');
    return {property: prop => {
      assert.equal(prop, 'ADBE Opacity');
      return {valueAtTime: time => typeof this.opacity === 'function' ? this.opacity(time) : this.opacity};
    }};
  }
}
class TextLayer extends AVLayer {
  constructor(name, start, end) { super(name, start, end, {source:null}); }
}
class ShapeLayer extends TextLayer {}

function load() {
  const sandbox = {AVLayer, CompItem, FootageItem, SolidSource, TextLayer, ShapeLayer, DoveJSON:JSON, console};
  sandbox.$ = {global:sandbox};
  const context = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(doveRoot, 'jsx/cuts.jsx'), 'utf8'), context, {filename:'cuts.jsx'});
  return {context, cuts:context.DoveCuts};
}
const {context, cuts} = load();
const BEFORE = '切点前画面';

function sequence({duration = 8, fps = 25} = {}) {
  const c = new CompItem('Main', duration, fps);
  const A = new AVLayer('A precomp', 0, 2, {precomp:true});
  const B = new AVLayer('B precomp', 2, 4, {precomp:true});
  const C = new AVLayer('C footage', 4, 6);
  const D = new AVLayer('D footage', 6, 8);
  c.arrange([A, B, C, D]);
  return {c, A, B, C, D};
}
// The user's stepped edit (测试.aep): 60 fps, 35.2 s, every clip placed above the previous one with
// only its in-point trimmed, all running to the end, the top two being precomps, playhead at 4.367 s.
// 2.7.1 refused every layer of it with "no adjoining shot before the in-point".
function stepped() {
  const c = new CompItem('测试', 35.2, 60); c.time = 4.367;
  const L1 = new AVLayer('第 1 层 预合成', 4.5, 35.2, {precomp:true});
  const L2 = new AVLayer('第 2 层 预合成', 3.7, 35.2, {precomp:true});
  const L3 = new AVLayer('第 3 层', 1.9, 35.2);
  const L4 = new AVLayer('第 4 层', 0, 35.2);
  c.arrange([L1, L2, L3, L4]);
  return {c, L1, L2, L3, L4};
}
function expectCut(result, A, B, time, detail = '') {
  assert.ok(result, detail || 'A cut should be resolved');
  assert.equal(result.aId, A ? A.id : null, `${detail}: outgoing layer`);
  assert.equal(result.bId, B.id, `${detail}: incoming layer`);
  assert.ok(Math.abs(result.time - time) < 1e-6, `${detail}: time ${result.time}, expected ${time}`);
}
const tests = [];
function test(name, work) { tests.push({name, work}); }

test('ordinary precomps and footage are shot candidates', () => {
  const {A, B, C} = sequence();
  for (const l of [A, B, C]) assert.equal(cuts.isShot(l), true);
});

test('selected B pins A→B, although later footage cuts exist inside the search radius', () => {
  const {c, A, B} = sequence();
  expectCut(cuts.findCut(c, 2, {selected:[B.id]}), A, B, 2);
});

test('a full-span opaque footage overlay cannot hide selected A→B', () => {
  const {c, A, B, C, D} = sequence();
  const overlay = new AVLayer('Overlay footage', 0, 8);
  c.arrange([overlay, A, B, C, D]);
  expectCut(cuts.findCut(c, 2, {selected:[B.id]}), A, B, 2);
});

test('an alpha/transparent precomp spanning A/B cannot redirect the cut to C/D', () => {
  const {c, A, B, C, D} = sequence();
  // Source alpha is not exposed as layer opacity; this mirrors the masking bug.
  const overlay = new AVLayer('Transparent overlay precomp', 0, 5, {precomp:true, opacity:100});
  c.arrange([overlay, A, B, C, D]);
  expectCut(cuts.findCut(c, 2, {selected:[B.id]}), A, B, 2);
});

test('adjustment, text, shape and solid overlays do not displace the selected shot', () => {
  const {c, A, B, C, D} = sequence();
  c.arrange([
    new AVLayer('Adjustment', 0, 8, {adjustmentLayer:true, solid:true}),
    new TextLayer('Title', 0, 8), new ShapeLayer('Shape', 0, 8),
    new AVLayer('Solid', 0, 8, {solid:true}), A, B, C, D
  ]);
  expectCut(cuts.findCut(c, 2, {selected:[B.id]}), A, B, 2);
});

test('explicit A+B pair ignores a competing foreground X→Y cut at the same frame', () => {
  const {c, A, B, C, D} = sequence();
  const X = new AVLayer('X foreground', 0, 2);
  const Y = new AVLayer('Y foreground', 2, 4);
  c.arrange([X, Y, A, B, C, D]);
  expectCut(cuts.findCut(c, 2, {selected:[A.id, B.id]}), A, B, 2);
});

test('selection order B,A has the same chronological A→B result', () => {
  const {c, A, B} = sequence();
  expectCut(cuts.findCut(c, 2, {selected:[B.id, A.id]}), A, B, 2);
});

test('zero opacity at the edge does not erase an actual selected A→B splice', () => {
  const {c, A, B} = sequence();
  A.opacity = time => time > 1.8 ? 0 : 100;
  B.opacity = time => time < 2.2 ? 0 : 100;
  expectCut(cuts.findCut(c, 2, {selected:[B.id]}), A, B, 2);
});

test('incidental DOVE_ user comments on real precomps are not plugin metadata', () => {
  const {c, A, B} = sequence();
  A.comment = 'DOVE_notes: manually precomposed clip';
  B.comment = 'DOVE_client_revision';
  assert.equal(cuts.isShot(A), true);
  assert.equal(cuts.isShot(B), true);
  expectCut(cuts.findCut(c, 2, {selected:[B.id]}), A, B, 2);
});

function markBridge(layer, sourceId = layer.source.id) {
  layer.comment = 'DOVE_BRIDGE_V1|' + JSON.stringify({
    version:1, kind:'bridge', params:{}, assets:{lens:sourceId}
  });
  return layer;
}

test('genuine bridge metadata matching its source excludes only the generated host', () => {
  const {c, A, B, C, D} = sequence();
  const generated = markBridge(new AVLayer('Generated bridge', 1, 3, {precomp:true}));
  c.arrange([generated, A, B, C, D]);
  assert.equal(cuts.isShot(generated), false);
  c.selectedLayers = [B, generated];
  assert.deepEqual(Array.from(cuts.selection(c)), [B.id]);
  expectCut(cuts.findCut(c, 2, {selected:cuts.selection(c)}), A, B, 2);
});

test('inherited bridge metadata for a different source does not exclude a real precomp', () => {
  const {c, A, B} = sequence();
  markBridge(A, A.source.id + 99999);
  markBridge(B, B.source.id + 99999);
  assert.equal(cuts.isShot(A), true);
  assert.equal(cuts.isShot(B), true);
  c.selectedLayers = [B];
  assert.deepEqual(Array.from(cuts.selection(c)), [B.id]);
  expectCut(cuts.findCut(c, 2, {selected:cuts.selection(c)}), A, B, 2);
});

test('genuine Roto base and reveal metadata are excluded using their actual source IDs', () => {
  const base = new AVLayer('Roto base', 1, 3, {precomp:true});
  const reveal = new AVLayer('Roto reveal', 1, 3, {precomp:true});
  base.comment = 'DOVE_ROTO_V1|' + JSON.stringify({version:1, kind:'roto', role:'base', assets:{shotA:base.source.id}});
  reveal.comment = 'DOVE_ROTO_V1|' + JSON.stringify({version:1, kind:'roto', role:'reveal', params:{}, assets:{mix:reveal.source.id}});
  assert.equal(cuts.isShot(base), false);
  assert.equal(cuts.isShot(reveal), false);
});

test('malformed plugin-looking comment is not sufficient to exclude a source shot', () => {
  const {c, A, B} = sequence();
  B.comment = 'DOVE_BRIDGE_V1|not valid metadata';
  assert.equal(cuts.isShot(B), true);
  expectCut(cuts.findCut(c, 2, {selected:[B.id]}), A, B, 2);
});

test('selected B with selected adjustment, title, shape and generated host retains only B', () => {
  const {c, A, B, C, D} = sequence();
  const adjustment = new AVLayer('Adjustment', 0, 8, {adjustmentLayer:true, solid:true});
  const title = new TextLayer('Title', 0, 8), shape = new ShapeLayer('Shape', 0, 8);
  const generated = markBridge(new AVLayer('Generated bridge', 1, 3, {precomp:true}));
  c.arrange([adjustment, title, shape, generated, A, B, C, D]);
  c.selectedLayers = [adjustment, title, B, shape, generated];
  assert.deepEqual(Array.from(cuts.selection(c)), [B.id]);
  expectCut(cuts.findCut(c, 2, {selected:cuts.selection(c)}), A, B, 2);
});

test('overlapping A/B with B above A cuts when B begins, ignoring unrelated upper overlays', () => {
  const c = new CompItem();
  const A = new AVLayer('A', 0, 4, {precomp:true}), B = new AVLayer('B', 2, 6, {precomp:true});
  c.arrange([new AVLayer('Overlay', 0, 8), B, A]);
  expectCut(cuts.findCut(c, 2, {selected:[B.id]}), A, B, 2);
  expectCut(cuts.findCut(c, 2, {selected:[A.id, B.id]}), A, B, 2);
});

test('selected overlapping A/B with A above B still cuts at B in-point; the covering clip is named, never refused', () => {
  const c = new CompItem();
  const A = new AVLayer('A', 0, 4, {precomp:true}), B = new AVLayer('B', 2, 6, {precomp:true});
  c.arrange([new AVLayer('Overlay', 0, 8), A, B]);
  expectCut(cuts.findCut(c, 4, {selected:[A.id, B.id]}), A, B, 2, 'explicit pair');
  expectCut(cuts.findCut(c, 4, {selected:[B.id]}), A, B, 2, 'single selection names the clip nearest B, not the overlay');
});

test('selected overlapping A/B with equal starts is ambiguous instead of inventing an incoming edit', () => {
  const c = new CompItem();
  const A = new AVLayer('A', 0, 4, {precomp:true}), B = new AVLayer('B', 0, 6, {precomp:true});
  c.arrange([A, B]);
  assert.equal(cuts.locateCut(c, 4, {selected:[A.id, B.id]}).code, 'AMBIGUOUS');
});

test('unselected continuous full-span overlay does not suppress a unique hard cut', () => {
  const {c, A, B, C, D} = sequence();
  c.arrange([new AVLayer('Full span overlay', 0, 8, {precomp:true}), A, B, C, D]);
  expectCut(cuts.findCut(c, 2, {selected:[]}), A, B, 2);
});

test('two simultaneous unselected hard-cut pairs are ambiguous, never silently guessed', () => {
  const {c, A, B, C, D} = sequence();
  c.arrange([new AVLayer('X', 0, 2), new AVLayer('Y', 2, 4), A, B, C, D]);
  assert.equal(cuts.findCut(c, 2, {selected:[], radius:0.2}), null);
});

test('a disabled selected shot is rejected without falling through to an unrelated cut', () => {
  const {c, B} = sequence();
  B.enabled = false;
  assert.equal(cuts.findCut(c, 6, {selected:[B.id]}), null);
});

test('missing selected layer IDs cannot turn into automatic C→D selection', () => {
  const {c} = sequence();
  assert.equal(cuts.findCut(c, 6, {selected:[987654321]}), null);
});

test('selected A+B resolves at B in-point even when C→D is under the playhead', () => {
  const {c, A, B} = sequence();
  expectCut(cuts.findCut(c, 6, {selected:[A.id, B.id], radius:2.5}), A, B, 2);
});

test('one selected shot far from the playhead resolves A→B and cannot fall back to C→D', () => {
  const {c, A, B} = sequence();
  expectCut(cuts.findCut(c, 6, {selected:[B.id], radius:0.5}), A, B, 2);
});

test('an explicit pair with a one-frame gap still cuts at B in-point; the gap frame is the composition picture', () => {
  const {c, A, B} = sequence();
  B.inPoint = 2 + c.frameDuration;
  expectCut(cuts.findCut(c, 2, {selected:[A.id, B.id]}), A, B, 2 + c.frameDuration, 'explicit pair keeps A');
  const single = cuts.locateCut(c, 2, {selected:[B.id]});
  assert.ok(single.cut, single.reason);
  assert.equal(single.cut.bId, B.id);
  assert.equal(single.cut.aId, null, 'nothing spans the gap frame');
  assert.equal(single.cut.aName, BEFORE);
  assert.ok(Math.abs(single.cut.time - (2 + c.frameDuration)) < 1e-9);
});

test('exact 29.97fps adjacent boundaries survive floating-point frame representation', () => {
  const c = new CompItem('Fractional frame rate', 5, 30000 / 1001);
  const time = c.frameDuration * 60;
  const A = new AVLayer('A', 0, time, {precomp:true});
  const B = new AVLayer('B', time, 5, {precomp:true});
  c.arrange([B, A]);
  expectCut(cuts.findCut(c, time, {selected:[B.id], radius:0.01}), A, B, time);
});

test('an explicit radius of zero limits automatic search but never overrides selected B', () => {
  const {c, A, B} = sequence();
  expectCut(cuts.findCut(c, 2, {selected:[B.id], radius:0}), A, B, 2);
  expectCut(cuts.findCut(c, 2.01, {selected:[B.id], radius:0}), A, B, 2);
  assert.equal(cuts.findCut(c, 2.01, {selected:[], radius:0}), null);
});

test('selection collection keeps disabled source shots but ignores selected adjustment layers', () => {
  const {c, B} = sequence();
  B.enabled = false;
  const adjust = new AVLayer('Adjustment', 0, 8, {adjustmentLayer:true, solid:true});
  c.selectedLayers = [B, adjust];
  assert.equal(typeof cuts.selection, 'function');
  assert.deepEqual(Array.from(cuts.selection(c)), [B.id]);
});

test('new complete-output bridge and Roto hosts are excluded only on matching source identity', () => {
  const {c, A, B, C, D} = sequence();
  for (const kind of ['bridge', 'roto']) {
    const output = new AVLayer(kind + ' complete output', 1, 3, {precomp:true});
    const prefix = kind === 'bridge' ? 'DOVE_BRIDGE_V1|' : 'DOVE_ROTO_V1|';
    const meta = {version:1, kind, role:'reveal', params:{}, assets:{output:output.source.id, lens:1, mix:2}};
    output.comment = prefix + JSON.stringify(meta);
    c.arrange([output, A, B, C, D]); c.selectedLayers = [B, output];
    assert.equal(cuts.isShot(output), false);
    assert.deepEqual(Array.from(cuts.selection(c)), [B.id]);
    expectCut(cuts.findCut(c, 6, {selected:cuts.selection(c)}), A, B, 2);
    meta.assets.output = 999999; output.comment = prefix + JSON.stringify(meta);
    assert.equal(cuts.isShot(output), true, 'inherited metadata must not hide a user precomp');
  }
});

test('selecting only a non-video layer is an explicit failure, never automatic C/D', () => {
  for (const type of ['shape','title','adjustment','solid','null','audio','clear']) {
    const {c, A, B, C, D} = sequence();
    let layer;
    if(type === 'shape') layer = new ShapeLayer('Shape', 0, 8);
    else if(type === 'title') layer = new TextLayer('Title', 0, 8);
    else layer = new AVLayer(type, 0, 8, {solid:type !== 'audio', adjustmentLayer:type==='adjustment', nullLayer:type==='null', hasVideo:type!=='audio'});
    if(type==='clear') layer.comment='DOVE_CLEAR_V1|' + JSON.stringify({version:1,host:123});
    c.arrange([layer,A,B,C,D]);c.selectedLayers=[layer];
    const resolved = cuts.locateCut(c,6,{selected:cuts.selection(c)});
    assert.equal(resolved.cut,null,type);assert.equal(resolved.code,'SELECTION',type);
  }
});

test('selected guide, disabled, track-matte and audio sources retain explicit invalid IDs', () => {
  for(const option of [{guideLayer:true},{enabled:false},{isTrackMatte:true},{hasVideo:false},{solid:true}]) {
    const {c,A,B,C,D}=sequence(),bad=new AVLayer('invalid B',2,4,option);
    c.arrange([A,bad,C,D]);c.selectedLayers=[bad];
    assert.deepEqual(Array.from(cuts.selection(c)),[bad.id]);
    assert.equal(cuts.locateCut(c,6,{selected:cuts.selection(c)}).code,'SELECTION');
  }
});

test('solo: a soloed-out selected B is refused; a soloed B alone resolves with no named A; a soloed A is named', () => {
  const {c,A,B,C,D}=sequence(); C.solo=true;D.solo=true;
  assert.equal(cuts.locateCut(c,6,{selected:[B.id]}).code,'SOLO');
  C.solo=false;D.solo=false;B.solo=true;
  const alone = cuts.locateCut(c,6,{selected:[B.id]});
  assert.ok(alone.cut, alone.reason);
  assert.equal(alone.cut.bId, B.id); assert.equal(alone.cut.aId, null); assert.equal(alone.cut.aName, BEFORE); assert.equal(alone.cut.time, 2);
  A.solo=true;
  expectCut(cuts.findCut(c,6,{selected:[B.id]}),A,B,2);
});

test('a soloed non-video overlay suppresses automatic source detection', () => {
  const {c,A,B,C,D}=sequence(),shape=new ShapeLayer('Solo title',0,8);shape.solo=true;
  c.arrange([shape,A,B,C,D]);
  assert.equal(cuts.findCut(c,6,{selected:[]}),null);
  assert.equal(cuts.locateCut(c,6,{selected:[B.id]}).code,'SOLO');
});

test('single selected B always chooses its incoming edit even at B outgoing edge', () => {
  const {c,A,B}=sequence();
  for(const at of [0,2,3.5,4,6,7.99]) expectCut(cuts.findCut(c,at,{selected:[B.id]}),A,B,2);
});

test('selecting first shot cannot silently become A/B outgoing edit', () => {
  const {c,A}=sequence();
  assert.equal(cuts.locateCut(c,6,{selected:[A.id]}).code,'NO_CUT');
});

test('a selected shot whose aligned in-point reaches the end of the composition is refused', () => {
  const {c,A,B,C,D}=sequence();
  D.inPoint = 8 - c.frameDuration / 10;
  assert.equal(cuts.locateCut(c,6,{selected:[D.id]}).code,'NO_CUT');
  expectCut(cuts.findCut(c,6,{selected:[C.id]}),B,C,4,'the earlier cut is unaffected');
});

test('duplicate selected IDs are one selection but more than two unique shots fail', () => {
  const {c,A,B,C}=sequence();
  expectCut(cuts.findCut(c,6,{selected:[B.id,B.id]}),A,B,2);
  assert.equal(cuts.locateCut(c,6,{selected:[A.id,B.id,C.id]}).code,'SELECTION');
});

test('a sub-frame B in-point is aligned to the frame grid, never refused as a gap', () => {
  const {c,A,B}=sequence();B.inPoint+=c.frameDuration/10;
  expectCut(cuts.findCut(c,6,{selected:[A.id,B.id]}),A,B,2);
  expectCut(cuts.findCut(c,6,{selected:[B.id]}),A,B,2);
});

test('latest preceding local clip wins over a longer background ending at the same boundary', () => {
  const {c,A,B,C,D}=sequence();A.inPoint=1;
  const background=new AVLayer('Background video',0,2);c.arrange([background,B,A,C,D]);
  expectCut(cuts.findCut(c,6,{selected:[B.id]}),A,B,2);
});

test('equal plausible preceding clips no longer block: B in-point decides, the clip nearest B in the stack names A, an explicit pair is honoured', () => {
  const {c,A,B,C,D}=sequence();const X=new AVLayer('Other A',0,2);
  c.arrange([X,A,B,C,D]);
  expectCut(cuts.findCut(c,6,{selected:[B.id]}),A,B,2,'single selection');
  expectCut(cuts.findCut(c,6,{selected:[X.id,B.id]}),X,B,2,'explicit pair');
});

test('comp display-start offset and source startTime do not move timeline cut', () => {
  const {c,A,B}=sequence();c.displayStartTime=3600;A.startTime=-20;B.startTime=-10;
  expectCut(cuts.findCut(c,6,{selected:[B.id]}),A,B,2);
});

// ---------- the stepped edit of the test project ----------
test('stepped edit: each selected layer cuts at its own in-point, named by the clip beneath; the bottom layer is refused', () => {
  const {c, L1, L2, L3, L4} = stepped();
  expectCut(cuts.findCut(c, c.time, {selected:[L1.id]}), L2, L1, 4.5, 'layer 1');
  expectCut(cuts.findCut(c, c.time, {selected:[L2.id]}), L3, L2, 3.7, 'layer 2');
  expectCut(cuts.findCut(c, c.time, {selected:[L3.id]}), L4, L3, 1.9, 'layer 3');
  const bottom = cuts.locateCut(c, c.time, {selected:[L4.id]});
  assert.equal(bottom.cut, null); assert.equal(bottom.code, 'NO_CUT');
});

test('stepped edit: the playhead position never changes a selected layer\'s cut', () => {
  const {c, L1, L2, L3} = stepped();
  for (const at of [0, 1.9, 3.7, 4.367, 4.5, 20, 35.1]) {
    expectCut(cuts.findCut(c, at, {selected:[L2.id]}), L3, L2, 3.7, 'playhead ' + at);
    expectCut(cuts.findCut(c, at, {selected:[L1.id]}), L2, L1, 4.5, 'playhead ' + at);
  }
});

test('stepped edit with an adjustment layer, a shape and a title above and a solid below keeps the same cuts', () => {
  const {c, L1, L2, L3, L4} = stepped();
  c.arrange([new AVLayer('调整层', 0, 35.2, {adjustmentLayer:true, solid:true}), new ShapeLayer('形状', 0, 35.2), new TextLayer('字幕', 0, 35.2),
    L1, L2, L3, L4, new AVLayer('纯色底', 0, 35.2, {solid:true})]);
  expectCut(cuts.findCut(c, c.time, {selected:[L2.id]}), L3, L2, 3.7);
  expectCut(cuts.findCut(c, c.time, {selected:[L1.id]}), L2, L1, 4.5);
  expectCut(cuts.findCut(c, c.time, {selected:[L3.id]}), L4, L3, 1.9);
});

test('stepped edit: an explicit pair constrains the names but the cut stays at the later in-point', () => {
  const {c, L1, L2, L3, L4} = stepped();
  expectCut(cuts.findCut(c, c.time, {selected:[L4.id, L2.id]}), L4, L2, 3.7, 'pair 4+2');
  expectCut(cuts.findCut(c, c.time, {selected:[L1.id, L3.id]}), L3, L1, 4.5, 'pair 1+3 regardless of click order');
});

test('selected B resolves even when nothing before it counts as a shot: the picture before the cut is the composition', () => {
  const {c, L2, L3, L4} = stepped();
  L3.guideLayer = true; L4.hasVideo = false;
  const r = cuts.locateCut(c, c.time, {selected:[L2.id]});
  assert.ok(r.cut, r.reason);
  assert.equal(r.cut.bId, L2.id); assert.equal(r.cut.aId, null); assert.equal(r.cut.aName, BEFORE);
  assert.ok(Math.abs(r.cut.time - 3.7) < 1e-6);
});

test('a preceding clip stacked above B and running past B in-point does not refuse the cut', () => {
  const c = new CompItem('Main', 12, 25);
  const A = new AVLayer('A above', 0, 12, {precomp:true}), B = new AVLayer('B below', 3, 12);
  c.arrange([A, B]);
  expectCut(cuts.findCut(c, 3, {selected:[B.id]}), A, B, 3, 'single');
  expectCut(cuts.findCut(c, 9, {selected:[A.id, B.id]}), A, B, 3, 'pair');
});

test('a one-frame gap before B names the layer still visible underneath, and never refuses', () => {
  const {c, A, B, C, D} = sequence();
  B.inPoint = 2 + c.frameDuration;
  const background = new AVLayer('Background', 0, 8);
  c.arrange([A, B, C, D, background]);
  expectCut(cuts.findCut(c, 2, {selected:[B.id]}), background, B, 2 + c.frameDuration);
});

test('stepped edit with the out-points read on the real machine (upper layers run past the composition end) gives the same cuts', () => {
  const {c, L1, L2, L3, L4} = stepped();
  L1.outPoint = 39.7; L2.outPoint = 38.9; L3.outPoint = 37.1;
  expectCut(cuts.findCut(c, c.time, {selected:[L1.id]}), L2, L1, 4.5, 'layer 1');
  expectCut(cuts.findCut(c, c.time, {selected:[L2.id]}), L3, L2, 3.7, 'layer 2');
  expectCut(cuts.findCut(c, c.time, {selected:[L3.id]}), L4, L3, 1.9, 'layer 3');
  assert.equal(cuts.locateCut(c, c.time, {selected:[L4.id]}).code, 'NO_CUT');
});

test('no selection in the stepped edit with real out-points names the clip seen last before the cut, not the long background', () => {
  const {c, L1, L2, L3} = stepped();
  L1.outPoint = 39.7; L2.outPoint = 38.9; L3.outPoint = 37.1;
  expectCut(cuts.findCut(c, 4.367, {selected:[]}), L2, L1, 4.5, 'playhead near 4.5');
  expectCut(cuts.findCut(c, 3.6, {selected:[]}), L3, L2, 3.7, 'playhead near 3.7');
});

// Use host.status to verify the product integration does not discard a rejected
// selected shot before calling findCut. The real request signature is computed;
// no source patching or signature bypass is performed by this harness.
function host(comp, {action = 'status', calls = {}, request = {}, bridge = {}} = {}) {
  const version = cuts.version;
  function attempted(key, value) { calls[key] = (calls[key] || 0) + 1; if (value) calls[key + 'Cut'] = value; }
  context.DoveBridge = {
    version, isBridge:() => false, metadata:() => null, repairGpu:() => 0, status:() => ({state:'ready'}),
    defaults:() => ({}),
    analyze:(_, cut) => { attempted('analyze', cut); return {params:{}, summary:{}}; },
    analysed:() => ({}),   // 2.8.1: the analysis kept with a new transition
    // 2.8.2: a card's first step decides its window (bridge.timing) and then renders it; reaching timing means the cut
    // the host resolved is the one creation would use
    struct:4, timing:(_, p, cut) => { attempted('bridgeCreate', cut); throw Error('MOCK_CREATION_REACHED'); }
  };
  Object.assign(context.DoveBridge, bridge);
  context.DoveStack = {
    version, isFx:() => false, names:type => type, defaults:() => ({}), clean:(_, params) => params,
    create:(_, type, params, at) => { attempted('stackCreate', at.cut || at); throw Error('MOCK_CREATION_REACHED'); }
  };
  context.DoveRoto = {version, isRoto:() => false};
  context.DoveCapture = {version};
  context.DoveLive = {version, isLive:() => false};
  context.DoveAudio = {version};
  context.DoveCamera = {version, isCam:() => false};
  context.DoveKeyframes = {version};
  context.DoveJSON = JSON;
  context.app = {project:{activeItem:comp}, effects:[], version:'mock AE',
    beginUndoGroup(){ attempted('undo'); }, endUndoGroup(){}};
  vm.runInContext(fs.readFileSync(path.join(doveRoot, 'jsx/host.jsx'), 'utf8'), context, {filename:'host.jsx'});
  function fnv(value) {
    let n = 0x811c9dc5;
    for (let i = 0; i < value.length; i++) {
      n ^= value.charCodeAt(i);
      n = (n + (n << 1) + (n << 4) + (n << 7) + (n << 8) + (n << 24)) >>> 0;
    }
    return n.toString(16).padStart(8, '0');
  }
  const requestId = 'cut-test-' + nextId++;
  const req = {action, requestId, sig:fnv('c10427ca:' + requestId + ':silk'), ...request};
  return JSON.parse(context.DoveCEP21.dispatch(encodeURIComponent(JSON.stringify(req))));
}

test('host status preserves selected B and reports A→B through a covering precomp', () => {
  const {c, A, B, C, D} = sequence();
  c.arrange([new AVLayer('Overlay', 0, 5, {precomp:true}), A, B, C, D]);
  c.selectedLayers = [B]; c.time = 2;
  const result = host(c);
  assert.equal(result.ok, true, result.error);
  assert.ok(result.data.cut, 'Host should expose the selected splice');
  assert.equal(result.data.cut.aName, A.name);
  assert.equal(result.data.cut.bName, B.name);
});

test('host re-anchors a selected Dove output to its B even when the stored A is no longer a usable shot', () => {
  const {c, A, B, C, D} = sequence();
  const output = markBridge(new AVLayer('德芙 · 智能衔接', 1.6, 2.4, {precomp:true}));
  c.arrange([output, A, B, C, D]); c.selectedLayers = [output]; c.time = 6;
  A.enabled = false;
  const bridge = {isBridge:l => l === output, metadata:l => l === output ? {aId:A.id, bId:B.id, cut:2, params:{}} : null};
  const status = host(c, {bridge});
  assert.equal(status.ok, true, status.error);
  assert.ok(status.data.cut, status.data.cutReason);
  assert.equal(status.data.cut.bName, B.name); assert.equal(status.data.cut.aName, BEFORE);
  assert.ok(Math.abs(status.data.cut.time - 2) < 1e-9);
  A.enabled = true;
  const again = host(c, {bridge});
  assert.equal(again.data.cut.aName, A.name, 'a usable stored A is still honoured');
});

test('host status does not silently remove disabled selected B and report C→D', () => {
  const {c, B} = sequence();
  B.enabled = false; c.selectedLayers = [B]; c.time = 6;
  const result = host(c);
  assert.equal(result.ok, true, result.error);
  assert.equal(result.data.cut, null);
});

test('host status and apply route the stepped edit to B in-point with the layer beneath as A', () => {
  const {c, L2, L3} = stepped(); c.selectedLayers = [L2];
  const status = host(c);
  assert.equal(status.ok, true, status.error);
  assert.ok(status.data.cut, status.data.cutReason);
  assert.equal(status.data.cut.aName, L3.name); assert.equal(status.data.cut.bName, L2.name);
  assert.ok(Math.abs(status.data.cut.time - 3.7) < 1e-6);
  const calls = {}, result = host(c, {action:'prepare', calls});
  assert.equal(result.error, 'MOCK_CREATION_REACHED');
  expectCut(calls.bridgeCreateCut, L3, L2, 3.7);
});

test('host passes a cut without a named A through status and creation', () => {
  const {c, L2, L3, L4} = stepped(); L3.guideLayer = true; L4.hasVideo = false; c.selectedLayers = [L2];
  const status = host(c);
  assert.equal(status.ok, true, status.error);
  assert.equal(status.data.cut.aName, BEFORE); assert.equal(status.data.cut.bName, L2.name);
  const calls = {}, result = host(c, {action:'prepare', calls});
  assert.equal(result.error, 'MOCK_CREATION_REACHED');
  assert.equal(calls.bridgeCreateCut.aId, null); assert.equal(calls.bridgeCreateCut.bId, L2.id);
});

for (const action of ['prepare', 'stack']) {
  test(`host ${action} rejects disabled selected B before any analysis, creation or undo`, () => {
    const {c, B} = sequence();
    B.enabled = false; c.selectedLayers = [B]; c.time = 6;
    const calls = {}, result = host(c, {action, calls, request:{fx:'blur'}});
    assert.equal(result.ok, false);
    assert.equal(result.code, 'SELECTION', result.error);
    assert.deepEqual(calls, {});
  });

  test(`host ${action} sends distant selected A+B to creation without modifying nearby C/D`, () => {
    const {c, A, B} = sequence();
    c.selectedLayers = [A, B]; c.time = 6;
    const calls = {}, result = host(c, {action, calls, request:{fx:'blur'}});
    assert.equal(result.error, 'MOCK_CREATION_REACHED');
    expectCut(calls[action === 'prepare' ? 'bridgeCreateCut' : 'stackCreateCut'], A, B, 2);
  });

  test(`host ${action} refuses ambiguous unselected cuts before creating any layer`, () => {
    const {c, A, B, C, D} = sequence();
    c.arrange([new AVLayer('X', 0, 2), new AVLayer('Y', 2, 4), A, B, C, D]);
    c.time = 2;
    const calls = {}, result = host(c, {action, calls, request:{fx:'blur'}});
    assert.equal(result.ok, false);
    assert.equal(result.code, 'AMBIGUOUS', result.error);
    assert.deepEqual(calls, {});
  });

  test(`host ${action} delivers the selected precomp A→B cut to creation through a full-span overlay`, () => {
    const {c, A, B, C, D} = sequence();
    c.arrange([new AVLayer('Overlay', 0, 8, {precomp:true}), A, B, C, D]);
    c.selectedLayers = [B]; c.time = 2;
    const calls = {}, result = host(c, {action, calls, request:{fx:'blur'}});
    // The creation spy deliberately stops here: this harness proves host routing,
    // not the AE-native render/create pipeline, which cannot run inside Node.
    assert.equal(result.error, 'MOCK_CREATION_REACHED');
    const key = action === 'prepare' ? 'bridgeCreate' : 'stackCreate';
    assert.equal(calls[key], 1);
    expectCut(calls[key + 'Cut'], A, B, 2);
  });
}

test('host stack preserves standalone overlays at the playhead inside one selected valid shot', () => {
  const c = new CompItem('Standalone overlay', 12);
  const A = new AVLayer('Long precomp', 0, 10, {precomp:true});
  c.arrange([A]); c.selectedLayers = [A]; c.time = 5;
  const calls = {}, result = host(c, {action:'stack', calls, request:{fx:'blur'}});
  assert.equal(result.error, 'MOCK_CREATION_REACHED');
  assert.equal(calls.stackCreate, 1);
  assert.equal(calls.stackCreateCut.time, 5);
  assert.equal(calls.stackCreateCut.cut, null);
});

test('host stack preserves standalone playhead placement when no shot is selected', () => {
  const c = new CompItem('Standalone overlay', 12);
  c.arrange([new AVLayer('Long precomp', 0, 10, {precomp:true})]); c.time = 5;
  const calls = {}, result = host(c, {action:'stack', calls, request:{fx:'blur'}});
  assert.equal(result.error, 'MOCK_CREATION_REACHED');
  assert.equal(calls.stackCreate, 1);
  assert.equal(calls.stackCreateCut.time, 5);
  assert.equal(calls.stackCreateCut.cut, null);
});

test('host stack cannot use standalone fallback outside the selected shot time span', () => {
  const c = new CompItem('Standalone overlay', 12);
  const A = new AVLayer('Short precomp', 0, 2, {precomp:true});
  c.arrange([A]); c.selectedLayers = [A]; c.time = 5;
  const calls = {}, result = host(c, {action:'stack', calls, request:{fx:'blur'}});
  assert.equal(result.ok, false);
  assert.equal(result.code, 'NO_CUT', result.error);
  assert.deepEqual(calls, {});
});

test('cut resolution does not mutate source layer timing, flags, order or selection', () => {
  const {c, A, B} = sequence();
  c.selectedLayers = [B];
  function state() {
    return JSON.stringify({layers:c._layers.map(l => ({
      id:l.id, index:l.index, name:l.name, inPoint:l.inPoint, outPoint:l.outPoint,
      startTime:l.startTime, enabled:l.enabled, opacity:l.opacity, comment:l.comment
    })), selected:c.selectedLayers.map(l => l.id), time:c.time});
  }
  const before = state();
  expectCut(cuts.findCut(c, 2, {selected:[B.id]}), A, B, 2);
  assert.equal(state(), before);
});

let failures = 0;
for (const {name, work} of tests) {
  try { work(); console.log('PASS ' + name); }
  catch (error) { failures++; console.error('FAIL ' + name + '\n  ' + error.message.replace(/\n/g, '\n  ')); }
}
console.log(`\n${tests.length - failures}/${tests.length} tests passed (${doveRoot})`);
process.exitCode = failures ? 1 : 0;
