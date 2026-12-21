'use strict';
// QA only. Run via sequence-chain.cjs ae501 <fresh-tag> lens. The operator
// matches the real composition, UID and project identity on every action.
const a=require('node:assert/strict');
function fields(p,g,c,fd,id,uid,project) {
 var T=g.DoveBridge.tools,l=T.findLayer(c,id),m=l&&g.DoveBridge.metadata(l);
 if(!m||m.uid!==uid||m.preset!=='match'||c.id!==2||c.numLayers!==48||
     g.DoveRustHost.epoch()!==project||p.activeItem.id!==c.id||p.renderQueue.rendering)
     throw Error('lens trial changed');
 var out=g.DoveLive.comps(m).out,i,j,v,t,mirror,ang,row,name,rows=[];
 if(!out||l.source.id!==out.id)throw Error('wrong live output');
 var names=['A · 定格','B · 定格','Dove · 实时','Dove · 衔接遮罩 B'];
 for(i=0;i<names.length;i++){
  name=names[i];v=T.layerNamed(out,name);t=v&&T.named(v,'Dove 匹配');
  mirror=v&&T.named(v,'Dove 镜像');
  if(!t||!mirror||!t.enabled)throw Error('missing managed match transform '+name);
  ang=t.property('ADBE Geometry2-0007');
  row={name:name,id:v.id,mirror:Number(mirror.property('ADBE Tile-0006').value),tile:!!mirror.enabled,angle:ang.expression,linked:!!ang.expressionEnabled,frames:[]};
  for(j=0;j<=12;j++){
   var s=(58+j*.5)*fd;
   row.frames.push([s/fd,ang.valueAtTime(s,false),t.property('ADBE Geometry2-0002').valueAtTime(s,false),t.property('ADBE Geometry2-0003').valueAtTime(s,false)]);
  }
  if(ang.expressionError)throw Error(ang.expressionError);
  rows.push(row);
 }
 return {rows:rows,master:m.params.master,match:m.params.match,angle:m.params.matchRot||0,mode:m.params.edgeMode||0,coverage:m.coverageMix||0,
    out:out.id,uid:m.uid,recipe:[m.params._matchRot||null,m.params._edgeMode||null],reference:m.stills.stillFrames};
}
const sel=n=>'#groups [data-guide="edgeMode"] [data-v="'+n+'"]';
const anchor='(()=>{const b=document.querySelector("#matchAnchor"),r=document.querySelector("#matchAnchorResult"),c=document.querySelector("#matchAnchorCancel");return {value:b&&b.textContent,busy:!!(b&&b.disabled),cancel:!!(c&&!c.hidden),note:r&&r.textContent};})()';
async function run(h){
 const {C,origin,issue,context,inspect,photos,apply,tune,remove,flag,write,stable,idle,events,issues,source,at,comparePhotos}=h;
 const {probe,until,click,js,signature,wait,literal}=C,frames=[59,60,61,62];
 async function openControl(selector) {
  const did=await js('(()=>{const el=document.querySelector('+literal(selector)+');if(!el||el.disabled)throw Error("missing "+'+literal(selector)+');const g=el.closest(".group"),btn=g&&g.querySelector(".studio-disclosure");if(!btn||btn.getAttribute("aria-expanded")!=="false")return false;btn.dataset.qaLens="once";return true})()');
  if(did){
   await click('#groups [data-qa-lens=once]');
   await js('(()=>{const el=document.querySelector("[data-qa-lens=once]");if(el)el.removeAttribute("data-qa-lens");return true;})()');
   await wait(140);
  }
 }
 const bare=await photos('root',frames);
 const fresh=await apply('match','match'),owner=fresh.target.id,uid=fresh.target.uid;
 const out=async(key)=>{
  await idle();
  const v=await probe('return ('+fields.toString()+')(p,g,c,fd,'+owner+','+literal(uid)+','+literal(origin.epoch)+');',{quiet:true});
  write(key+'-fields',v);a.equal(v.uid,uid);a.ok(v.match>0&&v.match<=100);
  a.deepEqual(v.reference,[60,61]);
  for(const l of v.rows){
   a.equal(l.mirror,Number(v.mode===0));
   if(v.mode===2)a.ok(!l.tile);
   a.ok(l.frames.flat(2).every(Number.isFinite));
   a.equal(l.linked,!!v.angle);
  }
  return v;
 };
 const initial=await out('initial');
 a.equal(initial.angle,0);a.equal(initial.mode,0);
 const basic=await photos('basic',frames);
 const attempt=await issue('suggest',async()=>{
  await openControl('#matchAnchor');
  a.ok((await js(anchor)).value);await click('#matchAnchor');
  await until('!('+anchor+').busy',60000);await wait(125);
 },owner);
 const result=await js(anchor);write('suggestion',result);
 a.deepEqual(attempt.state.layers[0].params,fresh.target.params);
 if(result.cancel){
  a.equal(result.value,'套用匹配');
  const cancel=await issue('cancel',async()=>{await click('#matchAnchorCancel');await until('!('+anchor+').cancel');},owner);
  a.deepEqual(cancel.state.layers[0].params,fresh.target.params);
 }else{
  flag(/纹理|画边|相同细节|相似目标|尺度相差/.test(result.note),'unclassified-suggestion',result);
 }
 await openControl(C.val('matchRot'));
 await tune('angle',owner,'matchRot',17.5);
 const turn=await out('angle');
 a.equal(turn.angle,17.5);a.deepEqual(turn.recipe[0],[1,17.5,8.75,-8.75]);
 const q=turn.rows.map(l=>l.frames[6][1]);a.ok(q[0]>0&&q[1]<0&&q[2]<0);
 a.ok(Math.abs(q[3]-q[0])<1e-5);
 const rotated=await photos('rotated',frames);
 flag(frames.some(f=>rotated[f].sha!==basic[f].sha),'rotation-inactive',q);
 const images=[rotated];
 for(const mode of [1,2,0]){
   await issue('edge-'+mode,async()=>{
    await openControl(sel(mode));await click(sel(mode));
    await until('DovePanelInfo().params.edgeMode==='+mode+'&&'+stable,60000);
   },owner);
   const native=await out('edge-'+mode);a.equal(native.mode,mode);a.equal(native.angle,17.5);
   if(mode)a.deepEqual(native.recipe[1],[1,mode,2-mode,0]);
   const snap=await photos('mode-'+mode,frames);
   if(!mode)comparePhotos('edgeReset',snap,rotated,true);
   else{flag(frames.some(f=>snap[f].sha!==rotated[f].sha),'no-edge-effect-'+mode,native);images.push(snap);}
 }
 await tune('zero',owner,'master',0);comparePhotos('zero',await photos('neutral',frames),bare,true);
 await tune('restore',owner,'master',100);comparePhotos('restore',await photos('again',frames),rotated,true);
 await openControl(C.val('matchRot'));
 await tune('straight',owner,'matchRot',0);await out('straight');
 comparePhotos('straight',await photos('reset',frames),basic,true);
 await remove('delete',owner);
 const end=await inspect();a.equal(end.count,47);a.equal(end.frame,61);a.equal(await signature(),source);
 flag(end.items===origin.items,'leftover',[origin.items,end.items]);
 const summary={at:at(),events,issues,origin,end,owner,uid,result,q,images:images.map(s=>frames.map(i=>s[i].sha))};
 write('complete',summary);console.log('match',issues.length,result.note,q,events.length,'done');if(issues.length)process.exitCode=2;
}
module.exports={fields,run};