'use strict';
// Offline-only reader. Completed batches are immutable. Every PNG must
// have one unique successful receipt in that very panel/AE session.
const {A,fs,path,read,sha,child}=require('./legacy-plan.cjs');
const {out}=require('../inventory/legacy-data.cjs'),m=require('./legacy-bpc-metric.cjs');
const d=require('./legacy-chart-prism8n.cjs');
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function audit(run,key,archive=false,interruptedMotion=false,interruptedNative=false){
 A.match(run,/^ae[0-9]+$/);A.match(key,/^[0-9a-f]{8}\/[a-z0-9_-]{1,28}$/);
 const [content,label]=key.split('/'),origin=child(process.env.DOVE_LAB,run+'/pending/chart/'+key);
 const root=archive?child(path.dirname(out),run+'/chart/'+key):origin;
 const file=n=>child(root,n),json=n=>read(file(n+'.json')),names=fs.readdirSync(root).sort();
const s=json('summary'),original=json('original'),plan=json('plan'),hashes={};A.ok(!s.error);
 A.ok(s.restored&&!s.cancelled&&!s.hold);A.equal(s.run,run);A.equal(s.content,content);A.equal(s.label,label);
 A.equal(s.rust.content,content);A.equal(original.session,s.session);A.equal(plan.content,content);A.deepEqual(plan.plan,s.plan);
 A.deepEqual(d.options(s.plan.group),s.plan);
 A.ok(same(origin,s.proof));A.equal(original.count,47);A.equal(original.dirty,false);
 const end=names.filter(n=>/^returned-\d+\.json$/.test(n));A.equal(end.length,1);A.deepEqual(read(file(end[0])),s.returned);
 for(const k of ['main','session','sha','layers','count','time','resolution','selection','dirty','content','bpc','linear','workingSpace'])
  A.deepEqual(original[k],s.returned[k],k);
 const records=names.filter(n=>/^\d{5}-[^.]+\.json$/.test(n));
 for(const name of names.filter(n=>n.endsWith('.json'))){
  const f=file(name),stat=fs.lstatSync(f);A.ok(stat.isFile()&&stat.nlink===1&&!stat.isSymbolicLink());hashes[name]=sha(fs.readFileSync(f));
 }
for(const n of ['legacy-chart-prism8n','legacy-prism8n-source','legacy-chart-probe','legacy-chart-prism-finish'])A.equal(sha(fs.readFileSync(path.resolve(__dirname,n+'.cjs'))),plan.sources[n]);
    A.deepEqual(s.tickets,[]);A.equal(s.sets.length,1);A.deepEqual(s.plan,d.options(s.plan.group));
    let epoch=original.epoch,before=null,index=0,i=0,all=0,bits=32;
    const rows=[],flags=[],diagrams=new Set(),pictures=new Set(),order=[],base=new Map();
    let images={};
    for(const depth of s.plan.depths){
        if(depth!==32)order.push({op:'depth',depth});
        for(const surface of s.plan.modes){
            if(surface==='signed'&&depth!==32)continue;
for(const method of [...s.plan.methods,'end'])order.push({op:method==='end'?'prismFinishEnd':'prismFinish',depth,surface,method});
        }
    }
    for(const name of records){
        A.equal(+name.slice(0,5),++i);
        const op=name.slice(6,-5),entry=read(file(name)),req=entry.request,result=entry.data;
        A.equal(req.session,s.session);A.equal(req.tag,plan.tag);A.equal(req.content,s.content);A.equal(req.op,op);
        A.equal(req.epoch,epoch);A.equal(req.target,null);
        A.ok(same(req.main,original.main)&&same(req.trial,s.trial)&&same(req.proof,origin));
        if(op==='create'||op==='restore'){
            const doc=result.doc||result;
            A.equal(doc.content,s.content);A.equal(doc.session,s.session);A.notEqual(doc.epoch,epoch);
            if(op==='create'){A.equal(i,1);A.equal(doc.bpc,32);A.deepEqual(result.ids,s.sets[0]);}
            else {A.equal(i,records.length);A.equal(req.beforeBits,bits);A.deepEqual(req.ids,s.sets[0]);}
            epoch=doc.epoch;continue;
        }
        A.deepEqual(req.ids,s.sets[0]);A.equal(req.beforeBits,bits);
        if(op==='check'){
            A.equal(result.doc.epoch,epoch);A.equal(result.doc.bpc,bits);A.equal(result.doc.id,req.ids.shot);
            A.equal(result.target,null);continue;
        }
        const {op:wanted,depth,surface,method}=order[index++];A.equal(op,wanted);
        if(op==='depth'){
            A.equal(req.bits,depth);A.equal(result.bpc,depth);A.equal(result.epoch,epoch);
            A.equal(before,null);bits=depth;continue;
        }
        const end=method==='end';
        A.equal(bits,depth);A.equal(req.method,method);A.equal(req.surface,surface);
A.equal(req.hash,s.plan.hash);A.equal(req.version,8);A.equal(req.survey,s.plan.group);
        A.deepEqual(req.before,before);
        d.source(req);d.verify(req,result);
        if(end){before=null;images={};continue;}
        if(!before){
            for(const id of [result.comp,result.graph,result.art]){A.ok(!diagrams.has(id));diagrams.add(id);}
        }
        const row=s.items[all++],id=d.key(req),f=id+'.png';
        A.equal(row.id,id);A.ok(same(path.join(origin,f),result.output));A.ok(!pictures.has(f));pictures.add(f);
        A.deepEqual(row,json(id));
        const {image,summary}=m.identify(file(f));A.equal(summary.pngDepth,bits===8?8:16);A.equal(summary.file,f);
        hashes[f]=summary.sha;summary.bytesAtReply=result.bytes;images[method]=image;
const {q:observed,issues}=d.inspect(surface,method,images,bits);
        if(method==='raw'){
            if(surface!=='signed')m.baseline(surface==='window'?'opaque':surface,18,summary,bits);
            A.deepEqual(issues,[]);const ref=bits+'-'+surface;
            if(base.has(ref))A.deepEqual(image.data,base.get(ref));else base.set(ref,image.data);
        }
        if(method==='again')A.deepEqual(image.data,images.raw.data);
        A.deepEqual(row,{id,method,surface,bits,summary,receipt:result,...observed,issues});
        for(const reason of issues)flags.push({id,reason});
rows.push({...row,record:name,audit:optics(images[method+'base']||images.raw,image)});before={...result,bytes:summary.bytes};
    }
    A.equal(before,null);A.equal(index,order.length);A.equal(all,s.frames);A.equal(s.items.length,all);
    A.equal(names.filter(f=>f.endsWith('.png')).length,all);A.equal(diagrams.size,all/s.plan.methods.length*3);
    A.equal(epoch,s.returned.epoch);A.equal(records.at(-1).slice(6),'restore.json');A.deepEqual(s.issues,flags);
    return {run,key,root,group:s.plan.group,session:s.session,content:s.content,label:s.label,engine:s.rust.sha,original:original.sha,
        restored:s.returned.sha,frames:s.frames,rows,flags,hashes,source:plan.sources,records:i,base:s.plan.hash};
}
function optics(raw,image){
 const ind=(im,i,k)=>im.data[i*im.channels+k],alpha=(im,i)=>im.channels===4?ind(im,i,3):(im.depth===16?65535:255);
 const delta=(i,k)=>ind(image,i,k)-ind(raw,i,k),loss=[0,0,0],columns={},signals={};
 let max=0,worst=[0,0,0,0],clipped=0;
 for(let y=0;y<192;y++)for(let x=0;x<384;x++){
  const i=y*384+x,a=alpha(image,i),b=alpha(raw,i),e=Math.abs(a-b);
  if(e){columns[x]=(columns[x]||0)+1;if(e>max){max=e;worst=[x,y,b,a];}}
  if(!b&&a)clipped++;
  if(!a&&!b)continue;
  for(let j=0;j<3;j++)loss[j]=Math.max(loss[j],-delta(i,j));
 }
 for(const y of [44,96,148]){
  const rows=[];
  for(const channel of [0,2]){
   let peak=0,mass=0,sum=0;
   for(let x=65;x<=126;x++){
    const d=delta(y*384+x,channel);
    if(d>2){peak=Math.max(d,peak);mass+=d;sum+=d*(x-94.5);}
   }
   rows.push({peak,mass,center:mass?+(sum/mass).toFixed(5):null});
  }
  signals[y]=rows;
 }
 return {max,worst,clipped,columns,loss,signals};
}
function concise(r){
 return {label:r.label,content:r.content,group:r.group,count:r.records,frames:r.frames,issues:r.flags.length,source:r.base,returned:r.original===r.restored,
  digest:sha(Buffer.from(JSON.stringify(r.hashes))),rows:r.rows.map(v=>({id:v.id,alpha:[v.alpha.different,v.audit.max,v.audit.clipped],worst:v.audit.worst,
   edges:v.audit.signals['96'].map(z=>z.center),peak:v.peak,loss:v.audit.loss,constants:v.extremes,flags:v.issues}))};
}
module.exports={audit,concise,optics};
if(require.main===module){
 const [key,format]=process.argv.slice(2),r=audit('ae501',key),c=concise(r);
 if(format==='--json')console.log(JSON.stringify(r,null,2));
 else if(format==='--brief')console.log(JSON.stringify(c));
 else{
  console.log(r.group,r.records,'receipts',r.frames,'frames',r.flags.length,'signals',c.returned,c.digest);
  for(const z of c.rows)console.log(z.id,z.alpha.join('/'),z.worst.join('/'),z.edges.join('/'),z.peak.join('/'),z.loss.join('/'),z.constants?.map(q=>q.join('/')).join('|')||'-',z.flags.join(','));
 }
}
