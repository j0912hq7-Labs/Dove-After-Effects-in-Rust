/* Validate the two original input sequences. This pass checks exported
   pixels and the displacement of the red paint, never AE render quality. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const png=require('../../Dove/js/png.js');
const out=path.resolve(process.argv[2]||path.join(process.env.DOVE_STUDIO_EVIDENCE||path.join(__dirname,'../evidence'),'coupe-640'));
const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json'),'utf8'));
const {metadata,frames}=manifest;
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
assert.equal(frames.length,72);
assert.deepEqual(metadata.frameRate,[30,1]);
const report={provenance:metadata.origin,source:metadata.source,shots:{}};
for(const [name,digest] of Object.entries(metadata.source)){
  const target=path.join(__dirname,name==='png.js'?'../../Dove/js/png.js':name);
  assert.equal(sha(fs.readFileSync(target)),digest,'source changed '+name);
}
// A paint threshold can change under reflections. Check its silhouette
// midpoint and the optical projection of a fixed chassis point separately.
function projectBodyPixel(id,i){
  const b=id==='B',t=(i-17.5)/30;
  const eye=b?[-5.19+.98*t,1.18+.11*t,7.97-.67*t]:[4.76-.84*t,1.54-.23*t,8.37-.71*t];
  const aim=b?[.39-1.03*t,.77-.035*t,-.07]:[.50-1.05*t,.78+.039*t,-.12];
  const dot=(v,w)=>v.reduce((n,x,j)=>n+x*w[j],0);
  const unit=v=>v.map(x=>x/Math.hypot(...v));
  const vectorTo=v=>v.map((x,j)=>x-eye[j]);
  const front=unit(vectorTo(aim)),right=unit([-front[2],0,front[0]]),location=vectorTo([0,.60,0]);
  return 320+640*dot(location,right)/dot(location,front)/(b?.785:.819);
}
const seen=new Set();
for(const id of ['A','B']){
  const sequence=frames.filter(f=>f.shot===id);
  assert.equal(sequence.length,36);
  let previous=null;
  const stats=[];
  for(const [i,f] of sequence.entries()){
    assert.equal(f.frame,i);
    assert.equal(f.file,id+'/'+id+'_'+String(i).padStart(4,'0')+'.png');
    const encoded=fs.readFileSync(path.join(out,f.file));
    assert.equal(encoded.length,f.bytes);
    assert.equal(sha(encoded),f.sha256);
    assert.ok(!seen.has(f.sha256));seen.add(f.sha256);
    const {width,height,depth,channels,data}=png.decode(encoded);
    assert.deepEqual([width,height,depth,channels],[640,360,8,3]);
    let travel=0,cx=0,cy=0,pixels=0,left=width,right=-1,bottom=-1,top=height;
    for(let offset=0;offset<data.length;offset+=3){
      const r=data[offset],g=data[offset+1],b=data[offset+2];
      if(previous)travel+=Math.abs(r-previous[offset])+Math.abs(g-previous[offset+1])+Math.abs(b-previous[offset+2]);
      if(r>120 && r>2.15*g && r>1.85*b){
        const x=(offset/3)%width,y=Math.floor(offset/(width*3));
        pixels++;cx+=x;cy+=y;
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
    }
    assert.ok(pixels>5000 && left>0 && right<width-1 && top>0 && bottom<height-1,'clipped '+f.file);
    if(previous)assert.ok(travel/data.length>0.5);
    stats.push({i,pixels,cx:cx/pixels,cy:cy/pixels,left,right,top,bottom,boundsCentre:(left+right)/2,
      chassis:projectBodyPixel(id,i),meanAbsDelta:travel/data.length});
    previous=data;
  }
  const shifts=stats.slice(1).map((s,i)=>s.cx-stats[i].cx);
  const bounds=stats.slice(1).map((s,i)=>s.boundsCentre-stats[i].boundsCentre);
  const chassis=stats.slice(1).map((s,i)=>s.chassis-stats[i].chassis);
  assert.ok(Math.min(...bounds)>0&&Math.min(...chassis)>0,'reversed projected motion');
  const summary={frames:sequence.length,deltaX:stats.at(-1).cx-stats[0].cx,minDeltaX:Math.min(...shifts),maxDeltaX:Math.max(...shifts),
    minBoundsShift:Math.min(...bounds),maxBoundsShift:Math.max(...bounds),minChassisShift:Math.min(...chassis),maxChassisShift:Math.max(...chassis),
    minMeanAbsDelta:Math.min(...stats.slice(1).map(s=>s.meanAbsDelta)),countBackwards:shifts.filter(x=>x<=0).length};
  console.log(id,summary);
  assert.ok(summary.deltaX>60);
  report.shots[id]={summary,stats};
}
report.files=seen.size;
fs.writeFileSync(path.join(out,'quality.json'),JSON.stringify(report,null,2)+'\n');
fs.copyFileSync(path.join(__dirname,'viewer.html'),path.join(out,'index.html'));
