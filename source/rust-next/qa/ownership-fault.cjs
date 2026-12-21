'use strict';
// Build a private, call-scoped copy of the actual native writer and its undo
// journal. No global exports, global mutations, file I/O or host dispatch.
const path=require('node:path'),fs=require('node:fs'),A=require('node:assert/strict'),{createHash}=require('node:crypto');
const digest=b=>createHash('sha256').update(b).digest('hex');
function fn(s,name){
 const rows=s.split(/\r?\n/),i=rows.findIndex(t=>t.startsWith('    function '+name+'('));
 A.ok(i>=0,'missing function '+name);
 const stop=rows[i].trimEnd().endsWith('}')?i:rows.indexOf('    }',i+1);
 A.ok(stop>=i,'missing end '+name);return rows.slice(i,stop+1).join('\n');
}
function build(root=path.resolve(__dirname,'../Dove')){
 const src=n=>fs.readFileSync(path.join(root,'jsx',n+'.jsx'),'utf8');
 const l=src('live'),b=src('bridge'),a=b.indexOf('    var journal = null;'),z=b.indexOf('    function save(l, m)',a);
 A.ok(a>0&&z>a);const journal=b.slice(a,z);
 const functions=['json','own','fail','save','em','masterProp','rawBinary','easePairs','keysSnapshot','snapshotText','easeList','restoreKeys','journalKeys','writeKeys','writeEnvelope','envelopeState','envelopeEdit'];
 const entries=functions.map(k=>fn(l,k));A.equal(new Set(entries).size,entries.length);
 const body=[
 'function ownFault(G,layer,mode){',
 "if(!/^(write|comment|verifier)$/.test(mode))throw Error('unrecognized trial');",
 "var jsonx=G.DoveJSON,JSONX=jsonx,CONTROL='Dove Control',meta=G.DoveBridge.metadata(layer),T,BR,scope={},g={DoveEnvelope:scope};",
 "if(!meta||!meta.envelope||meta.envelope.linked!==false)throw Error('need an isolated custom curve');",
 "var item=G.DoveBridge.tools.item,layerNamed=G.DoveBridge.tools.layerNamed,named=G.DoveBridge.tools.named;",
 "var metadata=G.DoveBridge.metadata,BROKEN_MSG='broken',CONSTANT_MSG='constant',CUSTOM_MSG='custom',NO_ENVELOPE='missing';",
 "var MARK=String(layer.comment).slice(0,String(layer.comment).indexOf('{')),reached=false,verified=false,e;",
 journal,fn(b,'setE'),...entries,
 'T={journal:J};',
 'scope.compile=G.DoveEnvelope.compile;scope.envelope=G.DoveEnvelope.envelope;',
 "scope.keyframes=function(plan,amp){var ks=G.DoveEnvelope.keyframes(plan,amp);if(mode==='write'){reached=true;ks[2].value=[42,24];}return ks;};",
 "BR={save:function(l,m){reached=true;l.comment=MARK+jsonx.stringify(m);throw Error('synthetic failure after comment setter');}};",
 "if(mode==='verifier'){snapshotText=function(){verified=true;throw Error('synthetic verifier failure');};}",
 "try{envelopeEdit(layer,'restoreEnvelope');}catch(problem){e=problem;}",
 "return {reached:reached,verifier:verified,thrown:!!e,rolledBack:!!(e&&e.rolledBack),partial:!!(e&&e.partialMutation),error:e?String(e.message||e):'',journalClosed:!J.open()};",
 '}'].join('\n');
 return {body,sha:digest(body),live:digest(l),bridge:digest(b),functions};
}
module.exports={build};

