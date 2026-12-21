'use strict';
// Read-only replay of the actual alpha-coverage timing branch. No product code installed or mutated.
// Eligibility for opaque isolated shots is a precondition here, not a claim about the host layer graph.
const fs=require('node:fs'),p=require('node:path'),vm=require('node:vm'),a=require('node:assert/strict');
const proof=require('./gop-review.cjs'),cases=require('./gop-cases.cjs');
const content=process.argv[2];
a.match(content,/^[a-f0-9]{8}$/);
const base=p.join('C:\\DoveLab\\RN20261219\\backup',content,'Dove'),file=p.join(base,'jsx','live.jsx');
a.equal(fs.realpathSync.native(file).toLowerCase(),file.toLowerCase());
const q=proof.read(file),code=q.toString('utf8'),build='com.local.dove.rust/3.4.0';
const begin=code.indexOf('    function reverseEntry('),end=code.indexOf('    function addCoverage(',begin);
a(begin>=0&&end>begin&&end-begin<7000&&code.includes(build));a.equal(code.indexOf('    function reverseEntry('),begin);
const same=code.match(/    function same\(a, b\) \{[^\n]+?\}/);a(same);
const segment=same[0]+'\n'+code.slice(begin,end);a(segment.includes('function fullPair('));
const context=vm.createContext({BUILD:build,isolatedClips:()=>true,plainVideo:()=>true,findLayer:(c,i)=>c.layers[i]});
const f=vm.runInContext('(function(){'+segment+';return {full:fullPair,first:reverseEntry};})()',context,{timeout:750});
const prior=p.join(proof.HOME,'..','20261218-rewrite','proof-live');
const earlier=proof.load(p.join(prior,'ae403-boundary-remap.json')).v;
a.deepEqual(earlier,proof.load(p.join(prior,'ae404-boundary-remap.json')).v);
a.equal(earlier.keys[0][2],earlier.duration);a.equal(earlier.clipIn,61);a(earlier.samples[0]<earlier.duration);
const results=[];
function check(name,v,want){
 a.equal(v,want,name);results.push({name,accepted:v,expected:want});
}
function fixture(change={},old=false){
 const fd=old?100/2997:1/30,d=old?earlier.duration:32,cut=61*fd;
 const keys=old?earlier.keys.map(k=>[k[1]*fd,k[2]]):[[cut,d],[62*fd,958.625*fd],[1020*fd,.625*fd]];
 const r={expressionEnabled:false,numKeys:keys.length,keyTime:k=>keys[k-1][0],keyValue:k=>keys[k-1][1],
  valueAtTime(t){
   const x=t/fd;if(Math.abs(x-61)<1e-6)return d;
   if(old){a(Math.abs(x-61.5)<1e-6);return earlier.samples[0];}
   return cases.target(Math.round(x*4)/4).src*fd;
  }};
 const A={timeRemapEnabled:false,startTime:0,source:{duration:32}},B={timeRemapEnabled:true,inPoint:cut,source:{duration:d},property:()=>r};
 const c={frameDuration:fd,layers:{1:A,2:B}},m={build,aId:1,bId:2,cut,window:[55*fd,66*fd],input:{dependencies:[]},picture:'stills'};
 if(change.input!==undefined)r.expressionEnabled=change.input;
 if(change.inpoint)B.inPoint+=fd;
 if(change.keyAt)keys[0][0]+=fd;
 if(change.keyValue!==undefined)keys[0][1]=change.keyValue;
 if(change.second!==undefined)keys[1][1]=change.second;
 if(change.one)r.numKeys=1;
 if(change.duration!==undefined)B.source.duration=change.duration;
 if(change.cutValue!==undefined||change.half!==undefined||change.future!==undefined){
  const fallback=r.valueAtTime.bind(r);
  r.valueAtTime=t=>{
   const x=t/fd;
   if(Math.abs(x-61)<1e-6&&change.cutValue!==undefined)return change.cutValue;
   if(Math.abs(x-61.5)<1e-6&&change.half!==undefined)return change.half;
   if(Math.abs(x-62)<1e-6&&change.future!==undefined)return change.future;
   return fallback(t);
  };
 }
 if(change.noPair)m.aId=null;
 if(change.other)m.build='com.local.dove.next/3.4.0';
 if(change.sequence)m.picture='sequence';
 if(change.dependencies)m.input.dependencies=[1];
 return {A,B,c,m,fd,d,cut};
}
const old=fixture({},true);
check('recorded-key-at-duration-with-interior-half-probe',f.first(old.B,old.cut,old.fd,old.d,old.d),true);
for(const [name,args,want] of [
 ['controlled-61',{},true],['regular-interior',{cutValue:31.9},true],
 ['non-inpoint',{inpoint:true},false],['different-key-time',{keyAt:true},false],
 ['held-at-source-end',{second:32},false],['half-held',{half:32},false],['half-negative',{half:-1},false],
 ['later-source-end',{future:32},false],['past-duration',{cutValue:32.00002},false],
 ['untrusted-key',{keyValue:NaN},false],['missing-next-key',{one:true},false],['next-key-NaN',{second:NaN},false],
 ['expression',{input:true},false],['unknown-half',{half:NaN},false],['unknown-duration',{duration:NaN},false],
 ['unknown-key-sample',{cutValue:NaN},false],['wrong-build',{other:true},false],['missing-pair',{noPair:true},false],
 ['missing-sequence-proof',{sequence:true},false],['dependent-effect',{dependencies:true},false]
]){
 const t=fixture(args);
 check(name,f.full(t.c,t.m,null,null),want);
}
console.log(JSON.stringify({scope:'Imported pure timing branch only; isolation and full opaque video assumed. No AE dispatch.',
 content,liveSHA256:proof.sha(q),branchSHA256:proof.sha(Buffer.from(segment)),archiveSHA256:proof.sha(proof.read(p.join(prior,'ae403-boundary-remap.json'))),
 count:results.length,pass:results.length,results},null,2));
