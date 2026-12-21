'use strict';
const {fs,cfg,path,assert,ensure,bigOutput}=require('./controls.cjs');
const cp=require('child_process'),crypto=require('crypto'),{once}=require('events');
const [label,peak,prefix,first,last,fps='2997/100',raw='raw',width='720']=process.argv.slice(3);
const folder=path.join(cfg.proof,'clips',cfg.content);
fs.mkdirSync(folder,{recursive:true});
const output=path.join(folder,ensure(label)+'.mp4'),manifest=path.join(folder,label+'.json');
const ff=process.env.DOVE_FF;
const src=[];
for(let f=+peak-18;f<=+peak+18;f++){
 const tag=f<+first||f>+last?ensure(raw):ensure(prefix);
 const name=tag+'-'+f+'.png',file=path.join(bigOutput,name);assert(fs.statSync(file).isFile(),file);
 src.push({tag,name,f});
}
async function start(){
 assert(!fs.existsSync(manifest)&&!fs.existsSync(output));
 const args=['-hide_banner','-loglevel','error','-n','-threads','2','-filter_threads','2','-framerate',fps,'-f','image2pipe','-vcodec','png','-i','pipe:0','-an','-vf','scale='+Number(width)+':-2:flags=lanczos:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-threads','3','-preset','fast','-crf','14','-fps_mode','passthrough','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',output];
 const child=cp.spawn(ff,args,{stdio:['pipe','ignore','inherit'],windowsHide:true});
 const exit=once(child,'close');
 for(const x of src){const buf=fs.readFileSync(path.join(bigOutput,x.name));x.png=crypto.createHash('sha256').update(buf).digest('hex');if(!child.stdin.write(buf))await once(child.stdin,'drain');}
 child.stdin.end();assert.equal((await exit)[0],0);
 const probe=JSON.parse(cp.execFileSync(path.join(path.dirname(ff),'ffprobe.exe'),['-v','error','-select_streams','v:0','-count_frames','-show_entries','stream=width,height,avg_frame_rate,nb_frames,nb_read_frames','-of','json',output],{windowsHide:true,encoding:'utf8'})).streams[0];
 assert.equal(+probe.nb_read_frames,src.length);
 fs.writeFileSync(manifest,JSON.stringify({args,src,probe,content:cfg.content,peak:+peak,sha:crypto.createHash('sha256').update(fs.readFileSync(output)).digest('hex')},null,2),{flag:'wx'});
 console.log(label,probe.nb_read_frames,probe.avg_frame_rate);
}
start().catch(e=>{console.error(e);process.exitCode=1});