'use strict';
// All state (including the "disk") in these tests is private memory. The
// active project, any panel, any production file, and any network are absent.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm'),{deflateSync}=require('node:zlib');
const {crc}=require('./studio-rgb-codec.cjs'),P=require('./studio-depth-pixels.cjs');
const D=require('./studio-depth-order.cjs'),{depthTask}=require('./studio-depth-host.cjs');
const {W,H,N,sha}=P,ids=Array.from({length:N},(_,i)=>i),cpy=x=>JSON.parse(JSON.stringify(x));
const args=['ae501','run','ds01','depth','1234abcd'],o=D.parse(args);
function chunk(name,data){
 const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length,0);b.write(name,4);
 data.copy(b,8);b.writeUInt32BE(crc(b,4,data.length+8),data.length+8);return b;
}
function chart(index,channels=1,depth=16,spoil=''){
 const header=Buffer.alloc(13);header.writeUInt32BE(W);header.writeUInt32BE(H,4);header[8]=depth;
 header[9]=({1:0,3:2,4:6})[channels];const line=Buffer.alloc(W*channels*(depth/8)+1);
 let off=1;
 for(let i=0;i<W;i++)for(let k=0;k<channels;k++){
  let v=k===3?65535:500+index*3300+i%251;
  if(spoil==='red'&&k===0&&i===7)v=65535;
  if(spoil==='alpha'&&k===3&&i===5)v=0;
  if(spoil==='peak'&&i===2&&k<3)v+=2048;
  if(depth===16){line.writeUInt16BE(v,off);off+=2;}else line[off++]=Math.round(v/257);
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
  chunk('IDAT',deflateSync(Buffer.concat(Array(H).fill(line)),{level:1})),chunk('IEND',Buffer.alloc(0))]);
}
function virtual(){
 const dirs=new Set(),files=new Map(),norm=f=>path.resolve(f);
 const dir=f=>{let t=norm(f);while(!dirs.has(t)){dirs.add(t);const p=path.dirname(t);if(p===t)break;t=p;}return norm(f);};
 const put=(f,b)=>{dir(path.dirname(f));files.set(norm(f),Buffer.isBuffer(b)?b:Buffer.from(JSON.stringify(b)));};
 const read=f=>{const b=files.get(norm(f));a(b,'absent memory file '+f);return b;};
 const stat=f=>{const file=files.get(norm(f)),isdir=dirs.has(norm(f));a(file||isdir,'absent memory path '+f);
  return {isDirectory:()=>isdir,isFile:()=>!!file,isSymbolicLink:()=>false,nlink:1,size:file?.length||0,ino:norm(f),dev:2};};
 const memory={existsSync:f=>files.has(norm(f))||dirs.has(norm(f)),lstatSync:stat,fstatSync:stat,
  mkdirSync:f=>{a(!memory.existsSync(f));dir(f);},readSync:(f,b,at,n,k)=>read(f).copy(b,at,k,k+n),
  openSync:(f,mode)=>{a.equal(mode,'r');read(f);return norm(f);},closeSync:()=>{},
  readdirSync:f=>[...dirs,...files.keys()].filter(k=>k!==norm(f)&&path.dirname(k)===norm(f)).map(k=>path.basename(k)).sort()};
 function load(k){
  if(k==='node:fs')return memory;
  if(['node:path','node:assert/strict','node:zlib','node:crypto'].includes(k))return require(k);
  a(['./studio-depth-order.cjs','./studio-depth-pixels.cjs','./studio-depth-host.cjs','./studio-rgb-codec.cjs'].includes(k),'unexpected import '+k);
  const b=fs.readFileSync(require.resolve(k),'utf8'),mod={exports:{}};
  vm.compileFunction(b,['require','module'])(load,mod);return mod.exports;
 }
 return {dir,put,read,files,memory,driver:load('./studio-depth-order.cjs')};
}
function mock(cfg=o,bits=8){
 const z=virtual(),lab=z.dir('memory-only'),out=z.dir(path.join(lab,'ae501'));
 const ctx={run:cfg.run,tag:cfg.tag,group:cfg.group,content:cfg.content,fixture:'b'.repeat(64),twins:null,cards:[cfg.card],
   epoch:'epoch1',session:'qa',rootSignature:'a'.repeat(64),input:'e5eb44c1b0031ee43d5409adcb4d67bf461348f564d8a3a5737e3a1607a23445'};
 z.put(path.join(out,'cep-stage.json'),{run:cfg.run,content:cfg.content,output:out,fixture:path.join(out,'fixture.aep'),proof:path.join(lab,'official-evidence')});
 z.dir(path.join(out,'pending'));const base=z.driver.locate(cfg,lab),folder=z.dir(base.folder);
 z.dir(path.join(folder,cfg.card));z.put(path.join(folder,'exercise.json'),ctx);
 const dest=path.join(folder,'depth-frames'),directory='Cam_apt01',sourceDir=z.dir(path.join(out,'fixture \u5fb7\u8299\u8fd0\u955c',directory,'out'));
 const token=D.identity(ctx,cfg),compId=51;
 a(!z.memory.existsSync(path.join(lab,'official-evidence')));
 const files={asset:114,directory,samples:ids.map(i=>{
  const name=P.filename(i),b=chart(i);z.put(path.join(sourceDir,name),b);
  return {index:i,name,bytes:b.length,sha:sha(b),depth:16,channels:1,w:W,h:H};
 })};
 const info={backend:'onnx-dml',thresholds:{near:.7,far:.1},size:[W,H],count:N,frames:ids.map(i=>({i}))};
 files.manifest={sha:sha(JSON.stringify(info))};z.put(path.join(sourceDir,'depth.json'),info);
 const preview=chart(0,1,8);files.preview={name:'depth_preview.png',sha:sha(preview)};z.put(path.join(sourceDir,files.preview.name),preview);
 const depth={backend:info.backend,thr:info.thresholds,count:N,stride:1,assets:{depth:114},
  footage:{id:114,w:W,h:H,file:path.join(sourceDir,P.filename(0)),frames:N,readback:{duration:.6,frameDuration:1/30,
   compDurationPerFrame:1/30,isStill:false,useProxy:false}}};
 const m={id:55,map:{id:78,source:114,active:false},depth,params:{amount:80},rp:{layers:1},
  uid:'Cam_test',rig:56,rigUid:'Cam_rig',source:59,scene:60,rigActive:true,layered:true,errors:['','','']};
 const proof={m,files},bind=D.binding(ctx,cfg,proof,compId),env={};
 class Folder{
  constructor(f){this.fsName=path.resolve(f);this.alias=false;this.name=path.basename(this.fsName);}
  get exists(){return z.memory.existsSync(this.fsName);}
  get parent(){return new Folder(path.dirname(this.fsName));}
 }
 class File extends Folder{}
 class FootageItem{}
 const source=Object.assign(new FootageItem(),{id:114,width:W,height:H,pixelAspect:1,mainSource:{isStill:false},
  duration:.6,frameDuration:1/30,file:new File(depth.footage.file),useProxy:false});
 let layer;
 const tr={'ADBE Position':[320,180],'ADBE Anchor Point':[320,180],'ADBE Scale':[100,100],'ADBE Rotate Z':0,'ADBE Opacity':100};
 function property(n){
  if(n==='ADBE Transform Group')return {property:key=>({value:tr[key],numKeys:env.key===key?1:0})};
  if(n==='ADBE Marker')return {numKeys:0};
  return {numProperties:n===env.effect?1:0};
 }
 const trace=[],outputs=[];
 class CompItem{
  constructor(id){this.id=id;this.numLayers=0;this.name='existing';this.comment='';}
  remove(){a.equal(this.id,299);trace.push('removed');items.splice(items.indexOf(this),1);}
  saveFrameToPng(t,f){
   const i=Math.round(t*30);a.equal(this.id,299);a.equal(f.name,P.output(i));a.equal(f.parent.fsName,dest);
   if(i===env.unknown)throw Error('transport ended before receipt');
   const j=env.swap&&i<2?1-i:i;
   outputs.push(i);z.put(f.fsName,chart(j,4,bits,env.alpha===i?'alpha':''));
  }
 }
 const root=new CompItem(2),comp=Object.assign(new CompItem(compId),{time:.6,numLayers:1,layer:()=>({id:59,selected:true})});
 const map={id:78,name:'Dove \u00b7 \u6df1\u5ea6\u56fe',enabled:false,source};
 const scene=Object.assign(new CompItem(60),{numLayers:1,layer:()=>map});
 const items=[root,comp,scene,source];
 const p={bitsPerChannel:bits,workingSpace:'',linearizeWorkingSpace:false,activeItem:comp,renderQueue:{rendering:false},file:new File(path.join(out,'fixture.aep')),
  get numItems(){return items.length;},item:i=>items[i-1],itemByID:i=>items.find(q=>q.id===i),items:{addComp(name,w,h,pa,d,r){
   a.equal(items.length,4);const c=Object.assign(new CompItem(299),{name,width:w,height:h,pixelAspect:pa,duration:d,frameDuration:1/r,
     resolutionFactor:[1,1],displayStartTime:0,time:0,usedIn:[],layers:{add:s=>{
      a.equal(s,source);c.numLayers=1;layer={id:908,source:s,enabled:true,stretch:100,startTime:0,inPoint:0,outPoint:.6,property};
      c.layer=()=>layer;return layer;
     }}});items.push(c);return c;
  }}};
 const rig={id:56,enabled:true};
 const g={DoveCamera:{rigOf:()=>rig,metadata:()=>({kind:'rig',uid:m.rigUid,sourceId:59,assets:{scene:60},
   depth:{stride:1,assets:{depth:114},subjSeq:ids.map(()=>null)}})}};
 const x={comp:comp.id,content:cfg.content,preset:cfg.card,bind,epoch:ctx.epoch,
   mark:'Dove Studio QA ae501 '+cfg.content+' '+cfg.tag+' card-'+cfg.card};
 function call(fn,extra){
  trace.push(extra.phase);
  return cpy(vm.runInNewContext('('+fn.toString()+')(x,comp,move,mm)',{x:{...x,...extra},comp,move:{id:m.id},mm:{uid:m.uid,kind:'move',rig:m.rigUid},
    g,p,c:root,Folder,File,CompItem,FootageItem},{timeout:2000}));
 }
 const target={id:m.id,comp:comp.id},s={id:comp.id},prepared={id:comp.id,frame:18};
 const camera={readBound:async()=>({snap:{target,s},m:cpy(m)})};
 const once=async(key,details,fn)=>{
  const card=cfg.card+'--'+key,dir=z.dir(path.join(folder,card));
  const intent={token,card,step:'apply',details};a(!z.memory.existsSync(path.join(dir,'apply.intent.json')));
  z.put(path.join(dir,'apply.intent.json'),intent);
  const data=await fn();
  z.put(path.join(dir,'apply.receipt.json'),{token,intent:sha(JSON.stringify(intent)),data,recovered:false});
  return data;
 };
 const b={context:ctx,card:{id:cfg.card},prepared,folder,h:{out,cfg:{proof:path.join(out,'pending')},wait:async()=>a.fail('no wait expected')},
  idle:async()=>({comp:comp.id,frame:18,camera:{bound:m.rig,mode:'cam-rig'}}),current:async()=>cpy(s),
  local:async(fn,snap,extra)=>{a.deepEqual(snap,{s,target});return call(fn,extra);},once};
 const run=async bench=>{
  for(const [key,receipt] of Object.entries({'create':prepared,'depth-on':proof,'depth-off':{m:{depth:null,rigUid:m.rigUid}},'settings-restored':{},comparison:{}})){
   await bench.once(key,{id:1},async()=>receipt);
  }
 };
 const execute=async()=>{
  await z.driver.execute(b,cfg,camera,run);
  await b.once('complete',{},async()=>({shot:prepared}));
 };
 return {...z,p,g,root,comp,source,items,scene,map,trace,env,x,base,ctx,call,execute,outputs,lab,dest,
  Folder,File,CompItem,FootageItem,
  host:extra=>call(depthTask,{bind,...extra}),inspect:(op='verify')=>z.driver.inspect({...cfg,op},base)};
}
test('only fresh, labelled, content-pinned fixture trials may write',()=>{
 for(const args of [['ae502','run','ds01','depth','01234567'],['ae501','run','../','depth','01234567'],
  ['ae501','replay','ds01','depth','01234567'],['ae501','run','ds01','other','01234567'],
  ['ae501','run','ds01','depth','latest'],['ae501','verify','ds01','depth']])a.throws(()=>D.parse(args));
 const t=mock();a.throws(()=>t.driver.locate(o,t.lab),/existing trial/);
 a.throws(()=>t.driver.locate({...o,tag:'ds02',content:'ffffffff'},t.lab),/content changed/);
 a.throws(()=>t.driver.locate({...o,tag:'ds02',op:'status'},t.lab));
});
test('independent PNG decoder rejects altered precision, colour, transparency, CRC and trailing data',()=>{
 const b=chart(1,4,8);const corrupt=Buffer.from(b);corrupt[46]^=255;
 a.equal(P.decode(chart(1,3,16),'slot',16).plane.length,W*H);
 for(const raw of [chart(1,4,16),chart(2,4,8,'red'),chart(2,4,8,'alpha'),chart(1,1,8),corrupt,Buffer.concat([b,Buffer.of(1)])])
  a.throws(()=>P.decode(raw,'slot',8));
 a.throws(()=>P.decode(chart(2,1,8),'source',8));
});
test('matrix rejects all swaps and copies, ambiguous columns, a wrong peak or a nonfinite term',()=>{
 const rows=ids.map(i=>({i,mean:ids.map(j=>i===j?.25:3),peak:ids.map(j=>i===j?.5:7)}));
 a(P.classify(rows).pass);for(const i of ids)for(const j of ids)if(i!==j){
  const x=rows.slice();x[i]={...rows[j],i};a(!P.classify(x).pass);x[j]={...rows[i],i:j};a(!P.classify(x).pass);
 }
 const high=cpy(rows);high[4].peak[4]=1.01;a(!P.classify(high).pass);
 const tie=cpy(rows);tie[2].mean[4]=.96;a(!P.classify(tie).pass);tie[0].mean[0]=NaN;a.throws(()=>P.classify(tie));
 a.throws(()=>P.classify(rows.slice(1)));a.throws(()=>P.classify([...rows,rows[0]]));
});
test('host expressions refuse wrong media, prior objects, profiles, aliasing and modified private graphs',()=>{
 const t=mock();t.dir(t.dest);
 const start=()=>t.host({phase:'create'});
 for(const [obj,key,bad]of [[t.x,'mark','foreign'],[t.map,'enabled',true],[t.source,'duration',19/30],[t.source,'useProxy',true],
  [t.source.mainSource,'isStill',true],[t.p,'workingSpace','sRGB'],[t.p,'workingSpace',null],[t.p,'bitsPerChannel',32],[t.p,'activeItem',t.items[0]],
  [t.source.file,'fsName','foo'],[t.p.file,'alias',true],[t.x.bind,'asset',2]]){
   const old=obj[key];obj[key]=bad;a.throws(start,/depth QA/);obj[key]=old;a.equal(t.items.length,4);
 }
 t.p.workingSpace='None';const created=start();a.throws(start);a.equal(t.items.length,5);
 const drop=()=>t.host({created,phase:'remove'});
 t.env.effect='ADBE Effect Parade';a.throws(drop);t.env.effect=null;
 t.env.key='ADBE Position';a.throws(drop);t.env.key=null;
 const temp=t.items.at(-1);temp.usedIn.push(2);a.throws(drop);temp.usedIn.length=0;
 a.throws(()=>t.host({phase:'slot',created,slot:18}));a.throws(()=>t.host({phase:'slot',created,slot:.8}));
 a.throws(()=>t.host({phase:'remove',created:{...created,layer:1}}));
 t.host({phase:'slot',created,slot:0});a.throws(()=>t.host({phase:'slot',created,slot:0}));
 a.equal(drop().removed,true);a.equal(t.items.length,4);a.throws(drop);
});
for(const [cfg,bits]of [[o,8],[D.parse(['ae501','run','ds02','depthonly','1234abcd']),16]]){
 test('full in-memory camera capture and disk-only verification '+cfg.group+' at '+bits+' bpc',async()=>{
  const t=mock(cfg,bits);await t.execute();a.deepEqual(t.outputs,ids);a.equal(t.items.length,4);
  const z=t.inspect();a(z.pass&&z.removed&&z.complete);a.deepEqual(z.pending,[]);a.equal(z.frames,N);
  const dir=path.join(t.base.folder,cfg.card+'--order-slot-0003');
  const receipt=path.join(dir,'apply.receipt.json'),prev=t.read(receipt);
  const changed=JSON.parse(prev);changed.data.slot=2;t.put(receipt,changed);a.throws(()=>t.inspect());t.put(receipt,prev);
  changed.data.slot=3;changed.intent='0'.repeat(64);t.put(receipt,changed);a.throws(()=>t.inspect());t.put(receipt,prev);
  t.put(path.join(t.dest,P.output(3)),chart(2,4,bits));a.throws(()=>t.inspect());
 });
}
test('a swapped pair leaves a signed failed result and removes only the owned private comp',async()=>{
 const t=mock();t.env.swap=true;await a.rejects(t.execute(),/sequence mismatch/);a.equal(t.items.length,4);
 const z=t.inspect('status');a(z.removed&&!z.pass&&!z.complete);a.deepEqual(z.pending,[]);
 a.deepEqual(t.outputs,ids);a.throws(()=>t.inspect('verify'));
});
test('a complete invalid PNG has an export receipt and allows ownership-checked cleanup',async()=>{
 const t=mock();t.env.alpha=1;await a.rejects(t.execute(),/nonopaque/);
 const z=t.inspect('status');a(z.removed&&!z.pass);a.deepEqual(z.pending,[]);a.deepEqual(t.outputs,[0,1]);
});
test('unknown host status stops without cleanup, another send or new work on the same tag',async()=>{
 const t=mock();t.env.unknown=3;await a.rejects(t.execute(),/before receipt/);
 a.deepEqual(t.outputs,[0,1,2]);a.equal(t.items.length,5);
 const z=t.inspect('status');a(!z.removed&&!z.complete);a.deepEqual(z.pending,['dollyZoom--order-slot-0003']);
 a.throws(()=>t.driver.locate(o,t.lab),/existing trial/);a.throws(()=>t.inspect('verify'));
});

test('real bench and native dispatch wrappers round-trip the isolated ES3 fragment without invoking a transport',()=>{
 const t=mock();t.dir(t.dest);
 const read=n=>fs.readFileSync(path.join(__dirname,n),'utf8');
 const bench=read('studio-cam-bench.cjs'),native=read('native-lib.cjs');
 const from=bench.indexOf('function scopedTask('),to=bench.indexOf('function historyTask(');
 a(from>0&&to>from);
 const scoped=vm.compileFunction(bench.slice(from,to)+'\nreturn scopedCode;',['a','ascii'])(a,JSON.stringify);
 const p=native.indexOf('async function probe('),start=native.indexOf('const x=',p),stop=native.indexOf('const raw=await host(x)',start);
 a(p>0&&start>p&&stop>start);
 const wrap=vm.compileFunction(native.slice(start,stop)+'return x;',['cfg','code','literal']);
 const move={id:55,selected:true,enabled:true},meta={kind:'move',uid:t.x.bind.uid,rig:t.x.bind.rigUid,preset:o.card,params:{amount:80}};
 const card={id:o.card},target={comp:t.comp.id,id:move.id,uid:meta.uid,proof:JSON.stringify(meta.params)};
 const shot={mark:t.x.mark,id:t.comp.id,effects:[{id:move.id,uid:meta.uid}]};
 const rigMeta=t.g.DoveCamera.metadata;t.g.DoveCamera.metadata=n=>n===move?meta:rigMeta();t.g.DoveCamera.isMove=n=>n===move;
 Object.assign(t.g,{DoveContent:o.content,DoveRoto:{isReveal:()=>false},DoveJSON:JSON,DoveRustHost:{epoch:()=>t.ctx.epoch}});
 Object.assign(t.comp,{comment:t.x.mark,layer:()=>move,width:640,height:360,frameDuration:1/30,resolutionFactor:[1,1]});
 Object.assign(t.root,{width:2160,height:3840,duration:1016/30,frameDuration:1/30});
 function dispatch(extra){
  const body=scoped(depthTask,t.ctx,shot,card,target,{bind:t.x.bind,...extra});
  a(!/\b(?:eval|require|callSystem|executeCommand|executeScript|openInViewer|importFile|newProject)\s*\(/.test(body));
  const code=wrap({fixture:t.p.file.fsName},body,JSON.stringify);
  const text=vm.runInNewContext(code,{app:{project:t.p,version:'27.0x78'},$:{global:{__DoveBuilds:{'com.local.dove.rust/3.4.0':t.g}}},
   CompItem:t.CompItem,FootageItem:t.FootageItem,File:t.File,Folder:t.Folder},{timeout:3000});
  if(!text.startsWith('{'))throw Error(text);return JSON.parse(text);
 }
 t.g.DoveContent='other';a.throws(()=>dispatch({phase:'create'}),/expected idle build/);t.g.DoveContent=o.content;
 const created=dispatch({phase:'create'});a.equal(created.asset,114);
 const exported=dispatch({phase:'slot',created,slot:17});a.equal(exported.file,'slot_0017.png');
 a.equal(dispatch({phase:'remove',created}).removed,true);a.equal(t.items.length,4);
});
