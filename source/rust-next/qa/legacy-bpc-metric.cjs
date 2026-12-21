'use strict';
// No image edits or tone mapping. Record encoded PNG channels separately
// from the signed AE sampleImage readings captured at 32 bits per channel.
const {fs,A,path,sha}=require('./legacy-plan.cjs');
const png=require('../Dove/js/png.js');
const W=384,H=192,F=18;
const spots=[48,144,240,336];
const names=['black','grey','high','negative'];
const round=n=>Number.isFinite(n)?Number(n.toFixed(8)):null;
const profiles=['opaque','half','clear','edge'];
const flagged=['vhs_tape_drop','crt_phosphor_burn','interlace_comb','gl-vhs-tracking','gl-crt-phosphor','gl-signal-drop','gl-micro-jitter','pixel_sort_drip','ov-anamorphic-sweep','ov-slice-band'];
const pilot=['gl-crt-phosphor','pixel_sort_drip','ov-anamorphic-sweep','ov-slice-band'];
function options(depths='8,16,32',group='ten'){
 const bits=depths.split(',').map(v=>Number(v));
 A.ok(bits.length&&bits.every(b=>[8,16,32].includes(b))&&new Set(bits).size===bits.length,'choose 8,16,32');
 const schema=require('../inventory/heritage-schema.cjs').fx;
 const classic=['flash','glow','leak','slices','blur'];
 const allowed=Object.keys(schema).concat(classic);
 const cards=group==='ten'?flagged:group==='pilot'?pilot:group==='all'?allowed:group.split(',').map(x=>x.replace(/^fx-/,''));
 A.ok(cards.length&&cards.every(c=>allowed.includes(c))&&new Set(cards).size===cards.length,'unknown or duplicate overlay');
 return {bits,cards:cards.map(type=>({type,amount:schema[type]?.amount??60}))};
}
function alpha(image,i){
 const max=image.depth===16?65535:255;
 return image.channels===4?image.data[i*4+3]/max:1;
}
function pixel(image,x,y){
 const p=y*W+x,i=p*image.channels,top=image.depth===16?65535:255;
 return [0,1,2].map(k=>round(image.data[i+k]/top)).concat(round(alpha(image,p)));
}
function identify(file,expected){
 const info=fs.lstatSync(file);A.ok(info.isFile()&&!info.isSymbolicLink()&&info.nlink===1);
 const bytes=fs.readFileSync(file);A.equal(bytes.length,info.size);
 if(expected)A.equal(expected,bytes.length);
 A.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');A.equal(bytes.toString('hex',bytes.length-8),'49454e44ae426082');
 const image=png.decode(bytes);A.equal(image.width,W);A.equal(image.height,H);
 A.ok([8,16].includes(image.depth)&&[3,4].includes(image.channels));
 const samples=Object.fromEntries(spots.concat([95,382,5,379]).map(x=>[x,pixel(image,x,96)]));
 return {image,summary:{file:path.basename(file),bytes:bytes.length,sha:sha(bytes),pngDepth:image.depth,channels:image.channels,samples}};
}
function compare(raw,fx){
 A.equal(raw.width,W);A.equal(raw.height,H);A.equal(fx.width,W);A.equal(fx.height,H);
 A.equal(raw.depth,fx.depth);
 const max=raw.depth===16?65535:255,tiny=1.00001/max;
 let different=0,wrong=0,worst=0,low=1,high=0,rgb=0,mean=0,n=0,exterior=0,center=0,solidLoss=0;
 for(let i=0;i<W*H;i++){
  const x=i%W,a=alpha(raw,i),b=alpha(fx,i),d=Math.abs(a-b);
  if(d>0)different++;if(d>tiny)wrong++;
  if(a===1&&b<1)solidLoss++;
  if((x<12||x>=W-12)&&d>tiny)exterior++;
  if(x>=116&&x<W-116&&d>tiny)center++;
  low=Math.min(low,b);high=Math.max(high,b);mean+=d;worst=Math.max(worst,d);
  // A wholly transparent source carries no visible colour to compare.
  if(a===0&&b===0)continue;
  for(let u=0;u<3;u++){n++;rgb+=Math.abs(raw.data[i*raw.channels+u]-fx.data[i*fx.channels+u]);}
 }
 return {different,overOneCode:wrong,solidLoss,exterior,center,min:round(low),max:round(high),worst:round(worst),mae:round(mean/(W*H)),rgbMAE8:n?round(rgb/n*255/max):null};
}
function baseline(mode,frame,q,bits){
 const {samples:p}=q;
 if(mode==='opaque'){
  for(const x of spots)A.equal(p[x][3],1,'unexpected raw alpha');
  A.ok(p[48].slice(0,3).every(v=>v<.02),'black not black');
  // On this AE host, 32 bpc linear 1.0 is encoded as ~6553 in a 16 bit PNG.
  // Check the neutral, high and rim patches independently before accepting
  // that transfer. Only raw sampleImage values establish scene-linear range.
  if(bits===32&&q.pngDepth===16&&p[144][0]<.05){
   for(const [x,rgb] of [[144,[.018,.036,.053]],[240,[.3,.248,.184]],[95,frame===F?[.1,.1,.1]:[0,0,0]],[382,frame===F?[.1,.001,.04]:[0,0,0]]])
    rgb.forEach((v,i)=>A.ok(Math.abs(p[x][i]-v)<.00025,'32 bpc PNG chart gain or timing differs at '+x+' channel '+i));
   q.whiteReference=.1;
  }else{A.ok(frame===F?p[95][0]>.9:p[95][0]<.05,'missing edge pulse');q.whiteReference=1;}
 }else if(mode==='half'){
  for(const x of spots)A.ok(Math.abs(p[x][3]-.5)<=.006,'raw half alpha not calibrated');
 }else if(mode==='clear'){
  for(const x of spots)A.equal(p[x][3],0,'missing transparency');
 }else if(mode==='edge'){
  A.equal(p[5][3],0);A.equal(p[379][3],0);A.equal(p[144][3],1);A.equal(p[240][3],1);
 }
}
function parseFloatPoints(response,stamp,points,frame=F){
 A.ok([15,17,F,20].includes(frame));A.equal(response.bpc,32);A.equal(response.frame,frame);A.deepEqual(response.points,points);
 if(response.error)return {valid:false,error:response.error};
 const q=String(response.text||'').split('|');
 if(q.length!==2||q[0]!==stamp)return {valid:false,error:'未收到对应的浮点标记'};
 const arr=q[1].split(',');
 if(arr.length!==4*points.length||arr.some(t=>!t.trim()||!Number.isFinite(Number(t))))return {valid:false,error:'浮点回读为空或者含非数值'};
 return {valid:true,spots:Object.fromEntries(points.map((x,i)=>[names[spots.indexOf(x)],arr.slice(4*i,4*i+4).map(Number)]))};
}
function floatStatus(s){
 if(!s||!s.black||!s.high||!s.negative||!s.grey)return {readable:false};
 const rgb=x=>x.slice(0,3);
 return {readable:true,opaque:Object.values(s).every(v=>Math.abs(v[3]-1)<1e-5),black:rgb(s.black).every(v=>Math.abs(v)<1e-5),
  high:rgb(s.high).some(v=>v>1.001),negative:rgb(s.negative).some(v=>v<-.001),values:s};
}
function flags(raw,q){
 const issues=[];
 for(const f of q.frames){
  const v=f.delta;
  if(f.mode==='opaque'&&v.solidLoss)issues.push(f.key+' 原不透明像素丢失覆盖');
  if(f.mode==='half'&&v.overOneCode)issues.push(f.key+' 半透明变化超过一个量化级');
  if(f.mode==='clear'&&v.max>0)issues.push(f.key+' 全透明出现覆盖');
  if(f.mode==='edge'&&v.exterior>0)issues.push(f.key+' 距羽化区较远的外侧出现覆盖');
  if(f.mode==='edge'&&v.center>0)issues.push(f.key+' 内部覆盖改变');
  if(['zero','first','last','outside','removed'].includes(f.key)&&(v.different||v.rgbMAE8>0))issues.push(f.key+' 未还原原片');
 }
 if(q.bits===32){
  if(!raw?.readable||!raw.high||!raw.negative||!raw.black||!raw.opaque)issues.push('浮点基准不可用，不能判断高低范围');
  else if(!q.float?.readable)issues.push('浮点回读失败');
  else{
   if(!q.float.high)issues.push('超白色块在采样点不再高于 1');
   if(!q.float.negative)issues.push('负值色块在采样点未见负值');
   if(!q.float.black)issues.push('纯黑中心不再为零');
   if(!q.float.opaque)issues.push('浮点不透明中心的覆盖变化');
  }
 }
 return issues;
}
module.exports={W,H,F,spots,names,profiles,flagged,pilot,options,identify,compare,baseline,parseFloatPoints,floatStatus,flags};
