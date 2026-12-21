'use strict';
// This report never loads native-lib. It audits the historical sealed test outputs.
const {fs,path,A,write,playlist,inspect,csv,child,manifestSHA,current,sha}=require('./legacy-plan.cjs');
const {sequence}=require('./legacy-frames.cjs');
const os=require('node:os');
function lowPriority(){
 try{os.setPriority(process.pid,os.constants.priority.PRIORITY_BELOW_NORMAL);}catch(e){console.warn('priority unchanged',e.code);}
}
function store(root,name,data){
 const f=child(root,name),b=Buffer.from(data);
 if(!fs.existsSync(f))fs.writeFileSync(f,b,{flag:'wx'});else A.ok(fs.readFileSync(f).equals(b),'历史核验输出已有不同内容 '+f);
 return sha(b);
}
function baseline(which='all'){
 const groups=playlist(which),out=child(current,'inventory/历史工程-仅旧版核验/'+which,true);
 const rows=[],docs=[],pictures=[],controls=[];
 let frameCount=0;
 for(const g of groups){
  const source=inspect(g);
  for(const c of g.cards){
   const r=sequence(c),b=c.before,ref=c.ref;
   frameCount+=r.images.length;
   A.equal(r.stats.applied.maxPixels,ref.before);A.equal(r.stats.range.maxPixels,ref.max);
   A.equal(r.stats.opened.maxPixels,0);A.equal(r.stats.reset.maxPixels,0);A.equal(r.stats.removed.maxPixels,0);
   const edits=c.replay.edits;
   for(const e of edits){
    A.ok(e.same&&e.ok&&e.request===e.echo&&e.request===e.read);
    controls.push([g.id,c.card,c.identity.uid,e.key,e.name,e.request,e.echo,e.read]);
   }
   for(const im of r.images)pictures.push([g.id,c.card,im.name,im.f,im.reference,im.refSHA,im.refRGBA]);
   rows.push([g.parent,g.id,c.card,ref.name,ref.kind,b.comp,b.target,c.identity.uid,b.rig||'',c.identity.rigUid||'',ref.knob,ref.lo,ref.hi,ref.back,
    ref.duration.original,ref.duration.opened,r.stats.applied.maxPixels,r.stats.range.maxPixels,r.stats.opened.maxPixels,r.stats.reset.maxPixels,r.stats.removed.maxPixels]);
  }
  docs.push({group:g.id,parent:g.parent,...source,manifest:g.proof});
  console.log(g.id,'historical PNG',frameCount,'cards',rows.length);
 }
 if(which==='all'){A.equal(frameCount,3324);A.equal(rows.length,50);A.equal(controls.length,150);}
 const digest={};
 digest.cases=store(out,'旧版实例.csv',csv(['2.8.5 工程','前轮组','卡号','名称','类型','合成','目标','UID','运镜空间','空间 UID','参数','低值','高值','还原','原标注帧数','前轮读取帧数','原效果最大变化像素','低高最大变化像素','打开残差','还原残差','移除残差'],rows));
 digest.pictures=store(out,'旧版帧指纹.csv',csv(['前轮组','卡号','阶段','合成帧','旧证据相对路径','文件 SHA256','RGBA SHA256'],pictures));
 digest.controls=store(out,'前轮回读.csv',csv(['前轮组','卡号','UID','参数','步骤','请求','响应','回读'],controls));
 const result={scope:'仅核对 2.8.5 与前轮 b9f26bb3 的历史回执、图片和封印，不计入本轮 AE 实测。',manifestSHA,
  source:'50e91b87',previous:'b9f26bb3',groups:docs,cards:rows.length,edits:controls.length,frames:rows.length*12,files:frameCount,digest};
 store(out,'旧版基准.json',JSON.stringify(result,null,2)+'\n');
 console.log(out,result.files,result.cards,result.edits);
 return result;
}
module.exports={baseline,lowPriority};
if(require.main===module){lowPriority();baseline(process.argv[2]);}
