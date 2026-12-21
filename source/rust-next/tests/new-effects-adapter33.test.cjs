'use strict';
// 3.3 S5 (06 §S5): the adapter — the 3.x continuous writers on the live engine's pictures. Through the real host (jsx/host.jsx,
// live.jsx, adapter33.jsx and the three writers over tests/ae-mock.cjs): each of the eleven cards builds a live instance that
// carries the effect comp (<stamp>_FX) in its OUT comp, fed by input comps made of the instance's own pictures, driven by a proxy
// Dove Control / E that follows the OUT comp's M (主强度) — or its progress E for the crossing cards; the pair cards need a cut; a
// 丝滑 instance feeds the window's frames as one footage; an update of a writer parameter rebuilds the effect comp; remove leaves
// nothing; a refresh keeps the card; a writer failure rolls the whole build back; hello lists the cards. No AE process.
const test = require('node:test'), assert = require('node:assert/strict');
const {edit} = require('./host-harness.cjs');

const NAMES = {timeslice:'时间切片', datamosh:'数据错帧', lumasplit:'亮度分裂', pixelstretch:'像素拉伸', whip:'快门甩镜', zoom:'指数穿越', cardflip:'卡片翻转', gradientwipe:'渐变擦除', cells:'细胞融合', fracture:'碎裂飞散', weather:'风化消散'};
const PARAMS = {timeslice:{count:8, frames:3, axis:0}, datamosh:{count:8, frames:3, seed:7, rate:3, axis:0}, lumasplit:{distance:45, angle:0, threshold:50, softness:15}, pixelstretch:{centerX:50, centerY:50, axis:0, band:3, stretch:60},
  whip:{shift:60, angle:0}, zoom:{zoom:50}, cardflip:{turn:180}, gradientwipe:{guideMode:0, wipeAngle:0, softness:12}, cells:{seed:7, radius:35}, fracture:{count:24, shift:35, seed:7}, weather:{size:60, shift:35, angle:0, seed:7}};
const PAIR = {cardflip:1, gradientwipe:1, cells:1}, CROSSING = {cardflip:1, cells:1};
// what the writer leaves in the folder (a comp name fragment, as native-*.jsx names its sub-comps) and on the output
const MARKS = {timeslice:'partitioned source times', datamosh:'seeded source time reordering', lumasplit:'luminance split', pixelstretch:'pixel stripe stretch', whip:null, zoom:null, cardflip:'two-sided card', gradientwipe:'artistic gradientwipe', cells:'cell density field', fracture:'color crop 0', weather:'color crop 0'};
const ORDER = ['timeslice', 'datamosh', 'lumasplit', 'pixelstretch', 'whip', 'zoom', 'cardflip', 'gradientwipe', 'cells', 'fracture', 'weather'];

function fixture() {
  const d = edit();
  for (const f of ['../js/particle-layout32.js', 'native-extra33.jsx', 'native-style32.jsx', 'native-particles.jsx', 'adapter33.jsx']) d.load(f);
  d.context.AutoOrientType = {NO_AUTO_ORIENT:'NO_AUTO_ORIENT'};   // the card flip's camera (jsx/camera.jsx's tests do the same)
  d.select();
  return d;
}
// a card as the panel plays it (prepare → frames → the panel's small stills → build), the adapter named on both requests
function card(d, type, extra = {}) {
  const req = {compId:d.c.id, atCti:true, frames:12, scope:'full', stack:true, preset:{id:type, name:NAMES[type]}, params:Object.assign({}, PARAMS[type]), pair:!!PAIR[type], adapter:type, ...extra};
  const p = d.dispatch('prepare', req);
  if (!p.ok) return p;
  d.flushFrames(); d.panelStills(p.data.data.job, {depth:false});
  const b = d.dispatch('build', {job:p.data.data.job.id, compId:d.c.id, params:req.params, preset:req.preset, adapter:req.adapter, data:require('./smooth-fixture.cjs').forCapture(d,p.data.data.job)});
  if (b.ok) b.prepared = p.data.data;
  return b;
}
const layerOf = (d, id) => d.c._layers.find(l => l.id === id);
const meta = (d, id) => d.g.DoveBridge.metadata(layerOf(d, id));
const item = (d, id) => d.project.itemByID(id);
const named = (comp, name) => { for (let i = 1; i <= comp.numLayers; i++) if (comp.layer(i).name === name) return comp.layer(i); return null; };
const effectNamed = (l, name) => { const fx = l.property('ADBE Effect Parade'); for (const p of fx.children || []) if (p.name === name) return p; return null; };
const stampItems = (d, stamp) => d.items.filter(i => String(i.name).indexOf(stamp) === 0);

test('hello lists the eleven cards with their defs, pair and crossing flags, in 06 §S5\'s order', () => {
  const d = fixture(), h = d.dispatch('hello', {});
  assert.equal(h.ok, true, h.error);
  const a = h.data.adapters;
  assert.deepEqual(a.order, ORDER);
  for (const t of ORDER) { const x = a.types[t]; assert.equal(x.name, NAMES[t], t); assert.ok(x.defs.length > 0, t); assert.equal(x.pair, !!PAIR[t], t); assert.equal(x.crossing, !!CROSSING[t], t); assert.ok(!x.defs.some(def => def[0] === 'amount'), t + ': 主强度 is M, not a writer slider'); }
  assert.equal(a.types.fracture.status, 'experimental'); assert.equal(a.types.cells.status, 'prototype'); assert.equal(a.types.whip.status, '');
  assert.deepEqual(a.types.whip.defaults, {shift:60, angle:0}); assert.deepEqual(a.types.gradientwipe.defs.map(x => x[0]).sort(), ['guideMode', 'softness', 'wipeAngle']);
});

test('each card at the cut: a live instance with the effect comp in its OUT under 后期, fed by its own stills, the proxy following the OUT comp\'s M (or E for a crossing card)', () => {
  for (const type of ORDER) {
    const d = fixture(); d.c.time = 2;
    const r = card(d, type);
    assert.equal(r.ok, true, type + ': ' + r.error);
    assert.equal(r.data.engine, 'live', type); assert.equal(r.data.preset, type, type); assert.equal(r.data.adapter.type, type, type); assert.equal(r.data.adapter.name, NAMES[type], type);
    for (const k of Object.keys(PARAMS[type])) assert.equal(r.data.params[k], PARAMS[type][k], type + ' ' + k + ' rides with the live params');
    const m = meta(d, r.data.targetId), a = m.adapter.assets, stamp = m.assets.stamp;
    assert.equal(m.adapter.picture, 'stills', type);
    const fx = item(d, a.fx); assert.ok(fx instanceof d.CompItem, type + ': the effect comp'); assert.equal(fx.name, stamp + '_FX', type);
    assert.ok(m.assets.extra.includes(a.fx), type + ': the effect comp is an extra asset of the instance');
    for (const id of a.owned) assert.ok(m.assets.extra.includes(id), type + ': what the writer owned is an extra asset too');
    if (PAIR[type]) { assert.ok(item(d, a.a) && item(d, a.b) && !a.s, type + ': the two sides'); assert.equal(item(d, a.a).name, stamp + '_FX_A'); assert.equal(named(item(d, a.a), 'A').outPoint, d.c.duration, type + ': A held over the whole comp'); assert.equal(named(item(d, a.b), 'B').inPoint, 0, type + ': B held over the whole comp'); }
    else { assert.ok(item(d, a.s) && !a.a && !a.b, type + ': the straight cut'); const s = item(d, a.s); assert.equal(s.name, stamp + '_FX_S'); assert.equal(named(s, 'A').outPoint, 2, type + ': A until the cut'); assert.equal(named(s, 'B').inPoint, 2, type + ': B from the cut'); }
    // the effect layer sits in OUT right under 后期 (the post glows and the shake still apply) and above the live stack
    const out = item(d, m.assets.output), fxLayer = named(out, '德芙 · 特效'), post = named(out, 'Dove · 后期');
    assert.ok(fxLayer && fxLayer.source && fxLayer.source.id === a.fx, type + ': the effect layer shows the effect comp'); assert.equal(fxLayer.index, post.index + 1, type + ': right under 后期');
    // the proxy inside the effect comp follows the OUT comp's control by name
    const ctl = named(fx, 'Dove Control'); assert.ok(ctl, type + ': the proxy'); const e = effectNamed(ctl, 'E'); assert.ok(e, type);
    const expr = String(e.property(1).expression);
    assert.ok(expr.indexOf('comp("' + stamp + '_OUT").layer("Dove Control").effect(' + (CROSSING[type] ? '"E"' : '"M"') + ')(1)') >= 0, type + ': ' + expr);
    if (MARKS[type]) assert.ok(m.assets.extra.some(id => item(d, id) && String(item(d, id).name).indexOf(MARKS[type]) >= 0), type + ': the writer\'s comp ' + MARKS[type]);
    assert.equal(stampItems(d, stamp).filter(i => /_FX(_S|_A|_B)?$/.test(i.name)).length, PAIR[type] ? 3 : 2, type + ': inputs + effect comp under the stamp');
    assert.equal(d.c._layers.filter(l => d.g.DoveLive.isLive(l)).length, 1, type + ': one transition');
  }
});

test('whip and zoom (ported from native.jsx) write the RepeTile margin and the transform the strength drives; a writer parameter reads from the proxy', () => {
  const d = fixture(); d.c.time = 2;
  const r = card(d, 'whip'); assert.equal(r.ok, true, r.error);
  const m = meta(d, r.data.targetId), fx = item(d, m.adapter.assets.fx), l = named(fx, 'Dove Continuous 快门甩镜');
  assert.ok(l, 'the stream layer'); assert.equal(l.source.id, m.adapter.assets.s);
  const edges = effectNamed(l, 'Dove Edges'), motion = effectNamed(l, 'Dove Motion');
  assert.ok(edges && motion); assert.ok(edges.property('CC RepeTile-0001').value >= 8, 'a margin wide enough for the swing');
  const pos = String(motion.property('ADBE Geometry2-0002').expression);
  assert.ok(pos.indexOf('comp("' + m.assets.stamp + '_FX").layer("Dove Control").effect("E")(1)/100') >= 0, pos); assert.ok(/Math\.sin\(2\*Math\.PI\*u\)/.test(pos));
  const z = card(fixture2(), 'zoom'); assert.equal(z.ok, true, z.error);
  function fixture2() { const e = fixture(); e.c.time = 2; return e; }
});

test('a pair card needs a cut inside the window: PAIR_NEEDS_CUT, nothing rendered; a single-stream card goes on without one', () => {
  const d = fixture(); d.c.time = 1;   // inside shot A, no cut within 12 frames
  for (const type of ['cardflip', 'gradientwipe', 'cells']) { const r = card(d, type); assert.equal(r.ok, false, type); assert.equal(r.code, 'PAIR_NEEDS_CUT', type); }
  assert.equal(d.disk.pending.length, 0, 'no frames asked');
  const w = card(d, 'whip'); assert.equal(w.ok, true, w.error); assert.equal(meta(d, w.data.targetId).adapter.type, 'whip');
});

test('a 丝滑 instance feeds the window\'s frames as one footage: the straight stream, or the two held sides, time-remapped', () => {
  const d = fixture(); d.c.time = 2;
  const r = card(d, 'timeslice', {picture:'sequence'}); assert.equal(r.ok, true, r.error);
  const m = meta(d, r.data.targetId), a = m.adapter.assets, stamp = m.assets.stamp;
  assert.equal(m.picture, 'sequence'); assert.equal(m.adapter.picture, 'sequence');
  const seq = item(d, a.seq); assert.ok(seq instanceof d.FootageItem, 'the window footage'); assert.equal(seq.name, stamp + '_FX_SEQ'); assert.equal(m.assets.seq, a.seq);
  const s = named(item(d, a.s), 'S'); assert.ok(s && s.timeRemapEnabled, 'the straight stream is remapped'); assert.ok(/Math\.max\(0,Math\.min\(/.test(String(s.property('ADBE Time Remapping').expression)));
  const p = card(d, 'cardflip', {picture:'sequence'}); assert.equal(p.ok, true, p.error);
  const pm = meta(d, p.data.targetId), A = named(item(d, pm.adapter.assets.a), 'A'), B = named(item(d, pm.adapter.assets.b), 'B');
  assert.ok(/Math\.min\(time,/.test(String(A.property('ADBE Time Remapping').expression)), 'A holds the frame before the cut from the cut on');
  assert.ok(/Math\.max\(time,/.test(String(B.property('ADBE Time Remapping').expression)), 'B holds the cut frame before it');
});

test('an update of a writer parameter rebuilds the effect comp (the old one gone, the live params untouched); a live parameter leaves it alone', () => {
  const d = fixture(); d.c.time = 2;
  const r = card(d, 'whip'); assert.equal(r.ok, true, r.error);
  const id = r.data.targetId, m0 = meta(d, id), fx0 = m0.adapter.assets.fx, out = item(d, m0.assets.output), master0 = r.data.params.master;
  const u = d.dispatch('update', {targetId:id, compId:d.c.id, params:{shift:20}}); assert.equal(u.ok, true, u.error);
  assert.equal(u.data.params.shift, 20); assert.equal(u.data.params.master, master0, 'the live params stay');
  const m1 = meta(d, id); assert.equal(m1.adapter.params.shift, 20); assert.notEqual(m1.adapter.assets.fx, fx0, 'a new effect comp'); assert.equal(item(d, fx0), undefined, 'the old one is gone');
  assert.ok(!m1.assets.extra.includes(fx0) && m1.assets.extra.includes(m1.adapter.assets.fx), 'the extra assets follow');
  assert.equal(named(out, '德芙 · 特效').source.id, m1.adapter.assets.fx, 'the effect layer shows the new comp'); assert.equal(m1.adapter.assets.s, m0.adapter.assets.s, 'the inputs are kept');
  const l = named(item(d, m1.adapter.assets.fx), 'Dove Continuous 快门甩镜'); assert.ok(l && effectNamed(l, 'Dove Edges'), 'the new effect comp is written');
  const v = d.dispatch('update', {targetId:id, compId:d.c.id, params:{bloom:40}}); assert.equal(v.ok, true, v.error);
  assert.equal(meta(d, id).adapter.assets.fx, m1.adapter.assets.fx, 'a live parameter does not rebuild the effect comp'); assert.equal(v.data.params.bloom, 40);
  const bad = d.dispatch('update', {targetId:id, compId:d.c.id, params:{shift:'x'}}); assert.equal(bad.ok, false); assert.equal(meta(d, id).adapter.assets.fx, m1.adapter.assets.fx, 'a refused parameter changes nothing');
});

test('remove takes the effect comp, the writer\'s comps, the inputs and the window footage with the instance', () => {
  const d = fixture(); d.c.time = 2;
  for (const [type, extra] of [['lumasplit', {}], ['cardflip', {picture:'sequence'}]]) {
    const r = card(d, type, extra); assert.equal(r.ok, true, type + ': ' + r.error);
    const m = meta(d, r.data.targetId), stamp = m.assets.stamp;
    assert.ok(stampItems(d, stamp).length >= 4, type);
    const x = d.dispatch('remove', {targetId:r.data.targetId, compId:d.c.id}); assert.equal(x.ok, true, x.error);
    assert.deepEqual(stampItems(d, stamp).map(i => i.name), [], type + ': nothing of the stamp is left'); assert.ok(!d.items.some(i => /luminance|two-sided card/.test(String(i.name))), type + ': the writer\'s comps are gone');
    assert.equal(d.c._layers.filter(l => d.g.DoveLive.isLive(l)).length, 0, type);
  }
});

test('a refresh keeps the card and its parameters (the new instance builds the effect comp again)', () => {
  const d = fixture(); d.c.time = 2;
  const r = card(d, 'pixelstretch'); assert.equal(r.ok, true, r.error);
  const id = r.data.targetId; assert.equal(d.dispatch('update', {targetId:id, compId:d.c.id, params:{stretch:80}}).ok, true);
  const f = d.refresh(id, d.c.id); assert.equal(f.ok, true, f.error);
  assert.equal(f.data.adapter.type, 'pixelstretch'); assert.equal(f.data.params.stretch, 80, 'the writer parameter survives the refresh');
  const m = meta(d, f.data.targetId); assert.ok(item(d, m.adapter.assets.fx), 'the new effect comp'); assert.equal(d.c._layers.filter(l => d.g.DoveLive.isLive(l)).length, 1);
  assert.equal(d.items.filter(i => /pixel stripe stretch/.test(String(i.name))).length, 1, 'one writer comp: the replaced instance\'s went with it');
});

test('a writer failure rolls the whole build back: no transition, no items, a plain known failure', () => {
  const d = fixture(); d.c.time = 2;
  const items = d.items.length, layers = d.c._layers.length;
  d.fail('effect', 'CC RepeTile');
  const r = card(d, 'whip'); assert.equal(r.ok, false); assert.match(r.error, /Injected unavailable effect/); assert.equal(r.unknownOutcome, false);
  assert.equal(d.c._layers.length, layers, 'no layer added'); assert.equal(d.items.length, items, 'nothing left in the project');
  d.fail('effect', null);
  const ok = card(d, 'whip'); assert.equal(ok.ok, true, ok.error);
});

test('an instance of a card reads back as a live transition carrying the adapter: read / select', () => {
  const d = fixture(); d.c.time = 2;
  const r = card(d, 'datamosh'); assert.equal(r.ok, true, r.error);
  const x = d.dispatch('read', {targetId:r.data.targetId, compId:d.c.id}); assert.equal(x.ok, true, x.error);
  assert.equal(x.data.adapter.type, 'datamosh'); assert.equal(x.data.params.count, 8); assert.equal(x.data.params.seed, 7); assert.equal(x.data.state, 'ready'); assert.deepEqual(x.data.adapter.defs.map(def => def[0]), ['count', 'frames', 'seed', 'rate', 'axis']);
});

test('the panel: a 特效 card sends its adapter with prepare and build; the bound instance renders the writer\'s groups, not the live look', async () => {
  const {panel} = require('./cep-harness.cjs');
  const p = panel({live:true, time:2, select:null}); await p.settle(); p.calls.length = 0;
  p.host.context.AutoOrientType = {NO_AUTO_ORIENT:'NO_AUTO_ORIENT'};   // the card flip's camera, as the camera tests define it
  const grid = p.document.getElementById('grid').children; assert.equal(grid.length, 41);
  p.card('whip').click(); await p.settle();
  assert.ok(p.window.DovePanelInfo().bound, p.document.getElementById('errorBar').textContent);
  const prep = p.calls.find(c => c.action === 'prepare'), build = p.calls.find(c => c.action === 'build');
  assert.equal(prep.payload.adapter, 'whip'); assert.equal(prep.payload.pair, false); assert.equal(build.payload.adapter, 'whip');
  const groups = p.document.getElementById('groups'), text = groups.textContent;
  assert.match(text, /快门甩镜/); assert.ok(groups.querySelector('[data-param="shift"]'), 'the writer\'s slider'); assert.ok(!/显露|物体匹配/.test(text), 'the live look is not shown'); assert.match(text, /主强度/);
  assert.match(p.document.getElementById('toast').textContent, /已添加 快门甩镜/);
  // Next: a flip still needs a cut and the blend over the edit now obeys master.
  p.calls.length = 0; p.card('cardflip').click(); await p.settle();
  assert.match(p.document.getElementById('toast').textContent, /已(添加|叠加|替换) 卡片翻转/, 'built: ' + p.document.getElementById('toast').textContent);
  assert.equal(p.calls.find(c => c.action === 'prepare').payload.pair, true);
  const t2 = p.document.getElementById('groups').textContent; assert.match(t2, /卡片翻转/); assert.match(t2,/主强度/); assert.ok(groups.querySelector('[data-param="master"]'));
});
