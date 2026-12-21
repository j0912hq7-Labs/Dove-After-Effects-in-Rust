'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{rig}=require('./lens-host.cjs');
const angle=(h,l='A · 定格')=>h.prop(l,'匹配','Geometry2-0007');
const mirror=(h,l='A · 定格')=>h.prop(l,'镜像','Tile-0006');
test('match rotation has opposite half angles, survives unrelated edits and clears cleanly',()=>{
 const h=rig('match',false,{match:100});
 const m=h.meta(),o=m.assets.output;
 a.equal(h.read().params.matchRot,0);
 h.apply({matchRot:30});
 a.match(angle(h).expression,/^15\*/);a.match(angle(h,'B · 定格').expression,/^-15\*/);
 a.match(angle(h,'Dove · 实时').expression,/if\(time<.*15\*.*else.*-15\*/);
 const b=angle(h).expression;
 h.apply({master:6});h.e.reconnect();a.equal(h.read().params.matchRot,30);
 a.equal(angle(h).expression,b);a.equal(h.meta().assets.output,o);
 a.equal(h.read().params._matchRot,undefined);
 h.apply({matchRot:-45});a.match(angle(h).expression,/^-22\.5\*/);
 h.apply({matchRot:0});a.equal(angle(h).expression,'');a.equal(h.read().params.matchRot,0);
 a.equal(h.meta().params._matchRot,undefined);
});
test('edge modes on motion tile only, round trip from mirror through tile and bypass',()=>{
 const h=rig('match');
 for(const i of [0,1,2,0]){
  h.apply({edgeMode:i});a.equal(Number(mirror(h).value),Number(i===0));
  a.equal(h.read().params.edgeMode,i);a.equal(h.read().params._edgeMode,undefined);
 }
});
test('hand edits of the match angle or mirror switch are not overwritten on activation',()=>{
 for(const [kind,control]of [['rotation',angle],['mirror',mirror]]) {
  const h=rig('match');const x=control(h);x.expression='value+0';x.expressionEnabled=false;
  const before=h.layer().comment;
  const r=h.send(kind==='mirror'?{edgeMode:1}:{matchRot:10});
  a.equal(r.code,'OWNERSHIP_CONFLICT');a.equal(h.layer().comment,before);
  a.equal(control(h).expression,'value+0');a.equal(control(h).expressionEnabled,false);
 }
});
test('managed match rotation stops on an AE edit to a later layer, preserving the first layer and the user edit',()=>{
 const h=rig('match');h.apply({matchRot:16});const before=angle(h).expression;
 const x=angle(h,'B · 定格');x.expression='-23.52;';
 const comment=h.layer().comment,r=h.send({matchRot:3});
 a.equal(r.code,'OWNERSHIP_CONFLICT');a.equal(angle(h).expression,before);
 a.equal(x.expression,'-23.52;');a.equal(h.layer().comment,comment);
});
test('host rejects out of range or misrouted plans before changing a layer',()=>{
 const h=rig(),comment=h.layer().comment;
 for(const p of [{matchRot:5},{matchRot:5,_matchRot:[1,5,-2.5,2.5]},{edgeMode:1,_edgeMode:[1,2,0,0]},{silkStrength:10,_silkStrength:[1,10,36]}]){
  const r=h.send(p,false);a.equal(r.code,'INVALID_PARAM');a.equal(h.layer().comment,comment);
 }
});
test('motion gain explicitly requires real motion input and drives both displacement axes independently of liquid',()=>{
 const b=rig('smart'),comment=b.layer().comment;
 a.equal(b.send({silkStrength:72,useMotion:1}).code,'NEEDS_FRAMES');a.equal(b.layer().comment,comment);
 const h=rig('smart',true,{flow:0,useMotion:1});
 h.apply({silkStrength:72});
 const map=()=>h.prop('A · 定格','运动置换');
 a.equal(h.read().params.silkStrength,72);a.ok(map().enabled);
 for (const axis of ['0003','0005']) a.match(map().property('ADBE Displacement Map-'+axis).expression,/25\.92.*Math.pow/);
 h.apply({useMotion:0});a.equal(map().enabled,false);a.equal(h.read().params.silkStrength,72);
 h.apply({useMotion:1,silkStrength:0});a.equal(map().enabled,false);a.equal(h.read().params.silkStrength,0);
});
