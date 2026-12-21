'use strict';
const fs=require('node:fs'),path=require('node:path'),{fileURLToPath}=require('node:url'),assert=require('node:assert/strict');
const id=process.argv[2];assert.match(id,/^ae[0-9]+$/);
const out=path.resolve(process.env.DOVE_LAB,id);
const cfg=JSON.parse(fs.readFileSync(path.join(out,'cep-stage.json'),'utf8'));
assert.equal(out,cfg.output);assert.equal(id,cfg.run);
if(process.env.DOVE_WRITE_LOCAL==='1' && !['hot'].includes(process.argv[3])){ cfg.officialProof=cfg.proof;cfg.proof=path.join(out,'pending'); fs.mkdirSync(cfg.proof,{recursive:true}); }
const ensure=(v)=>{assert.match(v,/^[a-zA-Z0-9_-]+$/);return v};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const log=(op,data)=>fs.appendFileSync(path.join(out,'native.jsonl'),JSON.stringify({at:new Date().toISOString(),op,data})+'\n');
const checks={},errors=[],promises=new Map();let ws,seq=0;
async function call(method,params={},ttl=180000){
 const n=++seq;
 return new Promise((yes,no)=>{
  const timer=setTimeout(()=>{promises.delete(n);no(Error(method+' timed out. Verify host state before any further action.'));},ttl);
  promises.set(n,r=>{clearTimeout(timer);if(r.error)no(Error(r.error.message));else yes(r.result)});
  ws.send(JSON.stringify({id:n,method,params}));
 });
}
async function js(expression){
 const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
 if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
 return r.result.value;
}
async function connect(){
 const l=await (await fetch('http://127.0.0.1:'+cfg.port+'/json/list',{signal:AbortSignal.timeout(3500)})).json();
 const targets=l.filter(x=>x.type==='page'&&x.url.startsWith('file:')&&fileURLToPath(x.url)===path.join(cfg.extension,'index.html'));
 assert.equal(targets.length,1,'no unique validation panel');
 const url=new URL(targets[0].webSocketDebuggerUrl);
 assert.equal(url.host,'127.0.0.1:'+cfg.port);assert.equal(url.protocol,'ws:');
 ws=new WebSocket(url);
 ws.onmessage=e=>{const r=JSON.parse(e.data);if(promises.has(r.id)){const ok=promises.get(r.id);promises.delete(r.id);ok(r);}else if(r.method==='Runtime.exceptionThrown')errors.push(r.params.exceptionDetails.exception?.description?.slice(0,320));};
 await new Promise((yes,no)=>{ws.onopen=yes;ws.onerror=no});
 await call('Page.enable');await call('Runtime.enable');
 const target=await js('({url:location.href,cep:!!window.__adobe_cep__,node:!!window.cep_node})');
 assert.equal(fileURLToPath(target.url),path.join(cfg.extension,'index.html'));
 assert.ok(target.cep&&target.node,'missing native CEP');
}
async function shot(name){
 const dest=path.join(out,ensure(name)+'.png');
 if(fs.existsSync(dest))throw Error('use a new screenshot name');
 const data=await call('Page.captureScreenshot',{format:'png',fromSurface:true},8500);
 fs.writeFileSync(dest,Buffer.from(data.data,'base64'),{flag:'wx'});
}
const info='window.DovePanelInfo()';
async function status(){
 const v=await js(`(()=>{const d=typeof DovePanelInfo==='function'?DovePanelInfo():{};const b=id=>document.getElementById(id),txt=id=>b(id)&&!b(id).hidden?b(id).innerText.slice(0,200):'';return {size:[innerWidth,innerHeight,document.documentElement.scrollWidth],page:d.page,bound:d.bound,loading:d.progress,connected:d.connected,locked:d.locked,mode:d.mode,frames:d.frames0,presets:d.presets,master:d.params&&d.params.master,flash:d.params&&d.params.flash,mapLuma:d.params&&d.params.mapLuma,peak:b('peakFrame')&&!b('peakFrame').hidden&&b('peakFrame').naturalWidth,veil:txt('veil'),err:txt('errorBar'),txt:document.body.innerText.slice(0,180),native:window.__adobe_cep__.getExtensionId?window.__adobe_cep__.getExtensionId():'n/a',version:window.cep_node.process&&window.cep_node.process.versions.node,agent:navigator.userAgent}})()`);
 log('panel-status',v);return v;
}
function literal(x){return JSON.stringify(x).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))}
async function host(code){
 const raw=await js('new Promise(resolve=>window.__adobe_cep__.evalScript('+JSON.stringify(code)+',resolve))');
 if(!raw||/^EvalScript error/i.test(raw))throw Error('missing native reply');
 return raw;
}
async function probe(code='return {}',opt={}){
 const x='(function(){var p=app.project,file=new File('+literal(cfg.fixture.replace(/\\/g,'/'))+'),g=$.global.__DoveBuilds&&$.global.__DoveBuilds["com.local.dove.rust/3.4.0"],c,i,l,d,m,fd,items=[];if(!p||!p.file||p.file.fsName!==file.fsName)return "not our project";if(!g||!g.DoveJSON)return "no engine";c=p.itemByID(2);if(!c||c.width!==2160||c.height!==3840||Math.round(c.duration/c.frameDuration)!==1016)return "wrong composition";fd=c.frameDuration;try{return g.DoveJSON.stringify((function(){'+code+'})());}catch(err){return "error "+err+" line "+err.line;}})()';
 const raw=await host(x);
 if(!/^[{\[]/.test(raw))throw Error('host '+raw.slice(0,150));
 const v=JSON.parse(raw);
 if(!opt.quiet)log('host-read',v);return v;
}
const brief=`for(i=1;i<=c.numLayers;i++){l=c.layer(i);if(g.DoveBridge.isBridge(l)||g.DoveStack.isFx(l)){m=g.DoveBridge.metadata(l)||g.DoveStack.metadata(l);items.push({id:l.id,uid:m.uid,fx:m.type,master:m.params.master,flash:m.params.flash,mapLuma:m.params.mapLuma,cut:Math.round(m.cut/fd),peak:Math.round((typeof m.peak==="number"?m.peak:(typeof m.anchor==="number"?m.anchor:m.cut))/fd),selected:l.selected})}}
return {engine:g.DoveBuild,content:g.DoveContent,comp:p.activeItem?p.activeItem.id:null,ae:app.version,access:app.preferences.getPrefAsLong('Main Pref Section v2','Pref_SCRIPTING_FILE_NETWORK_SECURITY'),items:p.numItems,layers:c.numLayers,frame:Math.round(c.time/fd),factor:c.resolutionFactor,instances:items};`;
async function fixture(){return probe(brief)}
const val=key=>'#groups [data-param="'+key+'"] input.val';
async function main(fn){
 try{await connect();await fn();if(errors.length)throw Error(errors.join('|'))}
 catch(e){log('exception',e.message);console.error(e.message);process.exitCode=1;}
 finally{if(ws)ws.close();}
}
module.exports={fs,id,cfg,path,out,checks,errors,call,js,log,wait,ensure,shot,info,status,probe,host,literal,fixture,main,val,assert};
if(require.main===module)main(async()=>{
 const action=process.argv[3]||'status';
 if(action==='status'){const v=await status();console.log(JSON.stringify(v));if(v.connected)console.log(JSON.stringify(await fixture()));}
 else if(action==='shot')await shot(process.argv[4]);
 else throw Error('unknown inspection');
});
