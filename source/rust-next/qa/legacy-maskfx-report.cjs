'use strict';
const {A,fs,path,child,sha,read}=require('./legacy-plan.cjs'),{out}=require('../inventory/legacy-data.cjs');
const {assess}=require('./legacy-chart-maskfx.cjs'),B=require('./legacy-bpc-metric.cjs');
const round=x=>+x.toFixed(6);
function pulse(raw,pic,kind){
 const touched=[],dim=[],full=[],gains=[];
 function red(img,x,y){return img.data[(384*y+x)*img.channels];}
 for(let y=0;y<192;y++){
  const avg=red(pic,144,y)/red(raw,144,y);
  if(Math.abs(avg-Math.pow(2,.25))<=.07)full.push(y);
  if(Math.abs(avg-Math.pow(2,-.5))<=.08)dim.push(y);
  gains.push(avg);
  let value=0,moment=0;
  for(let x=60;x<140;x++){
   const t=Math.max(0,red(pic,x,y)-red(pic,144,y));value+=t;moment+=x*t;
  }
  if(value>0&&Math.abs(moment/value-110.5)<.8)touched.push(y);
 }
 const actual=kind==='crt'?dim:touched;
 const target=Array.from({length:192},(_,n)=>n).filter(y=>kind==='crt'?y%4===0:kind==='upper'?(y>=32&&y<56):(y>=144&&y<168));
 const extra=actual.filter(y=>!target.includes(y)),missing=target.filter(y=>!actual.includes(y));
 const global=Array.from({length:192},(_,n)=>n).filter(y=>kind!=='crt'||y%4!==0);
 return {actual,extra,missing,full,dim,min:round(Math.min(...gains)),max:round(Math.max(...gains)),
  missingExposure:global.filter(y=>!full.includes(y))};
}
function validate(run,key){
 A.match(run,/^ae\d+$/);A.match(key,/^[a-f0-9]{8}\/[a-z0-9_-]{1,24}$/);
 const [content,label]=key.split('/'),root=child(process.env.DOVE_LAB,run+'/pending/chart/'+key);
 const at=f=>child(root,f),get=k=>read(at(k+'.json')),original=get('original'),s=get('summary'),p=get('plan');
 A.ok(s.restored&&!s.error&&!s.cancelled&&!s.hold);A.equal(s.content,content);A.equal(s.run,run);
 A.equal(s.label,label);A.equal(s.returned.count,47);A.equal(s.returned.dirty,false);A.equal(s.proof,root);
 A.deepEqual(s.plan,p.plan);A.ok(s.plan.group.startsWith('maskfx'));
 const {epoch,...a}=original,{epoch:end,...b}=s.returned;A.deepEqual(a,b);
 const files=fs.readdirSync(root).sort(),saved=files.filter(f=>/^returned-\d+\.json$/.test(f));
 A.equal(saved.length,1);A.deepEqual(read(at(saved[0])),s.returned);
 const requests=files.filter(f=>/^\d{5}-.*\.json$/.test(f)),tickets=[],images=new Map(),values=new Map(),observations=new Map();
 let current=epoch;
 for(const [i,f]of requests.entries()){
  A.equal(Number(f.slice(0,5)),i+1);const q=read(at(f)),op=f.slice(6,-5),req=q.request||q.req;
  if(q.ticket){
   A.equal(q.ticket.action,op);A.ok(!q.ticket.code&&!q.ticket.query);
   A.equal(req.expect.projectKey,current);tickets.push(q.ticket);continue;
  }
  A.equal(req.epoch,current);A.equal(req.op,op);A.equal(req.trial,s.trial);A.equal(req.proof,root);
  A.equal(req.tag,p.tag);A.equal(req.session,s.session);A.equal(req.content,s.content);
  if(op==='create'||op==='restore'){
   const state=q.data.doc||q.data;A.notEqual(state.epoch,current);current=state.epoch;
  }
  const u=q.data.result||q.data;
  if(op==='maskfx'){
   A.ok(q.data.restored);A.equal(q.data.effect,req.effect);A.equal(!!req.activeMask,!!s.plan.activeMask);
   const tag=req.target.uid+'/'+req.effect;
   if(req.query==='observe'){A.ok(!observations.has(tag));observations.set(tag,q.data);}
   if(req.query==='sample'){
    const r=B.parseFloatPoints(u,req.stamp,req.points);A.ok(r.valid,r.error);
    A.ok(!values.has(tag));values.set(tag,r.spots);
   }
  }
  if(req.output){
   A.equal(req.output,u.output);A.equal(u.frame,18);A.equal(u.comp,req.ids.shot);
   A.equal(u.mode,req.mode);A.equal(u.epoch,current);A.equal(u.bpc,req.beforeBits);A.deepEqual(u.target,req.target);
   const name=path.basename(req.output);A.equal(at(name),req.output);A.ok(!images.has(name));images.set(name,{req,u});
  }
 }
 A.equal(current,end);A.equal(requests.at(-1).slice(6),'restore.json');A.deepEqual(tickets,s.tickets);
 A.equal(new Set(tickets.map(t=>t.id)).size,tickets.length);
 A.equal(s.frames,images.size);A.equal(files.filter(f=>f.endsWith('.png')).length,s.frames);
 const frameList=[],rows=[];
 function load(f,uid){
  const {req,u}=images.get(f.file);A.equal(req.target?.uid,uid);A.equal(u.bytes,f.bytesAtReply);
  const r=B.identify(at(f.file),f.bytes);for(const [k,v]of Object.entries(r.summary))A.deepEqual(f[k],v);
  frameList.push([f.file,f.sha]);images.delete(f.file);return r.image;
 }
 for(const entry of s.items){
  const {bits,target,cases}=entry;A.deepEqual(entry,get('b'+bits+'-maskfx'));
  const controls=get('b'+bits+'-raw'),raw={};for(const [mode,f]of Object.entries(controls))raw[mode]=load(f);
  for(const c of cases){
   const k=target.uid+'/'+c.effect;A.deepEqual(c.obs,observations.get(k));A.deepEqual(c.float,values.get(k));
   if(c.obs.supported&&c.obs.bound){
    const masks=c.obs.bound.children.find(v=>v.id==='ADBE Effect Mask Parade');A.ok(masks);
    A.equal(masks.children[0].children[0].maskIndex,1);
   }
   for(const f of c.frames){
    const image=load(f,target.uid),proof=assess(raw[f.mode],image,c.effect,f.mode);
    for(const [name,v]of Object.entries(proof))A.deepEqual(f[name],v);
    rows.push({bits,kind:c.effect,mode:f.mode,frame:f.file,sha:f.sha,mask:c.obs.mode,
      high:c.float?.high[0],negative:c.float?.negative[0],...proof,...pulse(raw[f.mode],image,c.effect)});
   }
  }
 }
 A.equal(images.size,0);
 return {run,content,label,shots:s.frames,session:s.session,ae:s.ae,controls:p.sources,source:original.sha,layers:original.layers,
  operators:requests.length,tickets:tickets.length,flags:s.issues,mask:s.plan.activeMask?'ADD':'NONE',rows,frameList,summary:sha(fs.readFileSync(at('summary.json')))};
}
function main(){
 const [run,...keys]=process.argv.slice(2).filter(v=>v!=='--check');A.ok(keys.length);
 const r=keys.map(q=>validate(run,q));
 const lines=['# 原生效果遮罩分区复核','',
  '完整色卡先提高 0.25 档曝光。CRT 只在每四行的第一行降低 0.75 档，共 48 行。上、下区分别只让第 32–55 行或 144–167 行的白脉冲向右移动 16 像素。观察整幅曝光参照以排除遮掉了整张调节层的情形。','',
  '|批次|遮罩模式|位深|对照|源|命中行数|错区|缺少行|曝光参照缺失行|高光 R|负样 R|',
  '|---|---|---:|---|---|---:|---:|---:|---:|---:|---:|'];
 for(const q of r)for(const t of q.rows)lines.push('|'+[q.label,q.mask,t.bits,t.kind,t.mode,t.actual.length,t.extra.length,t.missing.length,t.missingExposure.length,t.high===undefined?'—':round(t.high),t.negative===undefined?'—':round(t.negative)].join('|')+'|');
 lines.push('','判定依据为实际像素行、原始帧、半透明与曝光对照。仅有可添加属性和可读索引不足以证明局部效果生效。逐行结果见 JSON。','');
 const docs={'分区复核.md':lines.join('\n'),'逐行核查.json':JSON.stringify({script:sha(fs.readFileSync(__filename)),reports:r},null,2)+'\n'};
 const dest=path.join(out,'原生遮罩-'+r.map(v=>v.label).join('-')+'-'+sha(JSON.stringify(docs)).slice(0,12)),verify=process.argv.includes('--check');
 if(!verify)fs.mkdirSync(dest,{recursive:true});
 for(const [k,t] of Object.entries(docs)){const f=path.join(dest,k);if(verify||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(t));else fs.writeFileSync(f,t,{flag:'wx'});}
 console.log(dest);
}
module.exports={pulse,validate};if(require.main===module)main();
