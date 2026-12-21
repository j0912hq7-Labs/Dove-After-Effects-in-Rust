'use strict';
// Standalone read-only receipt and PNG audit, no CEP or AE connection.
// Usage: node qa/audio-clock-results.cjs .../pending/audio/1684170f
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),zlib=require('node:zlib');
const {cases,sha,build}=require('./audio-clock-cases.cjs');
function decode(data) {
 // The fixture is narrowly scoped to AE's 640 x 360 non-interlaced RGBA PNG.
 assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 const blocks=[];let pos=8,header=false,end=false;
 while(pos+12<=data.length){
  const n=data.readUInt32BE(pos),type=data.toString('ascii',pos+4,pos+8),block=data.subarray(pos+8,pos+8+n);
  assert.ok(pos+12+n<=data.length);
  if(zlib.crc32)assert.equal(zlib.crc32(data.subarray(pos+4,pos+8+n)),data.readUInt32BE(pos+8+n));
  if(type==='IHDR'){assert.equal(header,false);header=true;assert.equal(block.toString('hex'),'00000280000001680806000000');}
  else if(type==='IDAT'){assert(header);blocks.push(block);}
  else if(type==='IEND'){end=true;assert.equal(pos+12,data.length);}
  pos+=12+n;
 }
 assert.ok(header&&end&&blocks.length);
 const W=640,H=360,B=4,stride=W*B,total=stride*H;
 const inflated=zlib.inflateSync(Buffer.concat(blocks),{maxOutputLength:total+H});
 assert.equal(inflated.length,total+H);
 const out=Buffer.alloc(total);let off=0,i=0;
 for(let y=0;y<H;y++){
  const filter=inflated[off++];assert(filter<=4);
  for(let p=0;p<stride;p++,i++){
   const x=p>=B?out[i-B]:0,z=y?out[i-stride]:0,w=p>=B&&y?out[i-stride-B]:0;
   let v=0;
   if(filter===1)v=x;
   else if(filter===2)v=z;
   else if(filter===3)v=(x+z)>>>1;
   else if(filter===4){
    const k=x+z-w,a=Math.abs(k-x),b=Math.abs(k-z),c=Math.abs(k-w);
    v=a<=b&&a<=c?x:b<=c?z:w;
   }
   out[i]=(inflated[off++]+v)&255;
  }
 }
 return out;
}
function pixels(old,img){
 const sums=[0,0,0];let changed=0,alpha=0;
 for(let i=0;i<old.length;i+=4){
  const r=img[i]-old[i],g=img[i+1]-old[i+1],b=img[i+2]-old[i+2];
  if(r||g||b)changed++;
  if(img[i+3]!==old[i+3])alpha++;
  sums[0]+=r;sums[1]+=g;sums[2]+=b;
 }
 return {dY:(sums[0]*0.2126+sums[1]*0.7152+sums[2]*0.0722)/(640*360),changed,alpha};
}
function audit(dir,allowPartial=false){
 const content=path.basename(dir);assert.match(content,/^[0-9a-f]{8}$/);
 const get=n=>{assert.match(n,/^[a-z0-9.-]+$/);assert.ok(!n.includes('..'));
   const p=path.join(dir,n),s=fs.lstatSync(p);
   assert.ok(s.isFile()&&!s.isSymbolicLink()&&s.size<=12*1024*1024);
   return fs.readFileSync(p);
 };
 const json=n=>JSON.parse(get(n+'.json').toString('utf8').replace(/^\uFEFF/,''));
 const all=fs.readdirSync(dir),rows=[];
 for(const [tag,s]of Object.entries(cases)){
  const name='v5-'+tag;
  if(!all.includes(name+'-create.intent.json')){assert.ok(allowPartial||s.crop,'missing '+name);continue;}
  if(!all.includes(name+'-analyze.receipt.json')){assert.ok(allowPartial);continue;}
  const created=json(name+'-create.receipt'),analysis=json(name+'-analyze.receipt');
  const hasLayer=all.includes(name+'-apply.receipt.json'),f=created.after;
  assert.ok(f.active===f.id&&f.id!==2&&f.source.length===3&&!f.live.length);
  assert.equal(f.frame,s.pointer);assert.ok(Math.abs(f.fd-s.d/s.n)<1e-10);
  assert.equal(json(name+'-create.intent').assets[0].sha,sha(build(tag)));
  const records={};
  for(const stage of ['create','analyze',...(hasLayer?['apply']:[])]){
   const tag=name+'-'+stage,receipt=json(tag+'.receipt'),req=json(tag+'.intent');
   const x=receipt.after;
   assert.deepEqual([req.content,receipt.content,receipt.caseId,receipt.stage,receipt.panel.session],
     [content,content,name,stage,req.panel.session]);
   assert.deepEqual([receipt.panel.project,receipt.panel.session],[created.panel.project,created.panel.session]);
   assert.deepEqual([x.id,x.active,x.source,x.queue,x.originalSha,x.originalTime,x.frame,x.fd],
     [f.id,f.id,f.source,f.queue,f.originalSha,f.originalTime,f.frame,f.fd]);
   assert.deepEqual(receipt.temp.remaining,[]);
   assert.equal(x.live.length,stage==='apply'?1:0);
   records[stage]={sha256:sha(get(tag+'.receipt.json')),recovered:receipt.recovered,temporary:receipt.temp.observed.length};
  }
  const row={name,content,id:f.id,project:created.panel.project,session:created.panel.session,actualFD:f.fd,sourceSample:s.sample,theory:s.theoretical,expected:s.hit,exactHalf:s.exactHalf??s.k===0,
    candidate:analysis.panel.cue?.candidate,stamp:analysis.panel.stamp,records};
  if(s.crop){row.cropped=analysis.clockMeasurement;assert.ok(row.cropped);}
  if(!hasLayer){
   assert.ok(s.crop||allowPartial);row.phase='analysis-only';row.clockOK=!!row.cropped?.pass;
   rows.push(row);continue;
  }
  const applied=json(name+'-apply.receipt'),m=applied.after.live[0],t=m.timing;
  assert.ok(m.active&&m.preset==='flash'&&t.synced);
  assert.deepEqual([t.sample,t.candidateFrame,Math.round(t.peak/f.fd),m.peakFrame,Math.round(t.cut/f.fd),t.offsetFrames,t.frames],
    [s.crop?s.crop.local:s.sample,s.hit,s.hit,s.hit,s.pointer,0,12]);
  assert.equal(analysis.panel.cue.candidate,s.hit);assert.equal(analysis.panel.cue.target,s.hit);
  assert.ok(Math.abs(t.sampleTime-s.seconds)<1e-8&&Math.abs(t.quantizationMs-s.quantizationMs)<.001);
  assert.ok(applied.panel.bound===m.id&&applied.panel.cue.candidate===s.hit);
  const r=json(name+'-light.measurement');assert.deepEqual([r.target,r.measured,r.delta,r.stats.length],[s.hit,s.hit,0,5]);
  const frames=[];
  for(const side of [-2,-1,0,1,2]){
   const frame=s.hit+side,ref=r.stats.find(x=>x.frame===frame),a=[];
   for(const [k,token] of [['before','ref'],['after','dest']]){
    const stem='audio-'+name+'-'+k+'-'+frame;
    const ticket=json(stem+'.intent');
    assert.deepEqual([ticket.caseId,ticket.stage,ticket.frame,ticket.content,ticket.source],[name,k,frame,content,f.id]);
    const data=decode(get(stem+'.png'));assert.equal(sha(data),ref[token]);a.push(data);
   }
   const v=pixels(...a);assert.equal(v.changed,ref.rgb);assert.equal(v.alpha,0);
   assert.ok(Math.abs(v.dY-ref.dY)<1e-7);
   frames.push({frame,...v});
  }
  const ranked=frames.slice().sort((a,b)=>b.dY-a.dY);
  assert.ok(ranked[0].frame===s.hit&&ranked[0].dY>ranked[1].dY&&ranked[0].dY>0);
  Object.assign(row,{phase:'applied',clockOK:true,localSample:t.sample,quantizationMs:t.quantizationMs,
    actual:m.peakFrame,measured:ranked[0].frame,margin:ranked[0].dY-ranked[1].dY,frames});
  rows.push(row);
 }
 assert.equal(new Set(rows.map(x=>JSON.stringify([x.session,x.project,x.id]))).size,rows.length);
 return {content,scope:'Read-only receipt, virtual fixture source digest and independent decoding of paired 640x360 PNGs; does not dispatch to AE.',
    completed:rows.filter(x=>x.phase==='applied').length,pairedPNGs:rows.filter(x=>x.frames).length*10,
    observedOnly:rows.filter(x=>x.phase==='analysis-only').length,clockMisses:rows.filter(x=>!x.clockOK).map(x=>x.name),rows};
}
if(require.main===module)console.log(JSON.stringify(audit(path.resolve(process.argv[2]),process.argv[3]==='--partial'),null,2));
module.exports={audit,pixels,decode};
