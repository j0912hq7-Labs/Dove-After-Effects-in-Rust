'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
require('./chocolate-profile.cjs').activate();
const {convert,resize}=require('./studio-pixels.cjs');
const make=()=>{
 const pixels=640*360,src=Buffer.alloc(pixels*3),rgba=Buffer.alloc(pixels*4),stored=Buffer.alloc(pixels*4);
 for(let i=0;i<pixels;i++){
  const alpha=[0,1,42,127,128,222,254,255][i%8];
  stored[4*i+3]=rgba[4*i+3]=alpha;
  for(let j=0;j<3;j++){const v=(i*31+j*47)%256;
   src[3*i+j]=rgba[4*i+j]=v;stored[4*i+j]=Math.round(v*alpha/255);
  }
 }
 const hdr={width:640,height:360,depth:8,channels:4};
 return {src,original:{...hdr,data:rgba},actual:{...hdr,data:stored}};
};
test('sRGB black-premultiplied cutout makes exactly the same linear thumbnail as straight RGBA',()=>{
 const {src,original,actual}=make(),old=Buffer.from(actual.data);
 const ref=convert(original,true,true),got=convert(actual,true,true,src);
 a.deepEqual(got,ref);a.deepEqual(resize(got.light),resize(ref.light));a.deepEqual(actual.data,old);
 a(!resize(convert(actual,true,true).light).equals(resize(ref.light)));
});
test('never infer association or map a changed cutout, time offset, missing alpha or wrong reference',()=>{
 const {src,actual}=make();a.throws(()=>convert(actual,true,false,src));
 a.throws(()=>convert({...actual,depth:16},true,true,src));
 a.throws(()=>convert({...actual,channels:3},true,true,src));
 a.throws(()=>convert(actual,true,true,src.subarray(1)));
 for(let i of [0,1,2,4,7]){actual.data[4*i]^=1;a.throws(()=>convert(actual,true,true,src),/cutout RGB mismatched/);actual.data[4*i]^=1;}
 const bad=Buffer.from(src);bad[21]^=1;a.throws(()=>convert(actual,true,true,bad),/cutout RGB mismatched/);
});