'use strict';
const A=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm');
// These compact generated stripes are in a private test directory. They
// demonstrate the receipt verifier with no bridge, host or user pictures.
function fixturePng(mode){
 const z=require('node:zlib'),head=Buffer.alloc(13),w=384,h=192;
 function be(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;}
 function chunk(type,data){const q=Buffer.concat([Buffer.from(type),data]);return Buffer.concat([be(data.length),q,be(z.crc32(q))]);}
 head.writeUInt32BE(w);head.writeUInt32BE(h,4);head[8]=16;head[9]=6;
 const row=Buffer.alloc(w*8+1);
 for(let x=0;x<w;x++){
  let color=x<96?[0,0,0]:x<192?[.18,.36,.53]:x<288?[3,2.48,1.84]:[-.25,-.205,-.15];
  if(x>=92&&x<98)color=[1,1,1];
  if(x>=380)color=[1,.01,.4];
  const a=mode==='edge'&&(x<48||x>=336)?0:1;
  color.forEach((v,k)=>row.writeUInt16BE(Math.max(0,Math.round((v+(mode==='signed'?.5:0))*6553.5))*a,1+8*x+k*2));
  row.writeUInt16BE(a*65535,1+8*x+6);
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),chunk('IDAT',z.deflateSync(Buffer.concat(Array(h).fill(row)))),chunk('IEND',Buffer.alloc(0))]);
}
test('synthetic 16 bit receipts and PNG controls survive offline replay, while a forged prior length fails',async()=>{
 const fs=require('node:fs'),path=require('node:path'),audit=require('./legacy-prism-delta-report.cjs');
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'dove-delta-offline-')),made=[];
 function put(name,data){
  const file=path.join(root,name);fs.writeFileSync(file,Buffer.isBuffer(data)?data:JSON.stringify(data),{flag:'wx'});made.push(file);
 }
 const cfg={tag:'offline',epoch:10,session:'no-ae',content:'1234mock',target:null,trial:'none',proof:root,main:'mock',beforeBits:32,ids:{shot:9,chart:11}};
 const plan=d.options('prism-delta'),env={...cfg},report={items:[],frames:0,issues:[],tickets:[],sets:[env.ids],session:env.session,
  content:cfg.content,plan,returned:{epoch:11},trial:cfg.trial,rust:{sha:'mock'}};
 const records=[],pictures=Object.fromEntries(plan.modes.map(v=>[v,fixturePng(v)]));
 const store=(op,data,fields={})=>{
  const file=String(records.length+1).padStart(5,'0')+'-'+op+'.json';records.push(file);
  put(file,{request:{...env,...fields,op},data});return data;
 };
 const api={plan,env,loc:{proof:root},report,delay:async()=>{},check:async()=>{},record:(id,row)=>put(id+'.json',row),
  flag:(id,reason)=>report.issues.push({id,reason}),invoke:async(op,x)=>{
   const {mode,method}=x,comp=plan.modes.indexOf(mode)+12,source=comp+40;
   if(op==='prismDeltaEnd')return store(op,{mode,comp,source,epoch:10,closed:true,count:mode==='signed'?2:1},x);
   const readout=layer=>layer.effects.flatMap(v=>v.values.map(q=>q[1]));
   put(path.basename(x.output),pictures[mode]);
   return store(op,{mode,method,comp,source,plate:cfg.ids.shot,epoch:10,meter:x.meter?comp+80:0,bits:32,
    frame:18,input:env.ids.chart,layers:x.recipe.map((v,i)=>records.length*4+100+i),bindings:x.recipe.map(readout),
    readout:x.meter?readout(x.meter):[],output:x.output,bytes:-1},x);
  }};
 try{
  store('create',{doc:{epoch:10,bpc:32,session:cfg.session,content:cfg.content},ids:cfg.ids},{epoch:9});
  await d.run(api);store('restore',{epoch:11,session:cfg.session,content:cfg.content});
  const file=n=>path.join(root,n),inputs={run:'test',key:'offline',root,origin:root,s:report,original:{epoch:9,main:cfg.main},
   plan:{tag:cfg.tag},names:fs.readdirSync(root),file,json:n=>JSON.parse(fs.readFileSync(file(n+'.json'))),records,hashes:{}};
  const r=audit.audit(inputs);A.equal(r.rows.length,42);A.ok(r.flags.some(v=>v.reason==='目标通道未出现色差'));
  A.equal(r.rows.find(v=>v.method==='raw'&&v.mode==='signed').issues.length,0);A.match(audit.render(r)['通道差值复核.md'],/42 张图/);
  const name=records[2],rec=JSON.parse(fs.readFileSync(file(name)));rec.request.before.bytes++;
  fs.writeFileSync(file(name),JSON.stringify(rec));A.throws(()=>audit.audit(inputs));
 }finally{for(const f of made)fs.unlinkSync(f);fs.rmdirSync(root);}
});
const d=require('./legacy-chart-prism-delta.cjs'),q=require('./legacy-chart-prism.cjs'),chart=require('./legacy-chart.cjs');
function session(){
 let id=100,draws=0,sourceTouch=0;
 const docs=new Map(),files=new Map(),scripts=[];
 const c={id:5,numLayers:1,time:.6,openInViewer(){return {setActive(){p.activeItem=c;}};}},input={id:6};
 function Folder(path){this.fsName=path;this.exists=true;}
 function File(name){
  this.fsName=name;this.name=name.split('/').at(-1);this.parent=new Folder(name.slice(0,name.lastIndexOf('/')));
  this.exists=files.has(name);this.length=files.get(name)||-1;
 }
 function makeComp(name,width,height){
  const L=[];
  const comp={id:++id,name,width,height,get numLayers(){return L.length;},layer(i){return L[i-1];},
   saveFrameToPng(t,file){A.equal(t,18/30);A.equal(files.has(file.fsName),false);files.set(file.fsName,1200);draws++;}};
  docs.set(comp.id,comp);p.activeItem=comp;
  function add(source){
   A.equal(comp.time,.6);A.equal(source,input);
   const masks=[],effects=[];
   function group(entries){
    return {get numProperties(){return entries.length;},canAddProperty:()=>true,
     property:i=>entries[i-1],addProperty(matchName){
      const store={};
      const effect={matchName,enabled:true,property(k){
       const slot=store[k]||(store[k]={numKeys:0,expressionEnabled:false});
       slot.setValue=function(v){slot.value=v;};return slot;
      }};
      entries.push(effect);return effect;
     }};
   }
   const map={'ADBE Mask Parade':group(masks),'ADBE Effect Parade':group(effects)};
   const layer={id:++id,source,enabled:true,containingComp:comp,
    get index(){return L.indexOf(layer)+1;},property:k=>map[k],
    moveAfter(other){L.splice(L.indexOf(layer),1);L.splice(L.indexOf(other)+1,0,layer);},
    remove(){if(!layer.adjustmentLayer)sourceTouch++;L.splice(L.indexOf(layer),1);}};
   L.unshift(layer);return layer;
  }
  comp.layers={add};return comp;
 }
 const p={bitsPerChannel:32,activeItem:c,items:{addComp:makeComp},itemByID:id=>docs.get(id)};
 const context={c,p,chart:input,g:{DoveRustHost:{epoch:()=>17}},File,Folder,Shape:function(){},
  BlendingMode:{NORMAL:1,ADD:2,LINEAR_LIGHT:3},MaskMode:{ADD:1},guard(){A.equal(c.numLayers,1);A.equal(sourceTouch,0);}};
 function request(mode,method,before=null){
  const done=method==='end',op=done?'prismDeltaEnd':'prismDelta';
  return {op,method,mode,frame:18,beforeBits:32,epoch:17,tag:'prism',target:null,ids:{shot:5,chart:6},before,proof:'calibration',
   output:'calibration/'+d.key(mode,method)+'.png',meter:mode==='signed'?d.meter():null,recipe:done?[]:d.channels(method),
   oldRecipe:before?d.channels(before.method):[]};
 }
 function capture(x){
  scripts.push(q.source(x));context.x=x;
  const r=vm.runInNewContext('('+d.experiment.toString()+')(x,g,p,c,chart,guard)',context);
  const value=JSON.parse(JSON.stringify(r));d.verify(x,value);
  A.equal(c.time,.6);A.equal(p.activeItem,c);if(x.op==='prismDeltaEnd')return value;
  const {comp,source,meter,layers,method,mode,epoch,output}=value;
  return {comp,source,meter,layers,method,mode,epoch,output,bytes:1200};
 }
 return {docs,files,scripts,request,capture,draws:()=>draws};
}
test('delta isolated test builds and validates all 42 frames plus immutable IEND checkpoints',()=>{
 const plan=chart.options('prism-delta'),t=session();A.deepEqual(plan,d.options('prism-delta'));
 for(const mode of plan.modes){
  let before=null;
  for(const method of plan.methods)before=t.capture(t.request(mode,method,before));
  const end=t.capture(t.request(mode,'end',before));A.ok(end.closed);
 }
 A.equal(t.draws(),42);A.equal(t.files.size,42);A.equal(t.scripts.length,45);
 A.doesNotMatch(d.experiment.toString(),/sampleImage|Set Channels|Set Matte|executeCommand|purge/);
 if(process.execArgv.includes('--expose-internals')){
  const ac=require('internal/deps/acorn/acorn/dist/acorn');
  for(const s of t.scripts)ac.parse(s,{ecmaVersion:3,allowReserved:'never'});
 }
});
test('delta cannot advance after a missing file, a manual edit, wrong layer ID, renamed source, or preexisting output',()=>{
 for(const mode of ['missing','edited','wrong','renamed','occupied','coefficients']){
  const t=session(),first=t.capture(t.request('opaque','raw')),before=t.capture(t.request('opaque','stock-side',first));
  const next=t.request('opaque','stock-lens',before),comp=t.docs.get(before.comp);
  if(mode==='missing')t.files.delete(before.output);
  if(mode==='edited')comp.layer(1).property('ADBE Effect Parade').property(1).enabled=false;
  if(mode==='wrong')next.before.layers[0]=-1;
  if(mode==='renamed')comp.layer(2).comment='not ours';
  if(mode==='occupied')t.files.set(next.output,50);
  if(mode==='coefficients')next.recipe[0].effects[0].values[0][1]=7;
  A.throws(()=>t.capture(next));A.equal(t.draws(),2);
 }
});
test('signed controls independently detect high/negative clipping, zero color drift and unrequested component changes',()=>{
 const size=384*192,raw={width:384,height:192,channels:4,depth:16,data:new Uint16Array(size*4)};
 for(let n=0;n<size;n++){
  const values=n%384===240?[3,2.48,1.84]:[-.25,-.205,-.15];
  values.forEach((v,j)=>raw.data[4*n+j]=Math.round((v+.5)*65535/10));raw.data[4*n+3]=65535;
 }
 const zero=structuredClone(raw),images={raw,'stock-side':raw,'add-zero':zero};
 const flags=()=>d.flags('signed','add-zero',d.signal('signed','add-zero',images));
 A.deepEqual(flags(),[]);
 zero.data[4*240]=0;zero.data[4*336]=65535;
 zero.data[4*(96*384+240)]=0;zero.data[4*(96*384+336)]=65535;zero.data[3]=0;
 A.deepEqual(flags(),['透明度偏离原图','零位移有残差','原位通道被改动','高光常量区失真','负值常量区失真']);
});

