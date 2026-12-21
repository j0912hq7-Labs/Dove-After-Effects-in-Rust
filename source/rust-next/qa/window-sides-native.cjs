'use strict';
const a=require('node:assert/strict'),png=require('../Dove/js/png.js'),crypto=require('node:crypto');
function alpha(file,record){
 const data=require('node:fs').readFileSync(file);
 a.equal(crypto.createHash('sha256').update(data).digest('hex'),record.sha);
 const pic=png.decode(data);
 a.deepEqual([pic.depth,pic.channels,pic.width,pic.height],[8,4,2160,3840]);
 const d=pic.data;
 let count=0,lo=255,maxDepth=-1,total=0,at=null,black=0;
 const histogram=Array(11).fill(0),sides=[0,0,0,0];
 for(let k=3;k<d.length;k+=4){
  if(d[k]===255)continue;
  const x=(k>>>2)%2160,y=(k>>>2)/2160|0,dist=Math.min(x,2159-x,y,3839-y);
  count++;total+=255-d[k];if(d[k]<lo){lo=d[k];at=[x,y];}
  maxDepth=Math.max(maxDepth,dist);histogram[Math.min(10,dist)]++;
  sides[dist===x?0:dist===y?1:dist===2159-x?2:3]++;
  if(d[k-3]+d[k-2]+d[k-1]===0)black++;
 }
 return {count,lo,maxDepth,total,at,histogram,sides,black,frame:record.frame,sha:record.sha};
}
function windowClock(p,g,c,id,measure){
 var host=null,i,j,v,t,m,k,ctl,list=[],vals=[],items=[],errors=[],r,n,fd=c.frameDuration,fx;
 for(i=1;i<=c.numLayers;i++)if(c.layer(i).id===id)host=c.layer(i);
 if(!host)return {problem:'missing'};
 m=g.DoveBridge.metadata(host);k=g.DoveLive.comps(m);ctl=k.out.layer('Dove Control');fx=ctl.property('ADBE Effect Parade');
 list=[fx.property('M').property(1),fx.property('E').property(1),g.DoveBridge.tools.opacity(k.out.layer('A · 定格')),
       g.DoveBridge.tools.opacity(k.out.layer('B · 开窗')),g.DoveBridge.tools.opacity(k.out.layer('Dove · 实时'))];
 if(measure){
   var a=k.out.layer('A · 定格'),b=k.out.layer('B · 开窗');
   var scale=g.DoveBridge.tools.named(b,'Dove 开窗'),push=g.DoveBridge.tools.named(a,'Dove 穿越');
   list.push(scale.property('ADBE Geometry2-0003'));list.push(scale.property('ADBE Geometry2-0002'));
   list.push(push.property('ADBE Geometry2-0003'));
 }
 for(i=0;i<list.length;i++)items.push({name:list[i].name,expr:list[i].expression,on:!!list[i].expressionEnabled});
 for(j=0;j<=44;j++){
   t=m.window[0]+fd*j/4;r=[55+j/4];
   for(n=0;n<list.length;n++){v=list[n].valueAtTime(t,false);r.push(v);if(list[n].expressionError)errors.push([j,n,list[n].expressionError]);}
   vals.push(r);
 }
 return {id:id,v:m.stackWindow||0,pair:m.stackSingle||0,coverage:m.stackCoverage||0,shared:m.sharedAperture||0,clock:!!m.rustProgram,cut:m.cut/fd,master:m.params.master,vals:vals,items:items,errors:errors};
}
function validateClock(r,flag){
 flag(r.v===2&&r.coverage===1&&r.pair===1&&r.shared===1&&r.clock&&Math.abs(r.cut-61)<.0001,'aperture-version',r.id);
 flag(!r.errors.length&&r.items.slice(1).every(v=>v.on),'aperture-compile',r.errors);
 const bad=[];
 for(const [f,m,e,outer,inner,live] of r.vals){
  const active=m>0?100:0;
  const expect=[active,f<61?Math.max(0,Math.min(m,100)):active,f<61?active:0];
  if(!(e>=-.0002&&e<=1.0002)||[outer,inner,live].some((v,i)=>Math.abs(v-expect[i])>.0002))bad.push({f,m,e,outer,inner,live,expect});
 }
 flag(bad.length===0,'aperture-mix',bad.slice(0,5));
}
async function run(h){
 const {C,origin,context,inspect,photos,apply,tune,remove,flag,write,idle,events,issues,source,at,comparePhotos}=h;
 const more=/^wa(?:0[4-9]|[1-9][0-9])$/.test(process.argv[3]);
 const {click,js,signature,wait,literal,cfg,path,val,probe}=C,frames=more?[59,60,61,62,63,64,65]:[61,62,63],rows={};
 const proofFilm=/^wa(0[5-9]|[1-9]\d)$/.test(process.argv[3]);
 let full=null;
 async function clock(key){
  const measure=proofFilm&&(/^(open|restored|zero|gain-[0-9]+)$/.test(key));
  const r=await probe('return ('+windowClock.toString()+')(p,g,c,'+id+','+measure+');',{quiet:true});
  write(key+'-clock',r);validateClock(r,flag);
  if(measure){
    if(key==='open')full=r;
    const bad=[],base=full.vals,peak=r.master/100;
    for(let i=0;i<base.length;i++){
      const b=base[i],t=r.vals[i];const z=Math.min(1,Math.max(0,t[1]/100,peak))**2;
      const gap=(v,f,neutral)=>Math.abs((v-neutral)-(f-neutral)*z);
      const errors=[Math.abs(b[2]-t[2]),gap(t[6],b[6],100),gap(t[7][0],b[7][0],1080),gap(t[7][1],b[7][1],1920),gap(t[8],b[8],100)];
      if(!errors.every(v=>v<.00045))bad.push([t[0],errors]);
    }
    flag(!bad.length,'aperture-geometry',bad.slice(0,4));
  }
 }
 async function expand(key){
  const sel=val(key);
  const toggle=await js('(()=>{const x=document.querySelector('+literal(sel)+');if(!x||x.disabled)throw Error("missing "+'+literal(sel)+');let g=x.closest(".group"),b=g&&g.querySelector(".studio-disclosure");if(!b||b.getAttribute("aria-expanded")!=="false")return false;b.dataset.qaBorder="group";return true;})()');
  if(!toggle)return;
  try{await click('#groups [data-qa-border="group"]');}
  finally{await js('(()=>{const e=document.querySelector("[data-qa-border]");if(e)e.removeAttribute("data-qa-border");return true})()');}
  await wait(190);
 }
 let id=null;
 async function capture(key){
  const {state}=await context(key+'-receipt',id);
  const wide=more&&(/^(base|first|open|no-winzoom|clean|restored|zero|gain-[0-9]+)$/.test(key));
  const picks=more&&!wide?[61,62,63]:frames;
  if(wide&&state.layers[0]?.preset==='pip')await clock(key);
  const audit=await photos(key,picks);
  const list=picks.map(f=>{
   const q=audit[f];a.match(q.key,/^sq-[a-z0-9-]+$/);
   return alpha(path.join(cfg.proof,'images',cfg.content,q.key+'.png'),q);
  });
  rows[key]={list,params:state.layers[0]?.params};
  console.log(key,list.map(q=>q.count).join(','),list.map(q=>q.maxDepth).join(','));
  write(key+'-alpha',rows[key]);return audit;
 }
 const base=await capture('base');
 const first=await apply('g1','flash');id=first.target.id;
 const lower=id;
 await tune('intensity',lower,'flash',17);
 const ref=await capture('first');
 a.ok(rows.first.list.every(v=>!v.count));
 const second=await apply('g2','pip');id=second.target.id;
 const start=await capture('open'),b=rows.open.params;
 a.ok(second.target.raw&&b.master===100&&b.reveal===1);
 if(proofFilm){
   const extra=Array.from({length:37},(_,i)=>43+i).filter(n=>n<59||n>65);
   const pictures=await photos('film',extra);
   const full={...pictures,...start};
   a.equal(Object.keys(full).length,37);write('fullfilm',full);
 }
 const keys=['lensCA','bloom','rgb','blur','wriggle','flow','winZoom'];
 a.ok(keys.every(k=>b[k]>0));
 for(const k of keys){
  await idle();await expand(k);await tune('off-'+k.toLowerCase(),id,k,0);
  await capture('no-'+k.toLowerCase());
 }
 // Re-enable one component at a time without retargeting the footage.
 for(const k of keys.slice().reverse()){
  await idle();await expand(k);await tune('back-'+k.toLowerCase(),id,k,b[k]);
  if(['winZoom','blur','rgb','bloom'].includes(k))await capture('with-'+k.toLowerCase());
 }
 const again=await capture('restored');comparePhotos('restored',again,start,true);
 a.deepEqual(rows.restored.params,b);
 if(more)for(const value of [99,75,50,25,5,1]){
   await tune('amp-'+value,id,'master',value);await capture('gain-'+value);
 }
 await tune('zero',id,'master',0);comparePhotos('zero',await capture('zero'),ref,true);
 await remove('remove-top',id);id=lower;
 await remove('remove-base',id);id=null;
 comparePhotos('clean',await capture('clean'),base,true);
 const last=await inspect();a.equal(last.count,47);a.equal(last.items,origin.items);
 a.equal(await signature(),source);
 if(more)for(const [key,r] of Object.entries(rows))flag(r.list.every(t=>!t.count),'aperture-alpha',key);
 write('complete',{at:at(),events,issues,last,rows});console.log('edge complete',issues.length);
 if(issues.length)process.exitCode=2;
}
module.exports={run,alpha};
