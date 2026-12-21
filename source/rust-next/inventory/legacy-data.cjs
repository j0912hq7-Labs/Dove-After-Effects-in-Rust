'use strict';
// Read-only declarations. No project, CEP instance, model or host is opened.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../../..');
const dev = path.resolve(__dirname, '..');
const plan = path.join(root, '3.3开发记录', '2026-10-29-dove33-implementation', 'continuation');
const prev = path.join(plan, '20261218-rewrite');
const out = path.join(plan, '20261219-rust', 'inventory');
const dir = v => {
  if (v === 'RN') return path.join(dev,'Dove');
  if (v === 'R26') return path.resolve(dev, '../quality-v26/Dove');
  if (v === '3.2候选') return path.join(root,'3.2候选交付','德芙Dove-3.2.0-Windows-draft-未验收','Dove');
  return path.join(root,'德芙Dove-'+v+'-开发中-请勿安装','Dove');
};
const read = p => fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'');
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const rel = p => path.relative(root,p).replace(/\\/g,'/');
function declare(v, file, slot) {
  const p = path.join(dir(v),'js',file);
  const env = {window:{}};
  vm.runInNewContext(read(p),env,{filename:file, timeout:3000,contextCodeGeneration:{strings:false,wasm:false}});
  let data = env.window[slot];
  if (!data) throw new Error('无法解析面板配方 '+rel(p)+' '+slot);
  return JSON.parse(JSON.stringify(data));
}
const old = v => declare(v,'presets.js','DovePresets');
const camera = v => declare(v,'camera-presets.js','DoveCamPresets');
function modern(v) {
  const version = v.replace('.','');
  const p = path.join(dir(v),'js','presets-'+version+'.js');
  const env={window:{},module:{exports:{}}};
  vm.runInNewContext(read(p),env,{filename:path.basename(p),timeout:3000,contextCodeGeneration:{strings:false,wasm:false}});
  const data=env.module.exports;
  if (!data.transitions && !data.TRANSITIONS) throw new Error('无法解析现代配方 '+rel(p));
  return JSON.parse(JSON.stringify(data));
}
const p4 = modern('4.0'), p5 = modern('5.0'), p51 = modern('5.1');
const linkSame = ids => Object.fromEntries(ids.split(' ').map(id=>[id,id]));
const map32 = {'native-blur':'fx-blur','native-glow':'fx-glow','native-whip':'whip','native-zoom':'zoom',dust:'weather'};
// A mapping is an index to a candidate route, not an assertion of pixel equivalence.
const map51 = {
  'gradient-wipe':'gradientwipe','grad-wipe-smart':'smart','similar-dissolve':'similar',
  'luma-silhouette-first':'bright','dark-first':'dark','color-first':'color','edge-contour-wipe':'edges',
  'mist-dissolve':'mist','silhouette-first':'silhouette','edge-glow-burn':'burn','glow-dissolve':'glow',
  'golden-caramel-flare':'golden-caramel-flare','meltflow-curl':'liquid','ink-bloom':'ink','organic-wriggle':'wriggle',
  'cell-fusion':'cells','weather-dissolve':'weather','whip-pan-r':'whip','zoom-dive':'zoom',
  'prism-split':'rgb','cinema-lens-look':'lens','supercar-edit':'supercar','card-flip-3d':'cardflip',
  'slice-shift':'slices','portal-window':'portal','slit-window':'slit','pip-window':'pip',
  'flash-burn':'flash','time-slice':'timeslice','datamosh-melt':'datamosh','luma-split':'lumasplit',
  'pixel-stretch':'pixelstretch','object-match':'match','match-leak':'matchleak',
  'roto-occlusion-wipe':'roto-3','roto-subject-first':'roto-0','roto-silhouette-pass':'roto-1',
  'roto-subject-stay':'roto-2',
  ...linkSame('molten-cocoa-pour dove-silk-glide elastic-chocolate-snap liquid-glass whip-pan-l whip-tilt-u zoom-pull spin-vortex optics-fisheye bokeh-rack voronoi-shatter paper-fold-3d louver-shutter pixel-sort-melt depth-parallax-dive roto-glass-cloak')
};
const map50 = {
  ...map51, 'smart-silk':'smart', 'supercar-whip':'supercar', 'hyper-zoom-in':'zoom',
  'hyper-zoom-out':'zoom-pull','chromabba-prism':'rgb','velvet-leak':'leak',
  'wriggle-silk':'wriggle','louver-fold':'louver-shutter','slit-pip-window':'slit',
  'dust-weather':'weather','luma-reveal':'bright','edge-contour':'edges',
  'roto-subject-hold':'roto-2',
  ...linkSame('dove-silk-ribbon superzoom-dive whip-tilt-d anamorphic-halation crystal-facet ripple-wave quadtree-mosaic shutter-drag')
};
const map40 = {
  ...map50, 'spin-warp':'spin-vortex', 'elastic-slide':'elastic-slide', 'meltflow-blur':'meltflow-blur',
  'halation-flash':'anamorphic-halation','luma-hi':'bright','luma-lo':'dark',
  'edge-neon':'edges','portal-through':'portal','roto-0':'roto-0','roto-1':'roto-1',
  'roto-2':'roto-2','roto-3':'roto-3'
};
const mapCam = Object.fromEntries(p4.cameras.map(c=>[c.id,p5.LEGACY_ALIASES[c.id]||c.id]));
function targets(v, type, id) {
  if (type==='camera') return [mapCam[id] || id];
  if ((v==='3.2'||v==='3.2候选') && map32[id]) return [map32[id]];
  if (type==='overlay' || type==='glitch') return [id.startsWith('fx-')?id:'fx-'+id];
  if (v === '5.0' && id === 'luma-reveal') return ['bright','dark'];
  if (v === '5.0' && id === 'slit-pip-window') return ['slit','pip'];
  if (v === '5.0' && id === 'object-match') return ['match','matchleak'];
  return [({'4.0':map40,'5.0':map50,'5.1':map51}[v]||{})[id]||id];
}
function aliasIndex() {
  const a={};
  function add(id,...terms) {
    if (!a[id]) a[id]=new Set();
    for (const s of terms) if(s&&s!==id) a[id].add(s);
  }
  for(const v of ['2.8.5','3.2','3.2候选','3.3','3.4','R26']){
    for (const c of old(v).presets) for(const id of targets(v,c.fx?'overlay':'transition',c.id)) add(id,c.id,c.name);
    for (const c of camera(v).moves) for(const id of targets(v,'camera',c.id)) add(id,c.id,c.name);
  }
  for (const [v,p] of [['4.0',p4],['5.0',p5],['5.1',p51]]) {
    const groups={transition:p.transitions||p.TRANSITIONS, roto:p.roto||p.ROTOS,
      overlay:p.stacks||p.OVERLAYS,glitch:p.glitchPresets||p.GLITCH_PRESETS,camera:p.cameras||p.CAMERAS};
    for (const [type,cards] of Object.entries(groups))
      for (const c of cards) for(const id of targets(v,type,c.id)) add(id,c.id,c.name);
  }
  for (const [k,id] of Object.entries(p5.LEGACY_ALIASES))
    for (const dst of targets('5.0',mapCam[k]?'camera':'transition',id)) {
      if ((k==='luma-hi'&&dst==='dark')||(k==='luma-lo'&&dst==='bright')) continue;
      add(dst,k);
    }
  // Legacy names known only by old host dictionaries. Do not feed historical
  // transition/overlay collisions (fx-glow in particular) back into routing.
  const extras={
    'spin-ccw':'spin-vortex','hyper-zoom':'zoom','lens-breathe':'bokeh-rack','anamorphic-streak':'fx-ov-anamorphic-sweep',
    'film-burn':'anamorphic-halation','light-leak-warm':'leak','mosaic-dissolve':'quadtree-mosaic',
    'datamosh-cut':'datamosh','subject-zoom-lock':'depth-parallax-dive','bg-swap-cut':'roto-2',
    'wheel-portal':'portal','chroma-punch':'rgb','glitch-tear':'slices','style-flash':'flash','style-leak':'leak',
    'style-slices':'slices','style-glow':'glow'
  };
  for (const [k,id] of Object.entries(extras)) add(id,k);
  return Object.fromEntries(Object.entries(a).map(([id,names])=>[id,[...names]]));
}
module.exports={root,dev,plan,prev,out,dir,read,rel,sha,declare,old,camera,modern,p4,p5,p51,targets,aliasIndex};

