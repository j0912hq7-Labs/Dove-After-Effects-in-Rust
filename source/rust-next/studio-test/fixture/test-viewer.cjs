'use strict';
// Only explicitly listed, rendered footage enters the disposable local page.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const disk=require('../../qa/studio-assets.cjs');
const viewer=fs.readFileSync(path.join(__dirname,'viewer.html'));
a.deepEqual(viewer,fs.readFileSync(path.join(disk.base,'index.html')));
const media=new Map([['img/qa/index.html',viewer]]);
for(const f of disk.source())media.set('img/qa/'+f.file,disk.inspect(path.join(disk.base,f.file),f));
require('../edge.cjs').run(async p=>{
 const {js,until,click,key,wait,size,shot}=p;
 const data={browser:p.browserVersion,source:disk.inputDigest,frames:[],layout:[]};
 await until('!document.getElementById("play").disabled',25000);
 const frame=()=>js('('+function(){
  const index=document.getElementById('frame').value;
  const suffix=String(index).padStart(4,'0')+'.png';
  const pair=['a','b'].every(id=>{
   const image=document.getElementById(id);
   return image.src.endsWith('/'+id.toUpperCase()+'_'+suffix)&&image.naturalWidth===640&&image.naturalHeight===360;
  });
  return {index:+index,pair,counter:document.getElementById('counter').textContent};
 }.toString()+')()');
 const check=async i=>{
  const match=await frame();data.frames.push(match);
  a.deepEqual(match,{index:i,pair:true,counter:String(i).padStart(2,'0')+' / 35'});
 };
 await check(0);
 await click('#prev');await check(35);
 await key('ArrowRight');await check(0);
 await click('#next');await check(1);
 await key('ArrowLeft');await check(0);
 await size(1280,610);await click('#play');await wait(430);await click('#play');
 const paused=await frame();a(paused.pair&&paused.index>0);
 await wait(80);a.deepEqual(await frame(),paused);
 data.paused=paused;
 await js('document.getElementById("frame").value="18";document.getElementById("frame").dispatchEvent(new Event("input"))');
 await check(18);
 for(const [width,height,dpr]of [[1280,610,1],[620,720,1.25],[330,660,1]]){
  await size(width,height,dpr);await js('window.scrollTo(0,0)');
  const v=await js('({width:document.documentElement.scrollWidth,a:a.clientWidth,b:b.clientWidth})');
  a(v.width<=width);a(v.a===v.b&&v.a>=275);
  data.layout.push({width,height,dpr,...v});
  if(dpr===1)await shot('coupe-view-'+width);
 }
 fs.writeFileSync(path.join(p.evidence,'test-viewer.json'),JSON.stringify(data,null,2)+'\n');
 console.log(data);
},{media,standalone:true,kind:'procedural-coupe'}).catch(err=>{console.error(err);process.exitCode=1;});
