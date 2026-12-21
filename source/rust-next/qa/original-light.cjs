'use strict';
// Follow act card bright 61 and trusted original-reflection click on the isolated test fixture.
const {fs,id,cfg,path,out,js,log,ensure,info,probe,main,assert,click,until,focus,signature,sample,ready,details,literal,bigOutput}=require('./controls.cjs');
const [mark,expected,wide='pilot']=process.argv.slice(3);assert(['pilot','all'].includes(wide)); ensure(mark);const crypto=require('node:crypto'),peak=61,group='bright',mode='original';
const root=path.join(cfg.proof,'dials8',cfg.content,mark);
fs.mkdirSync(root,{recursive:true});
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
main(async()=>{assert(!fs.existsSync(history)&&!fs.existsSync(report));await idle();let b=await ready();assert.equal(b.instances.length,1);assert.equal(b.frame,peak);rec.source=await signature();const meta=await details();
 assert.equal(meta.live.preset,group);assert.equal(meta.frame,peak);assert.equal(meta.live.enhanced,false);assert(Math.abs(meta.live.anchor-peak)<1e-6);
 const {uid,id:targetId}=meta.live;
 rec.uid=uid;rec.target=targetId;rec.live=meta.live;
 line('click-ok',{uid,targetId});
 const base={compId:2,targetId};
 let r=await req('read',base);
 assert.equal(r.targetId,targetId);assert(r.sig);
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
 assert.equal(uid,expected);assert.deepEqual(diff(r.params,{keepMotion:1,reflection:1,edgeGlow:25,edgeWidth:25,inLight:20,outLight:0,bloom:0,master:100,lightColor:[1,.98,.96,1],levelsLow:20,levelsHigh:80}),{});rec.params=r.params;rec.proof='Original motion recipe / 4K raw, active, relight, gain ramp, zero, restore';
const frames=Array.from({length:14},(_,i)=>54+i),short=[55,56,59,60,61,62,64,65,66];for(const n of frames){const buf=fs.readFileSync(path.join(bigOutput,'raw-'+n+'.png'));assert.equal(buf.readUInt32BE(16),2160);rec.raw[n]=crypto.createHash('sha256').update(buf).digest('hex');}
for(const [name,params,span] of [['start',null,frames],['in0',{inLight:0},short],['in100',{inLight:100},short],['out100',{inLight:20,outLight:100},short],['out0',{outLight:0},short],...(wide==="all"?[...Array.from({length:101},(_,i)=>i),5,17,99,3,1,4,81,59,0,50,100]:[0,1,2,3,4,5,6,7,8,9,10,15,25,50,75,99,100,5,100]).map((n,i)=>['master'+i,{master:n},n===0?frames:i===16?[59,60,61,62]:[60,61]])]){
const tx=params?await put(params,name):null;const row={name,params,tx,pictures:{}};       row.inside=await probe('var h=null,k,fd2=c.frameDuration,at=61*fd2,a=[],d,prop,p0;for(i=1;i<=c.numLayers;i++)if(c.layer(i).id==='+targetId+')h=c.layer(i);if(!h||g.DoveBridge.metadata(h).uid!=='+literal(uid)+')throw Error("wrong host");m=g.DoveBridge.metadata(h);k=p.itemByID(m.assets.output);for(i=1;i<=k.numLayers;i++){l=k.layer(i);prop=l.property("ADBE Transform Group").property("ADBE Opacity");d={name:l.name,active:l.enabled,opacity:prop?prop.valueAtTime(at,false):null};if(l.timeRemapEnabled)d.remap=l.property("ADBE Time Remapping").valueAtTime(at,false);p0=l.property("ADBE Effect Parade");if(p0)for(var ii=1;ii<=p0.numProperties;ii++){var e=p0.property(ii);if(e&&e.matchName==="ADBE Glo2")d[e.name]=[e.enabled,e.property("ADBE Glo2-0004").valueAtTime(at,false)];}a.push(d);}return {master:m.params.master,fine:m.fineClock,run:m.running,single:m.singleClock,solid:m.solidPair,mode:m.params.keepMotion,rows:a};',{quiet:true});
for(const f of span){const pic=await sample(prefix+name+'-'+f,true,f);row.pictures[f]=pic;if(wide==='all'&&name.startsWith('master')&&Number(name.slice(6))>100&&[60,61].includes(f))assert.equal(rec.rows.find(x=>x.name==='master'+params.master).pictures[f].sha,pic.sha);if(name==='start')rec.base[f]=pic;if(name.startsWith('master')&&params.master===0)assert.equal(pic.sha,rec.raw[f]);if(name==='out0'||(name.startsWith('master')&&params.master===100))assert.equal(pic.sha,rec.base[f].sha);if(((name==='in0'||name==='in100')&&f>=61)||(name==='out100'&&f<61))assert.equal(pic.sha,rec.base[f].sha);line('image-ok',{name,pic});}rec.rows.push(row);line('condition',row);console.log(name,r.params.master,span.length,r.params.inLight,r.params.outLight);}
assert.equal(await signature(),rec.source);assert.deepEqual(diff(r.params,rec.params),{});
 await idle();
 const live=await details();assert.equal(live.live.uid,uid);assert.equal(live.live.id,targetId);
 line('remove-intent',{uid,targetId,sig:hash(r.sig)});await req('remove',{...base,expectSig:r.sig});line('remove-ack',{uid});
 await focus();await until('!DovePanelInfo().bound&&!DoveStudioState().busy',22500);
 rec.after=await ready();assert.equal(rec.after.instances.length,0);assert.equal(rec.after.layers,47);assert.equal(await signature(),rec.source);
 for(const f of [60,61]){const plain=await sample(prefix+'removed-'+f,true,f);assert.equal(plain.sha,rec.raw[f]);}
 rec.end=new Date().toISOString();
 fs.writeFileSync(report,JSON.stringify(rec,null,1),{flag:'wx'});line('complete',{checks:rec.checks});
});