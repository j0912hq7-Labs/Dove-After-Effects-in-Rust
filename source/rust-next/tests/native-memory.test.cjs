'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const m=require('../Dove/js/native-memory.js');
test('Native memory protocol keeps zero free commit and rejects incomplete or unsafe readings',()=>{
 assert.deepEqual(m.parse('DOVE_MEM_V1 123 0\r\n'),[123,0]);
 assert.deepEqual(m.parse('DOVE_MEM_V1 0 111'),[0,111]);
 for(const invalid of ['1 2','DOVE_MEM_V1 12','DOVE_MEM_V2 123 23','DOVE_MEM_V1 1 -42','DOVE_MEM_V1 1 1e-6','DOVE_MEM_V1 23 999999999999999999','DOVE_MEM_V1 24 33\nDOVE_MEM_V1 45 55']){
  assert.throws(()=>m.parse(invalid));
 }
});
test('A missing or changed helper is never started',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'Dove-native-test-')),dir=path.join(root,'bin','win');
 fs.mkdirSync(dir,{recursive:true});
 let calls=0;
 const cp={execFile(){calls++;throw Error('must not run')}};
 try{
  await assert.rejects(m.read(root,cp));
  const file=path.join(dir,'dove-headroom.exe');
  fs.writeFileSync(file,'test bytes, not executable');
  await assert.rejects(m.read(root,cp));
  assert.equal(calls,0);
  fs.unlinkSync(file);
 }finally{fs.rmdirSync(dir);fs.rmdirSync(path.dirname(dir));fs.rmdirSync(root);}
});
