'use strict';
const t=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const g=require('./studio-gallery-audit.cjs'),d=require('./studio-assets.cjs'),imp=require('./studio-import.cjs');
const content='197b71a2',engine=d.sha('engine'),cfg={content,installed:{'wasm/engine.wasm':engine}};
function prepare(){
 const buf=Buffer.alloc(192*108*3,44);
 const cards=d.cards.map(c=>({...c,file:'img/studio/'+c.id+'.png',first:12,peak:18,background:c.id==='roto-cutout'?'checker':'black',
  captureContent:'38122111',tag:'test',sha256:d.sha(c.id),frames:Array.from({length:12},(_,i)=>({cell:i===6?d.sha(buf):d.sha('other'+i)}))}));
 const m={window:{}};vm.runInNewContext(imp.scriptFor(cards).toString(),m);
 const view={src:['card-previews','studio'].map(s=>({src:'js/'+s+'.js',defer:true})),content,engine,pending:0,kind:'library',active:true,hidden:false,connected:true,locked:false,
  entries:121,manifest:JSON.parse(JSON.stringify(m.window.DoveCardPreviews)),cards:['bright','roto-cutout'].map(id=>({id,label:'AE 样片',title:'示例 · AE 渲染样片',
   width:192,height:108,frame:6,checker:id==='roto-cutout'?{text:'透明背景',inside:true}:null,rgb:buf.toString('base64')}))};
 const status={eligible:true,review:false,applied:true,captureMatchesProduct:true,integratedContent:content};
 return {cards,view,status,check(){g.runtime(view,cfg,status);return g.validate(g.decode(view),{cards});}};
}
t('literal read-only observer valid scripts for library and camera',()=>{
 for(const kind of ['library','camera']){
  const source=g.script(kind);
  a.doesNotMatch(source,/evalScript|\.(?:click|dispatchEvent|setAttribute|request|focus)\(|\b(?:fetch|require)\b/);new vm.Script(source);
 }
 a.throws(()=>g.script('library)'));
});
t('pixel verification spans complete catalog and only the currently visible poster crops',()=>{
 const sample=prepare();a.equal(sample.check(),2);
 a(sample.view.cards.every(c=>!c.rgb&&c.hash));
});
for(const [message,modify] of Object.entries({
 'manifest script absent':x=>x.view.src.shift(),
 'wrong defer order':x=>x.view.src.reverse(),
 'historical release claim':x=>x.status.review=true,
 'wrong content':x=>x.view.content='12121212',
 'stale engine':x=>x.view.engine=d.sha('stale'),
 'pending request':x=>x.view.pending=1,
 'mixed capture content':x=>x.view.manifest.bright.captureContent='dead1111',
 'wrong asset hash':x=>x.view.manifest.bright.sourceProof=d.sha('other'),
 'incorrect poster frame':x=>x.view.cards[0].frame=11,
 'same size substituted image':x=>x.view.cards[0].rgb=Buffer.alloc(192*108*3,45).toString('base64'),
 'wrong opacity badge':x=>x.view.cards[1].checker=null,
 'hidden module':x=>x.view.active=false,
 'isolated camera check':x=>x.view.kind='camera',
 'fallback only':x=>x.view.cards[0].label='示意',
 'missing all samples':x=>x.view.cards.splice(0),
 'crop unreadable':x=>x.view.cards[0].rgb='AA=='
}))t('fail closed on '+message,()=>{const f=prepare();modify(f);a.throws(()=>f.check());});
