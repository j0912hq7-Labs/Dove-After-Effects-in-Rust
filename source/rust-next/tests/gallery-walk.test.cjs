'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readOnlyRange} = require('../qa/gallery-walk.cjs');
const row = (seq,action='selected',code='')=>({seq,action,code,id:'op-'+seq,frame:61});

test('gallery observes each read once, allowing overlap in successive ring buffers',()=>{
 const reads=[];
 assert.equal(readOnlyRange(17,[row(16),row(17),row(18)],reads),18);
 assert.equal(readOnlyRange(18,[row(18),row(19,'status')],reads),19);
 assert.equal(readOnlyRange(19,[row(19)],reads),19);
 assert.deepEqual(reads.map(r=>[r.seq,r.action]),[[18,'selected'],[19,'status']]);
});
test('camera accepts only read-only camStatus, the library rejects that action',()=>{
 assert.equal(readOnlyRange(2,[row(3,'camStatus')],[],'camera'),3);
 assert.throws(()=>readOnlyRange(2,[row(3,'camStatus')],[]));
 assert.throws(()=>readOnlyRange(2,[row(3,'camUpdate')],[],'camera'));
});
test('a missing receipt, reset, write, failed read or out-of-scope action fails gallery evidence',()=>{
 for(const v of [[row(21)],[],[row(18)],[row(20,'apply')],[row(20,'adjust')],
                  [row(20,'selected','not_ready')],[row(20,'unknown')]]){
  assert.throws(()=>readOnlyRange(19,v,[]));
 }
});