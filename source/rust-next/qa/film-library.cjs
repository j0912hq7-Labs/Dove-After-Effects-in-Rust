'use strict';
// Append a local randomized review set. Every relevant frame is exported by AE.
// The 37-frame viewer repeats no frames. The 10-frame active range has a neutral
// first and last border and a common raw handle on both sides.
const fs=require('fs'),p=require('path'),a=require('assert/strict'),crypto=require('crypto');
const [root,base,content,mark,report,standard,shuffle]=process.argv.slice(2);
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\ufeff/,''));
const q=read(p.join(root,'measurements',content,report,'silk-report.json'));
a.equal(q.summary.content,content);a.equal(q.summary.swap,shuffle);a.equal(q.summary.primary,standard);
const dir=p.join(root,'images',content);
const bytes=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const side=(name,label,test)=>{const parts=[{dir,prefix:'raw-',from:43,to:55},{dir,prefix:name+'-',from:56,to:65},{dir,prefix:'raw-',from:66,to:79}];
 for(const s of parts)for(let f=s.from;f<=s.to;f++){
  const file=p.join(dir,s.prefix+f+'.png'),sha=bytes(file);
  if(56<=f&&f<=65)a.equal(sha,test.find(x=>x.frame===f).sha);
 }
 return {label,version:content,parts}};
const entries={},cards=[
 ['smart','智能衔接','观察两镜交接时，门框、车顶和轮毂的遮挡关系。'],
 ['pip','画中画','观察窗口进场的方向、窗外车顶和右侧镜面反光。'],
 ['bright','亮部先行','观察 B 镜反光是不是先到，细字是否被提前盖住。'],
 ['flash','闪白','观察光起落时主体是否被保护，亮部是否留有纹理。'],
 ['portal','轮毂开窗','观察窗心与轮毂是否一致，窗内外边缘的位移是否连贯。'],
 ['mist','雾化渐显','观察前景和背景的接续，尤其是窗框周围的薄雾。']
];
for(let n=0;n<cards.length;n++){
 const [id,title,text]=cards[n],mode=read(p.join(root,'matrix',content,mark,id+'.json'));
 const r=read(p.join(root,'silk',content,'silk-'+id+'-'+standard+'.json'));
 const v=read(p.join(root,'silk',content,'silk-'+id+'-'+shuffle+'.json'));
 a.ok(v.pass&&r.pass&&mode.complete);
 const baseSettings=JSON.stringify(r.meta.live.params);
 a.equal(baseSettings,JSON.stringify(v.meta.live.params));
 const on=side('silk-'+standard+'-'+id+'-on','丝滑',r.on);
 const plain=side(mark+'-'+id+'-on','普通',mode.images.filter(f=>f.phase==='on'));
 const within=side('silk-'+shuffle+'-'+id+'-within','镜内打乱引导',v.shuffle.within.samples);
 const cross=side('silk-'+shuffle+'-'+id+'-cross','交换两镜引导',v.shuffle.cross.samples);
 const add=(suffix,about,sides)=>({first:43,last:79,peak:61,title:title+' · '+suffix,about:text+about,sides});
 entries[n+11]=add('正常剪辑',id==='smart'?'两种模式各自按引导图测量明暗范围，主强度和窗口相同。':'强度和帧窗相同。',[plain,on]);
 entries[n+21]=add('时间对照','颜色和时间都没变。对照项只打乱各镜头内部四张引导序列的帧序。',[on,within]);
 entries[n+31]=add('镜头对照','对照项将剪口两侧的引导图对调，镜头画面和强度保持原样。',[on,cross]);
}
fs.writeFileSync(base,JSON.stringify(entries,null,2),{flag:'wx'});
console.log(Object.keys(entries).join(','));
