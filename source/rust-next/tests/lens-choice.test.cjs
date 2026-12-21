'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=f=>fs.readFileSync(path.resolve(__dirname,'../Dove',f),'utf8');
const js=src('js/camera-panel.js'),jsx=src('jsx/camera.jsx');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function panel({type='dollyZoom',rig=null,split=false,parallax=50,layers=false}={}){
 const nodes={},runs=[],calls=[],events=[],readCalls=[];
 function el(tag,cls,label){
  return {children:[], tag,cls,label,
    appendChild(v){if(v.id)nodes[v.id]=v;this.children.push(v)},
    addEventListener(k,cb){this[k]=cb},focus(){events.push(this.id||'card')},scrollIntoView(){}};
 }
 nodes.cameraChoice=el('div');nodes.cameraChoice.hidden=true;
 const settings={split,parallax,layers},state={connected:true,locked:false,uncertain:false,applying:null,compId:2,rig,target:{id:25},time:1,fps:30};
 const ui={active:true,page:'library',frames:{get(){return 12}}};
 let view={card:el('button'),preset:{id:'test',name:'试镜',type,params:{amount:41}}};
 const x={ui,state,settings,el,view,PREVIEW:false,clone:structuredClone,$:k=>nodes[k],
    status:structuredClone(state),request:(op,args)=>{calls.push(op);return Promise.resolve(x.status)},
    rigRun:(...args)=>runs.push(args),markCurrent(){},bind(){},rotoRunner(){return {check(){events.push('check')}}},window:{DoveTransport:{root(){return ''}}},
    toast:msg=>events.push(msg),refreshStatus(){events.push('refresh')},read:(...args)=>readCalls.push(args),failed:err=>events.push(err.message)};
 const code=js.slice(js.indexOf('  function clearLensChoice('),js.indexOf('  // First move on a picture:'));
 a.ok(code.includes('function applyMove('),'library must ask before starting a flat dolly');
 vm.runInNewContext('var lensChoice=null;'+code,x);
 x.applyMove(view);
 return Object.assign(x,{nodes,runs,calls,events,readCalls,choice:nodes.cameraChoice});
}
test('library exposes dependency and a keyboard dismissal',()=>{
 a.match(src('camera.html'),/id="cameraChoice"[^>]*hidden/);
 a.match(js,/small'\s*,\s*'lens-badge'\s*,\s*'需分层'/);
 a.match(js,/e\.key === 'Escape'[\s\S]{1,210}clearLensChoice\(\); trigger\.focus\(\)/);
});
test('flat zoom prompts before any host command, cancel gives focus back',()=>{
 const x=panel();a.equal(x.choice.hidden,false);a.deepEqual(x.calls,[]);a.equal(x.runs.length,0);
 x.nodes.lensCancel.click();x.nodes.lensPrimary.click();a.equal(x.events.at(-1),'card');a.deepEqual(x.calls,[]);a.ok(x.choice.hidden);
});
test('split once checks dependencies, ignores double click and never persists the override',async()=>{
 const x=panel();x.nodes.lensPrimary.click();x.nodes.lensPrimary.click();await tick();
 a.deepEqual(x.calls,['camStatus']);a.equal(x.runs.length,1);a.deepEqual(x.runs[0].slice(2),[true,50,false]);a.equal(x.settings.split,false);
 a.ok(x.events.includes('check'));a.ok(x.choice.hidden);
});
test('user can explicitly keep a flat picture without any model call',async()=>{
 const x=panel({layers:true});x.nodes.lensFlat.click();await tick();
 a.deepEqual(x.calls,['camStatus']);a.equal(x.runs[0][2],false);a.equal(x.runs[0][4],false);a.ok(!x.events.includes('check'));
});
test('no parallax: offer a one-shot positive value, keep defaults',async()=>{
 const x=panel({split:true,parallax:0});a.ok(x.choice.children.some(c=>/50%/.test(c.label)));
 x.nodes.lensPrimary.click();await tick();a.deepEqual(x.runs[0].slice(2),[true,50,false]);a.equal(x.settings.parallax,0);
});
for(const [name,mutate] of Object.entries({
 comp:x=>x.status.compId++,
 clock:x=>x.status.time+=1/x.status.fps,
 target:x=>x.status.target.id++,
 rig:x=>x.status.rig={id:8,layered:false},
 inactive:x=>x.ui.active=false,
 switched:x=>x.ui.page='adjust',
 cancelled:x=>x.nodes.lensCancel.click(),
 locked:x=>x.state.locked=true
}))test('ignore confirmation on changed context: '+name,async()=>{
 const x=panel();x.nodes.lensPrimary.click();mutate(x);await tick();
 a.equal(x.runs.length,0);a.deepEqual(x.calls,['camStatus']);a.ok(x.choice.hidden);
});
test('existing flat rig routes to inspection without creating a second rig',async()=>{
 const x=panel({split:true,rig:{id:72,layered:false}});x.nodes.lensPrimary.click();await tick();
 a.deepEqual(x.readCalls,[[72,2]]);a.deepEqual(x.calls,['camStatus']);a.equal(x.runs.length,0);
});
test('a normal push and a zoom with new or existing layers remain one-click',async()=>{
 let x=panel({type:'push'});a.equal(x.runs.length,1);a.equal(x.runs[0][2],false);a.deepEqual(x.calls,[]);
 x=panel({split:true});a.equal(x.runs.length,1);a.equal(x.runs[0][2],true);
 x=panel({rig:{id:72,layered:true}});await tick();a.deepEqual(x.calls,['camAdd']);a.equal(x.runs.length,0);
});
test('layer info requires real 3D cards, matching live media and nonzero parallax',()=>{
 const f=jsx.slice(jsx.indexOf('    function hasPlanes('),jsx.indexOf('    function statusInfo('));
 const x={metadata:r=>r,T:{item:id=>id===1?scene:id===2||id===6,layerNamed:(scene,name)=>scene[name]}};
 const make=id=>({enabled:true,threeDLayer:true,source:{id}});
 const scene={'主体':make(3),'背景':make(4)},rig={assets:{scene:1,masks:2,subj:3,bg:4},params:{parallax:50}};
 vm.runInNewContext(f,x);a.equal(typeof x.hasPlanes,'function');
 a.equal(x.hasPlanes(rig),true);scene['主体'].enabled=false;a.equal(x.hasPlanes(rig),false);
 scene['主体'].enabled=true;scene['背景'].source.id=88;a.equal(x.hasPlanes(rig),false);
 rig.depth={assets:{near:7,mid:8,fill:9,depth:6}};scene['背景·近']=make(7);scene['背景·远']=make(9);scene['背景']=make(8);
 a.equal(x.hasPlanes(rig),true);rig.params.parallax=0;a.equal(x.hasPlanes(rig),false);
 rig.params.parallax=50;delete scene['背景·近'];a.equal(x.hasPlanes(rig),false);
});
