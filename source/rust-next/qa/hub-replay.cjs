'use strict';
// Independent hold-out. No import of the generator, its class distribution,
// expected centres or its evaluator. Never overwrite an answer.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),cp=require('node:child_process');
const png=require('../Dove/js/png.js'),crypto=require('node:crypto');
const [run,binary,mode]=process.argv.slice(2);
a(['seal','predict','verify'].includes(mode));
const path=p.join(run,'studio','rig','visual-peak','wheel-blind-3'),out=p.join(run,'rust','portal-axis-v3-seal');
const load=f=>{let s=fs.lstatSync(f);a(s.isFile()&&!s.isSymbolicLink());return fs.readFileSync(f);};
const sha=buf=>crypto.createHash('sha256').update(buf).digest('hex');
const write=(f,x)=>fs.writeFileSync(p.join(out,f),JSON.stringify(x,null,2)+'\n',{flag:'wx'});
const source=p.resolve(__dirname,'../vision-core/src/hub.rs');
const manifest=load(p.join(path,'inputs.json'));
a.equal(sha(manifest),'74fcd11c52338f0712c170332f6fb17fc65f7c4cd6a4aa77e9fa02075ee8071c');
const plan={inputs:sha(manifest),model:sha(load(source)),harness:sha(load(p.join(__dirname,'hub.rs'))),run:sha(load(__filename)),binary:sha(load(binary)),count:144,
 decision:'accept the first returned candidate only, reject empty. Feature score threshold .717 for geometrically paired wheels, .797 alone; require texture, dark tyre, radial agreement and detail. Then require rim fit, final score >= .80 and axes >= 11/12 px. Frozen after groups 1 and 2 development, no use of group 3 labels. Reject centres crossed by long edges, incomplete centre evidence or bright secondary rim. Do not tune with holdout labels.'};
if(mode==='seal'){
 fs.mkdirSync(out);write('plan.json',plan);for(const f of [__filename,source,p.join(__dirname,'hub.rs')])fs.copyFileSync(f,p.join(out,p.basename(p.dirname(f))+'-'+p.basename(f)+'.txt'),fs.constants.COPYFILE_EXCL);
 console.log(sha(load(p.join(out,'plan.json'))));process.exit(0);
}
a.deepEqual(JSON.parse(load(p.join(out,'plan.json'))),plan);
const group=JSON.parse(manifest),samples=group.images; a.equal(samples.length,144);
const predictions={images:[]};const seen=new Set();const costs=[];
for(const sample of samples){
 const {id,file,width:w,height:h,sha256}=sample;
 a(!seen.has(id));seen.add(id);
 const filePath=p.resolve(path,file);a(filePath.startsWith(p.join(path,'png')+p.sep));a.equal(p.extname(filePath),'.png');
 const bytes=load(filePath);a.equal(sha(bytes),sha256);const image=png.decode(bytes);
 a.deepEqual([image.width,image.height,image.depth,image.channels],[w,h,8,3]);
 const header=Buffer.alloc(4);header.writeUInt16LE(w);header.writeUInt16LE(h,2);
 const start=performance.now();
 const proc=cp.spawnSync(binary,[],{input:Buffer.concat([header,image.data]),windowsHide:true,timeout:60000,encoding:'utf8',maxBuffer:100000});
 a.equal(proc.status,0,proc.stderr);const candidates=JSON.parse(proc.stdout);a(candidates.length<=2);
 for(const q of candidates){a(q.x>=0&&q.x<w&&q.y>=0&&q.y<h&&q.rx>0&&q.ry>0&&q.score>=0&&q.score<=1);}
 predictions.images.push({id,candidates});costs.push(performance.now()-start);
}
if(mode==='predict'){write('predictions.json',predictions);write('native-process-times.json',costs);}
const got=load(p.join(out,'predictions.json'));a.deepEqual(JSON.parse(got),predictions);
console.log('Native standalone replay',seen.size,predictions.images.filter(x=>x.candidates.length).length,sha(got));