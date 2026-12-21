'use strict';
// Round-trip AE's own raw captures only. Never alter a source item from the main fixture.
// One root operation per ticket. The disposable project is owned by this run.
process.env.DOVE_WRITE_LOCAL='1';
const n=require('./controls.cjs');
const {fs,id,cfg,out,path:p,js,host,wait,main,assert:a,until}=n;
const {source}=require('./legacy-bpc-host.cjs'),{mainFixture}=require('./legacy-keyframes-run.cjs');
const crypto=require('node:crypto'),png=require('../Dove/js/png.js');
const [tag,action='status']=process.argv.slice(3);
a.match(tag,/^x[a-z0-9-]{1,15}$/);a.equal(p.resolve(out,'fixture.aep'),cfg.fixture);
const home=p.join(cfg.proof,'alpha-route',cfg.content,tag),trial=p.join(out,'alpha-route-'+cfg.content+'-'+tag+'.aep');
const env={content:cfg.content,main:cfg.fixture,trial,proof:home,target:null};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const save=(k,value)=>fs.writeFileSync(p.join(home,k+'.json'),JSON.stringify(value,null,1),{flag:'wx'});
const load=k=>JSON.parse(fs.readFileSync(p.join(home,k+'.json')));
const row=(img,x,y)=>Array.from(img.data.slice((y*384+x)*4,(y*384+x)*4+4));
async function getFrame(file){
 const at=Date.now();
 do{
  try{
   const s=fs.lstatSync(file);a.ok(s.isFile()&&s.nlink===1&&s.size<1048576);
   const b=fs.readFileSync(file);
   if(b.length===s.size&&b.length>80&&png.complete(b)){
    const img=png.decode(b);a.equal(img.width,384);a.equal(img.height,192);a.equal(img.channels,4);
    return {img,file,sha:hash(b),bytes:b.length};
   }
  }catch(e){if(!['ENOENT','EACCES','EBUSY'].includes(e.code))throw e;}
  await wait(31);
 }while(Date.now()-at<60000);
 throw Error('check output only');
}
function compare(ref,obs){
 const b=ref.img,t=obs.img;a.equal(t.depth,b.depth);a.equal(t.data.length,b.data.length);
 let sum=0,max=0,count=0,alpha=0,maxA=0,nonzero=0;
 const M=b.depth===16?65535:255;
 for(let i=0;i<b.data.length;i+=4){
  const da=Math.abs(b.data[i+3]-t.data[i+3]);if(da)alpha++;maxA=Math.max(maxA,da);
  for(let j=0;j<3;j++){
   let d=Math.abs(b.data[i+j]-t.data[i+j]);
   if(d>0)nonzero++;sum+=d;max=Math.max(max,d);count++;
  }
 }
 return {depth:b.depth,MAE:sum/count,MAE8:sum/count*255/M,max,nonzero,alpha,maxA,swatches:[95,144,240,336].map(x=>[x,row(b,x,96),row(t,x,96)])};
}
function readback(x){
 var g=$.global.__DoveBuilds['com.local.dove.rust/3.4.0'],J=g.DoveJSON,p=app.project,c,io,f,item,layer,file,result;
 function check(v,why){if(!v)throw Error(why);}
 try{
  check(g.DoveSession===x.session&&g.DoveContent===x.content&&g.DoveRustHost.epoch()===x.epoch,'engine or epoch');
  check(p&&p.file&&p.file.fsName===new File(x.trial).fsName&&!p.renderQueue.rendering,'outside alpha project');
  check(p.activeItem&&p.activeItem.id===x.ids.shot&&p.activeItem.comment===x.tag+' shot'&&p.bitsPerChannel===x.beforeBits,'unrecognized input');
  f=new File(x.input);file=new File(x.output);
  check(!file.exists&&file.parent.fsName===new Folder(x.proof).fsName&&f.parent.fsName===file.parent.fsName&&f.exists&&f.length===x.size,'unsafe files');
  check(/^b(8|16|32)-(half|opaque|edge)-raw\.png$/.test(f.name)&&/^[a-z0-9-]+\.png$/.test(file.name),'unsafe names');
  io=new ImportOptions(f);io.sequence=false;
  app.beginSuppressDialogs();
  try{item=p.importFile(io);}finally{app.endSuppressDialogs(false);}
  check(item&&item instanceof FootageItem&&item.width===384&&item.height===192&&item.mainSource.isStill,'wrong dimensions or not a still');
  var src=item.mainSource;
  result={id:item.id,initialMode:String(src.alphaMode),hasAlpha:src.hasAlpha,space:String(p.workingSpace),linear:p.linearizeWorkingSpace};
  if(x.variant==='capture'){
   g.DoveCapture.interpretNew(item,'black-v1');check(src.alphaMode===AlphaMode.PREMULTIPLIED,'capture interpretation');
  }else if(x.variant==='black'){
   src.alphaMode=AlphaMode.PREMULTIPLIED;src.premulColor=[0,0,0];
   check(src.alphaMode===AlphaMode.PREMULTIPLIED&&src.premulColor[0]===0&&src.premulColor[1]===0&&src.premulColor[2]===0,'premultiplication setting');
  }else if(x.variant==='straight'){src.alphaMode=AlphaMode.STRAIGHT;check(src.alphaMode===AlphaMode.STRAIGHT,'straight mode');}
  else throw Error('unrecognized test');
  result.readMode=String(src.alphaMode);
  c=p.items.addComp(x.tag+' test '+item.id,384,192,1,36/30,30);c.resolutionFactor=[1,1];c.comment=x.tag+' copy';
  layer=c.layers.add(item);g.DoveCapture.gain(layer,p.bitsPerChannel===32?10:1);
  c.saveFrameToPng(18/30,file);result.out=file.fsName;result.comp=c.id;
  return J.stringify({ok:true,data:result});
 }catch(e){return J.stringify({ok:false,error:String(e)+' line '+e.line});}
}
async function status(){const r=JSON.parse(await host(source({...env,op:'status'})));a.ok(r.ok,r.error);return r.data;}
function logCode(code){return code.replace(/[^\x20-\x7e\n\r\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));}
async function send(label,op,params){
 const q={...env,op,...params};
 save(label+'.intent',{at:new Date(),q});
 let code=op==='reimport'?logCode('('+readback.toString()+')('+JSON.stringify(q)+')'):source(q);
 if(tag!=='x1'&&op==='create'){
  // Move the edges from black into grey and over-white to expose repeated alpha.
  const base=code;
  code=code.replace('[[48,-H],[W-48,-H],[W-48,H*2],[48,H*2]]','[[144,-H],[W-144,-H],[W-144,H*2],[144,H*2]]');
  a.notEqual(code,base);
 }
 const r=JSON.parse(await host(code));save(label+'.receipt',{at:new Date(),r});a.ok(r.ok,r.error);return r.data;
}
async function quiet(){
 await until('!DoveStudioState().busy&&!DoveStudioState().locked&&!DoveStudioState().editing&&!DoveStudioState().uncertain&&!DoveTransport.unsettled().length&&!DoveTransport.observationPending()&&!DoveRust.details().pending',30000);
 const v=await js('({id:DoveStudioState().compId,session:DoveStudioState().session,content:DoveRust.details().content})');a.equal(v.content,cfg.content);return v;
}
async function restore(){
 const {original}=load('plan');const z=await status();a.equal(z.file,trial);a.equal(z.epoch,env.epoch);a.ok(!z.rendering);a.equal(z.id,env.ids.shot);
 a.equal(hash(fs.readFileSync(cfg.fixture)),original.sha);a.ok(!fs.lstatSync(trial).isSymbolicLink());await quiet();
 const r=await send('restore','restore',{original});a.equal(r.file,cfg.fixture);a.ok(!r.dirty);
 await until('DoveStudioState().compId===2&&!DoveStudioState().busy',35000);
 const after=await mainFixture(n);for(const key of ['layers','sha','count','selection','resolution','time','dirty'])a.deepEqual(after[key],original[key]);
 save('restored',after);console.log('restored',after.count,after.dirty,after.sha);
}
main(async()=>{
 if(action==='status'){console.log(await status());return}
 if(action==='restore'){
  Object.assign(env,load('owned'));a.equal(env.trial,trial);a.equal(env.main,cfg.fixture);a.equal(env.content,cfg.content);
  for(const f of fs.readdirSync(home).filter(s=>s.endsWith('.intent.json')))a.ok(fs.existsSync(p.join(home,f.replace('.intent.','.receipt.'))));
  return restore();
 }
 a.equal(action,'run');a.ok(!fs.existsSync(home)&&!fs.existsSync(trial));
 const panel=await quiet(),original=await mainFixture(n);a.ok(!original.dirty);a.equal(panel.id,2);a.equal(panel.session,original.session);
 Object.assign(env,{tag:'Dove Alpha '+crypto.randomBytes(6).toString('hex'),session:original.session,epoch:original.epoch});
 fs.mkdirSync(home,{recursive:true});save('plan',{id,at:new Date(),original,env,qa:hash(fs.readFileSync(__filename))});
 const item=await send('start','create',{bits:8});a.equal(item.doc.file,trial);a.ok(!item.doc.dirty);
 Object.assign(env,{ids:item.ids,epoch:item.doc.epoch,beforeBits:8});save('owned',env);
 const rows=[];
 for(const bits of [8,16,32]){
  if(env.beforeBits!==bits){
   const v=await send('select-'+bits,'depth',{bits});a.equal(v.bpc,bits);env.beforeBits=bits;
  }
  for(const mode of ['half','edge','opaque']){
   const key='b'+bits+'-'+mode, input=p.join(home,key+'-raw.png');
   await send(key+'-raw','frame',{output:input,frame:18,mode});const base=await getFrame(input);
   for(const variant of ['straight',/^x[12]$/.test(tag)?'black':'capture']){
    const label=key+'-'+variant,output=p.join(home,label+'.png');
    const doc=await send(label,'reimport',{variant,input,size:base.bytes,output});a.equal(doc.out,output);
    const img=await getFrame(output);
    const v={bits,mode,variant,doc,raw:base.sha,render:img.sha,delta:compare(base,img)};
    rows.push(v);save(label+'.check',v);if(variant==='capture'){a.equal(v.delta.alpha,0);a.ok(v.delta.max<=((mode==='edge'&&bits>8)?2:0));}
    console.log(label,v.delta.MAE8.toFixed(5),'a',v.delta.alpha,'max',v.delta.max);
   }
  }
 }
 a.equal(rows.length,18);save('results',rows);await restore();
});
