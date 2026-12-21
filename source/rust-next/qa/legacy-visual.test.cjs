'use strict';
const {test}=require('node:test'),A=require('node:assert/strict');
const {W,H,N,luma,metric,displacement,signature,compare,effectiveLevels,pitch}=require('./legacy-visual-stat.cjs');
function plane(fn){
 const pixels=new Uint8Array(N*3);let j=0;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const v=fn(x,y);
  for(let k=0;k<3;k++)pixels[j++]=Array.isArray(v)?v[k]:v;
 }
 return pixels;
}
test('原片不变、低纹理、无亮部和纯白时保持不可测状态',()=>{
 const raw=plane(()=>40),white=plane(()=>255);
 const empty=metric(raw,raw,true),all=metric(white,white,true);
 A.equal(empty.mae,0);A.equal(empty.bright,null);A.equal(empty.lightX,null);
 A.equal(empty.edgeRatio,null);A.equal(empty.center.headroom,0);
 A.equal(empty.grid.x.cells,null);A.equal(all.all.headroom,null);
 A.equal(all.shadow,null);A.equal(displacement(raw,raw).supported,0);
 A.equal(effectiveLevels([]),null);A.throws(()=>luma(new Uint8Array(2)));
});
test('冷暖、中央增光、暗角与过曝的方向和幅度独立',()=>{
 const raw=plane(()=>100),warm=plane((x,y)=>x<W/2?[160,100,40]:100);
 const fx=plane((x,y)=>Math.hypot((2*x-W)/W,(2*y-H)/H)<.5?255:60);
 const r=metric(raw,fx),w=metric(raw,warm);
 A.equal(r.center.meanY,155);A.equal(r.corner.meanY,-40);
 A.equal(r.center.headroom,1);A.ok(Math.abs(r.lightX-.5)<.002);
 A.equal(w.warmth,60);A.equal(w.lightX,.25);A.equal(w.chromaDelta,60);
 A.ok(r.clipDelta>.19&&r.clipDelta<.2);
});
test('规则网格检出水平和垂直尺度，纯色和灰阶均衡不混淆',()=>{
 const raw=plane((x,y)=>x%256),fx=plane((x,y)=>(Math.floor(x/16)+Math.floor(y/12))%2?20:215);
 const data=metric(raw,fx,true);
 A.equal(data.grid.x.cells,40);A.equal(data.grid.x.spacing,16);
 A.equal(data.grid.y.cells,30);A.equal(data.grid.y.spacing,12);
 A.equal(data.distinctGreen,2);A.equal(data.greenLevels,2);
 A.equal(effectiveLevels(Array(16).fill(4)),16);
 A.equal(pitch(new Float64Array(32)).coherence,0);
});
test('校验有纹理块的位移方向，平移和无移动分开记录',()=>{
 let s=19;const raw=plane(()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s>>>24;});
 const shifted=plane((x,y)=>raw[((y+6)%H*W+(x-9+W)%W)*3]);
 const move=displacement(raw,shifted),still=displacement(raw,raw);
 A.ok(move.supported>=60);A.equal(move.changed,move.supported);A.equal(move.medianX,9);A.equal(move.medianY,-6);
 A.equal(move.deviation,0);A.equal(move.boundary,0);A.equal(move.correlation,1);
 A.equal(still.changed,0);A.equal(still.stable,still.eligible);A.equal(still.medianShift,null);
});
test('同帧差分方向、强弱比和采样误差分开，零差不当成相似度证据',()=>{
 const raw=plane(()=>60),fx=plane(()=>80),strong=plane(()=>100),darker=plane(()=>40);
 const p=signature(raw,fx),q=signature(raw,strong),r=signature(raw,darker),z=signature(raw,raw);
 A.equal(p.length,80*45*3);A.deepEqual(compare(p,q),{direction:1,difference:20,energyRatio:.5});
 A.equal(compare(p,r).direction,-1);A.equal(compare(p,z).direction,null);
 A.equal(compare(z,z).energyRatio,null);A.throws(()=>compare(p,z.subarray(4)));
});
