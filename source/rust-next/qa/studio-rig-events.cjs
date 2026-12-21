'use strict';
// Stricter evidence rules on existing synthetic-window traces only.
// No frame capture or video import. No host, network, or desktop API.
const {fs,path,A,read,sha,write,child,current}=require('./legacy-plan.cjs');
const cp=require('node:child_process');
const manifest='a3e34456369af2d6392494a7b9123118ae470b49f01f78b4fb4796867d70483c';
const fmt=x=>Math.round(x*10000)/10000;
function judge(video,event){
 const {rows,medianDt:dt}=video,{kind,target,input,clock,begin,end}=event;
 A(Array.isArray(rows)&&rows.length>=2&&rows.length<=30000);A(Number.isFinite(dt)&&dt>=1.5&&dt<=1250);
 A(Number.isInteger(target)&&target>=61&&target<=1020);A(['jump','cold','stop'].includes(kind));
 A(begin>=0&&end>begin&&end<=rows.at(-1).ms+dt+.0001);
 const exact=clock==='same-pts'&&Number.isFinite(input);
 const at=exact?input:begin,want=1020-target;
 A(at>=begin&&at<end);
 let prior=null;
 for(let j=0;j<rows.length;j++){
  const q=rows[j];A(Number.isFinite(q.ms)&&q.ms>=0&&(!j||q.ms>rows[j-1].ms));
  A(q.index===null||Number.isInteger(q.index)&&q.index>=0&&q.index<=959);
  if(q.ms<at)prior=q;
 }
 const valid=q=>!!q&&q.index!==null&&q.code==='ok';
 const points=rows.filter(q=>q.ms>=at&&q.ms<end),start=points[0],reasons=[];
 const block=name=>{if(!reasons.includes(name))reasons.push(name);};
 if(!exact)block('no shared input timestamp');
 if(!valid(prior))block('no readable earlier capture');
 if(prior?.index===want)block('already on requested frame');
 if(!start||!prior||start.ms-prior.ms>dt*1.8)block('unobserved input boundary');
 const first=points.findIndex(q=>valid(q)&&q.index===want);
 if(first<0)block('requested frame missing');
 let hits=0,through=null;
 for(let i=0;i<=first;i++){
  if(!valid(points[i]))block('unreadable before first match');
  if(i&&points[i].ms-points[i-1].ms>dt*1.8)block('sampling gap before first match');
 }
 const cleanFirst=first>=0&&!reasons.length;
 const lower=cleanFirst?Math.max(at,first?points[first-1].ms:at):null;
 const upper=cleanFirst?points[first].ms:null;
 const newHit=first>=0?points[first].ms:null;
 let rebound=null,gaps=0,opaque=0;
 for(const [i,p] of points.entries()){
  if(!valid(p)){opaque++;hits=0;through=null;continue;}
  if(i&&p.ms-points[i-1].ms>dt*1.8){gaps++;hits=0;through=null;}
  if(p.index===want){if(!hits)through=p.ms;hits++;}
  else{
   if(newHit!=null&&p.ms>newHit&&rebound===null)rebound=p.ms;
   through=null;hits=0;
  }
 }
 const hold=hits?points.at(-1).ms-through:0;
 const stable=hits>=3&&hold>=150&&end-points.at(-1).ms<=dt*1.8;
 const settled=stable&&gaps===0&&opaque===0&&rebound===null;
 return {source:want,sampled:points.length,firstObserved:newHit,clockKnown:exact,
  sampledIntervalMs:cleanFirst?[fmt(lower-at),fmt(upper-at)]:null,reasons,stable,settled,
  uninterrupted:cleanFirst&&settled,rebound,gaps,opaque,endingRun:hits,heldMs:fmt(hold)};
}
function examples(){
 const take=(seq,dt,input,clock='same-pts')=>{
  const rows=seq.map((index,i)=>({ms:i*dt,index,code:index==null?'contrast':'ok'}));
  return {video:{rows,medianDt:dt,lastMs:rows.at(-1).ms},event:{kind:'stop',begin:0,end:rows.length*dt,target:276,source:744,input,clock}};
 };
 const gap=take([743,743,744,744,744,744,744,744,744,744,744,744],20,36);
 gap.video.rows.slice(2).forEach(r=>r.ms+=180);gap.video.lastMs+=180;gap.event.end+=180;
 return {
  good:take([743,743,743,...Array(10).fill(744)],20,35),
  already:take([744,744,...Array(10).fill(744)],20,35),
  noBefore:take(Array(11).fill(744),20,0),
  obscured:take([743,null,...Array(10).fill(744)],20,35),
  gap,rebound:take([743,743,744,745,...Array(10).fill(744)],20,35),
  manual:take([743,743,...Array(10).fill(744)],20,35,'estimate'),
  lowRate:take([743,744,744,744,744],170,355)
 };
}
function synthetic(){
 const all=examples();
 // Invoke the actual display evaluator for the baseline, passing tiny
 // synthetic frame metadata only. The fixture is never read from the desktop.
 const code=String.raw`
import importlib.util, json, sys
spec=importlib.util.spec_from_file_location('display_baseline',sys.argv[1])
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
x=json.load(sys.stdin)
print(json.dumps({k:d.evaluate(q['video']['rows'],q['event'],q['video']['medianDt']) for k,q in x.items()}))
`;
 const f=child(__dirname,'gop-display.py'),p=cp.spawnSync('python',['-B','-I','-c',code,f],{
    windowsHide:true,input:JSON.stringify(all),encoding:'utf8',timeout:15000});
 A.equal(p.status,0,p.stderr?.slice(-400));
 const baseline=JSON.parse(p.stdout),result={};
 for(const [name,x]of Object.entries(all))result[name]={source:x,previous:baseline[name],strict:judge(x.video,x.event)};
 return {kind:'synthetic timestamp cases',program:sha(fs.readFileSync(f)),result};
}
function inspect(content,tag,name='viewport'){
 A.match(content,/^[a-f0-9]{8}$/);A.match(tag,/^[a-z][a-z0-9-]{1,10}$/);A.match(name,/^[a-z][a-z0-9-]{1,20}$/);
 A(process.env.DOVE_LAB,'DOVE_LAB required');
 const dir=child(process.env.DOVE_LAB,'ae501/pending/gop/'+content+'/'+tag);
 const start=child(dir,'base-start.json'),origin=read(start),file=child(dir,name+'-trace.json'),v=read(file);
 A.equal(origin.raw,'ae501');A.equal(origin.content,content);A.equal(origin.tag,tag);A.equal(origin.manifest,manifest);
 A.equal(v.content,content);A.equal(v.tag,tag);A.equal(v.case,name);A.equal(v.manifest,manifest);
 A.equal(v.startReceiptSHA256,sha(fs.readFileSync(start)));A.equal(v.schema,'dove-gop-viewport-v1');
 A.equal(v.programSHA256,sha(fs.readFileSync(child(__dirname,'gop-display.py'))));
 const events=child(dir,name+'.events.json');A.equal(v.eventsSHA256,sha(fs.readFileSync(events)));
 const raw=read(events);A.equal(v.events.length,raw.length);
 const result=[];
 for(const [i,event] of raw.entries()){
  const e=v.events[i].event;
  for(const key of Object.keys(event))A.deepEqual(e[key],event[key]);
  if(['cold','jump','stop'].includes(event.kind))result.push({i,strict:judge(v.video,event)});
 }
 return {kind:'recorded metadata only; provenance and clock supplied by operator',file:sha(fs.readFileSync(file)),result};
}
function main(args){
 const extra=args.at(-1)?.startsWith('--record=')?args.pop().slice(9):null;
 const self=args.length===1&&args[0]==='synthetic';
 A(self||[2,3].includes(args.length));const data=self?synthetic():inspect(...args);
 data.tool=sha(fs.readFileSync(__filename));
 for(const [k,row] of Object.entries(data.result)){
  const a=row.strict;
  console.log(k,'first',row.previous?.inputToFirstVisibleMs,'interval',a.sampledIntervalMs,'uninterrupted',a.uninterrupted,a.reasons.join(','));
 }
 if(extra){
  A.match(extra,/^[a-z][a-z0-9-]{2,20}$/);const file=child(child(current,'studio/rig',true),'events-'+extra+'.json');
  write(file,data);console.log(sha(fs.readFileSync(file)));
 }
}
module.exports={examples,judge};
if(require.main===module)main(process.argv.slice(2));
