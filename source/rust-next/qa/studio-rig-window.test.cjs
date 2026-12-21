'use strict';
const test=require('node:test'),a=require('node:assert/strict'),event=require('./studio-rig-events.cjs');
const {roi,gate,plan}=require('./studio-rig-window.cjs');
test('all 10 configurations probe GOP boundaries, in varied order without identical consecutive seeks',()=>{
 const jobs=plan('full');a.equal(jobs.length,10);let last=-1;
 for(const job of jobs){
  a.equal(job.seq.length,20);a.equal(new Set(job.seq).size,20);a.notEqual(job.seq[0],last);
  for(const n of [239,240,241,479,480,481,719,720,721])a(job.seq.includes(n));
  last=job.seq.at(-1);
 }
});
test('a letterboxed 620×414 window at 125% uses rounded device edges, never a full CSS layer',()=>{
 const rect={content:[217.75,44.25,184,103.5],viewport:[620,414],dpr:1.25,
  natural:[640,360],fit:'contain',objectPosition:'50% 50%',scale:1,contained:true};
 a.deepEqual(roi(rect,775,518),[272,55,230,130]);
 for(const q of [{scale:2},{contained:false},{dpr:1},{fit:'cover'},{content:[90,110,27,10]}])
  a.throws(()=>roi({...rect,...q},775,518));
});
test('an overlay can pass DOM hit-testing; decoded pixels, timing, identity and visibility are jointly required',()=>{
 const v={rect:{hits:9,visible:true,contained:true},claim:57,decode:{code:'ok',index:57},
  mark:{target:57,trusted:true,hidden:false,id:4,afterRAF:25},observed:4,lower:27,upper:47};
 a(gate(v));
 for(const patch of [{decode:{code:'contrast',index:null}},{observed:5},{lower:48},{upper:10},
   {rect:{...v.rect,visible:false}},{mark:{...v.mark,target:56}},{decode:{code:'ok',index:56}}])a(!gate({...v,...patch}));
});
test('input-to-presented interval requires a readable pre-event witness and continuous sampling',()=>{
 const get=key=>{const e=event.examples()[key];return event.judge(e.video,e.event);};
 a.deepEqual(get('good').sampledIntervalMs,[5,25]);a(get('good').uninterrupted);
 for(const key of ['already','noBefore','manual','gap','obscured'])a.equal(get(key).sampledIntervalMs,null);
 a.deepEqual(get('rebound').sampledIntervalMs,[0,5]);a.equal(get('rebound').rebound,60);
 a(!get('rebound').settled);a(!get('lowRate').stable);
});
test('reject wrong target number, time outside the movie and duplicate timestamps',()=>{
 const {video,event:e}=event.examples().good;
 for(const q of [{target:60},{target:1021},{input:-1},{end:30000}])a.throws(()=>event.judge(video,{...e,...q}));
 video.rows[1].ms=0;a.throws(()=>event.judge(video,e));
});
