'use strict';
// Isolated differential test. Only synthetic or explicitly supplied RGBA
// enters the matcher. No AE, panel transport, installer, project or network.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const crypto=require('node:crypto'),A=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const old=path.resolve(root,'../verification/rust-dove51-core/src');
const files={...Object.fromEntries(['common','simd','flow','roto_track'].map(m=>[m,path.join(old,m+'.rs')])),
 emblem:path.resolve(root,'heritage-core/src/emblem.rs')};
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const sourceHash=()=>Object.fromEntries(Object.entries(files).map(([k,f])=>[k,sha(fs.readFileSync(f))]));
function wrapper(){
 const modules=Object.entries(files).map(([m,f])=>'#[path='+JSON.stringify(f)+'] pub mod '+m+';').join('\n');
 return modules+String.raw`
fn process(buf:&[u8],w:usize,h:usize,x:f32,y:f32,pm:bool,legacy:bool)->[f32;12]{
 let (a,b)=buf.split_at(buf.len()/2);
 if legacy{
  let r=roto_track::match_object_anchors(a,b,w,h,Some([x,y]));
  [0.,r.anchor_a[0],r.anchor_a[1],r.anchor_b[0],r.anchor_b[1],r.dx_norm,r.dy_norm,r.scale,r.rotation_deg,r.confidence,r.confidence*2.-1.,0.]
 }else{emblem::match_anchors(a,b,w,h,[x,y],pm).unwrap_or([-1.;12])}
}
#[cfg(target_arch="wasm32")]
mod exposed {
 use std::cell::RefCell;
 thread_local! {static BUF:RefCell<(Vec<u8>,[f32;12])>=RefCell::new((vec![],[0.;12]));}
 #[no_mangle]
 pub extern "C" fn reserve(n:usize)->usize{
  if n>2048*2048*8{return 0;}
  BUF.with(|p|{let mut b=p.borrow_mut();b.0.resize(n,0);b.0.as_mut_ptr() as usize})
 }
 #[no_mangle]
 pub extern "C" fn solve(w:usize,h:usize,x:f32,y:f32,pm:bool,old:bool)->usize{
  BUF.with(|p|{let mut b=p.borrow_mut();b.1=super::process(&b.0,w,h,x,y,pm,old);b.1.as_ptr() as usize})
 }
}
#[cfg(not(target_arch="wasm32"))]
fn main()->std::io::Result<()>{
 use std::io::{Read,Write};
 let mut fi=std::io::stdin().lock();
 let mut fo=std::io::stdout().lock();
 let mut h=[0u8;24];
 while fi.read_exact(&mut h).is_ok() {
  let get=|i:usize|u32::from_le_bytes([h[i],h[i+1],h[i+2],h[i+3]]);
  let w=get(0) as usize;let height=get(4) as usize;
  if w>2048||height>2048{return Err(std::io::ErrorKind::InvalidInput.into())}
  let mut data=vec![0;w*height*8];fi.read_exact(&mut data)?;
  let out=process(&data,w,height,f32::from_bits(get(8)),f32::from_bits(get(12)),get(16)!=0,get(20)!=0);
  for x in out {fo.write_all(&x.to_le_bytes())?;}
 }
 Ok(())
}
`;
}
function compiled(fn){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'DoveEmblem-'));
 const src=path.join(tmp,'qa.rs'),wasm=path.join(tmp,'qa.wasm'),exe=path.join(tmp,process.platform==='win32'?'qa.exe':'qa');
 const cleanups=new Set([src,wasm,exe]);let compilation='';
 try{
  fs.writeFileSync(src,wrapper(),{flag:'wx'});
  const compile=(to,args)=>{
   const r=cp.spawnSync('rustc',['--edition','2021',src,'-o',to,'-C','opt-level=3',...args],{encoding:'utf8',cwd:tmp});
   A.equal(r.status,0,r.stderr||r.error?.message);compilation+=r.stderr;
  };
  compile(exe,[]);compile(wasm,['--target','wasm32-unknown-unknown','--crate-type=cdylib','-C','panic=abort']);
  const module=fs.readFileSync(wasm),api=new WebAssembly.Instance(new WebAssembly.Module(module),{}).exports;
  function match({rgba,w,h,anchor,pm},legacy=false){
   A.equal(rgba.length,w*h*8);const base=api.reserve(rgba.length);A.ok(base);
   new Uint8Array(api.memory.buffer,base,rgba.length).set(rgba);
   const ptr=api.solve(w,h,...anchor,Number(pm),Number(legacy));
   return Array.from(new Float32Array(api.memory.buffer,ptr,12));
  }
  function native(items,legacy=false){
   const input=[];
   for(const {rgba,w,h,anchor,pm} of items){
    A.equal(rgba.length,w*h*8);
    const e=Buffer.alloc(24);e.writeUInt32LE(w,0);e.writeUInt32LE(h,4);e.writeFloatLE(anchor[0],8);e.writeFloatLE(anchor[1],12);
    e.writeUInt32LE(Number(pm),16);e.writeUInt32LE(Number(legacy),20);
    input.push(e,rgba);
   }
   const r=cp.spawnSync(exe,[],{cwd:tmp,input:Buffer.concat(input),maxBuffer:4e6});
   A.equal(r.status,0,String(r.stderr||r.error));A.equal(r.stdout.length,48*items.length);
   return items.map((v,i)=>Array.from({length:12},(_,j)=>r.stdout.readFloatLE(i*48+j*4)));
  }
  return fn({match,native,artifacts:{wasm:sha(module),native:sha(fs.readFileSync(exe)),source:sourceHash(),compilation}});
 } finally {
  // This directory was created uniquely above. Do not remove anything
  // a different process might have placed here.
  for(const file of cleanups)if(fs.existsSync(file))fs.unlinkSync(file);
  if(!fs.readdirSync(tmp).length)fs.rmdirSync(tmp);
 }
}

function tests(){
 const base={w:214,h:120,anchor:[.384,.553],target:[.673,.397],angle:0,scale:1,alpha:1,pm:false};
 const cases=[
  ['identity',{target:base.anchor}],['move',{}],['clockwise',{angle:18.6,scale:1.09}],['counterclockwise',{angle:-15.3,scale:.89}],
  ['small',{angle:-24,scale:.55}],['large',{angle:28,scale:1.85,target:[.57,.49]}],
  ['portrait',{w:120,h:214,angle:13,scale:.78}],['computed-shot',{w:540,h:304,angle:7.35,scale:1.167}],
  ['portrait-full',{w:540,h:960,angle:-29,scale:1.39}],['brighter',{light:1.25,lift:11,angle:8,scale:1.15}],
  ['half-straight',{alpha:.5,angle:15,scale:.85}],['half-premultiplied',{alpha:.5,pm:true,angle:15,scale:.85}],
  ['alpha-noise',{cutout:true,angle:-8,scale:1.2}],['iso-luma',{color:true,angle:19,scale:.91}],
  ['flat-anchor',{flat:true,refuse:true}],['outside',{anchor:[.025,.42],refuse:true}],
  ['transparent-anchor',{alpha:0,refuse:true}],['b-hidden',{hide:true,refuse:true}],
  ['duplicate',{target:[.72,.50],twin:[.25,.5],refuse:true}],['rotation-unknown',{radial:true,refuse:true}],
  ['unrelated',{different:true,refuse:true}],['excess-angle',{angle:38,scale:1.15,refuse:true}],
  ['cropped',{target:[.99,.46],angle:4,refuse:true}]
 ];
 return cases.map(([name,fields])=>({name,...base,...fields}));
}
function render(t){
 const {w,h,anchor,target,angle,scale,alpha,pm}=t,rgba=Buffer.alloc(w*h*8);
 const radius=Math.min(w,h)*.16,cl=v=>Math.max(0,Math.min(255,Math.round(v)));
 for(let side=0,i=0;side<2;side++){
  const sc=side?scale:1,theta=side?angle*Math.PI/180:0,ux=Math.cos(theta)/radius/sc,uy=Math.sin(theta)/radius/sc;
  for(let j=0;j<h;j++)for(let k=0;k<w;k++,i+=4){
   const [ax,ay]=side?(t.twin&&k<w/2?t.twin:target):anchor;
   const dx=k+.5-ax*w,dy=j+.5-ay*h;
   const x=dx*ux+dy*uy,y=dy*ux-dx*uy,r=x*x+y*y;
   let v=43;
   if(r<1.12){
    v=109+31*Math.sin(x*8+y*3)+22*Math.cos(5*y-x*4)+32*Math.sin(x*4-y*6);
    if(x<.08&&x>-.51&&y<-.04&&y>-.48)v+=64;
    if((x-.41)**2+(y-.37)**2<.06)v=247;
    if((x+.25)**2+(y-.42)**2<.025)v=10;
    if(t.radial)v=120+80*Math.cos(8*Math.sqrt(r));
   }
   if(t.flat)v=103;
   if(side&&t.different)v=110+69*Math.sin(k*.45)*Math.cos(j*.8);
   if(side)v=(t.light||1)*v+(t.lift||0);
   const a=t.hide&&side||t.cutout&&r>.75?0:alpha;
   const gain=pm?a:1;
   if(!a){rgba[i]=(j*k+49*side)%256;rgba[i+1]=(k+3+40*side)%256;rgba[i+2]=(j+47*side)%256;}
   else{
    rgba[i]=cl(gain*v);
    rgba[i+1]=cl(gain*(t.color?150-v*.2126/.7152:v));
    rgba[i+2]=cl(gain*(t.color?100:v));
   }
   rgba[i+3]=cl(a*255);
  }
 }
 return {...t,rgba};
}
function errors(t,r){
 return [Math.hypot((r[3]-t.target[0])*t.w,(r[4]-t.target[1])*t.h),Math.abs(r[7]-t.scale),Math.abs(r[8]-t.angle)];
}
function summary(items){
 const numbers=a=>a.map(x=>+x.toFixed(3)).join(' ');
 for(const x of items)console.log(x.name,x.current[0],numbers(x.current.slice(9)),numbers(x.err),'old',numbers(x.oldError),x.currentMs.toFixed(1));
}
function audit(verify=false){
 return compiled(({match,native,artifacts})=>{
  const rows=[],all=tests().map(render);
  for(let off=0;off<all.length;off+=8){
   const group=all.slice(off,off+8);
   const nat=native(group),was=native(group,true);
   for(const [i,t] of group.entries()){
    let ts=performance.now();
    const current=match(t),currentMs=performance.now()-ts;
    ts=performance.now();
    const legacy=match(t,true),legacyMs=performance.now()-ts;
    const {rgba,...spec}=t;
    const maxDiff=(v,w)=>Math.max(...v.map((n,i)=>Math.abs(n-w[i])));
    const row={...spec,sha:sha(rgba),current,native:nat[i],legacy,oldNative:was[i],currentMs,legacyMs,
     diff:maxDiff(current,nat[i]),oldDiff:maxDiff(legacy,was[i]),err:errors(t,current),oldError:errors(t,legacy)};
    rows.push(row);
   }
  }
  if(verify)for(const r of rows){
   A.ok(r.current.every(Number.isFinite),r.name);
   A.ok(r.diff<.001,r.name+' wasm / native disagreement');
   if(r.refuse){
    A.ok(r.current[0]>0,r.name+' false positive');
    A.deepEqual(r.current.slice(3,5),r.current.slice(1,3));
    A.deepEqual(r.current.slice(5,10),[0,0,1,0,0]);
   }else{
    A.equal(r.current[0],0,r.name+' unexpectedly rejected');
    A.ok(r.err[0]<1.8&&r.err[1]<.045&&r.err[2]<2,r.name+' transform is inaccurate');
   }
  }
  return {artifacts,rows};
 });
}
module.exports={files,wrapper,compiled,tests,render,errors,audit,summary,sourceHash};
if(require.main===module){
 const out=audit(process.argv.includes('--verify'));summary(out.rows);
 if(process.argv.includes('--max'))console.log('max differences',Math.max(...out.rows.map(r=>r.diff)),Math.max(...out.rows.map(r=>r.oldDiff)));
}
