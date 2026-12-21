'use strict';
// Read-only gate profiler for the dedicated saved 47-layer test fixture.
// The operator must explicitly run it while no other script is connected.
const {fs,path,A,sha,child,write}=require('./legacy-plan.cjs');
const {journal,lock}=require('./legacy-proof.cjs');
const {mainFixture}=require('./legacy-keyframes-run.cjs'),{panelInfo}=require('./legacy-run.cjs');
const {locations}=require('./ownership-run.cjs');
function extract(file){
 const t=fs.readFileSync(file,'utf8'),a=t.indexOf('    function sourceWitness('),b=t.indexOf('    function sealSources(',a);
 A.ok(a>0&&b>a);
 const lines=t.split(/\r?\n/),helpers=['fnv','hex','fail'].map(n=>lines.find(s=>s.startsWith('    function '+n+'(')));
 A.ok(helpers.every(s=>s&&s.trim().endsWith('}')));
 const raw=helpers.join('\n')+'\n'+t.slice(a,b);
 // Instrumentation is local to this read, never written to the product.
 let code=raw;
 function inject(mark,extra){
  A.equal(code.split(mark).length,2,'diagnostic source changed '+mark);code=code.replace(mark,()=>mark+'\n'+extra);
 }
 inject('function prop(p, comp, root) {',[
  "if(p){lastMatch=String(p.matchName);lastRoot=root;props++;",
  "if(root==='ADBE Layer Styles' && p.numProperties){",
  "var styleKey=[lastMatch,p.numProperties,field(p,'canSetEnabled'),field(p,'enabled'),field(p,'isModified'),field(p,'active')].join('|');",
  "styles[styleKey]=(styles[styleKey]||0)+1;}}"
 ].join('\n'));
 inject('function layer(l) {',"if(l){lastLayer=l.id;lastRoot='';lastMatch='';}");
 inject('function item(src, top) {',"if(src)lastItem=src.id;");
 inject('catch (badSource) {',"fault={root:lastRoot,match:lastMatch,layer:lastLayer,item:lastItem,line:badSource.line||0,code:badSource.number||0};");
 const profile=code.indexOf("for(j=0;j<groups.length;j++)prop(l.property(groups[j]),comp,groups[j]);")>=0;
 if(profile){
  inject(code.includes('function sourceWitness(c, spec, headersOnly) {')?'function sourceWitness(c, spec, headersOnly) {':'function sourceWitness(c, spec) {',[
   "function tally(a,b,d){var e=a[b]||(a[b]=[0,0]);e[0]++;e[1]+=d;}",
   "function opaqueKind(k){var n=opaqueKinds[k]||0;opaqueKinds[k]=n+1;return true;}",
   "function groupTime(l,comp,key){var t=new Date().getTime(),n=props;prop(l.property(key),comp,key);var diff=new Date().getTime()-t;",
   "if(props>n){var v=groupsCost[key]||(groupsCost[key]=[0,0,0]);v[0]++;v[1]+=props-n;v[2]+=diff;}}"
  ].join('\n'));
  code=code.replace("for(j=0;j<groups.length;j++)prop(l.property(groups[j]),comp,groups[j]);",
    "for(j=0;j<groups.length;j++)groupTime(l,comp,groups[j]);");
  inject("visited['$'+l.id]=1;", "layerList.push([l.containingComp.id,l.id,l.source?l.source.id:null,l.inPoint,l.outPoint,l.startTime,l.stretch,!!l.timeRemapEnabled,!!l.enabled]);");
  code=code.replace("opaque = true;","opaque = opaqueKind('value');")
   .replace(") opaque=true;",") opaque=opaqueKind('dynamic');")
   .replace(") opaque=true;",") opaque=opaqueKind('custom');");
  code=code.replace("var s=codec.stringify(rows);rows=[];","var at=new Date().getTime(),s=codec.stringify(rows);io.encode=new Date().getTime()-at;io.rows=rows.length;rows=[];")
   .replace("return String(s.length)+'/'+hex(fnv(s));","var t=new Date().getTime(),r=String(s.length)+'/'+hex(fnv(s));io.fn=new Date().getTime()-t;return r;");
 }
 return {code,sha:sha(raw),host:sha(t)};
}
function script(x,observed){
 A.ok(Number.isInteger(x.frame)&&x.frame>=6&&x.frame<=1010);A.match(x.content,/^[a-f0-9]{8}$/);
 const init="var codec=g.DoveJSON,x="+JSON.stringify(x)+",lastMatch='',lastRoot='',lastLayer=0,lastItem=0,props=0,fault=null,groupsCost={},layerList=[],io={},opaqueKinds={},styles={};";
 const checks="if(p.dirty||p.renderQueue.rendering||p.activeItem.id!==2||c.numLayers!==47||g.DoveContent!==x.content||g.DoveSession!==x.session||g.DoveRustHost.epoch()!==x.epoch)throw Error('wrong fixture or busy');";
 const call="var t=new Date().getTime(),s=null,why='';try{s=sourceWitness(c,{start:(x.frame-6)*fd,end:(x.frame+5)*fd,a:null,b:null,cutoff:1,skip:[]});}catch(e){why=String(e.code||'read error');}var elapsed=new Date().getTime()-t;if(s){var stamp=String(s.stamp);s={stamp:/^[0-9]+\\/[0-9a-f]{8}$/i.test(stamp)?stamp:String(stamp.length)+'/'+hex(fnv(stamp)),opaque:!!s.opaque,count:s.count};}return {ms:elapsed,frame:x.frame,props:props,witness:s,fault:fault,error:why,revision:p.revision,epoch:g.DoveRustHost.epoch()};";
 return (init+checks+observed.code+'\n'+call.replace('props:props,','props:props,layers:layerList,groups:groupsCost,io:io,opaque:opaqueKinds,styles:styles,')).replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
async function run(n,label,frame){
 const loc=locations(n,label,true);A.ok(!fs.readdirSync(loc.local).length&&!fs.readdirSync(loc.proof).length,'换一个新的读取标签');
 const log=journal(loc.local),release=lock(loc.local);
 try{
  const s=await n.js('('+panelInfo.toString()+')()');
  A.ok(s.connected&&!s.busy&&!s.locked&&!s.uncertain&&!s.editing&&!s.pending.length&&s.rust.alive);
  A.equal(s.rust.content,n.cfg.content);
  const before=await mainFixture(n);A.equal(before.dirty,false);A.equal(before.session,s.session);
  const f=extract(path.join(n.cfg.extension,'jsx','host.jsx'));
  const code=script({content:n.cfg.content,epoch:before.epoch,session:s.session,frame},f);
  write(child(loc.proof,'plan.json'),{before,source:f.sha,host:f.host,script:sha(code),frame});
  const v=await log.send('source-read',{epoch:before.epoch,frame,input:sha(code)},async()=>({ok:true,data:await n.probe(code,{quiet:true})}));
  const after=await mainFixture(n);A.deepEqual(after,before);
  const summary={run:n.cfg.run,content:n.cfg.content,readOnly:true,data:v.data,after};
  write(child(loc.proof,'source-read.json'),summary);console.log(JSON.stringify(v.data));
  if(v.data.error||v.data.fault)process.exitCode=2;
 }finally{release()}
}
module.exports={extract,script,run};
if(require.main===module){
 const [id,label,frame]=process.argv.slice(2);A.match(id,/^ae\d+$/);A.match(label,/^[a-z0-9_-]{1,24}$/);A.match(frame,/^[0-9]{1,4}$/);
 A.equal(process.env.DOVE_WRITE_LOCAL,'1');const n=require('./native-lib.cjs');n.main(()=>run(n,label,Number(frame)));
}
