'use strict';
// QA-only profile. No argument, environment variable or image may pick a
// different digest. Historical commands keep their original evidence tree.
const a=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'../../../../3.3开发记录/2026-10-29-dove33-implementation/continuation/20261219-rust/studio');
const archive=Object.freeze({sample:'coupe-640',cell:Object.freeze([192,108]),
 inputDigest:'e5eb44c1b0031ee43d5409adcb4d67bf461348f564d8a3a5737e3a1607a23445',root,chocolate:false});
const chocolate=Object.freeze({sample:'chocolate-960',cell:Object.freeze([288,162]),
 inputDigest:'9031a555b87f2897dd86da446b140f57bcfa4b18a174d2ffcf33907c0bde127a',root:path.join(root,'rig','gallery-release-32'),chocolate:true});
let current=archive,claimed=false;
function activate(){
 a(!claimed,'profile is already in use');current=chocolate;
}
function use(){claimed=true;return current;}
function pinned(){
 a.match(chocolate.inputDigest,/^[a-f0-9]{64}$/,'chocolate render has not been pinned');
 return chocolate.inputDigest;
}
function checkTag(tag){
 a.match(tag,/^ch[0-9]{2,3}$/,'chocolate captures require a private chNN batch');
 return tag;
}
function validateManifest(x){
 const m=x.metadata;
 a.deepEqual(m.gate,{A:[640,360],B:[960,540]});a.deepEqual(m.sensorMm,{A:36,B:54});
 a.deepEqual(m.centerCrop,[160,90,640,360]);a.equal(m.aSource,'7cb025cd7f13215dde43f782003406044dca9b89d4f78b0e361fa1046472181c');
 a.deepEqual([m.width,m.height,m.frameRate,m.framesPerShot,m.pixelAspect,m.encoding],[640,360,[30,1],36,1,'sRGB RGB8']);
 for(const s of [m.origin,m.renderer,m.shots.A,m.shots.B])a(typeof s==='string'&&s.trim().length);
 a.deepEqual(Object.keys(m.shots).sort(),['A','B']);
 a(m.source&&!Array.isArray(m.source)&&Object.keys(m.source).length);
 for(const [name,digest] of Object.entries(m.source)){
  a(name.length>0&&!name.includes('..')&&!/[\\:]/.test(name)&&!name.startsWith('/'),'relative generator name required');
  a.match(digest,/^[a-f0-9]{64}$/i);
 }
 a(Array.isArray(x.frames));a.equal(x.frames.length,72);
 const hashes=new Set();
 for(const [i,row] of x.frames.entries()){
  const shot=i<36?'A':'B',index=i%36;
  a.deepEqual([row.shot,row.frame,row.file],[shot,index,shot+'/'+shot+'_'+String(index).padStart(4,'0')+'.png'],'wrong sequence at '+i);
  a(Number.isSafeInteger(row.bytes)&&row.bytes>32&&row.bytes<=2*1024*1024);
  a.match(row.sha256,/^[a-f0-9]{64}$/);
  hashes.add(row.sha256);
 }
 a.equal(hashes.size,72,'repeated source PNG');
 return x.frames;
}
function decorate(entry){
 if(use().chocolate)Object.assign(entry,{sample:chocolate.sample,inputDigest:pinned(),cell:chocolate.cell});
 return entry;
}
module.exports={activate,use,chocolate,archive,root,pinned,checkTag,validateManifest,decorate};
