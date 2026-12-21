'use strict';
// input is a fresh output of atelier.py, not a rendered effect. Masks never enter the gallery.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),c=require('node:crypto');
const png=require('../../Dove/js/png.js');
const sha=x=>c.createHash('sha256').update(x).digest('hex');
const [source,result,classic]=process.argv.slice(2).map(f=>p.resolve(f));
a(process.argv.length===4||process.argv.length===5,'master.cjs <B render or original pair> <destination> [sealed A+B original]');
const openGate=!!classic;
if(openGate) {
 const log=JSON.parse(fs.readFileSync(p.join(source,'intent.json')));
 a.equal(log.generator.toLowerCase(),sha(fs.readFileSync(p.join(__dirname,'atelier.py'))));
 a.deepEqual([log.shot,log.width,log.opening,log.frames,log.samples,log.threads,log.device],['B',960,54,'all',128,4,'OPTIX']);
 a.equal(sha(fs.readFileSync(p.join(classic,'manifest.json'))),'7cb025cd7f13215dde43f782003406044dca9b89d4f78b0e361fa1046472181c');
}
const input=shot=>openGate&&shot==='A'?classic:source;
a(!fs.existsSync(result));a(!fs.lstatSync(source).isSymbolicLink());
const metadata={
 origin:'Original 3D film for 德芙 Dove. Procedural lettering, chocolate, berry, silk and lighting. No imported fonts, stock footage, product photography or user media.',
 renderer:'Blender Cycles 4.5.18 / Python 3.11 / OptiX / AgX Medium High Contrast / 0.35 frame shutter',
 source:Object.fromEntries(['atelier.py','signature.cjs','master.cjs'].map(k=>[k,sha(fs.readFileSync(p.join(__dirname,k)))])),
 width:640,height:360,samples:128,threads:6,frameRate:[30,1],framesPerShot:36,pixelAspect:1,encoding:'sRGB RGB8',
 shots:{A:'Milk chocolate on satin with strawberry and cocoa nibs',B:'Heart truffle with a moving cocoa and cream ribbon'}
};
if(openGate)Object.assign(metadata,{threads:{A:6,B:4},gate:{A:[640,360],B:[960,540]},sensorMm:{A:36,B:54},
 centerCrop:[160,90,640,360],aSource:sha(fs.readFileSync(p.join(classic,'manifest.json')))});
const old=openGate&&JSON.parse(fs.readFileSync(p.join(classic,'manifest.json')));
const frames=[],pixels=new Set();
for(const shot of ['A','B'])for(let i=0;i<36;i++){
 const file=shot+'/'+shot+'_'+String(i).padStart(4,'0')+'.png',full=p.join(input(shot),file);
 a.equal(fs.realpathSync.native(full),full);a.equal(fs.lstatSync(full).nlink,1);
 const bytes=fs.readFileSync(full),img=png.decode(bytes);
 const size=openGate?metadata.gate[shot]:[640,360];
 a.deepEqual([img.width,img.height,img.depth,img.channels],[...size,8,3]);
 if(openGate&&shot==='A')a.equal(old.frames[i].sha256,sha(bytes));
 pixels.add(sha(img.data));frames.push({shot,frame:i,file,bytes:bytes.length,sha256:sha(bytes)});
}
a.equal(pixels.size,72);a.equal(new Set(frames.map(f=>f.sha256)).size,72);
fs.mkdirSync(result);for(const k of ['A','B'])fs.mkdirSync(p.join(result,k));
for(const r of frames){
 const target=p.join(result,r.file);fs.copyFileSync(p.join(input(r.shot),r.file),target,fs.constants.COPYFILE_EXCL);
 a.equal(sha(fs.readFileSync(target)),r.sha256);
}
const manifest=p.join(result,'manifest.json');
fs.writeFileSync(manifest,JSON.stringify({metadata,frames},null,2)+'\n',{flag:'wx',flush:true});
console.log(sha(fs.readFileSync(manifest)));
