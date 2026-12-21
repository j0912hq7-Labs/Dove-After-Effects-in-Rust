'use strict';
// File-only verifier. Each assertion uses the emitted PNG or the original
// AE receipt. Never trusts booleans from the driver.
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),c=require('node:crypto');
const png=require('../Dove/js/png.js');
const [base,v,tag,op='verify',cold]=process.argv.slice(2);
a.match(v,/^[0-9a-f]{8}$/);a.match(tag,/^r\d{2}$/);a(['write','verify'].includes(op));if(cold)a.match(cold,/^c\d{2}$/);
const root=p.join(base,'ae501'),work=p.join(root,'reopen',v),target=p.join(work,tag+'-review'+(cold?'-'+cold:''));
const load=f=>{const st=fs.lstatSync(f);a(st.isFile()&&!st.isSymbolicLink());return fs.readFileSync(f);};
const json=f=>JSON.parse(load(f).toString('utf8').replace(/^\uFEFF/,''));
const sha=b=>c.createHash('sha256').update(b).digest('hex'),hash=f=>sha(load(f));
const names={pip:'画中画',timeslice:'时间切片',slices:'切片错位'},strength={pip:1,timeslice:25,slices:50};
const cases=[],moments=[59,61,63],tickets=new Set(),sources=new Map(),reels=new Set();
const prefix='ac33eca73216e8950270301e8e9abd4e1bfd568e7c1e9b505e563665fc78c98f';
function compare(fore,back){
 const A=png.decode(fore),B=png.decode(back);
 for(const b of [A,B])a.deepEqual([b.width,b.height,b.channels,b.depth],[2160,3840,4,8]);
 let n=0,max=0,abs=0,alpha=0;
 for(let i=0;i<A.data.length;i+=4){let mx=0;for(let j=i;j<i+3;j++){const d=Math.abs(A.data[j]-B.data[j]);mx=Math.max(mx,d);abs+=d;}
  if(mx)n++;if(A.data[i+3]!==B.data[i+3])alpha++;max=Math.max(max,mx);}
 return {n,max,mae:+(abs/(2160*3840*3)).toFixed(6),alpha};
}
for(const [key,title] of Object.entries(names)){
 const id=tag+'-'+key,dir=p.join(work,id),val=strength[key];
 const inherited=key==='pip'&&Number(tag.slice(1))>=7;
 const entry={title:inherited?'画中画（旧工程）':title,key,val,moments:[],host:[]};cases.push(entry);
 const shots={};
 for(const label of [id,...(cold?[id+'-'+cold]:[])]){
  const restart=id!==label,d=p.join(work,label),f=k=>p.join(d,k+'.json');
  const read=k=>json(f(k)),plan=read('start'),done=read('complete');
  a.equal(plan.preset,key);a.equal(plan.tag,id);a.equal(plan.version,v);a.equal(plan.level,val);
  a.equal(plan.kind,restart?'cold':'warm');a.equal(plan.id,'ae501');a.deepEqual(done.owner,plan.owner);
  const actual=fs.readdirSync(d);
  const intents=actual.filter(x=>x.endsWith('-intent.json')),acks=actual.filter(x=>x.endsWith('-receipt.json'));
  a.equal(intents.length,acks.length);a.equal(intents.length,restart?18:(inherited?25:24));a(!actual.some(x=>x.endsWith('-error.json')));
  const events={};
  for(const z of intents){
   const k=z.slice(0,-12),q=read(k+'-intent'),r=read(k+'-receipt');a.equal(q.request,r.request);
   a(!tickets.has(r.request));tickets.add(r.request);a(Date.parse(r.at)>=Date.parse(q.at));events[k]=r.result;
  }
  const {h:live,m}=events.reopen.loaded;
  a.equal(m.preset,key);a.equal(m.params.master,val);a.equal(m.uid,done.target.uid);
  a.equal(m.id,done.target.id);a.equal(m.active,true);a.deepEqual([m.inF,m.outF],[56,66]);
  if(!restart){
   if(inherited){
    const file=p.join(root,'reopen','bf3735c0','r06-pip','complete.json'),old=json(file);
    a.equal(hash(file),'79ce77417815489ad48bd93ef9c60f87e7d00780b43e5b6ad2b507fbfa0f047b');
    a.equal(read('inherit-intent').input.sha,old.saved.sha);a.deepEqual(events.inherit.loaded.m,old.initial);
    a.equal(events['value-100'].m.params.master,100);a.equal(events['value-100'].m.uid,m.uid);
    a.deepEqual(done.first,old.first);a.deepEqual(done.src,old.src);a.deepEqual(m,old.initial);a(!events.create);
   }else{a.equal(events.create.m.params.master,100);a.equal(events.create.m.uid,m.uid);}
   a.deepEqual(events['value-'+val].m,m);
   a.equal(hash(p.join(dir,'saved.aep')),events.saved.sha);a.equal(done.saved.sha,events.saved.sha);
   a.notEqual(events.saved.epoch,live.epoch);entry.saved=done.saved.sha;entry.params=m.params;entry.uid=m.uid;
  }else{
   const b=json(p.join(dir,'complete.json'));a.notEqual(b.owner.started,plan.owner.started);a.notEqual(b.owner.id,plan.owner.id);
   a.equal(b.source,plan.source);a.equal(done.saved.sha,entry.saved);a.deepEqual(m,b.initial);
  }
  a.equal(events['value-0'].m.params.master,0);a.equal(events['value-0'].m.uid,m.uid);a.deepEqual(events['restore-value-'+val].m,m);
  a.equal(events.remove.layers,47);a.equal(events.remove.instances.length,0);
  const initial=plan.before.doc,final=events.return.loaded.doc;
  for(const o of [initial,final])a.deepEqual([o.layers,o.items,o.dirty],[47,85,false]);
  a.equal(read('return-intent').input.sha,prefix);a.equal(hash(p.join(d,'removed.aep')),events.removed.sha);
  a.equal(plan.before.signature,events.return.loaded.signature);a.equal(initial.file,final.file);
  entry.host.push({pid:plan.owner.id,begin:plan.begin,driver:plan.source,final:final.epoch});
  for(const stage of [...(restart?[]:['first']),'opened','zero','restored','source']){
   const slug=restart?'cold'+stage:stage;
   shots[slug]=moments.map(frame=>{
    const q=events['frame-'+stage+'-'+frame],token='open36-'+label+'-'+stage+'-'+frame;
    a.equal(q.key,token);a.equal(q.frame,frame);a.equal(q.layers,stage==='source'?47:48);
    a.deepEqual([q.width,q.height],[2160,3840]);a(!reels.has(token));reels.add(token);
    const file=p.join(root,'images',v,token+'.png');
    const bytes=load(file);a.equal(sha(bytes),q.sha);a.equal(bytes.readUInt32BE(16),2160);a.equal(bytes.readUInt32BE(20),3840);
    return {pic:'../../../images/'+v+'/'+token+'.png',sha:q.sha,ms:q.ms};
   });
  }
 }
 for(let j=0;j<3;j++){
  const f=moments[j],r=Object.fromEntries(Object.entries(shots).map(([k,l])=>[k,l[j]]));
  for(const k of Object.keys(r))a.equal(r[k].sha,/(source|zero)$/.test(k)?r.source.sha:r.first.sha,k+' '+id+' '+f);
  const old=k=>hash(p.join(root,'images','71519ccc',k+'-'+f+'.png'));
  if(!sources.has(f))sources.set(f,r.source.sha);a.equal(sources.get(f),r.source.sha);
  const m=compare(load(p.resolve(target,r.first.pic)),load(p.resolve(target,r.source.pic)));
  a.equal(m.alpha,0);
  entry.moments.push({f,stages:r,m,rawSame:old('raw')===r.source.sha,oldSame:old('cards35-'+key+'-sweep'+val)===r.first.sha});
 }
 a(entry.moments[1].m.n>0);delete entry.params;
}
const data={v,tag,cold,frames:reels.size,tickets:tickets.size,cases};
const put=(name,s)=>{const dst=p.join(target,name);if(op==='write')fs.writeFileSync(dst,s,{flag:'wx'});a.equal(load(dst).toString('utf8'),s);};
const ui=load(p.join(__dirname,'reopen36-view.html')).toString('utf8').replace('/*REPORT*/',()=>JSON.stringify(data).replace(/</g,'\\u003c'));
if(op==='write')fs.mkdirSync(target,{recursive:false});
put('index.html',ui);put('check.json',JSON.stringify(data,null,2)+'\n');
console.log(v,tag,data.frames,data.tickets,hash(p.join(target,'check.json')),data.cases.map(t=>[t.key,t.moments.map(r=>[r.m.n,r.m.max,r.m.alpha,+r.rawSame,+r.oldSame].join('/'))]));
