'use strict';
// The operator, not the reviewer, prepares a new local folder. Distribute only
// the review/ subdirectory to the local review machine. No remote requests.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {inspect,readLocal,mediaHash}=require('./audio-night-track.cjs');
function randomOrder(items){
 const out=items.slice();
 for(let i=out.length-1;i>0;i--){const j=crypto.randomInt(i+1);[out[i],out[j]]=[out[j],out[i]];}
 return out;
}
function reviewer(meta){
 'use strict';
 const $=id=>document.getElementById(id),v=$('movie'),review=$('review'),line=$('line'),go=$('go'),save=$('save'),advance=$('advance');
 const answers=[],attempts=[];let i=0,run=null,finished=false;
 const quality=()=>v.getVideoPlaybackQuality?v.getVideoPlaybackQuality():null;
 const event=k=>{if(run&&!run.flags.includes(k))run.flags.push(k);};
 function init(){
  review.hidden=true;advance.disabled=true;go.disabled=false;finished=false;
  $('title').textContent='片段 '+String(i+1).padStart(2,'0')+' / '+String(meta.items.length).padStart(2,'0');
  $('progress').value=0;line.textContent='请确认耳机或音箱有声，再开始。首轮按原速完整观看。';
  $('note').value='';$('impact').value='';$('motion').value='';$('heard').checked=false;
  go.textContent='常速播放';v.src=meta.items[i];v.load();
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)event('hidden');});
 v.addEventListener('seeking',()=>{if(v.currentTime>0.03)event('seek');});
 v.addEventListener('ratechange',()=>{if(v.playbackRate!==1){event('rate');v.playbackRate=1;}});
 v.addEventListener('volumechange',()=>{if(v.muted||v.volume===0)event('muted');});
 v.addEventListener('waiting',()=>{if(v.currentTime>0.05)event('waiting');});
 v.addEventListener('error',()=>{event('decode');line.textContent='无法解码。请检查同目录的视频文件和浏览器支持。';go.disabled=false;});
 v.addEventListener('pause',()=>{if(!v.ended)event('pause');});
 v.addEventListener('timeupdate',()=>{$('progress').value=Number.isFinite(v.duration)?v.currentTime/v.duration:0;});
 v.addEventListener('playing',()=>{if(run&&!run.start)run.start=performance.now();});
 go.onclick=async()=>{
  if(run)return;
  go.disabled=true;review.hidden=true;finished=false;v.currentTime=0;v.playbackRate=1;
  run={clip:meta.items[i],start:null,flags:[],q0:quality()};
  if(v.muted||v.volume===0)event('muted');
  line.textContent='正在播放，请留意听感、运动是否连贯和主体是否清晰。';
  try{await v.play();}catch(e){run=null;go.disabled=false;line.textContent='播放未启动，请再次点播放。';}
 };
 v.addEventListener('ended',()=>{
  if(!run)return;
  const q=quality(),a=run;run=null;
  const dropped=q&&a.q0?q.droppedVideoFrames-a.q0.droppedVideoFrames:null;
  const seconds=a.start===null?null:(performance.now()-a.start)/1000;
  if(dropped===null||dropped<0)a.flags.push('unmeasured');
  if(dropped>0)a.flags.push('dropped');
  if(seconds===null||Math.abs(seconds-1000*100/2997)>.3)a.flags.push('duration');
  attempts.push({clip:a.clip,seconds,mediaSeconds:v.duration,dropped,flags:a.flags});
  finished=true;go.disabled=false;go.textContent='再看一次';review.hidden=false;advance.disabled=false;
  line.textContent=a.flags.length?'这次播放质量存疑，记录将包含提示。建议重看。':'播放已结束。请独立评分，再看下一条。';
  advance.textContent=i+1===meta.items.length?'完成并保存':'下一条';
 });
 function exportData(){
  const data=JSON.stringify({schema:1,run:meta.run,answers,attempts},null,2);
  const a=document.createElement('a');a.download='night-'+meta.run+'.json';
  const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
 }
 save.onclick=exportData;
 advance.onclick=()=>{
  if(!finished||run||!$('impact').value||!$('motion').value||!$('heard').checked){
   line.textContent='请在完整播放且听到声音后，填写两项判断。';return;
  }
  answers.push({clip:meta.items[i],attempt:attempts.length-1,impact:$('impact').value,motion:$('motion').value,note:$('note').value.slice(0,600),heard:true});
  if(++i<meta.items.length)return init();
  v.removeAttribute('src');v.load();v.hidden=true;review.hidden=true;go.hidden=true;save.hidden=false;
  $('title').textContent='已完成';line.textContent='结果只保存在本机。请把评分文件交给本地复核人员。';exportData();
 };
 init();
}
function html(meta){
 return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
 '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; media-src \'self\' file:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; connect-src \'none\'; base-uri \'none\'; form-action \'none\'">'+
 '<title>夜行 · 常速对照</title><style>*{box-sizing:border-box}body{margin:0;background:#111415;color:#eee;font:16px/1.5 system-ui,sans-serif}main{max-width:940px;margin:auto;padding:14px}header,#buttons{display:flex;align-items:center;gap:12px;flex-wrap:wrap}strong{color:#eed5a4}h1{font-size:19px;margin:0 auto 0 0}video{width:100%;height:65vh;object-fit:contain;background:#050505;margin-top:12px}progress{width:100%;height:6px;accent-color:#e8bf78}button,select,textarea{padding:10px 14px;border:0;border-radius:8px;background:#2b3234;color:#eee;font:inherit}button{background:#e9c787;color:#181714;font-weight:650;cursor:pointer}button:disabled{opacity:.5}p{font-size:14px;color:#c9d2d2;margin:7px 0}textarea{width:100%;resize:vertical;margin:10px 0}label{margin-right:12px;display:inline-block;margin-top:9px}select{max-width:100%;margin:4px}#advance{float:right}#review{border-top:1px solid #384244;margin-top:12px;padding-top:6px}small{color:#98a4a6}</style>'+
 '<main><header><h1>夜行 · 常速对照</h1><strong id="title"></strong><small>原速 1×</small></header>'+
 '<video playsinline preload="metadata" disablepictureinpicture disableremoteplayback id="movie"></video><progress id="progress" max="1" value="0"></progress>'+
 '<div id="buttons"><button id="go">常速播放</button><button id="save" hidden>重新保存评分</button><p id="line" aria-live="polite"></p></div>'+
 '<section id="review" hidden><label>冲击与鼓点<select id="impact"><option value="">请选择</option><option>偏早</option><option>吻合</option><option>偏晚</option><option>难判断</option></select></label>'+
 '<label>动作连贯性<select id="motion"><option value="">请选择</option><option>顺畅</option><option>偶有不连贯</option><option>明显停跳</option><option>难判断</option></select></label>'+
 '<textarea id="note" rows="2" maxlength="600" placeholder="可记下主体模糊、重影、过曝或明显穿帮的位置。"></textarea>'+
 '<label><input id="heard" type="checkbox">我听到了配乐</label><button id="advance">下一条</button></section></main>'+
 '<script>('+reviewer.toString()+')('+JSON.stringify(meta)+');</script></html>';
}
function dimensions(track){
 const v=track.video;
 return [v.codec_name,v.width,v.height,v.pix_fmt,v.color_space,v.color_range,v.color_primaries,v.color_transfer,v.time_base,v.r_frame_rate,
  track.timestampsSHA,track.pcmSHA,track.sampleRate];
}
function prepare(dir,ff,output,files,dry=false){
 assert.ok(files.length>=2&&files.length<=8,'2–8 distinct clips are required');
 const entries=files.map(file=>{
  const input=readLocal(file,/\.mp4$/i),track=inspect(dir,input.real,ff);
  assert.ok(track.pass,'movie audio or timing failed');
  return {file:input.real,track};
 });
 assert.equal(new Set(entries.map(e=>e.track.fileSHA)).size,files.length,'the comparison contains an identical movie twice');
 for(const e of entries.slice(1))assert.deepEqual(dimensions(e.track),dimensions(entries[0].track),'picture format, timestamps, or decoded score differ');
 const report={count:entries.length,seconds:1000*100/2997,width:entries[0].track.video.width,height:entries[0].track.video.height,
   audioSHA:entries[0].track.pcmSHA,rawSamples:entries[0].track.audio.duration_ts,verified:true,created:false};
 if(dry)return report;
 const parent=fs.realpathSync(path.dirname(path.resolve(output))),dest=path.join(parent,path.basename(output)),old=fs.realpathSync(dir);
 const rel=path.relative(old,dest);assert.ok(rel.startsWith('..'+path.sep)||path.isAbsolute(rel));
 assert.ok(!/^[/\\]{2}/.test(dest)&&!fs.existsSync(dest)&&!path.basename(dest).includes(':'),'new local directory required');
 const key={schema:1,run:crypto.randomBytes(8).toString('hex'),order:[]};
 const review=path.join(dest,'review');
 fs.mkdirSync(dest,{mode:0o700});fs.mkdirSync(review,{mode:0o700});
 const order=randomOrder(entries);
 for(let index=0;index<order.length;index++){
  const e=order[index],clip=String(index+1).padStart(2,'0')+'.mp4',alias=path.join(review,clip);
  fs.copyFileSync(e.file,alias,fs.constants.COPYFILE_EXCL);assert.equal(mediaHash(alias),e.track.fileSHA);
  key.order.push({clip,source:path.basename(e.file),sha:e.track.fileSHA});
 }
 const write=(fn,text)=>fs.writeFileSync(fn,text,{encoding:'utf8',flag:'wx',mode:0o600});
 write(path.join(dest,'key.private.json'),JSON.stringify(key,null,2));
 write(path.join(review,'index.html'),html({run:key.run,items:key.order.map(v=>v.clip)}));
 return {...report,created:true};
}
function reveal(dir,file){
 const key=JSON.parse(fs.readFileSync(path.join(dir,'key.private.json'),'utf8'));
 const result=JSON.parse(fs.readFileSync(readLocal(file,/\.json$/i).real,'utf8').replace(/^\uFEFF/,''));
 assert.ok(result.schema===1&&key.schema===1&&result.run===key.run&&key.order.length===result.answers.length);
 const rows=key.order.map((item,i)=>{
  assert.equal(item.clip,String(i+1).padStart(2,'0')+'.mp4');
  assert.equal(mediaHash(path.join(dir,'review',item.clip)),item.sha);
  const a=result.answers[i],t=result.attempts[a.attempt];
  assert.ok(a.clip===item.clip&&a.heard===true&&t.clip===a.clip&&Number.isSafeInteger(a.attempt)&&Array.isArray(t.flags));
  assert.ok(['偏早','吻合','偏晚','难判断'].includes(a.impact)&&['顺畅','偶有不连贯','明显停跳','难判断'].includes(a.motion));
  return {...item,answer:a,playback:t,usable:!t.flags.length&&t.dropped===0&&Math.abs(t.seconds-1000*100/2997)<=.3&&Math.abs(t.mediaSeconds-1000*100/2997)<.01};
 });
 return {run:key.run,allUsable:rows.every(v=>v.usable),rows};
}
if(require.main===module){
 const [mode,...args]=process.argv.slice(2);
 assert(['check','make','reveal'].includes(mode),'check OLD_DIR ffmpeg A.mp4 B.mp4 | make OLD_DIR ffmpeg NEW_DIR A.mp4 B.mp4 | reveal NEW_DIR result.json');
 const r=mode==='reveal'?reveal(...args):mode==='check'?prepare(args[0],args[1],null,args.slice(2),true):prepare(args[0],args[1],args[2],args.slice(3));
 console.log(JSON.stringify(r,null,2));
}
module.exports={html,randomOrder,prepare,reveal,reviewer,dimensions};
