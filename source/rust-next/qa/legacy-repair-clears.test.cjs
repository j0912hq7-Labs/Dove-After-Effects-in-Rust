'use strict';
const A=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
// Invoke the shipped function, not a copy of its control flow. Each trial
// starts with a simulated caller-owned group and checks that it survives.
const text=fs.readFileSync(path.join(__dirname,'../Dove/jsx/bridge.jsx'),'utf8');
const found=text.match(/^    function repairClears\(c\) \{[\s\S]*?^    \}/m);
A.ok(found);
function simulate(items,options={}){
 const calls=[],edits=[],stack=['parent'];
 class CompItem{
  constructor(){this.numLayers=items.length;}
  layer(index){return items[index-1];}
 }
 const app={
  beginUndoGroup(label){
   calls.push('begin');A.equal(label,'德芙 · 对齐辅助层');
   if(options.reject)throw Error('not opened');
   stack.push(label);
  },
  endUndoGroup(){calls.push('end');stack.pop();}
 };
 const repair=vm.runInNewContext('('+found[0]+')',{
  app,CompItem,g:{DoveRoto:{metadata:l=>l.roto?{assets:{clear:4}}:null}},
  metadata:l=>l.unrelated||l.roto?null:{assets:{clear:2}},
  clearOf:l=>l.missing?null:l.clear,
  clearFits:l=>l.fits,
  fitClear:(clear,layer)=>{
   edits.push(layer.id);
   if(layer.throws)throw Error('isolated fixture failure');
   if(!layer.stale)clear.fits=true;
  }
 });
 const fixed=repair(options.invalid?{}:new CompItem());
 A.deepEqual(stack,['parent'],'caller-owned undo group must remain intact');
 return {calls,edits,fixed};
}
const row=(id,overrides={})=>({id,clear:{fits:false},...overrides});
test('repair skips empty, unrelated, matching, selected or locked helpers without touching history',()=>{
 for(const [items,opts] of [[[],{}],[[],{invalid:true}],[[row(1,{selected:true}),row(2,{unrelated:true}),row(3,{missing:true}),
  row(4,{clear:{locked:true}}),row(5,{clear:{fits:true}})],{}]])
  A.deepEqual(simulate(items,opts),{calls:[],edits:[],fixed:0});
});
test('a helper failure before the first successful change does not create an extra undo group',()=>{
 for(const first of [{throws:true},{stale:true}]){
  A.deepEqual(simulate([row(1,first),row(2),row(3,{roto:true})]),{calls:['begin','end'],edits:[1,2,3],fixed:2});
 }
});
test('all failed attempts release only their own group',()=>{
 A.deepEqual(simulate([row(1,{throws:true}),row(2,{throws:true})]),{calls:['begin','end'],edits:[1,2],fixed:0});
 A.deepEqual(simulate([row(1)],{reject:true}),{calls:['begin'],edits:[],fixed:0});
});
test('multiple valid helpers use one group and count only verified changes',()=>{
 A.deepEqual(simulate([row(1),row(2,{stale:true}),row(3,{selected:true}),row(4)]),{calls:['begin','end'],edits:[1,2,4],fixed:2});
});
