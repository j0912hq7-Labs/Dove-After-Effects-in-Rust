'use strict';
// Compare independent, completed AE receipts and retain the actual PNGs.
// No gamma conversion, matte generation or resampling is performed here.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const png=require('../Dove/js/png.js'),hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const cases=[
 ['m1',18,1],['m25',18,25],['m50',18,50],['m75',18,75],['m99',18,99],
 ['neutral',18,100],['neutral',20,100],['off',18,0],['restored',18,100],
 ['m50',17,50],['neutral',15,100]
];
function read(file){
 const stat=fs.lstatSync(file);a.ok(stat.isFile()&&!stat.isSymbolicLink());
 return fs.readFileSync(file);
}
const safe=(dir,name)=>{a.match(name,/^[a-zA-Z0-9_-]+\.(json|png)$/);return p.join(dir,name);};
function trial(dir,code,label) {
 const raw=read(p.join(dir,'summary.json')),s=JSON.parse(raw);
 a.equal(s.content,code);a.equal(s.label,label);a.equal(s.run,'ae501');
 a.ok(s.restored&&!s.cancelled&&!s.hold&&!s.error);
 a.equal(s.frames,93);a.equal(s.items.length,88);a.equal(s.plan.group,'alpha51-verify');
 a.equal(s.returned.layers,'8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2');a.equal(s.returned.count,47);a.equal(s.returned.dirty,false);
 const photos=new Map();
 for(const row of s.items){
  const key=row.key;
  a.equal(row.meta.file,key+'.png');a.ok(!photos.has(key));
  const bytes=read(safe(dir,row.meta.file));a.equal(row.meta.sha,hash(bytes));a.equal(row.meta.bytes,bytes.length);
  const pic=png.decode(bytes);a.equal(pic.width,640);a.equal(pic.height,360);a.equal(pic.depth,8);a.equal(pic.channels,4);
  a.equal(pic.data.length,640*360*4);a.equal(row.meta.rgba,hash(pic.data));
  photos.set(key,row);
 }
 return {dir,photos,s,meta:{version:code,test:label,sha256:hash(raw),errors:s.issues,frames:s.frames,host:s.ae}};
}
function inspect(trial,step,frame,x=60,y=185){
 const key='pip-'+step+'-host-'+frame,row=trial.photos.get(key);
 a.ok(row);const input=read(safe(trial.dir,row.meta.file));
 const img=png.decode(input),d=img.data;
 let missing=0,min=255,n=0,max=0;
 for(let j=3;j<d.length;j+=4){
  if(d[j]<127)missing++;if(d[j]<min)min=d[j];
  if(d[j-3]+d[j-1]>d[j]+2)n++;
  max=Math.max(max,d[j-3]+d[j-1]-d[j]);
 }
 const base=(640*y+x)*4,spot=Array.from(d.subarray(base,base+4));
 a.equal(row.coverage.missing,missing);a.equal(row.meta.min,min);
 if(x===60&&y===185)a.deepEqual(spot,row.coverage.samples[0].rgba);
 a.equal(hash(input),row.meta.sha);
 return {step,frame,key,sha256:row.meta.sha,file:trial.meta.version+'-'+row.meta.file,missing,min,x,y,spot,
         overByTwo:n,maxRedBlueOverAlpha:max,bytes:input.length};
}
function compare(before,after){
 a.deepEqual(before.s.plan,after.s.plan);a.equal(before.s.returned.sha,after.s.returned.sha);
 a.equal(before.s.ae,after.s.ae);a.equal(before.s.issues.length,5);a.equal(after.s.issues.length,0);
 for(const [key,v] of before.photos){
  const w=after.photos.get(key);a.ok(w);
  if(v.view==='source'||(v.id==='pip'&&v.name==='off'))a.equal(v.meta.sha,w.meta.sha);
 }
 const rows=cases.map(([name,frame,value])=>{
  const old=inspect(before,name,frame),now=inspect(after,name,frame);
  a.equal(now.missing,0);a.ok(Math.abs(now.spot[3]-128)<=1);
  return {name,frame,value,old,now};
 });
 a.deepEqual(rows[2].old.spot,[64,0,32,96]);a.deepEqual(rows[2].now.spot,[64,0,64,128]);
 a.equal(rows[2].old.missing,22880);a.equal(rows[6].old.missing,4299);
 a.equal(rows[5].now.sha256,rows[8].now.sha256);
 return {before:before.meta,after:after.meta,rows};
}
function make(out,first,second,template){
 const root=p.resolve(out);
 a.ok(!fs.existsSync(root));const left=trial(first,'bca35d06','av1'),right=trial(second,'ecb82ae2','av2');
 const report=compare(left,right);
 fs.mkdirSync(root);
 const write=(file,bytes)=>{const where=p.join(root,file);fs.writeFileSync(where,bytes,{flag:'wx'});a.equal(hash(read(where)),hash(bytes));};
 for(const item of report.rows)for(const [k,q] of [['old',left],['now',right]]){
  const r=item[k],raw=read(safe(q.dir,r.key+'.png'));a.equal(hash(raw),r.sha256);write(r.file,raw);
 }
 const html=read(template).toString('utf8');
 a.equal(html.split('/*DATA*/').length,2);
 write('index.html',html.replace('/*DATA*/',()=>JSON.stringify(report.rows).replace(/</g,'\\u003c')));
 write('audit.json',JSON.stringify(report,null,2)+'\n');
 console.log(root,report.rows.length,'paired frames');
}
module.exports={compare,inspect,trial};
if(require.main===module){
 const [out,first,second]=process.argv.slice(2);
 make(out,first,second,p.join(__dirname,'window-report.html'));
}
