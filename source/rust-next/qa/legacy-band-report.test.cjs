'use strict';
const {test}=require('node:test'),A=require('node:assert/strict');
const {shift,checkShape}=require('./legacy-band-report.cjs');
const q=require('./legacy-chart-faultline.cjs'),vm=require('node:vm');
const plate=()=>({width:384,height:192,depth:16,channels:4,data:new Uint16Array(384*192*4)});
function frames(key,direction,blur=0,error=null){
 const a=plate(),b=plate(),opacity=68,expected=direction*24.192;
 for(let y=0;y<192;y++){
  const active=(y%52)<20,shifted=error==='all'||(active&&error!=='missing');
  for(let x=0;x<384;x++){
   const pos=(384*y+x)*4;
   const signal=u=>{
    if(key==='edge')return u>=44&&u<340?65535:0;
    if((key==='peak'||key==='half')&&u>=92&&u<98)return key==='peak'?6553:3276;
    return u>=96?(key==='half'?590:1180):0;
   };
   const at=x-(shifted?expected*(error==='wrong'?-1:1):0),ix=Math.floor(at),d=at-ix,raw=signal(x);
   let gate=0;
   for(let j=-blur;j<=blur;j++)gate+=((1-d)*signal(ix+j)+d*signal(ix+1+j))/(2*blur+1);
   const bias=key==='edge'?3:0;a.data[pos+bias]=raw;b.data[pos+bias]=Math.round(raw*.32+gate*.68);
  }
 }
 return shift(a,b,opacity,key,expected,52,20);
}
test('条带间距、方向、位移、拖尾和半透明区域均由像素独立判读',()=>{
 for(const key of ['before','peak','after','half','edge'])for(const sign of [1,-1]){
  const crisp=frames(key,sign),trail=frames(key,sign,2);
  for(const r of [crisp,trail]){
   A.equal(r.on,80);A.equal(r.moved,80);A.equal(r.miss.length,0);A.equal(r.extra.length,0);
   A.equal(r.disagree.length,0);A.ok(r.maxError<.1,r.maxError);
  }
  if(crisp.width!==null)A.ok(trail.width>crisp.width+2);
 }
});
test('反向、整幅横移、未动和错误的效果引用均会被拒绝',()=>{
 for(const key of ['before','peak','half','edge']){
  A.equal(frames(key,1,0,'all').extra.length,112);
  A.equal(frames(key,1,0,'missing').miss.length,80);
  A.equal(frames(key,1,0,'wrong').miss.length,80);
 }
 const p={bandWidth:52,bandShift:42,bandTrail:24};
 const path=[[-12,0]];
 for(let y=0;y<192;y+=52)path.push([-8,y],[392,y],[392,y+20],[-8,y+20]);
 path.push([-12,176]);
 const r={path,index:1,axis:2,repeat:1,radius:2.4,center:[167.808,96]};
 A.deepEqual(checkShape(r,p),{pitch:52,duty:20});
 for(const changes of [{index:2},{axis:3},{radius:0},{center:[192,96]},{path:path.slice(1)}])A.throws(()=>checkShape({...r,...changes},p));
});
test('新条带组使用已安装的偏移和方框模糊，关闭错误槽位前停止',()=>{
 const plan=q.options('faultline-bands');A.deepEqual(plan.depths,[32,16]);
 const items=q.alternatives(plan,32,'ov-slice-band',{box:15,offset:12});
 A.deepEqual(items.map(v=>v.choice),['full','no-15','off']);A.equal(items.flatMap(v=>v.keys).length,18);
 A.throws(()=>q.alternatives(plan,16,'ov-slice-band',{box:7,offset:8}));
 new vm.Script(q.source({op:'candidate',query:'observe',bandInfo:true}));
});
