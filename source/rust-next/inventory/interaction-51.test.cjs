'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),path=require('node:path');
const {make,index,render}=require('./interaction-51.cjs'),l=require('./legacy-data.cjs');
const data=make(),rows=data.rows,get=id=>rows.find(v=>v.id===id);
test('every original 5.1 static control and every non-icon group option has an independently resolved anchor',()=>{
 const html=l.read(path.join(l.dir('5.1'),'index.html'));
 const actual=[...html.matchAll(/<(?:button|input|select|canvas)\b[^>]*?\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(actual.length,159);assert.equal(new Set(actual).size,actual.length);
 assert.deepEqual(rows.filter(r=>!r.id.startsWith('@')).map(r=>r.id),actual);
 const attributes=[...html.matchAll(/\bdata-(?!icon)([a-z-]+)="([^"]+)"/g)].map(m=>'@'+m[1]+'='+m[2]);
 assert.equal(attributes.length,65);assert.deepEqual(rows.filter(r=>r.id.startsWith('@')).map(r=>r.id+'='+r.choice),attributes);
 for(const r of rows){
  for(const key of ['old','current','bind']){
   assert.match(r[key],/#L\d+/);assert.match(data.files[r[key].split('#')[0]],/^[0-9a-f]{64}$/);
  }
  assert.ok(r.needle&&r.label&&r.relation);
 }
});
test('parameter dimensions remain distinct from payload dimensions and control notes name the unverified actions',()=>{
 const z=get('insp-match-scale');assert.deepEqual([z.min,z.max,z.step,z.initial],['50','200','1','100']);
 assert.equal(get('insp-exp').max,'2.5');assert.equal(get('insp-pendulum').step,'0.5');
 assert.match(get('sh-loop').current,/motion-ui\.js#/);assert.match(get('sh-loop').detail,/shakeLoop/);
 assert.match(get('gw-invert').current,/heritage\.js#/);
 assert.match(get('btn-auto-match').current,/finish51\.js#/);
 assert.match(get('btn-kf-protect').current,/keyframe-actions\.js#/);
 assert.match(get('btn-repair-renderer').detail,/repairRenderer/);
 for(const id of ['insp-win-size','insp-win-hold','insp-win-zoom']){
  assert.match(get(id).relation,/已移除独立入口/);
  assert.match(get(id).detail,/旧实例/);
  assert.match(get(id).current,/panel\.js#/);
 }
 for(const k of ['audio-file','insp-silk-tail'])assert.equal(get(k).relation,'未核到直接替代');
});
test('CSV is reproducible and disambiguates a control with an ID and a delegated action',()=>{
 const tags=index('<button id="x" data-kf="read" data-icon="tick"></button>');
 assert.deepEqual(tags.map(v=>[v.id,v.value]),[['x',''],['@kf','read']]);
 assert.deepEqual(render(data),render(make()));
 const csv=render(data)['12-五点一交互.csv'];assert.equal(csv.charCodeAt(0),0xfeff);assert.equal(csv.trim().split('\r\n').length,225);
});
