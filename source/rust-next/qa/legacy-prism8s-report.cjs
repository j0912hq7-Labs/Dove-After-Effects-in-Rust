'use strict';
// Offline-only reader. Completed batches are immutable. Every PNG must
// have one unique successful receipt in that very panel/AE session.
const {A,fs,path,read,sha,child}=require('./legacy-plan.cjs');
const {out}=require('../inventory/legacy-data.cjs'),m=require('./legacy-bpc-metric.cjs');
const d=require('./legacy-chart-prism8s.cjs');
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function audit(run,key,archive=false){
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
for(const n of ['legacy-chart-prism8s','legacy-chart-probe','legacy-bpc-host','legacy-bpc-metric'])A.equal(sha(fs.readFileSync(path.resolve(__dirname,n+'.cjs'))),plan.sources[n]);
    A.deepEqual(s.tickets,[]);A.equal(s.sets.length,1);A.deepEqual(s.plan,d.options(s.plan.group));
    let epoch=original.epoch,before=null,index=0,i=0,all=0,bits=32;
    const rows=[],flags=[],diagrams=new Set(),pictures=new Set(),order=[],base=new Map();
    let images={};
    for(const depth of s.plan.depths){
        if(depth!==32)order.push({op:'depth',depth});
        for(const surface of s.plan.modes){

for(const method of [...s.plan.methods,'end'])order.push({op:method==='end'?'prismScreenEnd':'prismScreen',depth,surface,method});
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
A.equal(req.hash,s.plan.hash);A.equal(req.version,1);A.equal(req.survey,s.plan.group);
        A.deepEqual(req.before,before);
        d.source(req);d.verify(req,result);
        if(end){before=null;images={};continue;}
        if(!before){
            for(const id of [result.comp,result.graph,result.art]){A.ok(!diagrams.has(id));diagrams.add(id);}
        }
        const row=s.items[all++],id=d.key(req),f=id+'.png';
        A.equal(row.id,id);A.ok(same(path.join(origin,f),result.output));A.ok(!pictures.has(f));pictures.add(f);
        A.deepEqual(row,json(id));
        const stat=fs.lstatSync(file(f));A.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1);
 const {image,summary}=m.identify(file(f));A.equal(summary.pngDepth,bits===8?8:16);A.equal(summary.file,f);
        hashes[f]=summary.sha;summary.bytesAtReply=result.bytes;images[method]=image;
const {q:observed,issues}=d.inspect(surface,method,images,bits,s.plan.group);
        if(method==='raw'){
            if(surface==='half'||surface==='opaque')m.baseline(surface,18,summary,bits);
            A.deepEqual(issues,[]);const ref=bits+'-'+surface;
            if(base.has(ref))A.deepEqual(image.data,base.get(ref));else base.set(ref,image.data);
        }

        A.deepEqual(row,{id,method,surface,bits,summary,receipt:result,...observed,issues});
        for(const reason of issues)flags.push({id,reason});
rows.push({...row,record:name});before={...result,bytes:summary.bytes};
    }
    A.equal(before,null);A.equal(index,order.length);A.equal(all,s.frames);A.equal(s.items.length,all);
    A.equal(names.filter(f=>f.endsWith('.png')).length,all);A.equal(diagrams.size,all/s.plan.methods.length*3);
    A.equal(epoch,s.returned.epoch);A.equal(records.at(-1).slice(6),'restore.json');A.deepEqual(s.issues,flags);
    return {run,key,root,group:s.plan.group,session:s.session,content:s.content,label:s.label,engine:s.rust.sha,original:original.sha,
        restored:s.returned.sha,frames:s.frames,rows,flags,hashes,source:plan.sources,records:i,base:s.plan.hash};
}
function concise(r){
 return {label:r.label,content:r.content,group:r.group,receipts:r.records,frames:r.frames,flags:r.flags.length,
  hash:r.base,returned:r.original===r.restored,digest:sha(Buffer.from(JSON.stringify(r.hashes))),
  rows:r.rows.map(v=>v.unique?{id:v.id,levels:v.unique,min:v.lowest,max:v.highest,delta:v.delta,back:v.backward}:
   {id:v.id,different:v.different,max:v.max,leak:v.leak,erased:v.era,counts:v.bins,
    changed:v.changed,range:v.worst,error:v.maximum,loss:v.loss,residual:v.residual,nonzero:v.nonzero,flags:v.issues})};
}
module.exports={audit,concise};
if(require.main===module){
 const [key,arg]=process.argv.slice(2),r=audit('ae501',key),c=concise(r);
 if(arg==='--json')console.log(JSON.stringify(r,null,2));
 else{
  const {rows,...meta}=c;console.log(JSON.stringify(meta));
  for(const row of rows)console.log(JSON.stringify(row));
 }
}
