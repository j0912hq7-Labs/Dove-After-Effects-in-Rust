'use strict';
// Isolated offline Canvas2D probe. No CEP instance, users' browser profiles,
// or AE project. These are illustrations on the built-in generated shots.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {out,dev}=require('./legacy-data.cjs');
const browserPath=process.env.DOVE_TEST_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const pkg=process.env.DOVE_PLAYWRIGHT||path.join(process.env.LOCALAPPDATA,'Programs/OpenFilm/resources/app.asar.unpacked/node_modules/playwright-core');
const {chromium}=require(pkg);
async function main(){
  const browser=await chromium.launch({executablePath:browserPath,headless:true,args:[
    '--mute-audio','--disable-background-networking','--disable-sync','--disable-default-apps',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--renderer-process-limit=1']});
  try{
    const page=await browser.newPage({viewport:{width:1024,height:768}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https?:/,r=>r.abort());
    await page.setContent('<!doctype html><html lang="zh"><meta charset="utf-8"><title>Dove independent demo test</title><body></body></html>');
    for(const file of ['curve-model','presets','preview','heritage'])
      await page.addScriptTag({path:path.join(dev,'Dove/js/'+file+'.js')});
    const result=await page.evaluate(()=>{
      const V=window.DovePreview,H=window.DoveHeritage,P=window.DovePresets;
      const cards=P.libraryPresets.filter(c=>c.heritageLabel),w=320,h=180;
      const shot=V.shots(),renderer=Object.create(V.Renderer.prototype);
      renderer.canvas={width:w,height:h};
      const canvas=(x=w,y=h)=>Object.assign(document.createElement('canvas'),{width:x,height:y});
      const tmp=canvas().getContext('2d',{willReadFrequently:true});
      const hash=cv=>{
        tmp.clearRect(0,0,w,h);tmp.drawImage(cv,0,0,w,h);
        const a=tmp.getImageData(0,0,w,h).data;let s=2166136261;
        for(let i=0;i<a.length;i++)s=Math.imul(s^a[i],16777619)>>>0;
        return {hash:s.toString(16).padStart(8,'0'),data:a};
      };
      const origA=hash(shot.a),origB=hash(shot.b);
      const sheet=canvas(6*206,Math.ceil(cards.length/6)*145+52),c=sheet.getContext('2d');
      c.fillStyle='#f5eee7';c.fillRect(0,0,sheet.width,sheet.height);
      c.fillStyle='#502c1a';c.font='bold 18px Microsoft YaHei';c.fillText('德芙 · 内置素材示意预览　独立 Canvas 探针，非 AE 实拍',12,29);
      const rows=[],seen=new Map(),errors=[];
      for(const [i,card] of cards.entries()) {
        const p={...P.previewBase,...card.params};
        if(card.fx) H.preview(card.fx,card.params,p);
        else p.heritageMove=card.id;
        const sample=(q,t)=>{
          const cv=renderer.frame(q,t);
          return {cv,...hash(cv)};
        };
        const t=V.stillTime(p),begin=performance.now(),still=sample(p,t);
        const elapsed=performance.now()-begin;
        const x=i%6*206+7,y=Math.floor(i/6)*145+45;
        c.drawImage(still.cv,x,y,192,108);c.font='14px Microsoft YaHei';c.fillStyle='#362014';c.fillText(card.name,x,y+128);
        const ref=t<0.4+p.durationFrames/V.fps*(p.peak||50)/100?origA:origB;
        const diff=still.data.reduce((n,v,k)=>n+Math.abs(v-ref.data[k]),0);
        if(seen.has(still.hash))errors.push('duplicate '+card.id+' '+seen.get(still.hash));
        seen.set(still.hash,card.id);
        const low=card.fx?{...p,heritageParams:{...p.heritageParams,amount:0}}:{...p,master:0};
        const zero=sample(low,t),pre=sample(p,0.1),after=sample(p,t+0.10);
        const restored=sample(p,t);
        rows.push({id:card.id,still:still.hash,original:ref.hash,changed:diff>0,mae:diff/(w*h*3),zero:zero.hash===ref.hash,
          pre:pre.hash===origA.hash,frameChanged:after.hash!==still.hash,stable:restored.hash===still.hash,ms:elapsed});
      }
      return {rows,errors,art:sheet.toDataURL('image/png').split(',')[1]};
    });
    const rows=result.rows;
    errors.push(...result.errors);
    fs.mkdirSync(out,{recursive:true});
    fs.writeFileSync(path.join(out,'内置素材示意预览.png'),Buffer.from(result.art,'base64'));
    const failed=rows.filter(r=>!r.changed||!r.zero||!r.pre||!r.frameChanged||!r.stable);
    const unique=new Set(rows.map(r=>r.still)).size;
    const report={kind:'离线浏览器 · Canvas 2D 内置素材示意，仅检验绘制与回零',browser:browser.version(),
      cards:rows.length,unique,failed:failed.length,errors,rows};
    fs.writeFileSync(path.join(out,'示意预览检查.json'),JSON.stringify(report,null,2));
    console.log(JSON.stringify({cards:rows.length,unique,failed:failed.map(x=>x.id),errors}));
    assert.equal(rows.length,63);assert.equal(unique,rows.length);assert.equal(failed.length,0);assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
