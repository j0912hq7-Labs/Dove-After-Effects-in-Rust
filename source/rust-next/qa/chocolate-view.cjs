'use strict';
// Pure Node geometry/behavior replay. Extract only the panel's filmstrip
// routines into an isolated VM. No browser, CEP, project, path-bearing API or
// network service is started. The fake 2D surface verifies draw rectangles
// and shows no pixels. It cannot measure playback speed or monitor scaling.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict'),vm=require('node:vm');
const d=require('./studio-assets.cjs'),imp=require('./studio-import.cjs');
const {layout}=require('./studio-pixels.cjs'),{crop}=require('./studio-evaluate.cjs');
const reader=require('../Dove/js/card-reader.cjs'),png=require('../Dove/js/png.js');
const [width,height]=layout.cell;
function player(cards,load){
 a(d.chocolate);
 const source=fs.readFileSync(path.join(__dirname,'../Dove/js/studio.js'),'utf8');
 const start=source.indexOf('var motion = null, waitingSheets = []'),end=source.indexOf('function discardSheets()',start);
 a(start>=0&&end>start,'filmstrip block changed');
 const region=source.slice(start,end);a(!/evalScript|fetch\(/.test(region));
 const assets=new Map(cards.map(c=>[c.id,c]));a.equal(assets.size,cards.length);
 let tick=null,quiet=false,open=0,peak=0,draws=[],reads=0,decodes=0,error=null;
 const check=fn=>{try{return fn();}catch(e){error=e;throw e;}};
 const node=(tag,name,text)=>({tag,name,text,dataset:{},remove(){},getContext(type){
  a.equal(type,'2d');
  return {drawImage(pic,x,y,w,h,tx,ty,dw,dh){check(()=>{
   a(!pic.closed);a.deepEqual([w,h,tx,ty,dw,dh],[width,height,0,0,width,height]);
   const ox=x+pic.x,oy=y+pic.y;
   a.equal(ox%width,0);a.equal(oy%height,0);
   a(x>=0&&x+w<=pic.width&&y>=0&&y+h<=pic.height,'crop outside bitmap');
   const frame=layout.columns*oy/height+ox/width;
   a(Number.isInteger(frame)&&frame>=0&&frame<12);
   draws.push({frame,cell:d.sha(crop(pic.native,frame)),single:pic.width===width});
  });}};
 }});
 const w={Blob,requestAnimationFrame(cb){a.equal(tick,null);tick=cb;return 1;},cancelAnimationFrame(){tick=null;},
  DoveTransport:{root:()=>'/offline'},
  cep_node:{require(name){
   a.equal(name,'/offline/js/card-reader.cjs');
   return {async read(id,digest){
    const c=assets.get(id);a(c&&reader.valid(id));a.equal(c.sha256,digest);reads++;
    return reader.checked(load(c),digest);
   }};
  }},
  async createImageBitmap(blob,...args){
   const bytes=Buffer.from(await blob.arrayBuffer());decodes++;
   return check(()=>{
    const native=png.decode(bytes);a.deepEqual([native.width,native.height],[layout.width,layout.height]);
    const [x,y,cw,ch]=args.length?args:[0,0,native.width,native.height];
    if(args.length){a.equal(args.length,4);a.equal(cw,width);a.equal(ch,height);}
    a(x>=0&&y>=0&&x+cw<=native.width&&y+ch<=native.height);
    open++;peak=Math.max(peak,open);
    return {native,x,y,width:cw,height:ch,closed:false,close(){a(!this.closed,'bitmap double close');this.closed=true;open--;}};
   });
  }};
 const ctx=vm.createContext({window:w,w,attr(){},hovering:null,node,performance:{now:()=>0},
  doc:{hidden:false},quiet:()=>quiet,page:()=>'library',library:{}});
 vm.runInContext(imp.scriptFor(cards).toString('utf8')+'\n'+region,ctx,{timeout:1000});
 function attach(c){
  const classes=new Set(),card={title:c.name,isConnected:true,dataset:{},insertBefore(){},
   querySelector(){return {appendChild(){}};},classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)}};
  const progress=new Map(),caption={classList:card.classList,style:{setProperty:(k,v)=>progress.set(k,v),removeProperty:k=>progress.delete(k)}};
  const v={card,preset:{id:c.id,name:c.name},wrap:{isConnected:true,hidden:false},classes,caption,progress};
  ctx.attachSheet(v);return v;
 }
 async function settle(){
  for(let i=0;i<300&&(ctx.decoding||ctx.waitingSheets.length);i++)await new Promise(resolve=>setImmediate(resolve));
  if(error)throw error;
  a.equal(ctx.decoding,0);a.equal(ctx.waitingSheets.length,0);
 }
 async function replay(c){
  let v=attach(c);a(v.sheet,c.id+' index rejected');
  const poster=(c.cover??(c.peak-c.first));
  const seen=[];
  function expect(frame,single){
   const sample=draws.at(-1);
   a(sample,c.id+' did not draw a frame');
   a.deepEqual(sample,{frame,cell:c.frames[frame].cell,single},c.id+' wrong frame '+frame);
   a.equal(+v.art.dataset.frame,frame);seen.push(frame);
  }
  draws=[];v.near=true;ctx.hovering=null;ctx.loadSheet(v,false);await settle();
  a(v.classes.has('has-sheet'),c.id+' did not display a verified sheet');
  a.equal(v.card.dataset.example,'AE 样片');a.equal(!!v.alphaBadge,c.background==='checker');
  if(v.alphaBadge)a.equal(v.alphaBadge.text,'透明背景');
  expect(poster,true);a.equal(open,0);
  ctx.hovering=v;ctx.loadSheet(v,true);await settle();a.equal(open,1);
  for(let k=0;k<=12;k++){
   a.equal(typeof tick,'function');
   const render=tick;tick=null;render((k+.03)*1000/30);
   expect(k%12,false);
   a(v.classes.has('is-playing'));a.equal(+v.progress.get('--play'),(k%12+1)/12);
  }
  ctx.stopMotion();expect(poster,false);a.equal(tick,null);a.equal(open,0);
  a(!v.classes.has('is-playing'));a(!v.progress.has('--play'));
  ctx.retireSheet(v);a(!v.art&&!v.classes.has('has-sheet'));a.equal(v.card.dataset.example,'示意');
  quiet=true;
  try{
   v=attach(c);ctx.hovering=v;ctx.loadSheet(v,true);await settle();expect(poster,true);
   a.equal(open,0);a.equal(tick,null);ctx.retireSheet(v);
  }finally{quiet=false;ctx.hovering=null;}
  return {id:c.id,cover:poster,seen};
 }
 return {ctx,attach,settle,replay,stats:()=>({reads,decodes,peak,open}),source:d.sha(source)};
}
async function release(tag){
 a(d.chocolate);a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);
 const root=d.child(d.reviewRoot,['atlas-review','imports','ae501',tag]);
 const trace=d.read(path.join(root,'trace.json'));imp.protectReview(trace);
 a.equal(d.sha(imp.scriptFor(trace.cards)),trace.script);
 const media=d.child(root,['review','img','studio']);
 const engine=player(trace.cards,c=>{
  a.equal(c.file,'img/studio/'+c.id+'.png');a(reader.valid(c.id));
  const file=path.join(media,c.id+'.png');d.regular(file);return fs.readFileSync(file);
 });
 const results=[];
 for(const c of trace.cards)results.push(await engine.replay(c));
 const {checks,keep}=require('./chocolate-audit.cjs');
 const home=checks('geometry',tag+'-'+trace.script.slice(0,10)+'-'+engine.source.slice(0,10));
 const report={schema:'dove-chocolate-vm-v1',panel:engine.source,script:trace.script,
  tool:d.sha(fs.readFileSync(__filename)),source:d.inputDigest,results,...engine.stats()};
 return {home,seal:keep(home,'regions.json',Buffer.from(JSON.stringify(report,null,2)+'\n')),cards:results.length,...engine.stats()};
}
module.exports={player,release};
if(require.main===module){
 a.equal(process.argv.length,3);release(process.argv[2]).then(console.log,e=>{console.error(e.stack);process.exitCode=1;});
}
