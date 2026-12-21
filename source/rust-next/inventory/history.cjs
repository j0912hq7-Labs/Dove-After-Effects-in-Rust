'use strict';
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {prev,rel,out,root,sha}=require('./legacy-data.cjs');
const {readAt,cite}=require('./legacy-index.cjs');
// Quote-aware CSV reader with physical line numbers for original evidence.
function rows(text,origin){
  let q=false,k='',r=[],line=1,start=1,header=null;
  const records=[];
  function finish(){
    r.push(k);
    if(r.length>1||r[0]){
      if(!header)header=r;
      else{
        assert.equal(r.length,header.length,origin+'#L'+start);
        records.push({source:origin+'#L'+start,data:Object.fromEntries(header.map((v,i)=>[v,r[i]]))});
      }
    }
    k='';r=[];start=line+1;
  }
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"'){
      if(q&&text[i+1]==='"'){k+='"';i++;}else q=!q;
    }else if(ch===','&&!q){r.push(k);k='';}
    else if(ch==='\r'&&!q)continue;
    else if(ch==='\n'){if(q)k+=ch;else finish();line++;}
    else k+=ch;
  }
  if(q)throw Error('未闭合的 CSV 引号 '+origin);
  if(k||r.length)finish();
  return records;
}
function history(){
  const controls=new Map(),byCard=new Map(),columns=[], failures=[], counts={};
  const specs=[
    ['61项逐卡实测.csv',61,'ID',null,'早期 61 项'],
    ['逐项调参实测.csv',104,'效果 ID','内部名','早期调参'],
    ['新版逐项调参实测.csv',104,'效果 ID','内部名','新版调参'],
    ['旧工程迁移修前.csv',50,'卡名 ID','参数 ID','旧工程修前'],
    ['旧工程迁移逐卡.csv',50,'卡名 ID','参数 ID','旧工程复验'],
    ['逐格调节复验.csv',808,'卡片','参数','逐格复验'],
    ['proof-live/ae407-full-audit.csv',35,'tag',null,'R26 画面'],
    ['proof-live/ae407-direct-comparison.csv',35,'原卡编号',null,'R25→26']
  ];
  for(const [file,n,idKey,controlKey,round] of specs) {
    const target=path.join(prev,file),items=rows(readAt(target).text,rel(target));
    assert.equal(items.length,n,file);
    counts[file]=n;
    for(const {source,data:r} of items){
      const id=r[idKey],key=controlKey?r[controlKey]:'';
      const engine=r.引擎内容标识||(round==='R26 画面'?'1998a2e0':round==='R25→26'?'974037e7 → 1998a2e0':'源表未标');
      const run=r.证据目录||r.实测记录||r.证据||(round==='R26 画面'?'ae407':round==='R25→26'?'ae406 → ae407':'');
      assert.ok(id,file+' 缺失 ID');
      const entry={round,source,id,key,engine,run,data:r};
      columns.push(entry);
      if(!byCard.has(id))byCard.set(id,[]);
      byCard.get(id).push(entry);
      if(key){
        const ident=id+'|'+key;
        if(!controls.has(ident))controls.set(ident,[]);
        controls.get(ident).push(entry);
      }
      const notes=[];
      if(round.startsWith('旧工程')){
        for(const label of ['重开残差峰值','复位残差峰值','移除残差峰值'])if(+r[label])notes.push(label+' '+r[label]);
        for(const label of ['数值差异项','缺失项'])if(r[label])notes.push(label+' '+r[label]);
        if(r.旧时长!==r.新时长)notes.push('时长 '+r.旧时长+' → '+r.新时长);
        for(const label of ['同一实例','回读一致','参数恢复'])if(r[label]!=='1')notes.push(label+' '+r[label]);
      }else if(round.includes('调参')){
        if(+r.不同像素最大值===0)notes.push('高低档变化像素为零');
        if(r.宿主回读一致!=='是'||r.复位原图!=='是')notes.push('回读或复位未确认');
      }else if(round==='早期 61 项'){
        if(+r.归零残差像素>0)notes.push('归零残差像素 '+r.归零残差像素);
      }else if(round==='R26 画面'){
        if(+r.bypass||+r.alpha||r.reset!=='true')notes.push('旁路、透明度或恢复异常');
        if(+r.peak!==61)notes.push('该表峰值 '+r.peak+'，与参考第 61 帧分离，需复核峰值定义');
      }else if(round==='R25→26'&&r.三帧总差异回落的档位)notes.push('三帧总差异回落档位 '+r.三帧总差异回落的档位);
      if(notes.length)failures.push({id,run,round,source,issue:notes.join('，'),evidence:r.低档帧?[r.低档帧,r.高档帧].join(' / '):''});
    }
  }
  const frames=JSON.parse(readAt(path.join(prev,'ae407-frames.json')).text);
  const summary=JSON.parse(readAt(path.join(prev,'proof-live/ae407-full-audit.json')).text).summary;
  assert.equal(frames.id,'ae407');assert.equal(frames.content,'1998a2e0');
  assert.equal(summary.content,frames.content);assert.equal(summary.cards,35);
  for(const id of ['bright','flash','pip','timeslice','slices']){
    const sources={bright:'原片反光',flash:'保留高光',pip:'双影',timeslice:'时间切片',slices:'切片错位'};
    const messages={
      bright:'在 61 帧看主强度，60 帧看迎光，62 帧看余光。检查反射是否绑着真实车门运动。',
      flash:'155 帧检查低档抬白和白色细节。需排除外部缺失效果带来的偏差。',
      pip:'核对 58、59、60、61、62、64 帧车顶双影、窗外底片和近零档。',
      timeslice:'跨切口的各条带必须读取真实连续帧；重点检查 25% 调节和保存重开。',
      slices:'核对 50% 保存重开、车顶双边及边缘透明度。'
    };
    failures.push({id,run:'历史复核',round:'重点反例',source:cite(path.join(prev,'第四轮实测与修复.md'),sources[id]),issue:messages[id],
      evidence:rel(path.join(prev,'proof-live/ae407-'+id+'.webp'))});
  }
  failures.push({id:'第三方依赖',run:'历史副本',round:'外部干扰',source:cite(path.join(prev,'缺失效果排查.md'),'172 帧'),issue:'172 帧可能存在活动引用，不能据此断定画面损坏。逐帧检查源工程引用及效果开关。',evidence:''});
  return {controls,byCard,columns,failures,counts,summary,frames:{id:frames.id,content:frames.content,n:frames.n,digest:frames.digest}};
}
function current(){
  // Never infer proof from a folder, an installed CEP or a mock pass. Import
  // only signed-off, self-contained receipts tied to a specific freeze.
  const list=path.join(out,'核验回执.json');
  if(!fs.existsSync(list))return [];
  const records=JSON.parse(readAt(list).text),cache=new Map();
  for(const e of records){
    assert.ok(['Windows x64','macOS Apple 芯片','macOS Intel'].includes(e.os));
    assert.ok(typeof e.id==='string'&&e.id&&e.round&&e.result&&e.content);
    const refs=[['proof',e.sha256],['freeze',e.freezeSha256]];
    if(e.caseProof)refs.push(['caseProof',e.caseSha256]);
    for(const [key,sum] of refs){
      const target=path.resolve(root,e[key]);
      assert.ok(rel(target).startsWith(rel(path.join(out,'..'))+'/'));
      if(!cache.has(target))cache.set(target,sha(target));
      assert.equal(cache.get(target),sum);
      if(key==='freeze')assert.equal(JSON.parse(readAt(target).text).content,e.content);
      if(key==='caseProof'){
        const record=JSON.parse(readAt(target).text);
        assert.equal(record.card,e.id);assert.equal(record.content,e.content);
        assert.equal(record.rust.sha,e.frozenEngine);assert.equal(record.project,e.project);
      }
    }
  }
  return records;
}
module.exports={rows,history,current};
