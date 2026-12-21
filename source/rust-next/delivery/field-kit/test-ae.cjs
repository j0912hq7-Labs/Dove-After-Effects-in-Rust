'use strict';
// In-memory ExtendScript host simulation only. No AE/CEP/OS project APIs are called.
const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const template=fs.readFileSync(path.join(__dirname,'ae.jsx.in'),'utf8').replace(/^#target.*\r?\n/,'');
const names=['01-Panel','02-Before','03-After'];
function simulation(mac=false){
 const id='20261219120000-abcdef123456',home='/sim/中文 ! '+(mac?'Library/Application Support':'AppData/Roaming');
 const cfg={id,version:'3.4.0',build:'com.local.dove.rust/3.4.0',platform:mac?'mac':'win',content:'81546ed2',
    out:'/sim/Runs/'+id,root:home+'/Adobe/CEP/extensions/DoveRust',frames:[48,58,59,60,61,62,72]};
 const dirs=new Set(['/','/sim','/sim/Runs',cfg.out,cfg.out+'/Before',cfg.out+'/After',cfg.root]),files=new Map();
 const ctl={opened:0,ended:0,written:0,rendered:0,cancel:false,confirm:true,underlying:false,clipboard:'',alerts:[],links:new Set(),mutate:null,write:true};
 const parent=f=>f==='/'?null:new Folder(path.posix.dirname(f));
 class Folder{
  constructor(s){this.fsName=s;this.name=path.posix.basename(s);}
  get parent(){return parent(this.fsName);}
  get exists(){return dirs.has(this.fsName);}
  get alias(){return ctl.links.has(this.fsName);}
  getFiles(){return [...files.keys()].filter(f=>path.posix.dirname(f)===this.fsName);}
 }
 class File{
  constructor(s){this.fsName=s;this.name=path.posix.basename(s);}
  get alias(){return ctl.links.has(this.fsName);}
  get parent(){return parent(this.fsName);}
  get exists(){return files.has(this.fsName);}
  get length(){return this.exists?files.get(this.fsName).length:0;}
  close(){return true;}
  open(mode){return mode==='r'?this.exists:ctl.write&&!this.exists&&this.fsName.startsWith(cfg.out+'/');}
  seek(index){this.pos=index;return true;}
  read(len){const s=files.get(this.fsName);return len?s.substr(this.pos||0,len):s;}
  write(text){
   assert.ok(this.fsName.startsWith(cfg.out+'/'));assert.ok(!files.has(this.fsName));
   assert.ok(!text.includes('clipboard-private'));files.set(this.fsName,text);return true;
  }
 }
 Folder.userData=new Folder(home);File.fs=mac?'Macintosh':'Windows';
 let next=10,projectItems=[];
 class SolidSource{}
 class FootageItem{constructor(){this.mainSource=new SolidSource();this.id=++next;projectItems.push(this);}}
 class CompItem{
  constructor(name,w,h,ratio,seconds,fps){
   this.id=++next;this.name=name;this.width=w;this.height=h;this.duration=seconds;this.frameDuration=1/fps;
   this.children=[];projectItems.push(this);
   this.layers={add:src=>{
    const layer={source:src,id:++next,enabled:true,property:()=>({property:()=>({setValueAtTime(){}})})};
    this.children.unshift(layer);return layer;},addSolid:()=>this.layers.add(new FootageItem())};
  }
  get numLayers(){return this.children.length;}
  layer(index){return this.children[index-1];}
  openInViewer(){app.project.activeItem=this;}
  saveFrameToPng(t,f){
   assert.ok(f.fsName.startsWith(cfg.out+'/'));assert.ok(!f.exists);
   assert.ok(cfg.frames.includes(Math.round(t/this.frameDuration)));
   files.set(f.fsName,'p'.repeat(80)+'\x00\x00\x00\x00IEND\xae\x42\x60\x82');ctl.rendered++;
  }
 }
 class Window{
  add(type){return type==='edittext'?{text:ctl.clipboard}:this;}
  show(){return ctl.cancel?2:1;}
 }
 const project={file:null,activeItem:null,bitsPerChannel:8,renderQueue:{numItems:0,rendering:false},dirty:false,
   get numItems(){return projectItems.length;},item(i){return projectItems[i-1];},
   items:{addComp(...args){assert.equal(ctl.opened,1);ctl.written++;return new CompItem(...args);}}};
 const app={project,version:'25.2.1',beginUndoGroup(){ctl.opened++;},endUndoGroup(){ctl.ended++;}};
 const g={DoveBuild:cfg.build,DoveContent:cfg.content,DoveBridge:{version:'3.4.0',metadata:l=>l.meta},
  DoveCEP21:{build:cfg.build},DoveSession:'s9ax2',DoveExtensionRoot:cfg.root};
 const dollar={global:{__DoveBuilds:{[cfg.build]:g}}};
 ctl.clipboard=JSON.stringify({dove:'3.4.0',build:cfg.build,ae:app.version,settings:{},requests:['clipboard-private'],
   engine:{content:g.DoveContent,root:g.DoveExtensionRoot,session:g.DoveSession},timings:[]},null,1);
 const ctx={app,File,Folder,CompItem,SolidSource,FootageItem,Window,$:dollar,
  confirm(){if(ctl.mutate)ctl.mutate();return ctl.confirm;},alert:s=>ctl.alerts.push(s)};
 const run=step=>{
  const prefix=cfg.out+'/'+names[step-1];
  dollar.fileName=prefix+'.jsx';
  vm.runInNewContext(template.replace('/*FIELD_INPUT*/null',()=>JSON.stringify({...cfg,step})),ctx,{timeout:1500});
  const row=files.get(prefix+'.txt');
  return row?row.split('|')[4]:null;
 };
 const saveAs=(p=cfg.out+'/DoveCheck.aep')=>{project.file=new File(p);files.set(p,'mock');};
 const add=()=>{
  const c=project.activeItem,a=c.layer(2),b=c.layer(1);
  const fx=c.layers.add(null);
  fx.meta={uid:'sim-only',preset:'flash',created:cfg.version,build:cfg.build,engine:'live',picture:'stills',
    kind:'bridge',scope:{mode:'full'},aId:a.id,bId:b.id,window:[54/30,65/30],cut:2,anchor:2};
  return fx;
 };
 return {ctl,cfg,files,g,projectItems,run,saveAs,add,project,dollar,app};
}
let checks=0;
function test(label,f){
 try{f();checks++;}catch(e){console.error(label);throw e;}
}
for(const mac of [false,true]){
 test('happy path simulated '+mac,()=>{
  const s=simulation(mac);assert.equal(s.run(1),'OK');assert.equal(s.ctl.written,0);
  s.saveAs();assert.equal(s.run(2),'SENT');assert.equal(s.ctl.written,3);assert.equal(s.ctl.opened,1);assert.equal(s.ctl.ended,1);
  assert.equal(s.ctl.rendered,7);
  s.add();assert.equal(s.run(3),'SENT');assert.equal(s.ctl.rendered,14);
  for(const step of [1,2,3])s.run(step);
  assert.equal(s.ctl.written,3);assert.equal(s.ctl.rendered,14);assert.equal(s.ctl.opened,1);
 });
}
for(const [code,f] of [
 ['PROJECT',s=>s.saveAs('/sim/personal.aep')],
 ['PROJECT',s=>s.projectItems.push({name:'personal'})],
 ['PROJECT',s=>s.project.renderQueue.numItems=1],
 ['PANEL',s=>delete s.dollar.global.__DoveBuilds],
 ['PANEL',s=>s.g.DoveExtensionRoot+='/other'],
 ['PANEL',s=>s.g.DoveContent='027029e8'],
 ['PANEL',s=>s.g.DoveBuild='com.local.dove/3.4.0'],
 ['DIAGNOSTIC',s=>s.ctl.clipboard=s.ctl.clipboard.replace('81546ed2','027029e8')],
 ['DIAGNOSTIC',s=>s.ctl.clipboard=s.ctl.clipboard.replace('s9ax2','s9ac5')],
 ['DIAGNOSTIC',s=>s.ctl.clipboard=s.ctl.clipboard.replace('DoveRust','wrong')],
 ['DIAGNOSTIC',s=>s.ctl.clipboard='app.project.items.addComp("untrusted")'],
 ['CANCEL',s=>s.ctl.cancel=true],
 ['AE',s=>s.app.version='21.8'],
 [null,s=>s.ctl.write=false],
 [null,s=>s.ctl.links.add(s.cfg.out)]
]){
 test('stage 1 '+code,()=>{const s=simulation();f(s);assert.equal(s.run(1),code);assert.equal(s.ctl.written,0);});
}
for(const [code,f] of [
 ['WRONG_FILE',s=>s.saveAs('/sim/personal.aep')],
 ['WRONG_FILE',s=>s.project.file=null],
 ['FORMAT',s=>s.project.bitsPerChannel=32],
 ['PROJECT',s=>s.project.dirty=true],
 ['PROJECT',s=>s.project.activeItem={}],
 ['PROJECT',s=>s.projectItems.push({})],
 ['PROJECT',s=>s.project.renderQueue.numItems=1],
 ['PROJECT',s=>s.project.renderQueue.rendering=true],
 ['SESSION',s=>s.g.DoveSession+='x'],
 ['CANCEL',s=>s.ctl.confirm=false],
 ['WRONG_FILE',s=>s.ctl.mutate=()=>s.saveAs('/sim/personal.aep')],
 ['PROJECT',s=>s.ctl.mutate=()=>s.projectItems.push({})],
 ['SESSION',s=>s.ctl.mutate=()=>s.g.DoveSession+='x'],
 ['OUTPUT',s=>s.ctl.links.add(s.cfg.out+'/Before')],
 ['OUTPUT',s=>s.files.set(s.cfg.out+'/Before/48.png','private')],
 [null,s=>s.files.set(s.cfg.out+'/02-Before.intent','pending')]
]){
 test('stage 2 '+code,()=>{const s=simulation();assert.equal(s.run(1),'OK');s.saveAs();f(s);assert.equal(s.run(2),code);
  assert.equal(s.ctl.opened,0);assert.equal(s.ctl.written,0);assert.equal(s.ctl.rendered,0);});
}
test('missing precheck',()=>{const s=simulation();s.saveAs();assert.equal(s.run(2),'SEQUENCE');assert.equal(s.ctl.written,0);});
for(const [code,f] of [
 ['WRONG_FILE',s=>s.saveAs('/sim/personal.aep')],
 ['SCOPE',s=>s.project.activeItem.comment=''],
 ['FORMAT',s=>s.project.activeItem.resolutionFactor=[2,2]],
 ['LAYERS',s=>s.fx.meta.preset='fx-flash'],
 ['LAYERS',s=>s.fx.meta.timing={synced:true}],
 ['LAYERS',s=>s.fx.meta.aId=999],
 ['LAYERS',s=>s.fx.meta.window[0]+=1/30],
 ['LAYERS',s=>s.fx.meta.scope.mode='layer'],
 ['LAYERS',s=>s.fx.meta.picture='sequence'],
 ['LAYERS',s=>s.fx.meta.anchor=1.9],
 ['LAYERS',s=>s.fx.meta.engine='stale'],
 ['SCOPE',s=>s.project.activeItem.layer(2).source.comment='external'],
 ['OUTPUT',s=>s.files.set(s.cfg.out+'/After/59.png','private')],
 ['CANCEL',s=>s.ctl.confirm=false]
]){
 test('stage 3 '+code,()=>{const s=simulation();assert.equal(s.run(1),'OK');s.saveAs();assert.equal(s.run(2),'SENT');
  s.fx=s.add();f(s);assert.equal(s.run(3),code);assert.equal(s.ctl.rendered,7);});
}
test('delayed AE output waits without duplicate sends',()=>{
 const s=simulation();assert.equal(s.run(1),'OK');s.saveAs();assert.equal(s.run(2),'SENT');s.add();
 const p=s.cfg.out+'/Before/58.png',whole=s.files.get(p);s.files.set(p,whole.slice(0,-3));
 assert.equal(s.run(3),null);assert.equal(s.ctl.rendered,7);assert.ok(!s.files.has(s.cfg.out+'/03-After.intent'));
 s.files.set(p,whole);assert.equal(s.run(3),'SENT');assert.equal(s.ctl.rendered,14);
});
console.log('ES3 workflow in-memory simulation only:',checks,'cases passed. No AE calls.');
