'use strict';
// Disposable browser interaction tests. No human score is entered, exported or counted.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const d=require('./studio-assets.cjs'),viewer=require('./studio-gallery-viewer.cjs'),review=require('./studio-gallery-blind.cjs'),edge=require('../studio-test/edge.cjs');
const [tag,...args]=process.argv.slice(2);a.equal(args.length,0);
const {home,deck,page}=review.verify(tag);
a.deepEqual(Buffer.from(viewer(deck)),page,'review page has changed since generation');
const out=path.resolve(process.env.DOVE_STUDIO_EVIDENCE);a.equal(path.dirname(out),path.dirname(d.base));
a.match(path.basename(out),/^gallery-[a-z0-9-]+$/);a(!fs.existsSync(out));
const results={scope:'Layout, first-play controls and mechanical navigation only. No review answers exported. Not a human perception score.',
 tag,digest:deck.digest,browser:'',observed:[],error:null,started:new Date().toISOString()};
const el=id=>'document.getElementById('+JSON.stringify(id)+')';
async function traverse(pass){
 const $=id=>document.getElementById(id);
 const main=pass==='first';
 const max=Number($('progress').max)/2;
 const failures=[],sizes=new Set();
 const wait=ms=>new Promise(done=>setTimeout(done,ms));
 let steps=0;
 for(let i=0;i<max;i++){
  const deadline=performance.now()+3500;
  while(performance.now()<deadline&&$(main?'manual':'play').disabled&&$('note').disabled)await wait(8);
  if($(main?'manual':'play').disabled&&$('note').disabled){failures.push(['load',i,$('cover').textContent]);break;}
  if(main!==$('comparison').hidden||main!==$('transport').hidden)failures.push(['visible',i]);
  if(main&&$('headline').textContent!=='第一眼看到了什么？')failures.push(['title',i]);
  if(!main&&!$('firstNote').textContent.includes('UI_TEST_ONLY'))failures.push(['provenance',i]);
  if(main&&$('note').disabled){for(let j=0;j<12;j++)$('manual').click();}
  if(main&&$('note').disabled){failures.push(['manual',i]);break;}
  sizes.add($('result').width+'x'+$('result').height);
  if(!main){
   if($('source').width!==$('result').width||$('source').height!==$('result').height)failures.push(['dimensions',i]);
   $('time').value=11;$('time').dispatchEvent(new Event('input',{bubbles:true}));
   $('after').click();if($('time').value!=='0')failures.push(['wrap',i]);
   $('prev').click();if($('time').value!=='11')failures.push(['back',i]);
   for(let j=0;j<12;j++)$('after').click();if(!$('coverage').textContent.includes('12 格'))failures.push(['coverage',i]);
  }
  if(!$('next').disabled)failures.push(['premature',i]);
  $('note').value='UI_TEST_ONLY';$('note').dispatchEvent(new Event('input',{bubbles:true}));
  $('ratings').children[1].click();
  if($('next').disabled)failures.push(['stuck',i]);
  $('next').click();steps++;
 }
 return {pass,steps,failures,sizes:[...sizes]};
}
async function test(p){
 results.browser=p.browserVersion;
 a.equal(await p.js('location.protocol'),'file:');
 a(await p.js(el('next')+'.disabled && '+el('comparison')+'.hidden'));
 await p.shot('before');await p.click('#once');await p.wait(620);
 results.play=await p.js(el('status')+'.textContent');
 for(const pass of ['first','second']){
  if(pass==='second'){
   await p.until('!'+el('play')+'.disabled');
   await p.shot('pair');
   await p.click('#speed').catch(()=>{});await p.key('Escape');
   await p.click('#play');await p.wait(180);await p.click('#play');
   await p.size(330,720);await p.wait(120);
   a(await p.js('document.documentElement.scrollWidth<=innerWidth'),'narrow layout overflow');
   await p.shot('narrow');
   await p.size(1100,960);
  }
  const rec=await p.js('('+traverse+')('+JSON.stringify(pass)+')');
  results.observed.push(rec);a.deepEqual(rec.failures,[]);a.equal(rec.steps,deck.cards.length);
 }
 a(await p.js('!'+el('summary')+'.hidden && !'+el('save')+'.disabled'));
 a.equal(await p.js('document.getElementById("findings").children.length'),deck.cards.length);
 results.network=await p.js('performance.getEntriesByType("resource").filter(e=>!e.name.startsWith("file:")).length');
 a.equal(results.network,0);
}
edge.run(test,{kind:'offline blind UI',blindFile:path.join(home,'review.html'),initialSize:[1100,960]}).catch(e=>{
 results.error=e.stack;console.error(e.stack);process.exitCode=1;
}).finally(()=>{
 results.ended=new Date().toISOString();
 d.save(path.join(out,'review-smoke.json'),results);console.log(results.observed);
});
