'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const g={};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../Dove/jsx/rust-clock.jsx'),'utf8'),{$:{global:g}});
function setup(fps=30000/1001) {
 const fd=1/fps,cut=61*fd,peak=62*fd,policy=g.DoveClock.windowPair({cut,envelope:{plan:{peak}}},fd,String);
 const expressions=Object.fromEntries(Object.entries(policy).map(([k,v])=>[k,new vm.Script(v)]));
 return (frame,amount,top=amount,u=.6,h=0)=>{
  const M=Object.assign(new Number(amount),{valueAtTime(t){a.ok(Math.abs(t-peak)<1e-7);return top;}});
  const t=Math.max(0,Math.min(1,(u-h)/Math.max(.0001,1-h))),E=t*t*(3-2*t);
  const scope=vm.createContext({time:frame*fd,thisComp:{layer(l){
   a.equal(l,'Dove Control');return {effect(f){a.ok(['M','E'].includes(f));return i=>{a.equal(i,1);return f==='M'?M:E;};}};
  }}});
  return Object.fromEntries(Object.entries(expressions).map(([k,v])=>[k,v.runInContext(scope)]));
 };
}
const near=(x,y)=>a.ok(Math.abs(x-y)<1e-9,[x,y].join(' != '));
test('one active image on each side of the shared window after the cut at every gain',()=>{
 for(const rate of [24000/1001,30000/1001,60]){
  const sample=setup(rate);
  for(const f of [59,60.25,60.75,60.999,61-1e-7,61,61.25,62,63,65]){
   for(const n of [0,1,5,25,50,75,99,100]){
    const {inside,live,outside,extent}=sample(f,n);
    const before=f<60.99999,on=n>0?100:0;
    near(live,before?on:0);near(inside,before?n:on);near(outside,on);
    near(extent,before ? .648 : 1-(1-.648)*n/100);
    // After the cut the two premultiplied mattes leave no room for
    // the untransformed frame underneath at any point along the edge.
    if(!before)for(const mask of [0,.1,.5,.9,1])near(inside*mask+outside*(1-mask),on);
   }
  }
 }
});
test('opening advances through the tail, keeps the original curve at full gain, and bypasses at zero',()=>{
 const sample=setup();
 for(const peak of [1,5,50,99,100]){
  let prev=-1;
  for(let i=0;i<=20;i++){
   const u=i/20,t=Math.max(0,(u-.2)/.8),q=t*t*(3-2*t);
   const r=sample(61+u*5,peak*(1-u),peak,u,.2);
   near(r.extent,1-(1-q)*peak/100);a.ok(r.extent>=prev-1e-8);prev=r.extent;
   if(!r.inside)a.equal(r.live+r.outside,0);
  }
 }
 const manual=sample(61,80,14);near(manual.extent,1-.352*.8);
 const off=sample(62,-1,-5);a.equal(off.inside+off.outside+off.live,0);
 const high=sample(60,101,120);near(high.inside,100);
});
