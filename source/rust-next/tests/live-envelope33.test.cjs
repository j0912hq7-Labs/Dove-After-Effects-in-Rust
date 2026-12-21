'use strict';
// 3.3 (deep) S3: 主强度 on the live engine. M on Dove Control carries one peak key (the truth of master), mirrors as the
// skeleton the expression checks, explicit 同步 / 转自定义 / 恢复, rollback through the journal. The real engine through the
// real entry point (host.jsx) over the AE mock: no pixels, no expression evaluation, no AE.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {edit} = require('./host-harness.cjs');
const EM = require('../Dove/js/envelope-math.js');

const card = {params:{}, preset:{id:'mist', name:'mist'}};
const MREF = 'thisComp.layer("Dove Control").effect("M")(1)', MF = '*(' + MREF + '/100)', PREF = 'thisComp.layer("Dove Control").effect("P")(1)';
const meta = (e, l) => e.g.DoveBridge.metadata(l);
const near = (a, b) => Math.abs(a - b) < 1e-9;
const outOf = (e, l) => e.project.itemByID(meta(e, l).assets.output);
const ctlOf = (e, l) => outOf(e, l).layer('Dove Control');
const fxNamed = (l, name) => l.property('ADBE Effect Parade').children.find(f => f.name === name) || null;
const masterOf = (e, l) => fxNamed(ctlOf(e, l), 'M').property(1);
const keysOf = p => Array.from({length:p.numKeys}, (_, i) => ({time:p.keyTime(i + 1), value:p.keyValue(i + 1), inType:p.keyInInterpolationType(i + 1), outType:p.keyOutInterpolationType(i + 1)}));
function peakKey(p, t) { for (let i = 1; i <= p.numKeys; i++) if (Math.abs(p.keyTime(i) - t) < 1e-8) return i; return 0; }
function make(e, extra = {}) { e.select(); e.c.time = 3; const r = e.card({...card, compId:e.c.id, atCti:true, frames:12, ...extra}); assert.equal(r.ok, true, r.error); return r; }
const first = e => e.transitions()[0];
const read = (e, T) => e.dispatch('read', {targetId:T.id, compId:e.c.id});
const update = (e, T, sig, params) => e.dispatch('update', {targetId:T.id, compId:e.c.id, expectSig:sig, params});
// R1b: the ease of every key (temporal ease pairs, continuous, auto-bezier; arrays of this realm, as framesOf), the P expression's
// warp onto the anchor (js/peak-time.js code: its H(...) hermite), the four actions as the panel sends them
const easeOf = p => Array.from({length:p.numKeys}, (_, i) => ({in:Array.from(p.keyInTemporalEase(i + 1), k => [k.speed, k.influence]), out:Array.from(p.keyOutTemporalEase(i + 1), k => [k.speed, k.influence]), continuous:p.keyTemporalContinuous(i + 1), autoBezier:p.keyTemporalAutoBezier(i + 1)}));
const pExpr = (e, T) => fxNamed(ctlOf(e, T), 'P').property(1).expression;
const warped = s => s.indexOf('function H(') >= 0;
const act = (e, T, action, sig) => e.dispatch(action, {targetId:T.id, compId:e.c.id, expectSig:sig});
// the mirrors as Dove writes them: the skeleton of the peak as AE stored it (float32), every key LINEAR
function assertSkeleton(mp, plan, peak) {
  const skel = EM.keyframes(plan, peak);
  assert.equal(mp.numKeys, skel.length);
  skel.forEach((k, i) => {
    assert.ok(near(mp.keyTime(i + 1), k.time), 'key ' + i + ' at ' + k.time);
    assert.equal(mp.keyValue(i + 1), Math.fround(k.value), 'key ' + i + ' value');
    assert.equal(mp.keyInInterpolationType(i + 1), 'LINEAR'); assert.equal(mp.keyOutInterpolationType(i + 1), 'LINEAR');
  });
}
function countUndo(e) { const n = {groups:0}; e.context.app.beginUndoGroup = () => n.groups++; return n; }
// S3b: the plan spans the transition's actual window (m.window: S1's anchorWindow puts round((n-1)*peak/100) frames before the
// anchor, a beat window lies where the beat put it), the peak key at the peak (the beat, else the anchor, else the cut). The
// knots as live.jsx windowPlan makes them: the window's first and last frames, half-way to the peak on each side, the peak.
function windowPlan(first, peak, last, fd) {
  const cands = [first, first + Math.floor((peak - first) / 2), peak, peak + Math.ceil((last - peak) / 2), last];
  const knots = cands.filter((f, i) => !i || f > cands[i - 1]);
  return {frameDuration:fd, firstFrame:first, peakFrame:peak, lastFrame:last, start:first * fd, peak:peak * fd, end:last * fd, knots};
}
function planOf(e, m) { const fd = e.c.frameDuration, peak = typeof m.peak === 'number' ? m.peak : (typeof m.anchor === 'number' ? m.anchor : m.cut); return windowPlan(Math.round(m.window[0] / fd), Math.round(peak / fd), Math.round(m.window[1] / fd), fd); }
// the window as frames, an array of this realm (the metadata's arrays come from the engine's vm context: deepEqual would refuse them)
const framesOf = (e, m) => [Math.round(m.window[0] / e.c.frameDuration), Math.round(m.window[1] / e.c.frameDuration)];
// the plan recorded with the transition spans the window, its first and last keys sit on the window's first and last frames,
// and the bell is 0 on those frames, above 0 one frame in, 1 at the peak (M neither vanishes early nor lingers)
function assertWindowPlan(e, m, mp) {
  const plan = planOf(e, m), fd = e.c.frameDuration, stored = m.envelope.plan;
  assert.equal(JSON.stringify(stored.knots), JSON.stringify(plan.knots), 'knots from the window ' + framesOf(e, m));
  assert.ok(near(stored.start, m.window[0]), 'plan.start = window start'); assert.ok(near(stored.end, m.window[1]), 'plan.end = window end');
  assert.equal(stored.firstFrame, plan.firstFrame); assert.equal(stored.lastFrame, plan.lastFrame); assert.equal(stored.peakFrame, plan.peakFrame); assert.ok(near(stored.peak, plan.peak));
  assert.equal(stored.requestedFrames, plan.lastFrame - plan.firstFrame + 1); assert.equal(stored.effectiveFrames, stored.requestedFrames);
  assert.ok(near(mp.keyTime(1), m.window[0]), 'first key on the window first frame'); assert.ok(near(mp.keyTime(mp.numKeys), m.window[1]), 'last key on the window last frame');
  assert.equal(EM.envelope(m.window[0], stored), 0); assert.equal(EM.envelope(m.window[1], stored), 0); assert.equal(EM.envelope(stored.peak, stored), 1);
  assert.ok(EM.envelope(m.window[0] + fd, stored) > 0, 'alive one frame after the window start'); assert.ok(EM.envelope(m.window[1] - fd, stored) > 0, 'alive one frame before the window end');
  return plan;
}

test('(a) a new live card: M on Dove Control, keys at the plan knots, the peak key at the anchor = 100, the compiled expression, m.envelope', () => {
  const e = edit(), fd = e.c.frameDuration;
  const r = make(e), T = first(e), m = meta(e, T), mp = masterOf(e, T);
  // S1's window for this card: frames 66..77 around the anchor 72 (6 before, 5 after), not timePlan's 67..78 (S3b)
  assert.deepEqual(framesOf(e, m), [66, 77]); assert.ok(near(m.anchor, 3)); assert.equal(m.peak, null);
  assert.ok(m.envelope); const plan = assertWindowPlan(e, m, mp); assert.equal(m.envelope.plan.peak, 3); assert.equal(m.envelope.linked, true);
  assert.deepEqual(plan.knots, [66, 69, 72, 75, 77]); assert.equal(m.envelope.plan.boundaryPolicy, 'window');
  assertSkeleton(mp, plan, 100);
  const pk = peakKey(mp, 3); assert.equal(pk, plan.knots.indexOf(plan.peakFrame) + 1); assert.equal(mp.keyValue(pk), 100);
  assert.equal(mp.expression, EM.compile(plan, m.envelope.managedKeys, ''));
  assert.equal(mp.expression, m.envelope.expression);
  assert.match(mp.expression, /DoveEnvelope\/1/);
  m.envelope.managedKeys.forEach((k, i) => {
    assert.ok(near(k.time, plan.knots[i] * fd));
    if (i + 1 === pk) { assert.equal(k.role, 'peak'); assert.equal(k.value, undefined); }
    else { assert.equal(k.role, 'mirror'); assert.equal(k.value, mp.keyValue(i + 1)); assert.ok(k.rawBinary && typeof k.rawBinary.mantissa === 'number'); }
  });
  // the reply: the envelope state and master = the peak key
  assert.deepEqual(r.data.envelope, {state:'linked', pendingSync:false, peak:100, time:3});
  assert.equal(r.data.params.master, 100);
  const st = read(e, T); assert.equal(st.ok, true, st.error); assert.equal(st.data.state, 'ready'); assert.equal(st.data.envelope.state, 'linked');
  // P, E and G are what they were: no M in the progress
  for (const name of ['P', 'E', 'G']) assert.ok(fxNamed(ctlOf(e, T), name).property(1).expression.indexOf('effect("M")') < 0, name);
});

test('(a) the peak at the composition\'s last frame has no room on one side: a constant M, no keys, state unavailable, the card is made', () => {
  const e = edit(), fd = e.c.frameDuration;
  e.select(); e.c.time = 8 - fd;
  const r = e.card({...card, compId:e.c.id, atCti:true, frames:12});
  assert.equal(r.ok, true, r.error);
  const T = first(e), m = meta(e, T), mp = masterOf(e, T);
  assert.ok(near(m.anchor, 8 - fd)); assert.equal(m.envelope, null);
  assert.equal(mp.numKeys, 0); assert.equal(mp.value, 100); assert.equal(mp.expression, '');
  // R1b (S3 review I5): said as a constant M (the panel's state line, the four actions), not as a 2.8.5 transition
  assert.deepEqual(r.data.envelope, {state:'unavailable', pendingSync:false, peak:null, time:null, constant:true});
  // the intensities still read the (constant) M; its value follows the param
  const flash = outOf(e, T).layer('Dove · 闪白').property('ADBE Transform Group').property('ADBE Opacity');
  assert.ok(flash.expression.indexOf(MF) > 0, flash.expression);
  const u = update(e, T, r.data.sig, {master:60, flash:40}); assert.equal(u.ok, true, u.error);
  assert.equal(mp.value, 60); assert.equal(mp.numKeys, 0); assert.equal(u.data.params.master, 60);
  for (const action of ['syncEnvelope', 'customEnvelope', 'restoreEnvelope', 'locatePeak']) { const d = act(e, T, action, u.data.sig); assert.equal(d.code, 'ENVELOPE_UNAVAILABLE', action); assert.match(d.error, /主峰在转场边缘，没有两侧余量，主强度按常数生效/, action); }
});

test('(b) 主强度 3 → 6 → 0 → 3: the peak key follows, the mirrors follow while linked, one undo step for params and keys', () => {
  const e = edit(); make(e);
  const T = first(e), mp = masterOf(e, T), pk = peakKey(mp, 3), undo = countUndo(e);
  let sig = read(e, T).data.sig;
  for (const v of [3, 6, 0, 3]) {
    undo.groups = 0;
    const u = update(e, T, sig, {master:v});
    assert.equal(u.ok, true, u.error); assert.equal(undo.groups, 1, 'one undo step');
    assert.equal(mp.keyValue(pk), v);
    assert.equal(u.data.params.master, v); assert.deepEqual(u.data.envelope, {state:'linked', pendingSync:false, peak:v, time:3});
    const m = meta(e, T); assert.equal(m.params.master, v);
    assertWindowPlan(e, m, mp);
    assertSkeleton(mp, m.envelope.plan, v);
    assert.equal(mp.expression, m.envelope.expression); assert.equal(mp.expression, EM.compile(m.envelope.plan, m.envelope.managedKeys, ''));
    sig = u.data.sig;
  }
  // the same value again: nothing moves, still one step for the params
  const same = update(e, T, sig, {master:3, flow:30}); assert.equal(same.ok, true, same.error); assert.equal(mp.keyValue(pk), 3); assert.equal(same.data.params.flow, 30);
});

test('(b) a change that needs a new revision (slices) with a master change: the new OUT carries the moved peak; a new window moves the plan', () => {
  const e = edit(); make(e);
  const T = first(e), out0 = outOf(e, T).id;
  let r = update(e, T, read(e, T).data.sig, {mapSlices:30, master:40}); assert.equal(r.ok, true, r.error);
  assert.notEqual(outOf(e, T).id, out0, 'a new revision');
  let mp = masterOf(e, T), m = meta(e, T);
  assert.equal(mp.keyValue(peakKey(mp, 3)), 40); assertSkeleton(mp, m.envelope.plan, 40); assert.deepEqual(r.data.envelope, {state:'linked', pendingSync:false, peak:40, time:3});
  r = update(e, T, r.data.sig, {durationFrames:20}); assert.equal(r.ok, true, r.error);
  mp = masterOf(e, T); m = meta(e, T);
  // the new window (windowAt: 20 frames, 10 before the anchor) and the plan on it, not timePlan's 63..82 (S3b)
  assert.equal(m.envelope.plan.requestedFrames, 20); assert.deepEqual(framesOf(e, m), [62, 81]); assert.deepEqual(assertWindowPlan(e, m, mp).knots, [62, 67, 72, 77, 81]);
  assert.equal(mp.keyValue(peakKey(mp, 3)), 40); assertSkeleton(mp, m.envelope.plan, 40); assert.equal(mp.expression, m.envelope.expression);
  assert.equal(r.data.envelope.state, 'linked');
});

test('(b) an asymmetric window (peak 30: 3 frames before the anchor, 8 after): the plan spans the window, the peak key at the anchor; peak 70 moves the window and the plan with it', () => {
  const e = edit(), fd = e.c.frameDuration;
  const r = make(e, {params:{peak:30}}), T = first(e), m = meta(e, T), mp = masterOf(e, T);
  assert.equal(m.params.peak, 30); assert.deepEqual(framesOf(e, m), [69, 80]); assert.ok(near(m.anchor, 3)); assert.equal(m.peak, null);
  const plan = assertWindowPlan(e, m, mp);
  assert.deepEqual(plan.knots, [69, 70, 72, 76, 80]); assert.equal(m.envelope.plan.peak, 3);
  const pk = peakKey(mp, 3); assert.equal(pk, 3); assert.equal(mp.keyValue(pk), 100);
  assertSkeleton(mp, plan, 100);
  assert.equal(mp.expression, EM.compile(plan, m.envelope.managedKeys, '')); assert.equal(mp.expression, m.envelope.expression);
  assert.deepEqual(r.data.envelope, {state:'linked', pendingSync:false, peak:100, time:3}); assert.equal(r.data.params.master, 100);
  // the slider moves the peak key; the mirrors follow the window's plan
  const u = update(e, T, r.data.sig, {master:40}); assert.equal(u.ok, true, u.error);
  assert.equal(mp.keyValue(pk), 40); assertWindowPlan(e, meta(e, T), mp); assertSkeleton(mp, meta(e, T).envelope.plan, 40);
  // the other way round (peak 70: 8 frames before the anchor, 3 after): the window moves and the plan with it, the peak key kept
  const v = update(e, T, u.data.sig, {peak:70}); assert.equal(v.ok, true, v.error);
  const m2 = meta(e, T), mp2 = masterOf(e, T);
  assert.equal(m2.params.peak, 70); assert.deepEqual(framesOf(e, m2), [64, 75]); assert.equal(m2.params.durationFrames, 12);
  assert.deepEqual(assertWindowPlan(e, m2, mp2).knots, [64, 68, 72, 74, 75]);
  assert.equal(mp2.keyValue(peakKey(mp2, 3)), 40); assertSkeleton(mp2, m2.envelope.plan, 40); assert.equal(mp2.expression, m2.envelope.expression);
  assert.deepEqual(v.data.envelope, {state:'linked', pendingSync:false, peak:40, time:3});
});

test('(b) an anchored pair card (CTI 50, cut 48): the window stays around the anchor through edits, the plan of M and the warp of P with it; no room is refused before any write; 刷新 keeps the anchor (R1b, S3b review)', () => {
  const e = require('./host-harness.cjs').editablePair(), fd = e.c.frameDuration;
  e.select(); e.c.time = 50 / 24;
  const r = e.card({...card, compId:e.c.id, atCti:true, frames:12}); assert.equal(r.ok, true, r.error);
  let T = first(e), m = meta(e, T), mp = masterOf(e, T);
  assert.deepEqual(framesOf(e, m), [44, 55]); assert.ok(near(m.anchor, 50 / 24)); assert.ok(near(m.peak, 50 / 24)); assert.ok(near(m.cut, 2)); assert.equal(m.aId, e.A.id); assert.equal(m.params.peak, 55);
  assert.deepEqual(assertWindowPlan(e, m, mp).knots, [44, 47, 50, 53, 55]); assert.ok(near(m.envelope.plan.peak, 50 / 24));
  const p0 = pExpr(e, T); assert.ok(warped(p0), 'P warped onto the anchor');
  assert.deepEqual(r.data.envelope, {state:'linked', pendingSync:false, peak:100, time:50 * fd});
  // a longer window: 10 frames before the anchor (p.peak 55), the plan on it, the peak and the warp kept (not 38..57 around the cut)
  let u = update(e, T, r.data.sig, {durationFrames:20}); assert.equal(u.ok, true, u.error);
  m = meta(e, T); mp = masterOf(e, T);
  assert.deepEqual(framesOf(e, m), [40, 59]); assert.ok(near(m.peak, 50 / 24)); assert.ok(near(m.anchor, 50 / 24));
  assert.deepEqual(assertWindowPlan(e, m, mp).knots, [40, 45, 50, 55, 59]); assert.ok(near(m.envelope.plan.peak, 50 / 24)); assertSkeleton(mp, m.envelope.plan, 100);
  assert.ok(warped(pExpr(e, T)), 'P still warped'); assert.notEqual(pExpr(e, T), p0, 'the new window in P');
  assert.deepEqual(u.data.envelope, {state:'linked', pendingSync:false, peak:100, time:50 * fd});
  // 切点位置 30 at 12 frames: 3 frames before the anchor (not 45..56 around the cut)
  u = update(e, T, u.data.sig, {durationFrames:12, peak:30}); assert.equal(u.ok, true, u.error);
  m = meta(e, T); mp = masterOf(e, T);
  assert.deepEqual(framesOf(e, m), [47, 58]); assert.ok(near(m.peak, 50 / 24)); assert.deepEqual(assertWindowPlan(e, m, mp).knots, [47, 48, 50, 54, 58]); assert.ok(warped(pExpr(e, T)));
  // 4 frames cannot hold the anchor and the cut: refused, nothing written (no window of 46..49 with the old keys left on 44..55)
  const keys0 = keysOf(mp), comment0 = T.comment, sig0 = u.data.sig;
  const short = update(e, T, sig0, {durationFrames:4}); assert.equal(short.ok, false); assert.equal(short.code, 'TOO_SHORT'); assert.match(short.error, /时间指示器和切点/);
  assert.deepEqual(keysOf(mp), keys0); assert.equal(T.comment, comment0); assert.equal(read(e, T).data.sig, sig0); assert.deepEqual(framesOf(e, meta(e, T)), [47, 58]);
  // 刷新 (the time indicator elsewhere) keeps the anchor: the window and the plan as built, the warp too
  e.c.time = 1;
  const rf = e.refresh(T.id, e.c.id); assert.equal(rf.ok, true, rf.error);
  T = first(e); m = meta(e, T); mp = masterOf(e, T);
  assert.ok(near(m.anchor, 50 / 24)); assert.ok(near(m.peak, 50 / 24)); assert.ok(near(m.cut, 2)); assert.deepEqual(framesOf(e, m), [47, 58]);
  assert.deepEqual(assertWindowPlan(e, m, mp).knots, [47, 48, 50, 54, 58]); assert.ok(near(m.envelope.plan.peak, 50 / 24)); assert.ok(warped(pExpr(e, T)));
  assert.deepEqual(rf.data.envelope, {state:'linked', pendingSync:false, peak:100, time:50 * fd});
});

test('(b) a beat window (t0 45, t1 58, beat 52) on the CTI-50 pair card: the plan spans the beat window with its peak at the beat; a dropped beat goes back to the anchor window', () => {
  const e = require('./host-harness.cjs').editablePair(), fd = e.c.frameDuration;
  e.select(); e.c.time = 50 / 24;
  // (R2b: the beat carries its cut, as a real analysis does; js/peak-time.js resize reads it on a length edit)
  const r = e.card({...card, compId:e.c.id, atCti:true, frames:12, beat:{synced:true, t0:45 / 24, t1:58 / 24, peak:52 / 24, cut:2}}); assert.equal(r.ok, true, r.error);
  const T = first(e), m = meta(e, T), mp = masterOf(e, T);
  assert.deepEqual(framesOf(e, m), [45, 58]); assert.ok(near(m.peak, 52 / 24)); assert.ok(near(m.anchor, 50 / 24)); assert.ok(near(m.cut, 2)); assert.equal(m.params.durationFrames, 14); assert.equal(m.params.peak, 54);
  assert.deepEqual(assertWindowPlan(e, m, mp).knots, [45, 48, 52, 55, 58]); assert.ok(near(m.envelope.plan.peak, 52 / 24));
  assert.equal(peakKey(mp, 52 / 24), 3); assert.equal(mp.keyValue(3), 100); assertSkeleton(mp, m.envelope.plan, 100);
  assert.deepEqual(r.data.envelope, {state:'linked', pendingSync:false, peak:100, time:52 * fd});
  // (R2b, R1b review nit 3) a length edit on the beat window keeps the beat as the peak (beatResize): 20 frames around it, the
  // plan and the peak key on the beat; back to 14 the window is the beat's again
  let u = update(e, T, r.data.sig, {durationFrames:20}); assert.equal(u.ok, true, u.error);
  let mL = meta(e, T), mpL = masterOf(e, T);
  assert.equal(mL.params.durationFrames, 20); assert.equal(framesOf(e, mL)[1] - framesOf(e, mL)[0], 19); assert.ok(near(mL.peak, 52 / 24)); assert.ok(near(mL.cut, 2)); assert.ok(mL.timing && mL.timing.synced);
  assert.ok(near(mL.envelope.plan.peak, 52 / 24)); assertWindowPlan(e, mL, mpL); assertSkeleton(mpL, mL.envelope.plan, 100); assert.equal(mpL.keyValue(peakKey(mpL, 52 / 24)), 100);
  assert.deepEqual(u.data.envelope, {state:'linked', pendingSync:false, peak:100, time:52 * fd});
  u = update(e, T, u.data.sig, {durationFrames:14}); assert.equal(u.ok, true, u.error);
  mL = meta(e, T); assert.deepEqual(framesOf(e, mL), [45, 58]); assert.deepEqual(assertWindowPlan(e, mL, masterOf(e, T)).knots, [45, 48, 52, 55, 58]);
  // the beat dropped (live.update's beat null; no panel path sends it today): the anchor window (7 of 14 frames before the
  // anchor at 切点位置 54), its peak the anchor again, not a window centred on the cut (41..54)
  e.g.DoveLive.update(T, {}, null, null, null);
  const m2 = meta(e, T), mp2 = masterOf(e, T);
  assert.equal(m2.timing, null); assert.deepEqual(framesOf(e, m2), [43, 56]); assert.ok(near(m2.peak, 50 / 24));
  assert.deepEqual(assertWindowPlan(e, m2, mp2).knots, [43, 46, 50, 53, 56]); assertSkeleton(mp2, m2.envelope.plan, 100);
  assert.deepEqual(read(e, T).data.envelope, {state:'linked', pendingSync:false, peak:100, time:50 * fd});
});

test('(b) shot B trimmed to before the time indicator: a length edit says so (NO_FRAMES) and writes nothing (R2b, R1b review nit 1)', () => {
  const e = edit(); e.select(); e.c.time = 50 / 24;
  const r = e.card({...card, compId:e.c.id, atCti:true, frames:12}); assert.equal(r.ok, true, r.error);
  const T = first(e), mp = masterOf(e, T), keys0 = keysOf(mp), comment0 = T.comment;
  e.B.outPoint = 49 / 24;   // the user trims B: its last frame is 48, the anchor 50 is beyond it
  assert.equal(e.g.DoveBridge.status(T).state, 'ready');
  const u = update(e, T, r.data.sig, {durationFrames:14});
  assert.equal(u.ok, false); assert.equal(u.code, 'NO_FRAMES'); assert.match(u.error, /时间指示器所在的位置已不在这两段镜头上/); assert.doesNotMatch(u.error, /时间指示器前后没有可用画面/);
  assert.deepEqual(keysOf(mp), keys0); assert.equal(T.comment, comment0); assert.equal(read(e, T).data.sig, r.data.sig); assert.deepEqual(framesOf(e, meta(e, T)), [44, 55]);
});

test('(c) the peak key edited in AE: a read reports linked + pendingSync + the new peak as master, writes nothing; 同步 rescales the mirrors', () => {
  const e = edit(); make(e);
  const T = first(e), mp = masterOf(e, T), pk = peakKey(mp, 3), before = keysOf(mp), sig0 = read(e, T).data.sig;
  mp.setValueAtKey(pk, 50);
  let r = read(e, T); assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.data.envelope, {state:'linked', pendingSync:true, peak:50, time:3}); assert.equal(r.data.params.master, 50);
  assert.notEqual(r.data.sig, sig0, 'the signature covers the keys: the panel reads again instead of writing over');
  keysOf(mp).forEach((k, i) => { if (i + 1 !== pk) assert.equal(k.value, before[i].value, 'mirror ' + i + ' untouched by the read'); });
  // a panel write made for the layer as it was before the edit is refused; an unrelated edit keeps the peak and the mirrors
  assert.equal(update(e, T, sig0, {flow:40}).code, 'TARGET_CHANGED');
  const u = update(e, T, r.data.sig, {flow:40}); assert.equal(u.ok, true, u.error);
  assert.equal(mp.keyValue(pk), 50); assert.equal(meta(e, T).params.master, 50); assert.equal(u.data.params.flow, 40);
  assert.deepEqual(u.data.envelope, {state:'linked', pendingSync:true, peak:50, time:3});
  keysOf(mp).forEach((k, i) => { if (i + 1 !== pk) assert.equal(k.value, before[i].value, 'mirror ' + i + ' untouched by the edit'); });
  // 同步关键帧数值: one undo step, the mirrors from the peak, nothing pending
  const undo = countUndo(e);
  const s = e.dispatch('syncEnvelope', {targetId:T.id, compId:e.c.id, expectSig:u.data.sig});
  assert.equal(s.ok, true, s.error); assert.equal(undo.groups, 1);
  assert.deepEqual(s.data.envelope, {state:'linked', pendingSync:false, peak:50, time:3}); assert.equal(s.data.params.master, 50);
  assertSkeleton(mp, meta(e, T).envelope.plan, 50);
  assert.equal(mp.expression, meta(e, T).envelope.expression);
  // 同步 with nothing pending changes nothing, and opens no undo group (R1b, S3 review I10)
  undo.groups = 0;
  const again = e.dispatch('syncEnvelope', {targetId:T.id, compId:e.c.id, expectSig:s.data.sig}); assert.equal(again.ok, true, again.error); assert.equal(again.data.sig, s.data.sig); assert.equal(undo.groups, 0, 'no undo group for a no-op');
  // an interpolation changed by hand (a tangent in AE) is a custom curve too (R1b, S3 review I1): master is refused, the keys untouched
  mp.setInterpolationTypeAtKey(pk, 'BEZIER', 'BEZIER');
  const kept = keysOf(mp), ci = read(e, T); assert.deepEqual(ci.data.envelope, {state:'custom', pendingSync:false, peak:50, time:3});
  assert.equal(update(e, T, ci.data.sig, {master:60}).code, 'CUSTOM_CURVE'); assert.deepEqual(keysOf(mp), kept); assert.equal(mp.keyValue(pk), 50);
  assert.equal(e.dispatch('syncEnvelope', {targetId:T.id, compId:e.c.id, expectSig:ci.data.sig}).code, 'CUSTOM_CURVE'); assert.deepEqual(keysOf(mp), kept);
  mp.setInterpolationTypeAtKey(pk, 'LINEAR', 'LINEAR'); assert.equal(read(e, T).data.envelope.state, 'linked');
  mp.setInterpolationTypeAtKey(1, 'LINEAR', 'HOLD'); assert.equal(read(e, T).data.envelope.state, 'custom', 'an out interpolation counts too');
  mp.setInterpolationTypeAtKey(1, 'LINEAR', 'LINEAR'); assert.equal(read(e, T).data.envelope.state, 'linked');
  // a mirror edited by hand is a custom curve: 同步 is refused, the mirror stays
  mp.setValueAtKey(pk - 1, 2);
  const c = read(e, T); assert.equal(c.data.envelope.state, 'custom'); assert.equal(c.data.envelope.pendingSync, false);
  const refused = e.dispatch('syncEnvelope', {targetId:T.id, compId:e.c.id, expectSig:c.data.sig}); assert.equal(refused.code, 'CUSTOM_CURVE'); assert.equal(mp.keyValue(pk - 1), 2);
});

test('(d) 转为自定义曲线 bakes LINEAR keys and drops the expression; master is refused, other params edit; 恢复比例联动 relinks from the peak key', () => {
  const e = edit(); make(e);
  const T = first(e), mp = masterOf(e, T), undo = countUndo(e);
  let sig = read(e, T).data.sig;
  const c = e.dispatch('customEnvelope', {targetId:T.id, compId:e.c.id, expectSig:sig});
  assert.equal(c.ok, true, c.error); assert.equal(undo.groups, 1);
  assert.deepEqual(c.data.envelope, {state:'custom', pendingSync:false, peak:100, time:3}); assert.equal(c.data.params.master, 100);
  let m = meta(e, T); assert.equal(m.envelope.linked, false);
  const baked = EM.bake(m.envelope.plan, 100, 0.1);
  assert.equal(m.envelope.tolerance, 0.1); assert.equal(m.envelope.bakeErrorBound, baked.maxErrorBound);
  assert.equal(mp.expression, ''); assert.equal(mp.numKeys, baked.keys.length);
  baked.keys.forEach((k, i) => { assert.ok(near(mp.keyTime(i + 1), k.time)); assert.equal(mp.keyValue(i + 1), Math.fround(k.value)); assert.equal(mp.keyInInterpolationType(i + 1), 'LINEAR'); });
  const kept = keysOf(mp);
  // master is refused (CUSTOM_CURVE), the keys untouched; other params still edit; 同步 is refused
  const refused = update(e, T, c.data.sig, {master:60}); assert.equal(refused.code, 'CUSTOM_CURVE'); assert.deepEqual(keysOf(mp), kept);
  const u = update(e, T, c.data.sig, {flow:40}); assert.equal(u.ok, true, u.error); assert.equal(u.data.params.flow, 40); assert.equal(u.data.envelope.state, 'custom'); assert.deepEqual(keysOf(mp), kept);
  assert.equal(e.dispatch('syncEnvelope', {targetId:T.id, compId:e.c.id, expectSig:u.data.sig}).code, 'CUSTOM_CURVE');
  // the peak key moved by hand in the custom curve: 恢复 relinks from it
  mp.setValueAtKey(peakKey(mp, 3), 70);
  sig = read(e, T).data.sig;
  undo.groups = 0;
  const r = e.dispatch('restoreEnvelope', {targetId:T.id, compId:e.c.id, expectSig:sig});
  assert.equal(r.ok, true, r.error); assert.equal(undo.groups, 1);
  assert.deepEqual(r.data.envelope, {state:'linked', pendingSync:false, peak:70, time:3}); assert.equal(r.data.params.master, 70);
  m = meta(e, T); assert.equal(m.envelope.linked, true);
  assertSkeleton(mp, m.envelope.plan, 70); assert.equal(mp.expression, m.envelope.expression); assert.equal(mp.expression, EM.compile(m.envelope.plan, m.envelope.managedKeys, ''));
  // 恢复 on a linked, synced skeleton changes nothing, and opens no undo group (R1b, S3 review I10)
  undo.groups = 0;
  const again = e.dispatch('restoreEnvelope', {targetId:T.id, compId:e.c.id, expectSig:r.data.sig}); assert.equal(again.ok, true, again.error); assert.equal(again.data.sig, r.data.sig); assert.equal(undo.groups, 0, 'no undo group for a no-op');
  // and master edits again
  const back = update(e, T, r.data.sig, {master:30}); assert.equal(back.ok, true, back.error); assert.equal(mp.keyValue(peakKey(mp, 3)), 30);
});

test('(d) a custom curve keeps its keys while the window changes and the plan follows the window; 恢复比例联动 rebuilds on the new window (R1b, S3 review I2)', () => {
  const e = edit(); make(e);
  const T = first(e), mp = masterOf(e, T);
  const c = e.dispatch('customEnvelope', {targetId:T.id, compId:e.c.id, expectSig:read(e, T).data.sig}); assert.equal(c.ok, true, c.error);
  const baked = keysOf(mp);
  const u = update(e, T, c.data.sig, {durationFrames:20}); assert.equal(u.ok, true, u.error);
  let m = meta(e, T);
  assert.deepEqual(framesOf(e, m), [62, 81]); assert.equal(m.envelope.linked, false); assert.equal(u.data.envelope.state, 'custom');
  // the plan spans the new window (its knots as live.jsx makes them, not the old 66..77), the baked keys stay as they were
  assert.equal(JSON.stringify(m.envelope.plan.knots), JSON.stringify([62, 67, 72, 77, 81])); assert.ok(near(m.envelope.plan.start, m.window[0])); assert.ok(near(m.envelope.plan.end, m.window[1]));
  assert.deepEqual(keysOf(mp), baked); assert.equal(mp.expression, '');
  const r = e.dispatch('restoreEnvelope', {targetId:T.id, compId:e.c.id, expectSig:u.data.sig}); assert.equal(r.ok, true, r.error);
  m = meta(e, T); assert.equal(m.envelope.linked, true); assert.deepEqual(r.data.envelope, {state:'linked', pendingSync:false, peak:100, time:3});
  assertWindowPlan(e, m, mp); assertSkeleton(mp, m.envelope.plan, 100); assert.equal(mp.expression, m.envelope.expression);
});

test('(d) a custom curve and a card in place with a new beat (the peak time moves): refused before any write; after 恢复比例联动 the same card relinks on the beat window (R2b, R1b review 4.1)', () => {
  const e = edit(); make(e);
  const T = first(e), mp = masterOf(e, T);
  const c = e.dispatch('customEnvelope', {targetId:T.id, compId:e.c.id, expectSig:read(e, T).data.sig}); assert.equal(c.ok, true, c.error);
  const keys0 = keysOf(mp), comment0 = T.comment, sig0 = read(e, T).data.sig, plan0 = JSON.stringify(meta(e, T).envelope.plan), items0 = e.project.numItems;
  // the same card at the same time indicator with a beat window 68..79 (peak 75, not the anchor's 72): in place (replaceWith → live.update with the beat)
  const beat = {synced:true, t0:68 / 24, t1:79 / 24, peak:75 / 24, cut:3};
  const refused = e.dispatch('prepare', {...card, compId:e.c.id, atCti:true, frames:12, beat});
  assert.equal(refused.ok, false); assert.equal(refused.code, 'CUSTOM_CURVE'); assert.match(refused.error, /主峰时刻要变/); assert.match(refused.error, /恢复比例联动/);
  assert.deepEqual(keysOf(mp), keys0); assert.equal(T.comment, comment0); assert.equal(read(e, T).data.sig, sig0); assert.equal(JSON.stringify(meta(e, T).envelope.plan), plan0);
  assert.equal(e.transitions().length, 1); assert.equal(e.project.numItems, items0); assert.deepEqual(framesOf(e, meta(e, T)), [66, 77]);
  assert.equal(read(e, T).data.envelope.state, 'custom', 'still custom, not unavailable');
  // a length edit (the peak time stays) still goes through on the custom curve, as before
  const len = update(e, T, sig0, {durationFrames:20}); assert.equal(len.ok, true, len.error); assert.equal(len.data.envelope.state, 'custom'); assert.deepEqual(framesOf(e, meta(e, T)), [62, 81]);
  // 恢复比例联动, then the same card: linked on the beat window
  const r = e.dispatch('restoreEnvelope', {targetId:T.id, compId:e.c.id, expectSig:len.data.sig}); assert.equal(r.ok, true, r.error);
  const again = e.dispatch('prepare', {...card, compId:e.c.id, atCti:true, frames:12, beat});
  assert.equal(again.ok, true, again.error); assert.equal(again.data.done, true, 'in place');
  const m = meta(e, T), mp2 = masterOf(e, T);
  assert.deepEqual(framesOf(e, m), [68, 79]); assert.ok(near(m.peak, 75 / 24)); assert.equal(again.data.data.envelope.state, 'linked');
  assertWindowPlan(e, m, mp2); assert.ok(near(m.envelope.plan.peak, 75 / 24)); assertSkeleton(mp2, m.envelope.plan, 100); assert.equal(mp2.keyValue(peakKey(mp2, 75 / 24)), 100);
});

test('(e) 定位峰值关键帧 moves the composition time to the peak and reports it', () => {
  const e = edit(); make(e);
  const T = first(e); e.c.time = 1;
  const r = e.dispatch('locatePeak', {targetId:T.id, compId:e.c.id});
  assert.equal(r.ok, true, r.error); assert.equal(e.c.time, 3); assert.equal(r.data.envelope.time, 3); assert.equal(r.data.targetId, T.id);
});

test('(f) a failure in the middle of the key write: M, its expression and the metadata are put back, the error is reported as rolled back', () => {
  const e = edit(); make(e);
  const T = first(e), mp = masterOf(e, T), keys0 = keysOf(mp), expr0 = mp.expression, comment0 = T.comment, was = read(e, T).data, sig = was.sig;
  const real = mp.setValueAtKey; let calls = 0;
  mp.setValueAtKey = function (i, v) { if (++calls === 2) throw new Error('Injected key failure'); return real.call(this, i, v); };
  const u = update(e, T, sig, {master:6, flow:40});
  assert.equal(u.ok, false); assert.match(u.error, /Injected key failure/); assert.equal(u.rolledBack, true); assert.equal(u.unknownOutcome, false);
  assert.deepEqual(keysOf(mp), keys0); assert.equal(mp.expression, expr0); assert.equal(T.comment, comment0);
  const r = read(e, T); assert.deepEqual(r.data.envelope, {state:'linked', pendingSync:false, peak:100, time:3}); assert.equal(r.data.params.master, 100); assert.equal(r.data.params.flow, was.params.flow); assert.equal(r.data.sig, sig);
  // 同步 failing the same way puts the keys back too
  mp.setValueAtKey = real; mp.setValueAtKey(peakKey(mp, 3), 50);
  const pending = keysOf(mp); calls = 0;
  mp.setValueAtKey = function (i, v) { if (++calls === 2) throw new Error('Injected sync failure'); return real.call(this, i, v); };
  const s = e.dispatch('syncEnvelope', {targetId:T.id, compId:e.c.id, expectSig:read(e, T).data.sig});
  assert.equal(s.ok, false); assert.equal(s.rolledBack, true); assert.deepEqual(keysOf(mp), pending); assert.equal(mp.expression, expr0);
  assert.equal(read(e, T).data.envelope.pendingSync, true);
});

test('(f) a failed 恢复比例联动 after eased keys puts the ease back (R1b, S3 review I3): tangents, continuous, auto-bezier, the types last', () => {
  const e = edit(); make(e);
  const T = first(e), mp = masterOf(e, T);
  const c = e.dispatch('customEnvelope', {targetId:T.id, compId:e.c.id, expectSig:read(e, T).data.sig}); assert.equal(c.ok, true, c.error);
  // the user eases two keys in AE (BEZIER with tangents), marks one continuous and one auto-bezier
  mp.setTemporalEaseAtKey(2, [{speed:10, influence:50}], [{speed:-5, influence:40}]); mp.setTemporalContinuousAtKey(2, true);
  mp.setTemporalEaseAtKey(3, [{speed:0, influence:75}], [{speed:0, influence:75}]); mp.setTemporalAutoBezierAtKey(3, true);
  assert.equal(mp.keyInInterpolationType(2), 'BEZIER'); assert.equal(mp.keyOutInterpolationType(3), 'BEZIER');
  const keys0 = keysOf(mp), ease0 = easeOf(mp), expr0 = mp.expression, comment0 = T.comment;
  assert.equal(read(e, T).data.envelope.state, 'custom');
  const real = mp.setValueAtKey; let calls = 0;
  mp.setValueAtKey = function (i, v) { if (++calls === 2) throw new Error('Injected restore failure'); return real.call(this, i, v); };
  const r = e.dispatch('restoreEnvelope', {targetId:T.id, compId:e.c.id, expectSig:read(e, T).data.sig});
  assert.equal(r.ok, false); assert.match(r.error, /Injected restore failure/); assert.equal(r.rolledBack, true);
  assert.deepEqual(keysOf(mp), keys0); assert.deepEqual(easeOf(mp), ease0); assert.equal(mp.expression, expr0); assert.equal(T.comment, comment0);
  assert.equal(read(e, T).data.envelope.state, 'custom');
  // without the failure the skeleton comes back LINEAR and linked
  mp.setValueAtKey = real;
  const ok = e.dispatch('restoreEnvelope', {targetId:T.id, compId:e.c.id, expectSig:read(e, T).data.sig}); assert.equal(ok.ok, true, ok.error);
  assertSkeleton(mp, meta(e, T).envelope.plan, 100); assert.equal(ok.data.envelope.state, 'linked');
});

test('(f) one ease read AE refuses does not drop the others from the snapshot; a restore that leaves the keys unlike the snapshot is said (RESTORE_MISMATCH) (R2b, R1b review nits)', () => {
  const e = edit(); make(e);
  const T = first(e), mp = masterOf(e, T);
  const c = e.dispatch('customEnvelope', {targetId:T.id, compId:e.c.id, expectSig:read(e, T).data.sig}); assert.equal(c.ok, true, c.error);
  mp.setTemporalEaseAtKey(2, [{speed:10, influence:50}], [{speed:-5, influence:40}]); mp.setTemporalContinuousAtKey(2, true);
  // this AE refuses keyTemporalAutoBezier on the property: the ease and the continuity are still kept and come back
  const realAuto = mp.keyTemporalAutoBezier; mp.keyTemporalAutoBezier = function () { throw new Error('refused'); };
  const easeNoAuto = p => Array.from({length:p.numKeys}, (_, i) => ({in:Array.from(p.keyInTemporalEase(i + 1), k => [k.speed, k.influence]), out:Array.from(p.keyOutTemporalEase(i + 1), k => [k.speed, k.influence]), continuous:p.keyTemporalContinuous(i + 1)}));
  const ease0 = easeNoAuto(mp), keys0 = keysOf(mp);
  const real = mp.setValueAtKey; let calls = 0;
  mp.setValueAtKey = function (i, v) { if (++calls === 2) throw new Error('Injected restore failure'); return real.call(this, i, v); };
  let r = e.dispatch('restoreEnvelope', {targetId:T.id, compId:e.c.id, expectSig:read(e, T).data.sig});
  assert.equal(r.ok, false); assert.equal(r.rolledBack, true); assert.equal(r.unknownOutcome, false);
  assert.deepEqual(keysOf(mp), keys0); assert.deepEqual(easeNoAuto(mp), ease0, 'the ease and the continuity came back');
  assert.equal(read(e, T).data.envelope.state, 'custom');
  // the restore itself leaving the keys unlike the snapshot (this AE drops the continuity): counted as not restored, the reply says so
  mp.keyTemporalAutoBezier = realAuto; calls = 0;
  const realCont = mp.setTemporalContinuousAtKey; mp.setTemporalContinuousAtKey = function () {};
  r = e.dispatch('restoreEnvelope', {targetId:T.id, compId:e.c.id, expectSig:read(e, T).data.sig});
  assert.equal(r.ok, false); assert.equal(r.unknownOutcome, true); assert.equal(r.rolledBack, false); assert.match(r.error, /有 1 处没能恢复/);
  mp.setTemporalContinuousAtKey = realCont; mp.setValueAtKey = real;
});

test('(g Next) custom keys survive 刷新 until an explicit restore, then the peak is kept', () => {
  const e = edit(); make(e);
  let T = first(e), mp = masterOf(e, T);
  const c = e.dispatch('customEnvelope', {targetId:T.id, compId:e.c.id, expectSig:read(e, T).data.sig}); assert.equal(c.ok, true, c.error);
  mp.setValueAtKey(peakKey(mp, 3), 70);
  const denied=e.refresh(T.id,e.c.id); assert.equal(denied.code,'CUSTOM_CURVE');
  assert.equal(T,first(e));assert.equal(read(e,T).data.envelope.state,'custom');assert.equal(mp.keyValue(peakKey(mp,3)),70);
  const allow=e.dispatch('restoreEnvelope',{targetId:T.id,compId:e.c.id,expectSig:read(e,T).data.sig});
  assert.equal(allow.ok,true,allow.error);
  const r = e.refresh(T.id, e.c.id); assert.equal(r.ok, true, r.error);
  assert.deepEqual(Array.from(r.data.notes), []);
  T = first(e); mp = masterOf(e, T);
  assert.equal(r.data.envelope.state, 'linked'); assert.equal(mp.keyValue(peakKey(mp, 3)), 70); assertSkeleton(mp, meta(e, T).envelope.plan, 70); assert.equal(meta(e, T).envelope.linked, true);
  // a linked one says nothing
  const r2 = e.refresh(T.id, e.c.id); assert.equal(r2.ok, true, r2.error); assert.deepEqual(Array.from(r2.data.notes), []);
});

test('(g) 刷新 keeps the master (the peak key, even one moved in AE) and links the new transition; a card in place keeps it too', () => {
  const e = edit(); make(e);
  let T = first(e);
  let u = update(e, T, read(e, T).data.sig, {master:6}); assert.equal(u.ok, true, u.error);
  let r = e.refresh(T.id, e.c.id); assert.equal(r.ok, true, r.error);
  T = first(e); let mp = masterOf(e, T);
  assert.equal(e.transitions().length, 1); assert.equal(mp.keyValue(peakKey(mp, 3)), 6); assert.deepEqual(r.data.envelope, {state:'linked', pendingSync:false, peak:6, time:3}); assert.equal(r.data.params.master, 6);
  assertSkeleton(mp, meta(e, T).envelope.plan, 6);
  // the peak moved in AE, not synced: the refresh takes the peak, not the stored number
  mp.setValueAtKey(peakKey(mp, 3), 50);
  r = e.refresh(T.id, e.c.id); assert.equal(r.ok, true, r.error);
  T = first(e); mp = masterOf(e, T);
  assert.equal(mp.keyValue(peakKey(mp, 3)), 50); assert.deepEqual(r.data.envelope, {state:'linked', pendingSync:false, peak:50, time:3}); assert.equal(meta(e, T).params.master, 50);
  // another card at the same anchor replaces the look in place: master stays the peak key's
  e.select(); e.c.time = 3;
  const again = e.card({...card, compId:e.c.id, atCti:true, frames:12, preset:{id:'ink', name:'ink'}, params:{flow:50}});
  assert.equal(again.ok, true, again.error); assert.equal(again.inPlace, true); assert.equal(e.transitions().length, 1);
  assert.equal(mp.keyValue(peakKey(mp, 3)), 50); assert.equal(again.data.params.master, 50); assert.equal(again.data.params.flow, 50); assert.equal(again.data.envelope.state, 'linked');
  // 重新适配 carries the parameters through whole: the peak stays
  mp.setValueAtKey(peakKey(mp, 3), 35);
  const ad = e.dispatch('adapt', {targetId:T.id, compId:e.c.id, expectSig:read(e, T).data.sig, params:{}, keepCurve:true});
  assert.equal(ad.ok, true, ad.error); assert.equal(mp.keyValue(peakKey(mp, 3)), 35); assert.equal(ad.data.params.master, 35);
  // a non-integer peak (57.3 dragged in AE, stored float32) survives 刷新 as it is: not rounded to 57 (R1b, S3 review I6)
  mp.setValueAtKey(peakKey(mp, 3), 57.3);
  r = e.refresh(T.id, e.c.id); assert.equal(r.ok, true, r.error);
  T = first(e); mp = masterOf(e, T);
  const peak573 = mp.keyValue(peakKey(mp, 3));
  assert.ok(Math.abs(peak573 - 57.3) < 1e-4, 'the peak key: ' + peak573); assert.equal(peak573, Math.fround(57.3));
  assert.ok(Math.abs(r.data.envelope.peak - 57.3) < 1e-4); assert.ok(Math.abs(r.data.params.master - 57.3) < 1e-4); assert.ok(Math.abs(meta(e, T).params.master - 57.3) < 1e-4);
  assert.equal(r.data.envelope.state, 'linked'); assertSkeleton(mp, meta(e, T).envelope.plan, peak573);
});

test('(h) a transition without m.envelope (2.8.5 / S1): state unavailable, other params edit as before, the four actions and master are refused clearly', () => {
  const e = edit(); make(e);
  const T = first(e), ctl = ctlOf(e, T);
  // as 2.8.5 made it: no M on the control, no envelope in the metadata, expressions without the factor
  const m = meta(e, T); delete m.envelope; delete m.params.master; e.g.DoveBridge.save(T, m); fxNamed(ctl, 'M').remove();
  let r = read(e, T); assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.data.envelope, {state:'unavailable', pendingSync:false, peak:null, time:null}); assert.equal(r.data.params.master, 100); assert.equal(r.data.state, 'ready');
  const u = update(e, T, r.data.sig, {flow:40, flash:40, durationFrames:16}); assert.equal(u.ok, true, u.error); assert.equal(u.data.params.flow, 40);
  const out = outOf(e, T), flash = out.layer('Dove · 闪白').property('ADBE Transform Group').property('ADBE Opacity');
  assert.equal(flash.expression, '30*Math.pow(Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,' + PREF + ')))),3);', 'the 2.8.5 expression, no factor');
  assert.ok(!fxNamed(ctl, 'M'), 'nothing rebuilt');
  for (const action of ['syncEnvelope', 'customEnvelope', 'restoreEnvelope', 'locatePeak']) { const d = act(e, T, action, u.data.sig); assert.equal(d.code, 'ENVELOPE_UNAVAILABLE', action); assert.match(d.error, /没有主强度包络.*刷新/, action); }
  assert.equal(update(e, T, u.data.sig, {master:60}).code, 'ENVELOPE_UNAVAILABLE');
  // 刷新 makes it a 3.3 transition: M with its keys, linked
  const rf = e.refresh(T.id, e.c.id); assert.equal(rf.ok, true, rf.error);
  assert.deepEqual(rf.data.envelope, {state:'linked', pendingSync:false, peak:100, time:3}); assert.equal(masterOf(e, first(e)).numKeys, 5);
});

test('(h) js/envelope-math.js not loaded: a read says unavailable instead of failing; master and the actions say ENGINE_MISSING (R1b, S3 review I4)', () => {
  const e = edit(); make(e);
  const T = first(e), mp = masterOf(e, T), keys0 = keysOf(mp), module = e.g.DoveEnvelope;
  delete e.g.DoveEnvelope;
  const r = read(e, T); assert.equal(r.ok, true, r.error); assert.equal(r.data.state, 'ready');
  assert.deepEqual(r.data.envelope, {state:'unavailable', pendingSync:false, peak:null, time:3}); assert.equal(r.data.params.master, 100);
  assert.equal(update(e, T, r.data.sig, {master:60}).code, 'ENGINE_MISSING');
  for (const action of ['syncEnvelope', 'customEnvelope', 'restoreEnvelope']) assert.equal(act(e, T, action, r.data.sig).code, 'ENGINE_MISSING', action);
  assert.equal(update(e, T, r.data.sig, {durationFrames:20}).code, 'ENGINE_MISSING', 'a new window needs the plan');
  assert.deepEqual(keysOf(mp), keys0);
  // a plain edit still goes through; 定位 reads the plan
  const u = update(e, T, r.data.sig, {flow:40}); assert.equal(u.ok, true, u.error); assert.equal(u.data.envelope.state, 'unavailable'); assert.equal(u.data.params.flow, 40);
  e.c.time = 1; const lp = e.dispatch('locatePeak', {targetId:T.id, compId:e.c.id}); assert.equal(lp.ok, true, lp.error); assert.equal(e.c.time, 3);
  e.g.DoveEnvelope = module;
  assert.deepEqual(read(e, T).data.envelope, {state:'linked', pendingSync:false, peak:100, time:3});
});

test('(i) the intensities carry the M factor, the progress quantities do not; at 100 the factor is the only change', () => {
  const e = edit(); make(e, {params:{flash:40, leak:30, edgeGlow:30, glow:30, bloom:30, sliceShift:20, mapSlices:20, shakeOn:1}});
  const T = first(e), out = outOf(e, T), ctl = ctlOf(e, T);
  const live = out.layer('Dove · 实时'), opacity = l => l.property('ADBE Transform Group').property('ADBE Opacity');
  // intensities (the amount, then the factor, then the progress shaping)
  assert.equal(opacity(out.layer('Dove · 闪白')).expression, '30' + MF + '*Math.pow(Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,' + PREF + ')))),3);');
  assert.ok(opacity(out.layer('Dove · 漏光')).expression.startsWith('28.5' + MF + '*Math.pow('), opacity(out.layer('Dove · 漏光')).expression);
  assert.ok(opacity(out.layer('Dove · 发光')).expression.startsWith('30' + MF + '*Math.min('));
  for (const [name, prop] of [['Dove 流动', 'ADBE Turbulent Displace-0002'], ['Dove 扭动', 'ADBE Displacement Map-0003'], ['Dove 扭动', 'ADBE Displacement Map-0005'], ['Dove 切片错位', 'ADBE Displacement Map-0003'], ['Dove 柔焦', 'ADBE Gaussian Blur 2-0001']])
    for (const layer of [live, out.layer('A · 定格'), out.layer('B · 定格')]) assert.ok(fxNamed(layer, name).property(prop).expression.indexOf(MF) > 0, layer.name + ' ' + name + ' ' + prop);
  const post = out.layer('Dove · 后期');
  assert.ok(fxNamed(post, 'Dove 光感').property('ADBE Glo2-0004').expression.indexOf('0.48' + MF + '*q;') > 0, fxNamed(post, 'Dove 光感').property('ADBE Glo2-0004').expression);
  assert.ok(fxNamed(post, 'Dove 柔光').property('ADBE Glo2-0004').expression.indexOf(MF + '*Math.pow(bell,0.9);') > 0);
  // progress: the control's sliders, the wipes, the flow's travel, the match and the window, the shake (抖动包络独立)
  const noM = (prop, label) => assert.ok(prop.expression.length > 0 && prop.expression.indexOf('effect("M")') < 0, label + ': ' + prop.expression);
  for (const name of ['P', 'E', 'G']) noM(fxNamed(ctl, name).property(1), name);
  noM(fxNamed(out.layer('A · 定格'), 'Dove 衔接').property('ADBE Gradient Wipe-0001'), 'wipe');
  noM(fxNamed(live, 'Dove 流动').property('ADBE Turbulent Displace-0004'), 'flow travel');
  noM(fxNamed(post, 'Dove 抖动').property('ADBE Geometry2-0002'), 'shake');
  // Next treats the opposite shot's contribution and silhouette as intensity.
  // The map and the timing expressions above must still be independent of M.
  assert.ok(opacity(out.layer('B · 剪影')).expression.includes(MF));
  // R1b (S3 review I8): the exact sites. Every expression of the OUT comp either carries the factor or is one of the progress
  // quantities below, listed by layer and property (the mock cannot add Mettle SkyBox Chromatic Aberrat: 色彩分离 and 边缘色散 do
  // not appear here); the control's own M expression names no M. A card with 丝滑 motion data adds S4c's 运动置换 pair per
  // textured side (the second half of this case)
  const sites = (comp, want) => { const found = []; const walk = (l, p, trail) => { if (p.expression) { const has = p.expression.indexOf('effect("M")') >= 0; if (has === want) found.push(l.name + ' | ' + trail.join(' > ')); if (has) assert.ok(p.expression.indexOf(MF) >= 0, 'the factor as written: ' + p.expression); } p.children.forEach(c => walk(l, c, trail.concat(c.name === c.matchName ? c.matchName : c.name + '(' + c.matchName + ')'))); }; comp._layers.forEach(l => walk(l, l.props, [])); return found.sort(); };
  const perSide = ['Dove 流动(ADBE Turbulent Displace) > ADBE Turbulent Displace-0002', 'Dove 扭动(ADBE Displacement Map) > ADBE Displacement Map-0003', 'Dove 扭动(ADBE Displacement Map) > ADBE Displacement Map-0005', 'Dove 切片错位(ADBE Displacement Map) > ADBE Displacement Map-0003', 'Dove 柔焦(ADBE Gaussian Blur 2) > ADBE Gaussian Blur 2-0001'];
  const motion = ['Dove 运动置换(ADBE Displacement Map) > ADBE Displacement Map-0003', 'Dove 运动置换(ADBE Displacement Map) > ADBE Displacement Map-0005'];
  const multiplied = withMotion => [
    ...['Dove · 实时','Dove · 后期'].map(name => name + ' | ADBE Transform Group > ADBE Opacity'),
    ...['A · 定格','B · 定格','B · 开窗','B · 剪影','B · 实时剪影'].map(name => name + ' | ADBE Transform Group > ADBE Opacity'),
    'Dove · 后期 | ADBE Effect Parade > Dove 光感(ADBE Glo2) > ADBE Glo2-0004', 'Dove · 后期 | ADBE Effect Parade > Dove 柔光(ADBE Glo2) > ADBE Glo2-0004',
    'Dove · 发光 | ADBE Transform Group > ADBE Opacity', 'Dove · 闪白 | ADBE Transform Group > ADBE Opacity', 'Dove · 漏光 | ADBE Transform Group > ADBE Opacity',
    ...['Dove · 实时', 'A · 定格', 'B · 定格', 'B · 剪影'].flatMap(side => perSide.concat(withMotion && side !== 'B · 剪影' ? motion : []).map(s => side + ' | ADBE Effect Parade > ' + s))].sort();
  const progress = [
    'Dove Control | ADBE Effect Parade > P(ADBE Slider Control) > 1', 'Dove Control | ADBE Effect Parade > E(ADBE Slider Control) > 1', 'Dove Control | ADBE Effect Parade > G(ADBE Slider Control) > 1', 'Dove Control | ADBE Effect Parade > M(ADBE Slider Control) > 1',
    'Dove · 后期 | ADBE Effect Parade > Dove 抖动(ADBE Geometry2) > ADBE Geometry2-0002', 'Dove · 后期 | ADBE Effect Parade > Dove 抖动(ADBE Geometry2) > ADBE Geometry2-0003', 'Dove · 后期 | ADBE Effect Parade > Dove 抖动(ADBE Geometry2) > ADBE Geometry2-0007',
    'Dove · 漏光 | ADBE Effect Parade > Dove 漏光(ADBE Ramp) > ADBE Ramp-0001', 'Dove · 漏光 | ADBE Effect Parade > Dove 漏光(ADBE Ramp) > ADBE Ramp-0003',
    'Dove · 发光 | ADBE Effect Parade > Dove 镜像(ADBE Tile) > ADBE Tile-0004', 'Dove · 发光 | ADBE Effect Parade > Dove 镜像(ADBE Tile) > ADBE Tile-0005',
    'Dove · 衔接遮罩 B | ADBE Effect Parade > Dove 衔接(ADBE Gradient Wipe) > ADBE Gradient Wipe-0001', 'A · 定格 | ADBE Effect Parade > Dove 衔接(ADBE Gradient Wipe) > ADBE Gradient Wipe-0001',
    ...['Dove · 实时', 'A · 定格', 'B · 定格', 'B · 剪影'].flatMap(side => ['ADBE Turbulent Displace-0004', 'ADBE Turbulent Displace-0006'].map(s => side + ' | ADBE Effect Parade > Dove 流动(ADBE Turbulent Displace) > ' + s))].sort();
  assert.deepEqual(sites(out, true), multiplied(false)); assert.deepEqual(sites(out, false), progress);
  for (const name of ['map', 'band']) assert.deepEqual(sites(e.project.itemByID(meta(e, T).assets[name]), true), [], name + ': no M outside OUT');
  // with the analysis pictures (丝滑): S4c's 运动置换 amplitudes carry the factor too, the progress list is the same
  const e2 = edit(); e2.select(); e2.c.time = 3;
  const params = {flash:40, leak:30, edgeGlow:30, glow:30, bloom:30, sliceShift:20, mapSlices:20, shakeOn:1};
  const pr = e2.dispatch('prepare', {params, preset:card.preset, compId:e2.c.id, atCti:true, frames:12}); assert.equal(pr.ok, true, pr.error);
  e2.flushFrames(); const job = pr.data.data, fd2 = e2.c.frameDuration; e2.panelStills(job.job, {depth:!!job.wantsDepth});
  const data = require('./smooth-fixture.cjs').analysis(e2, [Math.round(job.window[0] / fd2), Math.round(job.window[1] / fd2)]);
  const b = e2.dispatch('build', {job:job.job.id, compId:e2.c.id, params, preset:card.preset, depth:!!job.wantsDepth, data}); assert.equal(b.ok, true, b.error);
  const out2 = outOf(e2, first(e2));
  // (R2b, B1: the motion field and the guard are held in step by a time remap, an expression without M)
  assert.deepEqual(sites(out2, true), multiplied(true)); assert.deepEqual(sites(out2, false), progress.concat(['Dove · 主体保护 | ADBE Time Remapping', 'Dove · 运动场 | ADBE Time Remapping']).sort());
});

test('(j) the panel: 主强度, the state line and the four buttons for a live transition; the slider sends one plain update; 同步 after a peak moved in AE is a click', async () => {
  // the shipped panel in the DOM harness (tests/cep-harness.cjs)
  const p = require('./cep-harness.cjs').panel(); await p.settle();
  p.host.select(); p.host.c.time = 3;
  const made = p.host.card({compId:p.host.c.id, atCti:true, frames:12, params:{}, preset:{id:'mist', name:'雾化渐显'}});
  assert.equal(made.ok, true, made.error);
  const layer = p.host.c._layers.find(l => l.id === made.data.targetId); p.host.select(layer);
  p.poll(); await p.settle();
  assert.equal(p.window.DovePanelInfo().bound, layer.id);
  const groups = p.document.getElementById('groups');
  assert.match(p.document.getElementById('envelopeState').textContent, /比例联动/);
  for (const id of ['syncEnvelope', 'locatePeak', 'customEnvelope', 'restoreEnvelope']) assert.ok(p.document.getElementById(id), id);
  assert.equal(p.document.getElementById('syncEnvelope').disabled, true); assert.equal(p.document.getElementById('customEnvelope').disabled, false);
  const row = groups.querySelector('[data-param="master"]'); assert.ok(row, 'the 主强度 slider');
  const range = row.querySelectorAll('input')[1], mp = masterOf(p.host, layer), pk = peakKey(mp, 3);
  for (const value of [3, 6, 0, 3]) {
    p.calls.length = 0;
    range.emit('mousedown'); range.value = String(value); range.emit('input'); await p.settle();
    assert.equal(p.calls.filter(x => x.action === 'update').length, 0, 'nothing sent while dragging');
    range.emit('change'); await p.settle();
    const writes = p.calls.filter(x => x.action === 'update'); assert.equal(writes.length, 1);
    assert.equal(JSON.stringify(writes[0].payload.params), JSON.stringify({master:value})); assert.ok(writes[0].payload.expectSig); assert.equal(writes[0].payload.subjectContentProof, undefined);
    assert.equal(p.window.DovePanelInfo().params.master, value); assert.equal(mp.keyValue(pk), value);
  }
  // the peak dragged in AE: the poll only reads (待同步), 同步关键帧数值 is the user's click, a plain request
  const mirror = pk > 1 ? pk - 1 : pk + 1, old = mp.keyValue(mirror);
  mp.setValueAtKey(pk, 50); p.calls.length = 0; p.poll(); await p.settle();
  assert.ok(p.calls.every(c => ['selected', 'status', 'read'].includes(c.action)), JSON.stringify(p.calls));
  assert.equal(mp.keyValue(mirror), old);
  assert.match(p.document.getElementById('envelopeState').textContent, /待同步/);
  assert.equal(p.window.DovePanelInfo().params.master, 50);
  assert.equal(p.document.getElementById('syncEnvelope').disabled, false);
  p.calls.length = 0; p.document.getElementById('syncEnvelope').click(); await p.settle();
  const sync = p.calls.filter(c => c.action === 'syncEnvelope'); assert.equal(sync.length, 1);
  assert.equal(Object.keys(sync[0].payload).sort().join(','), 'compId,expectSig,targetId');
  assert.notEqual(mp.keyValue(mirror), old); assert.equal(mp.keyValue(pk), 50);
  assert.match(p.document.getElementById('envelopeState').textContent, /比例联动/);
  // 转为自定义曲线: the slider is protected and a master edit is not sent
  p.document.getElementById('customEnvelope').click(); await p.settle();
  assert.equal(p.calls.filter(c => c.action === 'customEnvelope').length, 1);
  assert.match(p.document.getElementById('envelopeState').textContent, /自定义曲线/);
  const row2 = p.document.getElementById('groups').querySelector('[data-param="master"]');
  assert.ok(row2.querySelectorAll('input').every(x => x.disabled));
  assert.equal(p.document.getElementById('restoreEnvelope').disabled, false);
});

test('(j) the state line of the panel: a constant M (no two-sided room) says so, a transition without the envelope (2.8.5) says 刷新 (R1b, S3 review I5)', async () => {
  const p = require('./cep-harness.cjs').panel(); await p.settle();
  const fd = p.host.c.frameDuration;
  p.host.select(); p.host.c.time = 8 - fd;
  const made = p.host.card({compId:p.host.c.id, atCti:true, frames:12, params:{}, preset:{id:'mist', name:'雾化渐显'}});
  assert.equal(made.ok, true, made.error); assert.equal(made.data.envelope.constant, true);
  const layer = p.host.c._layers.find(l => l.id === made.data.targetId); p.host.select(layer);
  p.poll(); await p.settle();
  assert.equal(p.window.DovePanelInfo().bound, layer.id);
  assert.equal(p.document.getElementById('envelopeState').textContent, '主峰在转场边缘，没有两侧余量，主强度按常数生效');
  for (const id of ['syncEnvelope', 'locatePeak', 'customEnvelope', 'restoreEnvelope']) assert.equal(p.document.getElementById(id).disabled, true, id);
  // (R2b, R1b review 4.2) the constant M follows the slider: the row is live, a release sends master once, the host sets the constant
  const row = p.document.getElementById('groups').querySelector('[data-param="master"]');
  assert.ok(row, 'the 主强度 row'); assert.ok(row.querySelectorAll('input').every(x => !x.disabled), 'enabled for a constant M');
  const range = row.querySelectorAll('input')[1];
  p.calls.length = 0; range.emit('mousedown'); range.value = '60'; range.emit('input'); range.emit('change'); await p.settle();
  const writes = p.calls.filter(c => c.action === 'update'); assert.equal(writes.length, 1); assert.equal(writes[0].payload.params.master, 60);
  assert.equal(masterOf(p.host, layer).value, 60); assert.equal(masterOf(p.host, layer).numKeys, 0); assert.equal(p.window.DovePanelInfo().params.master, 60);
  assert.equal(p.document.getElementById('errorBar').hidden, true, p.document.getElementById('errorBar').textContent);
  // as 2.8.5 made it: no M on the control, no envelope in the metadata; the poll reads it again (the signature changed)
  const m = meta(p.host, layer); delete m.envelope; delete m.params.master; p.host.g.DoveBridge.save(layer, m); fxNamed(ctlOf(p.host, layer), 'M').remove();
  p.poll(); await p.settle();
  assert.match(p.document.getElementById('envelopeState').textContent, /没有主强度包络（2.8.5 或更早建立）：点「刷新」重做后才有/);
});

test('(j Next) custom keys block panel refresh before prepare; linked keys can refresh', async () => {
  const p = require('./cep-harness.cjs').panel({live:true}); await p.settle();
  p.host.select(); p.host.c.time = 3;
  const made = p.host.card({compId:p.host.c.id, atCti:true, frames:12, params:{}, preset:{id:'mist', name:'雾化渐显'}}); assert.equal(made.ok, true, made.error);
  let layer = p.host.c._layers.find(l => l.id === made.data.targetId);
  const c = p.host.dispatch('customEnvelope', {targetId:layer.id, compId:p.host.c.id, expectSig:made.data.sig}); assert.equal(c.ok, true, c.error);
  p.host.select(layer); p.poll(); await p.settle();
  assert.equal(p.window.DovePanelInfo().bound, layer.id); assert.match(p.document.getElementById('envelopeState').textContent, /自定义曲线/);
  p.calls.length = 0; p.document.getElementById('refreshBtn').click(); await p.settle();
  assert.equal(p.calls.filter(x => x.action === 'build'||x.action === 'prepare').length,0);
  assert.match(p.document.getElementById('envelopeState').textContent,/自定义曲线/);
  const restored=p.host.dispatch('restoreEnvelope',{targetId:layer.id,compId:p.host.c.id,expectSig:c.data.sig});
  assert.equal(restored.ok,true,restored.error);p.poll();await p.settle();
  layer = p.host.c._layers.find(l => l.id === p.window.DovePanelInfo().bound); assert.match(p.document.getElementById('envelopeState').textContent, /比例联动/);
  p.calls.length = 0; p.document.getElementById('refreshBtn').click(); await p.settle();
  assert.equal(p.calls.filter(x => x.action === 'build').length, 1, p.document.getElementById('errorBar').textContent);
  assert.equal(p.document.getElementById('toast').textContent, '已刷新：转场按现在的画面重做'); assert.match(p.document.getElementById('toast').className, /is-ok/);
});
