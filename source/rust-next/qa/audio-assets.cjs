'use strict';
// Pure offline fixtures. No host, transport or private project is accessed.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {wave}=require('../audio-core/qa/common.cjs');
const Audio=require('../Dove/js/audio-analysis.js');
const sr=48000,fps=30,seconds=21;
const definitions={
 anti:{hits:[39/fps,6.970,7.032,9.3,12.75,13,17,19],phase:-1},
 lead:{hits:[125/fps],phase:1},
 guide:{hits:[.75,2.25,8.9,15.1],phase:1,level:.28},
 stretch:{hits:[4],phase:1},
 zero:{hits:[],phase:1}
};
const cases={};
for(const offset of [-1,0,1]){
 const tag=['early','exact','late'][offset+1];
 cases['anti-'+tag]={pointer:37,hit:39,offset,origin:3603.6,layers:[['anti',0,100]]};
 cases['mix-'+tag]={pointer:153,hit:155,offset,origin:0,layers:[['lead',1,100],['guide',0,100]]};
}
Object.assign(cases,{
 silent:{pointer:37,hit:null,offset:0,origin:0,layers:[['zero',0,100]]},
 empty:{pointer:37,hit:null,offset:0,origin:0,layers:[]},
 off:{pointer:37,hit:null,offset:0,origin:0,layers:[['anti',0,100]],off:true},
 shake:{pointer:37,hit:39,offset:0,origin:0,layers:[['anti',0,100]],shake:true},
 'off-shake':{pointer:37,hit:null,offset:0,origin:0,layers:[['anti',0,100]],off:true,shake:true},
 stretch:{pointer:153,hit:155,offset:0,origin:-10,layers:[['stretch',5/fps,125]]},
 sweep:{pointer:37,hit:39,offset:0,origin:3603.6,layers:[['anti',0,100]],scan:true},
 select:{pointer:153,hit:155,offset:0,origin:0,layers:[['lead',1,100],['guide',0,100]],select:'lead'}
});
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
function build(name){
 const d=definitions[name];assert(d);
 const data=wave(sr,seconds,d.hits.map(time=>({time,level:d.level||.7})));
 if(d.phase===1)for(let i=44;i<data.length;i+=4)data.writeInt16LE(data.readInt16LE(i),i+2);
 return data;
}
function ensureFile(file,bytes){
 if(!fs.existsSync(file))fs.writeFileSync(file,bytes,{flag:'wx'});
 const stat=fs.lstatSync(file);
 assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1);
 assert.equal(sha(fs.readFileSync(file)),sha(bytes));return file;
}
function materialize(dir,verify=false){
 fs.mkdirSync(dir,{recursive:true});
 assert.ok(!fs.lstatSync(dir).isSymbolicLink());
 const files={};
 for(const name of Object.keys(definitions)){
  const bytes=build(name),file=ensureFile(path.join(dir,name+'.wav'),bytes);
  const spec=definitions[name];files[name]={sha:sha(bytes),file:path.basename(file),...spec};
  if(verify){
   const f=Audio.analyzeFile(file,{frameDuration:1/fps});
   assert.deepEqual(f.candidates.map(x=>x.sample),spec.hits.map(t=>Math.round(t*sr)));
   assert.equal(f.silent,name==='zero');
   assert.ok(f.candidates.every(x=>x.confidence>=.6));
  }
 }
 const data={sr,fps,seconds,files,cases};
 ensureFile(path.join(dir,'index.json'),Buffer.from(JSON.stringify(data,null,2)+'\n'));
 return data;
}
if(require.main===module){
 const dir=path.resolve(process.argv[2],'native-input');
 const out=materialize(dir,true);
 console.log(JSON.stringify({dir,files:Object.keys(out.files),cases:Object.keys(cases)}));
}
module.exports={materialize,cases,definitions,build,sha,ensureFile};
