'use strict';
// Private AE proofs. Retain exact original files, no resampling.
const fs=require('node:fs'),p=require('node:path'),D=p.resolve(__dirname,'../Dove');
const qa=p.resolve(process.env.DOVE_LAB),read=f=>fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'');
const R=p.join(qa,'ae501/pending'),png=require(p.join(D,'js/png.js')), assert=require('node:assert/strict'),crypto=require('node:crypto'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function raw(key,frame,v,tag){let file='sq-'+tag+'-'+key+'-'+frame+'.png',raw=fs.readFileSync(p.join(R,'images',v,file)),book=JSON.parse(read(p.join(R,'sequence-chain',v,tag,key+'-alpha.json'))).list.find(r=>r.frame===frame);assert.equal(sha(raw),book.sha);let t=png.decode(raw);assert.deepEqual([t.width,t.height,t.depth,t.channels],[2160,3840,8,4]);return {...t,file,book}}
function compare(key,frame){
 let [x,y]=[['ecb82ae2','wa01'],['0258767e','wa03']].map(c=>raw(key,frame,...c));let a=x.data,b=y.data,n=0,hi=0,gap=0,err=0,blackBefore=0,blackAfter=0,outside=0,inside=0,hot=null,rad=10,w=x.width,h=x.height,changed=0;
 for(let i=0;i<a.length;i+=4){
 let px=i>>2,u=px%w,v=px/w|0;
 if(!a[i]&&!a[i+1]&&!a[i+2])blackBefore++;
 if(!b[i]&&!b[i+1]&&!b[i+2])blackAfter++;
 if(b[i+3]<255)gap++;
 let d=0;for(let j=0;j<3;j++){let dt=Math.abs(b[i+j]-a[i+j]);d=Math.max(d,dt);err+=dt;}
 if(d>hi){hi=d;hot=[u,v,Array.from(a.slice(i,i+4)),Array.from(b.slice(i,i+4))];}
 if(d>0){changed++;if(Math.min(u,w-1-u,v,h-1-v)<rad)outside++;else inside++;}
 if(a[i+3]<255)n++;
 }
 return {key,frame,prior:n,after:gap,hi,mae:err/(w*h*3),hot,changed,outside,inside,blackBefore,blackAfter,file0:x.file,file1:y.file,hash0:x.book.sha,hash1:y.book.sha,location:x.book.at,min:x.book.lo};
}
const [cmd,out]=process.argv.slice(2);
assert(['make','verify'].includes(cmd));
assert(['画中画边缘-0258767e','画中画边缘-0258767e-复核'].includes(p.basename(out)));
const original=['ecb82ae2','wa01'],candidate=['0258767e','wa03'];
function entry(k,[v,tag]){return JSON.parse(read(p.join(R,'sequence-chain',v,tag,k+'.json')))}
function validate(){
 const frame=[61,62,63],sides=[original,candidate],results=[];
 const [a,b]=sides.map(v=>entry('open-alpha',v));
 assert.deepEqual(a.params,b.params);assert.equal(a.params.master,100);assert.equal(a.params.lensCA,18);
 const gate=entry('g2-reply',candidate).state.layers[0].coverage;
 assert.equal(gate.stack,1);assert.equal(gate.gate,true);assert.equal(gate.maskW,gate.maskA);assert(gate.maskW);
 for(const v of sides){
   const full=entry('complete',v);assert.equal(full.issues.length,0);
   for(const [left,right] of [['open','restored'],['first','zero'],['base','clean']])
     assert.deepEqual(entry(left+'-alpha',v).list,entry(right+'-alpha',v).list);
 }
 for(const name of ['first','base'])assert.deepEqual(entry(name+'-alpha',original).list,entry(name+'-alpha',candidate).list);
 for(const f of frame){
   const t=compare('open',f);assert(t.prior>0);assert.equal(t.after,0);assert.equal(t.inside,0);
   const d=raw('open',f,...original).data;
   const points=[];
   for(let i=3;i<d.length;i+=4)if(d[i]!==255)points.push([i>>2,255-d[i]]);
   assert.equal(points.length,t.prior);results.push({...t,points});
 }
 return {schema:1,versions:[original,candidate],rows:results,gate:gate.proof.sha,params:a.params};
}
const info=validate(),html=read(p.join(__dirname,'window-proof.html')).replace('__DATA__',()=>JSON.stringify(info).replace(/</g,'\\u003c'));
if(cmd==='make'){assert(!fs.existsSync(out));fs.mkdirSync(out,{recursive:true});}
const all={};
function emit(k,b) {
 const f=p.join(out,k);if(cmd==='make')fs.writeFileSync(f,b,{flag:'wx'});
 assert(fs.lstatSync(f).isFile()&&!fs.lstatSync(f).isSymbolicLink());
 const val=fs.readFileSync(f);assert.equal(sha(val),sha(b));all[k]=sha(val);
}
for(const row of info.rows){
 for(let i=0;i<2;i++){
   const f=row['file'+i],b=fs.readFileSync(p.join(R,'images',info.versions[i][0],f));assert.equal(sha(b),row['hash'+i]);
   emit(f,b);
 }
}
emit('index.html',Buffer.from(html));
emit('SHA256.txt',Buffer.from(Object.entries(all).map(([f,s])=>s+'  '+f).join('\n')+'\n'));
console.log(cmd,out,info.rows.map(x=>x.prior),all['index.html']);