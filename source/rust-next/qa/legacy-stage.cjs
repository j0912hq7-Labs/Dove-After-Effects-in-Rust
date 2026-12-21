'use strict';
// Offline only. The source and existing destination must match the sealed archive.
// A second invocation verifies existing files and fills in only missing files.
const {fs,path,A,read,write,child,locations,stage,playlist,manifestSHA}=require('./legacy-plan.cjs');
function config(run,mode=process.env.DOVE_WRITE_LOCAL==='1'){
 A.match(run,/^ae5\d\d$/);
 const root=path.resolve(process.env.DOVE_LAB,run),cfg=read(path.join(root,'cep-stage.json'));
 A.equal(run,cfg.run);A.equal(root,cfg.output);
 if(mode){cfg.officialProof=cfg.proof;cfg.proof=child(root,'pending',true);}
 return cfg;
}
function prepare(cfg,which='all') {
 const loc=locations(cfg,true),free=fs.statfsSync(loc.lab);
 A.ok(free.bavail*free.bsize>200*1024**2,'不足 200 MiB，先检查隔离目录空间');
 const rows=[];
 for(const g of playlist(which)){
  const entry=stage(loc.lab,g,true);
  const file=child(loc.lab,g.id+'/stage.json');
  const row={run:cfg.run,content:cfg.content,manifestSHA,...entry};
  if(fs.existsSync(file))A.deepEqual(read(file),row);else write(file,row);
  console.log(g.id,g.parent,g.cards.length,'cards',entry.assets,'assets',entry.project);
  rows.push(row);
 }
 console.log('proof',loc.proof);
 return rows;
}
module.exports={config,prepare};
if(require.main===module)prepare(config(process.argv[2]),process.argv[3]);
