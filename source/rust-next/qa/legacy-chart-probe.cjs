'use strict';
// One isolated layer is created by the product in a disposable BPC chart.
// Toggle only the generated native effects for ONE read, restoring all flags
// and the optional Echo scalar in a finally block before the next operation.
const {A,fs,path,child}=require('./legacy-plan.cjs'),{randomUUID}=require('node:crypto');
const bpc=require('./legacy-bpc-host.cjs'),pixel=require('./legacy-bpc-metric.cjs');
function options(group){
 A.ok(['probe','probe-pilot'].includes(group));
 const cards=pixel.options('32','ten').cards;
 const pilot=['interlace_comb','gl-crt-phosphor','ov-slice-band'];
 return {group,cards:group==='probe'?cards:cards.filter(c=>pilot.includes(c.type)),depths:[32,16,8]};
}
function diagnostic(x,target,sample,frame){
 function check(v,msg){if(!v)throw Error(msg);}
 check(target&&target.id===x.target.id&&target.adjustmentLayer&&target.enabled,'private adjustment target required');
 var effects=target.property('ADBE Effect Parade'),list=[],fx=[],off=[],i,f,all=String.fromCharCode(24503,33433)+' '+String.fromCharCode(183)+' ';
 var tag=all+String.fromCharCode(30011,38754)+' '+String.fromCharCode(183)+' ',echo=null,prop=null,prev=0;
 for(i=1;i<=effects.numProperties;i++){
  f=effects.property(i);if(f.name.indexOf(tag)!==0)continue;
  check(f.enabled,'generated effect already disabled');
  list.push([i,f.matchName,f.name]);fx.push(f);
  if(f.matchName==='ADBE Echo'){check(!echo,'duplicate Echo');echo=f;}
 }
 check(list.length>0&&list.length<=28,'expected an owned native effect chain');
 if(x.query==='names')return {effects:list,layer:target.id,uid:x.target.uid};
 check(x.chain&&x.chain.length===list.length,'stale effect chain');
 for(i=0;i<list.length;i++)check(list[i][0]===x.chain[i][0]&&list[i][1]===x.chain[i][1]&&list[i][2]===x.chain[i][2],'effect order changed');
 check(x.query==='float'||x.query==='png','wrong probe');
 check(x.mode==='opaque'||x.mode==='half','wrong plate mode');
 check(x.mask==='all'||x.mask==='without'||x.mask==='only'||x.mask==='flat'||x.mask==='noWave','unsupported mask');
 if(x.mask==='only'||x.mask==='without')check(x.index>=0&&x.index<fx.length&&Math.floor(x.index)===x.index,'wrong effect number');
 var result,scale=null,disabled;
 try{
  for(i=0;i<fx.length;i++){
   f=fx[i];
   disabled=x.mask==='flat'||(x.mask==='only'&&x.index!==i)||(x.mask==='without'&&x.index===i)||(x.mask==='noWave'&&f.matchName==='ADBE Wave Warp');
   if(disabled){off.push(f);f.enabled=false;check(!f.enabled,'native bypass refused');}
  }
  if(x.normalize){
   check(echo&&x.mask==='all','Echo only');
   var count=echo.property('ADBE Echo-0002'),decay=echo.property('ADBE Echo-0004');
   check(count&&count.value===2&&decay&&Math.abs(decay.value-0.46)<0.0001,'unexpected Echo recipe');
   var value=echo.property('ADBE Echo-0003');
   check(value&&!value.numKeys&&!value.expression&&Math.abs(value.value-1)<0.00001,'Echo was edited');
   prev=value.value;prop=value;prop.setValue(1/(1+decay.value+decay.value*decay.value));scale=prop.value;
  }
  result=x.query==='float'?sample():frame();
 }finally{
  if(prop)prop.setValue(prev);
  for(i=off.length-1;i>=0;i--)off[i].enabled=true;
 }
 for(i=0;i<fx.length;i++)check(fx[i].enabled,'failed to restore enabled state');
 if(prop)check(Math.abs(prop.value-prev)<0.000001,'failed to restore Echo');
 return {result:result,effects:list,disabled:off.length,scale:scale,restored:true};
}
function source(x){
 const text=bpc.source(x),anchor="if(x.op==='frame')result=frame();";
 A.equal(text.split(anchor).length,2,'BPC 模板已变化，停止生成旁路脚本');
 if(x.op!=='probe')return text;
 return text.replace(anchor,()=>"if(x.op==='probe')result=("+diagnostic.toString()+")(x,target,sample,frame);else "+anchor);
}
async function stableFile(file,delay){
 // AE can acknowledge a frame before opening its PNG. Observe that exact
 // path only. There is intentionally no render or transport retry here.
 let prev=0,waited=0;
 for(;;){
  try{
   const st=fs.lstatSync(file);A.ok(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1);
   if(st.size>=48&&st.size===prev){
    const bytes=fs.readFileSync(file);
    if(bytes.length===st.size&&bytes.toString('hex',bytes.length-12)==='0000000049454e44ae426082')return pixel.identify(file,bytes.length);
   }
   prev=st.size;
  }catch(e){
   if(!['ENOENT','EBUSY','EPERM','EACCES'].includes(e.code))throw e;
   prev=0;
  }
  if(waited>=60000)break;
  const step=waited<2000?45:200;
  await delay(step);waited+=step;
 }
 throw Error('图片尚未完整落盘。保留回执，不重发。');
}
async function run(api){
 const {env,report,plan,loc,invoke,command,record,check,delay,flag}=api;
 const short=n=>+n.toFixed(7),F=18,points=[240,336];
 async function readFloat(fields){
  const stamp=randomUUID().replace(/-/g,'').slice(0,12),args={stamp,frame:F,points,mode:'opaque',query:'float',...fields};
  const res=await invoke(fields?'probe':'sample',args),v=fields?res.result:res;
  if(fields){A.equal(res.restored,true);A.deepEqual(res.effects,fields.chain);}
  A.equal(v.epoch,env.epoch);A.deepEqual(v.target,env.target);A.equal(v.comp,env.ids.shot);
  const q=pixel.parseFloatPoints(v,stamp,points);A.ok(q.valid,q.error);
  return q.spots;
 }
 async function image(id,mode,fields){
  const output=child(loc.proof,'b'+env.beforeBits+'-'+id+'-'+mode+'.png');A.ok(!fs.existsSync(output));
  const args={output,mode,frame:F,query:'png',...fields},res=await invoke(fields?'probe':'frame',args),v=fields?res.result:res;
  if(fields){A.equal(res.restored,true);A.deepEqual(res.effects,fields.chain);}
  A.equal(v.epoch,env.epoch);A.deepEqual(v.target,env.target);A.equal(v.comp,env.ids.shot);A.equal(v.bpc,env.beforeBits);
  A.equal(path.resolve(v.output).toLowerCase(),output.toLowerCase());
  const q=await stableFile(output,delay);q.summary.bytesAtReply=v.bytes;report.frames++;return q;
 }
 for(const bits of plan.depths){
  if(bits!==env.beforeBits){
   const r=await invoke('depth',{bits});A.equal(r.epoch,env.epoch);A.equal(r.bpc,bits);env.beforeBits=bits;
  }
  await check();
  const raw=bits===32?await readFloat(null):null;
  if(raw){A.ok(Math.abs(raw.high[0]-3)<.005);A.ok(Math.abs(raw.negative[0]+.25)<.005);}
  const baselines={opaque:await image('raw','opaque',null),half:await image('raw','half',null)};
  record('b'+bits+'-raw',{bits,raw,opaque:baselines.opaque.summary,half:baselines.half.summary});
  for(const d of plan.cards){
   const {type,amount}=d,isEcho=type==='vhs_tape_drop'||type==='interlace_comb';
   if(bits!==32&&!isEcho)continue;
   const reply=await command('stack',{fx:type,atCti:true,scope:'full',frames:12,params:{peak:50,sustain:0,amount},
    expect:{projectKey:env.epoch,time:F/30}});
   A.equal(reply.preset,'fx-'+type);A.equal(reply.compId,env.ids.shot);A.ok(reply.instanceUid&&reply.targetId);
   env.target={type,id:reply.targetId,uid:reply.instanceUid,amount,first:12,last:23};
   const before=await check(),chain=(await invoke('probe',{query:'names'})).effects;
   const item={type,bits,params:before.params,backend:before.backend,target:{...env.target},chain,pairs:[],images:[]};
   async function floats(mask,index=-1,normalize=false){
    const actual=await readFloat({mask,index,normalize,chain}),a=amount/100;
    const derived=key=>actual[key].slice(0,3).map((v,j)=>short((v-(1-a)*raw[key][j])/a));
    const high=derived('high'),negative=derived('negative');
    const kept=high.every(v=>v>1.001)&&negative.every(v=>v<-.001);
    item.pairs.push({mask,index,normalize,effect:chain[index]||null,actual,high,negative,kept});
    return kept;
   }
   if(bits===32){
    const full=await floats('all');
    const dry=await floats('flat');
    if(!dry)flag(type,'全部旁路后仍损失正负范围');
    if(!full||!dry){
     const noWave=await floats('noWave');
     const tested=[];
     for(let i=0;i<chain.length;i++){
      if(noWave&&chain[i][1]!=='ADBE Wave Warp')continue;
      const kept=await floats('only',i);
      if(!kept)tested.push(i);
     }
     if(!tested.length)flag(type,'单效果未重现，需组合对照');
     for(const i of tested)await floats('without',i);
    }
    if(isEcho)await floats('all',-1,true);
   }
   if(isEcho){
    const idx=chain.findIndex(q=>q[1]==='ADBE Echo');A.ok(idx>=0);
    for(const mode of ['opaque','half']){
     let full=null;
     for(const [label,mask,index,normalize] of [['original','all',-1,false],['bypass','without',idx,false],['scaled','all',-1,true],['restored','all',-1,false]]){
      const q=await image(type+'-'+label,mode,{chain,mask,index,normalize});
      if(!full)full=q;
      const delta=pixel.compare(baselines[mode].image,q.image),same=pixel.compare(full.image,q.image);
      if(label==='restored'&&(same.different||same.rgbMAE8))flag(type,'恢复原链后的像素发生变化 '+mode);
      item.images.push({label,mode,...q.summary,delta,vsOriginal:same});
     }
    }
   }
   const after=await check();A.deepEqual(after.params,before.params);
   const read=await command('read',{targetId:env.target.id});A.equal(read.instanceUid,env.target.uid);A.equal(read.fx,type);
   const removed=await command('remove',{targetId:env.target.id,expectSig:read.sig});A.ok(removed.removed);env.target=null;await check();
   record('b'+bits+'-'+type,item);report.items.push(item);console.log('probe',bits,type,item.pairs.length,'pairs',item.images.length,'frames');
  }
 }
}
module.exports={source,options,run,diagnostic,stableFile};

