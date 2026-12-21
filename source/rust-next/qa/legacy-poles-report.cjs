'use strict';
// Offline. Match each native call, exact output hash, frame and stack before
// classifying spatial artifacts. This file has no AE entry point.
const {A,fs,path,child,read,sha}=require('./legacy-plan.cjs'),{out}=require('../inventory/legacy-data.cjs');
const B=require('./legacy-bpc-metric.cjs'),F=require('./legacy-faultline-report.cjs'),P=require('./legacy-chart-poles.cjs');
const r=n=>+n.toFixed(7);
function poles(raw,x,compare=null,margin=0){
 for(const t of [raw,x,compare].filter(Boolean)){
  A.equal(t.width,384);A.equal(t.height,192);A.equal(raw.depth,t.depth);A.ok([3,4].includes(t.channels));
 }
 const top=raw.depth===16?65535:255,channel=(img,j,u)=>u===3&&img.channels===3?top:img.data[j*img.channels+u];
 let deepest=0,loss=0,excess=0,exterior=0,center=0,min=1,max=0,mismatch=0,alpha=0,maxDiff=0,any=0;
 const rows=[];
 for(let y=0;y<192;y++){
  let fill=0,eroded=0;
  for(let i=0;i<384;i++){
   const j=y*384+i,a=channel(raw,j,3),b=channel(x,j,3);
   if(Math.abs(b-a)>1){
    if(i<12||i>=372){fill++;exterior++;max=Math.max(max,b/top);excess+=(b-a)/top;}
    if(i>=116&&i<268){eroded++;center++;min=Math.min(min,b/top);loss+=(a-b)/top;}
   }
   if(compare){
    let d=0;
    for(let k=0;k<3;k++)d=Math.max(d,Math.abs(channel(x,j,k)-channel(compare,j,k)));
    if(d)any++;
    if(y>=margin&&y<192-margin){
     if(d>1)mismatch++;
     maxDiff=Math.max(maxDiff,d/top);
     if(Math.abs(b-channel(compare,j,3))>1)alpha++;
    }
   }
  }
  if(fill||eroded){rows.push([y,fill,eroded]);deepest=Math.max(deepest,Math.min(y+1,192-y));}
 }
 return {deepest,center,exterior,loss:r(loss),excess:r(excess),minimum:r(min),maximum:r(max),rows,
  compare:compare?{margin,mismatch,alpha,maxDiff:r(maxDiff),any}:null};
}
function inversion(base,peak,opacity){
 A.ok(opacity>0&&opacity<=100);const a=opacity/100,values=[],data={};
 for(const k of ['high','negative']){
  A.equal(base[k][3],1);A.equal(peak[k][3],1);
  data[k]=peak[k].slice(0,3).map((x,j)=>r((x-(1-a)*base[k][j])/a));values.push(...data[k]);
 }
 return {...data,constant:values.every(v=>Math.abs(v-.5)<.0001),range:r(Math.max(...values)-Math.min(...values))};
}
function verifyGuard(f,id){
 const [[name,index,prior,margin,shift,path]]=f.settings;
 A.equal(name,'guard');A.equal(index,id);A.ok(prior>=0&&prior<=4);
 A.equal(margin,f.choice==='polar-guard'?Math.ceil(1+shift*192/1000):Number(f.choice.slice(-1)));
 A.deepEqual(path,[[-8,margin],[392,margin],[392,192-margin],[-8,192-margin]]);
 return {margin,shift:r(shift)};
}
function audit(run,key){
 const report=F.load(run,key),at=f=>child(report.root,f),s=read(at('summary.json'));
 const isVR=report.group.startsWith('faultline-vr'),spec=P.options(report.group);
 A.deepEqual(s.plan,spec);A.deepEqual(s.items.map(i=>[i.type,i.bits]),spec.depths.flatMap(b=>spec.cards.map(c=>[c.type,b])));
 const rows=[],issues=[],get=f=>B.identify(at(f.file),f.bytes).image;
 for(const it of s.items){
  const {bits,type,target,observation:q,frames}=it,raw=read(at('b'+bits+'-raw.json'));
  const choices=P.choices(spec,bits,type,q),vr=q.layers.find(v=>v[1]===P.VR)?.[0];
  const invert=q.layers.find(v=>v[1]==='ADBE Invert')?.[0];
  A.deepEqual(frames.map(v=>[v.choice,v.key]),choices.flatMap(v=>v.keys.map(k=>[v.choice,k])));
  const peak=k=>frames.find(v=>v.choice===k&&v.key==='peak');
  const edge=k=>frames.find(v=>v.choice===k&&v.key==='edge');
  const refs=isVR?{edge:get(raw.refs.edge),full:get(edge('full')),peak:get(peak('full'))}:null;
  for(const {choice} of choices){
   const group=frames.filter(f=>f.choice===choice),p=peak(choice),e=edge(choice),local=[];
   for(const f of group){
    if(f.mode==='opaque'&&f.delta.solidLoss)local.push(f.key+' 不透明底漏出');
    if(f.mode==='half'&&f.delta.worst>.0001)local.push('半透明偏差超过万分之一');
    if(f.mode==='clear'&&f.delta.max>0)local.push('全透明底增厚');
    if(['first','last'].includes(f.key)&&(f.delta.different||f.delta.rgbMAE8))local.push(f.key+' 旁路有变化');
    if(choice.startsWith('polar-'))verifyGuard(f,vr);
    if(choice.startsWith('invert-')){
     const [[n,i,v,mode]]=f.settings;A.equal(n,'blend');A.equal(i,invert);
     A.ok(v>=0&&v<=100);A.equal(mode,choice==='invert-half'?50:choice==='invert-clean'?100:0);
    }
   }
   const info=e&&choice.startsWith('polar-')?verifyGuard(e,vr):null;
   const spatial=e?poles(refs.edge,get(e),refs.full,info?.margin||0):null;
   if(spatial){A.equal(spatial.center,e.delta.center);A.equal(spatial.exterior,e.delta.exterior);}
   const opaque=isVR&&p?poles(get(raw.refs.peak),get(p),refs.peak,info?.margin||0).compare:null;
   if(info&&p){
    if(spatial.center||spatial.exterior)local.push('中央或外侧仍有变化');
    if(spatial.compare.mismatch||spatial.compare.alpha||opaque.mismatch)local.push('指定行以外影响成像');
   }
   const sample=it.floats.find(v=>v.key===choice);
   const stats=sample?inversion(raw.before,sample.values,p.opacity):null;
   if(isVR&&stats&&(!stats.high.every(v=>v>1)||!stats.negative.every(v=>v<0)))local.push('检测点符号或超白丢失');
   if(!isVR&&stats){
    if(choice==='full'&&stats.constant)local.push('实卡分支所有样本都为 0.5');
    if(choice==='invert-half'&&!stats.constant)local.push('半档未复现 .5 取消');
   }
   const row={bits,type,choice,uid:target.uid,info,spatial,opaque,stats,issues:local,
    blend:p?.settings?.find(v=>v[0]==='blend')?.[2],files:group.map(v=>v.file)};
   rows.push(row);for(const msg of local)issues.push({bits,type,choice,msg});
  }
 }
 return {key,frames:s.frames,tickets:report.tickets,flags:report.flags,session:report.session,project:report.project,group:report.group,rows,issues,hashes:report.hashes};
}
function write(key,name,md,data){
 const body={script:sha(fs.readFileSync(__filename)),...data};
 const docs={'试验对照.md':md.join('\n')+'\n','原始指标.json':JSON.stringify(body,null,2)+'\n'};
 const dir=path.join(out,name+'-'+key.replace('/','-')+'-'+sha(JSON.stringify(docs)).slice(0,12)),check=process.argv.includes('--check');
 if(!check)fs.mkdirSync(dir,{recursive:true});
 for(const [k,v]of Object.entries(docs)){
  const f=path.join(dir,k);if(check||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(v));else fs.writeFileSync(f,v,{flag:'wx'});
 }
 console.log(dir,data.issues.length);
}
function main(){
 const [run,key]=process.argv.slice(2),d=audit(run,key),vr=d.group.startsWith('faultline-vr'),name=vr?'色差极区':'反相门控';
 const lines=['# '+name+'试验','','已核对 '+d.frames+' 张受控图，运行时 '+d.flags.length+' 个提示，独立像素检查 '+d.issues.length+' 个提示。仅用于定位。',''];
 if(vr)lines.push('左右各 12 列的原片应为透明，中央 152 列应为实心。极区深度从上下边缘向内计行。变化按一个 PNG 量化单位以上统计。保留上下指定行以外的原效果，不裁图，不改变输入图层和相机。','',
  '|位深|效果|分支|上下保护行|最深异常行|中央损伤|外圈增加|中央最低 Alpha|外圈最高 Alpha|区外 RGB 差 / Alpha 差|不透明图区外 RGB 差|',
  '|---|---|---|---:|---:|---:|---:|---:|---:|---|---:|');
 else lines.push('32 位采用两个 sampleImage 探点跨 RGB 共六个通道，按实际调整层不透明度还原原生滤镜分支。数值低于 0 或高于 1 可为原生负片。单独 50% 反相会把任意输入压至 0.5；须另查实卡是否落在此处。8 位图像与票据存档，8 位没有同等浮点读数。','',
  '|位深|效果|分支|原始反相混合|超白分支 R|负值分支 R|六通道极差|均接近 0.5|',
  '|---|---|---|---:|---:|---:|---:|---|');
 for(const row of d.rows){
  const {type,bits,choice,spatial:t,stats:v}=row;
  const cols=vr?[row.info?.margin,t.deepest,t.center,t.exterior,t.minimum,t.maximum,t.compare.mismatch+' / '+t.compare.alpha,row.opaque?.mismatch]:
   [row.blend,v?.high[0],v?.negative[0],v?.range,v?v.constant?'是':'否':'—'];
  lines.push('|'+[bits,type,choice,...cols].map(v=>v??'—').join('|')+'|');
 }
 lines.push('');for(const x of d.issues)lines.push('- '+[x.bits,x.type,x.choice,x.msg].join(' '));
 write(key,name,lines,d);
}
module.exports={audit,poles,inversion,verifyGuard};if(require.main===module)main();
