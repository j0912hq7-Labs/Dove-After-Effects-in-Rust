'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),vm=require('node:vm');
const g={};vm.runInNewContext(fs.readFileSync(p.join(__dirname,'../Dove/jsx/rust-clock.jsx'),'utf8'),{$:{global:g}});
const counts=[3,4,5,8,12,17,18],rates=[24000/1001,24,25,30000/1001,30,50,60000/1001,60];
const compile=(m,fd,hold)=>new Function('time',g.DoveClock.hub(m,fd,hold,x=>String(+x.toFixed(12)))+'return hc;');
test('wheel stays on its axis through the chosen peak, even on a shifted beat',()=>{
 for(const fps of rates)for(const n of counts)for(const hold of [0,35,40,70,95]){
  const fd=1/fps,b=(n-1)*fd;
  for(const start of [0,108000*fd,1002.018,-fd*11]){
   for(const o of [1,Math.floor(n/2),n-2]){
    const at=start+o*fd,end=start+b;
    const release=Math.min(end-fd,Math.max(at,start+b*hold/100));
    const m={cut:start+Math.floor(n/2)*fd,window:[start,end],envelope:{plan:{peak:at}}};
    const h=compile(m,fd,hold);let last=0;
    for(let sub=-8;sub<=n*8;sub++){
     const t=start+sub*fd/8,v=h(t);a(v>=-1e-10&&v<=1+1e-10&&v>=last-1e-10);
     if(t<=release)a(Math.abs(v)<1e-10);if(t>=end)a(Math.abs(1-v)<1e-10);last=v;
    }
    const span=end-release,mid=(release+end)/2;
    a(Math.abs(h(mid)-.5)<1e-7);a(h(release+.0001*span)<1e-9);a(1-h(end-.0001*span)<1e-9);
   }
  }
 }
});
test('a collapsed or invalid wheel window cannot install an expression',()=>{
 for(const m of [{cut:1,window:[1,1]},{cut:4,window:[1,3]},{cut:NaN,window:[0,1]}])
   a.throws(()=>compile(m,1/30,40),/invalid portal timing/);
});
test('anchor and aperture share one physical centre, old aperture survives refresh',()=>{
 const s=fs.readFileSync(p.join(__dirname,'../Dove/jsx/live.jsx'),'utf8');
 a(s.includes('!job.refresh || (old && metadata(old).hubV===1)'));
 const begin=s.indexOf('    var WIN_TILE = 160;'),end=s.indexOf('    function cutTime(',begin);
 const shape=s.slice(s.indexOf('    function windowGeometry('),s.indexOf('    function windowStrength('));
 const cover=new Function('clamp',s.slice(begin,end)+shape+'return windowCover;')((v,min,max)=>Math.min(max,Math.max(min,v)));
 for(const [W,H]of [[640,360],[3840,2160],[2160,3840]])for(const winX of [5,32,50,65,95])for(const winY of [5,31,50,65,95]){
  const q={winX,winY,winShape:0,winSize:24,organic:35,softness:45};
  const c=cover(q,W,H,true);a(c.tile>=100&&c.tile<=160&&c.s0<=1&&c.s0>0);
  a.deepEqual(cover(q,W,H,false),cover(q,W,H));
 }
});