'use strict';
// Browser only. Load a previously saved project fixture through the demo
// host. Its selected-layer read uses the same selection as its status read.
// No temporary button or change to the shipping library is allowed here.
const a=require('node:assert/strict');
async function readLegacyWindow({js,until,wait}) {
 const id=await js(`(async()=>{
   const h=window.DoveDemoHost,old=window.DovePresets.find('pip');
   if(!h||window.DovePresets.available('pip')||document.querySelector('[data-card=pip]'))throw Error('legacy fixture or library mismatch');
   if(!h.legacyReadFixture){
     const send=h.request;
     h.request=function(action,q){return send.call(this,action==='selected'?'status':action,q);};
     h.legacyReadFixture=true;
   }
   const r=await h.request('apply',{preset:old,params:old.params,frames:12,stack:true});
   if(r.targetId!==h.comp.selected)throw Error('demo selection');
   return r.targetId;
 })()`);
 a(Number.isSafeInteger(id));
 await wait(750);
 await js('window.dispatchEvent(new Event("focus"))');
 await until('DovePanelInfo().bound==='+id+'&&DoveStudioState().bound?.preset==="pip"');
 a.equal(await js('document.querySelectorAll("[data-card=pip]").length'),0);
}
module.exports=readLegacyWindow;