'use strict';
// Offline structural check only. Runs the generated ES3 bodies in vm
// with synthetic items. Does not load controls or contact a running AE.
const assert=require('node:assert/strict'),vm=require('node:vm'),test=require('node:test');
const {make,cases,verifyAudio}=require('./audio-clock-cases.cjs');
for(const [name,spec] of Object.entries(cases))test('QA composition '+name+' keeps its own time axis and rejects duplicate creation',()=>{
 const fragments=make('ae599','v5-'+name,'offline',tag=>'C:/QA/'+tag+'.wav');
 const history=[],items=[];
 let count=1,balance=0;
 class SolidSource {}
 class FootageItem {}
 class AV {
  constructor(source,name,duration){
   this.keys=[];this.hasVideo=source instanceof CompItem||!source.hasAudio;
   Object.assign(this,{source,id:++count,name,inPoint:0,outPoint:duration,startTime:0,stretch:100,
    locked:false,audioEnabled:!!source.hasAudio,hasAudio:!!source.hasAudio,enabled:true,selected:false});
  }
  set selected(v){if(this.locked)throw Error('locked layer');this.selectedValue=v;}
  get selected(){return this.selectedValue;}
  property(){return this;}
  setValueAtTime(time,xy){this.keys.push({time,xy});}
  moveToEnd(){}
 }
 class CompItem {
  constructor(name,width,height,duration,fps){
   const tracks=this.tracks=[];
   this.layers={addSolid:(_rgb,n,_w,_h,_par,d)=>{const t=new AV(Object.assign(new FootageItem(),{id:++count,mainSource:new SolidSource()}),n,d);tracks.unshift(t);return t;},
    add:source=>{const t=new AV(source,source.name,duration);if(source instanceof CompItem)tracks.unshift(t);else tracks.push(t);return t;}};
   Object.assign(this,{name,width,height,duration,id:++count,frameDuration:1/fps,time:0,comment:''});
  }
  get numLayers(){return this.tracks.length;}
  layer(i){return this.tracks[i-1];}
  openInViewer(){p.activeItem=this;}
 }
 const c=new CompItem('copy',2160,3840,1016/30,30);
 c.time=58/30;items.push(c);
 const p={activeItem:c,item:i=>items[i-1],get numItems(){return items.length;},renderQueue:{numItems:0,rendering:false},
  items:{addComp:(n,w,h,_par,d,fps)=>{const x=new CompItem(n,w,h,d,fps);items.push(x);return x;}},
  importFile:o=>{const src=Object.assign(new FootageItem(),{id:++count,name:o.file.path,hasAudio:true});items.push(src);return src;}};
 class File{constructor(path){this.path=path;this.exists=true;this.length=4032044;}}
 class ImportOptions{constructor(file){this.file=file;}}
 const box={p,c,fd:1/30,CompItem,File,ImportOptions,
  g:{DoveBridge:{isBridge:()=>false},DoveAudio:{inspect:()=>({available:false,windowStart:0,windowEnd:8,sources:[1]})}},
  app:{beginUndoGroup:n=>{history.push(n);balance++;},endUndoGroup:()=>balance--}};
 box.$={global:box.g};Object.assign(box,{SolidSource,FootageItem,AVLayer:AV});
 vm.runInNewContext(require('node:fs').readFileSync(require.resolve('../Dove/jsx/cuts.jsx'),'utf8'),box,{timeout:1500});
 const run=key=>vm.runInNewContext('(function(){var i,l;'+fragments[key]+'})()',box,{timeout:1500});
 assert.equal(run('original').anyAudibleLayer,false);
 assert.equal(run('read').id,null);
 const created=run('create');
 assert.equal(balance,0);
 assert.equal(created.id,p.activeItem.id);
 assert.notEqual(created.id,c.id);
 assert.equal(created.frame,spec.pointer);
 assert.equal(created.layers,spec.layers.length+2);
 assert.equal(run('read').origin,spec.origin);
 assert(Math.abs(run('read').fd-spec.d/spec.n)<1e-12);
 assert.equal(Math.round(p.activeItem.duration/run('read').fd),spec.frames);
 const result=verifyAudio(name);assert.equal(result.sample,spec.sample);assert.equal(result.target,spec.hit);
 const shots=box.g.DoveCuts.shots(p.activeItem);
 assert.equal(shots.length,2);
 for(const v of shots){
  assert(v.source instanceof CompItem);assert.equal(v.source.numLayers,2);
  assert.equal(box.g.DoveCuts.shots(v.source).length,0);
  const keys=v.source.layer(1).keys;
  assert.equal(keys.length,22);assert.notEqual(keys[0].xy[0],keys[1].xy[0]);
 }
 assert.equal(run('read').source.filter(x=>x.shot&&x.precomp).length,2);
 assert.equal(run('read').source.filter(l=>l.heard).length,spec.layers.length);
 assert.deepEqual(run('read').source.slice().map(t=>t.name).join('|'),
  [fragments.name+'_B',fragments.name+'_A',...spec.layers.map(([tag])=>fragments.name+'_'+tag)].join('|'));
 const size=items.length;
 assert.throws(()=>run('create'),/already created/);
 assert.equal(items.length,size);assert.equal(history.length,1);
 p.activeItem=c;
 assert.equal(run('aim').id,created.id);
 assert.equal(c.time,58/30);
 assert.equal(c.numLayers,0);
});

test('native QA uses the same local ledger in both staging modes and rejects partial copies',()=>{
 const fs=require('node:fs'),path=require('node:path').win32;
 const source=fs.readFileSync(require.resolve('./audio-clock-native.cjs'),'utf8');
 const id='ae599',content='1234abcd',out='C:\\test\\'+id;
 const official='E:\\evidence\\'+id;
 const token='v5-30-half-apply.intent.json';
 const files=new Map(),dirs=new Set([out]);
 const fake={
  existsSync:p=>dirs.has(p)||files.has(p),
  lstatSync:p=>({isDirectory:()=>dirs.has(p),isFile:()=>files.has(p),nlink:1,isSymbolicLink:()=>false}),
  mkdirSync:p=>dirs.add(p),
  readdirSync:p=>Array.from(files.keys()).filter(x=>path.dirname(x)===p).map(x=>path.basename(x)),
  readFileSync:p=>files.get(p)
 };
 function simulate(pending){
  const cfg={run:id,content,fixture:path.join(out,'fixture.aep'),proof:official};
  if(pending){cfg.officialProof=official;cfg.proof=path.join(out,'pending');}
  const stub={id,out,cfg,path,fs:fake,ensure:x=>x,assert,main:()=>{}};
  const context={require:key=>{
   if(key==='./controls.cjs')return stub;
   assert.ok(['./audio-clock-cases.cjs','./audio-assets.cjs'].includes(key));
   return require(key);
  },process:{argv:['node','audio-native',id,'apply','v5-30-half']}};
  return vm.runInNewContext(source+'\narchive',context,{timeout:1500});
 }
 const archive=simulate(false);
 assert.equal(archive,path.join(out,'pending','audio',content));
 assert.equal(simulate(true),archive);
 const staged=path.join(official,'audio',content);
 dirs.add(staged);
 files.set(path.join(staged,token),Buffer.from('test'));
 assert.throws(()=>simulate(true),/published ledger/);
 files.set(path.join(archive,token),Buffer.from('changed'));
 assert.throws(()=>simulate(false),/receipt diverged/);
 files.set(path.join(archive,token),Buffer.from('test'));
 assert.equal(simulate(true),archive);
});
