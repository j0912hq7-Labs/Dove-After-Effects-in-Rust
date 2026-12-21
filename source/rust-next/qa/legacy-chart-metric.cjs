'use strict';
const {fs,path,A,sha}=require('./legacy-plan.cjs'),png=require('../Dove/js/png.js');
const W=640,H=360,F=18,first=10,last=25,frames=[9,10,14,18,22,25,26];
const keys=['flash','leak','glow','slices','blur'];
const sequence=(n)=>Array.from({length:n+1},(_,i)=>i);
const round=v=>+v.toFixed(8);
function overlayChart(){
 const a=[],colors=[[0,0,0],[.09,.03,.18],[.17,.35,.23],[.16,.24,.72],[.41,.41,.41],[.78,.57,.29],[.9,.91,.87],[.22,.075,.25],[1,1,1],[.05,.15,.3]];
 for(let i=0;i<10;i++)a.push(['band'+i,i*64,0,64,H,colors[i]]);
 a.push(['upper',0,69,640,7,[.86,.62,.25]],['lower',0,266,640,10,[.01,.13,.41]],['pin',304,114,5,131,[1,1,1]],
  ['edgewhite',0,0,5,H,[1,1,1]],['edgepink',636,0,4,H,[1,.01,.35]],['top',0,0,W,4,[.25,1,.17]],['bottom',0,356,W,4,[.1,.63,1]]);
 return {name:'overlay',a};
}
function options(group='overlay'){
 A.ok(['overlay','overlay-pilot','overlay-all','bands','bands-pilot'].includes(group),'未知检测组');
 if(group.startsWith('bands'))return require('./legacy-chart-bands.cjs').options(group);
 const all=group==='overlay-all',pilot=group==='overlay-pilot';
 return {group,cards:pilot?['blur']:keys,charts:[overlayChart()],frames,
  intensity:all?sequence(200):(pilot?[0,100,200]:[0,17,55,73,100,101,125,150,175,199,200]),
  blur:all?sequence(300):(pilot?[0,100,300]:[0,50,100,150,200,250,300])};
}
function identify(file,bytes){
 const info=fs.lstatSync(file);A.ok(info.isFile()&&!info.isSymbolicLink()&&info.nlink===1&&info.size>=48);
 bytes=bytes||fs.readFileSync(file);A.equal(info.size,bytes.length);
 A.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');A.equal(bytes.toString('hex',bytes.length-8),'49454e44ae426082');
 const image=png.decode(bytes);A.equal(image.width,W);A.equal(image.height,H);
 A.equal(image.depth,8);A.ok([3,4].includes(image.channels));
 const data=Buffer.allocUnsafe(W*H*4),source=image.data;
 let min=255,alpha=0,edge=0,black=0,lit=0;
 for(let j=0,i=0,k=0;j<W*H;j++,i+=image.channels,k+=4){
  data[k]=source[i];data[k+1]=source[i+1];data[k+2]=source[i+2];data[k+3]=image.channels===4?source[i+3]:255;
  if(data[k+3]<255){alpha++;const x=j%W;if(x<8||x>=W-8||j<8*W||j>=W*(H-8))edge++;}
  min=Math.min(min,data[k+3]);
  if(data[k]+data[k+1]+data[k+2]<6)black++;
  if(data[k]+data[k+1]+data[k+2]>750)lit++;
 }
 return {data,meta:{file:path.basename(file),bytes:bytes.length,sha:sha(bytes),rgba:sha(data),alpha,edge,min,black,lit}};
}
async function completed(file,delay=ms=>new Promise(r=>setTimeout(r,ms))){
 // AE may acknowledge the render with a transient length of -1. Require
 // a complete IEND and two consecutive, equal final lengths on disk.
 let prev=0;
 for(let i=0;i<180;i++){
  if(fs.existsSync(file)){
   const st=fs.lstatSync(file);A.ok(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1,'非独立的试验帧');
   if(st.size>=48&&st.size===prev){
    const raw=fs.readFileSync(file);
    if(raw.length===st.size&&raw.toString('hex',raw.length-8)==='49454e44ae426082')return identify(file,raw);
   }
   prev=st.size;
  }
  await delay(45);
 }
 throw Error('PNG 未能稳定写完 '+path.basename(file)+'。请核对已有回执，不重发。');
}
function compare(a,b){
 A.equal(a.length,W*H*4);A.equal(b.length,a.length);
 let changed=0,mae=0,worst=0,alpha=0,middle=0;
 for(let i=0;i<a.length;i+=4){
  const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
  if(d){changed++;mae+=d;worst=Math.max(worst,d);if(i>=W*90*4&&i<W*270*4)middle++;}
  if(a[i+3]!==b[i+3])alpha++;
 }
 return {changed,middle,alpha,worst,mae:round(mae/(W*H*3))};
}
function bell(f){
 if(f<=10||f>=25)return 0;
 const x=1-Math.abs(f-18)/8;
 let l=0,r=1;
 for(let i=0;i<56;i++){const b=(l+r)*.5;if(b*(1.5+b*(b-1.5))<x)l=b;else r=b;}
 return r*r*(3-2*r);
}
function expected(t,p,f){
 const q=bell(f),a=p.intensity50/100,b=p.blur50/100;
 const result={opacity:a*q>0?100:0};
 if(t==='flash'){
  [8,13,18].forEach((j,i)=>{
   result['ADBE Exposure2-'+String(j).padStart(4,'0')]=Math.min(4,3*q*q*a);
   result['ADBE Exposure2-'+String(j+1).padStart(4,'0')]=Math.min(1,.12*p.tint50[i]*q*q*a);
  });
 }else if(t==='leak'){
  const diag=Math.hypot(W,H),dist=diag*.72*((f-10)/15-.5),r=p.angle50*Math.PI/180;
  const pos=[W/2+dist*Math.cos(r),H/2+dist*Math.sin(r)];
  result.opacity=Math.min(100,100*q**1.2*a);result['ADBE Ramp-0001']=pos;
  result['ADBE Ramp-0003']=[pos[0]+diag*.45,pos[1]];
 }else if(t==='glow'){
  result['ADBE Glo2-0002']=165;result['ADBE Glo2-0003']=22;result['ADBE Glo2-0004']=.85*a*q;
 }else if(t==='slices'){
  result['ADBE Offset-0001']=[W/2+(f<18?1:-1)*W*.06*a*q,H/2];
 }else if(t==='blur'){
  result.opacity=a*q*b>0?100:0;
  result['ADBE Gaussian Blur 2-0001']=Math.min(300,W*.025*b*q*a);
  result['ADBE Gaussian Blur 2-0002']=p.style50+1;
  result['ADBE Gaussian Blur 2-0003']=0;
  const pad=Math.ceil(Math.max(W*.04,1.6*Math.min(300,W*(.025*a*p.blur50/100))))+4;
  result['ADBE Tile-0004']=Math.ceil(100+200*pad/W);
  result['ADBE Tile-0005']=Math.ceil(100+200*pad/H);result['ADBE Tile-0006']=1;
 }
 return result;
}
function flags(t,p,f,image,read,delta,identical){
 const issues=[];
 if(read?.errors?.length)issues.push('原生表达式报错');
 if(image.alpha)issues.push('不透明底图出现额外透明 '+image.alpha+'，边缘 '+image.edge);
 if(image.black>=W*H*.98)issues.push('近乎全黑');
 if(identical&&(delta.changed||delta.alpha))issues.push('应恢复原帧但存在差异');
 if(!identical&&p?.response50===1&&p.intensity50>=55&&f===F&&(t!=='blur'||p.blur50>=50)&&!delta.changed)issues.push('非零档无变化');
 if(!p?.response50||f<first||f>last)return issues;
 const values=read?.values||{},target=expected(t,p,f);
 for(const [key,v] of Object.entries(target)){
  const a=[].concat(v),b=[].concat(values[key]);
  if(a.length>b.length||a.some((n,i)=>!Number.isFinite(b[i])||Math.abs(b[i]-n)>.003))
   issues.push('原生值不符 '+key+' 期望 '+JSON.stringify(v)+' 实得 '+JSON.stringify(values[key]));
 }
 if(t==='slices'&&(!read.masks.length||read.masks.some(m=>!m.closed||m.vertices.length!==4)))issues.push('切片缺少闭合遮罩');
 if(t==='blur'&&read.effects.map(x=>x[0]).join('/')!=='ADBE Tile/ADBE Gaussian Blur 2')issues.push('柔焦补边顺序或效果数异常');
 return issues;
}
module.exports={W,H,F,frames,base:keys,options,overlayChart,completed,identify,compare,bell,expected,flags};

