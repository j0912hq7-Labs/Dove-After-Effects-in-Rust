'use strict';
const n=require('./controls.cjs');
const {fs,id,cfg,path,out,js,ready,details,info,main,assert,probe,literal,signature}=n;
const engine=require('../Dove/js/rust-kernel.cjs').open();
const [file]=process.argv.slice(3),rec=JSON.parse(fs.readFileSync(file));
const folder=path.join(cfg.proof,'history',cfg.content),save=path.join(folder,'clock-from-ae.json');
const stamp=()=>new Date().toISOString();
main(async()=>{
 const h=await ready(),r=await details();assert.equal(h.instances.length,1);assert.equal(r.live.preset,'pip');
 assert.equal(r.live.params.master,100);assert(!fs.existsSync(save));assert.equal(r.frame,61);
 const worker=await js('DoveRust.details().sha');assert.equal(worker,engine.sha);
 const layer=r.live.id,valid=await signature();
 const before='var co=null;if(g.DoveContent!=='+literal(cfg.content)+'||!p.activeItem||p.activeItem.id!==2||c.numLayers!==48)throw Error("context");for(i=1;i<=c.numLayers;i++){l=c.layer(i);if(l.id==='+layer+'){m=g.DoveBridge.metadata(l);if(m.uid!=='+literal(r.live.uid)+'||m.params.master!==100||!g.DoveClock.accept(m.rustProgram,m.window[0],m.cut,m.window[1],fd))throw Error("expected clock");co=l.source;break;}}if(!co)throw Error("no shot");var a=co.layer("Dove Run A"),b=co.layer("Dove Run B"),pa=a.property("ADBE Time Remapping"),pb=b.property("ADBE Time Remapping");if(!pa.expressionEnabled||!pb.expressionEnabled||pa.expressionError||pb.expressionError)throw Error("expression");';
 const meta=await probe(before+'return {uid:m.uid,dt:fd,window:m.window,cut:m.cut,aId:m.aId,bId:m.bId,sourceA:a.source.id,sourceB:b.source.id,program:m.rustProgram,expression:[pa.expression,pb.expression]};');
 const rows=rec.input.map(line=>{const [mode,...v]=line.split(' '),[dt,start,cut,end,time,current,peak]=v.map(Number);assert(Math.abs(meta.dt-dt)<1e-10);return engine.call({op:'clock',mode,dt,start,cut,end,time,current,peak});});
 const result={id,layer,content:cfg.content,worker,utc:stamp(),before:h,meta,valid,remaps:[]};
 for(let i=0;i<rows.length;i+=96){
   const q=rows.slice(i,i+96).map(v=>v.slice(0,2));
   const data=await probe(before+'var rows='+literal(q)+',j,ma=a.source.duration-a.source.frameDuration,mb=b.source.duration-b.source.frameDuration;for(j=0;j<rows.length;j++){items.push([Math.max(0,Math.min(ma,pa.valueAtTime(rows[j][0],true))),Math.max(0,Math.min(mb,pb.valueAtTime(rows[j][1],true)))]);}return items;',{quiet:true});assert.equal(data.length,q.length);result.remaps.push(...data);
 }
 const delta=(a,b)=>{assert.equal(a.length,b.length);const e=a.map((x,i)=>Math.abs(x-b[i]));assert(e.every(Number.isFinite));return {n:a.length,wrong:e.filter(v=>v>1e-8).length,max:Math.max(...e)}};
 const v=result.remaps;
 result.numeric=delta(v.flat(),rec.evaluated.flat());
 result.defaultSources=delta(rec.rows.flatMap(o=>o.observed.map(t=>v[o.n][t[0]==='A'?0:1])),rec.rows.flatMap(o=>o.observed.map(t=>t[2])));
 result.adjusted=delta(rec.trace.flatMap(o=>v[o.n]),rec.trace.flatMap(o=>o.observed));
 const current=rec.rows.filter(o=>o.tag==='pip');
 result.live=await probe(before+'var rows='+literal(current.map(o=>o.f))+',j;for(j=0;j<rows.length;j++)items.push([pa.valueAtTime(rows[j]*fd,false),pb.valueAtTime(rows[j]*fd,false)]);return items;');
 result.actualPip=delta(result.live.flat(),current.flatMap(o=>v[o.n]));
 result.evidence='Read current PIP duplicate remaps before expressions at Rust times. Compared recorded R26 source times. Actual enabled expressions sampled separately on PIP at master 100.';
 result.end=stamp();fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(save,JSON.stringify(result,null,1),{flag:'wx'});
 for(const k of ['numeric','defaultSources','adjusted','actualPip'])console.log(k,result[k]);
 for(const k of ['numeric','defaultSources','adjusted','actualPip'])assert.equal(result[k].wrong,0,k);
});