'use strict';
// Offline. Integrate the displaced red step across each row. The pulse
// moves within that window, so its area cancels. Its centroid is a second
// witness. The feathered input uses alpha moments instead of colour.
const {A,fs,path,child,sha,read}=require('./legacy-plan.cjs');
const {out}=require('../inventory/legacy-data.cjs'),metric=require('./legacy-bpc-metric.cjs');
const {load}=require('./legacy-faultline-report.cjs');
const rounded=n=>+n.toFixed(5);
function shift(raw,pic,opacity,key,expected,pitch,duty){
 A.ok(opacity>0&&opacity<=100);const mix=opacity/100;
 A.equal(raw.width,384);A.equal(raw.height,192);A.equal(raw.depth,pic.depth);
 A.equal(pic.width,raw.width);A.equal(pic.height,raw.height);
 const top=raw.depth===16?65535:255,matte=key==='edge',pulse=['peak','half'].includes(key);
 const get=(im,x,y)=>matte&&im.channels===3?1:im.data[(384*y+x)*im.channels+(matte?3:0)]/top;
 const rows=[],miss=[],extra=[],disagree=[];let on=0,moved=0,largest=0;
 for(let y=0;y<192;y++){
  const input=x=>get(raw,x,y);
  const branch=x=>(get(pic,x,y)-(1-mix)*input(x))/mix;
  const active=y%pitch<duty,target=active?expected:0;
  let dx,secondary=null,width=null;
  function center(sample,min,max,bias){
   let w=0,v=0;
   for(let x=min;x<max;x++){const e=Math.max(0,sample(x)-bias);v+=x*e;w+=e;}
   return w>1e-5?v/w:null;
  }
  if(matte){
   const a=center(input,0,384,0),b=center(branch,0,384,0);
   A.ok(a!==null);dx=b===null?null:b-a;
  }else{
   const step=input(158)-input(34);A.ok(step>.003);
   let mass=0;
   for(let x=34;x<=158;x++)mass+=input(x)-branch(x);
   dx=mass/step;
   if(pulse){
    const a=center(input,34,159,input(158)),b=center(branch,34,159,branch(158));
    A.ok(a!==null);secondary=b===null?null:b-a;
    if(secondary===null||Math.abs(secondary-target)>1.25)disagree.push(y);
   }else{
    let a,b;
    for(let x=34;x<=158;x++){
     const level=(branch(x)-input(34))/step;
     if(a===undefined&&level>.1)a=x;
     if(b===undefined&&level>.9)b=x;
    }
    if(a!==undefined&&b!==undefined)width=b-a;
   }
  }
  if(active)on++;
  if(dx!==null&&Math.abs(dx)>1)moved++;
  if(dx===null||Math.abs(dx-target)>1)(active?miss:extra).push(y);
  if(dx!==null)largest=Math.max(largest,Math.abs(dx-target));
  rows.push({y,active,target:rounded(target),dx:dx===null?null:rounded(dx),pulse:secondary===null?null:rounded(secondary),width});
 }
 const widths=rows.map(v=>v.width).filter(Number.isFinite);
 return {on,moved,miss,extra,disagree,maxError:rounded(largest),width:widths.length?rounded(widths.reduce((a,b)=>a+b,0)/widths.length):null,rows};
}
function checkShape(r,p){
 const {index,path:v,center,axis,repeat,radius}=r;
 A.equal(index,1);A.equal(axis,2);A.equal(repeat,1);
 A.ok(Math.abs(radius-p.bandTrail*.1)<.002);A.ok(Math.abs(center[0]-(192-384*.0015*p.bandShift))<.01);A.ok(Math.abs(center[1]-96)<.01);
 const pitch=p.bandWidth,duty=Math.max(1,Math.round(pitch*.38));
 const list=[[-12,0]];let last;
 for(let y=0;y<192;y+=pitch){last=y+duty;list.push([-8,y],[392,y],[392,last],[-8,last]);}
 list.push([-12,last]);
 A.equal(v.length,list.length);v.forEach(([x,y],i)=>{A.ok(Math.abs(x-list[i][0])<.01&&Math.abs(y-list[i][1])<.01);});
 return {pitch,duty};
}
function validate(run,key){
 const report=load(run,key);A.equal(report.group,'faultline-bands');
 const at=f=>child(report.root,f),summary=read(at('summary.json'));
 const readFrame=f=>metric.identify(at(f.file),f.bytes).image;
 const rows=[],issues=[];
 A.deepEqual(summary.items.map(t=>t.bits),[32,16]);A.equal(report.frames,52);
 for(const item of summary.items){
  const {bits,params:p,observation:q}=item,refs=read(at('b'+bits+'-raw.json')).refs;
  A.equal(item.type,'ov-slice-band');A.equal(p.bandWidth,52);A.equal(p.bandShift,42);A.equal(p.bandTrail,24);
  const {pitch,duty}=checkShape(q.bands,p);
  const selected=['full','no-'+q.box,'off'];A.equal(item.frames.length,18);
  for(const choice of selected)for(const key of ['before','peak','after','half','edge','clear']){
   const itemFrame=item.frames.find(v=>v.choice===choice&&v.key===key);A.ok(itemFrame);
   const {delta:d,mode,frame,opacity}=itemFrame;let result=null;
   const flags=[];
   if(mode==='opaque'&&d.solidLoss)flags.push('不透明底漏出');
   if(mode==='half'&&d.overOneCode)flags.push('半透明覆盖变化');
   if(mode==='clear'&&d.max>0)flags.push('清空区增厚');
   if(choice==='off'){
    if(d.different||d.rgbMAE8)flags.push('旁路未还原');
   }else if(mode!=='clear'){
    const expected=384*.0015*p.bandShift*(frame<17.5?1:-1);
    result=shift(readFrame(refs[key]),readFrame(itemFrame),opacity,key,expected,pitch,duty);
    if(result.miss.length)flags.push('漏移、距离或方向异常 '+result.miss.length+' 行');
    if(result.extra.length)flags.push('误移 '+result.extra.length+' 行');
    if(result.disagree.length)flags.push('脉冲重心异常 '+result.disagree.length+' 行');
   }
   const row={bits,key,frame,choice,opacity,flags,result};
   for(const issue of flags)issues.push({bits,choice,key,issue});
   rows.push(row);
  }
  for(const key of ['before','after']){
   const pair=rows.filter(v=>v.bits===bits&&v.key===key&&v.result);
   A.equal(pair.length,2);
   if(!(pair[0].result.width>pair[1].result.width+.5))issues.push({bits,key,issue:'没有测出独立拖尾宽度'});
  }
 }
 return {key,frames:report.frames,flags:report.flags,rows,issues,hashes:report.hashes,session:report.session,project:report.project};
}
function main(){
 const [run,key]=process.argv.slice(2),data=validate(run,key);
 const rows=['# 原生光栅条带对照','',
  '在 384×192 临时色卡上逐行测移。每 52 行中的前 20 行横移，峰值前向右 24.192 像素，之后向左。分别测量正常卡、关闭水平拖尾和全部旁路。红色阶跃的积分、白色脉冲的重心以及透明边缘的重心分别复核。','',
  '检查 '+data.frames+' 帧，脚本告警 '+data.flags.length+' 条，独立画面复核告警 '+data.issues.length+' 条。','',
  '|位深|滤镜状态|画面|指定行|移动行|错移或漏移|区外误移|白脉冲异常|最大距离偏差|阶跃宽度|',
  '|---|---|---|---:|---:|---:|---:|---:|---:|---:|'];
 for(const r of data.rows)if(r.result){
  const m=r.result;rows.push('|'+[r.bits,r.choice,r.key,m.on,m.moved,m.miss.length,m.extra.length,m.disagree.length,m.maxError,m.width??'—'].join('|')+'|');
 }
 rows.push('');for(const q of data.issues)rows.push('- '+[q.bits,q.key,q.choice||'',q.issue].join(' '));
 const docs={'条带回读.md':rows.join('\n')+'\n','逐行像素.json':JSON.stringify({script:sha(fs.readFileSync(__filename)),...data},null,2)+'\n'};
 const dest=path.join(out,'原生条带-'+key.replace('/','-')+'-'+sha(JSON.stringify(docs)).slice(0,12)),verify=process.argv.includes('--check');
 if(!verify)fs.mkdirSync(dest,{recursive:true});
 for(const [k,t]of Object.entries(docs)){const f=path.join(dest,k);if(verify||fs.existsSync(f))A.equal(sha(fs.readFileSync(f)),sha(t));else fs.writeFileSync(f,t,{flag:'wx'});}
 console.log(dest,data.issues.length);
}
module.exports={checkShape,shift,validate};if(require.main===module)main();
