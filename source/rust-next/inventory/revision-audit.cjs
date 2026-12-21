'use strict';
// Exercise every old native stack. Input scripts are identified by the hashes
// of hot-7/frozen.json. All layers here are the project's offline test doubles.
const A=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path'),fs=require('node:fs');
const {read,dir,out,sha}=require('./legacy-data.cjs'),{init,schema}=require('./motion-harness.cjs');
const old=require('./legacy-fx-upgrade.cjs');
const digest=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
const FX='ADBE Effect Parade';
const entries=Object.values(schema.fx);
const ok=q=>{A.ok(q.ok,JSON.stringify(q.error||q));return q.data;};
function graph(l){
 function walk(x){return [x.name,x.matchName,x.value,x.expression,x.expressionEnabled,x.enabled,x.numKeys,x.children.map(walk)];}
 return digest([l.id,l.adjustmentLayer,l.preserveTransparency,l.blendingMode,l.inPoint,l.outPoint,walk(l.props)]);
}
function current(h,templates){
 if(templates){
  const load=f=>read(path.join(__dirname,f));
  const js=load('heritage-ui.js').replace('/*__DATA__*/{}',()=>JSON.stringify(schema))
    .replace('/*__GUIDE__*/',()=>load('gradient-controls.js')).replace('/*__LAYOUT__*/',()=>load('heritage-layout.js'));
  for(const body of [js,load('heritage-writer.jsx'),load('heritage-moves.jsx')])vm.runInContext(body,h.context,{timeout:1700});
 }else{h.load('../js/heritage.js');h.load('heritage.jsx');}
 h.load('stack.jsx');h.load('host.jsx');
}
function migrate(templates){
 const h=init();old.load(h,1);
 const baseline=h.c._layers.map(l=>l.id);
 const make=fx=>{
  const result=ok(h.dispatch('stack',{compId:h.c.id,atCti:true,frames:12,fx,params:{},scope:'full'}));
  const l=h.c._layers.find(x=>x.id===result.targetId);A.ok(l);
  return l;
 };
 const update=(l,params)=>h.dispatch('update',{compId:h.c.id,targetId:l.id,params});
 const remove=l=>ok(h.dispatch('remove',{targetId:l.id,compId:h.c.id}));
 const rows=[];
 for(const d of entries){
  const l=make(d.id),m=h.g.DoveStack.metadata(l),initial=graph(l);
  const change=d.family==='classic'?{slice_displace:43,block_corrupt:76,pixel_sort:69,time_stutter:68,signalLocks:2}:
   d.family==='signal'?{rgbSplit:33,signalSeed:182,signalLocks:1}:{[d.defs[0][0]]:d.defs[0][3]};
  const reset=Object.fromEntries(Object.keys(change).map(k=>[k,m.params[k]]));
  ok(update(l,change));const changed=graph(l);A.notEqual(initial,changed);
  ok(update(l,reset));A.equal(graph(l),initial,d.id+' original did not round-trip');
  rows.push({l,d,m,initial,change,changed,reset});
 }
 current(h,templates);
 const results=[];
 for(const r of rows){
  const {l,d,m}=r;
  A.equal(graph(l),r.initial,d.id+' changed on reload');
  const after=ok(update(l,r.change));
  A.equal(after.targetId,l.id);A.equal(h.g.DoveStack.metadata(l).uid,m.uid);
  A.equal(h.g.DoveStack.metadata(l).heritageBackend,m.heritageBackend);
  A.equal(graph(l),r.changed,d.id+' old formula changed');
  ok(update(l,r.reset));A.equal(graph(l),r.initial,d.id+' restoration');
  const [key,name,min,max,def]=d.defs[0],f=l.property(FX).children.find(x=>x.name==='德芙 · '+name);
  f.children[0].expression='value + 1;';const held=graph(l);
  const conflict=update(l,{[key]:def===max?min:max});
  A.equal(conflict.code,'CUSTOM_CURVE',d.id+' manual edit');A.equal(graph(l),held);
  ok(update(l,{amount:6}));A.equal(f.children[0].expression,'value + 1;');
  remove(l);
  const fresh=make(d.id),rev=h.g.DoveStack.metadata(fresh);
  const writer=h.g.DoveHeritageWriter;
  const expected=writer.revisionFor?writer.revisionFor(d.id,h.context.app.project.bitsPerChannel):3;
  A.ok(rev.heritageBackend.endsWith('/'+expected),d.id+' recipe revision');
  const chain=fresh.property(FX).children.filter(x=>!x.matchName.endsWith(' Control')).map(x=>x.matchName);
  for(const fx of ['ADBE Extract','ADBE Venetian Blinds','CC Light Sweep'])A.ok(!chain.includes(fx),d.id+' coverage '+fx);
  if(d.id==='ov-anamorphic-sweep'){
   const mask=fresh.property('ADBE Mask Parade').children[0];A.ok(mask);
   A.match(mask.property('ADBE Mask Shape').expression,/createPath/);
   A.match(mask.property('ADBE Mask Feather').expression,/光带宽度/);
  }
  const first=graph(fresh);
  for(const amount of [3,6,0,3,rev.params.amount])A.equal(ok(update(fresh,{amount})).params.amount,amount);
  A.equal(graph(fresh),first,d.id+' strength recovery');
  ok(update(fresh,r.change));ok(update(fresh,r.reset));
  A.equal(graph(fresh),first,d.id+' new formula changed');
  remove(fresh);
  results.push({type:d.id,from:m.heritageBackend,to:rev.heritageBackend,legacy:r.initial,legacyEdit:r.changed,
   newGraph:first,chain,identity:true,handEdit:true,roundTrip:true});
 }
 A.deepEqual(h.c._layers.map(l=>l.id),baseline);
 return results;
}
function report(templates){
 const sources=templates?['heritage-ui.js','heritage-writer.jsx','heritage-moves.jsx','heritage-schema.cjs']:['js/heritage.js','jsx/heritage.jsx','jsx/stack.jsx'];
 const root=templates?__dirname:dir('RN');
 const files=Object.fromEntries(sources.map(k=>[k,sha(path.join(root,k))]));
 const previous=JSON.parse(read(path.join(path.dirname(out),'ae501','hot-7','frozen.json')));
 return {scope:'32 张叠加在内存宿主中逐项修改、归零、还原、保护手改和移除。图结构摘要不代表渲染合格，不能验证 HDR 或透明素材。',templates,
  from:previous.content,frozen:Object.fromEntries(['js/heritage.js','jsx/heritage.jsx','jsx/stack.jsx'].map(k=>[k,previous.snap[k]])),
  files,rows:migrate(templates)};
}
if(require.main===module){
 const templates=process.argv.includes('--templates'),r=report(templates);
 if(!process.argv.includes('--dry')){
  const f=path.join(out,'32卡升级-'+r.from+'-'+digest(r.files).slice(0,12)+'.json'),data=JSON.stringify(r,null,2)+'\n';
  if(!fs.existsSync(f))fs.writeFileSync(f,data,{flag:'wx'});
  A.equal(read(f),data);console.log(f);
 }
 console.log(r.rows.length,'old and new stacks',new Set(r.rows.map(x=>x.to)));
}
module.exports={migrate,report};
