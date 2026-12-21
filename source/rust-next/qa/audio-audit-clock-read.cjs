'use strict';
// Explicit observer. Only arithmetic on detached JS inputs and existing QA items.
// No queue or project writes, media reads, rendering, or UI gestures.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const {guard}=require('./audio-audit-plan.cjs'),{digest}=require('./audio-audit-predict.cjs');
const families={
 '3cba135b':['679c36cb4cab52a56b2dbc98170e8b4ad7fbef148fdfc00e0f5782eb8d0f85c8','4eeb7f56f89e9fca38c147541de75187f72d24f7286c0f3e92a59104731a3e4c'],
 candidate:['bc6b4ddcc7a4370476bf0df9adf9b3b81243b99806f705d3978f37990a770f76','94669b9199a8e24585dbb9376b7f81b6fdc701b7db7440f0b661521ad19aea3d'],
 worker:['bc6b4ddcc7a4370476bf0df9adf9b3b81243b99806f705d3978f37990a770f76','19544b7c3a234388a64908c5f7dc0d3ba469fb4e0a55a3ca3d9cb0c2d80012fd']};
const manual=[
 ['24000/1001',24000,1001],['24',24,1],['25',25,1],['2997/100',2997,100],['30000/1001',30000,1001],
 ['30',30,1],['50',50,1],['60000/1001',60000,1001],['60',60,1]];
const avail=new Set(['ae501']);
const json=f=>{guard(f);return JSON.parse(fs.readFileSync(f));};
function hashes(root){
 const a=path.join(root,'jsx/audio.jsx'),b=path.join(root,'js/timing-plan.js');guard(a);guard(b);
 const sha=[digest(a),digest(b)];
 const family=Object.keys(families).find(k=>families[k].every((h,i)=>h===sha[i]));
 assert(family,'unreviewed host/audio timing pair');return {a,b,sha,family};
}
function memoryRows(dir){
 const p=path.join(dir,'live/ae501/3cba135b/tail.grid.reply.json');
 assert.equal(digest(p),'d9221818b983a35b7d04281a98411748a321e8e4c5d1c076ccc13c7c39d43c45');
 const m=json(p).value.rows;
 const a=manual.map(([name,num,den])=>[name,num,den,den/num]);
 const b=m.map(({request:[n,d],fd})=>['recorded'+n+'/'+d,Math.round(1/fd*1000),1000,fd]);
 const more=[['string24',24,1,.04166666666667],['string30',30,1,.03333333333333],['string60',60,1,.01666666666667]];
 return a.concat(b,more);
}
function inspectCode(rows){
 // Flat ES3, a bounded list and numeric return tuples keep CEP replies small.
 return 'var dt='+JSON.stringify(rows.map(x=>x[3]))+';'+
 'var list=[],ix,d1,vc,hit;'+
 'for(ix=0;ix<dt.length;ix++){d1=dt[ix];'+
 'vc={id:99701+ix,name:"QA",numLayers:0,frameDuration:d1,duration:9350*d1};'+
 'hit=g.DoveAudio.inspect(vc,{time:440*d1},{sourceId:"mix",scanFrame:440});'+
 'list.push([hit.context.frameDuration,440-Math.round(hit.windowStart/d1),Math.round(hit.windowEnd/d1)-440,hit.frameCount,hit.available?1:0]);}';
}
function unpack(records,tuples){
 assert.equal(records.length,tuples.length);
 return tuples.map(([fd,before,after,frameCount,v],i)=>({id:records[i][0],fd,before,after,frameCount,available:!!v}));
}
function hostExpr(rows,content){
 assert.match(content,/^[0-9a-f]{8}$/);
 const text="if(g.DoveContent!=='"+content+"')throw Error('content');"+
 'if(!p.activeItem||p.activeItem.id!==2||p.renderQueue.rendering)throw Error("view");'+
 'var guard0=[p.numItems,p.renderQueue.numItems,c.id,c.time];'+inspectCode(rows)+
 'return [guard0,[p.numItems,p.renderQueue.numItems,p.activeItem.id,c.time],list];';
 assert(!/[^\x20-\x7e]/.test(text));assert(text.length<1350);
 return text;
}
function panels(rows,api){
 return rows.map(r=>{
   const list=api.scanWindows(9350,r.fd);
   return {id:r.id,fd:r.fd,radius:list[0].last/2,stride:list[1].first,count:list.length,last:list[list.length-1].last};
 });
}
function grade(records,rows,panel){
 assert.equal(rows.length,records.length);assert.equal(panel.length,records.length);
 return rows.map((r,i)=>{
  const [name,num,den]=records[i],s=panel[i],radius=Math.floor(4*num/den),stride=2*(radius-Math.ceil(num/den)),count=Math.ceil((9350-radius*2)/stride)+1;
  assert.equal(name,r.id);assert.equal(name,s.id);assert.equal(r.frameCount,9350);assert.equal(r.available,false);
  assert.equal(s.last,9350);
  const ok=r.before===radius&&r.after===radius&&s.radius===radius&&s.stride===stride&&s.count===count;
  return {name,fd:r.fd,expected:{radius,stride,count},host:[r.before,r.after],panel:[s.radius,s.stride,s.count],ok};
 });
}
function offline(root,rows){
 const {a,b,family}=hashes(root);
 const sandbox={g:{DoveJSON:JSON}};sandbox.$={global:sandbox.g};
 vm.runInNewContext(fs.readFileSync(a,'utf8'),sandbox,{filename:'audio.jsx'});
 const observed=unpack(rows,vm.runInNewContext('(function(){'+inspectCode(rows)+'return list;})()',sandbox));
 const data=grade(rows,observed,panels(observed,require(b)));
 assert.equal(data.some(x=>!x.ok),family==='3cba135b');
 console.log(family,'failure rows',data.filter(x=>!x.ok).map(x=>x.name));
}
function main(){
 const [id,op,arg,...rest]=process.argv.slice(2);assert(avail.has(id));assert(!rest.length);
 assert(['check','probe'].includes(op));const dir=path.resolve(arg);
 assert.equal(fs.realpathSync(dir),dir);assert.equal(path.basename(dir),'audio-audit');
 const rows=memoryRows(dir),lab='C:\\DoveLab\\RN20261219';
 if(op==='check'){
  offline(path.join(lab,'backup/3cba135b/Dove'),rows);offline(path.resolve(__dirname,'../Dove'),rows);
  for(let i=0;i<rows.length;i+=4)new Function(hostExpr(rows.slice(i,i+4),'3cba135b'));assert(!require.cache[require.resolve('./controls.cjs')]);return;
 }
 assert.equal(process.env.DOVE_LAB,lab);assert.equal(process.env.DOVE_WRITE_LOCAL,'1');
 const out=path.join(lab,id),cfg=json(path.join(out,'cep-stage.json'));
 assert.equal(cfg.output,out);assert.equal(cfg.run,id);assert.equal(cfg.fixture,path.join(out,'fixture.aep'));guard(cfg.fixture);
 assert.equal(cfg.sourceSha,'165e3d871b1f844bd6c80f405718e6583d6be4a2b6eca6a736f66dce12626abd');
 assert.equal(path.join(path.dirname(cfg.proof),'audio-audit'),dir);assert.match(cfg.content,/^[a-f0-9]{8}$/);
 const {sha,family}=hashes(path.join(lab,'backup',cfg.content,'Dove'));
 const folder=path.join(dir,'verify-3cba135b');assert.equal(fs.realpathSync(folder),folder);
 const C=require('./controls.cjs');
 C.main(async()=>{
  const probe='(()=>{const s=DoveStudioState();return {connected:DovePanelInfo().connected,alive:DoveRust.details().alive,content:DoveRust.details().content,session:s.session,project:s.projectKey,comp:s.compId,frame:s.frame,busy:s.busy,uncertain:s.uncertain}})()';
  const before=await C.js(probe);
  assert(before.connected&&before.alive&&before.session&&before.project&&!before.busy&&!before.uncertain);assert.equal(before.content,cfg.content);assert.equal(before.comp,2);
  const host={rows:[],batches:[]};
  for(let i=0;i<rows.length;i+=4){
   const subset=rows.slice(i,i+4),code=hostExpr(subset,cfg.content);
   let x;
   try{x=await C.probe(code,{quiet:true});}catch(e){throw Error('clock read batch '+(i/4+1)+': '+e.message);}
   assert.deepEqual(x[0],x[1]);
   if(host.batches.length)assert.deepEqual(x[0],host.batches[0]);
   host.batches.push(x[0]);host.rows.push(...unpack(subset,x[2]));
  }
  const simple=host.rows.map(x=>({id:x.id,fd:x.fd}));
  const reply=await C.js('('+panels.toString()+')('+JSON.stringify(simple)+',DoveTimingPlan)');
  const after=await C.js(probe);assert.deepEqual(before,after);
  const data=grade(rows,host.rows,reply.slice(0,rows.length)),issues=data.filter(x=>!x.ok);
  const observed=reply.find(x=>x.id==='recorded30/1');
  const where=path.join(folder,'host-clock-'+cfg.content+'-'+Date.now()+'.json');
  fs.writeFileSync(where,JSON.stringify({before,after,host,observed,programs:sha,family,grades:data,issues},null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({content:cfg.content,file:where,rows:data.length,issues:issues.map(x=>x.name),observed}));
  if(family!=='3cba135b')assert(!issues.length&&(!observed||observed.count===52),'candidate timing mismatch');
 });
}
if(require.main===module)main();