'use strict';
// Produce a single-picture 4K or review copy. Exact AE timebase. No imported music
// for the silent source. A held last frame is never appended to fill a mismatch.
const a=require('node:assert/strict'),cp=require('node:child_process'),fs=require('node:fs'),p=require('node:path');
const {mediaHash,inspect}=require('./audio-night-track.cjs');
const [folder,prev,dest,side='live',kind='screen',prefix='audit']=process.argv.slice(2);
a.ok(['raw','live'].includes(side));a.ok(['screen','master','full'].includes(kind));a.match(prefix,/^[a-z0-9-]+$/);
const path=f=>p.join(folder,f),doc=s=>JSON.parse(fs.readFileSync(path(s+'.json'),'utf8'));
const q=doc('request'),final=doc(prefix+'-final'),night=q.kind==='night';
a.ok(night||q.kind==='turn');a.equal(final.kind,q.kind);a.equal(final.content,q.content);
a.equal(final.summary.frames,q.plan.count);a.equal(final.summary.outside.length,0);
a.equal(final.summary.hit,q.plan.settings.length);a.equal(final.summary.addedRepeat.length,0);
a.equal(final.summary.alpha.length,0);
if (!night)a.deepEqual(final.summary.sourceTransparent,[[469,1015]]);
const name=q.kind+'-'+q.content+'-'+q.tag+'-'+kind+'-'+side;
a.equal(p.basename(dest),'实剪');fs.mkdirSync(dest,{recursive:true});
const file=p.join(dest,name+'.mp4'),report=p.join(dest,name+'.json'),ff=process.env.DOVE_FF,fp=p.join(p.dirname(ff),'ffprobe'+p.extname(ff));
a.ok(!fs.existsSync(file)&&!fs.existsSync(report));const score=path('score.wav');
const start=performance.now(),N=kind==='full'||night?q.plan.count:469;
const [w,h]=kind==='screen'?[1080,1920]:[2160,3840];
const frames=final.frames.slice(0,N);
const stamp=Date.now();let bytes=0;
for(const [i,j] of frames.entries()){
 const src=path(side+'/frame-'+String(i).padStart(4,'0')+'.png');
 a.equal(j.f,i);const st=fs.lstatSync(src);a.ok(st.isFile()&&st.nlink===1);bytes+=st.size;
 a.equal(mediaHash(src),side==='raw'?j.raw:j.render);
}
const elapsed=performance.now()-start;
const args=['-hide_banner','-nostdin','-n','-loglevel','error','-xerror','-threads','3','-framerate','2997/100','-start_number','0','-f','image2','-i',path(side+'/frame-%04d.png')];
if(night){a.equal(mediaHash(score),q.plan.musicSha);args.push('-i',score);}
args.push('-map','0:v:0');
if(night)args.push('-map','1:a:0','-c:a','aac','-b:a','256k','-ac','2','-ar','48000','-movie_timescale','48000');
if(!night)args.push('-an','-frames:v',String(N));
args.push('-sn','-dn','-map_metadata','-1','-filter_threads','3','-vf','scale='+w+':'+h+':flags=lanczos+accurate_rnd+full_chroma_int:in_range=full:out_range=tv:out_color_matrix=bt709,setsar=1,format=yuv420p',
 '-c:v','h264_nvenc','-preset','p6','-tune','hq','-rc','vbr','-cq',kind==='screen'?'16':'15','-b:v','0','-g','60',
 '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv','-fps_mode','passthrough','-video_track_timescale','29970',
 '-movflags','+faststart',file);
const io={encoding:'utf8',windowsHide:true,maxBuffer:4*1024**2,timeout:1800000};
cp.execFileSync(ff,args,io);const encodeMs=performance.now()-start-elapsed;
const stream=JSON.parse(cp.execFileSync(fp,['-v','error','-select_streams','v','-show_entries','stream=width,height,codec_name,time_base,start_pts,r_frame_rate,duration_ts,nb_frames,color_space,pix_fmt:packet=pts,duration','-show_packets','-of','json',file],io));
const v=stream.streams[0];a.equal(v.width,w);a.equal(v.height,h);a.equal(+v.nb_frames,N);a.equal(v.r_frame_rate,'2997/100');
a.equal(v.time_base,'1/29970');a.equal(v.duration_ts,N*1000);a.equal(v.start_pts,0);a.equal(v.color_space,'bt709');
a.equal(stream.packets.length,N);a.ok(stream.packets.slice().sort((x,y)=>x.pts-y.pts).every((r,i)=>r.pts===i*1000&&r.duration===1000));
const sound=night?inspect(prev,file,ff):null;
const summary={name,kind,sha:mediaHash(file),bytes:fs.statSync(file).size,run:q.id,tag:q.tag,content:q.content,started:new Date(stamp).toISOString(),
 frameRange:[0,N-1],origin:q.kind,side,score:night?q.plan.musicSha:null,script:mediaHash(__filename),audit:mediaHash(path(prefix+'-final.json')),
 pngBytes:bytes,validateSourceMs:elapsed,encodeMs,ffmpeg:mediaHash(ff),args,video:v,packets:stream.packets.length,sound};
fs.writeFileSync(report,JSON.stringify(summary,null,1),{flag:'wx'});console.log(name,N,summary.bytes,Math.round(encodeMs),summary.sha,sound?.pass);
if(night)a.equal(sound.pass,true);