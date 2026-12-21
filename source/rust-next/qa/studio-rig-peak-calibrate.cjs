'use strict';
// Self-built calibration, synthetic pixels only. No AE or CEP connection.
const {A,child,sha,fs,path,write,current}=require('./legacy-plan.cjs');
const clock=require('./studio-rig-peak.cjs');
function demo(){
 const $=s=>document.querySelector(s),picture=frame=>{
  const c=document.createElement('canvas');c.width=120;c.height=214;
  const x=c.getContext('2d'),g=x.createLinearGradient(0,0,120,214);
  g.addColorStop(0,'#c55424');g.addColorStop(1,'#143554');x.fillStyle=g;x.fillRect(0,0,120,214);
  x.fillStyle='#102035';x.fillRect(12,155,101,16);
  x.fillStyle='#ffe0a7';x.fillRect(19+(frame-60)*10,40,54,90);
  for(let i=0;i<6;i++){x.fillStyle=i%2?'#fff':'#000';x.fillRect(19+(frame-60)*10+i*8,50,8,50);}
  x.fillStyle='#f5483f';x.beginPath();x.arc(30+(frame-60)*32,135,19,0,Math.PI*2);x.fill();
  return c.toDataURL();
 };
 const src={60:picture(60),61:picture(61)};
 const base={session:'tester',revision:1,projectKey:'fixture.1',frame:61,compId:2,silk:true,stack:true,scope:'full'};
 let bound=null,busy=false,id=null;
 window.DoveVisionStatus=()=>({pid:id,busy});
 window.DoveStudioState=()=>({...base,bound,busy});
 window.DovePanelInfo=()=>({page:'adjust',connected:true,bound:bound&&bound.targetId,params:{master:100}});
 function display(frame){
  const im=$('#peakFrame'),n=$('#proofNav');
  im.onload=()=>{im.hidden=false;n.hidden=false;n.dataset.frame=frame;n.dataset.peak=61;$('#viewPeak').setAttribute('aria-pressed','true');};
  im.src=src[frame];
 }
 $('#play').onclick=()=>{
  id=66;busy=true;$('#progress').hidden=false;
  setTimeout(()=>{
   bound={uid:'fixture1',targetId:9,sig:'sig1',compId:2,preset:'pip'};
   window.dispatchEvent(new CustomEvent('dove-applied',{detail:{id:'pip',targetId:9}}));
   busy=false;$('#progress').hidden=true;display(61);
  },65);
 };
 $('#proofPrev').onclick=()=>display(60);$('#proofHome').onclick=()=>display(61);
 window.reset=()=>{id=bound=null;$('#peakFrame').hidden=true;$('#proofNav').hidden=true;$('#peakFrame').removeAttribute('src');$('#extra').hidden=true;};
}
const fixture=()=>Buffer.from('<!doctype html><meta charset=utf-8><style>html,body{margin:0;background:#303033} [hidden]{display:none!important} .is-proof{position:absolute;left:20px;top:79.35px;width:214px;height:143.7px}#peakFrame{width:100%;height:100%;object-fit:contain;background:#0e0e10}#proofNav{position:absolute;top:235px} #extra{position:absolute;top:110px;left:100px;width:40px;height:45px;background:red;pointer-events:none}</style>'+
 '<button id=play data-card=pip>Test</button><span id=progress hidden><span id=progressText>Starting</span></span>'+
 '<div class=is-proof><img id=peakFrame hidden></div><div id=proofNav hidden><button id=proofPrev>Prev</button><button id=proofHome>Return</button><button id=viewPeak>View</button></div><span id=extra hidden></span>'+
 '<script>('+demo.toString()+')()</script>');

function realStyle(){
 const raw=k=>fs.readFileSync(path.join(__dirname,'../Dove',k),'utf8');
 const before=raw('index.html'),i=before.indexOf('<section class="page" id="page-adjust"'),j=before.indexOf('</section>',i);
 A(i>0&&j>i);
 const body=before.slice(i,j+10).replace('class="page"','class="page is-active"').replace('id="adjustEmpty"','id="adjustEmpty" hidden')
  .replace('id="adjustBody" hidden','id="adjustBody"').replace('class="screen"','class="screen is-proof is-portrait with-proof-actions dock-actions"');
 A(!body.includes('<script'));
 const css=raw('css/dove.css')+'\n'+raw('css/studio.css');A(!css.includes('</style>'));
 return Buffer.from('<!doctype html><meta charset=utf-8><style>'+css+'</style><body class="dove-unified studio" data-module="transition">'+
 '<div class="app"><main class="stage"><div class="topbar"><button id=play data-card=pip>Test</button></div>'+body+'</main></div>'+
 '<div id=progress hidden><span id=progressText>Starting</span></div><span style="position:fixed;z-index:999;pointer-events:none;width:28px;height:25px;background:#e24324" id=extra hidden></span>'+
 '<script>('+demo.toString()+')()</script>');
}
async function main([tag,view='basic',...rest]){
 A(['basic','layout'].includes(view));
 A(!rest.length);A.match(tag,/^cal\d\d$/);
 const root=child(current,'studio/rig',true),dest=child(root,tag);A(!fs.existsSync(dest));fs.mkdirSync(dest);
 process.env.DOVE_STUDIO_EVIDENCE=dest;
 const {run}=require('../studio-test/edge.cjs'),media=view==='basic'?fixture():realStyle();
 const report={view,mode:'independent Edge, synthetic calibration only',at:new Date().toISOString(),driver:sha(fs.readFileSync(__filename)),
  clock:sha(fs.readFileSync(require.resolve('./studio-rig-peak.cjs'))),media:sha(media),runs:[]};
 await run(async p=>{
  report.browser=p.browserVersion;
  for(const dpr of [1,1.25,1.5,1.75,2]){
   await p.size(dpr===1.5?330:620,414,dpr);await p.js('reset()');
   const trial={dpr,frames:[],checked:[]};report.runs.push(trial);
   const snapshots=[];
   for(const [j,selector] of ['[data-card="pip"]','#proofPrev','#proofHome'].entries()){
    const token=require('crypto').randomBytes(16).toString('hex'),frame=j===1?60:61;
    await clock.arm(p,{epoch:'fixture.1',token,card:'pip',selector,frame,...j?{id:9,uid:'fixture1',sig:'sig1'}:{}});
    await p.click(selector);
    await p.until('window.__DoveSilkQA.rec.error||window.__DoveSilkQA.rec.ready');
    const mark=await p.js(clock.command(token,'rec'));
    if(mark.error)throw Error(mark.error);
    clock.assertFrame(mark,frame,j===0);
    const sample=await clock.capture(p,token);snapshots.push(sample);
    console.log(dpr,frame,Math.round(mark.ready),sample.result.ok,sample.result.reason||sample.result.error);
    trial.frames.push({mark,observation:sample.result});
    if(sample.result.reason)console.log('not visible',await p.js('(()=>{const e=document.getElementById("peakFrame"),r=e.getBoundingClientRect();return {w:r.width,h:r.height,x:r.left,y:r.top}})()'));
    if(!j){
     if(view==='layout')await p.js('(()=>{const r=document.getElementById("peakFrame").getBoundingClientRect(),e=document.getElementById("extra");e.style.left=(r.x+r.width/2)+"px";e.style.top=(r.y+r.height/2)+"px";return true})()');
     for(const [kind,on,off] of [
      ['opaque overlay','document.getElementById("extra").hidden=false','document.getElementById("extra").hidden=true'],
      ['stale number','document.getElementById("proofNav").dataset.frame=60','document.getElementById("proofNav").dataset.frame=61'],
      ['scroll clip','document.querySelector(".is-proof").style.top="-280px"','document.querySelector(".is-proof").style.top=""']
     ]){
      await p.js(on);
      const z=await clock.capture({...p,call(){throw Error('must not capture '+kind);}},token);A(!z.result.ok&&z.result.reason);
      trial.checked.push({kind,reason:z.result.reason});await p.js(off);
     }
    }
    await p.js(clock.command(token,'remove()'));
   }
   trial.roundtrip=clock.roundtrip(snapshots);
   A(!clock.roundtrip([snapshots[0],snapshots[0],snapshots[2]]).ok);
  }
 },{standalone:true,media:new Map([['img/qa/index.html',media]]),kind:'procedural-test'});
 report.pass=report.runs.every(x=>x.roundtrip.ok&&x.checked.length===3);
 write(child(dest,'report.json'),report);A(report.pass);
}
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e.stack);process.exitCode=1;});
