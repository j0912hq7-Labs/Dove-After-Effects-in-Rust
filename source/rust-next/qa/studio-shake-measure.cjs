'use strict';
const a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {S,P,fields}=require('./studio-shake-fixture.cjs'),{rootSignature,pngInfo}=require('./studio-ledger.cjs');
const d=require('./studio-assets.cjs'),png=require('../Dove/js/png.js');
function clean(x){return String(x).replace(/\r\n?/g,'\n').trim();}
function formula(t){
 const q=t.measurement,p=S.clean(q.params),win={t0:t.window[0],t1:t.window[1],cut:t.cut,peak:q.shakePeak,fps:30},g=S.geometry(640,360);
 const scene=typeof win.peak==='number'?P.shakeScene(g,p,win):S.scene(g,p,win);
 const flat=S.flat(scene),body=[flat.position,flat.scale,flat.rotation,...(flat.corners||[])];
 return {scene,body};
}
function check(state,context,fixture,prepared,target){
 a.equal(rootSignature(state),context.rootSignature,'root layers, current time, resolution or queue changed');
 a.equal(state.epoch,context.epoch,'project generation changed');
 a.equal(state.bpc,context.bpc);a.equal(state.space,context.space);
 a(!state.rendering&&state.active===state.id&&state.active>2);
 a.equal(state.frame,153);a.equal(state.activeName,fixture.name);a.equal(state.activeComment,fixture.mark);a.equal(state.name,fixture.name);
 a(Math.abs(state.fd-1/30)<1e-7);
 a.equal(state.source.length,4);a.equal(state.source.filter(s=>s.precomp&&s.shot).length,2);
 a.equal(state.source.filter(s=>s.hasAudio&&s.locked&&s.heard).length,2);
 if(prepared){
  a.equal(state.id,prepared.id);a.deepEqual(state.source,prepared.source);
 }
 if(target){
  a.equal(state.live.length,1);
  const t=state.live[0];a.equal(t.id,target.id);a.equal(t.uid,target.uid);
  a.equal(t.measurement.out,target.measurement.out);a.equal(t.measurement.post,target.measurement.post);
 }
 return state;
}
function compareVec(want,got,location){
 const x=Array.isArray(want)?Array.from(want):[want],y=Array.isArray(got)?Array.from(got):[got];
 a.equal(x.length,y.length,location+' dimensions');
 const err=Math.max(...x.map((v,k)=>{a(Number.isFinite(y[k]),location+' not numeric');return Math.abs(v-y[k]);}));
 a(err<=.02,location+' error '+err);return err;
}
// Execute only freshly generated local code. Recorded host strings are compared as data.
function verify(state,card,{initial=false}={}){
 a.equal(state.live.length,1);
 const t=state.live[0],q=t.measurement,p=q.params;
 a(t.active&&t.preset==='flash'&&!!t.uid);a.equal(Math.round(t.cut*30),153);a.equal(t.anchorFrame,153);
 a.equal(!!t.timing?.synced,card.beat);
 if(card.beat){a.equal(t.timing.offsetFrames,0);a.equal(t.peakFrame,155);a.equal(t.timing.candidateFrame,155);}
 const expected=card.beat?155:153;
 a.equal(Math.round(q.shakePeak*30),expected);
 a.equal(Math.round((t.window[1]-t.window[0])*30)+1,12);
 a.deepEqual(t.window.map(v=>Math.round(v*30)),[expected-6,expected+5]);
 for(const key of fields)a(Object.hasOwn(p,key),'missing field '+key);
 a.equal(p.shakeOn,Number(card.shake));
 if(p.shakeIso||p.shakeLoop||p.shakeMotion)a.deepEqual(p.shakeMotion,S.clean(p).shakeMotion,'compiled shake coefficients');
 a.deepEqual(q.pixels,[640,360]);a(!q.tile,'legacy motion tile active');
 if(initial&&card.shake)a(S.active(p),'enabled without motion');
 const active=S.active(p);a.equal(q.position,active,'transform switch');
 const summary={id:t.id,uid:t.uid,cut:t.anchorFrame,expected,window:t.window.map(x=>Math.round(x*30)),shake:p.shakeOn,
  synced:card.beat,active,axes:[p.shakeX,p.shakeY,p.shakeZ,p.shakeRx,p.shakeRy,p.shakeRz],amp:p.shakeAmp,
  shakeLoop:p.shakeLoop||0,shakeIso:p.shakeIso||0,freq:p.shakeFreq,seed:p.shakeSeed,points:p.shakeEnv,clock:q.shakePeak,peakValue:[[320,180],100,0],delta:0};
 if(!active){a(!q.values.length&&!q.corners&&!q.expressions.length);return summary;}
 a(q.on,'post disabled');
 const {scene,body}=formula(t);a.equal(Math.round(scene.peakT*30),expected);
 a.equal(q.expressions.length,body.length);
 a.equal(q.corners,body.length===7,'pitch/yaw must drive Corner Pin');
 for(const [i,s] of body.entries())a(clean(q.expressions[i])===clean(s),'expression differs at '+i);
 summary.expressionDigest=d.sha(JSON.stringify(body.map(clean)));
 const kernels=body.map(s=>new vm.Script(s)),ctx=vm.createContext({time:0});
 a.equal(q.values.length,27);
 let maxMotion=0,strongest=null;
 for(const [i,r]of q.values.entries()){
  a.equal(r.frame,summary.window[0]-1+i*.5);ctx.time=r.frame/30;a.equal(r.values.length,kernels.length);
  for(const [j,k]of kernels.entries()){
   const diff=compareVec(k.runInContext(ctx),r.values[j],r.frame+' #'+j);
   summary.delta=Math.max(summary.delta,diff);
  }
  const [pos,scale,angle]=r.values;
  const energy=Math.hypot(pos[0]-320,pos[1]-180,scale-100,angle,...r.values.slice(3).map((v,j)=>Math.hypot(v[0]-(j%2?640:0),v[1]-(j>1?360:0))));
  if(r.frame===expected)summary.peakValue=r.values;
  if(Number.isInteger(r.frame)&&energy>maxMotion){maxMotion=energy;strongest=r.frame;}
  if(r.frame<summary.window[0]||r.frame>summary.window[1])a(energy<.05,'motion outside transition');
 }
 if(initial){a.equal(strongest,expected,'the initial shake must hit the target frame');a(maxMotion>1,'weak or absent shake');}
 return {...summary,maxMotion,strongest,idealPeakFrame:scene.peakT*30};
}
function track(img){
 const {width:w,height:h,channels:c,depth,data}=img;
 a.equal(w,640);a.equal(h,360);a([3,4].includes(c));
 const max=depth===16?65535:255;
 const bins={gold:[0,0,0,0],cyan:[0,0,0,0]};
 let minAlpha=1;
 for(let i=0;i<w*h;i++){
  const k=i*c,r=data[k]/max,g=data[k+1]/max,b=data[k+2]/max;
  if(c===4)minAlpha=Math.min(minAlpha,data[k+3]/max);
  const score=Math.max(0,Math.min(Math.abs(r-b),g-Math.min(r,b))-.12);
  if(!score)continue;
  const bin=r>b?bins.gold:bins.cyan;
  bin[0]+=score;bin[1]+=(i%w+.5)*score;bin[2]+=(Math.floor(i/w)+.5)*score;bin[3]++;
 }
 const marks={};
 for(const [name,[weight,x,y,count]]of Object.entries(bins))if(weight>3&&count>=30)marks[name]={weight,x:x/weight,y:y/weight,count};
 return {marks,minAlpha,alpha:c===4};
}
function measured(file){return {image:pngInfo(file),marker:track(png.decode(fs.readFileSync(file)))};}
function compareMarkers(rows) {
 a.deepEqual(rows.map(r=>r.formula.amp),[0,50,100]);
 const base=rows[0].marker.marks;
 const label=Object.keys(base).sort((a,b)=>base[b].weight-base[a].weight)[0];
 a(label,'missing color marker in 0% reference');
 const ref=base[label],matches=[];
 for(const row of rows){
  const obs=row.marker.marks[label];a(obs,'missing matched marker '+label);a(row.marker.minAlpha>.995,'unexpected transparency');
  const [pos,scale,angle]=row.formula.peakValue;a.equal(angle,0);a.equal(row.formula.peakValue.length,3);
  const dx=pos[0]-320+(ref.x-320)*(scale/100-1),dy=pos[1]-180+(ref.y-180)*(scale/100-1);
  const error=Math.hypot(obs.x-ref.x-dx,obs.y-ref.y-dy);
  a(error<=2.5,'unexpected rendered marker shift '+error);
  matches.push({amp:row.formula.amp,predicted:[dx,dy],observed:[obs.x-ref.x,obs.y-ref.y],error});
 }
 const mag=k=>Math.hypot(...matches[k].observed),ratio=mag(1)/mag(2);
 a(mag(2)>6&&matches[2].observed[0]>6,'missing +X movement');a(Math.abs(ratio-.5)<.12,'strength response nonlinear');
 return {label,matches,ratio};
}
module.exports={check,formula,verify,track,measured,compareMarkers};
