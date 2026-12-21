'use strict';
const p=require('node:path'),fs=require('node:fs'),a=require('node:assert/strict'),hash=file=>require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const [reel,local,mark,outFile]=process.argv.slice(2);
const parse=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\ufeff/,''));
const audit=parse(p.join(reel,'audit-final.json')),sub=parse(p.join(reel,'audit-sub.json'));
a.equal(audit.kind,'turn');a.equal(audit.content,sub.content);a.equal(audit.summary.frames,1016);
const q=parse(p.join(local,'dials8',mark,'orig3','bright.json'));
a.equal(q.mode,'original');a.equal(q.content,mark);
const start=q.rows.find(z=>z.name==='start').pictures;
const out={};
function variant(peak,source,label){
 const parts=[],orig=source==='original';
 for(let f=peak-18;f<=peak+18;f++){
  const alt=orig&&f>=55&&f<=66;
  const ref=audit.frames[f],type=orig?'raw':source;
  const dir=alt?p.join(local,'images',mark):p.join(reel,type);
  const prefix=alt?'orig3-bright-start-':'frame-'+'0'.repeat(4-String(f).length);
  if(alt)a.equal(q.raw[f],ref.raw);
  a.equal(hash(p.join(dir,prefix+f+'.png')),alt?start[f].sha:type==='live'?ref.render:ref.raw);
  parts.push({from:f,to:f,dir,prefix});
 }
 return {label,version:orig?mark+' 原片反光，窗外原片 '+audit.content:audit.content,parts};
}
for(const [index,z] of audit.windows.entries()){
 const peak=z.cue,n=index+41;
 const right=variant(peak,'live','实剪 · '+(peak===61?'亮部先行':'闪白'));
 const item={first:peak-18,last:peak+18,peak,title:'过弯 · '+peak,about:peak===61?'看前挡风玻璃上边沿、后视镜和地贴。交接后，轮毂能否保持清楚？':'看哪个瞬间最亮。比较轮毂、玻璃和字体的移动。'};
 out[n]={...item,sides:[variant(peak,'raw','同帧原片'),right]};
 if(index===0)out[45]={...item,title:'亮部先行 · 两种配方',about:'两种配方对应两次开发实测。窗口前后沿用同一原片，比较第 59 帧车顶和第 62 帧车轮。',sides:[right,variant(peak,'original','原片反光 · 迎光 20，余光 0')]};
}
fs.writeFileSync(outFile,JSON.stringify(out,null,1),{flag:'wx'});
console.log('validated',Object.keys(out).length);
