'use strict';
// The single source of new parameter ranges and CEP/JSX defaults. Keep old
// signal channel identifiers separate. They are not the same eight channels.
const {p4,p5,p51,aliasIndex}=require('./legacy-data.cjs');
const assert=require('node:assert/strict');
const lists={classic:p5.glitchChannels.map(x=>x.id),signal:p51.GLITCH_CHANNELS.map(x=>x.id)};
const mutex={
  classic:Object.values(p5.MUTEX).map(pair=>pair.map(i=>lists.classic[i])),
  signal:p51.GLITCH_MUTEX
};
const weights=[0.45,0.5,0.3,0.55,0.55,0.35,0.3,0.6];
const aliases=aliasIndex();
const fx={};
const knob=(id,label,def,min=0,max=100,digits=0,unit='%')=>[id,label,min,max,def,digits,'',unit];
const seed = v=>knob('signalSeed','随机种子',v,0,99999,0,'');
const hz = (v,min=1)=>knob('signalRate','变化频率',v,min,60,0,'Hz');
function card(id,name,family,amount,defs,colors={},frames=16) {
  assert.ok(!fx[id]);
  fx[id]={id,name,family,amount,defs,colors,frames};
}
const oldLabels=['通道色散','横向切片','隔行扫描','压缩块','像素拉丝','错时残影','磁带雪花','反相脉冲'];
const newLabels=['红蓝分离','扫描线','像素撕裂','波形错位','色阶分层','频闪','负片脉冲','数据溶融'];
for (let i=0;i<p5.glitchPresets.length;i++) {
  const def=p5.glitchPresets[i];
  const old=p4.glitchPresets.find(p=>p.id===def.id);
  assert.deepEqual([old.channels, old.hz],[def.channels,def.hz],def.id+' 4.0/5.0 分歧');
  card(def.id,def.name,'classic',80,[
    ...lists.classic.map((id,j)=>knob(id,oldLabels[j],Math.round(def.channels[j]*100))),
    hz(def.hz),seed(1),knob('signalLocks','锁定通道',0,0,255,0,'')
  ]);
}
for(const def of p51.GLITCH_PRESETS) {
  card(def.id,def.name,'signal',100,[
    ...lists.signal.map((id,j)=>knob(id,newLabels[j],def.ch[id]||0)),
    hz(24,4),seed(51),knob('signalLocks','锁定通道',0,0,255,0,'')
  ]);
}
const overlay={
  'ov-cocoa-gold-bokeh':[[knob('orbSize','光斑大小',42,5),knob('orbSoft','焦外柔度',48),knob('drift','漂移',35),seed(7)],{color:[1,0.78,0.36,1]}],
  'ov-prism-leak':[[knob('lightSpan','光幅',74,5),knob('lightAngle','光向',35,-180,180,1,'°'),knob('prismGlow','棱镜泛光',58)],{color:[0.96,0.58,0.24,1],secondary:[0.52,0.22,0.86,1]}],
  'ov-anamorphic-sweep':[[knob('sweepWidth','光带宽度',32,1),knob('sweepTravel','扫光行程',44,-100),knob('sweepHeight','光心高度',50)],{color:[0.98,0.76,0.38,1]}],
  'ov-velvet-vignette':[[knob('vignetteSpan','暗角半径',86,10,150),knob('breath','呼吸幅度',32),knob('focusX','中心 X',50),knob('focusY','中心 Y',50)],{color:[0.14,0.08,0.05,1]}],
  'ov-film-halftone':[[knob('grainSize','微粒尺寸',14,1),knob('grainNoise','颗粒密度',28),knob('filmBloom','光晕',55),hz(24),seed(17)],{color:[0.96,0.58,0.34,1]}],
  'ov-flash-pulse':[[knob('pulseRadius','脉冲半径',75,5,150),knob('pulseGlow','泛光',60)],{color:[1,0.94,0.84,1]}],
  'ov-slice-band':[[knob('bandWidth','条带宽度',52,2,200,0,'px'),knob('bandShift','条带横移',42,-100),knob('bandTrail','拖尾',24)]],
  'ov-soft-focus':[[knob('softRadius','失焦半径',18,0,80,1,'px'),knob('softThreshold','柔光阈值',70),knob('softGlow','柔光',52)]]
};
for (const def of p51.OVERLAYS) {
  const [defs,colors]=overlay[def.id];
  const names={'ov-flash-pulse':'暖调闪白脉冲','ov-slice-band':'光栅切片横移','ov-soft-focus':'高光柔焦'};
  card(def.id,names[def.id]||def.name,'overlay',def.defInt,defs,colors);
  fx[def.id].hint=def.desc;
}
const transitions=require('./motion-schema.cjs')(knob);
// Auxiliary adapters retain the public IDs of the two stack cards. The
// enhanced path requires signed data from the actual captured sequence.
const enhanced={};
function fieldEffect(type,kind,hint,extra){
  const d=fx[type],id='fx-'+type;
  enhanced[id]={id,name:d.name,hint,family:'classic',signal:type,requiresAnalysis:kind,
    master:d.amount,frames:d.frames,defs:d.defs.concat(extra)};
}
fieldEffect('motion_datamosh','motion','用相邻原帧的运动方向引导局部拖曳，低可信区域减弱。错时限制在当前窗口内。',[
  knob('motionPull','运动拖曳 · %',100,-200,200),
  knob('motionDelay','错时上限 · 帧',2,0,8,1,'帧'),
  knob('motionTint','错时色移 · %',40)
]);
fieldEffect('pixel_sort_drip','sort','逐列按亮度排序，保留暗部边界。水平排序与竖向排序可独立控制。',[
  knob('rankX','横向排序 · %',0,-100,100),
  knob('rankY','竖向排序 · %',100,-100,100),
  knob('rankStreak','拉丝长度 · px',12,0,200,1,'px')
]);
const roto={};
module.exports={fx,lists,mutex,weights,aliases,transitions,enhanced,roto};

