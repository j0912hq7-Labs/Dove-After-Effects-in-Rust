'use strict';
// QA-only migration of the offline demonstration data. The output is never
// written into Dove, never loaded in CEP, and never acts as an AE receipt.
const a=require('node:assert/strict'),vm=require('node:vm'),d=require('./studio-assets.cjs');
function build(media,identity,registry,adapterMode='plain'){
 a.equal(identity.content,'3cba135b');
 a(['plain','mask'].includes(adapterMode));
 const key='js/demo-host.js',raw=media.get(key);
 a.equal(d.sha(raw),identity.snap[key]);
 let s=raw.toString('utf8');
 const replace=(old,next)=>{
  a(old&&s.includes(old)&&s.indexOf(old)===s.lastIndexOf(old),'unexpected demonstration bytes '+old.slice(0,56));
  s=s.replace(old,()=>next);
 };
 const fx={types:registry.fx,order:registry.fxOrder};
 const ad=JSON.parse(JSON.stringify(registry.adapters)),selected=registry[adapterMode];
 a.equal(fx.order.length,37);a.equal(ad.order.length,40);
 a.equal(selected.type,'timeslice');
 ad.types.timeslice={...ad.types.timeslice,defs:selected.defs,defaults:selected.params};
 replace('(function (w) {',"(function (w) {\n  if(w.__adobe_cep__ || w.DoveRust || !w.location || w.location.hostname!=='127.0.0.1' || w.location.search!=='?preview=1') throw Error('isolated layout demo only');");
 replace(s.match(/^  var FX = [^\r\n]+/m)[0],'  var FX = '+JSON.stringify(fx)+', adapters = '+JSON.stringify(ad)+';');
 replace('fx:FX, roto:ROTO','fx:FX, adapters:adapters, roto:ROTO');
 replace('  function info(l, extra) {',String.raw`  function chosenBridge(c,r) {
    if (!c || r.stack) return null;
    var from = r.replaceSelected ? r.targetId : comp.selected;
    var hit = comp.layers.filter(function(l){return l.id===from && l.cut===c && l.kind==='bridge';})[0];
    if(r.replaceSelected && !hit)throw Error('演示层已变化');
    return hit || bridgeAt(c);
  }
  function beginAdapter(l,r) {
    if(!Object.prototype.hasOwnProperty.call(adapters.types,l.preset)) return;
    var row=adapters.types[l.preset],values=clone(row.defaults);
    Object.keys(values).forEach(function(k){
      if(r.params && Object.prototype.hasOwnProperty.call(r.params,k))values[k]=clone(r.params[k]);
      l.params[k]=values[k];
    });
  }
  function info(l, extra) {`);
 replace("    if (l.kind === 'fx') o.fx = l.fx;",String.raw`    if (l.kind==='bridge' && Object.prototype.hasOwnProperty.call(adapters.types,l.preset)) {
      var row=adapters.types[l.preset],values=clone(row.defaults);
      Object.keys(values).forEach(function(k){
        if(Object.prototype.hasOwnProperty.call(l.params,k)) values[k]=clone(l.params[k]);
        o.params[k]=values[k];
      });
      o.adapter={type:l.preset,name:row.name,params:values,defs:clone(row.defs),pair:!!row.pair,crossing:!!row.crossing,
        hint:row.hint||'',status:row.status||'',note:'仅浏览器离线排版，未连接 AE',validated:false};
    }
    if (l.kind === 'fx') o.fx = l.fx;`);
 replace('here0 = c0 && !r.stack ? bridgeAt(c0) : null;', 'here0 = chosenBridge(c0,r);');
 replace('var here = r.stack ? null : bridgeAt(c);','var here = chosenBridge(c,r);');
 replace('        return info(here, {replaced:true,','        beginAdapter(here,r);comp.selected=here.id;\n        return info(here, {replaced:true,');
 replace('      l.auto = autoOf(l.params); l.preset = r.preset.id;', '      l.auto = autoOf(l.params); l.preset = r.preset.id; beginAdapter(l,r);');
 const data=Buffer.from(s);new vm.Script(s);
 return {data,delta:{source:d.sha(raw),sha:d.sha(data),key,scope:'demo metadata + selected replacement only',adapterMode,fx:fx.order.length,adapters:ad.order.length}};
}
module.exports={build};
