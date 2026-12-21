'use strict';
// All specimens, including the replacements, live in a fresh test-owned folder.
const {test}=require('node:test'),a=require('node:assert/strict'),os=require('node:os');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a81sAAAAASUVORK5CYII=','base64');
const source=fs.readFileSync(path.join(__dirname,'../Dove/js/frame-view.js'),'utf8');
async function context(t,patch){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'德芙-实帧-'));
 t.after(()=>{
   // No recursive cleanup. Remove only files created by the test below.
   for(const k of fs.readdirSync(base)){
     a.match(k,/^(stored|DoveView-[0-9a-f]{32})$/);
     const d=path.join(base,k);a.ok(fs.lstatSync(d).isDirectory());
     for(const name of fs.readdirSync(d)){
       a.ok(['peak.png','original.png','other.png'].includes(name));
       fs.unlinkSync(path.join(d,name));
     }
     fs.rmdirSync(d);
   }
   fs.rmdirSync(base);
 });
 const m={exports:{}},custom=patch?patch(fs):fs;
 vm.runInNewContext(source,{module:m,require:k=>k==='fs'?custom:k==='os'?{tmpdir:()=>base}:require(k),Buffer,Map,Promise,setTimeout});
 const api=m.exports,token=await api.begin(),dir=path.join(base,'DoveView-'+token),file=path.join(dir,'peak.png');
 a.ok(fs.lstatSync(dir).isDirectory());fs.writeFileSync(file,png,{flag:'wx'});
 return {api,token,file,dir,base};
}
test('a decoded preview is reclaimed once and never twice',async t=>{
 const {api,token,file,dir}=await context(t);
 const image=await api.read(token);a.equal(image.w,1);a.equal(image.h,1);a.equal(image.src.split(',')[1],png.toString('base64'));
 await api.release(token);a.ok(!fs.existsSync(dir));await api.release(token);
 await a.rejects(api.read(token));a.ok(!fs.existsSync(file));
});
test('a different file that occupied the same path after read must survive release',async t=>{
 const {api,token,file,dir}=await context(t);await api.read(token);
 fs.renameSync(file,path.join(dir,'original.png'));const sentinel=Buffer.from('keep me');
 fs.writeFileSync(file,sentinel,{flag:'wx'});await api.release(token);
 a.ok(fs.existsSync(file),'replacement was deleted');a.deepEqual(fs.readFileSync(file),sentinel);
});
test('in-place changes after read must also survive release',async t=>{
 const {api,token,file}=await context(t);await api.read(token);
 fs.appendFileSync(file,'changed');await api.release(token);a.ok(fs.existsSync(file),'modified file was deleted');
 a.equal(fs.statSync(file).size,png.length+7);
});
test('a directory replaced after read must survive even if it is empty',async t=>{
 const {api,token,file,dir,base}=await context(t);await api.read(token);
 fs.renameSync(dir,path.join(base,'stored'));fs.mkdirSync(dir);
 await api.release(token);a.ok(fs.existsSync(dir),'replacement directory was deleted');a.ok(!fs.existsSync(file));
});
test('a copied file in a replacement directory cannot be consumed',async t=>{
 const {api,token,file,dir,base}=await context(t);fs.renameSync(dir,path.join(base,'stored'));fs.mkdirSync(dir);
 fs.writeFileSync(file,png,{flag:'wx'});await a.rejects(api.read(token));await api.release(token);a.deepEqual(fs.readFileSync(file),png);
});
test('a file with a second hard link is not a private preview',async t=>{
 // exFAT cannot create a hard link. Exercise the same metadata condition there.
 let model=false;
 const {api,token,file,dir}=await context(t,orig=>({...orig,promises:{...orig.promises,async lstat(p,o){
    const st=await orig.promises.lstat(p,o);
    if(model&&st.isFile())Object.defineProperty(st,'nlink',{value:o&&o.bigint?2n:2});
    return st;
 }}}));
 try{fs.linkSync(file,path.join(dir,'other.png'));a.equal(fs.statSync(file).nlink,2);}
 catch(e){
   if(!['EISDIR','ENOSYS','ENOTSUP','EOPNOTSUPP'].includes(e.code))throw e;
   model=true;t.diagnostic('No hard links on this volume, injected link count 2');
 }
 await a.rejects(api.read(token));await api.release(token);a.deepEqual(fs.readFileSync(file),png);
});
test('the actual open handle must match the preflight file',async t=>{
 const {api,token,file}=await context(t,orig=>({...orig,promises:{...orig.promises,async open(p,mode){
  orig.renameSync(p,path.join(path.dirname(p),'original.png'));orig.writeFileSync(p,png,{flag:'wx'});return orig.promises.open(p,mode);
 }}}));await a.rejects(api.read(token));await api.release(token);a.deepEqual(fs.readFileSync(file),png);
});
test('cancelling while waiting for I/O leaves an unverified file untouched',async t=>{
 let notify,permit;
 const outer=new Promise(r=>notify=r),go=new Promise(r=>permit=r);
 const {api,token,file}=await context(t,orig=>({...orig,promises:{...orig.promises,async open(p,mode){
   const f=await orig.promises.open(p,mode);notify();await go;return f;
 }}}));
 const read=api.read(token);await outer;await api.release(token);permit();
 await a.rejects(read);a.deepEqual(fs.readFileSync(file),png);
});
test('a later file with identical bytes and saved mtime is not disposable',async t=>{
 const {api,token,file,dir}=await context(t);await api.read(token);const old=fs.statSync(file);
 fs.renameSync(file,path.join(dir,'original.png'));fs.writeFileSync(file,png,{flag:'wx'});fs.utimesSync(file,old.atime,old.mtime);
 await api.release(token);a.ok(fs.existsSync(file),'copy was deleted');a.deepEqual(fs.readFileSync(file),png);
});
test('a malformed image cannot be marked ready for cleanup', async t=>{
 const {api,token,file}=await context(t);const invalid=Buffer.from(png);invalid.writeUInt32BE(0,16);fs.writeFileSync(file,invalid);
 await a.rejects(api.read(token));await api.release(token);a.deepEqual(fs.readFileSync(file),invalid);
});
test('the second read and an unknown token never acquire the first ticket',async t=>{
 const {api,token,dir}=await context(t);await a.rejects(api.read(token+'0'));await api.release('unknown');
 const v=await api.read(token);a.equal(v.w,1);await a.rejects(api.read(token));await api.release(token);a.ok(!fs.existsSync(dir));
});
