'use strict';
// Recreate the historical 540×960 measurement recipe after a real card click.
// Every value crosses CEP, Rust, host and an independent read before capturing.
const {fs,id,cfg,path,out,js,log,ensure,info,probe,main,assert,click,until,focus,signature,sample,ready,details,literal,bigOutput}=require('./controls.cjs');
const [previous,group,mark,mode='all']=process.argv.slice(3);
const crypto=require('node:crypto');
ensure(mark);assert(['flash','bright'].includes(group));assert(['all','pilot'].includes(mode));
const names=(group==='flash'?[291,293,294]:[292,295,296,297,298]).map(n=>'ae'+n);
const root=path.join(cfg.proof,'dials8',cfg.content,mark);
fs.mkdirSync(root,{recursive:true});
const load=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\ufeff/,''));
const refs=names.map(k=>({k,raw:load(path.join(previous,k,'result.json')).cases[0],opt:load(path.join(previous,k,'config.json')).sweep}));
const peak=group==='flash'?155:61;
const history=path.join(root,group+'.jsonl'),report=path.join(root,group+'.json');
const hash=q=>crypto.createHash('sha256').update(JSON.stringify(q)).digest('hex');
const line=(event,body={})=>fs.appendFileSync(history,JSON.stringify({event,time:new Date().toISOString(),...body})+'\n');
const idle=()=>until('DovePanelInfo().connected&&!DovePanelInfo().progress&&!DoveStudioState().busy&&!DoveStudioState().editing&&!DoveStudioState().locked&&!DoveStudioState().uncertain&&!DoveTransport.unsettled().length',40000);
const prefix=mark+'-'+group+'-';
const rec={id,content:cfg.content,group,mark,mode,proof:'CEP request + Rust + native read + full composition PNG at 1/4; selected points also at 4K',start:new Date().toISOString(),rows:[],base:{},raw:{},checks:[]};
const req=async(action,args)=>{
 if(action!=='read')return js('DoveTransport.request('+JSON.stringify(action)+','+JSON.stringify(args)+')');
 // A native watch may have started a read between the write and this read.
 // BUSY is raised in observation() before sending the read. Never retry a write.
 return js('(async function(){const deadline=Date.now()+32000;while(Date.now()<deadline){if(!DoveTransport.readPending()){try{return await DoveTransport.request("read",'+JSON.stringify(args)+');}catch(e){if(e.code!=="BUSY")throw e;}}await new Promise(r=>setTimeout(r,35));}throw Error("read busy");})()');
};
const same=(x,y)=>typeof x==='number'&&typeof y==='number'?Math.abs(x-y)<1e-10:
 Array.isArray(x)&&Array.isArray(y)?(x.length===y.length&&x.every((v,i)=>same(v,y[i]))):JSON.stringify(x)===JSON.stringify(y);
const diff=(params,desired)=>Object.fromEntries(Object.entries(desired).filter(([k,v])=>!same(params[k],v)));
const summary=(t,extras)=>({id:t.id,action:t.action,seq:t.seq,uid:t.uid,frame:t.frame,rustMs:t.rustMs,totalMs:t.totalMs,hostMs:t.hostMs,...extras});
const now=()=>performance.now();
const last=()=>js('DoveRust.details().timings.filter(x=>x.action==="update").slice(-1)[0]');
const stop=()=>{if(fs.existsSync(path.join(out,'pause-'+mark+'.txt')))throw Error('paused');};
main(async()=>{
 assert.equal(group,'flash');assert.equal(mark,'dial8');assert.equal(cfg.content,'71519ccc');
 const previousLog=fs.readFileSync(history,'utf8').trim().split(/\r?\n/).map(x=>JSON.parse(x));
 assert.equal(previousLog.at(-1).name,'ae294-step-073');assert.equal(previousLog.at(-1).event,'write-intent');
 const recovered=load(path.join(out,'recovered-dial-73.json'));
 const {uid,targetId}=previousLog.find(t=>t.event==='click-ok');
 assert.equal(targetId,12123);assert.equal(uid,'Dove_mxun5vpkx2');assert.equal(recovered.t.id,'dove-mxun753c-3898');
 assert.equal(recovered.x.state,'committed');assert.equal(recovered.x.reply.data.params.bloom,73);
 await idle();const b=await ready(),meta=await details();assert.equal(meta.live.uid,uid);assert.equal(b.instances.length,1);assert.equal(b.frame,155);
 assert.equal(meta.live.params.bloom,73);assert.equal(meta.live.id,targetId);
 const base={compId:2,targetId};
 const initial=refs[0].raw.manual.begin;
 rec.source=await signature();assert.equal(rec.source,previousLog[0].source);
 rec.start=previousLog[0].time;rec.uid=uid;rec.target=targetId;rec.live=meta.live;rec.livePhase='at-recovery';
 rec.patch=previousLog.find(t=>t.name==='restore-reference'&&t.event==='write-intent').params;
 rec.setup=previousLog.find(t=>t.name==='restore-reference'&&t.event==='write-ok').tx;
 rec.params=initial;rec.rows=previousLog.filter(t=>t.event==='image-ok').map(({event,time,...o})=>o);
 assert.equal(rec.rows.length,297);
 for(const row of rec.rows){
   const f=path.join(bigOutput,row.image.key+'.png');
   assert.equal(crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'),row.image.sha);
 }
 for(const k of ['ae291','ae293']){
    const items=rec.rows.filter(r=>r.k===k);assert.equal(items.length,112);
    rec.checks.push({k,key:items[0].key,steps:101,distinct:new Set(items.map(x=>x.n)).size,images:new Set(items.slice(0,101).map(x=>x.image.sha)).size,repeats:items.filter(s=>s.same).length,diverged:items.filter(s=>s.same===false).map(s=>s.j)});
 }
 const source=fs.readFileSync(path.join(out,'native.jsonl'),'utf8').trim().split(/\r?\n/).filter(s=>s.includes('"op":"sample"')&&s.includes('"key":"dial8-flash-')).map(s=>JSON.parse(s).data);
 for(const [part,dest] of [['plain',rec.raw],['base',rec.base]]){
   const rows=source.filter(x=>x.key===prefix+part+'-155');assert.equal(rows.length,1);dest[155]=rows[0];
 }
 let r=await req('read',base);assert.equal(r.sig,recovered.q.sig);assert.equal(r.params.bloom,73);
 assert.deepEqual(diff(r.params,{...initial,bloom:73}),{});assert.equal((await last()).id,recovered.t.id);
 async function put(params,name){
   stop();assert(Object.keys(params).length);
   const before=await last();line('write-intent',{uid,targetId,name,params,sig:hash(r.sig)});
   const t=now(),res=await req('update',{...base,params,expectSig:r.sig}),s=now();
   const check=await req('read',base),u=now();
   const answer=await last();
   assert.notEqual(answer.id,before&&before.id);assert.equal(answer.uid,uid);assert.equal(answer.code,'');
   assert.equal(res.targetId,targetId);assert.equal(check.targetId,targetId);assert(check.sig);
   const want=Object.assign({},r.params,params);
   const extra=diff(check.params,want);
   if(Object.keys(extra).length)line('unexpected',{uid,name,extra,found:Object.fromEntries(Object.keys(extra).map(k=>[k,check.params[k]]))});
   assert.deepEqual(diff(res.params,params),{});assert.deepEqual(extra,{});
   const tx=summary(answer,{updateMs:s-t,readMs:u-s});
   r=check;line('write-ok',{name,tx,sig:hash(check.sig)});return tx;
 }
 const k='ae294',key='bloom',frame=155,value=0;
 const levels=refs.at(-1).opt,order=[...levels.values,...levels.check,value];
 const previousRows=rec.rows.filter(x=>x.k===k);const seen=new Map(previousRows.map(r=>[r.n,r.image.sha]));
 for(let j=73;j<order.length;j++){
    const n=order[j];
    const mark0=k+'-'+(j<101?'step-'+String(n).padStart(3,'0'):j<111?'check-'+(j-101):'default');
    const time=now();
    let tx;
    if(j===73){
       tx=summary(recovered.t,{recovered:true,updateMs:null,readMs:null});
       line('reconciled',{name:mark0,tx,n,uid,source:rec.source});
    }else tx=await put({[key]:n},mark0);
    const start=now(),image=await sample(prefix+mark0,4,frame);
    assert.deepEqual([image.width,image.height],[540,960]);
    const row={k,j,key,frame,value,n,tx,image,totalMs:j===73?null:now()-time,readToImageMs:now()-start};
    const prior=j===111?rec.base[frame].sha:seen.get(n);
    if(prior)row.same=prior===image.sha;else seen.set(n,image.sha);
    if(j===100)row.full=await sample(prefix+mark0+'-4k',true,frame);
    rec.rows.push(row);previousRows.push(row);line('image-ok',row);
 }
 rec.checks.push({k,key,steps:101,distinct:seen.size,images:new Set(previousRows.slice(0,101).map(x=>x.image.sha)).size,repeats:previousRows.filter(x=>x.same).length,diverged:previousRows.filter(x=>x.same===false).map(x=>x.j)});
 assert.equal(rec.rows.length,336);
 console.log(rec.checks);
 await idle();
 const live=await details();assert.equal(live.live.uid,uid);assert.equal(live.live.id,targetId);
 line('remove-intent',{uid,targetId,sig:hash(r.sig)});await req('remove',{...base,expectSig:r.sig});line('remove-ack',{uid});
 await focus();await until('!DovePanelInfo().bound&&!DoveStudioState().busy',22500);
 rec.after=await ready();assert.equal(rec.after.instances.length,0);assert.equal(rec.after.layers,47);assert.equal(await signature(),rec.source);
 for(const f of Object.keys(rec.raw).map(Number)){
    const plain=await sample(prefix+'removed-'+f,4,f);assert.equal(plain.sha,rec.raw[f].sha);
 }
 rec.end=new Date().toISOString();
 fs.writeFileSync(report,JSON.stringify(rec,null,1),{flag:'wx'});line('complete',{checks:rec.checks});
});