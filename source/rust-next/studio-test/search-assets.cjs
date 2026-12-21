'use strict';
// Read only sealed vehicle shots, never a user photo or source sequence.
// A composite catalog is test input only. Each cell tracks its capture ID.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('../qa/studio-assets.cjs'),{catalogSource}=require('../qa/studio-atlas.cjs');
function load(){
  const lab=path.resolve(process.env.DOVE_LAB),media=new Map(),manifest={},trials=[],source={};
  const dirs=[process.env.DOVE_STUDIO_ATLAS,process.env.DOVE_STUDIO_DELTA].filter(Boolean);
  a(dirs.length>0);
  for(const [i,folder] of dirs.entries()){
    const home=path.resolve(folder),parts=path.relative(lab,home).split(path.sep);
    a.equal(parts.length,6);
    const [run,pending,kind,content,tag,digest]=parts;
    a.match(run,/^ae5\d\d$/);a.equal(pending,'pending');a.equal(kind,'studio-atlas');
    a.match(content,/^[a-f0-9]{8}$/);a.match(tag,/^[a-z0-9-]+$/);a.match(digest,/^[a-f0-9]{16}$/);
    a.equal(disk.child(lab,parts),home);
    const seal=path.join(home,'verified.json');disk.regular(seal);
    const verified=disk.read(seal);
    function read(key){
      const parts=key.split('/'),name=parts.pop();
      a.match(name,/^[\w-]+\.(?:png|json|js)$/);
      const file=path.join(disk.child(home,parts),name);disk.regular(file);
      const bytes=fs.readFileSync(file);a.equal(disk.sha(bytes),verified[key]);return bytes;
    }
    const report=JSON.parse(read('audit.json')),entries={};
    a.equal(report.schema,'dove-studio-atlas-v1');a.equal(report.run,run);a.equal(report.captureContent,content);
    a.equal(disk.sha(JSON.stringify(report)).slice(0,16),digest);a.equal(report.source,disk.inputDigest);
    for(const c of report.cards){
      a.match(c.id,/^[a-zA-Z0-9_-]{1,60}$/);a.equal(c.id,disk.pick(c.id)[0].id);
      a(!Object.hasOwn(entries,c.id));a.equal(c.file,'img/studio/'+c.id+'.png');
      if(i)a(Object.hasOwn(manifest,c.id));
      a.equal(c.frames.length,12);a.equal(c.last-c.first,11);a(c.peak>=c.first&&c.peak<=c.last);
      const img=read(c.file);a.equal(disk.sha(img),c.sha256);
      entries[c.id]={file:c.file,frames:12,fps:30,poster:(c.cover??(c.peak-c.first)),columns:6,source:'ae'};
      if(c.background==='checker'){
        a.equal(c.id,'roto-cutout');a(c.frames.some(f=>f.translucent>0&&f.alpha.min<f.alpha.max));
        entries[c.id].background='checker';
      }
      media.set(c.file,img);source[c.id]={content,tag,sha256:c.sha256};
    }
    const file=read('js/card-previews.js');
    a.equal(disk.sha(file),report.script);a.equal(disk.sha(catalogSource(entries)),report.script);
    Object.assign(manifest,entries);
    trials.push({content,tag,digest,count:report.cards.length,script:report.script});
  }
  const script=catalogSource(manifest);media.set('js/card-previews.js',script);
  return {media,script,manifest,kind:'sealed-AE-demo-captures',meta:{trials,source,script:disk.sha(script)}};
}
module.exports={load};
if(require.main===module){const r=load();console.log(r.meta.trials,Object.keys(r.manifest).length,r.meta.script);}
