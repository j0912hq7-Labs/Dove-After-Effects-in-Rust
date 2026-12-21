'use strict';
// Build a silent left/right review proxy from consecutive AE PNG files. The two
// sides share one decoder clock. Each record keeps the hash of each source file.
// No filesystem scan, no implicit frame fill, no rewriting previous evidence.
const fs=require('fs'),p=require('path'),crypto=require('crypto'),cp=require('child_process'),{once}=require('events'),a=require('assert/strict');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const ff=process.env.DOVE_FF;
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
function verify(b,w,h){
 a.equal(b.toString('hex',0,8),'89504e470d0a1a0a');
 a.equal(b.toString('hex',b.length-8),'49454e44ae426082');
 a.equal(b.readUInt32BE(16),w);
 a.equal(b.readUInt32BE(20),h);
}
function pack(proof,cfg,n) {
 a.ok(fs.statSync(proof).isDirectory());a.ok(ff&&fs.statSync(ff).isFile());
 const {rate='2997/100',first,last,width=720,srcW=2160,srcH=3840,sides,peak}=cfg;
 a.ok(Array.isArray(sides)&&sides.length===2);a.match(rate,/^\d+\/\d+$/);
 const [num,den]=rate.split('/').map(Number);a.ok(num/den>=10&&num/den<=120);
 for(const j of [first,last,peak,width,srcW,srcH])a.ok(Number.isSafeInteger(j));
 a.ok(last>=peak&&first<=peak&&last>first&&last-first<10000&&width>=192&&width<=srcW&&width%2===0);
 const index=n.toString().padStart(3,'0'),key='take-'+index,output=p.join(proof,key+'.mp4'),log=p.join(proof,key+'.json');
 a.ok(!fs.existsSync(output)&&!fs.existsSync(log),'already exists');
 const steps=[];
 for(let f=first;f<=last;f++){
  const row=sides.map(s=>{
   const inputs=s.parts.filter(x=>x.from<=f&&f<=x.to);
   a.equal(inputs.length,1,'expected one verified input for '+f);
   const {dir,prefix}=inputs[0];a.ok(p.isAbsolute(dir));a.match(prefix,/^[a-zA-Z0-9._-]{1,100}$/);
   const name=prefix+f+'.png',file=p.join(dir,name);a.ok(fs.lstatSync(file).isFile(),name);
   return {name,file};
  });
  steps.push({f,row});
 }
 const chain='[0:v]scale='+width+':-2:flags=lanczos:out_color_matrix=bt709,format=yuv420p,split=2[a][b];'+
  '[a]select=not(mod(n\\,2)),settb=expr='+den+'/'+num+',setpts=N[c];'+
  '[b]select=mod(n\\,2),settb=expr='+den+'/'+num+',setpts=N[d];[c][d]hstack=inputs=2:shortest=1[out]';
 const args=['-hide_banner','-loglevel','error','-n','-threads','2','-filter_complex_threads','2','-framerate',(num*2)+'/'+den,'-f','image2pipe','-vcodec','png','-i','pipe:0','-an','-filter_complex',chain,'-map','[out]','-r',rate,'-fps_mode','cfr','-c:v','libx264','-threads','3','-preset','fast','-crf','12','-g','12','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',output];
 return {args,key,steps,log,origins:sides.map(x=>({version:x.version,label:x.label})),output,cfg:{rate,first,last,peak,srcW,srcH,width}};
}
async function encode(dir,cfg,n){
 const {steps,log,origins,output,args,cfg:fmt,key}=pack(dir,cfg,n);
 const child=cp.spawn(ff,args,{stdio:['pipe','ignore','inherit'],windowsHide:true});
 const exit=once(child,'close');
 let err;
 child.stdin.on('error',e=>{err=e});
 try{
  for(const pair of steps)for(const x of pair.row){
   if(err)throw err;
   const buf=fs.readFileSync(x.file);verify(buf,fmt.srcW,fmt.srcH);x.sha=sha(buf);delete x.file;
   if(!child.stdin.write(buf))await once(child.stdin,'drain');
  }
 }finally{child.stdin.end();}
 a.equal((await exit)[0],0);
 const probe=JSON.parse(cp.execFileSync(p.join(p.dirname(ff),'ffprobe.exe'),['-v','error','-select_streams','v:0','-show_frames','-show_entries','stream=width,height,avg_frame_rate,nb_frames,time_base:frame=pts_time','-of','json',output],{encoding:'utf8',windowsHide:true,maxBuffer:4*1024*1024}));
 const {width,height,avg_frame_rate,nb_frames}=probe.streams[0];a.equal(width,2*fmt.width);
 a.equal(height,2*Math.round(fmt.srcH*fmt.width/fmt.srcW/2));a.equal(+nb_frames,steps.length);a.equal(probe.frames.length,steps.length);
 const [num,den]=fmt.rate.split('/').map(Number),[u,v]=avg_frame_rate.split('/').map(Number);
 a.equal(num*v,den*u,'wrong rate');
 const pts=probe.frames.map((f,i)=>{const t=Number(f.pts_time);a.ok(Math.abs(t-i*den/num)<.000002,'pts '+i);return t});
 const rec={...fmt,key,height,clip:key+'.mp4',about:cfg.about,title:cfg.title,origins,sha:sha(fs.readFileSync(output))};
 fs.writeFileSync(log,JSON.stringify({...rec,pts,steps,args:args.slice(0,-1)},null,1),{flag:'wx'});
 return rec;
}
function publish(dir,order,edition){
 const seen=new Set;
 const items=order.map(n=>{
  const key='take-'+('000'+n).slice(-3),meta=read(p.join(dir,key+'.json'));
  a.equal(meta.key,key);a.equal(meta.clip,key+'.mp4');a.equal(meta.sha,sha(fs.readFileSync(p.join(dir,meta.clip))));
  a.ok(!seen.has(key));seen.add(key);
  const {pts,steps,args,...rec}=meta;return rec;
 });
 const template=fs.readFileSync(p.join(__dirname,'cinema.html'),'utf8');
 a.ok(template.includes('/*CATALOG*/null'));
 fs.writeFileSync(p.join(dir,edition+'.html'),template.replace('/*CATALOG*/null',()=>JSON.stringify(items).replace(/</g,'\\u003c')),{flag:'wx'});
}
module.exports={encode,publish,pack};
if(require.main===module){
 const [op,dest,plan,selection,edition]=process.argv.slice(2);
 a.ok(p.isAbsolute(dest)&&p.isAbsolute(plan));const items=read(plan);
 const list=selection.split(',').map(Number);a.ok(list.length&&list.every(n=>Number.isInteger(n)&&n>0&&n<=999&&items[n]));
 fs.mkdirSync(dest,{recursive:true});
 (async()=>{if(op==='publish'){a.match(edition,/^[^./\\:]{1,48}$/);return publish(dest,list,edition)}
 a.equal(op,'encode');for(const n of list){let rec=await encode(dest,items[n],n); console.log(rec.key,rec.rate,rec.sha.slice(0,10))}})().catch(e=>{console.error(e);process.exitCode=1});
}
