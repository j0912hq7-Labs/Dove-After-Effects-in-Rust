'use strict';
// Pure code builders. Loading this module never opens CEP or AE.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const blockedSelection='QA_IMPOSSIBLE_SELECTION_NOT_NUMERIC';
function verifyOrder(host){
 const prepare=host.slice(host.indexOf("case 'prepare':"),host.indexOf("case 'build':",host.indexOf("case 'prepare':")));
 const positions=['audio.consume(c,req,documentEpoch(),SESSION)','expectedAnchor(c, req.expect, cut);','here2 = req.stack','withUndo(','capture.start('].map(s=>prepare.indexOf(s));
 assert.ok(positions.every((p,i)=>p>=0&&(!i||positions[i-1]<p)), 'protection order differs');
 const body=host.slice(host.indexOf('function expectedAnchor(c, want, cut) {')).split('\n    }')[0];
 assert.ok(body.includes("typeof want.selection === 'string'")&&body.includes("shotSelection(c).join(',') !== want.selection")&&body.includes("'TARGET_MOVED'"),'selection sentinel unavailable');
 assert.ok(/[^0-9,]/.test(blockedSelection));
 return positions;
}
function preparePayload(item,ticket){
 const {composition,project,pointer,step,timing}=item;
 assert.ok(Number.isSafeInteger(composition)&&composition>2&&typeof project==='string'&&project);
 assert.ok(ticket&&ticket.available&&ticket.sourceId==='mix'&&typeof ticket.audioTicket==='string'&&ticket.audioTicket.length>=6);
 assert.ok(timing&&timing.synced&&Number.isSafeInteger(timing.sample));
 return {compId:composition,scope:'full',atCti:true,pair:false,stack:false,
  expect:{time:pointer*step,dt:step,projectKey:project,selection:blockedSelection},
  params:{master:55},preset:{id:'flash',name:'QA guard'},beat:timing,
  audioProof:{token:ticket.audioTicket,sourceId:'mix',sampleRate:48000}};
}
function inspection(item,sourceId='mix'){
 return {compId:item.composition,scope:'full',atPlayhead:true,pair:false,
   expect:{time:item.pointer*item.step,dt:item.step,projectKey:item.project},audio:{sourceId}};
}
function atomicBody(code,item){
 // This direct, isolated JSX probe calls the audio guard functions, not the dispatcher.
 // It never attempts a layer build. Only one protected QA track is muted temporarily.
 const spec={...item,client:crypto.randomBytes(12).toString('hex')};
 const json=JSON.stringify(spec).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
 return code.requireCase+'\nvar spec='+json+';\n'+
 'return ('+atomic.toString()+')(p,q,g,qa,spec);';
}
function atomic(p,q,g,qa,spec) {
 function requireValue(ok,label){if(!ok)throw Error(label);}
 var ttl=g.DoveSession,project=g.DoveRustHost.epoch(),api=g.DoveAudio,fd=qa.frameDuration;
 requireValue(g.DoveContent===spec.content && ttl===spec.session && project===spec.project,'project or engine changed');
 requireValue(p.activeItem && p.activeItem.id===qa.id && qa.id===spec.composition && qa.id!==2 && !q.rendering,'unexpected active fixture');
 requireValue(qa.numLayers===spec.layers && qa.name===spec.name && qa.comment===spec.mark && Math.round(qa.time/fd)===spec.pointer,'fixture changed');
 var i,t,track=null,live=null,other=0;
 for(i=1;i<=qa.numLayers;i++){
  t=qa.layer(i);
  if(t.id===spec.track && t.source && t.source.id===spec.source && t.name===spec.trackName)track=t;
  else if(t.id===spec.live && g.DoveBridge.isBridge(t))live=g.DoveBridge.metadata(t);
  else if(t.hasAudio && t.audioEnabled)other++;
 }
 requireValue(track && track.locked && track.hasAudio && track.audioEnabled && !track.solo && !other,'QA audio no longer isolated');
 requireValue(live && live.uid===spec.uid && live.timing && live.timing.synced && live.timing.sample===spec.timing.sample,'effect or sample changed');
 var core={client:spec.client,session:ttl,project:project,comp:qa.id,frame:spec.pointer};
 function offer(label){
  var req={requestId:label,atPlayhead:true,atCti:true,pair:false,scope:'full',audio:{sourceId:'mix'},beat:live.timing,
   expect:{time:qa.time,projectKey:project},rust:{identity:core}};
  var info=api.inspect(qa,{time:qa.time},req.audio);
  requireValue(info.available,'no source');
  api.observe(qa,req,info,project,ttl);
  req.audioProof={token:info.audioTicket,sourceId:'mix',sampleRate:48000};
  return req;
 }
 var accepted=offer('qa-positive'),witness=api.consume(qa,accepted,project,ttl);
 api.verifyAudio(qa,accepted,witness,project,ttl);
 var stale=offer('qa-stale'),before=api.inspect(qa,{time:qa.time},{sourceId:'mix'}),muted=null,after=null;
 var a='unexpected success',b='unexpected success',cleanup=[];
 try {
  track.locked=false;track.audioEnabled=false;track.locked=true;
  muted=api.inspect(qa,{time:qa.time},{sourceId:'mix'});
  requireValue(!track.audioEnabled && muted.signature!==before.signature,'mute not observed');
  try {api.consume(qa,stale,project,ttl);} catch(e) {a=e.code||String(e);}
  try {api.verifyAudio(qa,accepted,witness,project,ttl);} catch(e2) {b=e2.code||String(e2);}
 } finally {
  try {if(track.locked)track.locked=false;if(!track.audioEnabled)track.audioEnabled=true;} catch(e3){cleanup.push(String(e3));}
  try {track.locked=true;} catch(e4){cleanup.push(String(e4));}
 }
 after=api.inspect(qa,{time:qa.time},{sourceId:'mix'});
 return {phase:'atomic',before:before.signature,muted:muted.signature,after:after.signature,mutedAvailable:muted.available,
  consume:a,verify:b,restored:!!(track.locked&&track.audioEnabled&&after.signature===before.signature),cleanup:cleanup};
}
module.exports={verifyOrder,preparePayload,inspection,atomicBody,atomic,blockedSelection};
