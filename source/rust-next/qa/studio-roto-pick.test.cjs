'use strict';
// Real panel event handlers + host.jsx dispatch, with a deterministic AE filesystem and inference double.
// The CLI studio-roto-select.cjs covers the complementary Windows model boundary.
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {panel}=require('../tests/cep-harness.cjs');
const PNG=require('../Dove/js/png.js'),fields=require('../Dove/js/roto-fields.js');
const plain=o=>JSON.parse(JSON.stringify(o));
async function open(style=2){
  const mode={fail:null,requests:[]};
  const p=panel({live:true,time:2,select:null,storage:{'dove.settings.next':JSON.stringify({frames:12,framesAuto:false})},
    node(file,e){
      if(!file.endsWith('/js/roto-runner.js'))return;
      return {log:()=>null,awaitFrames:async()=>true,async run({job,picks}){
        e.flushFrames();mode.requests.push(plain({picks,frames:job.frames,outDir:job.outDir}));
        if(mode.fail)throw Object.assign(Error('No selected subject'),{code:mode.fail});
        for (const f of e.FIELDS)e.writeFile(job.outDir+'/'+f,'\x89PNG'+JSON.stringify({field:f,size:job.size})+' '.repeat(64)+'IENDxxxx');
        return {seg:{backend:'deterministic-test-double'}};
      }};
    }
  });
  const settle=async()=>{await p.settle();await p.settle();};
  await settle();p.card('roto-'+style).click();await settle();
  const host=p.host,active=()=>host.c._layers.filter(l=>host.g.DoveRoto.isReveal(l));
  function shot(){
    const layers=active();assert.equal(layers.length,1);
    const l=layers[0],m=plain(host.g.DoveRoto.metadata(l));
    const root=mode.requests.find(r=>r.outDir.includes(m.uid))?.outDir;
    assert.ok(root);
    const files=[...host.disk.files].filter(([name])=>name.startsWith(root+'/'));
    assert.equal(files.length,host.FIELDS.length);
    return {id:l.id,comment:l.comment,layerCount:host.c.numLayers,files,m};
  }
  const images=()=>p.document.querySelectorAll('.roto-shot img');
  const click=(side,x,y,portrait=true)=>{
    const img=images()[side];
    Object.assign(img,{clientWidth:300,clientHeight:180,clientLeft:1,clientTop:1,isConnected:true,
      naturalWidth:portrait?108:320,naturalHeight:portrait?192:90,
      getBoundingClientRect:()=>({left:10,top:20,width:302,height:182})});
    const w=portrait?101.25:300,h=portrait?180:84.375;
    const point={clientX:11+(300-w)/2+x*w,clientY:21+(180-h)/2+y*h};
    return ()=>img.emit('click',point);
  };
  const field=()=>p.document.querySelector('[data-param="durationFrames"]').children[1];
  const length=async n=>{const f=field();f.focus();f.value=String(n);f.emit('keydown',{key:'Enter'});await settle();};
  const calls=()=>p.calls.splice(0).filter(c=>['update','rotoCapture','rotoPrepare','rotoBuild','rotoCancel'].includes(c.action)).map(c=>c.action);
  assert.equal(images().length,2);assert.equal(shot().m.frames,12);calls();
  return {mode,images,settle,shot,click,calls,field,length};
}
const ok=['rotoCapture','rotoPrepare','rotoBuild'],cancel=['rotoCapture','rotoPrepare','rotoCancel'];
test('unclickable letterbox and incomplete image leave both sides untouched',async()=>{
  const o=await open(),before=o.shot();
  o.click(0,-.1,.35)();o.click(1,.3,1.1,false)();
  const empty=o.click(0,.25,.5);o.images()[0].naturalHeight=0;empty();
  const detached=o.click(1,.25,.5);o.images()[1].isConnected=false;detached();
  await o.settle();
  assert.deepEqual(o.calls(),[]);assert.deepEqual(o.shot(),before);
});
for(const style of [0,1,2,3])test('pick both subjects, preserve coordinates and recapture 12→18, style '+style,async()=>{
  const o=await open(style),first=o.shot();
  const click=o.click(0,.25,.75);click();click();await o.settle();
  assert.deepEqual(o.calls(),ok);
  const a=o.shot();
  assert.notEqual(a.m.uid,first.m.uid);assert.deepEqual(a.m.picks,{a:[.25,.75],b:null});
  assert.equal(a.m.params.style,style);
  click();await o.settle();assert.deepEqual(o.calls(),[],'retired target');
  o.click(1,.82,.3,false)();await o.settle();
  const second=o.shot(),both={a:[.25,.75],b:[.82,.3]};
  assert.deepEqual(o.calls(),ok);assert.deepEqual(second.m.picks,both);
  await o.length(18);
  assert.deepEqual(o.calls(),ok);
  const end=o.shot();
  assert.equal(end.m.frames,18);assert.equal(end.m.params.durationFrames,18);
  assert.notEqual(second.m.uid,end.m.uid);assert.deepEqual(end.m.picks,both);
  assert.deepEqual(o.mode.requests.map(r=>r.frames),[12,12,12,18]);
  assert.deepEqual(o.mode.requests[3].picks,both);
});
test('click miss, occlusion, unsupported helper, cancellation and failed resize keep the old reveal and field bytes',async()=>{
  const o=await open();
  o.click(1,.3,.76)();await o.settle();assert.deepEqual(o.calls(),ok);
  const before=o.shot();
  for (const code of ['ROTO_PICK_MISS','ROTO_PICK_LOST','ROTO_PICK_AMBIGUOUS','ROTO_PICK_UNAVAILABLE','CANCELLED']){
    o.mode.fail=code;o.click(0,.2,.4)();await o.settle();
    assert.deepEqual(o.calls(),cancel,code);assert.deepEqual(o.shot(),before,code);
  }
  o.mode.fail='ROTO_PICK_LOST';await o.length(18);
  assert.deepEqual(o.calls(),cancel);assert.deepEqual(o.shot(),before);assert.equal(+o.field().parentElement.children[2].value,12);
  o.mode.fail=null;await o.length(18);
  assert.deepEqual(o.calls(),ok);assert.equal(o.shot().m.frames,18);
});
test('both gray depths check the selected pixel against the delivered mask',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dove-pick-')),file=path.join(dir,'mask.png');
  try{
    for(const depth of [8,16]){
      const data=depth===8?new Uint8Array(100):new Uint16Array(100);
      data[52]=depth===8?128:32768;data[79]=depth===8?127:32767;
      fs.writeFileSync(file,PNG.encode(10,10,'gray'+depth,data));
      assert.equal(fields.picked(file,[.22,.51]),true);
      assert.equal(fields.picked(file,[.92,.74]),false);
      assert.equal(fields.picked(file,[1,0]),false);
    }
  }finally{if(fs.existsSync(file))fs.unlinkSync(file);fs.rmdirSync(dir);}
});
