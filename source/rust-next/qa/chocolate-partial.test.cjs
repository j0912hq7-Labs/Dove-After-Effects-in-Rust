'use strict';
// No browser or Adobe connection. All sample bytes used by these counterexamples
// are freshly generated in memory. The worker's file double has no write API.
const test=require('node:test'),a=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const qa=require('./chocolate-partial.cjs'),d=require('./studio-assets.cjs'),px=require('./studio-pixels.cjs');
function sourceFixture(){
 const mounted=fs.existsSync(path.resolve(__dirname,'../Dove/js/card-previews.js'));
 const sample=qa.snapshot(mounted);
 if(!mounted)return sample;
 const {cleanHTML}=require('./studio-import.cjs');
 for(const page of ['index.html','camera.html'])sample.set(page,cleanHTML(sample.get(page)));
 sample.delete('js/card-previews.js');
 return sample;
}
const current={render:'5ea30dec',batch:'ch01',mode:'show',label:'sandbox'};
const sample=()=>{
 const data=px.sheet(Array.from({length:12},(_,i)=>Buffer.alloc(288*162*3,i*19)));
 const card={...d.cards[0],tag:current.batch,captureContent:current.render,file:'img/studio/bright.png',
  first:12,last:23,peak:18,sha256:d.sha(data),frames:Array.from({length:12},(_,i)=>({i:i+12,cell:d.sha(Buffer.alloc(288*162*3,i*19))}))};
 const proof={schema:'dove-studio-atlas-v1',run:'ae501',captureContent:current.render,tags:[current.batch],source:d.inputDigest,
  layout:JSON.parse(JSON.stringify(px.layout)),reviewOnly:true,contexts:[{tag:current.batch,raw:Array.from({length:36},(_,i)=>({native:d.sha('raw'+i)}))}],cards:[card]};
 return {proof,card,data};
};
const request=proof=>({...current,identity:d.sha(JSON.stringify(proof)).slice(0,16)});
test('only recognized local arguments, slots and dimensions are accepted',()=>{
 a.equal(qa.plan(['mounted','release02','cocoa1']).mode,'mounted');
 for(const id of ['cocoa0','../cocoa1','old','0','cocoa1.jpg'])a.throws(()=>qa.plan(['mounted','release02',id]));
 a.equal(qa.sizes.length,10);a.equal(new Set(qa.sizes.map(v=>v.join('x'))).size,10);
 a.deepEqual(qa.review(qa.plan(['source','new1'])),{cards:[],root:null});
 a.equal(qa.plan(['show','first',current.render,'ch01','a'.repeat(16)]).mode,'show');
 for(const args of [['source','../x'],['show','f','abc'],['show','f','5ea30dec','b3','a'.repeat(16)],['source','work','abc'],
  ['source','work','r','b','i','another'],['show','f','5ea30dec','ch01','../x'],['open','work']])a.throws(()=>qa.plan(args));
});
test('partial reports require matching original metadata and cannot masquerade as a finished release',()=>{
 const {proof}=sample();a.equal(qa.validate(request(proof),proof).length,1);
 a.throws(()=>qa.validate({...request(proof),identity:'0'.repeat(16)},proof));
 for(const change of [x=>x.reviewOnly=false,x=>x.tags.push('ch02'),x=>x.run='ae502',x=>x.source=d.sha('archive'),
  x=>x.cards.push({...x.cards[0]}),x=>x.cards=[],x=>x.cards[0].name='other',x=>x.cards[0].frames.pop(),
  x=>x.cards[0].file='img/studio/flash.png',x=>x.cards[0].tag='ch04',x=>x.cards[0].kind='camera',
  x=>x.layout.cell=[192,108],x=>x.contexts[0].raw.pop(),x=>x.contexts[0].raw[0]=x.contexts[0].raw[1]]){
  const copy=structuredClone(proof);change(copy);a.throws(()=>qa.validate(request(copy),copy));
 }
});
test('in-memory adaptation leaves demonstration art and both source HTML files unchanged',()=>{
 const {card}=sample(),media=sourceFixture(),prior=new Map(media);
 qa.bindSource(media,[]);a.deepEqual(media,prior);
 qa.bindSource(media,[card]);
 a.equal(media.size,prior.size+1);
 for(const key of ['index.html','camera.html'])a.equal(media.get(key).toString().split('js/card-previews.js').length,2);
 a.equal(media.get('js/card-reader.cjs'),prior.get('js/card-reader.cjs'));
 a(!prior.has('js/card-previews.js'));a(!media.has(card.file));
 const w={};vm.runInNewContext(media.get('js/card-previews.js').toString(),{window:w});
 a.deepEqual(Object.keys(w.DoveCardPreviews),['bright']);a.equal(w.DoveCardPreviews.bright.sourceProof,card.sha256);
 a.equal(w.DoveCardPreviews.bright.inputDigest,d.inputDigest);
 const code=media.get('js/studio.js').toString();new vm.Script(code);
 a(code.includes('w.__doveLocalReader.require(w.__doveLocalRoot.root()'));
});
test('the local reader and isolated binding deliver only expected bytes and reject an equally sized replacement',async t=>{
 const {data,card}=sample(),media=sourceFixture();qa.bindSource(media,[card]);
 const root=d.reviewRoot,file=path.join(root,card.file),paths=[path.join(root,'img'),path.join(root,'img','studio'),file];
 const stat={isDirectory:()=>true,isFile:()=>true,nlink:1,size:data.length,dev:1,ino:4,mtimeMs:88};
 let requested=0,closed=0,currentBytes=data;
 for(const k of ['realpath','lstat','open']){
  const original=fs.promises[k];
  t.mock.method(fs.promises,k,async function(name,...rest){
   if(!paths.includes(name)&&name!==root)return original.call(this,name,...rest);
   if(k==='realpath')return name;
   if(k==='lstat')return stat;
   a.equal(name,file);a.equal(rest[0],fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));requested++;
   return {async stat(){return stat;},async close(){closed++;},async read(dest,off,n,pos){
    const amount=Math.min(n,5500);currentBytes.copy(dest,off,pos,pos+amount);return {bytesRead:amount};
   }};
  });
 }
 const reader=qa.makeReader(media,root);
 a.deepEqual(await reader.read('bright',card.sha256),data);
 currentBytes=Buffer.from(data);currentBytes[currentBytes.length-20]^=1;
 await a.rejects(reader.read('bright',card.sha256),/SHA/);currentBytes=data;
 a.equal(requested,2);a.equal(closed,2);
 const info={requests:[],errors:[]},connect=qa.bridge(media,{root,cards:[card]},info);
 const origin='http://127.0.0.1:23456',contextId=1;
 let listener;
 const win={__doveSheetRead(payload){
  const params={payload,name:'__doveSheetRead',executionContextId:contextId};
  listener({data:JSON.stringify({method:'Runtime.bindingCalled',params})});
 }};
 const box=vm.createContext({window:win,atob,setTimeout,clearTimeout,location:{origin,pathname:'/index.html'}});
 await connect({origin,socket:{addEventListener(e,cb){a.equal(e,'message');listener=cb;}},async call(method,params){
  if(method==='Runtime.addBinding')return {};
  a.notEqual(method,'Page.addScriptToEvaluateOnNewDocument');
  a.equal(method,'Runtime.evaluate');a.equal(params.contextId,contextId);vm.runInContext(params.expression,box);return {};
 }});
 const prefix=qa.prelude(origin);
 a.equal(info.adapter.stub,d.sha(prefix));a.equal(info.adapter.entry,d.sha(media.get('js/studio.js')));
 a(media.get('js/studio.js').toString('utf8').startsWith(prefix));
 vm.runInContext(prefix,box);
 a.throws(()=>win.__doveLocalReader.require('/nonexistent'),/unsupported/);
 const api=win.__doveLocalReader.require('local/js/card-reader.cjs');
 a.deepEqual(Buffer.from(await api.read('bright',card.sha256)),data);a.equal(requested,3);a.equal(closed,3);
 a.deepEqual(info.errors,[]);a.equal(info.requests[0].sha256,card.sha256);
 win.__doveSheetRead(JSON.stringify({key:2,id:'flash',digest:card.sha256}));await new Promise(r=>setImmediate(r));
 a.equal(requested,3);a.match(info.errors[0],/unverified/);
});
test('a same-origin camera iframe initializes at its actual deferred entry and rejects foreign locations',()=>{
 const origin='http://127.0.0.1:34342',entry=qa.prelude(origin);
 for(const endpoint of ['https://127.0.0.1:34342','http://localhost:34342','http://127.0.0.1:65536','http://127.0.0.1:0'])a.throws(()=>qa.prelude(endpoint));
 const local={window:{__doveSheetRead(){}},location:{origin:'null',pathname:'blank'},atob,setTimeout,clearTimeout};
 vm.runInNewContext(entry,local);
 a.equal(local.window.__doveLocalReader,undefined);
 local.location={origin,pathname:'/camera.html',search:'?embedded=1&preview=1'};
 vm.runInNewContext(entry,local);
 a.equal(typeof local.window.__doveSheetReply,'function');
 a.equal(local.window.__doveLocalRoot.root(),'local');
 a.equal(typeof local.window.__doveLocalReader.require('local/js/card-reader.cjs').read,'function');
 for(const location of [{origin,pathname:'/nested/camera.html'},{origin:'http://127.0.0.1:34343',pathname:'/camera.html'},{origin,pathname:'/asset.js'}]){
  const other={window:{__doveSheetRead(){}},location};
  vm.runInNewContext(entry,other);a(!other.window.__doveSheetReply&&!other.window.__doveLocalReader);
 }
 const noBinding={window:{},location:local.location};vm.runInNewContext(entry,noBinding);
 a.equal(noBinding.window.__doveLocalReader,undefined);
});
test('the report cannot count an illustration as a native thumbnail or accept a swapped native cell',()=>{
 const {card}=sample();
 const row={id:card.id,label:'AE 样片',frame:6,cell:card.frames[6].cell,asset:{width:288,height:162},
  error:null,source:true,icon:{d:'M0 4',x:7,y:3,w:13,h:13},caption:{x:2,y:0,w:100,h:21},box:{w:124,x:2},
  name:{fit:'normal',lines:1,hidden:false,ink:{x:23,y:3,w:48,h:14}}};
 const base={hidden:false,page:'library',waiting:[],manifest:['bright'],errors:[],icons:[],visible:[row,
  {...row,id:'flash',source:false,label:'示意',frame:null,asset:null}]};
 a.deepEqual(qa.checkSeen(base,[card]),[]);
 const compact=structuredClone(base),title=compact.visible[0];title.name.fit='text';title.icon={d:'M0 4',x:0,w:0,h:0,display:'none'};
 a.deepEqual(qa.checkSeen(compact,[card]),[]);
 for(const change of [r=>r.name.lines++,r=>r.name.hidden=true,r=>r.name.ink.w=155,r=>r.name.alpha=r.name.ink,
  r=>r.name.tag=r.name.ink,r=>r.icon.d='',r=>r.name.fit='slim']){
   const v=structuredClone(compact);change(v.visible[0]);a(qa.checkSeen(v,[card]).length>0);
 }
 for(const change of [v=>v.visible[0].cell=card.frames[5].cell,v=>v.visible[1].label='AE 样片',
  v=>v.visible[0].asset.width=192,v=>v.visible[0].frame=4,v=>v.waiting.push('bright')]){
  const view=structuredClone(base);change(view);a.throws(()=>qa.checkSeen(view,[card]));
 }
 const root=path.join(d.reviewRoot,'partial','test01');
 const review={cards:[card],root:path.join(d.reviewRoot,'atlas-review','ae501','pending','studio-atlas','aabbccdd','ch01','0011223344556677')};
 const document=qa.html({mode:'show',shots:[]},root,review);
 a(document.includes('120 张仍为原有动画示意'));a(document.includes('../../atlas-review/'));
 a(!document.includes('http:'));new vm.Script(document.split('<script>')[1].split('</script>')[0]);
});
