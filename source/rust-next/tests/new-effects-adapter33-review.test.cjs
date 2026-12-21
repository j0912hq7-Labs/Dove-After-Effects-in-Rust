'use strict';
// 3.3 S5, after review r1 (reports/S5-review-runtime-r1.md F1–F8; S5-review-patch-tests-r1.md §3's surviving mutants): what
// tests/new-effects-adapter33 did not pin — each case a mutant that survived or a defect the reviewers reproduced. The same fixture:
// the real host, live engine, adapter and the three writers over tests/ae-mock.cjs through tests/host-harness.cjs; the panel through
// tests/cep-harness.cjs. No AE process.
const test = require('node:test'), assert = require('node:assert/strict');
const {edit} = require('./host-harness.cjs');
const PARAMS = {whip:{shift:60, angle:0}, zoom:{zoom:50}, cardflip:{turn:180}, timeslice:{count:8, frames:3, axis:0}, datamosh:{count:8, frames:3, seed:7, rate:3, axis:0},
  lumasplit:{distance:45, angle:0, threshold:50, softness:15}, pixelstretch:{centerX:50, centerY:50, axis:0, band:3, stretch:60}, gradientwipe:{guideMode:0, wipeAngle:0, softness:12},
  cells:{seed:7, radius:35}, fracture:{count:24, shift:35, seed:7}, weather:{size:60, shift:35, angle:0, seed:7}};
const PAIR = {cardflip:1, gradientwipe:1, cells:1};
const FX = '德芙 · 特效';
function fixture(bpc, time) {
  const d = edit();
  for (const f of ['../js/particle-layout32.js', 'native-extra33.jsx', 'native-style32.jsx', 'native-particles.jsx', 'adapter33.jsx']) d.load(f);
  d.context.AutoOrientType = {NO_AUTO_ORIENT:'NO_AUTO_ORIENT'};   // the card flip's camera
  if (bpc) d.project.bitsPerChannel = bpc;
  d.select(); d.c.time = time === undefined ? 2 : time;
  return d;
}
function card(d, type, extra = {}) {
  const req = {compId:d.c.id, atCti:true, frames:12, scope:'full', stack:true, preset:{id:type, name:type}, params:Object.assign({}, PARAMS[type] || {}), pair:!!PAIR[type], adapter:type, ...extra};
  const p = d.dispatch('prepare', req); if (!p.ok) return p;
  d.flushFrames(); d.panelStills(p.data.data.job, {depth:false});
  return d.dispatch('build', {job:p.data.data.job.id, compId:d.c.id, params:req.params, preset:req.preset, adapter:req.adapter, data:require('./smooth-fixture.cjs').forCapture(d,p.data.data.job)});
}
const layerOf = (d, id) => d.c._layers.find(l => l.id === id);
const meta = (d, id) => d.g.DoveBridge.metadata(layerOf(d, id));
const item = (d, id) => d.project.itemByID(id);
const named = (comp, name) => { for (let i = 1; i <= comp.numLayers; i++) if (comp.layer(i).name === name) return comp.layer(i); return null; };
const effectNamed = (l, name) => { for (const p of l.property('ADBE Effect Parade').children || []) if (p.name === name) return p; return null; };
const fxLayers = out => { const r = []; for (let i = 1; i <= out.numLayers; i++) if (out.layer(i).name === FX) r.push(out.layer(i)); return r; };
const proxyExpr = (d, m) => String(effectNamed(named(item(d, m.adapter.assets.fx), 'Dove Control'), 'E').property(1).expression);
const solids = d => d.items.filter(i => i instanceof d.FootageItem && i.mainSource instanceof d.SolidSource).length;
const update = (d, id, params) => d.dispatch('update', {targetId:id, compId:d.c.id, params});
const read = (d, id) => d.dispatch('read', {targetId:id, compId:d.c.id});
// a remap expression evaluated at a comp time: the source frame it shows (first-relative + first)
function frameAt(expr, t, fd, first) { const v = Function('time', 'return ' + String(expr).replace(/;\s*$/, ''))(t); return Math.round((v - fd / 4) / fd) + first; }

test('pair stills: _FX_A shows still A and _FX_B still B; the card flip\'s front is _FX_A, its back _FX_B', () => {
  const d = fixture(), r = card(d, 'cardflip'); assert.equal(r.ok, true, r.error);
  const m = meta(d, r.data.targetId), a = m.adapter.assets;
  assert.equal(named(item(d, a.a), 'A').source.id, m.assets.stillA, 'A side = still A');
  assert.equal(named(item(d, a.b), 'B').source.id, m.assets.stillB, 'B side = still B');
  const all = d.items.filter(i => /two-sided card/.test(String(i.name))); assert.equal(all.length, 1);
  assert.equal(named(all[0], 'Dove Flip Front').source.id, a.a, 'front = A'); assert.equal(named(all[0], 'Dove Flip Back').source.id, a.b, 'back = B');
});

test('a 丝滑 instance\'s remaps, evaluated: the straight stream shows frame time/fd; A holds the frame before the cut from the cut on; B holds the cut frame before it', () => {
  const d = fixture();
  const r = card(d, 'timeslice', {picture:'sequence'}); assert.equal(r.ok, true, r.error);
  const m = meta(d, r.data.targetId), fd = d.c.frameDuration, st = m.stills, cut = Math.round(m.cut / fd);
  const S = named(item(d, m.adapter.assets.s), 'S'), e = S.property('ADBE Time Remapping').expression;
  for (const f of [st.first, st.first + 2, cut, st.last]) assert.equal(frameAt(e, f * fd, fd, st.first), f, 'S at frame ' + f + ': ' + e);
  const p = card(d, 'cardflip', {picture:'sequence'}); assert.equal(p.ok, true, p.error);
  const pm = meta(d, p.data.targetId), A = named(item(d, pm.adapter.assets.a), 'A'), B = named(item(d, pm.adapter.assets.b), 'B'), cf = Math.round(pm.cut / fd);
  assert.equal(frameAt(A.property('ADBE Time Remapping').expression, pm.window[1], fd, pm.stills.first), cf - 1, 'A after the cut holds cut-1');
  assert.equal(frameAt(A.property('ADBE Time Remapping').expression, pm.window[0], fd, pm.stills.first), Math.round(pm.window[0] / fd), 'A before the cut runs');
  assert.equal(frameAt(B.property('ADBE Time Remapping').expression, pm.window[0], fd, pm.stills.first), cf, 'B before the cut holds the cut frame');
  assert.equal(frameAt(B.property('ADBE Time Remapping').expression, pm.window[1], fd, pm.stills.first), Math.round(pm.window[1] / fd), 'B after the cut runs');
});

test('a 32 bpc project: the gain (the stills were written a tenth as bright) on every input layer, stills and the window stream', () => {
  const d = fixture(32);
  const r = card(d, 'lumasplit'); assert.equal(r.ok, true, r.error);
  const m = meta(d, r.data.targetId); assert.equal(m.stills.gain, 10, 'the job wrote at 32 bpc');
  const s = item(d, m.adapter.assets.s);
  assert.ok(effectNamed(named(s, 'A'), 'Dove 还原亮度') && effectNamed(named(s, 'B'), 'Dove 还原亮度'), 'stills gained');
  const q = card(d, 'whip', {picture:'sequence'}); assert.equal(q.ok, true, q.error);
  assert.ok(effectNamed(named(item(d, meta(d, q.data.targetId).adapter.assets.s), 'S'), 'Dove 还原亮度'), 'stream gained');
  const e = fixture(8), x = card(e, 'lumasplit'); assert.equal(x.ok, true, x.error);
  assert.ok(!effectNamed(named(item(e, meta(e, x.data.targetId).adapter.assets.s), 'A'), 'Dove 还原亮度'), 'no gain at 8 bpc');
});

test('the crossing cards\' proxy turns the progress 0..1 into 0..100; the amplitude cards read M as it is', () => {
  const d = fixture(), r = card(d, 'cardflip'); assert.equal(r.ok, true, r.error);
  assert.match(proxyExpr(d, meta(d, r.data.targetId)), /effect\("E"\)\(1\)\*100/);
  const w = card(d, 'whip'); assert.equal(w.ok, true, w.error);
  assert.match(proxyExpr(d, meta(d, w.data.targetId)), /effect\("M"\)\(1\);/);
});

test('zoom scales by exp(k·E); whip\'s swing runs over the window through the card\'s 节奏 curve (C)', () => {
  const d = fixture(), z = card(d, 'zoom'); assert.equal(z.ok, true, z.error);
  const zm = meta(d, z.data.targetId), zl = named(item(d, zm.adapter.assets.fx), 'Dove Continuous 指数穿越');
  assert.match(String(effectNamed(zl, 'Dove Motion').property('ADBE Geometry2-0003').expression), /100\*Math\.exp\([0-9.]+\*E\)/);
  const w = card(d, 'whip'); assert.equal(w.ok, true, w.error);
  const wm = meta(d, w.data.targetId), wl = named(item(d, wm.adapter.assets.fx), 'Dove Continuous 快门甩镜'), pos = String(effectNamed(wl, 'Dove Motion').property('ADBE Geometry2-0002').expression);
  assert.ok(/var u=C\(/.test(pos), pos); assert.ok(pos.indexOf('(time-' + d.g.DoveBridge.tools.num(wm.window[0]) + ')') >= 0, 'the window start: ' + pos);
});

test('a revision of OUT (a live parameter that needs a new comp) builds a new effect comp for the new OUT; the old one goes when nothing shows it', () => {
  const d = fixture(), r = card(d, 'whip'); assert.equal(r.ok, true, r.error);
  const id = r.data.targetId, m0 = meta(d, id), fx0 = m0.adapter.assets.fx, sol0 = solids(d), fxComps = () => d.items.filter(i => /_FX$/.test(String(i.name))).length;
  const u = update(d, id, {mapSlices:50}); assert.equal(u.ok, true, u.error);   // (mapSlices adds the SLICES comps: a revision)
  const m1 = meta(d, id); assert.notEqual(m1.assets.output, m0.assets.output, 'a new revision of OUT');
  assert.notEqual(m1.adapter.assets.fx, fx0, 'a new effect comp'); assert.equal(item(d, fx0), undefined, 'the old one is gone');
  assert.equal(m1.adapter.out, m1.assets.output, 'built for the new OUT'); const out = item(d, m1.assets.output);
  assert.ok(proxyExpr(d, m1).indexOf('comp("' + out.name + '")') >= 0, 'the proxy reads the new OUT');
  assert.equal(fxLayers(out).length, 1); assert.equal(fxLayers(out)[0].source.id, m1.adapter.assets.fx, 'the new OUT shows the new comp');
  assert.ok(!m1.assets.extra.includes(fx0) && m1.assets.extra.includes(m1.adapter.assets.fx), 'the extra assets follow');
  assert.equal(m1.adapter.assets.s, m0.adapter.assets.s, 'the inputs are kept'); assert.equal(fxComps(), 1, 'one effect comp in the project'); assert.equal(solids(d), sol0, 'no null solid left over');
});

test('a pasted copy (two layers on one OUT): a change on the copy gives it an OUT and an effect comp of its own; the original keeps its own, untouched', () => {
  const d = fixture(), itemsBefore = d.items.length, solBefore = solids(d), r = card(d, 'whip'); assert.equal(r.ok, true, r.error);
  const host = layerOf(d, r.data.targetId), m0 = meta(d, host.id), fx0 = m0.adapter.assets.fx, extra0 = Array.from(m0.assets.extra), sol0 = solids(d), items0 = d.items.length;
  const copy = d.c.layers.add(host.source); copy.comment = host.comment; copy.name = host.name; copy.inPoint = host.inPoint; copy.outPoint = host.outPoint; copy.collapseTransformation = true;
  // a live parameter
  const u = update(d, copy.id, {bloom:30}); assert.equal(u.ok, true, u.error);
  let mc = meta(d, copy.id), mo = meta(d, host.id);
  assert.notEqual(mc.assets.output, mo.assets.output, 'the copy has an OUT of its own'); assert.notEqual(mc.adapter.assets.fx, fx0, 'and an effect comp of its own');
  assert.equal(mo.adapter.assets.fx, fx0, 'the original keeps its effect comp'); assert.deepEqual(Array.from(mo.assets.extra), extra0, 'the original\'s metadata is untouched');
  assert.ok(proxyExpr(d, mo).indexOf('comp("' + item(d, mo.assets.output).name + '")') >= 0, 'the original\'s proxy reads its own OUT');
  assert.ok(proxyExpr(d, mc).indexOf('comp("' + item(d, mc.assets.output).name + '")') >= 0, 'the copy\'s proxy reads the copy\'s OUT');
  assert.equal(fxLayers(item(d, mc.assets.output)).length, 1); assert.equal(fxLayers(item(d, mc.assets.output))[0].source.id, mc.adapter.assets.fx);
  assert.equal(fxLayers(item(d, mo.assets.output)).length, 1); assert.equal(fxLayers(item(d, mo.assets.output))[0].source.id, fx0);
  assert.equal(mc.adapter.assets.s, mo.adapter.assets.s, 'the inputs are shared'); assert.equal(mc.params.bloom, 30); assert.notEqual(mo.params.bloom, 30);
  // a writer parameter on each: each rebuilds its own
  assert.equal(update(d, copy.id, {shift:10}).ok, true); assert.equal(update(d, host.id, {shift:20}).ok, true);
  mc = meta(d, copy.id); mo = meta(d, host.id);
  assert.equal(mc.adapter.params.shift, 10); assert.equal(mo.adapter.params.shift, 20); assert.notEqual(mo.adapter.assets.fx, fx0, 'the original rebuilt its own'); assert.equal(item(d, fx0), undefined);
  assert.equal(fxLayers(item(d, mo.assets.output)).length, 1, 'one effect layer in the original\'s OUT'); assert.equal(fxLayers(item(d, mc.assets.output)).length, 1);
  assert.ok(proxyExpr(d, mo).indexOf('comp("' + item(d, mo.assets.output).name + '")') >= 0); assert.ok(proxyExpr(d, mc).indexOf('comp("' + item(d, mc.assets.output).name + '")') >= 0);
  // the copy goes: the original's effect comp and inputs stay; then the original: nothing of either is left
  assert.equal(d.dispatch('remove', {targetId:copy.id, compId:d.c.id}).ok, true);
  mo = meta(d, host.id); assert.ok(item(d, mo.adapter.assets.fx) && item(d, mo.adapter.assets.s), 'the original\'s comps stay');
  assert.ok(proxyExpr(d, mo).indexOf('comp("' + item(d, mo.assets.output).name + '")') >= 0, 'and its proxy still reads its own OUT');
  assert.equal(d.dispatch('remove', {targetId:host.id, compId:d.c.id}).ok, true);
  assert.equal(d.items.filter(i => /_FX|Dove Continuous/.test(String(i.name))).length, 0, 'no effect comp or input left');
  assert.equal(solids(d), solBefore, 'the solids as before the first build'); assert.equal(d.items.length, itemsBefore, 'the project as before the first build: ' + d.items.map(i => i.name).join(' | '));
  assert.ok(sol0 >= solBefore && items0 >= itemsBefore);
});

test('a longer window or another 节奏 curve rebuilds the effect comp on the new plan; a look parameter does not', () => {
  const d = fixture(), r = card(d, 'whip'); assert.equal(r.ok, true, r.error);
  const id = r.data.targetId, m0 = meta(d, id), fx0 = m0.adapter.assets.fx, num = d.g.DoveBridge.tools.num;
  const u = update(d, id, {durationFrames:19}); assert.equal(u.ok, true, u.error);
  const m1 = meta(d, id); assert.notEqual(m1.window[0], m0.window[0], 'the window moved'); assert.notEqual(m1.adapter.assets.fx, fx0, 'rebuilt');
  const l1 = named(item(d, m1.adapter.assets.fx), 'Dove Continuous 快门甩镜'), e1 = String(effectNamed(l1, 'Dove Motion').property('ADBE Geometry2-0002').expression);
  assert.ok(e1.indexOf('(time-' + num(m1.window[0]) + ')') >= 0, 'the new start: ' + e1); assert.ok(e1.indexOf('(time-' + num(m0.window[0]) + ')') < 0, 'not the old');
  const v = update(d, id, {curve:[[0, 0], [0.3, 0.8], [1, 1]]}); assert.equal(v.ok, true, v.error);
  const m2 = meta(d, id); assert.notEqual(m2.adapter.assets.fx, m1.adapter.assets.fx, 'rebuilt for the curve');
  const e2 = String(effectNamed(named(item(d, m2.adapter.assets.fx), 'Dove Continuous 快门甩镜'), 'Dove Motion').property('ADBE Geometry2-0002').expression);
  assert.notEqual(e2.split('var u=C(')[0], e1.split('var u=C(')[0], 'the curve code changed');
  const w = update(d, id, {glow:20}); assert.equal(w.ok, true, w.error); assert.equal(meta(d, id).adapter.assets.fx, m2.adapter.assets.fx, 'a look parameter leaves it alone');
  // the writers' P follows the curve too (extra33 / style32 / particles compile it in)
  const t = card(d, 'timeslice'); assert.equal(t.ok, true, t.error); const tid = t.data.targetId, tf0 = meta(d, tid).adapter.assets.fx;
  assert.equal(update(d, tid, {curve:[[0, 0], [0.3, 0.8], [1, 1]]}).ok, true); assert.notEqual(meta(d, tid).adapter.assets.fx, tf0, 'a writer card rebuilds for the curve');
});

test('an update of one writer key keeps the others; a writer failure on update keeps the old effect comp shown and recorded (a known failure, nothing changed)', () => {
  const d = fixture(), r = card(d, 'datamosh'); assert.equal(r.ok, true, r.error);
  const id = r.data.targetId;
  assert.equal(update(d, id, {seed:9}).ok, true); const u = update(d, id, {count:4}); assert.equal(u.ok, true, u.error);
  assert.equal(meta(d, id).adapter.params.seed, 9); assert.equal(meta(d, id).adapter.params.count, 4);
  const w = card(d, 'whip'); assert.equal(w.ok, true, w.error); const wid = w.data.targetId, m0 = meta(d, wid), fx0 = m0.adapter.assets.fx, items = d.items.length;
  d.fail('effect', 'CC RepeTile');
  const bad = update(d, wid, {shift:10}); assert.equal(bad.ok, false); assert.equal(bad.rolledBack, true, 'nothing changed'); assert.equal(bad.unknownOutcome, false);
  const m1 = meta(d, wid); assert.equal(m1.adapter.assets.fx, fx0, 'the old comp recorded'); assert.ok(item(d, fx0), 'and there'); assert.equal(m1.adapter.params.shift, 60, 'the old parameters');
  assert.equal(fxLayers(item(d, m1.assets.output))[0].source.id, fx0, 'and shown'); assert.equal(d.items.length, items, 'no item left over');
  // a mixed update whose writer half fails after the live half took: the reply says so (no rolledBack), the live half stands
  const mixed = update(d, wid, {shift:10, bloom:30}); assert.equal(mixed.ok, false); assert.equal(mixed.rolledBack, false); assert.match(mixed.error, /主参数已改好，但特效合成没能按新参数重建/); assert.match(mixed.error, /撤销/);
  assert.equal(meta(d, wid).params.bloom, 30, 'the live half stands'); assert.equal(meta(d, wid).adapter.assets.fx, fx0, 'the old effect comp stands'); assert.equal(meta(d, wid).adapter.params.shift, 60);
  d.fail('effect', null);
  const ok = update(d, wid, {shift:10}); assert.equal(ok.ok, true, ok.error); assert.notEqual(meta(d, wid).adapter.assets.fx, fx0);
});

test('split: writer keys do not reach the live params; a card whose writer is gone keeps its live parameters editable', () => {
  const d = fixture(), r = card(d, 'timeslice'); assert.equal(r.ok, true, r.error);
  const id = r.data.targetId, before = d.g.DoveBridge.clean(meta(d, id).params);
  assert.equal(update(d, id, {count:4}).ok, true); assert.deepEqual(d.g.DoveBridge.clean(meta(d, id).params), before, 'the live params did not change');
  assert.ok(!Object.prototype.hasOwnProperty.call(meta(d, id).params, 'count'), 'count is not a live param');
  const fx = meta(d, id).adapter.assets.fx, writer = d.g.DoveNativeExtra33; d.g.DoveNativeExtra33 = null;
  const u = update(d, id, {bloom:20}); assert.equal(u.ok, true, u.error); assert.equal(meta(d, id).params.bloom, 20); assert.equal(meta(d, id).adapter.assets.fx, fx, 'the effect comp stays as it is');
  const x = read(d, id); assert.equal(x.ok, true, x.error); assert.equal(x.data.adapter.type, 'timeslice'); assert.deepEqual(Array.from(x.data.adapter.defs), [], 'no defs without the writer');
  const h = d.dispatch('hello', {}); assert.ok(!h.data.adapters.types.timeslice, 'hello leaves the card out'); assert.ok(h.data.adapters.types.whip);
  d.g.DoveNativeExtra33 = writer;
  assert.equal(update(d, id, {count:6}).ok, true); assert.equal(meta(d, id).adapter.params.count, 6);
});

test('a writer parameter change leaves no null solid behind (the old proxy\'s goes with its comp); the instance removed leaves the project as it was', () => {
  const d = fixture(), sol0 = solids(d), items0 = d.items.length;
  const r = card(d, 'lumasplit'); assert.equal(r.ok, true, r.error); const id = r.data.targetId, sol1 = solids(d), items1 = d.items.length;
  const nulls = () => d.items.filter(i => i.name === 'Null').length, nulls1 = nulls();   // the live engine's own control null and the proxy's
  assert.ok(sol1 > sol0, 'the instance\'s solids, the proxy\'s null among them'); assert.equal(nulls1, 2, 'two null solids: the live control\'s and the proxy\'s');
  for (const v of [30, 50, 70]) assert.equal(update(d, id, {distance:v}).ok, true);
  assert.equal(solids(d), sol1, 'no solid left behind by the rebuilds'); assert.equal(d.items.length, items1, 'no item left behind'); assert.equal(nulls(), nulls1, 'no null left behind');
  assert.equal(d.dispatch('remove', {targetId:id, compId:d.c.id}).ok, true);
  assert.equal(solids(d), sol0); assert.equal(d.items.length, items0, 'the project as before'); assert.ok(!d.items.some(i => /德芙 · A → B|luminance/.test(String(i.name))), 'the folder and the writer\'s comps are gone');
  // the build-time failure path too (the effect comp made and dropped with its null)
  d.fail('effect', 'ADBE Ramp');
  const bad = card(d, 'lumasplit'); assert.equal(bad.ok, false); assert.equal(solids(d), sol0, 'nothing left by a failed build'); assert.equal(d.items.length, items0);
  d.fail('effect', null);
});

test('时间偏移帧 near the composition\'s start or end: cut to the room there, said in the instance\'s note; a window with no room refuses in Chinese', () => {
  const d = fixture(undefined, 0.5), r = card(d, 'timeslice', {params:{count:8, frames:24, axis:0}}); assert.equal(r.ok, true, r.error);
  const m = meta(d, r.data.targetId), fd = d.c.frameDuration, room = Math.floor(Math.min(m.window[0], d.c.duration - fd - m.window[1]) / fd + 1e-6);
  assert.ok(room >= 1 && room < 24, 'the fixture is near the start: room ' + room);
  assert.equal(m.adapter.params.frames, room, 'cut to the room'); assert.equal(r.data.params.frames, room, 'the panel sees the real value');
  assert.match(r.data.adapter.note, /时间偏移帧/); assert.match(r.data.adapter.note, new RegExp('从 24 改成了 ' + room));
  const u = update(d, r.data.targetId, {frames:2}); assert.equal(u.ok, true, u.error); assert.equal(u.data.adapter.note, '', 'a value that fits: no note'); assert.equal(u.data.params.frames, 2);
  const e = fixture(), x = card(e, 'datamosh', {params:{count:8, frames:24, seed:7, rate:3, axis:0}}); assert.equal(x.ok, true, x.error);
  assert.equal(x.data.params.frames, 24, 'at the cut, 24 frames fit'); assert.equal(x.data.adapter.note, '');
  const near = fixture(undefined, 0.3), n = card(near, 'timeslice'); assert.equal(n.ok, true, n.error);   // one frame of room: still a card, cut to 1
  assert.equal(meta(near, n.data.targetId).adapter.params.frames, 1); assert.match(n.data.adapter.note, /从 3 改成了 1/);
  const none = fixture(undefined, 0.26), layers = none.c._layers.length, items = none.items.length, z = card(none, 'timeslice');   // the window starts at the composition's start: no room
  assert.equal(z.ok, false); assert.equal(z.code, 'TOO_CLOSE'); assert.match(z.error, /离合成的开头或结尾太近/); assert.equal(z.unknownOutcome, false);
  assert.equal(none.c._layers.length, layers, 'no transition left'); assert.equal(none.items.length, items, 'nothing left in the project');
  const w = card(none, 'whip'); assert.equal(w.ok, true, w.error);   // a card without 时间偏移帧 goes on there
});

test('the particle writers\' comps: fracture crops as many pieces as its count, weather fewer (the two are told apart)', () => {
  const d = fixture(), f = card(d, 'fracture'); assert.equal(f.ok, true, f.error);
  const crops = stamp => d.items.filter(i => String(i.name).indexOf(stamp + '_FX / color crop ') === 0).length;
  assert.equal(crops(meta(d, f.data.targetId).assets.stamp), 24, 'count 24 → 24 crops');
  const w = card(d, 'weather'); assert.equal(w.ok, true, w.error);
  const wc = crops(meta(d, w.data.targetId).assets.stamp); assert.ok(wc > 0 && wc < 24, 'weather: ' + wc + ' crops');
  assert.equal(update(d, f.data.targetId, {count:6}).ok, true); assert.equal(crops(meta(d, f.data.targetId).assets.stamp), 6, 'rebuilt with 6 pieces'); assert.equal(crops(meta(d, w.data.targetId).assets.stamp), wc, 'weather untouched');
});

test('status: the effect comp, an input or the effect layer deleted by the user makes the instance stale (刷新 builds them again)', () => {
  const d = fixture(), r = card(d, 'whip'); assert.equal(r.ok, true, r.error);
  let id = r.data.targetId, m = meta(d, id);
  item(d, m.adapter.assets.fx).remove();
  let x = read(d, id); assert.equal(x.ok, true, x.error); assert.equal(x.data.state, 'stale'); assert.equal(x.data.code, 'FX_MISSING'); assert.match(x.data.reason, /特效合成被删了/);
  let f = d.refresh(id, d.c.id); assert.equal(f.ok, true, f.error); id = f.data.targetId; m = meta(d, id);
  assert.equal(read(d, id).data.state, 'ready'); assert.ok(item(d, m.adapter.assets.fx)); assert.equal(fxLayers(item(d, m.assets.output)).length, 1);
  fxLayers(item(d, m.assets.output))[0].remove();
  x = read(d, id); assert.equal(x.data.state, 'stale'); assert.match(x.data.reason, /特效层被删了/);
  f = d.refresh(id, d.c.id); assert.equal(f.ok, true, f.error); id = f.data.targetId; m = meta(d, id); assert.equal(read(d, id).data.state, 'ready'); assert.equal(fxLayers(item(d, m.assets.output)).length, 1);
  item(d, m.adapter.assets.s).remove();
  x = read(d, id); assert.equal(x.data.state, 'stale'); assert.match(x.data.reason, /输入合成/);
  const bad = update(d, id, {shift:10}); assert.equal(bad.ok, false); assert.equal(bad.code, 'NEEDS_REFRESH');
  f = d.refresh(id, d.c.id); assert.equal(f.ok, true, f.error); assert.equal(read(d, f.data.targetId).data.state, 'ready');
});

test('the panel: 渐变擦除\'s guide is a three-way choice, a direction is the eight arrows, an axis is 横/竖; 质感 and 三轴抖动 groups follow; each click sends the writer key', async () => {
  const {panel} = require('./cep-harness.cjs');
  const p = panel({live:true, time:2, select:null}); await p.settle();
  p.host.context.AutoOrientType = {NO_AUTO_ORIENT:'NO_AUTO_ORIENT'};
  const groups = () => p.document.getElementById('groups');
  const button = text => { const b = groups().querySelectorAll('button').find(x => x.textContent === text); assert.ok(b, text); return b; };
  const lastUpdate = () => { const u = p.calls.filter(c => c.action === 'update'); return u.length ? u[u.length - 1].payload.params : null; };
  const shown = () => { const i = p.window.DovePanelInfo(); return i.params || (i.bound && i.bound.params) || {}; };
  p.card('gradientwipe').click(); await p.settle();
  assert.match(p.document.getElementById('toast').textContent, /已(添加|叠加|替换) 渐变擦除/, p.document.getElementById('errorBar').textContent);
  for (const t of ['线性', '亮度', '轮廓']) button(t);
  assert.ok(!groups().querySelector('[data-param="guideMode"]'), 'no slider for the guide');
  p.calls.length = 0; button('亮度').click(); await p.settle();
  assert.equal(lastUpdate() && lastUpdate().guideMode, 1, 'the guide sent'); assert.equal(shown().guideMode, 1);
  assert.ok(groups().querySelector('[data-param="bloom"]') && groups().querySelector('[data-param="rgb"]'), '质感'); assert.match(groups().textContent, /三轴抖动/);
  p.calls.length = 0; p.card('whip').click(); await p.settle();
  assert.match(p.document.getElementById('toast').textContent, /快门甩镜/);
  const dirs = groups().querySelectorAll('.dirs button'); assert.equal(dirs.length, 8, 'the eight directions');
  p.calls.length = 0; dirs[2].click(); await p.settle();
  const sent = lastUpdate(); assert.ok(sent && typeof sent.angle === 'number' && sent.angle !== 0, 'a direction sent: ' + JSON.stringify(sent));
  assert.equal(shown().angle, sent.angle);
  p.calls.length = 0; p.card('timeslice').click(); await p.settle();
  button('横向'); p.calls.length = 0; button('竖向').click(); await p.settle();
  assert.equal(lastUpdate() && lastUpdate().axis, 1, '竖向 → axis 1'); assert.equal(shown().axis, 1);
});

// ---- review r2 (reports/S5-review-runtime-r2.md F1–F3, S5-review-patch-tests-r2.md §3.3 P1–P11): the paths beside update ----
const LIVE_ONLY = {smart:1, mist:1};
// the panel's replace gesture: stack:false on a cut that already carries a transition (Shift-click, or a plain click with 开启叠加 off)
function replaceAt(d, type, extra = {}) {
  const req = {compId:d.c.id, atCti:true, frames:12, scope:'full', stack:false, preset:{id:type, name:type}, params:Object.assign({}, PARAMS[type] || {}), pair:!!PAIR[type], adapter:LIVE_ONLY[type] ? undefined : type, ...extra};
  const p = d.dispatch('prepare', req); if (!p.ok) return p;
  if (p.data.done) return Object.assign(p, {inPlace:true});
  d.flushFrames(); d.panelStills(p.data.data.job, {depth:false});
  return d.dispatch('build', {job:p.data.data.job.id, compId:d.c.id, params:req.params, preset:req.preset, adapter:req.adapter, data:require('./smooth-fixture.cjs').forCapture(d,p.data.data.job)});
}
const pasted = (d, host) => { const copy = d.c.layers.add(host.source); copy.comment = host.comment; copy.name = host.name; copy.inPoint = host.inPoint; copy.outPoint = host.outPoint; copy.collapseTransformation = true; return copy; };

test('replacing on the same cut (stack:false): adapter ↔ plain and adapter ↔ adapter are built anew, each instance with (or without) its own effect comp; plain over plain still changes in place', () => {
  const d = fixture(), r = card(d, 'whip'); assert.equal(r.ok, true, r.error);
  const live1 = () => d.c._layers.filter(l => d.g.DoveLive.isLive(l)), fx0 = meta(d, r.data.targetId).adapter.assets.fx;
  const a = replaceAt(d, 'smart'); assert.equal(a.ok, true, a.error); assert.ok(!a.inPlace, 'adapter → plain: rendered anew'); assert.equal(a.data.replaced, true);
  let m = meta(d, a.data.targetId); assert.equal(live1().length, 1); assert.equal(m.preset, 'smart'); assert.ok(!m.adapter, 'no adapter'); assert.equal(fxLayers(item(d, m.assets.output)).length, 0, 'no effect layer');
  assert.equal(item(d, fx0), undefined, 'the old effect comp went with the old instance'); assert.equal(read(d, a.data.targetId).data.state, 'ready'); assert.ok(!a.data.adapter, 'the reply carries no adapter');
  const b = replaceAt(d, 'lumasplit'); assert.equal(b.ok, true, b.error); assert.ok(!b.inPlace, 'plain → adapter: rendered anew');
  m = meta(d, b.data.targetId); assert.equal(m.adapter.type, 'lumasplit'); assert.equal(b.data.adapter.type, 'lumasplit'); assert.equal(fxLayers(item(d, m.assets.output)).length, 1); assert.equal(live1().length, 1);
  const fx1 = m.adapter.assets.fx, c2 = replaceAt(d, 'whip'); assert.equal(c2.ok, true, c2.error); assert.ok(!c2.inPlace, 'adapter → adapter: rendered anew');
  m = meta(d, c2.data.targetId); assert.equal(m.adapter.type, 'whip'); assert.equal(item(d, fx1), undefined); assert.ok(!d.items.some(i => /luminance/.test(String(i.name))), 'the old writer comps went'); assert.equal(fxLayers(item(d, m.assets.output)).length, 1); assert.equal(live1().length, 1);
  const fx2 = m.adapter.assets.fx, span0 = m.window[1] - m.window[0], e = replaceAt(d, 'whip', {frames:20}); assert.equal(e.ok, true, e.error); assert.ok(!e.inPlace, 'the same card with a new length: rendered anew');
  m = meta(d, e.data.targetId); assert.ok(Math.abs((m.window[1] - m.window[0]) - span0) > 1e-6, 'a new window'); assert.notEqual(m.adapter.assets.fx, fx2, 'a new effect comp'); assert.equal(read(d, e.data.targetId).data.state, 'ready', 'built for this window'); assert.equal(live1().length, 1);
  const f = replaceAt(d, 'smart'); assert.equal(f.ok, true, f.error); const g = replaceAt(d, 'mist'); assert.equal(g.ok, true, g.error); assert.equal(g.inPlace, true, 'a plain card over a plain card changes in place as before');
  assert.equal(live1().length, 1); assert.equal(d.items.filter(i => /_FX/.test(String(i.name))).length, 0, 'no effect comp left anywhere');
});

test('重新适配 on a pasted copy: the copy gets an OUT and an effect comp of its own with its writer parameters kept; the original stays whole; the copy keeps working after the original is deleted', () => {
  const d = fixture(), r = card(d, 'whip'); assert.equal(r.ok, true, r.error);
  const host = layerOf(d, r.data.targetId), fx0 = meta(d, host.id).adapter.assets.fx;
  assert.equal(update(d, host.id, {shift:40}).ok, true); const fx0b = meta(d, host.id).adapter.assets.fx;
  const copy = pasted(d, host);
  const a = d.dispatch('adapt', {targetId:copy.id, compId:d.c.id, params:{shift:60, angle:0}}); assert.equal(a.ok, true, a.error);
  const mc = meta(d, copy.id), mo = meta(d, host.id);
  assert.notEqual(mc.assets.output, mo.assets.output, 'the copy has an OUT of its own'); assert.notEqual(mc.adapter.assets.fx, fx0b, 'and an effect comp of its own'); assert.equal(mo.adapter.assets.fx, fx0b, 'the original keeps its own');
  assert.ok(proxyExpr(d, mc).indexOf('comp("' + item(d, mc.assets.output).name + '")') >= 0, 'the copy\'s proxy reads the copy\'s OUT'); assert.ok(proxyExpr(d, mo).indexOf('comp("' + item(d, mo.assets.output).name + '")') >= 0);
  assert.equal(mc.adapter.params.shift, 40, 'the writer parameters are kept (the card\'s defaults in the request are no re-fit)'); assert.equal(fxLayers(item(d, mc.assets.output)).length, 1);
  assert.equal(read(d, copy.id).data.state, 'ready'); assert.equal(read(d, host.id).data.state, 'ready');
  assert.equal(d.dispatch('remove', {targetId:host.id, compId:d.c.id}).ok, true);
  const mc2 = meta(d, copy.id); assert.ok(item(d, mc2.adapter.assets.fx), 'the copy\'s effect comp stays'); assert.equal(read(d, copy.id).data.state, 'ready'); assert.ok(proxyExpr(d, mc2).indexOf('comp("' + item(d, mc2.assets.output).name + '")') >= 0);
  assert.equal(update(d, copy.id, {shift:20}).ok, true); assert.equal(meta(d, copy.id).adapter.params.shift, 20);
  assert.ok(item(d, fx0) === undefined, 'nothing of the original\'s first comp is left');
});

test('a writer-only change on a pasted copy whose rebuild fails: the live engine had revised it, so the reply says so (not rolledBack) and the copy reads stale until 刷新', () => {
  const d = fixture(), r = card(d, 'whip'); assert.equal(r.ok, true, r.error);
  const host = layerOf(d, r.data.targetId), fx0 = meta(d, host.id).adapter.assets.fx, copy = pasted(d, host);
  d.fail('effect', 'CC RepeTile');
  const bad = update(d, copy.id, {shift:10}); assert.equal(bad.ok, false); assert.equal(bad.rolledBack, false, 'the project changed: the copy was revised'); assert.equal(bad.unknownOutcome, false); assert.match(bad.error, /主参数已改好/); assert.match(bad.error, /刷新/);
  d.fail('effect', null);
  const mc = meta(d, copy.id); assert.notEqual(mc.assets.output, meta(d, host.id).assets.output, 'the copy has its own OUT now'); assert.equal(mc.adapter.assets.fx, fx0, 'still recorded on the original\'s effect comp');
  const x = read(d, copy.id); assert.equal(x.data.state, 'stale'); assert.equal(x.data.code, 'FX_STALE'); assert.match(x.data.reason, /按原来的转场建的/);
  assert.equal(read(d, host.id).data.state, 'ready', 'the original is untouched'); assert.equal(meta(d, host.id).adapter.assets.fx, fx0);
  const f = d.refresh(copy.id, d.c.id); assert.equal(f.ok, true, f.error);
  const mf = meta(d, f.data.targetId); assert.notEqual(mf.adapter.assets.fx, fx0, 'an effect comp of its own'); assert.equal(read(d, f.data.targetId).data.state, 'ready'); assert.equal(meta(d, host.id).adapter.assets.fx, fx0, 'the original keeps its own'); assert.ok(item(d, fx0));
});

test('a build that fails after the effect comp stands (placing its layer): the comp and its proxy null go with it', () => {
  const d = fixture(), items0 = d.items.length, sol0 = solids(d), layers0 = d.c._layers.length, proto = d.AVLayer.prototype, move = proto.moveAfter;
  proto.moveAfter = function (o) { if (this.name === FX) throw new Error('Injected moveAfter failure'); return move.call(this, o); };
  try { const r = card(d, 'whip'); assert.equal(r.ok, false); assert.match(r.error, /Injected moveAfter/); assert.equal(r.unknownOutcome, false); } finally { proto.moveAfter = move; }
  assert.equal(d.items.length, items0, 'nothing left: ' + d.items.map(i => i.name).join(' | ')); assert.equal(solids(d), sol0, 'no null left'); assert.equal(d.c._layers.length, layers0);
  const ok = card(d, 'whip'); assert.equal(ok.ok, true, ok.error);
});

test('P1: an update of 时间偏移帧 near the start is cut to the room (and said), as at build; P2: near the composition\'s end too', () => {
  const d = fixture(undefined, 0.5), r = card(d, 'timeslice'); assert.equal(r.ok, true, r.error);
  const m = meta(d, r.data.targetId), fd = d.c.frameDuration, room = Math.floor(Math.min(m.window[0], d.c.duration - fd - m.window[1]) / fd + 1e-6);
  assert.ok(room >= 1 && room < 24, 'room ' + room);
  const u = update(d, r.data.targetId, {frames:24}); assert.equal(u.ok, true, u.error);
  assert.equal(u.data.params.frames, room); assert.match(u.data.adapter.note, new RegExp('从 24 改成了 ' + room));
  const e = fixture(); e.c.duration = 6.5; e.c.time = 6;
  const x = card(e, 'timeslice', {params:{count:8, frames:24, axis:0}}); assert.equal(x.ok, true, x.error + ' ' + x.code);
  const em = meta(e, x.data.targetId), efd = e.c.frameDuration, eroom = Math.floor(Math.min(em.window[0], e.c.duration - efd - em.window[1]) / efd + 1e-6);
  assert.ok(eroom < 24, 'near the end: room ' + eroom); assert.equal(em.adapter.params.frames, eroom, 'cut to the room at the end: ' + em.window);
});

test('the wanted 时间偏移帧 outlive a cut: a look change leaves the cut value, a new wish replaces the old', () => {
  const d = fixture(undefined, 0.5), r = card(d, 'timeslice', {params:{count:8, frames:24, axis:0}}); assert.equal(r.ok, true, r.error);
  const id = r.data.targetId, m0 = meta(d, id); assert.ok(m0.adapter.params.frames < 24, 'cut at build'); assert.equal(m0.adapter.wanted.frames, 24);
  const u = update(d, id, {bloom:20}); assert.equal(u.ok, true, u.error); assert.equal(meta(d, id).adapter.params.frames, m0.adapter.params.frames, 'a look change leaves it');
  const v = update(d, id, {frames:4}); assert.equal(v.ok, true, v.error); assert.equal(meta(d, id).adapter.params.frames, 4); assert.equal(meta(d, id).adapter.wanted.frames, 4, 'the user\'s new wish replaces the old');
});

test('P3: a writer refusal reaches the panel in Chinese with its code in brackets', () => {
  const d = fixture(), w = d.g.DoveNativeExtra33, build = w.build;
  w.build = function () { const e = Error('INVALID: measurement mismatch'); e.code = 'MEASUREMENTS'; throw e; };
  const r = card(d, 'lumasplit'); w.build = build;
  assert.equal(r.ok, false); assert.match(r.error, /特效合成的尺寸、时长或帧率和转场不一致/); assert.match(r.error, /（MEASUREMENTS）/);
  const ok = card(d, 'lumasplit'); assert.equal(ok.ok, true, ok.error);
});

test('P4: the writers\' angles (lumasplit angle, gradientwipe wipeAngle, weather angle) are directions (dir), not sliders', () => {
  const d = fixture(), h = d.dispatch('hello', {}); assert.equal(h.ok, true);
  const kind = (t, k) => h.data.adapters.types[t].defs.find(x => x[0] === k)[6];
  assert.equal(kind('lumasplit', 'angle'), 'dir'); assert.equal(kind('gradientwipe', 'wipeAngle'), 'dir'); assert.equal(kind('weather', 'angle'), 'dir'); assert.equal(kind('gradientwipe', 'guideMode'), 'guide'); assert.equal(kind('timeslice', 'axis'), 'axis');
});

test('P5 / P6: the window footage runs at the composition\'s frame rate; deleted, it makes the instance stale', () => {
  const d = fixture(), r = card(d, 'timeslice', {picture:'sequence'}); assert.equal(r.ok, true, r.error);
  const m = meta(d, r.data.targetId), seq = item(d, m.adapter.assets.seq);
  assert.ok(Math.abs(seq.mainSource.conformFrameRate - 1 / d.c.frameDuration) < 1e-6, 'conform ' + seq.mainSource.conformFrameRate);
  seq.remove();
  const x = read(d, r.data.targetId); assert.equal(x.data.state, 'stale'); assert.equal(x.data.code, 'FX_MISSING'); assert.match(x.data.reason, /画面素材/);
});

test('P7: a writer change after the effect layer was deleted puts the new comp back in OUT', () => {
  const d = fixture(), r = card(d, 'whip'); assert.equal(r.ok, true, r.error);
  const id = r.data.targetId, out = () => item(d, meta(d, id).assets.output);
  fxLayers(out())[0].remove(); assert.equal(read(d, id).data.state, 'stale');
  const u = update(d, id, {shift:10}); assert.equal(u.ok, true, u.error);
  assert.equal(fxLayers(out()).length, 1); assert.equal(fxLayers(out())[0].source.id, meta(d, id).adapter.assets.fx); assert.equal(read(d, id).data.state, 'ready');
});

test('P8 / P9: a build with an out-of-range writer key records the clamped value; with the writer gone, a window change still updates the live engine', () => {
  const d = fixture(), r = card(d, 'whip', {params:{shift:500}}); assert.equal(r.ok, true, r.error);
  assert.equal(JSON.stringify(meta(d, r.data.targetId).adapter.params), JSON.stringify({shift:100, angle:0}));
  const t = card(d, 'timeslice'); assert.equal(t.ok, true, t.error);
  const w = d.g.DoveNativeExtra33; d.g.DoveNativeExtra33 = null;
  const u = update(d, t.data.targetId, {durationFrames:19}); d.g.DoveNativeExtra33 = w;
  assert.equal(u.ok, true, u.error); assert.equal(u.data.params.durationFrames, 19);
});

test('P10: the panel shows the host\'s note in the card\'s group', async () => {
  const {panel} = require('./cep-harness.cjs');
  const p = panel({live:true, time:0.39, select:null}); await p.settle();
  p.host.context.AutoOrientType = {NO_AUTO_ORIENT:'NO_AUTO_ORIENT'};
  p.card('timeslice').click(); await p.settle();
  assert.match(p.document.getElementById('toast').textContent, /已添加 时间切片/, p.document.getElementById('errorBar').textContent);
  assert.ok(p.window.DovePanelInfo().params.frames < 3, 'the fixture cut 时间偏移帧: ' + p.window.DovePanelInfo().params.frames);
  assert.match(p.document.getElementById('groups').textContent, /「时间偏移帧」从 3 改成了/);
});

test('P11: after a pasted copy and its original are both removed the project is exactly as before the first build', () => {
  const d = fixture(), items0 = d.items.length, sol0 = solids(d);
  const r = card(d, 'whip'); assert.equal(r.ok, true, r.error);
  const host = layerOf(d, r.data.targetId), copy = pasted(d, host);
  assert.equal(update(d, copy.id, {bloom:30}).ok, true); assert.equal(update(d, copy.id, {shift:10}).ok, true); assert.equal(update(d, host.id, {shift:20}).ok, true);
  assert.equal(d.dispatch('remove', {targetId:copy.id, compId:d.c.id}).ok, true);
  assert.equal(d.dispatch('remove', {targetId:host.id, compId:d.c.id}).ok, true);
  assert.equal(solids(d), sol0, 'solids'); assert.equal(d.items.length, items0, 'items: ' + d.items.map(i => i.name).join(' | '));
});

// ---- review r3 (reports/S5-review-*-r3.md): the key half of FX_STALE, the wanted frames through a shrink and a 刷新, adapt's split and its failure on a copy ----
test('a mixed update whose window (or curve) changed but whose rebuild failed: the same OUT, yet the instance reads stale FX_STALE (the key half of the check); 刷新 repairs', () => {
  const d = fixture(), r = card(d, 'whip'); assert.equal(r.ok, true, r.error);
  const id = r.data.targetId, m0 = meta(d, id);
  d.fail('effect', 'CC RepeTile');
  const bad = update(d, id, {durationFrames:19, shift:10}); assert.equal(bad.ok, false); assert.equal(bad.rolledBack, false); assert.match(bad.error, /主参数已改好/);
  d.fail('effect', null);
  const m1 = meta(d, id); assert.equal(m1.assets.output, m0.assets.output, 'the same OUT'); assert.notEqual(m1.window[0], m0.window[0], 'the window moved'); assert.equal(m1.adapter.assets.fx, m0.adapter.assets.fx, 'the old effect comp stands');
  const x = read(d, id); assert.equal(x.data.state, 'stale'); assert.equal(x.data.code, 'FX_STALE'); assert.match(x.data.reason, /按原来的转场建的/);
  const f = d.refresh(id, d.c.id); assert.equal(f.ok, true, f.error); assert.equal(read(d, f.data.targetId).data.state, 'ready');
  const w = card(d, 'whip'); assert.equal(w.ok, true, w.error);
  d.fail('effect', 'CC RepeTile'); const bad2 = update(d, w.data.targetId, {curve:[[0, 0], [0.3, 0.8], [1, 1]], shift:30}); d.fail('effect', null);
  assert.equal(bad2.ok, false); assert.equal(read(d, w.data.targetId).data.code, 'FX_STALE', 'a curve change likewise');
  assert.equal(update(d, w.data.targetId, {shift:35}).ok, true); assert.equal(read(d, w.data.targetId).data.state, 'ready', 'a rebuild that stands repairs it too');
});

test('the wanted 时间偏移帧 come back when the window moves away from the edge (a shorter window), and survive a 刷新 with their note', () => {
  const d = fixture(undefined, 0.5), r = card(d, 'timeslice', {params:{count:8, frames:24, axis:0}}); assert.equal(r.ok, true, r.error);
  let id = r.data.targetId, m = meta(d, id); const fd = d.c.frameDuration, room = w => Math.floor(Math.min(w[0], d.c.duration - fd - w[1]) / fd + 1e-6), cut0 = m.adapter.params.frames;
  assert.ok(cut0 < 24 && cut0 === room(m.window), 'cut to the room: ' + cut0); assert.equal(m.adapter.wanted.frames, 24);
  const f = d.refresh(id, d.c.id); assert.equal(f.ok, true, f.error); id = f.data.targetId; m = meta(d, id);
  assert.equal(m.adapter.wanted.frames, 24, 'the wish survives the refresh'); assert.equal(m.adapter.params.frames, cut0); assert.match(f.data.adapter.note, /从 24 改成了/, 'and so does the note');
  const u = update(d, id, {durationFrames:4}); assert.equal(u.ok, true, u.error); m = meta(d, id);
  assert.ok(room(m.window) > cut0, 'a shorter window leaves more room: ' + room(m.window));
  assert.equal(m.adapter.params.frames, Math.min(24, room(m.window)), 'the wish tried again on the new room'); assert.ok(m.adapter.params.frames > cut0);
  assert.equal(m.adapter.wanted.frames, 24, 'the wish itself unchanged');
});

test('重新适配 keeps the writer parameters out of the live engine (lumasplit\'s softness is two different things); on a pasted copy whose rebuild fails it says so', () => {
  const d = fixture(), r = card(d, 'lumasplit'); assert.equal(r.ok, true, r.error);
  const id = r.data.targetId, liveSoft0 = d.g.DoveBridge.clean(meta(d, id).params).softness;
  const a = d.dispatch('adapt', {targetId:id, compId:d.c.id, params:{distance:45, angle:0, threshold:50, softness:77}}); assert.equal(a.ok, true, a.error);
  assert.equal(d.g.DoveBridge.clean(meta(d, id).params).softness, liveSoft0, 'the live softness is not the card\'s'); assert.notEqual(d.g.DoveBridge.clean(meta(d, id).params).softness, 77); assert.equal(meta(d, id).adapter.params.softness, 15, 'the writer\'s kept');
  const w = card(d, 'whip'); assert.equal(w.ok, true, w.error); const host = layerOf(d, w.data.targetId), copy = pasted(d, host), fx0 = meta(d, host.id).adapter.assets.fx;
  d.fail('effect', 'CC RepeTile');
  const bad = d.dispatch('adapt', {targetId:copy.id, compId:d.c.id, params:{shift:60, angle:0}}); d.fail('effect', null);
  assert.equal(bad.ok, false); assert.equal(bad.rolledBack, false); assert.match(bad.error, /重新适配已改好主参数，但特效合成没能重建/); assert.match(bad.error, /刷新/);
  assert.equal(read(d, copy.id).data.code, 'FX_STALE'); assert.equal(read(d, host.id).data.state, 'ready'); assert.equal(meta(d, host.id).adapter.assets.fx, fx0);
  const f = d.refresh(copy.id, d.c.id); assert.equal(f.ok, true, f.error); assert.equal(read(d, f.data.targetId).data.state, 'ready');
});


test('Next crossing effects leave the source untouched at zero without freezing transition progress',()=>{
 for(const type of ['cardflip','gradientwipe','cells']){
  const d=fixture(),r=card(d,type); assert.equal(r.ok,true,r.error);
  const m=meta(d,r.data.targetId),out=d.project.itemByID(m.assets.output);
  const prop=out.layer(FX).property('ADBE Transform Group').property('ADBE Opacity');
  assert.ok(prop.expression?.includes('effect("M")'),type);
  for(const strength of [0,25,100,200]){
   const v=require('node:vm').runInNewContext(prop.expression,{Math,thisComp:{layer:()=>({effect:()=>()=>strength})}});
   assert.equal(v,Math.min(100,strength));
  }
 }
});


// An 8-card bypass can appear correct on a flat or static marker. On the
// moving cut in ae401 all ten covered frames differed with Master at zero.
const continuous = ['timeslice','datamosh','lumasplit','pixelstretch','whip','zoom','fracture','weather'];
function cleanClips(d,remap=true) {
 for(const shot of [d.A,d.B]){
  const g=shot.property('ADBE Transform Group');
  for(const [k,v] of Object.entries({'ADBE Anchor Point':[960,540],'ADBE Position':[960,540],'ADBE Scale':[100,100],'ADBE Rotate Z':0,'ADBE Opacity':100}))g.property(k).setValue(v);
  shot.source.mainSource.hasAlpha=false;shot.source.frameDuration=1/24;shot.hasAudio=true;
  if(remap){
   shot.timeRemapEnabled=true;const q=shot.property('ADBE Time Remapping');q.canSetExpression=true;
   q.setValueAtTime(shot.inPoint,1);q.setValueAtTime(shot.outPoint,4);q.valueAtTime=t=>1+(t-shot.inPoint)*1.5;
  }
 }
 return d;
}
function coverAlpha(d,m,v){
 const prop=item(d,m.assets.output).layer(FX).property('ADBE Transform Group').property('ADBE Opacity');
 assert.match(String(prop.expression),/effect\("M"\)/);
 return require('node:vm').runInNewContext(prop.expression,{Math,thisComp:{layer:()=>({effect:()=>()=>({valueOf:()=>v,valueAtTime:()=>100})})}});
}
for(const kind of continuous)test(kind+' gates the whole effect at master zero, including on a moving edit',()=>{
 const d=cleanClips(fixture()),r=card(d,kind);assert.ok(r.ok,r.error);
 const m=meta(d,r.data.targetId);
 assert.equal(coverAlpha(d,m,0),0);assert.equal(coverAlpha(d,m,-5),0);assert.equal(coverAlpha(d,m,100),100);
 assert.equal(coverAlpha(d,m,43),100,'preserve the full-peak sweep including when the current frame is below 100');
 assert.equal(m.adapter.stream.kind,'clips');assert.equal(r.data.adapter.input,'clips');
 const s=item(d,m.adapter.assets.s);
 for(const src of [d.A,d.B]){
  const c=named(s,src.name);
  assert.ok(c&&c!==src);assert.equal(c.source.id,src.source.id);
  assert.equal(c.inPoint,src.inPoint);assert.equal(c.outPoint,src.outPoint);assert.equal(c.startTime,src.startTime);
  assert.ok(c.timeRemapEnabled);assert.equal(c.audioEnabled,false);assert.equal(src.audioEnabled,true);
 }
});
test('an opaque straight shot uses one actual source and no added cut',()=>{
 const d=cleanClips(fixture(8,1),false),r=card(d,'whip');
 assert.ok(r.ok,r.error);const m=meta(d,r.data.targetId);
 const s=item(d,m.adapter.assets.s);assert.equal(s.numLayers,1);
 assert.equal(s.layer(1).source.id,d.A.source.id);assert.equal(s.layer(1).audioEnabled,false);
 assert.equal(m.adapter.stream.first,0);assert.equal(m.adapter.stream.end,2);
 const x=update(d,r.data.targetId,{shift:20});assert.ok(x.ok,x.error);
 assert.equal(meta(d,r.data.targetId).adapter.assets.s,s.id);
});
test('unsafe clip shortcuts keep their own scoped input, full bypass and an explicit cue',()=>{
 for(const mark of [d=>d.A.locked=true,d=>d.A.source.mainSource.hasAlpha=true,d=>d.A.parent=d.B,d=>d.B.motionBlur=true,d=>d.A.property('ADBE Time Remapping').expressionEnabled=true]){
  const d=cleanClips(fixture());mark(d);
  const r=card(d,'whip');assert.ok(r.ok,r.error);
  const m=meta(d,r.data.targetId);
  assert.equal(r.data.adapter.input,'held');assert.ok(!m.adapter.stream);
  assert.equal(coverAlpha(d,m,0),0);assert.equal(coverAlpha(d,m,35),35);
 }
});
test('sequence pictures stay on the existing captured path and still bypass with M=0',()=>{
 const d=cleanClips(fixture()),r=card(d,'zoom',{picture:'sequence'});assert.ok(r.ok,r.error);
 const m=meta(d,r.data.targetId);assert.equal(r.data.adapter.input,'sequence');
 assert.ok(m.adapter.assets.seq);assert.equal(coverAlpha(d,m,0),0);
});
test('a failed second clip copy cannot leave the temporary input in the project',()=>{
 const d=cleanClips(fixture());let count=d.items.length;
 d.B.copyToComp=()=>{throw Error('injected second copy failure')};
 let r=card(d,'zoom');assert.equal(r.ok,false);assert.match(r.error,/copy failure/);
 assert.equal(d.items.length,count);assert.equal(d.transitions().length,0);
});


for(const kind of continuous)test(kind+' protects the final alpha only on a newly verified opaque full-frame pair',()=>{
 const d=cleanClips(fixture()),r=card(d,kind);assert.ok(r.ok,r.error);
 const m=meta(d,r.data.targetId),out=item(d,m.assets.output);
 const post=named(out,'Dove · 后期'),f=effectNamed(post,'Dove Preserve Coverage');
 assert.equal(m.solidPair,1);
 assert.equal(f.property('ADBE Shift Channels-0001').value,9);assert.equal(post.property('ADBE Effect Parade').children.at(-1),f);
 assert.equal(coverAlpha(d,m,0),0);assert.match(post.property('ADBE Transform Group').property('ADBE Opacity').expression,/effect\("M"\)/);
 assert.equal(m.adapter.stream.kind,'clips');
});
test('mask, layered and translucent inputs never acquire an opaque fill, including verified sequences',()=>{
 for(const isSeq of [false,true])for(const mark of [d=>d.A.source.mainSource.hasAlpha=true,d=>d.B.hasTrackMatte=true,d=>d.A.property('ADBE Mask Parade').addProperty('ADBE Mask Atom'),d=>d.c.layers.add(new d.FootageItem('Visible'))]){
   const d=cleanClips(fixture());mark(d);
   const r=card(d,'zoom',isSeq?{picture:'sequence'}:{});assert.ok(r.ok,r.error);
   const m=meta(d,r.data.targetId);assert.ok(!m.solidPair);assert.ok(!effectNamed(named(item(d,m.assets.output),'Dove · 后期'),'Dove Preserve Coverage'));
 }
});

test('sequence coverage stays separate from input routing and requires all four verified tracks',()=>{
 const d=cleanClips(fixture()),r=card(d,'zoom',{picture:'sequence'});assert.ok(r.ok,r.error);
 const m=meta(d,r.data.targetId);
 assert.ok(m.adapter.assets.seq);assert.equal(r.data.adapter.input,'sequence');assert.equal(m.solidPair,1);
 assert.equal(m.data.sha.manifest,m.data.verifiedManifest);assert.ok(m.data.verifiedManifest);
 for(const name of ['mask','dist','depth','motion'])assert.ok(m.assets.data[name]);
 const gate=effectNamed(named(item(d,m.assets.output),'Dove · 后期'),'Dove Preserve Coverage');
 assert.equal(gate.property('ADBE Shift Channels-0001').value,9);
 assert.equal(coverAlpha(d,m,0),0);
});

test('input copies are muted even when AE reports an enabled switch on silent media',()=>{
 const d=cleanClips(fixture());
 for(const shot of [d.A,d.B]){
   shot.hasAudio=false;shot.audioEnabled=true;
   const perform=shot.copyToComp.bind(shot);
   shot.copyToComp=target=>{
     perform(target);const c=target.layer(1);c.hasAudio=false;c.audioEnabled=true;
   };
 }
 const r=card(d,'whip');assert.equal(r.ok,true,r.error);
 const m=meta(d,r.data.targetId),s=item(d,m.adapter.assets.s);
 for(const original of [d.A,d.B]){
   const copy=named(s,original.name);
   assert.equal(original.audioEnabled,true);assert.equal(copy.hasAudio,false);assert.equal(copy.audioEnabled,false);
 }
});
