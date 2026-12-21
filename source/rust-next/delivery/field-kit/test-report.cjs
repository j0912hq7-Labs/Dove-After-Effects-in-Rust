'use strict';
// Synthetic receipt and PNG tests only. No installed root, model, host or user project is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const f=require('./field.cjs'),root=path.resolve(process.argv[2]);
assert.equal(path.dirname(root),__dirname);assert.match(path.basename(root),/^test-/);
assert.equal(fs.realpathSync.native(root),root);
const read=p=>fs.readFileSync(path.join(root,p));
const write=(p,b)=>fs.writeFileSync(path.join(root,p),b,{flag:'wx'});
const h=b=>crypto.createHash('sha256').update(b).digest('hex');
const bytes=read('binding.json'),m=JSON.parse(bytes),expected=h(bytes),ext=path.join(root,'mock');
const id='20261219124500-aaaaaaaaaaaa',out=path.join(root,id);
assert.equal(f.inventory(ext,m.payload),Object.keys(m.payload).length);
assert.throws(()=>f.inventory(ext,{...m.payload,'unknown.txt':'0'.repeat(64)}),/MISSING/);
assert.throws(()=>f.inventory(ext,{...m.payload,'../outside.txt':'0'.repeat(64)}),/PATH/);
assert.throws(()=>f.inventory(ext,{...m.payload,'js/png.js':'0'.repeat(64)}),/MISMATCH/);
write('mock/injected.txt','no');
assert.throws(()=>f.inventory(ext,m.payload),/EXTRA/);fs.unlinkSync(path.join(ext,'injected.txt'));
const manual=Object.fromEntries(f.questions.concat(f.lifecycle).map(([k])=>[k,'untested']));
const probes=[37,153].map(cut=>({cut,sample:1600*(cut+2),candidate:cut+2,peaks:[cut+1,cut+2,cut+3],silence:true}));
const signature={mode:'755',executable:true,verified:true,described:true,adhoc:false,quarantined:false};
const signed={arm64:signature,x64:signature,helper:{...signature,adhoc:true}};
assert.ok(f.securityFacts(signed).ok);
for(const trouble of [{mode:'644'},{executable:false},{verified:false},{quarantined:null},{adhoc:true,quarantined:true}]){
 assert.ok(!f.securityFacts({...signed,helper:{...signature,...trouble}}).ok);
}
assert.throws(()=>f.securityFacts({arm64:signature,x64:signature}),/SIGNATURE/);
const measured=data=>({ok:true,ms:1,data}),count={count:Object.keys(m.payload).length};
const r={schema:'dove-field-runtime-1',id,bindingSHA256:expected,content:m.identity.content,platform:m.platform,
 releaseSHA256:m.releaseSHA256,program:{node:m.nodeVersion,arch:'x64',machine:'x86_64',os:'10.0.1',launcher:'cmd',translated:'n/a'},
 checks:{install:measured(count),wasm:measured({coreABI:10001,audioABI:10005,hints:'loaded',vision:true,probes}),
  mask:measured({backend:'onnx-cpu',image:f.picture(read(id+'/mask.png'),'mask').stats}),
  depth:measured({backend:'onnx-cpu',image:f.picture(read(id+'/depth.png'),'depth').stats}),after:measured(count)}};
r.private='NEVER_EXPORT_PATH';r.program.private=r.private;
write(id+'/runtime.json',JSON.stringify(r));write(id+'/DoveCheck.aep',r.private);write(id+'/unlisted.log',r.private);
f.makeScripts(out,m,id,read('ae.txt'),ext);
assert.equal(f.witness(out,r)[0].code,'UNTESTED');
write(id+'/01-Panel.intent','pending');assert.equal(f.witness(out,r)[0].code,'INTERRUPTED');
function row(i,session='aa123456'){
 return ['D1',id,r.content,i,i===1?'OK':'SENT','25.3.1',session,...(i===1?[0,0,0]:[101,201,202]),...(i===3?[104,60,12]:[0,0,0])].join('|');
}
write(id+'/01-Panel.txt',row(1));write(id+'/02-Before.txt',row(2,'aa123457'));
assert.throws(()=>f.witness(out,r),/AE_SESSION/);
fs.unlinkSync(path.join(out,'02-Before.txt'));
write(id+'/02-Before.txt',row(2));write(id+'/03-After.txt',row(3));
assert.ok(f.witness(out,r).every(s=>s.code===(s.step===1?'OK':'SENT')));
assert.throws(()=>f.copyResults(root,out,m,id,'0'.repeat(64),manual,true,ext),/RUN/);
const png=read(id+'/Before/60.png'),corrupt=Buffer.from(png);corrupt[corrupt.length-1]^=1;
assert.throws(()=>f.picture(corrupt,'native'),/PNG_CRC/);
const {dest,field}=f.copyResults(root,out,m,id,expected,manual,true,ext);
assert.equal(field.native.ok,true);assert.equal(field.native.controlled,true);
for(const filename of fs.readdirSync(dest)){
 const b=fs.readFileSync(path.join(dest,filename));
 assert.ok(!b.includes(r.private));assert.ok(!b.includes('PRIVATE_NOTE'));
 assert.ok(!filename.endsWith('.aep')&&!filename.endsWith('.log'));
}
const pics=Object.fromEntries(Object.entries(field.images).filter(([k])=>k.startsWith('After-')||k.startsWith('Before-')));
const original=pics['After-60.png'];pics['After-60.png']=pics['Before-60.png'];
assert.ok(!f.measure(pics).ok);pics['After-60.png']=original;
pics['Before-48.png'].patch=[0,0,0,0,0,0];assert.ok(!f.measure(pics).controlled);
assert.throws(()=>f.copyResults(root,out,m,id,expected,manual,true,ext),/EEXIST/);
console.log('Synthetic export, matching session, scene, CRC, privacy, duplicate and inventory checks passed.');
