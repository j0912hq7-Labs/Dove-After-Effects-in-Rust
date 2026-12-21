'use strict';
// Offline-only, one low-priority process. Read existing native receipts and
// completed images from two test sessions. No exports of image pixels, host
// requests, project access, rewrites of old evidence, or UI changes.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),a=require('node:assert/strict');
const png=require('../Dove/js/png.js');
const dev=path.resolve(__dirname,'..'),next=path.dirname(dev),root=path.resolve(next,'../..');
const cont=path.join(root,'3.3开发记录/2026-10-29-dove33-implementation/continuation');
const r26=path.join(cont,'20261218-rewrite'),target=path.join(cont,'20261219-rust/studio/grid-71519ccc');
const lab=path.resolve(process.env.DOVE_LAB||'C:/DoveLab/RN20261219');
const prior=path.resolve(process.env.DOVE_AE407||'C:/Users/Administrator/Dove-20261219/lab/ae407');
const current=path.join(lab,'ae501/pending/images/71519ccc'),images=path.join(r26,'review-local/ae407-images');
const W=2160,H=3840,STRIDE=W+1,N=W*H;
const scales=[18,20,16,15,12,10,9,8,7,6,5,4,3,2,1];
const cards=['pip','portal','slit','bright','slices','timeslice','datamosh'];
const frames=[59,61,63],levels=[1,100];
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const hash=file=>sha(fs.readFileSync(file)),read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const round=v=>Number(v.toFixed(9));
const write=(file,data)=>fs.writeFileSync(path.join(target,file),JSON.stringify(data,null,2)+'\n');
function verifyGrid(){
 const where=path.join(dev,'Dove/wasm/engine.wasm'),bytes=fs.readFileSync(where);
 const api=new WebAssembly.Instance(new WebAssembly.Module(bytes),{}).exports;
 function send(q){
  const input=Buffer.from(JSON.stringify(q));a(input.length<=api.dove_limit());
  const offset=api.dove_input();new Uint8Array(api.memory.buffer,offset,input.length).set(input);
  const n=api.dove_call(input.length);a(n>0);
  const p=api.dove_result();return JSON.parse(Buffer.from(api.memory.buffer,p,n).toString());
 }
 const cases=[];
 for(const bpc of [8,16,32])for(const k of scales){
  const bpp=bpc/2,minWidth=Math.ceil(W/k),minHeight=Math.ceil(H/k);
  const factor=Math.max(...scales.filter(i=>!(W%i)&&!(H%i)&&W/i>=minWidth&&H/i>=minHeight));
  const budget=(W/factor)*(H/factor)*bpp;
  const req={op:'grid',width:W,height:H,minWidth,minHeight,bpp,budget};
  const grid=send(req),refusal=send({...req,budget:budget-1});
  a.deepEqual(grid,{ok:true,data:{factor,width:W/factor,height:H/factor,bytes:budget}});a(!refusal.ok);
  const proof=send({op:'proof',width:W,height:H,factorX:k,factorY:k,bpc,time:61/30,dt:1/30,frames:12,last:1015});
  a(proof.ok,proof.error);a.equal(proof.data.target,61);
  if(proof.data.frames.length)a.equal(proof.data.frames[0],61);
  cases.push({k,bpc,req,grid:grid.data,refusal:refusal.error,proof:proof.data});
 }
 a.equal(hash(where),sha(bytes));
 const sources={};
 for(const file of ['core/src/clock.rs','core/src/proof.rs','crates/preview-size/src/lib.rs',
   '../verification/preview-size/src/lib.rs','Dove/js/real-proof.js','Dove/js/panel.js','Dove/js/studio-proof.js',
   'Dove/js/png.js','Dove/js/frame-view.js','Dove/js/rust-dispatch.js','Dove/js/bridge.js','Dove/js/studio.js',
   'Dove/jsx/host.jsx','qa/studio-grid.cjs'])sources[file]=hash(path.join(dev,file));
 return {engine:sha(bytes),hello:send({op:'hello'}),sources,cases};
}
const fileRecord=(file,w,h,expected)=>{
 const st=fs.lstatSync(file);a(st.isFile()&&!st.isSymbolicLink());
 const raw=fs.readFileSync(file);a.equal(raw.length,st.size);
 a.equal(raw.toString('hex',raw.length-8),'49454e44ae426082');
 a.deepEqual([raw.readUInt32BE(16),raw.readUInt32BE(20),raw[24],raw[25]],[w,h,8,6]);
 const digest=sha(raw);if(expected)a.equal(digest,expected,path.basename(file));
 a.equal(st.mtimeMs,fs.lstatSync(file).mtimeMs);
 return {signature:{file:path.basename(file),sha:digest,width:w,height:h,bytes:st.size},raw};
};
function decode(record){
 const {width,height,channels,depth,data}=png.decode(record.raw);
 a.deepEqual([width,height,channels,depth],[record.signature.width,record.signature.height,4,8]);
 return data;
}
function compare(left,right){
 a.equal(left.length,right.length);
 let pixels=0,alpha=0,total=0,max=0;
 for(let i=0;i<left.length;i+=4){
  const r=Math.abs(left[i]-right[i]),g=Math.abs(left[i+1]-right[i+1]),b=Math.abs(left[i+2]-right[i+2]);
  alpha+=+(left[i+3]!==right[i+3]);
  total+=r+g+b;pixels+=+(r+g+b>0);max=Math.max(max,r,g,b);
 }
 return {pixels,alpha,mean:round(total*4/(3*left.length)),max};
}
// All sums are signed RGB code values. Even 2160*3840*255 fits int32.
a(N*255<=2147483647);
const sat=new Int32Array(STRIDE*(H+1));
function build(raw,effect,channel){
 for(let y=0,i=channel;y<H;y++){
  let run=0;
  for(let h=y*STRIDE+1,end=h+W;h<end;h++,i+=4){
   run+=effect[i]-raw[i];
   sat[h+STRIDE]=sat[h]+run;
  }
 }
}
function area(x,y){
 const col=Math.min(W-1,Math.floor(x)),row=Math.min(H-1,Math.floor(y));
 const t=x-col,u=y-row,j=row*STRIDE+col;
 return (1-u)*((1-t)*sat[j]+t*sat[j+1])+u*((1-t)*sat[j+STRIDE]+t*sat[j+STRIDE+1]);
}
function stats(k,raw,fx,ms){
 const width=Math.ceil(W/k),height=Math.ceil(H/k);
 return {k,width,height,exact:W%k===0&&H%k===0,scale:width*height/N,raw,fx,ms,
   actual:0,ref:0,refSigned:0,residual:0,bias:0,max:0,hist:new Uint32Array(511)};
}
function score(row,channel){
 const {width:w,height:h,k,scale,raw,fx,exact,hist}=row;
 const hasNative=Boolean(raw&&fx);
 let mae=0,actual=0,ref=0,total=0,bias=0,maximum=0;
 const step=STRIDE*k;
 for(let y=0,i=channel;y<h;y++){
  const y0=y*H/h,y1=(y+1)*H/h;
  let previous=0;
  for(let x=0,j=y*step;x<w;x++,j+=k,i+=4){
   let expected;
   if(exact){
    expected=(sat[j+step+k]-sat[j+step]-sat[j+k]+sat[j])*scale;
   }else{
    const x1=(x+1)*W/w;
    const a=area(x1,y1)-area(x1,y0);
    expected=(a-previous)*scale;previous=a;
   }
   ref+=Math.abs(expected);total+=expected;
   if(hasNative){
    const observed=fx[i]-raw[i],d=observed-expected,m=Math.abs(d);
    bias+=d;mae+=m;maximum=Math.max(maximum,m);actual+=Math.abs(observed);
    hist[Math.min(510,Math.ceil(m-1e-10))]++;
   }
  }
 }
 a(Math.abs(total-sat[sat.length-1]*scale)<1e-3,'signed area not conserved');
 row.ref+=ref;row.refSigned+=total;
 if(hasNative){
  row.actual+=actual;row.residual+=mae;row.bias+=bias;
  row.max=Math.max(row.max,maximum);
 }
}
function finish(row){
 const {k,width:w,height:h,exact,hist}=row;
 const n=w*h*3;
 const base={k,w,h,exact,referenceStrength:round(row.ref/n),referenceBias:round(row.refSigned/n)};
 if(!row.raw)return base;
 const above=threshold=>round(hist.slice(threshold+1).reduce((n,v)=>n+v,0)/n);
 function percentile(p){
  let count=0;
  for(let i=0;i<hist.length;i++){count+=hist[i];if(count>=p*n)return i;}
  throw Error('empty histogram');
 }
 return {...base,ms:row.ms,observedStrength:round(row.actual/n),meanAbsError:round(row.residual/n),bias:round(row.bias/n),
  max:round(row.max),p95Upper:percentile(.95),p99Upper:percentile(.99),fractionAbove8:above(8),fractionAbove24:above(24)};
}
function project(raw,fx,sets){
 for(let c=0;c<3;c++){
  build(raw,fx,c);
  for(const row of sets)score(row,c);
 }
 return sets.map(finish);
}
function campaign(){
 fs.mkdirSync(target,{recursive:true});
 const g=verifyGrid();
 write('selector.json',g);
 const medium=path.join(prior,'medium-check.json'),legacy=path.join(r26,'rust/preview-proof.json');
 const historic=read(medium),crosscheck=read(legacy);
 a.equal(historic.summary.content,'1998a2e0');
 a.deepEqual(historic.totalRuns.map(b=>b.tag),cards);
 const data={mode:'read-only numeric audit',source:{R26:'ae407/1998a2e0',current:'ae501/71519ccc',summary:hash(medium),
  legacyProof:hash(legacy),engine:g.engine,script:hash(__filename)},scales,cards:[],photos:{ae407:[],ae501:[]},checks:0};
 function live(name){
  a.match(name,/^(?:raw|cards35-[a-z0-9]+-(?:sweep(?:0|1|100)|on))-(?:59|61|63)$/);
  const shot=fileRecord(path.join(current,name+'.png'),W,H);
  data.photos.ae501.push(shot.signature);
  return shot;
 }
 const recent=new Map(frames.map(f=>{
  const shot=live('raw-'+f);
  return [f,{sha:shot.signature.sha,pixels:decode(shot)}];
 }));
 for(const {tag,name,rows} of historic.totalRuns){
  const file=path.join(prior,'proxy-'+tag+'.json');
  const bank=read(file);a.equal(bank.tag,tag);a(bank.pass);a.deepEqual(bank.scales,scales);a.deepEqual(bank.before,bank.clean);
  const card={tag,name,book:hash(file),checks:[],probes:[],now:[]};
  function photo(f,k,label,previous){
   const r=bank.series.find(s=>s.scale===k&&s.label===label).photos.find(v=>v.frame===f);
   a.equal(r.key,'proxy-'+tag+'-'+label+'-x'+k+'-'+f);
   const image=fileRecord(path.join(images,r.key+'.png'),Math.ceil(W/k),Math.ceil(H/k),r.sha);
   data.photos.ae407.push(image.signature);
   const data8=previous&&previous.sha===r.sha?previous.pixels:decode(image);
   return {sha:r.sha,ms:r.ms,pixels:data8};
  }
  for(const f of frames){
   const fresh=recent.get(f),base=scales.map(k=>photo(f,k,'raw')),full=base.at(-1);
   const zero=live('cards35-'+tag+'-sweep0-'+f);
   const check={f,zeroByteEqual:zero.signature.sha===fresh.sha,raw:compare(fresh.pixels,full.pixels),levels:[]};
   if(!check.zeroByteEqual){
    const same=compare(fresh.pixels,decode(zero));
    a.equal(same.pixels+same.alpha,0,'live zero mismatch');
   }
   for(const [i,k] of scales.entries()){
    const z=photo(f,k,'n0',base[i]);
    if(z.pixels!==base[i].pixels){
     const same=compare(base[i].pixels,z.pixels);a.equal(same.pixels+same.alpha,0,'prior zero mismatch');
    }
   }
   for(const level of levels){
    const test=scales.map(k=>photo(f,k,'n'+level));
    const high=test.at(-1),ref=live('cards35-'+tag+'-sweep'+level+'-'+f);
    const liveData=ref.signature.sha===high.sha?high.pixels:decode(ref);
    if(level===100){
     const start=live('cards35-'+tag+'-on-'+f);
     if(start.signature.sha!==ref.signature.sha){
      const same=compare(liveData,decode(start));a.equal(same.pixels+same.alpha,0,'full strength differs from restored');
     }
    }
    const delta=compare(high.pixels,liveData);
    check.levels.push({level,byteEqual:ref.signature.sha===high.sha,delta});
    const native=project(full.pixels,high.pixels,scales.map((k,i)=>stats(k,base[i].pixels,test[i].pixels,test[i].ms)));
    a.equal(native.at(-1).meanAbsError,0);
    for(const r of native){
     const priorScore=crosscheck.probes.find(v=>v.tag===tag&&v.f===f&&v.level===level&&v.k===r.k);
     if(priorScore){
      for(const col of ['meanAbsError','referenceStrength','bias'])a(Math.abs(priorScore[col]-r[col])<.000001);
      data.checks++;
     }
     const known=rows.find(row=>row.scale===r.k);
     const old=(level===1?known.first:known.last)[frames.indexOf(f)];
     a(Math.abs(r.observedStrength-old)<.00001,'disagreement with original evidence');
     card.probes.push({f,level,...r});
    }
    const identical=!check.raw.pixels&&!check.raw.alpha&&!delta.pixels&&!delta.alpha;
    const scaled=identical?native:project(fresh.pixels,liveData,scales.map(k=>stats(k)));
    for(const {k,w,h,exact,referenceStrength,referenceBias}of scaled){
     card.now.push({f,level,k,w,h,exact,referenceStrength,referenceBias});
    }
   }
   card.checks.push(check);
  }
  data.cards.push(card);
  console.log(tag,card.checks.map(c=>c.levels.map(l=>l.delta.pixels).join('/')).join(' '),'RSS MiB',Math.round(process.memoryUsage().rss/1048576));
 }
 a.equal(data.photos.ae407.length,1260);a.equal(data.photos.ae501.length,87);a.equal(data.checks,252);
 for(const card of data.cards){a.equal(card.probes.length,90);a.equal(card.now.length,90);}
 for(const record of data.photos.ae501)a.equal(hash(path.join(current,record.file)),record.sha,'source changed during audit');
 write('measurements.json',data);console.log('verified',data.photos.ae407.length,data.photos.ae501.length,data.checks);
}
if(require.main===module){
 try{os.setPriority(process.pid,os.constants.priority.PRIORITY_BELOW_NORMAL);}catch{}
 campaign();
}
module.exports={verifyGrid,target,scales,frames,levels,cards,stats,project,compare};
