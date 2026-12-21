'use strict';
const fs=require('node:fs'),vm=require('node:vm'),p=require('node:path'),a=require('node:assert/strict'),test=require('node:test');
const old={portal:'轮毂开窗',slit:'横缝展开',pip:'画中画'};
const w={},ctx=vm.createContext({window:w});
for(const file of ['presets','heritage','camera-presets'])vm.runInContext(fs.readFileSync(p.join(__dirname,'../Dove/js',file+'.js'),'utf8'),ctx);
const P=w.DovePresets;
test('已退役三张开窗只读取旧工程，主库、运镜和发行清单无同名、别名或重复项',()=>{
 const photos=require('../qa/studio-assets.cjs').cards;
 a.equal(P.libraryPresets.length,104);a.equal(w.DoveCamPresets.moves.length,17);a.equal(photos.length,121);
 a.equal(new Set(photos.map(c=>c.id)).size,121);
 a.deepEqual(photos.slice(0,4).map(c=>c.id),['bright','flash','rgb','timeslice']);
 a(!P.categories.some(c=>c.id==='window'));
 for(const [id,name] of Object.entries(old)){
  const saved=P.find(id);a.equal(saved.name,name);a.equal(saved.params.reveal,1);
  a.equal(P.available(id),false);a(!photos.some(c=>c.id===id||c.name===name));
  for(const item of P.libraryPresets){a(P.available(item.id));a(!String(item.aliases).includes(name));}
 }
});
test('旧的别名、名称和 ID 不会触发操作，保留的卡片仍可搜索',async()=>{
 const demo=require('./cep-harness.cjs').panel();await demo.settle();demo.calls.length=0;
 const input=demo.document.getElementById('cardSearch'),grid=demo.document.getElementById('grid');
 const visible=text=>{input.value=text;input.emit('input');return grid.children.filter(c=>!c.hidden).length;};
 for(const term of [...Object.values(old),...Object.keys(old),'横缝画中画','穿越之门','wheel-portal','pip-window'])a.equal(visible(term),0,term);
 a.equal(visible('色彩分离'),1);a.equal(visible(''),41);
 a.equal(demo.calls.filter(c=>/prepare|build|update|stack/i.test(c.action)).length,0);
});
