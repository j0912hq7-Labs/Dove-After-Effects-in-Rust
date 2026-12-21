'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),hash=require('node:crypto'),png=require('../Dove/js/png.js');
const [id,rev,name]=process.argv.slice(2);for(const x of [id,name,rev])a.match(x,/^[a-z0-9-]+$/);
const home=p.join(process.env.DOVE_LAB,id,'pending'),root=p.join(home,'stack-chain',rev,name),read=k=>JSON.parse(fs.readFileSync(p.join(root,k+'.json'),'utf8'));
const request=read('request');a.equal(request.content,rev);const width=2160,height=3840,N=width*height;
function picture(step){
 const {scene,view}=read('view-'+step),bytes=fs.readFileSync(p.join(home,'images',rev,'chain-'+name+'-'+step+'.png'));
 a.equal(scene.content,rev);a.equal(scene.epoch,request.origin.epoch);a.equal(scene.bpc,8);a.equal(view.frame,155);
 a.equal(view.sha,hash.createHash('sha256').update(bytes).digest('hex'));
 const image=png.decode(bytes);a.deepEqual([image.channels,image.width,image.height,image.depth],[4,width,height,8]);return {scene,view,data:image.data};
}
function operator(v){
 a.ok(v.light&&v.enabled&&!v.params.shakeOn&&!v.params.glow&&!v.params.leak&&!v.params.bloom);
 const f=v.params;a.equal(f.master,100);
 const c=f.lightColor.slice(0,3).map(z=>Math.round(Math.round(255*.0075*f.flash)*Math.round(z*255)/255));
 return {c,screen:!!f.highlightSafe};
}
function lut(list){
 const result=new Uint8Array(768);
 for(let x=0;x<256;x++)for(let c=0;c<3;c++){
   let y=x;
   for(const v of list)y=Math.min(255,Math.round(y+v.c[c]*(v.screen?(255-y)/255:1)));
   result[256*c+x]=y;
 }
 return result;
}
const raw=picture('root'),rows=[],files=fs.readdirSync(root);
for(const step of ['first','second','change','three','empty']){
 if(!files.includes('view-'+step+'.json'))continue;
 if(step==='empty'&&files.includes('recovered-final.json')){
   const r=read('recovered-final'),v=read('view-empty').view;
   a.equal(r.content,rev);a.equal(r.frame,155);a.equal(r.items,85);a.equal(r.layers,47);a.deepEqual(r.instances,[]);
   a.equal(v.sha,raw.view.sha);a.equal(hash.createHash('sha256').update(fs.readFileSync(p.join(home,'images',rev,'chain-'+name+'-empty.png'))).digest('hex'),v.sha);
   console.log('separate recovery, same native bytes. No epoch or bpc reread on recovered frame.');continue;
 }
 const src=picture(step),u=src.scene.layers.slice().reverse().map(operator),z=lut(u),y=lut(u.slice().reverse());
 let ok=0,revSum=0,different=0,max=0,wrong=0,alpha=0,sensitive=0,cases=0,strict=0;
 for(let i=0;i<N*4;i+=4){
   if(raw.data[i+3]!==255||src.data[i+3]!==255)alpha++;
   let peak=0;
   for(let c=0;c<3;c++){
    const j=c*256+raw.data[i+c],observed=src.data[i+c],d=Math.abs(z[j]-observed),r=Math.abs(y[j]-observed);
    peak=Math.max(peak,d);revSum+=r;ok+=d;
    if(observed!==raw.data[i+c])different++;
    if(Math.abs(z[j]-y[j])>8){sensitive++;if(d>=r)wrong++;if(d<=1)strict++;}
   }
   if(peak>2)cases++;max=Math.max(max,peak);
 }
 const entry={step,parents:src.scene.layers.map(l=>[l.id,l.input&&l.input.predecessor,l.stale,l.status]),alpha,mae:ok/(3*N),max,aboveTwo:cases,reverseMAE:revSum/(3*N),changedChannels:different,orderSensitive:sensitive,misordered:wrong,withinOne:strict};
 rows.push(entry);console.log(step,'actual vs expected',entry.mae.toFixed(4),max,'reverse',entry.reverseMAE.toFixed(4),'alpha',entry.alpha,'wrong',wrong,'/',sensitive);
}
const failures=rows.filter(x=>x.alpha||x.aboveTwo||x.misordered||(x.parents.length>1&&x.orderSensitive<100000));
fs.writeFileSync(p.join(root,'pixel-review.json'),JSON.stringify({id,rev,name,width,height,rows,failures:failures.map(x=>x.step),
 note:'Per-channel ADD/SCREEN from the untreated native 8-bit frame. At least 100k components with ordering difference >8, maximum absolute error 2. This only tests direct native light.'},null,2));
if(failures.length)process.exitCode=2;
