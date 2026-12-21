const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const Peak=require('../Dove/js/peak-time.js'),Curve=require('../Dove/js/curve-model.js'),Shake=require('../Dove/js/shake-math.js');
const curves=[[[0,0],[.8,.15],[1,1]],[[0,0],[.2,1.2],[.6,-.2],[1,1]],[[0,0],[.4,.5],[.6,.5],[1,1]]];
test('peak warp is monotone with exact endpoints and a continuous first derivative at the visual peak',()=>{
 for(const k of [.2,.35,.8])for(const cross of [.02,.3,.5,.95]){assert.equal(Peak.phase(0,k,cross),0);assert.equal(Peak.phase(1,k,cross),1);assert.ok(Math.abs(Peak.phase(k,k,cross)-cross)<1e-14);let old=0;for(let i=1;i<=1000;i++){const v=Peak.phase(i/1000,k,cross);assert.ok(v>=old-1e-12);old=v;}const e=1e-7,l=(Peak.phase(k,k,cross)-Peak.phase(k-e,k,cross))/e,r=(Peak.phase(k+e,k,cross)-Peak.phase(k,k,cross))/e;assert.ok(Math.abs(l-r)<3e-5,JSON.stringify({k,cross,l,r}));}
});
test('signed and asymmetric curves keep their shape and match generated AE progress exactly',()=>{
 for(const curve of curves){const t={t0:2,t1:3,peak:2.3},code=Peak.code(curve,t);assert.ok(Math.abs(Peak.progress(curve,.3,.3)-.5)<1e-10);for(let i=0;i<=100;i++){const u=i/100,actual=vm.runInNewContext(code+'P;',{Math,time:2+u}),expected=Peak.progress(curve,u,.3);assert.ok(Math.abs(actual-expected)<1e-10);}}
 const signed=curves[1],cross=Peak.crossing(signed);let maximum=-Infinity,minimum=Infinity;for(let i=0;i<=1000;i++){const v=Peak.progress(signed,i/1000,.3);maximum=Math.max(maximum,v);minimum=Math.min(minimum,v);}assert.ok(maximum>1.19);assert.ok(minimum<-.19);assert.ok(cross>0&&cross<1);
});
test('legacy and explicit shake envelopes align their maximum to the selected visual peak',()=>{
 for(const raw of ['0,0,2,15,3,0,0','0:0,0.2:4,0.7:18,1:0']){const p={...Shake.defaults(),shakeEnv:raw},w={t0:2,t1:3,fps:24,peak:2.3},s=Peak.shakeScene(Shake.geometry(720,480),p,w);assert.ok(Math.abs(s.peakT-w.peak)<1e-6);assert.equal(p.shakeEnv,raw);assert.ok(Math.abs(Shake.gain(s,w.t0))<1e-12);assert.ok(Math.abs(Shake.gain(s,w.t1))<1e-12);}
});
test('manual resize fixes absolute cut and peak and refuses impossible short windows',()=>{
 const t={version:1,cut:3,peak:3+2/24,t0:2.75,t1:3.5,frames:19,pre:8,post:10,peakPercent:100*8/18,synced:true,confidence:.9,offsetFrames:2,basis:'audio',warning:''};
 const r=Peak.resize(t,{frameDuration:1/24,firstFrame:0,lastFrame:144},25,60);assert.equal(r.frames,25);assert.equal(r.peak,t.peak);assert.equal(r.cut,t.cut);assert.equal(r.offsetFrames,2);assert.equal(r.basis,'manual');assert.throws(()=>Peak.resize(t,{frameDuration:1/24,firstFrame:0,lastFrame:144},4,50),e=>e.code==='TIMING_CONFLICT');
});
