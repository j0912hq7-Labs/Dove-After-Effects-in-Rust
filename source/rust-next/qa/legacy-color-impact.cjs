'use strict';
// Point-in-time, source-only catalogue. This script cannot tell whether a
// particular real layer rendered, or whether a GPU effect was available.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.join(__dirname,'..','Dove');
function report(){
 const sources={},code={};
 for(const n of ['js/presets.js','js/heritage.js','js/panel.js','jsx/host.jsx','jsx/bridge.jsx','jsx/live.jsx','jsx/adapter33.jsx','jsx/finish51.jsx']){
  const bytes=fs.readFileSync(path.join(root,n));sources[n]=crypto.createHash('sha256').update(bytes).digest('hex');code[n]=bytes.toString('utf8');
 }
 const w={},ctx=vm.createContext({window:w});
 for(const n of ['js/presets.js','js/heritage.js'])vm.runInContext(code[n],ctx,{timeout:1500});
 const all=w.DovePresets.libraryPresets.filter(p=>p.engine==='live');
 const live=code['jsx/live.jsx'],host=code['jsx/host.jsx'],bridge=code['jsx/bridge.jsx'];
 const plate=live.match(/function nativeColor\([^)]*\)\s*\{[\s\S]{0,320}?!\/\^\(([\w|]+)\)\$\//);
 A.ok(plate,'float path changed; inspect live.jsx');const native=new Set(plate[1].split('|'));
 A.ok(live.includes('if (vr && p.rgb > 0)')&&live.includes('if (gpu && p.lensCA > 0)'));
 A.ok(bridge.includes('p.rgb = clamp(Math.round(10 + 30 * maxSat), 8, 30)'));
 A.ok(bridge.includes('p.lensCA = clamp(Math.round(15 + 20 * maxSat), 12, 32)'));
 A.ok(host.includes('!probeType && cut.aId && live.supportsInside(motionPreset)'));
 A.ok(code['js/panel.js'].includes('applyParams(view.preset.analysisParams || view.preset.params)'));
 A.ok(code['jsx/adapter33.jsx'].includes("m.adapter.picture === 'sequence'"));
 A.ok(code['jsx/finish51.jsx'].includes('selfChannel(f,l,2);'));
 const rows=[];
 for(const p of all){
  const h=!!p.heritageLabel,is=!!p.adapter,keys=p.analysisParams||p.params;
  const rgb=keys.rgb,lens=keys.lensCA,auto=rgb===undefined||lens===undefined,on=rgb>0||lens>0;
  const vr=on?'显式开启':auto?'取分析值':'显式关闭';
  const source=!is?(native.has(p.id)?'合格双源可走浮点板':p.id==='flash'?'时间线闪白另判':'捕获流未接浮点板'):
   p.requiresAnalysis?'必需序列':h?'可复制时直接取源，否则连续图':'可复制时直接取源，否则定格或序列';
  rows.push({id:p.id,name:p.name,family:is?h?'增量适配':'原有适配':'主转场',pair:p.pair?'双镜头':'单流',source,
   rgb:rgb??'分析',lens:lens??'分析',vr,activation:'按需创建光效层'});
 }
 const count=key=>rows.reduce((a,p)=>{a[p[key]]=(a[p[key]]||0)+1;return a;},{});
 return {sources,native:[...native],family:count('family'),defaults:count('vr'),rows};
}
function csv(q){
 const field=['id','name','family','pair','source','rgb','lens','vr','activation'];
 const text=v=>'"'+String(v).replace(/"/g,'""')+'"';
 return [['卡片ID','名称','调用','声明输入','32位路径条件','RGB设置','镜头设置','初始全域色散','曝光或滚动或有效高光']].concat(
   q.rows.map(z=>field.map(k=>z[k]))).map(row=>row.map(text).join(',')).join('\r\n');
}
module.exports={report,csv};
if(require.main===module){const q=report();console.log(process.argv.includes('--csv')?csv(q):JSON.stringify(q,null,2));}
