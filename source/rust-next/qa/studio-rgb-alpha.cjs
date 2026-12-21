'use strict';
// Consume an existing alpha-route trial. No host, import or disk rewrite.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {json,safeFile,decode,sha}=require('./studio-rgb-codec.cjs');
const {profile,match}=require('./studio-rgb-display.cjs');
const {open}=require('./studio-rgb-replay.cjs');
async function main(run,content,label){
  a.match(run,/^ae\d+$/);a.match(content,/^[0-9a-f]{8}$/);a.match(label,/^[a-z0-9_-]{1,28}$/);
  let dir=process.env.DOVE_LAB;a.ok(dir&&path.isAbsolute(dir));
  for(const part of [run,'pending','alpha-route',content,label]){
    dir=path.join(dir,part);const s=fs.lstatSync(dir);a.ok(s.isDirectory()&&!s.isSymbolicLink());
  }
  const restored=json(dir,'restored.json'),start=json(dir,'start.receipt.json').r.data;
  a.equal(restored.count,47);a.equal(restored.dirty,false);a.equal(start.doc.content,content);
  const replay=open(),rows=[];
  for(const bits of [8,16,32])for(const mode of ['opaque','half','edge']){
    const id='b'+bits+'-'+mode,shown={};
    const raw=safeFile(dir,id+'-raw.png');
    for(const variant of ['raw','straight','black']){
      const key=id+'-'+variant,b=safeFile(dir,key+'.png'),input=decode(b);
      const r=json(dir,key+'.receipt.json').r,req=json(dir,key+'.intent.json').q;
      a.ok(r.ok);a.equal(req.epoch,start.doc.epoch);a.equal(req.session,start.doc.session);a.equal(req.content,content);
      a.equal(req.beforeBits,bits);a.equal(req.output,path.join(dir,key+'.png'));
      if(variant==='raw'){
        a.equal(r.data.frame,18);a.equal(r.data.mode,mode);a.equal(r.data.comp,start.ids.shot);a.equal(r.data.bpc,bits);
      }else{
        const check=json(dir,key+'.check.json');a.equal(check.bits,bits);a.equal(check.mode,mode);a.equal(check.variant,variant);
        a.deepEqual(check.doc,r.data);a.equal(check.raw,sha(raw));a.equal(check.render,sha(b));
      }
      const frame=await replay.display(b,profile(bits,{ae:start.doc.ae,space:start.doc.workingSpace,linear:start.doc.linear}));
      const output=decode(frame.bytes),diff=match(input,output,bits===32?10:1);
      const stats={input:input.sha,shown:output.sha,white:output.samples.white,grey:output.samples.grey,...diff};
      if(variant==='raw')shown.base=output;
      else{
        let worstPremul=0,maePremul=0,count=0;
        const prior=shown.base.data,now=output.data,max=output.max;
        for(let i=0;i<prior.length;i+=4){
          a.equal(prior[i+3],now[i+3]);
          for(let j=0;j<3;j++){
            const delta=Math.abs(now[i+j]-prior[i+j])*prior[i+3]*255/(max*max);
            worstPremul=Math.max(worstPremul,delta);maePremul+=delta;count++;
          }
        }
        stats.compositeOverBlack8={max:worstPremul,mae:maePremul/count};
      }
      shown[variant]=stats;
    }
    delete shown.base;
    rows.push({bits,mode,...shown});
  }
  return {schema:'dove-alpha-display/v1',ae:start.doc.ae,content,label,bridge:replay.sources['js/frame-view.js'],rows};
}
if(require.main===module)main(...process.argv.slice(2)).then(v=>process.stdout.write(JSON.stringify(v,null,2)+'\n')).catch(e=>{
  console.error(e.stack);process.exitCode=1;
});
module.exports={main};
