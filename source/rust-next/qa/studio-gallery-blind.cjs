'use strict';
// Offline first-look review. There is no panel, external URL, project or AE call.
// Never mix the historical ruler and the procedural car in the same A/B judgment.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const d=require('./studio-assets.cjs'),overlay=require('./studio-overlay.cjs'),kit=require('./studio-cam-vintage-fixture.cjs'),ruler=require('./studio-cam-ruler.cjs');
const png=require('../Dove/js/png.js'),html=require('./studio-gallery-viewer.cjs');
const root=d.reviewRoot,archive=path.resolve(d.base,'../../../20261218-rewrite');
const fields={
 'roto-0':'先看新镜头的主体何时可辨，再看它周围的背景。两者应有清楚的先后。检查细边和阴影。',
 'roto-1':'找穿过剪影的画面与边缘。穿越应沿轮廓发生。整幅同时切换或残破孔洞需要标出。',
 'roto-2':'背景开始转换后追踪原主体，区分仍在运动、冻结或残影。记录原主体真正离开的帧。',
 'roto-3':'看擦除前沿是否跟随遮挡范围，检查擦过区域是否反复露出旧背景。',
 push:'比较主体与边缘的放大方向。平面素材上推近与光学变焦很像，空间关系不明时勾选证据不足。',
 pull:'比较主体是否连续缩小，检查画面四边因视野扩展而露出的空隙或镜像接缝。',
 impact:'找急促推进和回弹的时刻。检查冲击处是否仍然运动，避免把单帧跳变当冲击。',
 rotatePush:'同时检查推进和滚转，注意角落被拉出的补边。分开记录只有缩放或只有旋转的情况。',
 dollyZoom:'分层样片应让主体大小较稳而背景尺度变化。平面、看不清遮罩或两者同步缩放时不能证明希区柯克。',
 zoomIn:'视角应收窄，比例连续增大。单层近似推近时记录类别混淆，不借卡名猜焦距。',
 zoomOut:'视角应放宽，比例连续缩小。留意空角和重复补边。单层不能单凭缩小区分拉远。',
 panL:'机位向左。先减去原片自身运动，平面参照点通常相对向右。检查方向、速度和边界。',
 panR:'机位向右。先减去原片自身运动，平面参照点通常相对向左。检查方向、速度和边界。',
 riseUp:'机位上升并略俯视，先看静止参照的相对纵向运动，再找俯仰变化。',
 riseDown:'机位下降并略仰视，先看静止参照的相对纵向运动，再找俯仰变化。',
 orbitL:'从左侧绕主体并回看主体。单纯横移、平面仿射和可见视差需分开记录。',
 orbitR:'从右侧绕主体并回看主体。单纯横移、平面仿射和可见视差需分开记录。',
 breathe:'找缓慢的横纵漂移和轻微变焦。12 帧只支持看局部，不证明完整呼吸周期。',
 handheld:'找非等速、细小的位置及角度扰动。静帧无法判定手持，记录是否存在生硬跳点。',
 whipL:'左甩应比普通左移更急。检查方向、速度集中位置与甩出边缘。先扣除原片主体位移。',
 whipR:'右甩应比普通右移更急。检查方向、速度集中位置与甩出边缘。先扣除原片主体位移。'
};
const bytes=p=>{d.regular(p);return fs.readFileSync(p);},hash=x=>d.sha(JSON.stringify(x));
function order(rows,seed){
 a.match(seed,/^[0-9a-f]{24}$/);
 const out=rows.slice();let counter=0;
 // Reproducible Fisher-Yates permutation. Reject out-of-range residues.
 for(let i=out.length-1;i>0;i--){
  let word;const limit=Math.floor(4294967296/(i+1))*(i+1);
  do{word=parseInt(d.sha(seed+'-'+counter++).slice(0,8),16);}while(word>=limit);
  const j=word%(i+1);[out[i],out[j]]=[out[j],out[i]];
 }
 a.equal(new Set(rows.map(x=>x.id)).size,rows.length);
 return out;
}
function differenceFrame(deltas,nominal){
 a.equal(deltas.length,12);a(deltas.every(x=>Number.isFinite(x)&&x>=0));
 a(Number.isInteger(nominal)&&nominal>=0&&nominal<12);
 const best=Math.max(...deltas);
 if(!best)return nominal;
 return deltas.reduce((slot,d,i)=>d===best&&(slot===-1||Math.abs(i-nominal)<Math.abs(slot-nominal))?i:slot,-1);
}
function pack(frames){
 a.equal(frames.length,12);
 const w=640,h=360,buf=Buffer.alloc(w*h*12*4);
 for(const [slot,img] of frames.entries()){
  a(Buffer.isBuffer(img)&&img.length===w*h*4);
  for(let y=0;y<h;y++){
   const out=((Math.floor(slot/6)*h+y)*6+slot%6)*w*4;
   img.copy(buf,out,y*w*4,(y+1)*w*4);
  }
 }
 return png.encode(w*6,h*2,'rgba',buf);
}
function makeRuler(out){
 const base=kit.sources(),assets=d.child(out,['ruler'],true),done=new Map(),cards=[];
 function add(frames){
  const sheet=pack(frames),h=d.sha(sheet),key=h.slice(0,24)+'.png',file=path.join(assets,key);
  if(!done.has(key)){fs.writeFileSync(file,sheet,{flag:'wx'});done.set(key,h);}
  a.equal(d.sha(bytes(file)),h);return ['ruler/'+key,h];
 }
 const ref=new Map();
 for(const c of base.shots){
  const row=base.base.rows.find(x=>x.id===c.id),info=row.old,src=c.reference;
  a.match(info.run,/^ae\d+$/);a.equal(info.frames.length,12);
  if(!ref.has(src.first))ref.set(src.first,add(Array.from({length:12},(_,j)=>ruler.expected(src.first+j))));
  const [reference,referenceHash]=ref.get(src.first);
  const frames=info.frames.map((f,j)=>{
   a.equal(f.f,src.first+j);
   const raw=bytes(path.join(d.child(archive,[info.run]),c.id+'-created-'+f.f+'.png'));
   a.equal(d.sha(raw),f.created);const img=png.decode(raw);
   a.deepEqual([img.width,img.height,img.channels,img.depth],[640,360,4,8]);
   a.equal(d.sha(img.data),f.rgbA);return Buffer.from(img.data);
  });
  const [file,fileHash]=add(frames);
  cards.push({id:c.id,name:c.name,kind:c.kind,reference,referenceHash,file,fileHash,first:src.first,
   width:640,height:360,source:'2.8.5 · '+info.run,focus:src.cti,focusRole:'指针',difference:differenceFrame(info.frames.map(f=>f.mae),src.cti-src.first),lineage:info.frames.map(f=>f.created)});
 }
 return {cards,trace:base.inputDigest,title:'旧版标准尺 · 640×360',notice:'旧版 2.8.5 同源尺。对白条和移动红块逐帧比对，无法据此判断自然画面细节。'};
}
function makeAtlas(mode,tag){
 const {status,trace,traceHash}=overlay.getImport('ae501',tag);
 const base='../../imports/ae501/'+tag+'/review/';
 const cards=trace.cards.filter(c=>mode==='all'||c.kind==='camera'||c.kind==='roto').map(c=>({
  id:c.id,name:c.name,kind:c.kind,first:c.first,width:d.profile.cell[0],height:d.profile.cell[1],source:c.captureContent+' · '+c.tag,focus:c.cover==null?c.peak:c.first+c.cover,
  focusRole:'封面',difference:differenceFrame(c.frames.map(f=>f.delta.mae),(c.cover??(c.peak-c.first))),file:base+c.file,fileHash:c.sha256,reference:base+c.reference,referenceHash:c.referenceSha256,
  lineage:c.frames.map(f=>f.native),checker:c.background==='checker'
 }));
 return {cards,trace:traceHash,review:status.review,importTag:tag,title:d.chocolate?'巧克力双镜头 · 288×162':'车景样片 · 192×108',
  notice:(status.review?'历史样片合并复核。仅供检查，不能证明当前发行版。':'同一渲染版样片。')+'封面帧不代表光学峰值。'};
}
function location(tag,create=false){
 a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);
 const home=d.child(root,['atlas-review','blind'],create);
 if(create)a(!fs.existsSync(path.join(home,tag)),'fresh review tag required');
 return d.child(home,[tag],create);
}
function build(tag,mode,source){
 a(['ruler','motion','all'].includes(mode));
 if(d.chocolate)a(mode!=='ruler','use the historical entry point for the 2.8.5 ruler');
 if(mode==='ruler')a.equal(source,undefined);else a.match(source,/^[a-z][a-z0-9-]{0,17}$/);
 const home=location(tag,true),set=mode==='ruler'?makeRuler(home):makeAtlas(mode,source);
 a.equal(set.cards.length,mode==='all'?(d.chocolate?121:124):21);
 const seed=crypto.randomBytes(12).toString('hex');
 const deck={schema:'studio-blind-v1',tag,mode,seed,created:new Date().toISOString(),...set};
 deck.cards=order(set.cards,seed).map(c=>({...c,criterion:fields[c.id]||
  (c.checker?'棋盘格代表透明。检查边缘和孔洞，不能按背景色判断原生 Alpha。':'先看首尾与原片的关系，再查中段作用区域、节奏、轮廓及回环接缝。')}));
 deck.digest=hash(deck);
 const page=Buffer.from(html(deck));
 fs.writeFileSync(path.join(home,'review.html'),page,{flag:'wx'});
 d.save(path.join(home,'deck.json'),deck);
 d.save(path.join(home,'hashes.json'),{page:d.sha(page),deck:d.sha(bytes(path.join(home,'deck.json')))});
 return verify(tag).summary;
}
function verify(tag){
 const home=location(tag),lock=JSON.parse(bytes(path.join(home,'hashes.json')));
 const deckData=bytes(path.join(home,'deck.json')),page=bytes(path.join(home,'review.html'));
 a.equal(d.sha(page),lock.page);a.equal(d.sha(deckData),lock.deck);
 const deck=JSON.parse(deckData),{digest,...rest}=deck;a.equal(hash(rest),digest);a.equal(deck.tag,tag);a.equal(deck.schema,'studio-blind-v1');
 a.equal(deck.cards.length,deck.mode==='all'?(d.chocolate?121:124):21);a.equal(new Set(deck.cards.map(c=>c.id)).size,deck.cards.length);
 const checked=new Set();
 for(const c of deck.cards){
  const actual=d.cards.find(x=>x.id===c.id);a(actual);a.equal(actual.name,c.name);
  a.equal(c.lineage.length,12);a(c.lineage.every(x=>/^[a-f0-9]{64}$/.test(x)));
  for(const [file,h] of [[c.file,c.fileHash],[c.reference,c.referenceHash]]){
   let f;
   if(deck.mode==='ruler'){a.match(file,/^ruler\/[a-f0-9]{24}\.png$/);f=path.join(d.child(home,['ruler']),path.basename(file));}
   else{
    const prefix='../../imports/ae501/'+deck.importTag+'/review/';a(file.startsWith(prefix));
    const local=file.slice(prefix.length);a.match(local,/^(?:img\/studio\/[\w-]+|references\/[\w-]+)\.png$/);
    const chunks=local.split('/'),leaf=chunks.pop();f=path.join(d.child(root,['atlas-review','imports','ae501',deck.importTag,'review',...chunks]),leaf);
   }
   if(checked.has(f))continue;
   a.equal(d.sha(bytes(f)),h);checked.add(f);
  }
 }
 return {home,deck,page,summary:{home,cards:deck.cards.length,images:checked.size,mode:deck.mode,digest,answers:'not evaluated'}};
}
function score(deck,log){
 const n=deck.cards.length;a(html.validate(log,deck.digest,n),'different deck, malformed or incomplete record');
 a(![...log.first,...log.second].some(x=>x.note.includes('UI_TEST_ONLY')),'mechanical UI logs are not reviews');
 const first=log.first.map(x=>x.mode==='manual'?'manual':x.attempts===1?'once':'retry');
 const counts=Object.fromEntries(['once','retry','manual'].map(k=>[k,first.filter(x=>x===k).length]));
 const exact=log.first.filter((x,i)=>first[i]==='once');
 const states=Object.fromEntries(['看清了','不确定','没看出变化','有瑕疵'].map(k=>[k,exact.filter(x=>x.rating===k).length]));
 const closed=log.second.length===n;
 const followup=log.second.flatMap((x,i)=>{
  const c=deck.cards[i];
  if(first[i]==='once'&&log.first[i].rating==='看清了'&&x.rating==='画面符合')return [];
  return [{id:c.id,source:c.source,frame:c.first+x.frame,first:first[i],impression:log.first[i].rating,second:x.rating}];
 });
 // Never reveal names to a reviewer before all first impressions are locked.
 return {digest:deck.digest,count:n,observed:log.first.length,revealed:log.second.length,closed,counts,states,
  followup:log.first.length===n?followup:[],scope:'operator self-report. No automatic pass or external publication.'};
}
function answers(tag){
 const {home,deck}=verify(tag),file=path.join(home,'dove-look-'+tag+'.json');
 a(d.regular(file).size<=500000,'record too large');return score(deck,JSON.parse(bytes(file)));
}
module.exports={fields,order,pack,build,verify,location,differenceFrame,score,answers};
if(require.main===module){
 const [op,tag,mode,source,...extra]=process.argv.slice(2);a.equal(extra.length,0);
 if(op==='build')console.log(build(tag,mode,source));
 else {a.equal(mode,undefined);a.equal(source,undefined);if(op==='answers')console.log(answers(tag));else {a.equal(op,'verify');console.log(verify(tag).summary);}}
}
