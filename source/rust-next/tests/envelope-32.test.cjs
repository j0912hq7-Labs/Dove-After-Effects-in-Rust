'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const E = require('../Dove/js/envelope-math.js');
const close = (a, b, eps = 1e-10) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('TimePlan keeps the accepted peak, de-duplicates short windows and uses an exclusive outPoint', () => {
  const three = E.timePlan(50, 3, 100, 1 / 24);
  assert.deepEqual(three.knots, [49, 50, 51]);
  const four = E.timePlan(50, 4, 100, 1 / 24);
  assert.deepEqual(four.knots, [49, 50, 51, 52]);
  for (const fps of [24, 24000 / 1001, 25, 30000 / 1001, 60]) {
    for (const n of [3, 4, 5, 8, 17, 18, 240]) {
      const p = E.timePlan(120, n, 300, 1 / fps);
      assert.equal(p.peakFrame, 120);
      assert.equal(p.effectiveFrames, n);
      assert.ok(p.knots.every((f, i) => !i || f > p.knots[i - 1]));
      close(p.outPoint - p.end, 1 / fps);
    }
  }
  assert.equal(E.timePlan(1, 17, 100, 1 / 24).peakFrame, 1);
  for (const peak of [0, 99]) assert.throws(() => E.timePlan(peak, 17, 100, 1 / 24), /NO_TWO_SIDED_ROOM/);
  for (const n of [0, 1, 2, NaN, 2.5, Infinity]) assert.throws(() => E.timePlan(50, n, 100, 1 / 24));
  assert.throws(() => E.timePlan(50, 17, 100, Number.MAX_VALUE), /NON_FINITE_TIME/);
});

test('compiled metadata needs only the peak role and time, never a second peak value', () => {
  const p = E.timePlan(50, 17, 100, 1 / 24);
  const keys = E.keyframes(p, 3);
  const raw = keys.map(k => ({...k}));
  delete keys.find(k => k.role === 'peak').value;
  const expression = new vm.Script(E.compile(p, keys));
  raw.find(k => k.role === 'peak').value = 6;
  close(expression.runInNewContext({time:(p.start + p.peak) / 2, value:99, numKeys:raw.length, key:i => raw[i - 1], Math, isFinite}), 1);
});

test('actual float32 mirrors survive AE decimal serialization but any representable shoulder edit becomes custom', () => {
  const p = E.timePlan(50, 17, 100, 1 / 24);
  function nextPositiveFloat32(v) {
    const f = new Float32Array([v]), bits = new Uint32Array(f.buffer);
    bits[0]++; return f[0];
  }
  // Actual AE stage-03f: 7/6 stores as 1.16666662693024 in its JSON output.
  close(Math.fround(7 / 6), 1.16666662693024, 1e-14);
  for (const amplitude of [7, 40, 1e-8]) {
    const raw = E.keyframes(p, amplitude).map(k => ({...k,value:Math.fround(k.value)}));
    const registered = raw.map(k => ({...k,value:Number(k.value.toPrecision(15))}));
    delete registered.find(k => k.role === 'peak').value;
    const expression = new vm.Script(E.compile(p, registered));
    const run = () => expression.runInNewContext({time:p.peak,value:42,numKeys:raw.length,key:i => raw[i - 1],Math,isFinite});
    close(run(), Math.fround(amplitude), 1e-12);
    raw[1].value = nextPositiveFloat32(raw[1].value);
    assert.equal(run(), 42, 'one stored float32 step is a user edit, even for a tiny amplitude');
    raw[1].value = Math.fround(registered[1].value);
    raw[0].value = Math.pow(2, -149);
    assert.equal(run(), 42, 'zero mirror changed to the smallest float32 must not remain linked');
  }
});

test('saved mirror valueText preserves the actual slider value when host JSON rounds tiny numeric fields', () => {
  const p = E.timePlan(50, 17, 100, 1 / 24);
  const raw = E.keyframes(p, 0.001).map(k => ({...k,value:Math.fround(k.value)}));
  const record = raw.map(k => {
    if (k.role === 'peak') return {time:k.time,role:k.role};
    return {time:k.time,role:k.role,value:Number(k.value.toFixed(11)),valueText:k.value.toPrecision(17)};
  });
  const saved = JSON.parse(JSON.stringify(record));
  assert.notEqual(saved[1].value, raw[1].value, 'fixture models loss in the numeric JSON representation');
  const expr = new vm.Script(E.compile(p, saved));
  const run = () => expr.runInNewContext({time:p.peak,value:42,numKeys:raw.length,key:i => raw[i - 1],Math,isFinite});
  close(run(), Math.fround(0.001), 1e-15);
  const f = new Float32Array([raw[1].value]), bits = new Uint32Array(f.buffer);
  bits[0]++; raw[1].value = f[0];
  assert.equal(run(), 42);
  saved[1].valueText = '1;throw Error("injected")';
  assert.throws(() => E.compile(p, saved), /INVALID_MANAGED_KEYS/);
});

test('binary mirror records bypass damaged host decimal formatting and preserve one float32 step detection', () => {
  const fs = require('node:fs');
  const ctx = vm.createContext({module:{exports:{}}});
  vm.runInContext('var originalPrecision=Number.prototype.toPrecision; Number.prototype.toPrecision=function(n){return Math.abs(+this)>0&&Math.abs(+this)<0.001?(+this).toFixed(11):originalPrecision.call(this,n);};', ctx);
  vm.runInContext(fs.readFileSync(require.resolve('../Dove/js/envelope-math.js'), 'utf8'), ctx);
  const hostE = ctx.module.exports;
  const p = E.timePlan(50, 17, 100, 1 / 24);
  function binary(v) {
    const exponent = v === 0 ? 0 : Math.max(-149, Math.floor(Math.log(Math.abs(v)) / Math.LN2) - 23);
    return {mantissa:Math.round(v / Math.pow(2, exponent)), exponent};
  }
  for (const amplitude of [0.001, -0.001, 7, 99.99, Math.pow(2,-125)]) {
    const raw = E.keyframes(p, Math.fround(amplitude)).map(k => ({...k,value:Math.fround(k.value)}));
    const saved = JSON.parse(JSON.stringify(raw.map(k => k.role === 'peak' ? {role:k.role,time:k.time} :
      {role:k.role,time:k.time,value:0,valueText:'decimal data is not authoritative',rawBinary:binary(k.value)})));
    const source = hostE.compile(p, saved);
    assert.match(source, /Math\.pow\(2,-?\d+\)/);
    const program = new vm.Script(source);
    const run = () => program.runInNewContext({time:p.peak,value:42,numKeys:raw.length,key:i => raw[i-1],Math,isFinite});
    assert.equal(run(), Math.fround(amplitude));
    const f = new Float32Array([raw[1].value]), bits = new Uint32Array(f.buffer);
    bits[0]++; raw[1].value = f[0];
    assert.equal(run(), 42, 'one float32 ULP at any amplitude is a custom shoulder');
    raw[1].value = saved[1].rawBinary.mantissa * Math.pow(2,saved[1].rawBinary.exponent);
    raw[0].value = Math.pow(2,-149);
    assert.equal(run(), 42, 'zero to minimum float32 subnormal is custom');
    for (const bad of [null,{mantissa:1.5,exponent:0},{mantissa:33554433,exponent:0},
      {mantissa:1,exponent:-150},{mantissa:1,exponent:105},{mantissa:1,exponent:0.5},
      {mantissa:'1',exponent:0},{mantissa:1,exponent:Infinity}]) {
      saved[1].rawBinary = bad;
      assert.throws(() => hostE.compile(p, saved), /INVALID_MANAGED_KEYS/);
    }
  }
  const realRaw = Math.fround(Math.fround(0.001) / 6);
  assert.ok(Math.abs(realRaw - Number('0.00016666667943000000')) > 1e-12 * Math.abs(realRaw),
    'actual AE formatting loss exceeds the mirror comparison tolerance');
});

test('custom bake preserves the effective envelope within tolerance using more than five linear keys', () => {
  const p = E.timePlan(50, 18, 100, 1001 / 30000);
  const tolerance = 0.0005;
  for (const amplitude of [3, -6]) {
    const baked = E.bake(p, amplitude, tolerance);
    assert.ok(baked.keys.length > 5);
    assert.ok(baked.keys.length <= 8192);
    assert.ok(baked.maxErrorBound <= tolerance);
    assert.equal(baked.keys[0].time, p.start);
    assert.equal(baked.keys.at(-1).time, p.end);
    const peak = baked.keys.find(k => k.time === p.peak);
    assert.equal(peak.value, amplitude);
    let j = 1, measuredError = 0;
    for (let i = 0; i <= 20000; i++) {
      const t = p.start + (p.end - p.start) * i / 20000;
      while (j < baked.keys.length - 1 && t > baked.keys[j].time) j++;
      const a = baked.keys[j - 1], b = baked.keys[j];
      const value = a.value + (b.value - a.value) * (t - a.time) / (b.time - a.time);
      measuredError = Math.max(measuredError, Math.abs(value - E.valueAt(t, p, 0, amplitude)));
    }
    assert.ok(measuredError <= tolerance, `${measuredError} > ${tolerance}`);
  }
  assert.ok(E.bake(p, 0, tolerance).keys.every(k => k.value === 0));
  for (const invalid of [0, -1, NaN, Infinity]) assert.throws(() => E.bake(p, 3, invalid), /INVALID_TOLERANCE/);
  assert.throws(() => E.bake(p, 3, Number.MIN_VALUE), /BAKE_/);
});

test('compiled master reads the sole raw peak, stays linked after peak edits and respects custom keys', () => {
  const p = E.timePlan(50, 17, 100, 1 / 24);
  const managed = E.keyframes(p, 3);
  const source = E.compile(p, managed);
  const program = new vm.Script(source);
  const raw = managed.map(k => ({time: k.time, value: k.value}));
  const run = (time, value = 17) => program.runInNewContext({time, value, numKeys: raw.length, key: i => raw[i - 1], Math, isFinite});
  for (const amplitude of [6, 0, 3]) {
    raw[2].value = amplitude;
    close(run((p.start + p.peak) / 2), amplitude / 6);
  }
  raw[1].value = 0.8;
  assert.equal(run(p.peak, 2.25), 2.25);
  raw[1].value = managed[1].value;
  raw[2].time += p.frameDuration;
  assert.equal(run(p.peak, 1.75), 1.75);
  raw[2].time = managed[2].time;
  raw.pop();
  assert.equal(run(p.peak, 1.25), 1.25);
  raw.push({time: managed[4].time, value: managed[4].value});
  raw[2].value = Infinity;
  assert.equal(run(p.peak), 0);
  for (const n of [3, 4, 8, 18]) {
    const short = E.timePlan(50, n, 100, 1001 / 24000);
    const keys = E.keyframes(short, 3);
    const compiled = new vm.Script(E.compile(short, keys));
    for (let i = 0; i <= 40; i++) {
      const t = short.start + (short.end - short.start) * i / 40;
      close(compiled.runInNewContext({time:t, value:42, numKeys:keys.length, key:j => keys[j - 1], Math, isFinite}), E.valueAt(t, short, 0, 3));
    }
  }
  assert.throws(() => E.compile(p, managed.slice(1)), /INVALID_MANAGED_KEYS/);
});

test('one normalized envelope restores 3 to 6 to 0 to 3 with continuous subframe values', () => {
  const p = E.timePlan(50, 17, 100, 1 / 24);
  const expected = [0, 0.5, 3, 0.5, 0];
  for (const amplitude of [3, 6, 0, 3]) {
    const keys = E.keyframes(p, amplitude);
    assert.equal(keys.filter(k => k.role === 'peak').length, 1);
    keys.forEach((k, i) => close(k.value, expected[i] * amplitude / 3));
  }
  close(E.valueAt(p.peak, p, 100, 30), 130);
  close(E.valueAt(p.start, p, 100, 30), 100);
  close(E.envelope(p.start - 0.1, p), 0);
  close(E.envelope(p.end + 0.1, p), 0);
  const shoulder = (p.start + p.peak) / 2;
  assert.ok(E.envelope(shoulder + p.frameDuration / 4, p) > E.envelope(shoulder, p));
  close(E.envelope(p.peak - 1e-8, p), E.envelope(p.peak + 1e-8, p));
  for (let i = 0; i <= 1000; i++) {
    const t = p.start + (p.end - p.start) * i / 1000;
    assert.ok(E.envelope(t, p) >= 0 && E.envelope(t, p) <= 1);
  }
  const short = E.keyframes(E.timePlan(50, 8, 100, 1 / 30), 3);
  assert.ok(Math.abs(short[1].value - 0.5) > 0.01);
  close(short[3].value, 0.5);
  assert.throws(() => E.valueAt(p.peak, p, Number.MAX_VALUE, Number.MAX_VALUE), /NON_FINITE_OUTPUT/);
  assert.throws(() => E.envelope(NaN, p), /NON_FINITE_TIME/);
});
