'use strict';
// Recreate the historical 540×960 measurement recipe after a real card click.
// Every value crosses CEP, Rust, host and an independent read before capturing.
const {fs,id,cfg,path,out,js,log,ensure,info,probe,main,assert,click,until,focus,signature,sample,ready,details,literal,bigOutput}=require('./controls.cjs');
const [previous,group,mark,mode='all']=process.argv.slice(3);
const crypto=require('node:crypto');
ensure(mark);assert(['flash','bright'].includes(group));assert(['all','pilot'].includes(mode));
assert.equal(group,'bright');const names=['ae292'];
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
 assert(!fs.existsSync(history)&&!fs.existsSync(report),'unsettled run or occupied label: inspect first');
 await idle();let b=await ready();assert.equal(b.instances.length,0);assert.equal(b.layers,47);
 const state=await js('({state:DoveStudioState(),panel:DovePanelInfo()})');
 assert(!state.state.bound&&!state.state.silk&&!state.state.beat&&state.state.scope==='full'&&state.state.stack);
 assert.equal(state.panel.frames0,12);assert.equal(await js('document.getElementById("shakeSwitch").getAttribute("aria-checked")'),'false');
 rec.source=await signature();
 let initial=refs[0].raw.manual.begin;
 for(const r of refs){assert.equal(r.raw.id,group);assert.equal(r.raw.frame,peak);assert.deepEqual(diff(initial,r.raw.manual.begin),{});assert.equal(r.opt.scale,4);assert.equal(r.opt.values.length,101);}
 line('intent',{id,content:cfg.content,group,mark,peak,pre:b,source:rec.source});
 if(b.frame!==peak){
   line('aim-intent',{peak});
   await probe('if(!p.activeItem||p.activeItem.id!==2||c.numLayers!==47)throw Error("comp changed");c.time='+peak+'*fd;return {frame:Math.round(c.time/fd)};');
   await focus();await until('DoveStudioState().frame==='+peak,15000);
   line('aim-ok',{peak});
 }
 b=await ready();assert.equal(b.frame,peak);
 for(const f of new Set(refs.map(r=>r.opt.frame)))rec.raw[f]=await sample(prefix+'plain-'+f,4,f);
 const sel='[data-card="'+group+'"]';
 await click('[data-page="library"]');await until(info+'.page==="library"&&!DoveStudioState().busy');
 line('click-intent',{group});await click(sel);
 await until(info+'.bound&&!'+info+'.progress&&!DoveStudioState().busy&&DoveStudioState().bound',180000);
 await idle();
 const meta=await details();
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
 const setup=diff(r.params,initial);
 rec.patch=setup;
 if(Object.keys(setup).length)rec.setup=await put(setup,'restore-reference');
 rec.params=r.params;
 for(const f of Object.keys(rec.raw).map(Number))rec.base[f]=await sample(prefix+'base-'+f,4,f);
 for(const {k,opt} of refs){
    const {key,frame,value}=opt;
    assert.equal(r.params[key],value);
    const values=[0,1,2,3,4,5,6,7,8,9,10,15,25,50,100];
    const order=[...values,...[1,5,0,3],value],seen=new Map();
    const head=(await details()).live;assert.equal(head.uid,uid);assert.deepEqual(diff(head.params,initial),{});
    const series=[];
    for(const [j,n] of order.entries()){
       const mark0=k+'-'+(j<values.length?'step-'+String(n).padStart(3,'0'):j<order.length-1?'check-'+(j-values.length):'default');
       const time=now(),tx=await put({[key]:n},mark0),start=now(),image=await sample(prefix+mark0,4,frame);
       assert.deepEqual([image.width,image.height],[540,960]);
       const row={k,j,key,frame,value,n,tx,image,totalMs:now()-time,readToImageMs:now()-start};
       const prior=j===order.length-1?rec.base[frame].sha:seen.get(n);
       if(prior)row.same=prior===image.sha;else seen.set(n,image.sha);
       row.inside=await probe('var h=null,k,fd2=c.frameDuration,at=61*fd2,a=[],d,prop,p0;for(i=1;i<=c.numLayers;i++)if(c.layer(i).id==='+targetId+')h=c.layer(i);if(!h||g.DoveBridge.metadata(h).uid!=='+literal(uid)+')throw Error("wrong host");m=g.DoveBridge.metadata(h);k=p.itemByID(m.assets.output);for(i=1;i<=k.numLayers;i++){l=k.layer(i);prop=l.property("ADBE Transform Group").property("ADBE Opacity");d={name:l.name,active:l.enabled,opacity:prop?prop.valueAtTime(at,false):null};if(l.timeRemapEnabled)d.remap=l.property("ADBE Time Remapping").valueAtTime(at,false);p0=l.property("ADBE Effect Parade");if(p0)for(var ii=1;ii<=p0.numProperties;ii++){var e=p0.property(ii);if(e&&e.matchName==="ADBE Glo2")d[e.name]=[e.enabled,e.property("ADBE Glo2-0004").valueAtTime(at,false)];}a.push(d);}return {master:m.params.master,fine:m.fineClock,run:m.running,single:m.singleClock,solid:m.solidPair,mode:m.params.keepMotion,rows:a};',{quiet:true});
       if(n<=10||n===100){
         row.full=await sample(prefix+mark0+'-4k',true,frame);
         assert.deepEqual([row.full.width,row.full.height],[2160,3840]);
       }
       rec.rows.push(row);series.push(row);line('image-ok',row);
       if(j%3===0)console.log(k,key,j,n,image.ms);
    }
    const d=await details();assert.equal(d.live.uid,uid);assert.deepEqual(diff(d.live.params,initial),{});
    rec.checks.push({k,key,steps:values.length,distinct:seen.size,images:new Set(series.slice(0,values.length).map(s=>s.image.sha)).size,
       repeats:series.filter(s=>s.same===true).length,diverged:series.filter(s=>s.same===false).map(s=>s.j)});
    assert.equal(await signature(),rec.source);console.log('confirmed',JSON.stringify(rec.checks.at(-1)));
 }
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