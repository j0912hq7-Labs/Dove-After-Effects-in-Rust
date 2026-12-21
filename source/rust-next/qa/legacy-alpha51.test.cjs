'use strict';
// No loader, installation, native bridge or source files. Render callbacks
// exercise just the isolated bypass within an independent VM.
const vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const d=require('./legacy-chart-alpha51.cjs');
function sample(view,mutate=()=>{}){
 const log=[],ids={shot:2,left:11,right:12},items={};
 class CompItem {
  constructor(id,layers=[]){Object.assign(this,{id,layers,numLayers:layers.length,time:.6,width:640,height:360});items[id]=this;}
  layer(n){return this.layers[n-1];}
  saveFrameToPng(time,file){log.push({time,name:file.fsName,id:this.id,enabled:this.layers.filter(l=>l.enabled).map(l=>l.id),collapsed:this.layers[0]?.collapseTransformation});}
 }
 class Folder {constructor(path){this.fsName=path;this.exists=true;}}
 class File {constructor(path){this.fsName=path;this.name=path.split('/').at(-1);this.parent=new Folder(path.slice(0,-1-this.name.length));this.exists=false;this.length=-1;}}
 function add(id,source,extra={}){return {id,name:'L'+id,enabled:true,source,collapseTransformation:true,...extra};}
 const A=new CompItem(110),B=new CompItem(120),art=new CompItem(130),fx=new CompItem(140);
 const out=new CompItem(150,[add(31,null,{adjustmentLayer:true}),add(32,fx),add(33,B),add(34,A,{enabled:false})]);
 const tgt=add(10,out),host=new CompItem(2,[tgt,add(11,A),add(12,B)]),uid='trial-unit-1';
 const m={uid,preset:'gradientwipe',engine:'live',aId:11,bId:12,assets:{output:out.id},adapter:{
  type:'gradientwipe',assets:{fx:fx.id,a:A.id,b:B.id,owned:[art.id]},writer:{artisticId:art.id}}};
 const g={DoveBridge:{tools:{findLayer:(c,id)=>c.layers.find(l=>l.id===id),opacity:()=>({valueAtTime:()=>100})}},
  DoveRustHost:{epoch:()=>44},DoveLive:{comps:()=>({out})}};
 const x={op:'alphaRead',target:{type:m.preset,id:tgt.id,mode:'bridge',uid},ids,frame:18,proof:'Q:/trial',
  output:'Q:/trial/'+view+'.png',view,kind:'translucent'};
 const p={bitsPerChannel:8,itemByID:id=>items[id]};
 const data={x,g,p,m,tgt,host,CompItem,Folder,File,out,log};
 mutate(data);
 const backup=JSON.stringify([host.layers,out.layers]);
 let result;
 try{result=vm.runInNewContext('('+d.isolated.toString()+')(x,g,p,tgt,m,host)',data);}
 finally{assert.equal(JSON.stringify([host.layers,out.layers]),backup);}
 return {result,log};
}
test('each guarded view addresses its owned comp and undo is a full restoration',()=>{
 const ids={host:2,source:2,'host-only':2,uncollapsed:2,out:150,'out-isolated':150,'out-bottom':150,adapter:140,art:130,'input-a':110,'input-b':120,again:2};
 for(const [view,id] of Object.entries(ids)){
  const {result,log}=sample(view);assert.equal(log.length,1);assert.equal(log[0].id,id);
  assert.equal(result.trace.id,id);assert.equal(result.bytes,-1);assert.equal(result.frame,18);
  if(view==='source')assert.deepEqual(log[0].enabled,[11,12]);
  if(view==='host-only')assert.deepEqual(log[0].enabled,[10]);
  if(view==='out-isolated')assert.deepEqual(log[0].enabled,[31,32]);
  if(view==='out-bottom')assert.deepEqual(log[0].enabled,[31,33]);
  if(view==='uncollapsed')assert.equal(log[0].collapsed,false);
 }
});
test('refuse unowned or mismatched image sources and restore after a failed frame',()=>{
 assert.throws(()=>sample('art',({m})=>m.adapter.assets.owned=[]),/artistic/);
 assert.throws(()=>sample('host-only',({x})=>x.target.uid='bad'),/binding/);
 assert.throws(()=>sample('host',({x})=>x.ids.left=999),/pair/);
 assert.throws(()=>sample('host-only',({x})=>x.output='Q:/actual/1.png'),/unsafe/);
 assert.throws(()=>sample('out-isolated',({out})=>{out.saveFrameToPng=()=>{throw Error('queue failure');};}),/queue failure/);
 assert.throws(()=>sample('host-only',({host})=>{host.saveFrameToPng=()=>{throw Error('host failure');};}),/host failure/);
});
test('separate edge movement from centre loss and stacked alpha',()=>{
 const p=Buffer.alloc(640*360*4,255);
 for(let y=140;y<220;y++)for(let x=0;x<640;x++)p[(640*y+x)*4+3]=128;
 const s=d.measures(p);assert.deepEqual(s.extrema,[128,128]);assert.equal(s.excess+s.loss,0);
 p[(140*640+315)*4+3]=229;p[(181*640+310)*4+3]=30;p[(181*640+311)*4+3]=224;
 const z=d.measures(p);assert.deepEqual(z.extrema,[30,224]);assert.equal(z.excess,1);assert.equal(z.loss,1);
});
test('only the guarded bypass can use an alternative frame path',()=>{
 for(const group of ['alpha51','alpha51-pilot','alpha51-optics']){
  const plan=d.options(group);assert.ok(plan.alpha&&!plan.analysis);
  for(const type of plan.cards)for(const view of plan.variants){
   const source=d.source({kind:'translucent',op:'alphaRead',view,target:{mode:'bridge',type}});
   assert.ok(source.includes("if(x.op==='alphaRead'){sourceGuard();"));new vm.Script(source);
  }
 }
 assert.throws(()=>d.options('alpha51-invalid'));
 assert.throws(()=>d.source({kind:'translucent',op:'alphaRead',view:'out-unsafe',target:{mode:'bridge',type:'match'}}));
});

