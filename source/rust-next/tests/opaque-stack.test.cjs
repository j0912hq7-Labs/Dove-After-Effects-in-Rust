'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),os=require('node:os'),vm=require('node:vm');
const png=require('../Dove/js/png.js'),engine=require('../Dove/js/vision-engine.cjs').open();
const {testFrame,check}=require('../Dove/js/coverage.cjs');
const {frameFile}=require('../Dove/js/stills.js');
function shot(hole=-1) {
 const b=Buffer.alloc(9*13*4,255);
 for(let i=0;i<b.length;i+=4){b[i]=(i*127)%251;b[i+1]=i%137;b[i+2]=i%236;}
 if(hole>=0)b[4*hole+3]=254;
 return png.encode(9,13,'rgba',b);
}
test('stack alpha is all or nothing at the first, middle and last pixel',()=>{
 const b=shot();a.equal(testFrame(b,9,13,engine),true);
 for(let i of [0,58,116])a.equal(testFrame(shot(i),9,13,engine),false);
 for(let [w,h] of [[13,9],[8,13],[9,14],[NaN,0]])a.equal(testFrame(b,w,h,engine),false);
 for(let n of [1,8,19,26,31,60,b.length-1]){
   const broken=Buffer.from(b);broken[n]^=1;
   a.equal(testFrame(broken,9,13,engine),false);
 }
 a.equal(testFrame(Buffer.concat([b,b]),9,13,engine),false);
 a.equal(testFrame(png.encode(9,13,'rgb',Buffer.alloc(9*13*3)),9,13,engine),false);
});
test('Wasm alpha validation spans tiles and both bytes of 16-bit alpha',()=>{
 for(const d of [8,16]){
   const w=1365,h=956,stride=w*d/2+1,raw=Buffer.alloc(stride*h,255);
   for(let i=0;i<h;i++)raw[i*stride]=0;
   a.equal(engine.opaqueRows(raw,w,h,d),true);
   for(let n=1;n<=d/8;n++){raw[raw.length-n]=254;a.equal(engine.opaqueRows(raw,w,h,d),false);raw[raw.length-n]=255;}
   a.equal(engine.opaqueRows(raw.subarray(1),w,h,d),false);
 }
});
test('captured window retains no proof on partial, cancelled or changing sources',async t=>{
 const id='Dove_rncheck9',root=fs.mkdtempSync(p.join(os.tmpdir(),'dove-alpha-')),dir=p.join(root,id);
 fs.mkdirSync(dir);const file=n=>frameFile(dir,n),frames=[55,56,57];
 t.after(()=>{for(let i of frames)if(fs.existsSync(file(i)))fs.unlinkSync(file(i));fs.rmdirSync(dir);fs.rmdirSync(root);});
 const o={first:55,last:57,size:[9,13],dir,vision:engine,stopped:()=>false};
 for(let i of frames)fs.writeFileSync(file(i),shot());
 const r=await check(o,id);a.equal(r.id,id);a.equal(r.bytes.length,3);a.match(r.sha,/^[a-f0-9]{64}$/);
 a.equal(await check(o,'Dove_rnoth12'),null);
 a.equal(await check({...o,stopped:()=>true},id),null);
 fs.writeFileSync(file(56),shot(86));a.equal(await check(o,id),null);
 fs.writeFileSync(file(56),shot());
 let count=0;const vision={opaqueRows(...args){if(++count===2)fs.appendFileSync(file(55),'x');return engine.opaqueRows(...args);}};
 a.equal(await check({...o,vision},id),null);
 fs.writeFileSync(file(55),shot());fs.unlinkSync(file(56));a.equal(await check(o,id),null);
});
test('host proof rejects stale times, wrong geometry, mismatched identity, aliases and bit depth',()=>{
 const host=fs.readFileSync(p.join(__dirname,'../Dove/jsx/host.jsx'),'utf8');
 const code=host.slice(host.indexOf('function stackProof('),host.indexOf('function jobReply('));
 const job={auditAlpha:1,first:55,last:57,id:'Dove_rncheck9',size:[9,13],dir:'root'};
 const r={id:job.id,schema:1,first:55,last:57,w:9,h:13,sha:'a'.repeat(64),times:[8,9,10],bytes:[128,156,143]};
 const files=r.bytes.map((length,i)=>({length,exists:true,modified:new Date(1000*r.times[i])}));
 const ctx={app:{project:{bitsPerChannel:8}},capture:{frameFile:(d,n)=>n-55},File:function(i){return files[i];}};
 vm.runInNewContext(code,ctx);const proof=()=>ctx.stackProof(job,r);
 a.equal(proof().id,r.id);
 for(let patch of [{id:'other'},{w:8},{last:56},{sha:'f'},{times:[8,10,9]},{bytes:[128,156,144]}])
   a.equal(ctx.stackProof(job,{...r,...patch}),null);
 files[1].alias=true;a.equal(proof(),null);files[1].alias=false;
 ctx.app.project.bitsPerChannel=16;a.equal(proof(),null);
});
test('stack eligibility is scoped to the exact flash, isolated clips, assets and unchanged work order',()=>{
 const source=fs.readFileSync(p.join(__dirname,'../Dove/jsx/live.jsx'),'utf8');
 const code=source.slice(source.indexOf('function stackEligible('),source.indexOf('function addStackCoverage('));
 const c={frameDuration:1},host={id:11,index:1,containingComp:c},below={index:2,enabled:true,blendingMode:1,id:12};
 const prev={uid:'x',preset:'flash',build:'tested',currentLight:1,engine:'live',scope:{mode:'full'},input:{},params:{},aId:5,bId:6,cut:9};
 const m={stackProof:{version:1,first:7,last:9,id:'y',sha:'c'.repeat(64),times:[1,1,1],bytes:[88,88,88]},
   uid:'y',stills:{first:7,last:9},input:{predecessor:'x',lower:[[12,'v']]},window:[7,9],preset:'pip',engine:'live',picture:'sequence',
   rawSequence:true,windowCoverage:1,coverageMix:1,motionV:1,running:{mode:'captured'},aId:5,bId:6,cut:9};
 const ctx={same:(a,b)=>a===b,app:{project:{bitsPerChannel:8}},BUILD:'tested',BlendingMode:{NORMAL:1},changedBelow:()=>false,
    findLayer:()=>below,view:()=>prev,directLightSafe:()=>true,fullPair:(c,m,h,x,v)=>v===below.id,capturedReady:()=>true,
    stillsDir:()=>'root',CAP:{frameFile:()=>''},File:function(){return {exists:true,length:88,modified:new Date(1000)};}};
 vm.runInNewContext(code,ctx);const ok=()=>ctx.stackEligible(host,m,null);
 a.equal(ok(),true);
 for(const [obj,key,bad] of [[below,'enabled',false],[m,'adapter',{}],[prev,'preset','pip'],[prev.params,'lensCA',3],[prev.params,'shakeOn',1],
    [m,'window',[6,9]],[m,'rawSequence',false],[m,'uid','stale'],[ctx,'changedBelow',()=>true],[ctx,'capturedReady',()=>false],
    [m.input,'lower',[[12,'v'],[13,'v']]],[ctx,'fullPair',()=>false],[prev,'bId',18],[ctx.app.project,'bitsPerChannel',32]]){
   const before=obj[key];obj[key]=bad;a.equal(ok(),false,key);obj[key]=before;a.equal(ok(),true);
 }
});
