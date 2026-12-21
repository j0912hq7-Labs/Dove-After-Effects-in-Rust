'use strict';
// Read the original annotated matrix. Decode the native images in the page,
// and provide synced real-time comparisons in a separate preview video.
// No CEP connection, grade adjustments, interpolated frames or added stills.
const a=require('node:assert/strict'),p=require('node:path'),fs=require('node:fs'),cp=require('node:child_process'),c=require('node:crypto');
const [base,id,mode]=process.argv.slice(2);
a.match(id,/^[0-9a-f]{8}$/);a(['build','check'].includes(mode));a.equal(p.basename(base),'20261219-rust');
const work=p.join(base,'ae501'),out=p.join(base,'实剪','picture-check-'+id),prior='71519ccc',ff=process.env.DOVE_FF,ffp=p.join(p.dirname(ff),'ffprobe.exe');
a.equal(p.basename(ff),'ffmpeg.exe');a.equal(fs.realpathSync.native(work),work);
const read=f=>{const st=fs.lstatSync(f);a(st.isFile()&&!st.isSymbolicLink());return fs.readFileSync(f)};
const json=f=>JSON.parse(read(f).toString().replace(/^\uFEFF/,''));
const hash=b=>c.createHash('sha256').update(b).digest('hex');
const rel=f=>{a(f.startsWith(work+p.sep));return p.relative(out,f).split(p.sep).join('/')};
const marks=v=>v===prior||v==='bf3735c0'?'cards35':'cards32';
const count=marks(id)==='cards32'?32:35;
const names=count===32?{bright:'亮部先行',flash:'闪白',timeslice:'时间切片',datamosh:'数据错帧'}:{bright:'亮部先行',flash:'闪白',portal:'轮毂开窗',datamosh:'数据错帧'};
const notes={
 timeslice:'先看切口附近的条带是否取自不同时间，再看两侧的运动能否连续接上。',
 bright:'观察亮面上的反光是否始终跟着原来的细节移动，再看阴影里的纹理。',
 flash:'看亮度怎么升起和收回。配合逐帧按钮核对动作和最亮位置。',
 portal:'先看开窗中心与轮心的关系，再看第 63 到 65 帧的边缘和退场。',
 datamosh:'分别看各条带的运动和错开时刻。留意动作中断、画面重复或过度分离。'};
const folder=v=>p.join(work,'images',v);
const measurement=(v,file)=>p.join(work,'measurements',v,marks(v),file+'.json');
const card=(v,k)=>{
 const n=json(measurement(v,k)),proof=p.join(work,'matrix',v,marks(v),k+'.json');
 a.equal(n.sourceFile,hash(read(proof)));a.equal(n.tag,k);a.equal(n.content,v);a.equal(n.zero,10);a.equal(n.restore,true);
 a.equal(n.rows.length,48);a.deepEqual(n.issues,[]);
 const items=n.rows.filter(r=>['on','back'].includes(r.phase));
 a.deepEqual(items.map(x=>x.frame),[56,57,58,59,60,61,62,63,64,65,61]);
 a.equal(items.at(-1).source.dest,items[5].source.dest);
 for(const r of items){
  a.equal(r.file,marks(v)+'-'+k+'-'+r.phase+'-'+r.frame+'.png');const f=p.join(folder(v),r.file);a.equal(hash(read(f)),r.sha);
  a.deepEqual([r.source.w,r.source.h],[2160,3840]);a.equal(r.source.alpha,0);
 }
 return items;
};
const blocks=[];
const summary=json(measurement(id,'summary-'+count));
a.deepEqual([summary.cards,summary.zero,summary.restore],[count,count*10,count]);
const frameDir=p.join(work,'images',id),speed='30000/1001';
for(const k in names){
 const b=card(prior,k),n=card(id,k);
 const data=n.map((r,i)=>{
  const old=b[i];a.equal(old.refsha,r.refsha);a(old.matchPixels&&old.matchFile);
  a.equal(old.source.ref,r.source.ref);a.equal(old.sha,r.refsha);a.equal(old.file.replace(/^cards35-/,marks(id)+'-'),r.file);
  const f=p.join(frameDir,'raw-'+r.frame+'.png'),source=hash(read(f));
  a.equal(source,hash(read(p.join(folder(prior),p.basename(f)))));
  return {f:r.frame,key:r.phase,old:rel(p.join(folder(prior),old.file)),current:rel(p.join(folder(id),r.file)),raw:rel(f),change:!r.matchPixels,
   sha:[old.sha,r.sha,source],alpha:r.old?.alpha||0,count:r.old?.any||0};
 });
 blocks.push({id:k,title:names[k],note:notes[k],video:k+'.mp4',data,changed:data.filter(q=>q.change).length});
}
const result={format:'dove-real-compare-1',version:id,prior,rate:speed,blocks};
const total=blocks.reduce((a,b)=>a+b.changed,0);
a.equal(summary.pixelsR26+total,count*21,'review changed cards before publishing a comparison');
const cmd=(exe,args)=>cp.execFileSync(exe,args,{windowsHide:true,encoding:'utf8'});
if(mode==='build'){a(!fs.existsSync(out));fs.mkdirSync(out);}
const videos={};
for(const x of blocks){
 const dest=p.join(out,x.video);
 const src=v=>['-threads','1','-framerate',speed,'-start_number','56','-i',p.join(folder(v),marks(v)+'-'+x.id+'-on-%d.png')];
 if(mode==='build'){
  cmd(ff,['-hide_banner','-loglevel','error','-xerror','-n',...src(prior),...src(id),'-filter_complex_threads','1',
   '-filter_complex','[0:v]scale=540:960:flags=lanczos:out_color_matrix=bt709,format=yuv420p[a];[1:v]scale=540:960:flags=lanczos:out_color_matrix=bt709,format=yuv420p[b];[a][b]hstack=inputs=2[out]',
   '-map','[out]','-an','-frames:v','10','-fps_mode','passthrough','-c:v','libx264','-preset','medium','-crf','12','-threads','2','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-movflags','+faststart',dest]);
 }
 const media=JSON.parse(cmd(ffp,['-v','error','-count_frames','-show_entries','stream=width,height,codec_type,avg_frame_rate,nb_read_frames','-of','json',dest]));
 a.equal(media.streams.length,1);const s=media.streams[0];
 a.deepEqual([s.width,s.height,s.avg_frame_rate,+s.nb_read_frames],[1080,960,speed,10]);
 videos[x.id]={...s,sha256:hash(read(dest))};
}
result.videos=videos;
const template=read(p.join(__dirname,'picture-check.html')).toString(),page=template.replace('__MODEL__',JSON.stringify(result));
const files={'check.json':JSON.stringify(result,null,2)+'\n','index.html':page};
for(const [name,s] of Object.entries(files)){
 const f=p.join(out,name);if(mode==='build')fs.writeFileSync(f,s,{flag:'wx'});
 a.equal(hash(read(f)),hash(s));
}
console.log(mode,id,total,hash(page),blocks.map(x=>[x.id,x.changed]));
