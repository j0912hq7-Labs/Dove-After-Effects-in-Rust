'use strict';
// Implementation parity only. Compare to the sealed shadow, without reading a single annotation.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {spansOf,clip,digest,sha}=require('./audio-audit-predict.cjs');
const Audio=require('../Dove/js/audio-analysis.js'),Hints=require('../Dove/js/audio-hints.js');
const [arg,mode]=process.argv.slice(2),base=path.resolve(arg),lab=path.join(base,'shadow');
assert.equal(fs.realpathSync(base),base);assert.equal(path.basename(base),'audio-audit');
const json=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\ufeff/,''));
const full=path.join(lab,'predictions.json');
assert.equal(digest(full),'86d40d952b7bed2f556fca0dd346bf812054b08bde91328b959aebf8a4d15038');
os.setPriority(0,10);
async function main(){
 const {sets}=json(full),report={reference:digest(full),loader:digest(require.resolve('../Dove/js/audio-hints.js')),ui:digest(require.resolve('../Dove/js/audio-ui.js')),artifact:digest(path.join(__dirname,'../Dove/wasm/audio-hints.wasm')),groups:{}};
 const timing=[];let cold=true;
 for(const [set,tracks] of Object.entries(sets)){
   const folder=set==='reserve14'?lab:base;
   const assets=json(path.join(folder,'inputs.json')).tracks;
   const stats=report.groups[set]={recordings:0,windows:0,events:0,flags:0,warningHeads:0,totalHeads:0};
   for(const [name,ref] of Object.entries(tracks)){
    const item=assets[name];assert.equal(item.local,'inputs/'+name+'.wav');assert(/^[A-Za-z0-9_#-]+$/.test(name));
    const wav=fs.readFileSync(path.join(folder,item.local));assert.equal(sha(wav),item.sha256);
    const h=Audio.header(wav,true),fd=ref.fd,sr=h.rate,events=[],heads=[];
    for(const span of spansOf(h.frames,sr)){
      const {start,end,left,right}=span;
      const f=Audio.analyze(clip(wav,h,start,end),{timeOrigin:start/sr,frameDuration:fd});
      const initial=sha(Buffer.from(JSON.stringify(f)));
      const t0=performance.now();
      const y=await Hints.inspect(f,{frame:0,frameDuration:fd,nearest:false});
      const elapsed=performance.now()-t0;
      if(cold){report.firstMs=elapsed;cold=false;}else timing.push(elapsed);
      assert.deepEqual(y.weak,[]);assert(!f.details.some(x=>y.pulse.includes(x.sample)));
      for(const a of f.candidates){
        const idx=start+a.sample;if(idx<left||idx>=right)continue;
        if(events.length&&idx-events.at(-1)[0]<.025*sr)continue;
        events.push([idx,a.confidence,a.kind,y.pulse.includes(a.sample)]);
      }
      const until=right===h.frames?ref.heads.length:Math.ceil(right*(1/fd)/sr);
      while(heads.length<until){
        const k=heads.length;
        const ctx={cut:k*fd,pointer:k*fd,frameDuration:fd,firstFrame:0,lastFrame:ref.heads.length};
        let t;
        try{t=Audio.plan(ctx,f.candidates,{enabled:true,rule:'nearest',frames:12,lengthMode:'manual',offsetFrames:0});}
        catch(e){if(e.code!=='TIMING_CONFLICT')throw e;heads.push(-2);continue;}
        heads.push(!t.synced?(t.warning==='LOW_CONFIDENCE'?-3:-1):start+t.sample);
        if(!t.synced)continue;
        if(ref.trace[k]===-2 || f.candidates.some(c=>c.frame===k&&c.confidence>=.5&&c.confidence<.6)){
          const h=await Hints.inspect(f,{frame:k,frameDuration:fd,nearest:true,selected:t.sample});
          assert.deepEqual(h.pulse,y.pulse);assert.equal(h.weak.length>0,ref.trace[k]===-2);
          if(h.weak.length)stats.warningHeads++;
        }
      }
      assert.equal(sha(Buffer.from(JSON.stringify(f))),initial);
      stats.windows++;
    }
    assert.deepEqual(heads,ref.heads);
    assert.deepEqual(events,ref.events.map(t=>[t[0],t[1],t[2],t[1]>=.6&&t[3]>=.50]));
    stats.recordings++;stats.events+=events.length;stats.flags+=events.filter(x=>x[3]).length;stats.totalHeads+=heads.length;
   }
 }
 timing.sort((a,b)=>a-b);
 report.warm={n:timing.length,medianMs:timing[Math.floor(.5*timing.length)],p95Ms:timing[Math.floor(.95*timing.length)],maxMs:timing.at(-1)};
 if(mode==='record')fs.writeFileSync(path.join(base,'hints-parity.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});else assert.equal(mode,'check');
 console.log(report);
}
main().catch(e=>{console.error(e.message.slice(0,512));process.exitCode=1;});
