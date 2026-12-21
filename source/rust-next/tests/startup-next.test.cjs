'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'../Dove'),build='com.local.dove.rust/3.4.0';
function startHarness(){
 let drop='',pkg={},previous={oldProject:true},context;
 function Location(p){this.fsName=p;this.exists=fs.existsSync(p);this.name=path.basename(p)}
 Location.prototype.open=()=>true;
 Location.prototype.read=function(){return fs.readFileSync(this.fsName,'latin1')};
 Location.prototype.close=()=>{};
 const $={global:{__DoveBoot:previous},os:'Windows',evalFile(f){
    if(f.name===drop)return;
    return vm.runInContext(fs.readFileSync(f.fsName,'utf8'),context,{filename:f.name});
 }};
 context=vm.createContext({$,File:Location,Folder:Location,app:{version:'27'}});
 vm.runInContext(fs.readFileSync(path.join(root,'jsx/bootstrap.jsx'),'utf8'),context);
 pkg=$.global.__DoveBuilds[build];
 return {pkg,run(file){drop=file;let r=JSON.parse(pkg.DoveCEPBootstrap.start(encodeURIComponent(root)));assert.equal($.global.__DoveBoot,previous);return r}};
}
test('an evalFile that returns without installing the dispatcher is never reported as connected',()=>{
 const h=startHarness();
 let r=h.run('host.jsx');assert.equal(r.ok,false,JSON.stringify(r));assert.match(r.error,/host\.jsx/);
 assert.deepEqual(Object.keys(h.pkg).sort(),['DoveBuild','DoveCEPBootstrap']);
});
test('a previous good connection cannot mask a partial module reload or lose operation receipts',()=>{
 const h=startHarness(),first=h.run(''); assert.equal(first.ok,true,JSON.stringify(first));
 const history=h.pkg.DoveOutcomes;
 for (const f of ['cuts.jsx','live.jsx','adapter33.jsx','heritage.js','heritage.jsx','rust-host.jsx','host.jsx']){
   const old={...h.pkg};
   let r=h.run(f);assert.equal(r.ok,false,'missed '+f);assert.ok(r.error.includes(f),r.error);
   assert.deepEqual(Object.keys(h.pkg).sort(),Object.keys(old).sort());
   for(const k in old) assert.ok(old[k]===h.pkg[k],f+' replaced '+k+' before a successful load');
   r=h.run('');assert.equal(r.ok,true,JSON.stringify(r));assert.equal(h.pkg.DoveOutcomes,history);
   assert.equal(typeof h.pkg.DoveCEP21.dispatch,'function');
 }
});
