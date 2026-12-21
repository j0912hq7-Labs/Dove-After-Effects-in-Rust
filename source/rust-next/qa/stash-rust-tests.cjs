'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),p=require('node:path'),h=require('node:crypto');
const [out,records,op]=process.argv.slice(2),dir=process.env.CARGO_TARGET_DIR;
a.equal(dir,'C:\\DoveLab\\RN20261219\\rust-build');
a.equal(out,'D:\\DoveLab\\RN20261219\\debug-stash-29');
a(['copy','verify'].includes(op));
const destination=p.join(out,'debug'),src=p.join(dir,'debug');
const sha=f=>h.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const log=p.join(records,'rust','debug-stash-29.json');
function parent(d){
 for(;;){const s=fs.lstatSync(d);a(s.isDirectory()&&!s.isSymbolicLink());a.equal(fs.realpathSync.native(d),d);let next=p.dirname(d);if(next===d)break;d=next;}
}
parent(src);parent(p.dirname(out));if(op==='copy'){fs.mkdirSync(out);fs.mkdirSync(destination)}parent(destination);
let rows=[],hard=new Map();
function visit(b,o){
 for(let v of fs.readdirSync(b,{withFileTypes:true})){
  const f=p.join(b,v.name),t=p.join(o,v.name),r=p.relative(src,f);a(f.startsWith(src+p.sep)&&t.startsWith(destination+p.sep));a(!v.isSymbolicLink());
  if(v.isDirectory()){if(op==='copy')fs.mkdirSync(t);parent(t);visit(f,t);continue}
  a(v.isFile());const s=fs.lstatSync(f,{bigint:true}),x=sha(f);
  if(op==='copy')fs.copyFileSync(f,t,fs.constants.COPYFILE_EXCL);
  a(fs.lstatSync(t).isFile());a.equal(sha(t),x);a.equal(sha(f),x);
  rows.push({file:r,size:Number(s.size),sha256:x});const k=hard.get(s.ino)||{n:Number(s.nlink),count:0};k.count++;hard.set(s.ino,k);
 }
}
visit(src,destination);for(let z of hard.values())a.equal(z.count,z.n);
a.equal(rows.length,2220);a.equal(hard.size,2205);rows.sort((a,b)=>a.file<b.file?-1:1);
const raw=JSON.stringify({src,destination,rows},null,1)+'\n';if(op==='copy')fs.writeFileSync(log,raw,{flag:'wx',flush:true});a.equal(fs.readFileSync(log,'utf8'),raw);
console.log(sha(log),rows.length,rows.reduce((s,t)=>s+t.size,0));