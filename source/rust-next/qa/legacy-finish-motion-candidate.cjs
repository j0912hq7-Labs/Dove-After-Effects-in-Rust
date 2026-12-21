'use strict';
// Offline generation ONLY. No installation, global boot changes, or host command.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const input=path.resolve(__dirname,'../Dove/jsx/finish51.jsx');
const original='9879dc7660a81bf6f7b7f136808cd1739c6e4c0f2a9115e139a4520ff01e127c';
const digest=s=>createHash('sha256').update(s).digest('hex');
const version=7; // 4, 5 and 6 were other lab experiments. Not compatible.
function candidate(base=fs.readFileSync(input,'utf8')){
 assert.equal(digest(base),original,'finish51 changed; inspect and rebase the isolated experiment');
 const a=base.split('\n'),part=(s,t)=>a.slice(s-1,t).join('\n');
 const js=[
  '/* Isolated candidate 7. Motion only. All earlier rigs are read only. */',
  part(4,68),
  '    function noHigh(p) {',
  '        if(high(p))throw fail("本次隔离试验不支持高光色散，原画面已保留。","HIGHLIGHT_UNAVAILABLE");',
  '    }',
  '    function route(p){noHigh(p);return p;}',
  part(76,119),
  '    function count(rig){',
  '        if(!rig||!rig.layers||!(rig.layers instanceof Array))conflict();',
  '        var n=rig.version===7?1:((rig.version===1||rig.version===2||rig.version===3)?3:0);',
  '        if(!n||rig.layers.length!==n)conflict();',
  '        return n;',
  '    }',
  '    function inspect(m,k,copy){',
  '        var rig=m.finish51,i,prev=0,l,n=count(rig),list=[],rec;',
  '        if(!k||!k.out||!rig.out||(!copy&&rig.out!==k.out.id))conflict();',
  '        for(i=0;i<n;i++){',
  '            rec=rig.layers[i];',
  '            if(!rec||!rec.id||!rec.graph||!rec.source||!rec.tag)conflict();',
  '            l=layer(k.out,rec,copy);',
  '            if(prev&&prev+1!==l.index)conflict();',
  '            prev=l.index;list.push(l);',
  '        }',
  part(129,130),
  '        return {post:l,layers:list};',
  '    }',
  '    function guard(m,k){if(m.finish51)inspect(m,k,false);}',
  '    function writable(m,k,p,copy){',
  '        var x=m.finish51?inspect(m,k,copy):null;',
  '        if(x&&m.finish51.version!==7)throw fail("已保留旧光效层，请在独立副本上试用新版本。","LEGACY_READ_ONLY");',
  '        noHigh(p);return x;',
  '    }',
  part(132,132),
  '        if(writable(m,k,p,false))return false;',
  part(134,160),
  part(162,164),
  part(186,228),
  part(259,261),
  '        var prior=writable(m,k,p,!!old&&old.out!==out.id);',
  '        if(prior&&(!post||prior.post.id!==post.id))conflict();',
  part(262,263),
  '        var named=T.layerNamed(out,"Dove · 后期");',
  '        if(!m.assets||!m.assets.stamp||!post.containingComp||post.containingComp.id!==out.id||!named||named.id!==post.id)conflict();',
  '        for(i=1;i<=out.numLayers;i++){',
  '            l=out.layer(i);',
  '            if(l.id!==post.id&&l.name===post.name)conflict();',
  '            if(String(l.comment).indexOf("DOVE_FINISH51|")===0&&(!prior||prior.layers[0].id!==l.id))conflict();',
  '        }',
  '        rig={version:7,out:out.id,layers:[]};',
  part(265,265),
  '        i=0;',
  part(267,267),
  '        l=prior?prior.layers[0]:make(out,post,i,tag);',
  '        motion(l,base,P,p,out.width,out.height);',
  part(271,271),
  part(273,276)
 ].join('\n');
 assert.ok(!/selfChannel|ADBE Set Channels|function highlights|\.setValue\(\w+\.index\)/.test(js));
 return js;
}
module.exports={candidate,digest,original,input,version};
