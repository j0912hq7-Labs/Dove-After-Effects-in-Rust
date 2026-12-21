'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {sameFile}=require('../delivery/field-kit/field.cjs');
const fd={dev:4088588292n,ino:15481123720646305n,size:83344536n,
 nlink:1n,birthtimeNs:701n,mtimeNs:702n,ctimeNs:703n};
const entry={...fd,dev:0n};
test('NTFS file number stays exact and zero volume is accepted from Windows lstat only',()=>{
 assert(sameFile(entry,fd,true));
 assert(!sameFile(entry,fd));
 assert(!sameFile(fd,entry,true));
 assert(!sameFile({...entry,dev:22n},fd,true));
 assert(sameFile(fd,{...fd}));
 const neighbor={...fd,ino:fd.ino-1n};
 assert.equal(Number(neighbor.ino),Number(fd.ino));
 assert(!sameFile(entry,neighbor,true));
});
test('independently opening a changed file fails identity, link, timestamp or byte checks',()=>{
 for(const key of Object.keys(fd)){
  const changed={...fd,[key]:fd[key]+1n};
  assert(!sameFile(fd,changed),key);
  if(key!=='dev')assert(!sameFile(entry,changed,true),key);
 }
});