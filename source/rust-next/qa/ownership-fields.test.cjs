'use strict';
const {test}=require('node:test'),A=require('node:assert/strict'),zlib=require('node:zlib');
const {field,createFields}=require('./ownership-roto.cjs');
const {verifyJob}=require('./ownership-run.cjs');
const path=require('node:path');
function decode(b){
 A.equal(b.toString('hex',0,8),'89504e470d0a1a0a');
 let at=8,idat,w,h;const chunks=[];
 while(at<b.length){
  const len=b.readUInt32BE(at),end=at+8+len,name=b.toString('ascii',at+4,at+8);chunks.push(name);
  A.equal(zlib.crc32(b.subarray(at+4,end)),b.readUInt32BE(end));
  const raw=b.subarray(at+8,end);
  if(name==='IHDR'){w=raw.readUInt32BE(0);h=raw.readUInt32BE(4);A.deepEqual([...raw.subarray(8)],[8,2,0,0,0]);}
  if(name==='IDAT')idat=zlib.inflateSync(raw);at=end+4;
 }
 A.deepEqual(chunks,['IHDR','IDAT','IEND']);A.equal(at,b.length);A.equal(idat.length,(w*3+1)*h);
 for(let n=0;n<h;n++)A.equal(idat[(w*3+1)*n],0);
 const get=(x,y)=>idat[(w*3+1)*y+1+x*3];
 return {w,h,get};
}
test('G07 人工输入的四组灰阶 PNG 尺寸、方向、活动遮罩和块校验',()=>{
 const q=[640,360],read=(kind,n=0)=>decode(field(q,kind,n));
 const a=read('afield'),b=read('bfield'),t=read('tfield'),m=read('amask'),end=read('amask',11);
 A.deepEqual([a.w,a.h],q);A.equal(a.get(0,0),0);A.equal(a.get(639,0),255);
 A.equal(b.get(0,0),255);A.equal(b.get(639,0),0);A.equal(t.get(0,0),0);A.equal(t.get(0,359),255);
 A.equal(m.get(310,180),255);A.equal(m.get(170,180),255);A.equal(end.get(170,180),0);
});
test('G07 禁止生产复用、过大测试图和未绑定的临时目录',()=>{
 for(const args of [[[641,360],'amask',1],[[16,16],'raw',1],[[16,16],'tfield',12],[[15,16],'tfield',1]])
  A.throws(()=>field(...args));
 for(const q of [{reuse:true,frames:12},{reuse:false,frames:11}])A.throws(()=>createFields(q,[]));
 const loc={local:path.resolve('__virtual_private_trial__')};
 A.throws(()=>verifyJob(loc,{trial:path.join(loc.local,'trial.aep')},{job:'Roto_abc',dir:path.resolve('__outside__')},'roto'));
});
