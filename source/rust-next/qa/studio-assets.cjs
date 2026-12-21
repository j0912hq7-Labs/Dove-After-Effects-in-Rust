'use strict';
// Pure disk work. No CEP or Adobe connection is opened by this module.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm'),a=require('node:assert/strict');
const png=require('../Dove/js/png.js');
const profiles=require('./chocolate-profile.cjs'),profile=profiles.use();
const base=path.join(profiles.root,profile.sample),{inputDigest,chocolate,root:reviewRoot}=profile;
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const save=(f,x)=>fs.writeFileSync(f,JSON.stringify(x,null,2)+'\n',{flag:'wx',flush:true});
function regular(f) {
 const s=fs.lstatSync(f);a(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1,'not a private ordinary file '+f);return s;
}
function child(root,parts,create=false) {
 let at=path.resolve(root);
 for(const part of ['',...parts]){
  if(part){a.match(part,/^[\w-]+$/);at=path.join(at,part);}
  if(!fs.existsSync(at)&&create)fs.mkdirSync(at);
  const info=fs.lstatSync(at);
  a(info.isDirectory()&&!info.isSymbolicLink(),'unexpected directory '+at);
 }
 return at;
}
function resultRoot(cfg,create=false){
 if(!chocolate)return cfg.output;
 a.equal(cfg.run,'ae501');
 a.equal(path.resolve(cfg.proof),path.resolve(profiles.root,'..',cfg.run));
 return child(reviewRoot,[cfg.run],create);
}
function config(id){
 if(chocolate)a.equal(id,'ae501');
 a.match(id,/^ae5\d\d$/);
 const lab=path.resolve(process.env.DOVE_LAB);
 const out=child(lab,[id]);const file=path.join(out,'cep-stage.json');regular(file);
 const cfg=read(file);
 a.equal(cfg.run,id);a.equal(cfg.output,out);a.equal(cfg.fixture,path.join(out,'fixture.aep'));
 a.match(cfg.content,/^[a-f0-9]{8}$/);
 return cfg;
}
function enumerate(){
 const w={};const ctx=vm.createContext({window:w});
 for(const name of ['presets','heritage','camera-presets']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../Dove/js',name+'.js'),'utf8'),ctx,{timeout:2500});
 }
 const lead=['bright','flash','rgb','timeslice'];
 const list=w.DovePresets.libraryPresets.map(p=>({id:p.id,name:p.name,fx:p.fx||null,adapter:p.adapter||null,
   kind:p.fx?'fx':p.roto?'roto':p.requiresAnalysis?'analysis':'ordinary',
   family:p.heritageLabel||null,priority:lead.includes(p.id)?lead.indexOf(p.id):100}));
 list.sort((x,y)=>x.priority-y.priority);
 for(const item of w.DoveCamPresets.moves)list.push({id:item.id,name:item.name,kind:'camera',type:item.type});
 for(const item of list)a.match(item.id,/^[\w-]+$/);
 a.equal(new Set(list.map(c=>c.id)).size,list.length);
 // The registry array belongs to the VM. JSON reports and seal checks
 // compare against ordinary arrays in this process.
 return Array.from(list);
}
const cards=enumerate();
function pick(group){
 a.match(group,/^[\w,-]+$/);
 if(group==='four')return cards.filter(p=>p.priority<4);
 if(group==='normal')return cards.filter(p=>['ordinary','fx'].includes(p.kind));
 if(group==='all')return cards;
 if(['ordinary','fx','roto','analysis','camera'].includes(group))return cards.filter(p=>p.kind===group);
 const selected=group.split(',').map(id=>{const entry=cards.find(p=>p.id===id);a(entry,'unknown card '+id);return entry;});
 a.equal(new Set(selected).size,selected.length);return selected;
}
function source(){
 if(chocolate){
  profiles.pinned();child(profiles.root,[profile.sample]);
  for(const side of ['A','B']){
   const files=fs.readdirSync(child(base,[side])).sort();
   a.deepEqual(files,Array.from({length:36},(_,i)=>side+'_'+String(i).padStart(4,'0')+'.png'));
  }
 }
 const file=path.join(base,'manifest.json');regular(file);
 const raw=fs.readFileSync(file);a.equal(sha(raw),inputDigest,'unexpected input render');
 const x=JSON.parse(raw);a.equal(x.frames.length,72);
 return chocolate?profiles.validateManifest(x):x.frames;
}
function inspect(file,frame,seen){
 const info=regular(file);
 if(chocolate)a.equal(info.size,frame.bytes);
 const data=fs.readFileSync(file);
 a.equal(sha(data),frame.sha256,'wrong source '+frame.file);
 a.equal(data.length,frame.bytes);
 const p=png.decode(data),wide=chocolate&&frame.shot==='B';
 a.deepEqual([p.width,p.height,p.depth,p.channels],wide?[960,540,8,3]:[640,360,8,3]);
 if(seen&&chocolate){
  const digest=sha(p.data);a(!seen.has(digest),'duplicate decoded source '+frame.file);
  seen.add(digest);
 }
 return data;
}
// Only the validation reference is cropped. The host receives the intact
// full-rate sequence, retaining the genuine picture outside the viewer.
function compositionInput(img,shot){
 if(!chocolate||shot!=='B')return img;
 a.deepEqual([img.width,img.height,img.depth,img.channels],[960,540,8,3]);
 const data=Buffer.alloc(640*360*3),stride=960*3;
 for(let y=0;y<360;y++){
  const offset=(y+90)*stride+160*3;
  data.set(img.data.subarray(offset,offset+640*3),y*640*3);
 }
 return {...img,width:640,height:360,data};
}
function inputHome(out,copy=false){
 if(!chocolate)return child(out,['studio-input-v1'],copy);
 const digest=profiles.pinned();
 return child(reviewRoot,['ae501','studio-input-'+profile.sample+'-'+digest.slice(0,12)],copy);
}
function stage(out,copy=false){
 const entries=source(),files={};
 const work=inputHome(out,copy),seen=new Set();
 for(const shot of ['A','B']){
  const dir=child(work,[shot],copy),names=[];
  for(let frame=0;frame<36;frame++){
   const name=shot+'_'+String(frame).padStart(4,'0')+'.png',record=entries.find(r=>r.shot===shot&&r.frame===frame);
   a.equal(record.file,shot+'/'+name);names.push(name);
   const dest=path.join(dir,name);
   if(copy&&!fs.existsSync(dest)){
    const input=path.join(base,shot,name);
    fs.writeFileSync(dest,inspect(input,record),{flag:'wx'});
   }
   inspect(dest,record,seen);
   if(frame===0)files[shot]=dest.replace(/\\/g,'/');
  }
  a.deepEqual(fs.readdirSync(dir).sort(),names,'sequence directory must have exactly 36 frames');
 }
 if(chocolate)a.deepEqual(fs.readdirSync(work).sort(),['A','B']);
 return {files,inputDigest,frameRate:30,frames:36};
}
function locations(cfg,tag,create){
 a.match(tag,/^[a-z][a-z0-9-]{0,17}$/);
 if(chocolate){
  profiles.checkTag(tag);a.match(cfg.content,/^[a-f0-9]{8}$/);
  return child(resultRoot(cfg,create),['studio',cfg.content,tag],create);
 }
 a(!/^ch[0-9]{2,3}$/.test(tag),'use chocolate-qa.cjs for chocolate batches');
 // Keep the final native pictures on the evidence disk. The AE fixture
 // and the one-writer lock stay in the original lab directory.
 if(/^b[3-9][0-9]*$/.test(tag)){
  a.match(cfg.run,/^ae5\d\d$/);a.match(cfg.content,/^[a-f0-9]{8}$/);
  a.equal(path.resolve(cfg.proof),path.resolve(base,'../..',cfg.run));
  return child(cfg.proof,['studio',cfg.content,tag],create);
 }
 return child(cfg.output,['pending','studio',cfg.content,tag],create);
}
module.exports={base,sha,read,save,regular,child,config,inspect,compositionInput,source,stage,cards,pick,inputDigest,locations,
 profile,chocolate,reviewRoot,inputHome,resultRoot,decorate:profiles.decorate};
if(require.main===module){
 const [mode,group='normal']=process.argv.slice(2);
 if(mode==='list'){const list=pick(group);console.log(list.length,list.map(p=>p.id).join(','));}
 else if(mode==='source'){const frames=source(),seen=new Set();for(const f of frames)inspect(path.join(base,f.file),f,seen);console.log(frames.length,'verified');}
 else if(mode==='stage'){const cfg=config(group);console.log(stage(cfg.output,true));}
 else throw Error('studio-assets.cjs list [group] | source | stage ae501');
}
