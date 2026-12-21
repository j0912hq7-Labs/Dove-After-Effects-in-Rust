'use strict';
const a=require('node:assert/strict'),{test}=require('node:test');
const {audit,lab,synthetic,expand,compare}=require('./studio-rgb-model.cjs');
const png=require('../Dove/js/png.js');
test('model inputs, depth mean, gray motion and previews agree exactly for 8 and 16 bit equivalents',async()=>{
  const r=await audit();a(r.ok);
  const cases=Object.fromEntries(r.pairs.map(p=>[p.name,p]));
  a.deepEqual(r.masks[0],r.masks[1]);
  for(const v of r.pairs){
    a(Object.values(v.equal).every(Boolean),v.name);
    for(const row of [v.lo,v.hi]){
      a.equal(row.seg.invalid+row.dep.invalid+row.gray.invalid,0);
      a(row.seg.min>=-.5&&row.seg.max<=.5);
      a(row.dep.min>=-2.12&&row.dep.max<=2.641);
      a(row.gray.min>=0&&row.gray.max<=1);
      a(row.mean.every(x=>x>=0&&x<=1));
    }
  }
  // A new alpha value alone must not trigger another exposure or matte
  // conversion. The black-multiplied chart has genuinely different RGB.
  for(const key of ['lo','hi']){
    a(Object.values(compare(cases.rgb[key],cases.opaque[key])).every(Boolean));
    a(Object.values(compare(cases.opaque[key],cases.straight[key])).every(Boolean));
    a.notEqual(cases.straight[key].seg.sha,cases.black[key].seg.sha);
    a.equal(cases.boundary[key].seg.max,.5);
  }
});
// Independent pixel-centre reference: preserve the fractional part all the
// way to the boundary and clamp both neighbours separately at image edges.
function check(image,values,n){
  const {width:w,height:h,channels:channels,data,depth}=image,peak=depth===8?255:65535;
  const avg=[.485,.456,.406],sd=[.229,.224,.225],isnet=n===1024;
  a(isnet||n===518);let worst=0,checked=0;
  for(let y=0;y<n;y++){
    const sy=h*(2*y+1)/(2*n)-.5,iy=Math.floor(sy),dy=sy-iy,r0=Math.max(0,iy)*w,r1=Math.min(h-1,iy+1)*w;
    for(let x=0;x<n;x++){
      const sx=w*(2*x+1)/(2*n)-.5,ix=Math.floor(sx),dx=sx-ix,c0=Math.max(0,ix),c1=Math.min(w-1,ix+1);
      for(let ch=0;ch<3;ch++){
        const input=channels<3?0:ch;
        const tl=data[(r0+c0)*channels+input],tr=data[(r0+c1)*channels+input];
        const bl=data[(r1+c0)*channels+input],br=data[(r1+c1)*channels+input];
        const top=tl+dx*(tr-tl),bottom=bl+dx*(br-bl),unit=(top+dy*(bottom-top))/peak;
        const expected=isnet?unit-.5:(unit-avg[ch])/sd[ch];
        const got=values[ch*n*n+y*n+x];
        worst=Math.max(worst,Math.abs(expected-got));checked++;
      }
    }
  }
  a.equal(checked,values.length);a(worst<1.3e-7,'max absolute tensor error '+worst);
}
test('per-element reference catches upper and left extrapolation and native 16-bit quantization',async()=>{
  let count=0;
  const r=lab((image,v,n)=>{check(image,v,n);count+=v.length;});
  await r.inspect(synthetic('boundary'));
  await r.inspect(expand(synthetic('black')));
  const small=Uint16Array.from([1,1234,32767,32768,61588,65534]);
  await r.inspect(png.encode(3,2,'gray16',small));
  a.equal(count,3*3*(1024*1024+518*518));
});
