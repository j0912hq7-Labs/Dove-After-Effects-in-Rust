'use strict';
// RN independent AE operator, exact ten 4K shots and ablations. One action at a time, log intent before a write.
const {fs,id,cfg,path,out,js,log,wait,ensure,shot,call,info,status,probe,fixture,main,val,assert,click,enter,until,focus,signature,sample,journal,ready,details,literal,bigOutput}=require('./controls.cjs');
const [op,tag,arg,experiment]=process.argv.slice(3);assert(!experiment||experiment==='shuffle'||experiment==='repeat');const folder=path.join(cfg.proof,'silk',cfg.content);fs.mkdirSync(folder,{recursive:true});
const idle=()=>until('DovePanelInfo().connected&&!DovePanelInfo().progress&&!DoveStudioState().busy&&!DoveStudioState().uncertain&&!DoveStudioState().editing&&!DoveTransport.unsettled().length',62000);
const stats=()=>js('({timings:DoveRust.details().timings.filter(t=>!["selected","status"].includes(t.action)).slice(-9),worker:DoveVisionStatus(),beat:DoveStudioState().beat,stack:DoveStudioState().stack,scope:DoveStudioState().scope,silk:DoveStudioState().silk})');
async function verifyBase(){await idle();const b=await ready();assert.equal(b.frame,61);assert.equal(b.instances.length,0);assert.equal(b.layers,47);assert.deepEqual(b.factor,[18,18]);await signature();return b;}
async function setValue(n,uid){
 let t=performance.now();
 await enter(val('master'),n);
 await until(info+'.params.master==='+n+'&&!'+info+'.progress',30000);
 let v;const end=Date.now()+12000;
 do{
  await wait(160);v=await ready();assert.equal(v.instances.length,1);assert.equal(v.instances[0].uid,uid);
  if(v.instances[0].master===n)break;
 }while(Date.now()<end);
 assert.equal(v.instances[0].master,n);assert.equal(await js(info+'.bound'),v.instances[0].id);
 assert.equal(v.frame,61);
 return {ms:performance.now()-t,view:v};
}
async function saveFrame(key,f) {
 const x=await sample('silk-'+(arg?arg+'-':'')+key+'-'+f,true,f);assert.equal(x.frame,f);
 assert.deepEqual([x.width,x.height],[2160,3840]);
 return x;
}
async function images(which,plan){
 const list=[];for(const f of plan)list.push(await saveFrame(which,f));return list;
}
const mode=()=>js('document.getElementById("smoothSwitch").getAttribute("aria-checked")');
const config=()=>js('localStorage.getItem("dove.settings.next")');
const incoming=()=>js('(()=>{let h=DovePanelInfo(),msg=id=>{const n=document.getElementById(id);return n&&!n.hidden?n.innerText.slice(0,325):null};return {id:h.bound,mode:h.mode,progress:h.progress,err:msg("errorBar"),toast:msg("toast")}})()');
async function flip(name,field,next){
 assert.equal((await details()).live.params[field],1-next);
 assert.equal(await js(info+'.params.'+field),1-next);
 const labels=await js('Array.from(document.querySelectorAll("#groups .seg button"),v=>v.textContent)');
 const index=labels.indexOf(name);assert.ok(index>=0,JSON.stringify(labels));
 const q=await js('(()=>{let a=Array.from(document.querySelectorAll("#groups .seg button"))['+index+'];a.scrollIntoView({block:"center"});const r=a.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;if(document.elementFromPoint(x,y)!==a)throw Error("covered");return {x,y,button:"left",clickCount:1}})()');
 await call('Input.dispatchMouseEvent',{...q,type:'mouseMoved',button:'none'});await call('Input.dispatchMouseEvent',{...q,type:'mousePressed'});
 await call('Input.dispatchMouseEvent',{...q,type:'mouseReleased'});
}
async function edit(key,n,uid,label){
 const t=performance.now();if(label)await flip(label,key,n);else await enter(val(key),n);
 await until(info+'.params.'+key+'==='+n+'&&!'+info+'.progress',47000);
 let v;const end=Date.now()+22000;
 do{
  await wait(190);v=(await details()).live;assert.equal(v.uid,uid);
  if(v.params[key]===n)break;
 }while(Date.now()<end);
 assert.equal(v.params[key],n);assert.equal(await js(info+'.bound'),v.id);
 const buttons=label?await js('Array.from(document.querySelectorAll("#groups .seg button"),b=>[b.textContent,b.classList.contains("is-active"),b.getAttribute("aria-pressed")]).filter(x=>x[0].includes("运动引导")||x[0].includes("保护主体"))'):null;
 if(label){
  const target=buttons.find(t=>t[0]===label),both=buttons.filter(t=>t[0].includes(key==='useMotion'?'运动引导':'保护主体'));
  assert.ok(target[1]&&target[2]==='true'&&both.filter(x=>x[1]).length===1,JSON.stringify({key,n,buttons}));
 }
 return {ms:performance.now()-t,key,n,live:v,buttons};
}
async function enhanced(){
 return probe(`var o,i,ly,d=null;
 for(i=1;i<=c.numLayers;i++)if(g.DoveBridge.isBridge(c.layer(i)))l=c.layer(i);
 m=g.DoveBridge.metadata(l);o=p.itemByID(m.assets.output);
 function read(cmp){
   var a=[],v,h,j,n,x,t;
   if(!cmp)return [];
   for(j=1;j<=cmp.numLayers;j++){
    v=cmp.layer(j);h=v.property('ADBE Effect Parade');t=v.property('ADBE Transform Group').property('ADBE Opacity');x=[];
    if(h)for(n=1;n<=h.numProperties;n++)if(h.property(n).matchName==='ADBE Displacement Map')x.push([h.property(n).name,h.property(n).enabled,h.property(n).property('ADBE Displacement Map-0001').value]);
    a.push({name:v.name,id:v.id,active:v.enabled,source:v.source?v.source.id:null,alpha:t.valueAtTime(fd*61,false),err:t.expressionError,displace:x});
   }return a;
 }
 var ids=m.assets.data,items={},q,item;
 if(ids)for(q in ids)if(ids.hasOwnProperty(q)){item=p.itemByID(ids[q]);items[q]={id:item.id,name:item.name,still:item.mainSource.isStill,w:item.width,h:item.height,duration:item.duration,fps:item.frameRate};}
 return {picture:m.picture,assets:m.assets,items:items,data:m.data,source:m.stills,run:m.running||null,window:m.window,cut:m.cut,active:read(o),map:read(p.itemByID(m.assets.map)),frame:c.time/fd};`,{quiet:true})
}
async function revert(record){
 const now=await config();assert.equal(now,record.newCfg);
 await click('[data-page="library"]');await until(info+'.frames0===12&&!'+info+'.bound');
 assert.equal(await mode(),'true');
 await click('#smoothSwitch');await until('document.getElementById("smoothSwitch").getAttribute("aria-checked")==="false"');await wait(180);
 const last=await config(),v=JSON.parse(record.newCfg);v.enhanced=false;assert.deepEqual(JSON.parse(last),v);
 if(record.oldCfg!==last){
   const ok=await js('(()=>{let k="dove.settings.next",raw='+literal(record.oldCfg)+';if(localStorage.getItem(k)!=='+literal(last)+')throw Error("settings changed");if(raw===null)localStorage.removeItem(k);else localStorage.setItem(k,raw);return localStorage.getItem(k)===raw})()');
   assert.ok(ok);
 }
 assert.equal(await config(),record.oldCfg);record.modeReset=true;
}
main(async()=>{
 assert.ok(cfg.run&&cfg.content);
 if(op==='check'){let s=await status(),p=await incoming(),f=await ready();console.log(JSON.stringify([await mode(),p,f,s]));return}
 assert.ok(['smart','bright','flash','pip','portal','mist'].includes(tag));
 let trial=arg||'';assert.ok(!trial||/^trial[0-9]{1,2}$/.test(trial));
 let dest=path.join(folder,'silk-'+tag+(trial?'-'+trial:'')+'.json');
 if(op==='revert'){
   const x=JSON.parse(fs.readFileSync(dest,'utf8'));assert.equal(x.id,id);assert.ok(x.newCfg&&!x.modeReset);
   await verifyBase();assert.ok(!(await incoming()).progress);await revert(x);x.recovered=true;fs.writeFileSync(dest,JSON.stringify(x,null,2));return;
 }
 if(op==='remove'){
   const x=JSON.parse(fs.readFileSync(dest,'utf8'));assert.equal(x.id,id);assert.ok(x.newCfg&&!x.modeReset);
   const p=await incoming(),h=await ready(),v=(await details()).live;assert.equal(h.instances.length,1);assert.ok(!p.progress);
   assert.ok(p.id===v.id&&x.meta.live.uid===v.uid&&v.preset===x.tag);
   await click('[data-page="adjust"]');await wait(210);await click('#removeBtn');await click('#removeBtn');await until('!'+info+'.bound',35000);x.clean=await verifyBase();await revert(x);x.recovered=true;fs.writeFileSync(dest,JSON.stringify(x,null,2));return;
 }
 assert.equal(op,'play');
 const before=await verifyBase();assert.ok(!fs.existsSync(dest));
 const record={id,tag,trial,before,content:cfg.content,source:await signature(),stat0:await stats(),at:new Date().toISOString(),progress:[],plan:[56,57,58,59,60,61,62,63,64,65]};fs.writeFileSync(dest,JSON.stringify(record),{flag:'wx'});
 const flush=()=>fs.writeFileSync(dest,JSON.stringify(record,null,2));const stage=s=>{record.stage=s;record.touched=new Date().toISOString();fs.appendFileSync(dest+'l',JSON.stringify({s,at:record.touched})+'\n');flush();};
 try{
  assert(!record.stat0.silk&&!record.stat0.beat&&record.stat0.stack&&record.stat0.scope==='full');stage('start');await click('[data-page="library"]');await until(info+'.frames0===12&&!'+info+'.bound');
  assert.equal(await mode(),'false');record.oldCfg=await config();flush();
  await click('#smoothSwitch');await until('document.getElementById("smoothSwitch").getAttribute("aria-checked")==="true"');
  record.newCfg=await config();flush();assert.equal(JSON.parse(record.newCfg).enhanced,true);
  await until('document.querySelector('+JSON.stringify('[data-card="'+tag+'"]')+').getClientRects().length>0',3000);
  stage('apply');let t=performance.now();await click('[data-card="'+tag+'"]');
  let q;
  for(let k=0;performance.now()-t<420000;k++){
   q=await incoming();
   if(!k||q.progress!==record.progress.at(-1).text){record.progress.push({text:q.progress,ms:Math.round(performance.now()-t),err:q.err,toast:q.toast});flush()}
   if(q.err)throw Error(q.err);
   if(q.id&&!q.progress)break;
   if(k>36&&!q.id&&!q.progress)throw Error(q.toast||'no active command');
   await wait(250);
  }
  if(!q.id||q.progress)throw Error('pending request');
  record.build=performance.now()-t;record.applied=await stats();await idle();stage('bound');record.host=await ready();record.meta=await details();flush();record.enhanced=await enhanced();flush();
  const h=record.host.instances[0];assert.equal(h.id,await js(info+'.bound'));assert.equal(record.meta.live.preset,tag);assert.equal(h.master,100);
  await click('[data-page="adjust"]');await wait(200);
  record.stamp=await js('document.getElementById("cutCue").innerText');
  record.reused=!!record.enhanced.data.reused;record.session=await js('typeof window.DoveTransport.session==="function"&&!!window.DoveTransport.session()');flush();
  await shot('silk-'+cfg.content+'-'+tag+'-'+(arg||'main'));
  if(tag==='pip'&&!arg)await shot('silk-pip-main');
  assert.ok(record.stamp.includes('丝滑')&&record.enhanced.picture==='sequence');assert.equal(Object.keys(record.enhanced.items).length,4);
  stage('ten-active');record.on=await images(tag+'-on',record.plan);record.firstSequence=performance.now()-t;flush();
  const params=record.meta.live.params;record.variations={};flush();
  const ablate=async(key,n,off,on)=>{
    stage('edit-'+key);assert.notEqual(n,params[key]);const z=record.variations[key]={};z.edit=await edit(key,n,h.uid,off);flush();
    z.samples=await images(tag+'-'+key,[59,60,61,62]);flush();
    stage('restore-'+key);z.restore=await edit(key,params[key],h.uid,on);flush();
    z.back=await saveFrame(tag+'-'+key+'-back',61);flush();assert.equal(z.back.sha,record.on[5].sha);stage('confirmed-'+key);
  };
  if(experiment==='shuffle'){
   const plans=tag==='smart'?['aligned','within','cross']:['within','cross'];
   await require('./silk-scramble.cjs').run({record,cfg,probe,images,stage,signature,plans});
  }else if(!experiment){
  if(params.flow&&params.useMotion)await ablate('useMotion',0,'不用运动引导','运动引导');
  if(params.mapSubject)await ablate('mapSubject',0);
  if(tag==='smart')await ablate('mapDepth',90);
  if(params.flash&&params.protectSubject)await ablate('protectSubject',0,'不保护主体','保护主体');
  stage('master-zero');record.bypass=await setValue(0,h.uid);
  record.zero=await images(tag+'-zero',record.plan);flush();
  for(const s of record.zero){const p=path.join(bigOutput,'raw-'+s.frame+'.png');if(fs.existsSync(p))assert.equal(s.sha,require('node:crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex'));}
  stage('master-restore');record.restore=await setValue(100,h.uid);
  record.resetPeak=await saveFrame(tag+'-back',61);flush();
  assert.equal(record.resetPeak.sha,record.on[5].sha);record.postEdit=await stats();await signature();const done=await ready();assert.equal(done.instances.length,1);assert.equal(done.instances[0].uid,h.uid);
  assert.equal(await js(info+'.bound'),done.instances[0].id);
  }
  stage('remove');await click('#removeBtn');await click('#removeBtn');await until('!'+info+'.bound',35000);
  record.clean=await verifyBase();flush();stage('revert');await revert(record);record.pass=true;record.finish=await stats();stage('complete');
  console.log(tag,record.on.length,record.zero?record.zero.length:'no-zero-in-guide-study',record.stamp,Math.round(record.build),Object.keys(record.variations));
 }catch(e){record.error=e.stack;throw e}
 finally{flush()}
});
