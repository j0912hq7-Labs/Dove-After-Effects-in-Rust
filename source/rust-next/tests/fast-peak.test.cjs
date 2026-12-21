'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const host=fs.readFileSync(path.join(__dirname,'../Dove/jsx/host.jsx'),'utf8');
const block=(start,end)=>host.slice(host.indexOf('    function '+start+'('),host.indexOf(end,host.indexOf('    function '+start+'(')));
const spec=block('previewClock','    function scriptAccess(');
function make(change={},extra={}) {
 const fd=1001/30000, w=[149*fd,161*fd];
 const m={engine:'live',build:'com.local.dove.rust/3.4.0',directLight:true,preset:'flash',lightResponse:2,
   input:{predecessor:null},anchor:155*fd,peak:null,window:w,...change};
 const marks=[],writes=[],comp={frameDuration:fd,id:2,duration:1016*fd,saveFrameToPng(t,f){writes.push([t,f.file])}};
 const l={containingComp:comp,inPoint:150*fd,outPoint:161*fd,id:90,enabled:true};
 const x={signature:()=> 'current',target:()=>l,bridge:{view:()=>m},live:{isLive:()=>true},frameDisplayProfile:()=>null,
   frameOrigin:()=>({startFrame:108000}),frameCount:()=>1016,capture:{tempTicket:()=>({fsName:'here'})},File:function(file){this.file=file;},
   mark:k=>marks.push(k),layerInfo:()=>({cue:{peak:153},window:w}),fail:(msg,code)=>Object.assign(Error(msg),{code}),...extra};
 vm.runInNewContext(spec,x);return {x,m,marks,writes,fd,preview:(req={})=>x.previewPeak({expectSig:'current',token:'c'.repeat(32),...req})};
}
test('single current flash uses exact authored origin, window and envelope-clamped neighbours',()=>{
 for(const [opt,f] of [[{},155],[{step:-33},150],[{step:2},157],[{step:33},160],[{requestedFrame:149},149],[{requestedFrame:161},161]]){
   const r=make(),v=r.preview(opt);a.equal(v.frame,f);a.equal(v.display,108000+f);a.equal(v.peak,155);
   a.deepEqual(r.writes,[[f*r.fd,'here/peak.png']]);a.deepEqual(r.marks,['target','ticket','previewClock','frameWrite']);
 }
 const p=make({peak:0}),v=p.preview({group:'d'.repeat(32)});a.equal(v.peak,150);a.equal(v.group,'d'.repeat(32));
 a.equal(p.writes[0][1],'here/peak-'+'c'.repeat(32)+'.png');
 const q=make({peak:157.65*p.fd});a.equal(q.preview().peak,158);
});
test('unknown generations, stacks, cross-cuts, adapters and malformed values all keep the full inspector path',()=>{
 for(const change of [{build:'other'},{engine:'map'},{directLight:1},{preset:'bright'},{lightResponse:1},{adapter:{}},{input:null},
   {input:{predecessor:'a'}},{aId:1},{window:[3,2]},{window:['0',1]},{window:[0,Infinity]},{anchor:null},{peak:NaN}]){
   const r=make(change);a.equal(r.preview().peak,153);a.ok(r.marks.includes('layerInfo'));a.ok(!r.marks.includes('previewClock'));
 }
 a.equal(make({}, {live:{isLive:()=>false}}).preview().peak,153);
});
test('invalid requests and stale signatures cannot use the shortcut to render',()=>{
 for(const [req,code] of [[{step:2.4},'BAD_REQUEST'],[{step:-2401},'BAD_REQUEST'],[{token:'?'},'BAD_REQUEST'],[{group:'c'.repeat(32)},'BAD_REQUEST'],
   [{expectSig:'past'},'TARGET_CHANGED'],[{requestedFrame:162},'NO_FRAMES'],[{requestedFrame:149.5},'NO_FRAMES']]){
   const r=make();a.throws(()=>r.preview(req),{code});a.equal(r.writes.length,0);
 }
 for(const extra of [{capture:{tempTicket:()=>null}},{File:function(){this.alias=true;}},{File:function(){this.exists=true;}}]){
   const r=make({},extra);a.throws(()=>r.preview(),{code:'PREVIEW_IO'});a.equal(r.writes.length,0);
 }
});
function sel(ids,after,swap={},bad) {
 const rows=[1,2,3,4].map(id=>({id,selected:after.includes(id)})),scans=[];
 const comp={numLayers:rows.length,layer:i=>(scans.push(i),rows[i-1]),get selectedLayers(){return bad?bad(rows):rows.filter(l=>l.selected);}};
 const g={DoveReplaced:swap},x={g};vm.runInNewContext(block('restoreSelection','    // The one table'),x);
 x.restoreSelection({comp,ids});a.equal(g.DoveReplaced,null);
 return [rows.filter(l=>l.selected).map(l=>l.id),scans.length];
}
test('selection restoration skips enumeration exactly for unchanged unique live selections after replacement',()=>{
 a.deepEqual(sel([],[]),[[],0]);a.deepEqual(sel([3,2],[2,3]),[[2,3],0]);
 a.deepEqual(sel([1,2],[2,4],{$1:3,$3:4}),[[2,4],0]);
 a.deepEqual(sel([1,2],[1,4]),[[1,2],4]);a.deepEqual(sel([1],[2],{$1:4}),[[4],4]);
 a.deepEqual(sel([1,2],[1,3],{},r=>[r[0],r[0]]),[[1,2],4]);
 a.deepEqual(sel([1],[2],{},r=>[r[0]]),[[1],4]);
 a.deepEqual(sel([2],[1],{},()=>{throw Error('removed');}),[[2],4]);
 a.deepEqual(sel([1,2],[2,3],{$1:2}),[[2],4]);a.deepEqual(sel([],[1]),[[],4]);
});
test('successful dispatch includes selection restoration in timings and keeps the finally guard',()=>{
 a.match(host,/data=run\(req\);[\s\S]*?restoreSelection\(kept\);kept=null;mark\('selectionRestored'\);[\s\S]*?hostMs:g\.DoveRustHost/);
 a.match(host,/finally \{ if\(entered[^}]+if \(kept\) restoreSelection\(kept\)/);a.match(host,/req\.action === 'previewPeak'\) && bridge\.withViews/);
});
