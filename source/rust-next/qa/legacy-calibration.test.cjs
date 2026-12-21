'use strict';
const A=require('node:assert/strict'),{test}=require('node:test');
const {paired,inspect,marks}=require('./legacy-bpc-calibration.cjs');
const {pulse}=require('./legacy-maskfx-report.cjs'),{compare}=require('./legacy-faultline-report.cjs');
const plate=()=>({width:384,height:192,depth:16,channels:4,data:new Uint16Array(384*192*4)});
function context(){
 const returned={time:1.2,selection:[12,17],resolution:[1,1],layers:'1'.repeat(64),count:47,dirty:false,
  bpc:32,workingSpace:'linear',linear:true,bytes:1048576,session:'session',sha:'a'.repeat(64)};
 const values={high:[3,2.48,1.84,1],negative:[-.25,-.2,-.3,1]};
 return {ae:'27.0',returned,base:[{bits:32,float:{values},frames:[{mode:'opaque',key:'peak',frame:18,
  sha:'f'.repeat(64),pngDepth:16,channels:4,bytes:2100,samples:{240:[.3,.248,.184,1]}}]}]};
}
test('原工程字节不同的跨批色卡只认同源像素、浮点与上下文，不冒充同一工程',()=>{
 const a=context(),b=context();b.returned.sha='b'.repeat(64);
 A.ok(paired(a,a).sameFile);A.equal(paired(a,b).sameFile,false);
 for(const mut of [x=>x.returned.dirty=true,x=>x.returned.layers='alien',x=>x.returned.count=46,
  x=>x.returned.selection.reverse(),x=>x.returned.resolution=[2,2],x=>x.returned.session='other',x=>x.returned.time+=.001,
  x=>x.base.pop(),x=>x.base[0].bits=8,x=>x.base[0].float.values.high[0]=1,x=>x.base[0].frames[0].sha='0'.repeat(64),
  x=>x.base[0].frames[0].frame=17,x=>x.base[0].frames[0].bytes--,x=>x.base[0].frames[0].samples[240][2]=0]){
  const x=structuredClone(b);mut(x);A.throws(()=>paired(a,x));
 }
});
test('裁切的超白与中间漏底记录各自所在行，半透明与纯黑单列',()=>{
 const raw=plate();raw.data.fill(65535);const image=structuredClone(raw);
 for(const y of [32,33,35])for(let x=192;x<288;x++)image.data[(384*y+x)*4]=6553;
 for(const y of [11,12,13])for(let x=0;x<384;x++)image.data[(384*y+x)*4+3]=53000;
 A.deepEqual(inspect(image,raw),{highlight:288,cutWhite:288,opacity:[[11,13]],bands:[[32,33],[35,35]]});
 const q=compare(raw,image);A.equal(q.loss,1152);A.deepEqual(q.bounds,[0,11,383,13]);
 A.deepEqual(marks({issues:['半透明','原不透明','纯黑','负值'],half:{rms:.25}}),
  ['大幅增加半透明覆盖','不透明漏底','黑样变化','负样变化']);
});
function testBands(kind,bug){
 const raw=plate(),pic=plate();
 for(let y=0;y<192;y++){
  const crt=kind==='crt',m=kind==='upper'?32:144;
  const hit=bug==='full'||(bug!=='off'&&(crt?y%4===0:y>=m&&y<m+24));
  const scale=bug==='no-exp'&&!hit?1:Math.pow(2,crt&&hit?-.5:.25);
  for(let x=0;x<384;x++){
   const i=(y*384+x)*4,mid=!crt&&hit?110:94;
   raw.data[i]=x===94||x===95?6400:1600;
   pic.data[i]=Math.round(scale*(x===mid||x===mid+1?6400:1600));
   raw.data[i+3]=pic.data[i+3]=32768;
  }
 }
 return pulse(raw,pic,kind);
}
for(const kind of ['upper','lower','crt'])test('遮罩分区 '+kind+' 独立检出漏行、多余行和区外误遮蔽',()=>{
 const q=testBands(kind);A.equal(q.actual.length,kind==='crt'?48:24);
 A.deepEqual([q.missing,q.extra,q.missingExposure],[[],[],[]]);
 A.ok(testBands(kind,'off').missing.length);
 A.ok(testBands(kind,'full').extra.length);
 A.ok(testBands(kind,'no-exp').missingExposure.length);
});
