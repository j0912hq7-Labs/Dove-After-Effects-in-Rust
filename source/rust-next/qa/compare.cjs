
'use strict';
const {fs,cfg,path,assert,ensure,bigOutput}=require('./controls.cjs');
const dir=path.join(cfg.proof,'measurements',cfg.content);fs.mkdirSync(dir,{recursive:true});
const pairs=[],res=[];
for(const line of process.argv.slice(3)){
 const [a,b,seq]=line.split('/');ensure(a);ensure(b);
 const fids=seq.includes('-')?Array.from({length:+seq.split('-')[1]-parseInt(seq)+1},(_,i)=>parseInt(seq)+i):seq.split(',').map(Number);
 for(const f of fids) {
  assert(Number.isInteger(f));
  const p=[a,b].map(k=>path.join(bigOutput,k+'-'+f+'.png'));for(const i of p)assert(fs.existsSync(i),i);
  pairs.push(JSON.stringify(p));res.push({a,b,f});
 }
}
const txt=require('child_process').execFileSync(path.join(process.env.CARGO_TARGET_DIR,'release','dove-pixel-proof.exe'),[],{input:pairs.join('\n')+'\n',windowsHide:true,maxBuffer:1024*1024*32,encoding:'utf8'});
const out=txt.trim().split(/\r?\n/).map((t,i)=>({...res[i],...JSON.parse(t)}));assert.equal(out.length,pairs.length);
const save='cf-'+res[0].b+'-'+Date.now()+'.json';fs.writeFileSync(path.join(dir,save),JSON.stringify(out,null,2),{flag:'wx'});
console.log(save);
const keys=new Set(out.map(x=>x.a+'→'+x.b));for(const k of keys){const set=out.filter(x=>x.a+'→'+x.b===k);console.log(k,'changed',set.map(x=>x.any).join(','),'alpha',set.reduce((s,x)=>s+x.alpha,0),'dY',set.map(x=>+x.dY.toFixed(3)).join(','));}
