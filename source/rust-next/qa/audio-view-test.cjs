'use strict';
// Isolated headless browser. Only local evidence and data URLs are allowed.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const {sha}=require('./audio-png-check.cjs');
const {chromium}=require(process.env.DOVE_PLAYWRIGHT||path.join(process.env.LOCALAPPDATA,'Programs/OpenFilm/resources/app.asar.unpacked/node_modules/playwright-core'));
const executablePath=process.env.DOVE_CHROMIUM||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const [input,save]=process.argv.slice(2);
const html=path.resolve(input),data=JSON.parse(fs.readFileSync(html.replace(/\.html$/,'.json'),'utf8'));
async function run(){
 const browser=await chromium.launch({executablePath,headless:true,args:['--mute-audio','--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND']});
 try{
  const p=await browser.newPage({viewport:{width:1240,height:960}});
  const problems=[];
  await p.route(/^https?:/,r=>{problems.push(r.request().url());r.abort();});
  p.on('pageerror',e=>problems.push(e.message));
  p.on('console',m=>{if(m.type()==='error')problems.push(m.text());});
  await p.goto(pathToFileURL(html).href);
  const images=data.evidence.files.filter(v=>v.path.endsWith('.png')),expected=new Map(images.map(v=>[v.path.split('/').at(-1),v.sha256]));
  let count=0;
  async function image(sel,file){
   const base64=await p.locator(sel).evaluate(async e=>{await e.decode();return e.src.split(',')[1];});
   const digest=sha(Buffer.from(base64,'base64'));
   assert.equal(digest,expected.get(file),file);count++;
  }
  assert.equal(await p.locator('tbody tr').count(),14);
  if(save){
   assert(!fs.existsSync(save));
   fs.writeFileSync(save,await p.screenshot({type:'png'}),{flag:'wx'});
  }
  for(let i=0;i<data.runs.length;i++){
   const r=data.runs[i];
   await p.locator('button.row').nth(i).click();
   assert.equal(await p.locator('#case').inputValue(),String(i));
   assert.match(await p.locator('#afterLabel').innerText(),new RegExp(r.measured+' 帧'));
   for(let j=0;j<5;j++){
    await p.locator('#frames button').nth(j).click();
    for(const [id,kind] of [['#original','before'],['#effect','after']])await image(id,'audio-'+r.name+'-'+kind+'-'+r.frames[j].frame+'.png');
   }
   await image('#analysis',r.name+'-analyze.png');await image('#applied',r.name+'-apply.png');
  }
  await image('details:last-of-type img[alt="原始失败面板"]','audio-anti-first.png');
  await image('details:last-of-type img[alt="修复后分析面板"]','audio-head-only.png');
  assert.equal(count,170);
  const layouts=[];
  for(const width of [320,360,620,1240]){
   await p.setViewportSize({width,height:800});
   const result=await p.evaluate(()=>({width:innerWidth,page:document.documentElement.scrollWidth,
     buttons:Array.from(document.querySelectorAll('.frame span')).map(v=>v.scrollWidth-v.clientWidth)}));
   assert(result.page<=width,'horizontal overflow');layouts.push(result);
  }
  assert.deepEqual(problems,[]);
  console.log(JSON.stringify({browser:browser.version(),html:sha(fs.readFileSync(html)),cases:14,matchedPng:count,layouts,problems}));
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
