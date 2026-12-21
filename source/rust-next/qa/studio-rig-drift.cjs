'use strict';
// Metadata-only verifier for completed ae501 proof. Never imports the live driver.
// node qa/studio-rig-drift.cjs history [--record=history01]
// node qa/studio-rig-drift.cjs <content> lg01 [--record=next01]
const {fs,path,A,sha,read,write,child,current}=require('./legacy-plan.cjs');
const {stats}=require('./studio-rig-latency.cjs');
const history=['41db1d86/ld08','9085bf9b/ld16','9085bf9b/ld32'];
const source='8cc17d2967fd1a9a0d0acccb4a6e4b172930755e930555eaf1f76ec0a626e5e2';
const saved='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
const split=['reserve','addHost','hostLabel','hostOrder','hostInputs','hostBlend','hostSolo','place'];
const round=x=>Math.round(x*1000)/1000;
function stages(t){
 A(Array.isArray(t)&&t.length>2);
 let end=0;
 const names=[],values={};
 for(const [name,cumulative] of t){
  A.match(name,/^[a-z][a-z0-9_]+$/i);
  A(!Object.hasOwn(values,name),'duplicate timer '+name);
  A(Number.isFinite(cumulative)&&cumulative>=end,'out-of-order timer');
  values[name]=round(cumulative-end);end=cumulative;names.push(name);
 }
 const i=names.indexOf('lightRig'),j=names.indexOf('place');
 A(i>=0&&j>i,'missing build interval');
 const keys=names.slice(i+1,j+1);A.deepEqual(keys,keys.length===1?['place']:split);
 return {segments:keys,values,host:end,placement:round(t[j][1]-t[i][1])};
}
function trend(a){
 A(a.length>=10&&a.every(Number.isFinite));
 const slopes=[];
 for(let i=0;i<a.length;i++)for(let j=0;j<i;j++)slopes.push((a[i]-a[j])/(i-j));
 const first=stats(a.slice(0,5)).median,last=stats(a.slice(-5)).median;
 return {...stats(a),first5:first,last5:last,delta:round(last-first),msPerStep:stats(slopes).median};
}
function hashed(f){return sha(fs.readFileSync(f));}
function rootOf(content,label,folder='cadence'){
 A.match(content,/^[a-f0-9]{8}$/);A.match(label,/^[a-z][a-z0-9-]{1,16}$/);
 const segment=folder+'/'+content+'/'+label;
 const archive=child(current,'ae501/'+segment);
 if(fs.existsSync(child(archive,'report.json')))return archive;
 A(process.env.DOVE_LAB,'DOVE_LAB required for pending output');
 return child(process.env.DOVE_LAB,'ae501/pending/'+segment);
}
function times(start,end,content){
 if(!process.env.DOVE_LAB)return null;
 const a=Date.parse(start),b=Date.parse(end);A(b>a);
 const out=[],fileNames=['perf-long-bench.tsv','perf-deep01.tsv'];
 for(const name of fileNames){
  const f=child(process.env.DOVE_LAB,'ae501/'+name);if(!fs.existsSync(f))continue;
  A(fs.statSync(f).size<20*1024*1024);
  const rows=fs.readFileSync(f,'utf8').split(/\r?\n/);rows.pop(); // ignore partial line in a live file
  const headers=rows.shift().split('\t');A.equal(headers[0],'utc');
  for(const line of rows){
   const fields=line.split('\t');if(fields.length!==headers.length)continue;
   const time=Date.parse(fields[0]);
   if(time<a||time>b||fields[2]!==content)continue;
   const row=Object.fromEntries(headers.map((k,i)=>[k,i===0||i===2?fields[i]:Number(fields[i])]));
   out.push(row);
  }
 }
 if(!out.length)return null;
 const ordered=out.sort((a,b)=>Date.parse(a.utc)-Date.parse(b.utc));
 const units=['availableMiB','commitMiB','hostWorkingMiB','privateMiB','gpuMiB','gpuFreeMiB','diskCMiB'];
 return {n:ordered.length,pid:[...new Set(ordered.map(x=>x.pid))],start:ordered[0].utc,end:ordered.at(-1).utc,
   sampled:Object.fromEntries(units.map(k=>[k,{first:ordered[0][k],last:ordered.at(-1)[k],...stats(ordered.map(x=>x[k]))}]))};
}
function checkBuild(z,ev,scene){
 const q=z.reply;
 A(q.ok&&!q.err&&!q.pending&&!q.computing);A.equal(q.tickets.length,1);A.equal(q.observed,ev.buildMs);
 const t=q.tickets[0],r=q.result;
 A(t.action==='build'&&!t.query&&!t.code&&t.frame===ev.expected.f);
 A.equal(r.targetId,ev.layer.id);A.equal(r.instanceUid,ev.layer.uid);A.equal(ev.job,ev.layer.uid);
 A.equal(r.compId,scene.info.id);A.equal(r.preset,'flash');A.equal(r.params.flash,55);
 A.equal(r.params.durationFrames,12);A.equal(r.params.master,100);
 const timing=stages(t.hostMs);
 return {time:z.at,comp:r.compId,count:ev.count,frame:t.frame,items:ev.items,index:ev.layer.idx,native:ev.layer.id,
   total:round(q.observed),rest:round(q.observed-timing.placement),rust:round(t.rustMs),
   preparation:round(ev.prepMs),caller:round(z.ms),...timing};
}
function cadence(content,label){
 const dir=rootOf(content,label),doc=child(dir,'report.json'),r=read(doc);
 A.equal(r.id,'ae501');A.equal(r.label,label);A.equal(r.content,content);A.equal(r.kind,'load');
 A.deepEqual(r.flags,[]);A.equal(r.checks.length,30*r.scenes.length);A.equal(r.writes,r.checks.length*2);
 A.equal(r.initial.source,source);A.equal(r.initial.home,saved);A.equal(r.end.epoch,r.initial.epoch);
 const files=fs.readdirSync(dir);const unknown=files.filter(x=>x.endsWith('-intent.json')&&!files.includes(x.replace('-intent.json','-reply.json')));
 A.deepEqual(unknown,[],'unacknowledged native call');
 const reports=[],bounds=[],slots=new Set();
 for(let i=0;i<r.scenes.length;i++){
  const c=r.scenes[i],s=c.s,sel=c.selected;
  A.equal(c.final.epoch,r.initial.epoch);A.equal(c.final.layers.length,30);A.equal(c.owned.length,30);
  A.equal(s.frames,640);A.equal(s.tests.length,30);A(Math.abs(s.rate-30000/1001)<.0001);
  A.deepEqual(sel.map(x=>[x.count,x.bound.n,x.plain.n]),[[1,20,20],[10,20,20],[30,20,20]]);
  const rows=[];
  for(const [j,ev]of r.checks.slice(i*30,i*30+30).entries()){
   A.equal(ev.count,1+j);A.equal(ev.expected.f,12+20*j);A.equal(ev.expected.frames,12);
   A.equal(ev.layer.frames,12);A.equal(ev.layer.flash,55);A.equal(ev.layer.idx,1);
   A.equal(ev.job,c.owned[j].uid);A.equal(ev.layer.id,c.owned[j].id);
   A(!slots.has(ev.job));slots.add(ev.job);
   A.match(ev.build,/^\d{4}-load-[012]-(?:8|16|32)-\d\d-f\d+-build$/);
   const f=child(dir,ev.build+'-reply.json');
   const row=checkBuild(read(f),ev,c);row.reply=path.basename(f);row.sha=hashed(f);
   if(j)A(Date.parse(row.time)>Date.parse(rows.at(-1).time));
   if(j)A.deepEqual(row.segments,rows[0].segments);
   rows.push(row);
  }
  const metrics=Object.fromEntries(['total','placement','rest','preparation','rust','caller'].map(k=>[k,trend(rows.map(x=>x[k]))]));
  const breakdown=Object.fromEntries(Object.keys(rows[0].values).map(k=>[k,trend(rows.map(x=>x.values[k]))]));
  const ranking=Object.entries(breakdown).sort((a,b)=>b[1].delta-a[1].delta).map(([name,x])=>[name,x.delta]);
  const first=rows[0],last=rows.at(-1);
  if(i){
   const previous=reports[i-1].rows.at(-1);
   bounds.push({endItems:previous.items,nextItems:first.items,endMs:previous.total,nextMs:first.total,
     endPlacement:previous.placement,nextPlacement:first.placement});
  }
  const monitor=times(i?r.scenes[i-1].finished:r.stamp,c.finished,content);
  reports.push({name:s.name,width:s.width,height:s.height,bpc:s.bpc,comp:c.info.id,itemsStart:first.items,itemsEnd:last.items,
    first:first.time,last:last.time,metrics,breakdown,ranking,monitor,rows});
 }
 return {content,label,source,sha:hashed(doc),path:dir,ae:r.initial.r.ae,started:r.stamp,ended:r.finish,
   epoch:r.initial.epoch,resumed:files.filter(f=>/^interrupted/.test(f)),bounds,scenes:reports};
}

function phase(content,label){
 const dir=child(current,'ae501/phase/'+content+'/'+label),cfg=read(child(dir,'config.json')),f=child(dir,'review.json'),review=read(f);
 A.equal(cfg.content,content);A.equal(cfg.cards,'bright');A.equal(cfg.clean.q.layers,47);A.equal(cfg.clean.app.depth,8);A.equal(cfg.clean.q.frame,61);
 A.equal(review.rows.length,40);A.equal(cfg.batch.length,40);
 const rows=[],shots=new Set(),uids=new Set();
 for(const [i,r]of review.rows.entries()){
  const file=child(dir,String(i).padStart(3,'0')+'.json'),q=read(file);
  A.equal(r.i,i);A.equal(q.index,i);A.equal(r.type,cfg.batch[i].type);A.equal(q.type,r.type);A.equal(q.r,Math.floor(i/2));
  A.equal(q.hook.before,false);A.equal(q.hook.after,false);A.equal(q.hook.used,1);A.equal(q.hook.actual,r.type==='B');
  A.equal(r.card,'bright');A.equal(q.images.length,1);A.match(q.images[0].sha,/^[a-f0-9]{64}$/);
  const z=stages(q.builder.hostMs);A.equal(z.values.sideFx,r.build_sideFx);A.equal(z.placement,r.build_place);
  shots.add(q.images[0].sha);A(!uids.has(q.uid));uids.add(q.uid);
  rows.push({...r,sha:hashed(file),image:q.images[0].sha,placement:z.placement});
 }
 for(let i=0;i<40;i+=4)A.equal(rows.slice(i,i+4).map(x=>x.type).join(''),cfg.order+cfg.order.split('').reverse().join(''));
 const fields=['feedback','editable','decoded','raf','build','build_controls','build_sideFx','build_lightRig','placement','build_mattes'];
 const arms=Object.fromEntries(cfg.order.split('').map(group=>{
  const mine=rows.filter(r=>r.type===group);A.equal(mine.length,20);
  return [group,Object.fromEntries(fields.map(key=>[key,trend(mine.map(r=>r[key]))]))];
 }));
 const gaps=[];
 for(let i=0;i<40;i+=2){
  const pair=rows.slice(i,i+2);if(pair[0].type!==cfg.order[0])pair.reverse();
  gaps.push(Object.fromEntries(fields.map(k=>[k,round(pair[0][k]-pair[1][k])])));
 }
 const savings=Object.fromEntries(fields.map(k=>[k,{...stats(gaps.map(x=>x[k])),wins:gaps.filter(x=>x[k]>0).length}]));
 return {content,label,sha:hashed(f),epoch:cfg.clean.app.epoch,monitor:times(rows[0].at,rows.at(-1).end,content),
  order:cfg.order,arms,savings,imageHashes:[...shots],rows};
}
function main(args){
 const argv=args.slice(),record=argv.at(-1)?.startsWith('--record=')?argv.pop().slice(9):null;
 if(record!==null)A.match(record,/^[a-z][a-z0-9-]{2,21}$/);
 const base=argv.length===1&&argv[0]==='history';
 A(base||argv.length===2,'usage: history | <content> <label>');
 const cases=base?history.map(s=>s.split('/')):[argv];
 const result={source:sha(fs.readFileSync(__filename)),at:new Date().toISOString(),
  notes:['Milliseconds. Old placement is the elapsed interval after lightRig through place, including all newly split names if present.',
   'Count, CTI and elapsed time rise together. Within-scene trends are descriptive. Per-step slope is median of all pair slopes.',
   'Monitor values are samples. GPU usage is system-wide. AE viewer state and Effect Controls visibility are unknown.',
   'Phase arms compare same-era settings only. One peak image hash per job cannot establish whole-clip equivalence.'],
  scenes:cases.map(([c,l])=>cadence(c,l)),phase:base?[phase('5d817ddd','bmain1'),phase('9676d4c6','bmain2')]:[]};
 for(const run of result.scenes)for(const s of run.scenes){
  const t=x=>x.first5+'->'+x.last5;
  console.log(run.label,s.name,'build',t(s.metrics.total),'placement',t(s.metrics.placement),
   'rest',t(s.metrics.rest),'largest delta',s.ranking.slice(0,3).map(x=>x.join('=')).join(' '));
 }
 if(record){
  const f=child(child(current,'studio/rig',true),'drift-'+record+'.json');
  write(f,result);console.log(f,hashed(f));
 }
 return result;
}
module.exports={stages,trend,cadence,checkBuild,phase,main};
if(require.main===module)main(process.argv.slice(2));
