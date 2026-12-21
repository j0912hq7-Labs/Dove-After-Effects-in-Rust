'use strict';
/* Offline only. Read a previous timing receipt or use its numeric fields in tests.
   The old receipt never proved shake was enabled. Replay the measured clock with
   known input parameters through the actual panel + both JSX expression writers. */
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), a=require('node:assert/strict');
const d=require('./studio-assets.cjs');
const S=require('../Dove/js/shake-math.js'), P=require('../Dove/js/peak-time.js');
const oldHash='68383b64c5b2cf6c4384115ecbe36c510031ea96523b7ccb493b11f0f6670b64';
const replay={cut:5.1,anchor:5.1,peak:5.16666666666667,window:[4.96666666666667,5.33333333333333],timing:{synced:true}};
const currentBuild='com.local.dove.rust/3.4.0';
const paths=['js/panel.js','js/shake-ball.js','js/shake-env-view.js','js/shake-math.js','js/curve-model.js','js/peak-time.js','jsx/bridge.jsx','jsx/live.jsx','jsx/host.jsx','index.html'];
function sources(){
 const files={}, hashes={};
 for(const file of paths){
  const bytes=fs.readFileSync(path.resolve(__dirname,'../Dove',file));
  files[file]=bytes.toString('utf8'); hashes[file]=d.sha(bytes);
 }
 return {files,hashes};
}
function section(src,from,to){
 const start=src.indexOf(from),end=src.indexOf(to,start+1);
 a(start>=0&&end>start&&start===src.lastIndexOf(from),'missing or repeated '+from);return src.slice(start,end);
}
function extract(src) {
 return {
  time:section(src['js/panel.js'],'  function shakeWindow()', '  // the first 2.7.5 build'),
  ball:section(src['js/shake-ball.js'],'        function compSize()', '        function animating()'),
  envelope:section(src['js/panel.js'],"      var envRow = el('div', 'shake-env')","      var fq = slider('shakeFreq')"),
  bridge:section(src['jsx/bridge.jsx'],'    function writeShake(', '    // Shows the picture while'),
  live:section(src['jsx/live.jsx'],'    function writeShake(', '    // ----------'),
  anchor:section(src['jsx/live.jsx'],'    function visualPeak(m)', '    function progressCode(')
 };
}
function panel(ex,b,p,old=false) {
 const origin=JSON.stringify([b,p]);
 const ctx=vm.createContext({state:{bound:b},window:{DoveShake:S,DovePeakTime:old?null:P},clamp:(v,x,y)=>Math.max(x,Math.min(v,y)),p});
 const [scene,window]=vm.runInContext(ex.time+'\n[shakeScene(p),shakeWindow()]',ctx);
 const ball=vm.runInNewContext(ex.ball+'\nrebuildScene();scene',{w:{},win:window,opts:{scene:ctx.shakeScene},S,state:p,scene:null});
 a.equal(JSON.stringify([b,p]),origin,'preview must never rewrite authored points or timing');
 return {scene,window,ball};
}
function host(ex,b,p){
 const live=b.engine==='live', values={}, expressions={}, on={}, fd=1/b.fps, w={t0:b.window[0],t1:b.window[1],cut:b.cut,peak:b.timing&&b.timing.synced&&typeof b.peak==='number'?b.peak:null};
 class CompItem{}
 const layer={property:key=>key,containingComp:{frameDuration:fd}};
 const cam={property:()=>layer}, out=Object.assign(new CompItem(),{frameDuration:fd});
 const world={m:b,p,k:{output:out},w,W:b.width,H:b.height,BUILD:currentBuild,CompItem,post:layer,
   SHAKE_CAM:'Camera',SHAKE_TILE:'Tile',layerNamed:(l,n)=>n==='Camera'?cam:layer,named:(l,n)=>({...layer,name:n}),tr:(l,key)=>key,
   on:(l,value)=>{on[l.name]=value;},shakeOn:S.active,shake:()=>S,setE:(key,value)=>{expressions[key]=value;},
   setV:(key,value)=>{values[key]=value;},g:{DoveShake:S,DovePeakTime:P}};
 vm.runInNewContext(ex.anchor+'\n'+(live?ex.live:ex.bridge)+'\nwriteShake(m,'+(live?'post':'k')+',p,w,W,H)',world);
 return {expressions,values,on};
}
function maxError(row,a1,b1){
 if(a1.length!==b1.length)throw Error('unmatched vectors');
 return Math.max(row,...Array.from(a1,(v,i)=>Math.abs(v-b1[i])));
}
function trial(ex,b0,p0={}){
 const b={width:640,height:360,fps:30,...b0}, p=S.clean({...S.defaults(),...p0});
 const live=b.engine==='live', view=panel(ex,b,p), sc=view.scene, writer=host(ex,b,p);
 const es=Object.entries(writer.expressions).map(([k,v])=>[k,new vm.Script(v)]);
 const c=vm.createContext({time:0}), start=b.window[0], n=Math.round((b.window[1]-start)*b.fps);
 let delta=0, ballDelta=0, peakMag=-1, peakFrame=null, peakVector=null;
 const samples=[];
 const corners=p.shakeRot&&((p.shakeRx&&(!p.shakeIso||p.shakeIso===1))||(p.shakeRy&&(!p.shakeIso||p.shakeIso===2)));
 a.equal(es.length,live?(corners?7:3):2);
 for(let f=-2;f<=2*n+2;f++){
  const t=start+f/(2*b.fps), frame=Math.round(t*b.fps*2)/2, y=view.window.t0===undefined?t-start:t;
  const q=S.pose(sc,y), ball=S.pose(view.ball,y);
  c.time=t;
  const result=Object.fromEntries(es.map(([k,v])=>[k,v.runInContext(c)]));
  const screen=live?result['ADBE Geometry2-0002']:result['ADBE Position'];
  const expected=live?[sc.g.W/2+q.d[0],sc.g.H/2+q.d[1]]:q.pos;
  delta=maxError(delta,screen,expected);
  ballDelta=maxError(ballDelta,q.d.concat(q.th),ball.d.concat(ball.th));
  const rot=live?[result['ADBE Geometry2-0007']]:result['ADBE Orientation'];
  delta=maxError(delta,rot,live?[q.th[2]]:q.rot);
  if(live){
   const r=Math.abs(q.th[2])*Math.PI/180, cv=1+2.25*Math.max(Math.abs(q.d[0])/b.width,Math.abs(q.d[1])/b.height)+1.1*r*Math.max(b.width,b.height)/Math.min(b.width,b.height);
   const scale=Math.max(1,sc.g.Z/Math.max(1,sc.g.Z+q.d[2]))*100*cv;
   delta=maxError(delta,[result['ADBE Geometry2-0003']],[scale]);
  }
  if(!(f%2)){
   const v=screen.map((x,i)=>x-[b.width/2,b.height/2,-sc.g.Z][i]),mag=Math.hypot(...v);
   if(mag>peakMag){peakMag=mag;peakFrame=frame;peakVector=Array.from(v);}
   samples.push({frame,panelD:q.d,panelAngles:q.th,expressionPosition:Array.from(screen),expressionOrientation:Array.from(rot)});
  }
 }
 const generated=live?S.flat(sc):S.expressions(sc);
 const expected=live?[generated.position,generated.scale,generated.rotation,...(generated.corners||[])]:[generated.position,generated.orientation];
 return {mode:live?'live':'bridge',params:p,window:view.window,framePeakPanel:(sc.peakT-sc.t0+start)*b.fps,peakFrame,peakVector,
  expressionDelta:delta,ballDelta,identical:JSON.stringify(expected)===JSON.stringify(Object.values(writer.expressions)),samples};
}
function main(args) {
 const [phase,tag]=args;
 a.equal(args.length,2);a.match(phase,/^(before|after)$/);a.match(tag,/^[a-z][a-z0-9-]{1,24}$/);
 const receipt=path.join(d.config('ae501').output,'pending/audio/71519ccc/v2-mix-exact-apply.receipt.json');
 d.regular(receipt);a.equal(d.sha(fs.readFileSync(receipt)),oldHash);
 const raw=d.read(receipt).after, r=raw.live[0];
 a.equal(raw.frame,153);a.equal(r.peakFrame,155);a.equal(r.timing.synced,true);
 const {files,hashes}=sources(), ex=extract(files);
 const cases={};
 for(const mode of ['live','bridge']){
  const b={...r,engine:mode,build:currentBuild,shakePeak:r.peak};
  cases[mode]=trial(ex,b);
  cases[mode+'Vector']=trial(ex,b,{shakeX:4.2,shakeY:-11.5,shakeZ:-1.3,shakeRx:2.5,shakeRy:-3,shakeRz:6,shakeEnv:'0:0,0.25:35,0.6:14,1:0'});
 }
 for(const [key,test] of Object.entries(cases)){
  console.log(key,{panelPeak:test.framePeakPanel,writtenPositionPeak:test.peakFrame,maxVectorDelta:test.expressionDelta,ballDelta:test.ballDelta,identical:test.identical});
  if(phase==='before'){a(test.expressionDelta>1);a(!test.identical);}
  else{a(test.expressionDelta<1e-5);a(test.ballDelta<1e-8);a(test.identical);}
 }
 a.equal(Math.round(cases.live.framePeakPanel),phase==='before'?153:155);
 a.equal(cases.live.peakFrame,155);
 const out=d.child(path.dirname(d.base),['shake',tag],true);
 d.save(path.join(out,'source.json'),{hashes,ex,shakeView:files['js/shake-env-view.js']});
 d.save(path.join(out,'replay.json'),{phase,tag,created:new Date().toISOString(),node:process.version,origin:'Timing only from 71519ccc. Known shake inputs applied offline. No new AE execution.',receiptHash:oldHash,source:r,cases});
}
module.exports={sources,extract,host,panel,trial,replay,currentBuild};
if(require.main===module)main(process.argv.slice(2));
