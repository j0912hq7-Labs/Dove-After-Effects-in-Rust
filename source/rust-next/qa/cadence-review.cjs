'use strict';
const p=require('node:path'),fs=require('node:fs'),a=require('node:assert/strict'),crypto=require('node:crypto'),png=require('../Dove/js/png.js');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
// AE's saveFrameToPng stores 32bpc RGB at 1/10 in a 16-bit file.
// Derive this from host bit depth only. Validate against the neutral solids,
// leave alpha untouched and retain raw samples so bad exports cannot pass.
function measure(q,sourceX,bpc){
 const gain=bpc===32?10:1;if(gain>1)a.equal(q.depth,16);
 const {width:w,height:h,channels:n,depth:b,data:d}=q,den=b===16?65535:255;
 a([3,4].includes(n));a([8,16].includes(b));a.equal(d.length,w*h*n);
 const plate=[0,0,0],samples=[],edge=[],left=Math.floor(w/10);
 let visible=0,alphaErrors=0,inside=0;
 for(let i=0;i<d.length;i+=n){
  if(n===4&&d[i+3]!==den)alphaErrors++;
 }
 for(const ly of [.01,.17,.5,.83,.99]){
  const line=Math.round(h*ly)*w*n;
  const raw=[0,1,2].map(i=>d[line+left*n+i]/den),colors=raw.map(v=>v*gain);
  const centre=[0,1,2].map(i=>gain*d[line+Math.floor(sourceX)*n+i]/den);
  let x0=Infinity,x1=-Infinity,count=0,max=0;
  for(let x=0;x<w;x++){
   const y=line+x*n,contrast=gain*(d[y]+d[y+1]+d[y+2])/(3*den)-(colors[0]+colors[1]+colors[2])/3;
   if(contrast>.23){count++;x0=Math.min(x0,x);x1=Math.max(x1,x);}
   max=Math.max(contrast,max);
  }
  samples.push({ly,raw,colors,centre,x0,x1,count,max});
  if(count){visible++;const offset=(x0+x1+1)/2-sourceX;edge.push(offset);if(Math.abs(offset)<=1.25&&Math.abs(count-Math.round(w/30))<=2)inside++;}
  for(let j=0;j<3;j++)plate[j]+=colors[j]/5;
 }
 const luma=plate[0]*.2126+plate[1]*.7152+plate[2]*.0722;
 return {gain,luma,plate,visible,inside,alphaErrors,edge,samples};
}
const stats=xs=>{
 if(!xs.length)return null;
 const x=xs.slice().sort((a,b)=>a-b),n=x.length;
 return {n,min:x[0],median:(x[Math.floor((n-1)/2)]+x[Math.floor(n/2)])/2,p95:n>=20?x[Math.ceil(.95*n)-1]:null,p99:n>=100?x[Math.ceil(.99*n)-1]:null,max:x[n-1]};
};
function readMemory(qa,report,tag){
 const root=p.join(qa,report.id),file=p.join(root,'perf-'+tag+'.tsv');
 a(/^[a-z0-9-]+$/.test(tag));a(fs.existsSync(file));
 const all=fs.readFileSync(file,'utf8').trim().split(/\r?\n/),names=all.shift().split('\t');
 const lines=all.map(l=>l.split('\t')).filter(l=>l.length===names.length&&l[2]===report.content&&Date.parse(l[0])>=Date.parse(report.stamp)&&Date.parse(l[0])<=Date.parse(report.finish));
 const metrics={};
 for(const name of names.slice(4))metrics[name]=stats(lines.map(l=>Number(l[names.indexOf(name)])).filter(Number.isFinite));
 return {file:p.basename(file),rows:lines.length,metrics};
}
function review(base,content,label,trace){
 const home=p.join(base,'ae501/pending/cadence',content,label),read=f=>JSON.parse(fs.readFileSync(p.join(home,f+'.json'),'utf8'));
 const r=read('report'),result={id:'ae501',label,content,caseSHA:sha(fs.readFileSync(p.join(home,'report.json'))),flags:r.flags.slice(),sourceInterpolation:[],sets:[],checks:r.checks.length,frames:0};
 a.equal(r.content,content);a.equal(r.label,label);a.equal(r.initial.epoch,r.end.epoch);
 if(trace)result.memory=readMemory(base,r,trace);
 for(const scene of r.scenes){
  const rows=r.checks.filter(c=>c.name.startsWith(scene.s.name+'-'));
  a.equal(rows.length,scene.s.tests.length);
  const out={name:scene.s.name,info:scene.info,misses:[],shots:[],selected:scene.selected,reqs:[]};
  const live=rows.filter(c=>!c.rejected);
  const metric=fn=>stats(live.map(fn));
  out.prep=metric(c=>c.prepMs);out.build=metric(c=>c.buildMs);out.combined=metric(c=>c.prepMs+c.buildMs);
  const files=[];
  for(const c of rows){
   const prep=read(c.prep+'-reply').reply;a.equal(Boolean(prep.ok),!c.rejected);
   if(c.rejected){out.misses.push({name:c.name,err:c.rejected});continue;}
   const b=read(c.build+'-reply').reply;a.equal(b.result.targetId,c.layer.id);a.equal(b.result.instanceUid,c.layer.uid);
   a.equal(c.job,prep.result.data.job.id);a.equal(prep.result.data.job.directLight,true);
   out.reqs.push({name:c.name,number:c.count,prep:c.prepMs,build:c.buildMs,peak:c.max,frames:c.layer.frames,depth:scene.s.bpc,anchors:c.layer.span});
   if(!c.pixels)continue;
   const frames=[];
   for(let v of c.pixels){
    a(/^[a-z0-9-]+\.png$/.test(v.file));
    const bytes=fs.readFileSync(p.join(home,v.file));a.equal(sha(bytes),v.sha);a.equal(bytes.length,v.disk);
    const img=png.decode(bytes);a.equal(img.width,scene.info.w);a.equal(img.height,scene.info.h);
    a.equal(scene.s.bpc,scene.info.bpc);
    const m=measure(img,v.sourceX,scene.info.bpc),x=v.f;
    if(x===c.expected.first||x===c.expected.last){
      const ok=(arr,truth)=>arr.every((v,i)=>Math.abs(v-truth[i])<=2/255);
      if(m.samples.some(s=>!ok(s.colors,[.105,.16,.23])||!ok(s.centre,[.8,.85,.9])))
       result.flags.push({why:'neutral solid changed',name:c.name,x});
    }
    const match=scene.s.width*(.2+.6*x/(scene.s.frames-1));
    if(Math.abs(match-v.sourceX)>.01)result.sourceInterpolation.push({x,match,ae:v.sourceX,scene:scene.s.name});
    if(m.alphaErrors||m.inside!==5)result.flags.push({why:'bar drift/matte',name:c.name,x,match,observed:v.sourceX,inside:m.inside,alpha:m.alphaErrors});
    frames.push({x,depth:img.depth,...m});files.push(v.disk);result.frames++;
   }
   let peak=frames.reduce((a,b)=>a.luma>b.luma?a:b),f=c.expected.f,lo=frames.find(m=>m.x===c.expected.first),hi=frames.find(m=>m.x===c.expected.last);
   a(lo&&hi);
   const compare=frames.filter(m=>m.x!==f).map(m=>m.luma),delta=peak.luma-Math.max(...compare);
   if(peak.x!==f||delta<.001||peak.luma-lo.luma<.18||Math.abs(lo.luma-hi.luma)>2/255)
    result.flags.push({why:'decoded peak/neutral',name:c.name,wanted:f,got:peak.x,delta,first:lo.luma,last:hi.luma});
   out.shots.push({at:f,hit:peak.x,delta,frames});
  }
  out.pngBytes=files.reduce((a,b)=>a+b,0);result.sets.push(out);
  console.log(scene.s.name,live.length,'created',out.misses.length,'rejected',out.shots.length,'rendered hits',Math.round(out.combined?.median),'ms');
 }
 console.log('images',result.frames,'flags',result.flags.length,result.flags.map(q=>q.why).slice(0,8));
 fs.writeFileSync(p.join(home,'review-colour-v2.json'),JSON.stringify(result,null,1),{flag:'wx'});return result;
}
module.exports={measure,stats,review};
if(require.main===module){
 const [ver,label,tag]=process.argv.slice(2);a.match(ver,/^[a-f0-9]{8}$/);a.match(label,/^[a-z0-9-]+$/);
 const r=review(process.env.DOVE_LAB,ver,label,tag);if(r.flags.length)process.exitCode=2;
}