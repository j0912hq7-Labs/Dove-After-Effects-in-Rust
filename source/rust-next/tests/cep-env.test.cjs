'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../Dove');
const read=x=>fs.readFileSync(path.join(root,x),'utf8');
function scope(w){
 const scope={window:w,self:w,require(){},process:{versions:{node:'test'}}};
 vm.runInNewContext(read('js/cep-env.js'),scope);return scope;
}
test('only a file-based local CEP panel adapts the mixed runtime, with no global fallback in web previews',()=>{
 const native={location:{protocol:'file:'},__adobe_cep__:{evalScript(){}}};const x=scope(native);a.equal(native.cep_node.require,x.require);
 const loaded=native.cep_node;scope(native);a.equal(loaded,native.cep_node);
 for(const w of [{location:{protocol:'file:'}},{location:{protocol:'https:'},__adobe_cep__:{}},{}])a.ok(!scope(w).window.cep_node);
});
test('the memory watcher still registers in the panel with Node global module visible',()=>{
 const win={},m={exports:{}};vm.runInNewContext(read('js/memory-watch.js'),{window:win,self:win,module:m});
 a.equal(typeof m.exports.decide,'function');a.equal(win.DoveMemoryWatch,m.exports);
});
test('manifest enables a page-owned node event loop on both local pages',()=>{
 const raw=read('CSXS/manifest.xml');a.match(raw,/--mixed-context/);a.match(raw,/--enable-nodejs/);
 for(const k of ['index.html','camera.html']){
   const s=read(k);a.ok(s.indexOf('js/cep-env.js')>=0&&s.indexOf('js/cep-env.js')<s.indexOf('js/bridge.js'));
   a.match(s,/script-src 'self';/);a.match(s,/connect-src 'none'/);a.doesNotMatch(s,/<script[^>]+src="(https?:|\/\/)/);
 }
});
