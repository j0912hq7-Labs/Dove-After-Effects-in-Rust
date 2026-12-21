'use strict';
// Windows AE. Read only native captured frames. Copy full resolution originals
// into a self-contained private evidence folder with no source footage links.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const png=require('../Dove/js/png.js'),[run,label,ver,action]=process.argv.slice(2);
a.equal(p.basename(run),'20261219-rust');a.match(label,/^wa[0-9]{2}$/);a.match(ver,/^[a-f0-9]{8}$/);
a.ok(['check','publish','verify'].includes(action));
const home=p.join(run,'ae501'),out=p.join(run,'盲看','开窗实拍-'+ver+'-'+label),dst=p.join(out,'原图');
const json=f=>JSON.parse(fs.readFileSync(f)),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const entries=new Map(),frames=[59,60,61,62,63,64,65],levels=[0,1,5,25,50,75,99,100];
function emit(f,b,sha){
 a.equal(hash(b),sha);if(action==='publish')fs.writeFileSync(f,b,{flag:'wx'});
 if(action!=='check')a.equal(hash(fs.readFileSync(f)),sha);
 entries.set(p.relative(out,f).replace(/\\/g,'/'),sha);
}
if(action==='publish'){fs.mkdirSync(out);fs.mkdirSync(dst);}
function take(v,t){
 const dir=p.join(home,'sequence-chain',v,t),file=f=>json(p.join(dir,f+'.json')),done=file('complete');
 a.equal(done.last.content,v);a.equal(done.last.count,47);a.equal(done.last.items,85);a.equal(done.last.frame,61);
 const cover=file('g2-reply').state.layers[0].coverage;
 a(cover.shared&&cover.window&&cover.gate&&cover.maskA===cover.maskW&&cover.proof);
 const cache=new Map();
 function get(k,n){
  if(!cache.has(k))cache.set(k,file(k+'-shots'));
  const s=cache.get(k)[n];
  a.deepEqual([s.frame,s.width,s.height,s.key],[n,2160,3840,'sq-'+t+'-'+k+'-'+n]);
  const r=done.rows[k].list.find(x=>x.frame===n);a(r);a.equal(s.sha,r.sha);
  return s;
 }
 return {dir,file,done,get,cover,raw(k,n,name){
  const s=get(k,n),b=fs.readFileSync(p.join(home,'images',v,s.key+'.png'));a.equal(hash(b),s.sha);
  const native=png.decode(b);a.deepEqual([native.width,native.height,native.depth,native.channels],[2160,3840,8,4]);
  if(name)emit(p.join(dst,name+'-'+n+'.png'),b,s.sha);
  return native.data;
 }};
}
function diff(A,B){
 let pixels=0,changed=0,sum=0,peak=0,newAlpha=0,alphaDiff=0;
 for(let i=0;i<A.length;i+=4){
  const r=Math.abs(A[i]-B[i]),g=Math.abs(A[i+1]-B[i+1]),b=Math.abs(A[i+2]-B[i+2]);
  pixels++;if(r+g+b)changed++;sum+=r+g+b;peak=Math.max(r,g,b);
  if(B[i+3]!==255)newAlpha++;if(B[i+3]!==A[i+3])alphaDiff++;
 }
 a.equal(pixels,8294400);return {mae:sum/(pixels*3),changed,peak,newAlpha,alphaDiff};
}
function load(v,t,k){return json(p.join(home,'sequence-chain',v,t,k+'.json'));}
const prev=take('03b9e0b5','wa04'),orig=take('0258767e','wa03'),now=take(ver,label);
const movieName='闪白叠画中画-'+ver+'-'+label,video=json(p.join(run,'实剪',movieName+'.json'));
a.equal(video.frames,37);a.deepEqual(video.decodedIdenticalToPrior,[]);
emit(p.join(out,'常速.mp4'),fs.readFileSync(p.join(run,'实剪',movieName+'.mp4')),video.sha256);
const table=[],counts=[],index=now.file('fullfilm');
for(const [k,z] of Object.entries(now.done.rows)){
 const ns=z.list.map(t=>t.frame);a.equal(new Set(ns).size,ns.length);
 for(const f of ns){const r=now.get(k,f);a.equal(z.list.find(q=>q.frame===f).count,0);a.equal(r.sha,hash(fs.readFileSync(p.join(home,'images',ver,r.key+'.png'))));}
 counts.push(ns.length);
}
for(const q of video.ordered){
 a.equal(q.sha256,index[q.frame].sha);a.equal(q.file,index[q.frame].key+'.png');
 if(!frames.includes(q.frame)){
   const b=fs.readFileSync(p.join(home,'images',ver,q.file));a.equal(hash(b),q.sha256);
   const px=png.decode(b);a.deepEqual([px.width,px.height,px.depth,px.channels],[2160,3840,8,4]);
   for(let j=3;j<px.data.length;j+=4)if(px.data[j]!==255)throw Error('alpha leak frame '+q.frame+' offset '+j);
 }
}
const pictures=counts.reduce((s,v)=>s+v,0)+30;a.equal(pictures,151);
const pre=prev.file('open-clock'),post=now.file('open-clock');a.equal(post.v,2);a.equal(post.pair,1);
const events=[];
for(const n of frames){
 const prior=n>=61&&n<=63?orig:prev,beforeVersion=prior===orig?'0258767e':'03b9e0b5';
 for(const [i,j] of [['first','zero'],['open','restored'],['base','clean']])a.equal(now.get(i,n).sha,now.get(j,n).sha);
 for(const z of [prev,prior])for(const k of ['first','base'])a.equal(z.get(k,n).sha,now.get(k,n).sha);
 for(const z of [prev,prior])a.deepEqual(z.done.rows.open.params,now.done.rows.open.params);
 const d=now.raw('first',n,'first'),full=now.raw('open',n,'after'),before=prior.raw('open',n,'before');
 const compare=diff(before,full),record={n,beforeVersion,compare,pre:pre.vals[(n-55)*4],post:post.vals[(n-55)*4],levels:{}};
 for(const level of levels){
   const key=level===0?'zero':level===100?'open':'gain-'+level;
   a.equal(now.done.rows[key].params.master,level);
   const b=level===100?full:level===0?d:now.raw(key,n,'g'+level);
   const delta=diff(d,b);a.equal(delta.alphaDiff+delta.newAlpha,0);
   record.levels[level]=delta;
 }
 record.firstRatio=record.levels[100].mae>0?record.levels[1].mae/record.levels[100].mae:null;
 if(record.firstRatio>.1)events.push({frame:n,issue:'firstRatio',ratio:record.firstRatio});
 table.push(record);console.log(n,beforeVersion,compare.mae.toFixed(6),record.levels[1].mae.toFixed(6),record.levels[100].mae.toFixed(6),record.firstRatio?.toFixed(4));
}
const data={version:ver,label,frames,levels,events,issues:now.done.issues,photos:pictures,windows:table,clip:{sha:video.sha256,frames:37,rate:video.frameRate,originalCount:video.ordered.length,repeat:video.decodedIdenticalToPrior}};
console.log('issues',data.issues.map(q=>q.kind),events,'images',entries.size);
const raw=Buffer.from(JSON.stringify(data,null,2)+'\n');emit(p.join(out,'读数.json'),raw,hash(raw));
if(action!=='check'){
 const page=Buffer.from(fs.readFileSync(p.join(__dirname,'window-motion.html'),'utf8').replace(/__MEASUREMENTS__/g,()=>JSON.stringify(data)));
 emit(p.join(out,'index.html'),page,hash(page));
 const manifest=[...entries.entries()].map(([file,digest])=>digest+'  '+file).join('\n')+'\n';
 if(action==='publish')fs.writeFileSync(p.join(out,'SHA256.txt'),manifest,{flag:'wx'});
 a.equal(fs.readFileSync(p.join(out,'SHA256.txt'),'utf8'),manifest);
 console.log('HTML',hash(page),'manifest',hash(Buffer.from(manifest)));
}
