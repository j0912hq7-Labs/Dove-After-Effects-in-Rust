'use strict';
// The browser, new capture catalog and stored-project definitions are distinct.
// Keep this module free of product/host initializers and disk writes.
const a=require('node:assert/strict'),crypto=require('node:crypto');
const retained=Object.freeze({
 portal:['轮毂开窗',{reveal:1,winShape:0,winSize:24,winHold:40,winZoom:60,edgeGlow:35,flash:20}],
 slit:['横缝展开',{reveal:1,winShape:1,winSize:16,winHold:35,winZoom:40,flash:15}],
 pip:['画中画',{reveal:1,winShape:2,winSize:30,winHold:45,winZoom:25}]
});
const ids=Object.freeze(Object.keys(retained)),retired=id=>Object.hasOwn(retained,id);
const active=121,legacy=124,status='已移除 · 仅旧工程兼容';
const digest=rows=>crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
function checkPanel(P){
 a.equal(typeof P.available,'function');a.equal(typeof P.find,'function');
 a.equal(P.libraryPresets.length,104);a.equal(P.presets.length,107);
 a(!P.categories.some(c=>c.id==='window'));
 const shown=new Set(P.libraryPresets.map(c=>c.id));
 a.equal(shown.size,104);
 for(const c of P.presets){
  a.equal(P.available(c.id),!retired(c.id),c.id);
  a.equal(shown.has(c.id),!retired(c.id),c.id);
  a.equal(P.find(c.id),c,c.id+' stored-project lookup');
 }
 for(const id of ids){
  const c=P.find(id),[name,params]=retained[id];a(c);a.equal(c.name,name);
  a.deepEqual(JSON.parse(JSON.stringify(c.params)),params,id+' legacy defaults');
 }
}
function checkActive(cards){
 a.equal(cards.length,active);a.equal(new Set(cards.map(c=>c.id)).size,active);
 a(cards.every(c=>!retired(c.id)&&c.name));
 const pairs=cards.map(c=>[c.id,c.name]).sort(([x],[y])=>x<y?-1:x>y?1:0);
 a.equal(digest(pairs),'bfabb878a2b78f59cda9cb3e77c6e9eb7bc563cb40d6cf7f6cddc7c7eeae3611',
  'new or missing public preset, recheck registry against the approved 121 names');
}
function checkCapture(cards){
 checkActive(cards);
 a.equal(digest(cards.map(c=>[c.id,c.name,c.kind])),'08a01c5211d8160b7ffe0de89df760c84721f20886554d5e95492feca276bf63',
  'unexpected active capture order or kind');
}
function publicGroup(c){
 a(c.visible&&!retired(c.id));
 if(c.type==='camera')return '运镜';
 if(c.raw.fx)return '叠加';
 if(c.raw.roto||c.raw.heritageLabel==='主体分析')return '主体';
 return '转场';
}
function publicSummary(cards){
 const result={'转场':0,'主体':0,'叠加':0,'运镜':0};
 for(const c of cards)result[publicGroup(c)]++;
 a.deepEqual(Object.values(result),[58,9,37,17]);
 a.deepEqual(cards.filter(c=>c.type==='transition'&&publicGroup(c)==='主体').map(c=>c.id),['roto-glass-cloak']);
 return result;
}
function partition(declarations,parameters){
 const isCompat=row=>row.version==='RN'&&retired(row.id);
 const rawRN=declarations.filter(c=>c.version==='RN');
 const cards=rawRN.filter(isCompat);
 a.equal(rawRN.length,legacy);a.deepEqual(cards.map(c=>c.id).sort(),[...ids].sort());
 for(const c of rawRN)a.equal(c.visible,!retired(c.id),'unexpected library visibility '+c.id);
 checkActive(rawRN.filter(c=>!isCompat(c)));
 const params=parameters.filter(isCompat);
 for(const c of cards){
  const [name,expected]=retained[c.id];a.equal(c.name,name);a.equal(c.type,'transition');
  a.deepEqual(c.raw.params,expected);
  for(const [key,value] of Object.entries(expected))a.equal(c.recipe[key],value,c.id+' '+key);
  a.equal(c.lead,c.id==='portal'?'winSize winZoom':'winSize winHold');
  for(const field of ['winSize','winHold','winZoom']){
   const def=params.find(p=>p.id===c.id&&p.key===field);
   a(def&&def.writer.includes('#L')&&def.decl.includes('#L'));a.equal(def.default,expected[field]);
  }
 }
 return {cards:declarations.filter(c=>!isCompat(c)),params:parameters.filter(p=>!isCompat(p)),
  compatibility:{cards:cards.map(c=>({...c,status,selectable:false})),params:params.map(p=>({...p,status}))}};
}
function receipts(rows,expected,origin){
 a.equal(rows.length,active);a.equal(new Set(rows.map(c=>c.id)).size,active);
 a.deepEqual(rows.map(c=>c.id).sort(),expected.map(c=>c.id).sort());
 a(rows.every(x=>!retired(x.id)&&x.scope==='巧克力实拍样片'&&x.frames===12));
 a(origin&&typeof origin==='object','missing capture identity');
 a(!['e95fd1da','83c4ab2a'].includes(origin.source),'historical capture is not a current batch');
 const {source,slot,tag,pack,digest}=origin,h=/^[a-f0-9]{64}$/;
 a.match(source,/^[\da-f]{8}$/);a.match(slot,/^hot-[1-9]\d*$/);
 a.match(tag,/^ch\d{2,3}$/);a.match(pack,/^[\da-f]{16}$/);a.match(digest,h);
 for(const key of ['uid','caseProof'])a.equal(new Set(rows.map(r=>r[key])).size,active,key);
 for(const key of ['freeze','freezeSha256','frozenEngine','proof','cross','crossSha256'])
  a.equal(new Set(rows.map(r=>r[key])).size,1,key);
 for(const r of rows){
  a.equal(r.os,'Windows x64');a.equal(r.content,source);a.equal(r.round,'逐帧 '+tag);a.equal(r.sha256,digest);
  a(typeof r.uid==='string'&&r.uid.length);a(typeof r.result==='string'&&r.result.length);
  for(const field of ['freezeSha256','frozenEngine','caseSha256','crossSha256'])a.match(r[field],h);
  a(r.freeze.endsWith('/ae501/'+slot+'/frozen.json'));
  a(r.caseProof.endsWith('/ae501/studio/'+source+'/'+tag+'/'+r.id+'/apply.receipt.json'));
  a(r.proof.endsWith('/atlas-review/quality/'+pack+'/frames.json'));
  a(r.cross.endsWith('/atlas-review/ae501/pending/studio-atlas/'+source+'/'+tag+'/'+pack+'/audit.json'));
 }
}
module.exports={active,legacy,status,ids,retired,checkPanel,checkActive,checkCapture,publicGroup,publicSummary,partition,receipts};
