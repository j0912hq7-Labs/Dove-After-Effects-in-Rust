'use strict';
const test=require('node:test'),A=require('node:assert/strict');
const t=require('./legacy-chart-prism8s.cjs'),driver=require('./legacy-chart.cjs');
test('all retired trial names fail before any native call',()=>{
 for(const name of ['prism8s','prism8s-pilot','prism8s-probe','prism8s-8','prism8s-20','prism8s-x']){
  A.throws(()=>driver.options(name),/disabled after an AE crash/);
  A.throws(()=>t.options(name),/disabled after an AE crash/);
 }
 A.equal(driver.options('prism8r-pilot').group,'prism8r-pilot');
});
test('direct module access yields neither source nor host operations',()=>{
 A.ok(Object.isFrozen(t));A.equal(t.experiment,undefined);
 let calls=0;const sentinel=new Proxy({},{get(){calls++;throw Error('unexpected access');}});
 for(const name of ['source','run'])A.throws(()=>t[name](sentinel),/disabled after an AE crash/);
 A.equal(calls,0);
});
