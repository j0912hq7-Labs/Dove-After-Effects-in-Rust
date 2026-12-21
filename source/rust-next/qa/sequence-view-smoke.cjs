'use strict';
const edge=require('../studio-test/edge.cjs'),p=require('node:path'),a=require('node:assert/strict'),fs=require('fs');
const file=p.resolve(process.argv[2]);
a.equal(p.basename(file),'同一帧叠两层-3cba135b.html');
const uri=require('node:url').pathToFileURL(file).href;
edge.run(async ({call,size,js,until,evidence,browserVersion})=>{
  await call('Page.navigate',{url:uri});
  await until('document.getElementById("progress")&&document.getElementById("progress").textContent.includes("三张已对齐")',20000);
  let results=[];
  for(let [w,h] of [[1440,940],[375,800]]) {
   await size(w,h,1);
   for(let i=0;i<4;i++) {
    await js('document.querySelectorAll("#modes button")['+i+'].click()');
    await until('document.getElementById("progress").textContent.includes("三张已对齐")',18000);
    for(let f of (w>700?[58,59,60,61,62,63,64]:[61])){
     await js('document.querySelectorAll("#times button")['+(f-58)+'].click()');
     await until('document.getElementById("progress").textContent.includes("三张已对齐")',18000);
     const r=await js('({ok:document.querySelectorAll("figure img").length===3&&Array.from(document.images).every(x=>x.naturalWidth===2160&&x.naturalHeight===3840&&x.src.endsWith("-'+f+'.png")),width:innerWidth,scroll:document.documentElement.scrollWidth,hh:document.documentElement.scrollHeight,seen:Array.from(document.querySelectorAll("figcaption b"),x=>x.textContent)})');
     a.ok(r.ok&&r.scroll<=w);results.push({w,h,i,f,...r});
     if(!i&&f===61)fs.writeFileSync(p.join(evidence,'view-'+w+'.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
    }
   }
  }
  fs.writeFileSync(p.join(evidence,'checks.json'),JSON.stringify({browserVersion,results},null,1));console.log(browserVersion,results.length);
},{initialSize:[1440,940]}).catch(e=>{console.error(e);process.exitCode=1;});