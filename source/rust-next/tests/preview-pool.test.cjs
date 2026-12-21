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
       a.ok(['peak.png','original.png','other.png'].includes(name)||/^peak-[a-f0-9]{32}\.png$/.test(name));
       fs.unlinkSync(path.join(d,name));
     }
     fs.rmdirSync(d);
   }
   fs.rmdirSync(base);
 });
 const m={exports:{}},custom=patch?patch(fs):fs;
 vm.runInNewContext(source,{module:m,require:k=>k==='fs'?custom:k==='os'?{tmpdir:()=>base}:require(k),Buffer,Map,Promise,setTimeout,clearTimeout});
 const api=m.exports;
 async function next(){
 const {group,token}=await api.reserve();a.match(group,/^[a-f0-9]{32}$/);a.match(token,/^[a-f0-9]{32}$/);a.notEqual(group,token);
 const dir=path.join(base,'DoveView-'+group),file=path.join(dir,'peak-'+token+'.png');
 a.ok(fs.lstatSync(dir).isDirectory());fs.writeFileSync(file,png,{flag:'wx'});
 return {api,group,token,file,dir,base,next};
 }
 t.after(()=>api.disposeIdle());
 return next();
}
async function used(job){const v=await job.api.read(job.token);a.equal(v.w,1);a.equal(v.h,1);a.equal(await job.api.release(job.token),true);}
test('sequential shots reuse an empty private directory, never their PNG names',async t=>{
 const j=await context(t);await used(j);a.ok(fs.existsSync(j.dir));a.ok(!fs.existsSync(j.file));
 const k=await j.next();a.equal(k.group,j.group);a.notEqual(k.token,j.token);a.notEqual(k.file,j.file);
 a.equal(await k.api.release(j.token),false);a.ok(fs.existsSync(k.file));await used(k);
 a.equal(k.api.disposeIdle(),true);a.ok(!fs.existsSync(j.dir));a.equal(k.api.disposeIdle(),false);
});
test('overlapping shots have separate directories and leave at most one idle',async t=>{
 const j=await context(t),k=await j.next();a.notEqual(k.group,j.group);await Promise.all([used(j),used(k)]);
 a.equal(fs.readdirSync(j.base).length,1);j.api.disposeIdle();a.deepEqual(fs.readdirSync(j.base),[]);
});
test('cancellation cannot reclaim or pool an undelivered file',async t=>{
 const j=await context(t);a.equal(await j.api.release(j.token),false);a.deepEqual(fs.readFileSync(j.file),png);
 const k=await j.next();a.notEqual(k.group,j.group);await used(k);k.api.disposeIdle();a.ok(fs.existsSync(j.file));
});
test('a foreign occupant retires the directory without deleting it',async t=>{
 const j=await context(t);await used(j);const file=path.join(j.dir,'other.png');fs.writeFileSync(file,'external',{flag:'wx'});
 const k=await j.next();a.notEqual(k.group,j.group);await used(k);k.api.disposeIdle();a.equal(fs.readFileSync(file,'utf8'),'external');
});
test('an empty directory that replaced the original cannot be reused or deleted',async t=>{
 const j=await context(t);await used(j);
 fs.renameSync(j.dir,path.join(j.base,'stored'));fs.mkdirSync(j.dir);
 const k=await j.next();a.notEqual(k.group,j.group);await used(k);k.api.disposeIdle();a.ok(fs.existsSync(j.dir));
});
test('a stale release cannot touch a new file at the same location',async t=>{
 const j=await context(t);await j.api.read(j.token);fs.renameSync(j.file,path.join(j.dir,'original.png'));
 fs.writeFileSync(j.file,'external',{flag:'wx'});a.equal(await j.api.release(j.token),false);
 const k=await j.next();a.notEqual(k.group,j.group);await used(k);k.api.disposeIdle();a.equal(fs.readFileSync(j.file,'utf8'),'external');
});
test('an occupied idle directory is never removed, even after the timer',async t=>{
 const j=await context(t);await used(j);const file=path.join(j.dir,'other.png');fs.writeFileSync(file,'external',{flag:'wx'});
 a.equal(j.api.disposeIdle(),false);a.equal(fs.readFileSync(file,'utf8'),'external');a.equal(j.api.disposeIdle(),false);
});
