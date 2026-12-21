'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path');
const s=fs.readFileSync(p.join(__dirname,'../Dove/jsx/live.jsx'),'utf8');
const read=(from,to)=>s.slice(s.indexOf(from),s.indexOf(to,s.indexOf(from)+1));
const api=new Function('num','clamp',read('    var WIN_TILE = 160;', '    function cutTime(')+
 read('    function windowGeometry(', '    function windowStrength(')+
 read('    function edgeScale(', '    function writeWindow(')+
 'return {windowGeometry,windowCover,edgeScale};')(v=>String(+v.toFixed(8)),(v,a,b)=>Math.max(a,Math.min(b,v)));
test('held axis fits inside the mirrored footage at the corners without a larger buffer',()=>{
 for(const [w,h] of [[640,360],[2160,3840],[2560,1080],[4096,4096]]){
  for(const x of [0,5,95,100])for(const y of [5,50,95])for(const softness of [0,90]){
   const q={winSize:24,winShape:0,winX:x,winY:y,softness,organic:55};
   const g=api.windowGeometry(q,w,h),c=api.windowCover(q,w,h,true);
   const orig='var z=1;100+(z-1)*1';
   const code=api.edgeScale(g,q,w,h,c.tile,'e','var hc=travel;',orig);
   const scale=new Function('e','travel',code.slice(0,code.lastIndexOf(';')+1)+'return '+code.slice(code.lastIndexOf(';')+1));
   const dx=Math.abs(2*x/100-1),dy=Math.abs(2*y/100-1);
   const pad=w*(q.organic*.0005+.008+q.softness*.0006);
   a(c.tile<=160);
   for(let i=0;i<=50;i++)for(let j=0;j<=10;j++){
    const e=i/50,hc=j/10;
    const d=g.w0+(g.wF-g.w0)*e+pad;
    const need=Math.max(Math.min(d/w,1+dx*(1-hc)),Math.min(d/h,1+dy*(1-hc)));
    a(scale(e,hc)*c.tile/10000+1e-6>=need);
   }
   a.equal(scale(1,1),100);
   a.equal(api.edgeScale(g,{...q,_edgeMode:[0,0,0]},w,h,c.tile,'e','var hc=travel;',orig),orig);
  }
 }
});
test('worker only accepts a bounded RGB plane and abstains on flat or tiny frames',()=>{
 const w=require('../Dove/js/vision-engine.cjs').open();
 a.deepEqual(w.hub(new Uint8Array(128*128*3),128,128),[]);
 a.deepEqual(w.hub(new Uint8Array(16*80*3),16,80),[]);
 for(let x of [new Uint8Array(63*63*3-1),new Uint16Array(63*63*3),null])
  a.throws(()=>w.hub(x,63,63),{code:'SMOOTH_INPUT'});
 a.throws(()=>w.hub(new Uint8Array(961*48*3),961,48),{code:'SMOOTH_INPUT'});
});
const h=fs.readFileSync(p.join(__dirname,'../Dove/jsx/host.jsx'),'utf8');
const aim=new Function('own',h.slice(h.indexOf('    function aimPortal('),h.indexOf('    function autoOf('))+'return aimPortal;')((o,k)=>Object.hasOwn(o,k));
test('worker anchor is a one-time proposal, not an edit or a replacement',()=>{
 const hub={x:352.49,y:228.95,rx:34,ry:36,score:.97,size:[640,360]};
 function check(params={},job={},extra={},preset='portal',old=null) {
  let an={params:{},auto:{},analysed:{},summary:''};
  aim(an,{small:[640,360],...job},{params,hub:{...hub,...extra}},preset,old);
  a.deepEqual(an.params,an.auto);a.deepEqual(an.analysed,an.auto);return an.params;
 }
 a.deepEqual(check({winShape:0}),{winX:55.2,winY:63.7});
 for(const params of [{winX:0},{winY:63},{winShape:1}])a.deepEqual(check(params),{});
 for(const job of [{refresh:true},{replaceId:109}])a.deepEqual(check({},job),{});
 for(const value of [{x:NaN},{y:-1},{size:[640,361]},{score:.79},{rx:10},{ry:null}])a.deepEqual(check({},{},value),{});
 a.deepEqual(check({},{},{},'portal',{id:37}),{});
 for(const id of ['pip','slit','match','bright'])a.deepEqual(check({},{},{},id),{});
});

test('near the corners the incoming picture needs no reflected content, even before full aperture',()=>{
 for(const [w,h] of [[640,360],[2160,3840],[3840,1608],[2048,2048]])for(const x of [0,5,10,90,95,100])for(const y of [0,5,50,95,100]){
  const q={winSize:24,winShape:0,winX:x,winY:y,softness:60,organic:55};
  const g=api.windowGeometry(q,w,h),c=api.windowCover(q,w,h,true);
  const code=api.edgeScale(g,q,w,h,c.tile,'e','var hc=travel;','var z=0;raw+z',2);
  const scale=new Function('travel','raw',code.slice(0,code.lastIndexOf(';')+1)+'return '+code.slice(code.lastIndexOf(';')+1));
  for(let j=0;j<=100;j++){
   const t=j/100,v=t*t*t*(10+t*(-15+6*t)),s=scale(v,64+36*t)/100;
   const cx=w*.5+(g.cx-w*.5)*(1-v),cy=h*.5+(g.cy-h*.5)*(1-v);
   a(cx+s*w*.5>=w-1e-6 && cy+s*h*.5>=h-1e-6 && cx-s*w*.5<1e-6 && cy-s*h*.5<1e-6);
   if(j>0)a(s<=scale(((j-1)/100)**3*(10+((j-1)/100)*(-15+6*((j-1)/100))),64+36*((j-1)/100))/100+1e-6);
  }
  a.equal(scale(1,100),100);
 }
});
test('intermediate centres cannot exhaust the 4K margin during the transition to the corner crop',()=>{
 for(const [W,H] of [[640,360],[360,640],[3840,1608],[4096,4096]])for(let d=0;d<=100;d++){
  const q={winShape:0,winSize:24,winX:d,winY:100-d,organic:55,softness:60};
  const g=api.windowGeometry(q,W,H),c=api.windowCover(q,W,H,true);
  const code=api.edgeScale(g,q,W,H,c.tile,'e','var hc=travel;','var z=0;raw+z',2);
  const f=new Function('travel','raw',code.slice(0,code.lastIndexOf(';')+1)+'return '+code.slice(code.lastIndexOf(';')+1));
  const pad=W*(.05*q.organic/100+.008+.06*q.softness/100);
  for(let k=0;k<=40;k++){
   const e=k/40,s=c.s0+(1-c.s0)*Math.min(1,e*1.12),dia=g.w0+(g.wF-g.w0)*e+pad;
   for(const r of [0,.25,.5,.75,1]){
    const cover=f(r,100*s)*c.tile/10000;
    const need=Math.max(Math.min(dia/W,1+Math.abs(2*g.cx/W-1)*(1-r)),Math.min(dia/H,1+Math.abs(2*g.cy/H-1)*(1-r)));
    a(cover+1e-6>=need,[W,H,d,e,r,s,cover,need].join(','));
   }
  }
 }
});