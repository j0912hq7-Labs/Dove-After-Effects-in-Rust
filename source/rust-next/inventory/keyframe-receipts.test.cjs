'use strict';
// Negative controls mutate disposable in-process objects only.
const {test}=require('node:test'),a=require('node:assert/strict');
const {raw,verifyReceipts,replay,report}=require('./keyframe-receipts.cjs'),l=require('./legacy-data.cjs');
const path=require('node:path'),root=l.dir('RN'),sha=l.sha(path.join(root,'wasm/engine.wasm'));
function rejectChange(obj,key,value,verify=verifyReceipts){
 const prior=obj[key];
 try{obj[key]=value;a.throws(verify,a.AssertionError);}
 finally{obj[key]=prior}
}
test('same real native request yields identical plans from the frozen and development engines',()=>{
 const {old,current,proof}=report();
 a.equal(proof.tickets,15);a.equal(proof.pairs.length,7);a.deepEqual(old.plans,current.plans);
 a.deepEqual(current.plans.map(t=>t.count),[40,10]);
});
test('wrong receipt, project epoch, layer proof and dirty return cannot pass',()=>{
 rejectChange(raw['05-keyframeCopy'].ticket,'id','wrong');
 rejectChange(raw['08-keyframeInspect'].req.expect,'projectKey',raw.initial.doc.epoch);
 rejectChange(raw.returned,'layers','wrong');rejectChange(raw.returned,'dirty',true);
});
test('a lost hand edit, disabled expression, or a changed unselected key is detected',()=>{
 rejectChange(raw.retained.props.X.keys[1],'v',raw['after-bake'].props.X.keys[1].v);
 rejectChange(raw.restored.props.O,'expr','');
 rejectChange(raw.reopened.props.R.keys.at(-1),'label',91);
 rejectChange(raw.restored.props.P.keys[0].spatial[0],0,-1);
 rejectChange(raw.restored.props.R.keys[0].ease[1][0],1,43);
});
test('reject a wrong engine digest, altered timing plan or wrong reverse points on replay',()=>{
 a.throws(()=>replay(root,'0'.repeat(64)),a.AssertionError);
 const run=()=>replay(root,sha);
 rejectChange(raw['07-keyframeBake'].req.plan.lanes[1].spans[0][1],0,0.25,run);
 rejectChange(raw['03-keyframeApply'].req.curve[42],1,-1,run);
});

