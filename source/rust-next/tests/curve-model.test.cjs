// Raw regression: saved progress may be negative, overshoot, and move backwards.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const {makeHost} = require('./ae-mock.cjs');
const signed = [[0,0],[0.2,-0.5],[0.45,1.4],[0.7,0.3],[1,1]];
const modelPath = path.join(__dirname, '../Dove/js/curve-model.js');
const Curve = require(modelPath);
const Cam = require('../Dove/js/cam-math.js');
const copy = value => JSON.parse(JSON.stringify(value));
function loadHost() {
  const host = makeHost();
  vm.runInContext(fs.readFileSync(modelPath, 'utf8'), host.context);
  host.load('bridge.jsx');
  return host;
}
function close(a, b, tolerance = 1e-10) {
  if (Array.isArray(a)) { assert.equal(a.length, b.length); a.forEach((v, i) => close(v, b[i], tolerance)); }
  else assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tolerance, `${a} != ${b}`);
}

test('Raw: bridge serialization preserves negative, overshoot and descending control points', () => {
  const host = loadHost();
  const cleaned = vm.runInContext('$.global.DoveBridge.curve.clean(' + JSON.stringify(signed) + ')', host.context);
  assert.deepEqual(JSON.parse(JSON.stringify(cleaned)), signed);
});

test('clean roundtrips signed points exactly, clones data and accepts cross-realm arrays', () => {
  const precise = [[0,0],[0.1234567890123,-2.1234567890123],[0.5,5.5],[0.9,-9.99],[1,1]];
  assert.deepEqual(Curve.clean(copy(precise)), precise);
  assert.deepEqual(copy(Curve.clean(vm.runInNewContext(JSON.stringify(precise)))), precise);
  const saved = Curve.clean(precise); saved[1][1] = 8;
  assert.equal(precise[1][1], -2.1234567890123);
  assert.deepEqual(Curve.clean([[0.1,3],[0.5,-2],[0.9,-1]]), [[0,0],[0.5,-2],[1,1]]);
});

test('invalid curves and unsafe limits fail explicitly instead of dropping or flattening points', () => {
  const bad = [[], [[0,0]], [[0,0],[0.5,11],[1,1]], [[0,0],[0.5,-11],[1,1]],
    [[0,0],[0.5,NaN],[1,1]], [[0,0],[0.5,Infinity],[1,1]], [[0,0],[-0.1,0.5],[1,1]],
    [[0,0],[1.1,0.5],[1,1]], [[0,0],[0.5,0.2],[0.5,0.4],[1,1]],
    [[0,0],[0.7,0.2],[0.3,0.4],[1,1]], [[0,0],[1e-8,0.2],[1,1]], [[0,0],[0.5],[1,1]]];
  bad.forEach(p => assert.throws(() => Curve.clean(p), /Curve|curve/));
  assert.throws(() => Curve.clean(Array.from({length:129}, (_,i) => [i/128,i/128])), /2 to 128/);
  assert.throws(() => Curve.code(signed, 'C);evil()'), /function name/);
  assert.throws(() => Curve.code(signed, 'default'), /function name/);
  assert.throws(() => Curve.evaluate(signed, NaN), /finite/);
  assert.equal(Curve.minY,-10); assert.equal(Curve.maxY,10);
});

test('signed interpolation preserves local extrema, plateaus and descending speed', () => {
  for (const p of [signed, [[0,0],[0.1,2],[0.2,2],[0.3,-3],[0.5,-3],[0.6,8],[0.9,-9],[1,1]]]) {
    p.forEach(([x,y]) => close(Curve.evaluate(p,x),y));
    for (let k=0;k<p.length-1;k++) {
      let prev = p[k][1]; const lo = Math.min(prev,p[k+1][1]), hi = Math.max(prev,p[k+1][1]);
      for (let j=1;j<=100;j++) {
        const y=Curve.evaluate(p,p[k][0]+(p[k+1][0]-p[k][0])*j/100);
        assert.ok(y>=lo-1e-12 && y<=hi+1e-12);
        assert.ok((p[k+1][1]-p[k][1])*(y-prev)>=-1e-12); prev=y;
      }
    }
  }
  assert.ok(Curve.evaluate(signed,0.55)>Curve.evaluate(signed,0.6));
  assert.ok(Curve.evaluate(signed,0.1)<0);
  assert.ok(Curve.evaluate(signed,0.45)>1);
  assert.equal(Curve.evaluate(signed,-2),0); assert.equal(Curve.evaluate(signed,3),1);
  assert.equal(Curve.tangents(signed)[1],0); assert.equal(Curve.tangents(signed)[2],0);
});

test('browser, ExtendScript and CommonJS expose the same shared API', () => {
  const source=fs.readFileSync(modelPath,'utf8');
  for(const context of [{window:{}}, {$:{global:{}}}, {module:{exports:{}}}]) {
    vm.runInNewContext(source,context);
    const api=context.window?.DoveCurve || context.$?.global.DoveCurve || context.module.exports;
    assert.deepEqual(Object.keys(api).sort(),Object.keys(Curve).sort());
    close(api.evaluate(signed,0.55),Curve.evaluate(signed,0.55));
  }
});

test('generated code is identical in all consumers and evaluates without precision loss', () => {
  const host=loadHost(), browser={window:{DoveCurve:Curve}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../Dove/js/preview.js'),'utf8'),browser);
  const points=[signed, [[0,0],[0.000001,-10],[0.3333333333333333,7],[0.999999,9.999],[1,1]], [[0,0],[1,1]]];
  for(const p of points) {
    assert.equal(host.g.DoveBridge.tools.curveCode(p),Curve.code(p));
    assert.equal(Cam.curveCode('C',p),Curve.code(p));
    const fn=vm.runInNewContext(Curve.code(p,'doveProgress')+'doveProgress');
    const preview=browser.window.DovePreview.curve(p);
    for(let j=-5;j<=205;j++) {
      const u=j/200, want=Curve.evaluate(p,u);
      assert.equal(fn(u),want); assert.equal(Cam.evalCurve(p,u),want);
      assert.equal(host.g.DoveBridge.curve.evaluate(p,u),want); assert.equal(preview(u),want);
    }
    assert.throws(()=>fn(NaN),/finite/);
  }
});

test('legacy monotone preset data and interpolation remain unchanged', () => {
  const legacy = [[0,0],[0.25,0.12],[0.75,0.88],[1,1]];
  assert.deepEqual(Curve.clean(legacy),legacy);
  // Values from the pre-2.7.1 Fritsch-Carlson evaluator, before its output clamp.
  close(Curve.evaluate(legacy,0.125),0.04375);
  close(Curve.evaluate(legacy,0.5),0.5);
  close(Curve.evaluate(legacy,0.875),0.95625);
  const ctx={window:{}};
  for(const file of ['presets.js','camera-presets.js']) vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../Dove/js',file),'utf8'),ctx);
  let curves=0;
  function visit(v) {
    if(!v || typeof v!=='object')return;
    if(Array.isArray(v) && v.length>=2 && Array.isArray(v[0]) && v[0].length===2 && typeof v[0][0]==='number' && v[v.length-1][0]===1 && v[0][0]===0) { assert.deepEqual(Curve.clean(copy(v)),copy(v)); curves++; return; }
    Object.values(v).forEach(visit);
  }
  visit(ctx.window); assert.ok(curves>=10,`Only found ${curves} legacy curves`);
});

test('camera motions retain signed and reversed travel and match generated expressions', () => {
  const rig={W:1920,H:1080,focal:35,parallax:50,subject:[960,540]};
  for(const type of ['push','pull','rotatePush','impact','pan','rise','orbit','dollyZoom','zoom','whip']) {
    const move={type,amount:50,window:[0,1],hold:true,curve:signed,side:1,angle:0,bounce:40,roll:6};
    const expressions=Cam.expressions(rig,[move]);
    for(const time of [0,0.1,0.2,0.45,0.55,0.7,0.9,1]) {
      const p=Cam.pose(rig,[move],time), c={time,Math};
      close(copy(vm.runInNewContext(expressions.position,c)),p.pos,5e-4);
      close(copy(vm.runInNewContext(expressions.orientation,c)),p.rot,5e-4);
      close(vm.runInNewContext(expressions.zoom,c),p.zoom,5e-4);
    }
  }
  const pan={type:'pan',amount:100,window:[0,1],hold:true,curve:signed,angle:0};
  assert.ok(Cam.pose(rig,[pan],0.2).pos[0]<960);
  assert.ok(Cam.pose(rig,[pan],0.55).pos[0]>Cam.pose(rig,[pan],0.6).pos[0]);
  const zoom={...pan,type:'zoom',side:1,curve:[[0,0],[0.5,10],[1,1]]};
  assert.equal(Cam.pose(rig,[zoom],0.5).zoom,1);
});

test('transition generated math stays finite and matte/opacity consumers remain bounded', () => {
  const h=loadHost(),c=new h.CompItem('Signed transition',1920,1080,1,8,24);
  const A=c.layers.add(new h.CompItem('A')),B=c.layers.add(new h.CompItem('B'));
  A.outPoint=2; B.inPoint=2; B.outPoint=4;
  const cut={time:2,aId:A.id,bId:B.id,aName:'A',bName:'B'};
  h.g.DoveCuts.findCut=()=>cut;
  const br=h.g.DoveBridge;
  const p=br.defaults({curve:[[0,0],[0.2,-10],[0.45,10],[0.7,-1],[1,1]],reveal:1,lensCA:100,leak:100,flash:100,edgeGlow:100,bloom:100,glow:100});
  const made=h.create(c,cut,p,'signed');
  const expressions=[];
  function visit(prop,layerName) {
    if(prop.expression && (/Math\.pow|Math\.sin/.test(prop.expression) || (prop.matchName==='ADBE Gradient Wipe-0001'))) expressions.push({prop,layerName});
    prop.children.forEach(ch=>visit(ch,layerName));
  }
  h.items.filter(i=>i instanceof h.CompItem).forEach(comp=>comp._layers.forEach(l=>visit(l.props,l.name)));
  assert.ok(expressions.length>10);
  for(const u of [0,0.1,0.2,0.45,0.55,0.7,0.9,1]) {
    const t0=made.meta.window[0],t1=made.meta.window[1],P=Curve.evaluate(p.curve,u),E=Curve.evaluate(p.curve,Math.max(0,Math.min(1,(u-0.35)/0.65)));
    const context={time:t0+(t1-t0)*u,Math,thisComp:{layer:()=>({effect:name=>()=>name==='P'?P:name==='E'?E:1})}};
    for(const {prop,layerName} of expressions) {
      const result=vm.runInNewContext(prop.expression,context);
      const values=Array.isArray(result)?result:[result];
      assert.ok(values.every(Number.isFinite),`${layerName}/${prop.matchName}: ${result}`);
      if(prop.matchName==='ADBE Opacity' || prop.matchName==='ADBE Gradient Wipe-0001') assert.ok(result>=-1e-10 && result<=100+1e-10,`${prop.matchName}: ${result}`);
    }
  }
});
