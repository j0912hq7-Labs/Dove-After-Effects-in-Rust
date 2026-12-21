'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const js=fs.readFileSync(path.resolve(__dirname,'../Dove/js/panel.js'),'utf8');
const section=(start,stop)=>js.slice(js.indexOf('  function '+start+'('),js.indexOf('  function '+stop+'('));
function rig(){
 let groups={},calls=[];
 const state={params:{useMotion:1,protectSubject:1},bound:{targetId:72}};
 const el=(tag,cls,name)=>{
  const attrs={},set=new Set(cls.split(' '));
  return {tag,name,children:[],setAttribute(k,v){attrs[k]=v},getAttribute:k=>attrs[k],appendChild(n){this.children.push(n)},isConnected:true,
   classList:{toggle(k,v){if(v)set.add(k);else set.delete(k)},contains:k=>set.has(k)},
   addEventListener(k,fn){this[k]=fn}};
 };
 const ctx={el,state,rowGeneration:9,$:k=>({querySelector:s=>groups[s.split('"')[1]]})};
 vm.runInNewContext(section('seg','group')+section('setSegActive','shakeTeardown'),ctx);
 for(const key of ['useMotion','protectSubject']){
  groups[key]=ctx.seg([[1,'yes'],[0,'no']],1,v=>{calls.push([key,v]);state.params[key]=v},key);
 }
 return {ctx,state,calls,groups};
}
const active=s=>s.children.filter(b=>b.classList.contains('is-active')).map(b=>b.name);
function check(s,name){
 const arr=Array.from(s.children).filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.name);
 a.deepEqual(active(s),[name]);a.deepEqual(arr,[name]);
}
for(const key of ['useMotion','protectSubject']){
 test(key+' follows local choice without rebuilding the panel and restores the confirmed value',()=>{
  const {ctx,state,calls,groups}=rig(),s=groups[key],params=state.params;
  check(s,'yes');s.children[1].click();check(s,'no');s.children[1].click();
  a.deepEqual(calls,[[key,0]]);a.equal(params[key],0);
  ctx.confirmGuides({...params,[key]:1},true);check(s,'yes');a.equal(params[key],1);
  ctx.confirmGuides({...params,[key]:0},false);check(s,'no');
 });
 for(const reason of ['binding','retired','detached','uncertain'])test('ignore stale '+key+' after '+reason,()=>{
   const {state,ctx,calls,groups}=rig(),s=groups[key];
   if(reason==='binding')state.params={...state.params};
   if(reason==='retired')ctx.rowGeneration++;
   if(reason==='detached')s.isConnected=false;
   if(reason==='uncertain')state.uncertain=true;
   s.children[1].click();a.equal(calls.length,0);check(s,'yes');
 });
}
test('non-numeric options still handle the shake view and settings',()=>{
 const {ctx}=rig();let value='xy';const s=ctx.seg([['xy','XY'],['3d','3D']],value,n=>{value=n});
 s.children[1].click();a.equal(value,'3d');check(s,'3D');
});
test('both content toggles declare their binding and known errors restore confirmed values',()=>{
 for(const k of ['protectSubject','useMotion'])a.ok(js.includes("p."+k+" = v; changed(true); }, '"+k+"')"));
 a.match(js,/confirmGuides\(target\.params, true\)/);a.match(js,/confirmGuides\(data\.params, false\)/);
});
