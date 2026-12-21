/* A reservation belongs to one AE frame request. AE never supplies a filename.
   Reject changed or shared objects. No recursive cleanup, even on cancellation. */
'use strict';
var os=require('os'), path=require('path'), fs=require('fs'), crypto=require('crypto');
var fsp=fs.promises, tickets=new Map(), statOptions={bigint:true}, limit=100663296;
function later(attempt){return new Promise(function(resolve){setTimeout(resolve,[6,12,24,42][attempt]||60);});}
function unavailable(){return Error('实帧目录或文件已变化，已停止读取并保留现场。请重新查看。');}
function current(token,job){return tickets.get(token)===job;}
function same(a,b){return a.dev===b.dev&&a.ino===b.ino&&a.birthtimeNs===b.birthtimeNs;}
function folder(s){return s.isDirectory()&&!s.isSymbolicLink()&&s.ino>0n;}
function ownedFile(s){return s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&s.ino>0n;}
function unchanged(s,read){return ownedFile(s)&&same(s,read)&&s.size===read.size&&s.mtimeNs===read.mtimeNs&&s.ctimeNs===read.ctimeNs;}
function checkDir(job){
  var d=fs.lstatSync(job.dir,statOptions);
  if(!folder(d)||!same(d,job.created))throw unavailable();
}
async function begin(){
  var root=os.tmpdir();
  if(!root||!path.isAbsolute(root)||path.resolve(root)===path.parse(root).root)throw unavailable();
  var token=crypto.randomBytes(16).toString('hex'), dir=path.join(root,'DoveView-'+token);
  await fsp.mkdir(dir,{mode:448});
  var created=await fsp.lstat(dir,statOptions);
  if(!folder(created)||tickets.has(token))throw unavailable();
  tickets.set(token,{dir:dir,file:path.join(dir,'peak.png'),created:created});
  return token;
}
// A directory may sit idle for at most twelve seconds. It is never
// assigned to two frames. Only a completely verified read can recycle
// it, and even then the next writer gets an unrelated 128-bit filename.
var idle=null, idleMs=12000, closed=false;
function usableRoot(){
  var root=os.tmpdir();
  if(!root||!path.isAbsolute(root)||path.resolve(root)===path.parse(root).root)throw unavailable();
  return path.resolve(root);
}
function takeIdle(){
  var job=idle;
  if(job){idle=null;clearTimeout(job.timer);job.timer=null;}
  return job;
}
function empty(job){
  checkDir(job);
  if(fs.readdirSync(job.dir).length)return false;
  checkDir(job);
  return true;
}
function retire(job){
  if(!job)return false;
  try{
    if(!empty(job))return false;
    fs.rmdirSync(job.dir);return true;
  }catch(ignoreHeld){return false;}
}
function disposeIdle(){return retire(takeIdle());}
function close(){closed=true;return disposeIdle();}
function recycle(job){
  if(closed||idle||!job.ready||!job.group)return retire(job);
  if(!empty(job))return false;
  idle={dir:job.dir,group:job.group,root:job.root,created:job.created,expires:Date.now()+idleMs};
  var slot=idle;
  slot.timer=setTimeout(function(){if(slot===idle)disposeIdle();},idleMs);
  if(slot.timer&&slot.timer.unref)slot.timer.unref();
  return true;
}
async function reserve(){
  if(closed)throw unavailable();
  var root=usableRoot(),slot=takeIdle();
  var token=crypto.randomBytes(16).toString('hex'),group,dir,created;
  if(slot){
    try {
      if(slot.root===root&&Date.now()<slot.expires&&empty(slot)){
        group=slot.group;dir=slot.dir;created=slot.created;
      }else retire(slot);
    } catch(held){/* A replaced folder is outside our ownership. */}
  }
  if(!group){
    group=crypto.randomBytes(16).toString('hex');
    dir=path.join(root,'DoveView-'+group);
    await fsp.mkdir(dir,{mode:448});
    created=await fsp.lstat(dir,statOptions);
    if(!folder(created))throw unavailable();
  }
  var job={root:root,group:group,dir:dir,created:created,file:path.join(dir,'peak-'+token+'.png')};
  if(closed||tickets.has(token)||token===group){retire(job);throw unavailable();}
  if(!empty(job))throw unavailable();
  tickets.set(token,job);
  return {token:token,group:group};
}
async function loadExact(file,size,retain){
  var buf=Buffer.allocUnsafe(size),pos=0;
  while(pos<size){
    var part=await file.read(buf,pos,size-pos,pos);
    if(!part.bytesRead)throw unavailable();
    pos+=part.bytesRead;
  }
  var w=buf.readUInt32BE(16),h=buf.readUInt32BE(20);
  if(buf.toString('hex',0,8)!=='89504e470d0a1a0a'||buf.readUInt32BE(8)!==13||
     buf.toString('ascii',12,16)!=='IHDR'||!w||!h||w>30000||h>30000||
     buf.toString('hex',size-12)!=='0000000049454e44ae426082')throw Error('AE 实帧格式无效，请在合成窗口检查。');
  if(retain)return {bytes:buf,w:w,h:h};
  return {src:'data:image/png;base64,'+buf.toString('base64'),w:w,h:h};
}
// Display-only adapter. AE writes a black-premultiplied PNG for these
// composition previews. General input PNG files and model data never enter
// here. Keep unmodified bytes on the opaque 8/16 bpc path.
var displayQueue=[],displayBusy=false;
function acquireDisplay(){
  if(!displayBusy){displayBusy=true;return Promise.resolve();}
  return new Promise(function(resolve){displayQueue.push(resolve);});
}
function releaseDisplay(){
  if(displayQueue.length)displayQueue.shift()();
  else displayBusy=false;
}
function viewError(message,code){return Object.assign(Error(message),{code:code||'PREVIEW_COLOR'});}
function displayKey(p){
  if(!p)return '';
  return JSON.stringify([p.source,p.bpc,p.space,p.linear,p.blendGamma,p.gamma,p.engine,p.ocio,p.gain,p.ae,p.platform]);
}
function checkProfile(p,expected){
  if(!p||p.source!=='saveFrameToPng'||[8,16,32].indexOf(p.bpc)<0||p.gain!==(p.bpc===32?10:1)||
    typeof p.space!=='string'||typeof p.linear!=='boolean'||typeof p.ocio!=='boolean')
    throw viewError('无法确认工程位深或色彩设置，请在 AE 合成窗口核色。');
  if(expected&&displayKey(expected)!==displayKey(p))
    throw viewError('工程色彩设置已变化，请刷新后重新取帧。');
  if(p.ocio||p.linear||!/^(?:none|无)?$/i.test(p.space.trim())||/ocio|opencolorio/i.test(p.engine||''))
    throw viewError('面板暂不支持此工作空间或线性显示变换，请在 AE 合成窗口核色。');
  return displayKey(p);
}
function viewCheck(options,valid){
  if(!valid()||(typeof options.current==='function'&&!options.current()))
    throw viewError('实帧请求已过期。','CANCELLED');
}
function viewYield(){
  return new Promise(function(resolve){if(typeof setImmediate==='function')setImmediate(resolve);else setTimeout(resolve,0);});
}
var displayCRC=null;
function crcData(b,start,end){
  if(!displayCRC){
    displayCRC=new Uint32Array(256);
    for(var n=0;n<256;n++){
      var t=n;for(var j=0;j<8;j++)t=t&1?(t>>>1)^0xedb88320:t>>>1;
      displayCRC[n]=t;
    }
  }
  var c=0xffffffff;
  for(var i=start;i<end;i++)c=displayCRC[(c^b[i])&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
function pngChunk(name,data){
  var chunk=Buffer.allocUnsafe(data.length+12);
  chunk.writeUInt32BE(data.length,0);chunk.write(name,4,4,'ascii');data.copy(chunk,8);
  chunk.writeUInt32BE(crcData(chunk,4,data.length+8),data.length+8);
  return chunk;
}
function displayHeader(b,p){
  if((p.bpc===8?8:16)!==b[24]||(b[25]!==6&&b[25]!==2)||b[26]||b[27]||b[28]||
     b.readUInt32BE(29)!==crcData(b,12,29))throw viewError('AE 的实帧格式或位深与回执不符，请在合成窗口检查。');
  var at=33,parts=[],last=false;
  while(at+12<=b.length){
    var n=b.readUInt32BE(at),key=b.toString('latin1',at+4,at+8),end=at+8+n;
    if(end+4>b.length||parts.length>8192)throw unavailable();
    if(key==='IDAT')parts.push(b.subarray(at+8,end));
    else if(key==='IEND'){last=n===0&&end+4===b.length;break;}
    else if(/^(?:iCCP|gAMA|cHRM|sRGB|cICP|mDCv|cLLi)$/.test(key))
      throw viewError('此实帧含未经核验的色彩描述，请在 AE 合成窗口核色。');
    else if(!/^(?:pHYs|tEXt|zTXt|iTXt|tIME)$/.test(key)||parts.length)throw unavailable();
    at=end+4;
  }
  if(!parts.length||!last)throw unavailable();
  return parts;
}
// If every previous alpha was maximum, the alpha-byte prediction is
// known for each PNG filter. Opaque frames do not need RGB unfiltering.
function opaqueRow(raw,at,stride,pixel,unit,y){
  var filter=raw[at];
  if(filter>4)throw unavailable();
  var first=(!y||filter<2)?255:filter===3?128:0;
  var rest=filter===0||(!y&&filter===2)?255:!y&&filter===3?128:0;
  var off=at+1+pixel-unit,last=at+1+stride;
  if(raw[off]!==first||(unit===2&&raw[off+1]!==first))return false;
  for(off+=pixel;off<last;off+=pixel){
    if(raw[off]!==rest||(unit===2&&raw[off+1]!==rest))return false;
  }
  return true;
}
function undoFilter(raw,start,width,step,prior){
  var filter=raw[start-1];
  if(filter>4)throw unavailable();
  if(!filter)return;
  for(var i=0;i<width;i++){
    var left=i<step?0:raw[start+i-step],top=prior[i],corner=i<step?0:prior[i-step],v;
    if(filter===1)v=left;
    else if(filter===2)v=top;
    else if(filter===3)v=(top+left)>>>1;
    else{
      var a=Math.abs(top-corner),b=Math.abs(left-corner),c=Math.abs(top+left-2*corner);
      v=a<=b&&a<=c?left:b<=c?top:corner;
    }
    raw[start+i]=(raw[start+i]+v)&255;
  }
}
function correctRow(raw,start,stride,channels,unit,gain){
  var clipped=0,end=start+stride,i,c;
  if(unit===1){
    for(i=start;i<end;i+=channels){
      var alpha=channels===4?raw[i+3]:255;
      if(alpha===255)continue;
      for(c=i;c<i+3;c++)raw[c]=alpha?Math.min(255,Math.round(raw[c]*255/alpha)):0;
    }
  }else{
    for(i=start;i<end;i+=channels*2){
      var a=channels===4?(raw[i+6]<<8)|raw[i+7]:65535;
      if(gain===1&&a===65535)continue;
      for(c=i;c<i+6;c+=2){
        var val=((raw[c]<<8)|raw[c+1])*gain;
        if(a&&gain>1&&val>a+gain)clipped++;
        var value=a?Math.min(65535,Math.round(val*65535/a)):0;
        raw[c]=value>>>8;raw[c+1]=value&255;
      }
    }
  }
  // Sub filter in place, walking backwards to retain the left neighbour.
  raw[start-1]=1;
  for(i=end-1;i>=start+channels*unit;i--)raw[i]=(raw[i]-raw[i-channels*unit])&255;
  return clipped;
}
function zlibWork(fn,bytes,options){
  return new Promise(function(resolve,reject){
    fn(bytes,options,function(e,data){if(e)reject(viewError('AE 实帧 PNG 解析失败，已停止显示。','PREVIEW_IO'));else resolve(data);});
  });
}

async function displayFrame(picture,options,valid){
  viewCheck(options,valid);
  var p=options.profile,key=checkProfile(p,options.expected),gain=p.gain;
  var bytes=picture.bytes,parts=displayHeader(bytes,p),unit=bytes[24]/8,channels=bytes[25]===6?4:3;
  var pixel=channels*unit,stride=picture.w*pixel,span=(stride+1)*picture.h;
  if(!Number.isSafeInteger(span)||span>limit)throw viewError('实帧解码超过 96 MB，请在 AE 合成窗口查看。','PREVIEW_LIMIT');
  var z=require('zlib'),start=Date.now(),raw=null,changed=gain!==1,clip=0,alpha=false,y;
  if(channels===4||changed){
    var compressed=parts.length===1?parts[0]:Buffer.concat(parts);
    raw=await zlibWork(z.inflate,compressed,{maxOutputLength:span});
    viewCheck(options,valid);
    if(raw.length!==span)throw unavailable();
    if(!changed){
      start=Date.now();
      for(y=0;y<picture.h;y++){
        if(!opaqueRow(raw,y*(stride+1),stride,pixel,unit,y)){changed=true;alpha=true;break;}
        if(y%16===15&&Date.now()-start>=6){await viewYield();viewCheck(options,valid);start=Date.now();}
      }
    }
  }
  if(changed){
    var previous=Buffer.alloc(stride);
    start=Date.now();
    for(y=0;y<picture.h;y++){
      var pos=y*(stride+1)+1;
      if(!alpha&&channels===4)alpha=!opaqueRow(raw,pos-1,stride,pixel,unit,y);
      undoFilter(raw,pos,stride,pixel,previous);
      raw.copy(previous,0,pos,pos+stride);
      clip+=correctRow(raw,pos,stride,channels,unit,gain);
      if(y%4===3&&Date.now()-start>=6){await viewYield();viewCheck(options,valid);start=Date.now();}
    }
    viewCheck(options,valid);
    var data=await zlibWork(z.deflate,raw,{level:1,maxOutputLength:limit});
    viewCheck(options,valid);
    if(data.length+57>limit)throw viewError('转换后的实帧超过预览上限，请在 AE 查看。','PREVIEW_LIMIT');
    bytes=Buffer.concat([bytes.subarray(0,33),pngChunk('IDAT',data),bytes.subarray(bytes.length-12)]);
  }
  viewCheck(options,valid);
  if(displayKey(options.profile)!==key)throw viewError('工程色彩设置已变化，请重新查看。');
  var tested=p.platform==='Windows'&&p.ae==='27.0x78';
  var label=gain===10?'32 位 · SDR 预览':'';
  var note=gain===10?'仅面板还原亮度，超白与负值截断。请在 AE 核色。':'';
  if(!tested&&changed){
    if(!label)label='预览未校准';
    note='此宿主的导出特性未校准。'+(note||'请在 AE 核对半透明边缘。');
  }
  return {src:'data:image/png;base64,'+bytes.toString('base64'),w:picture.w,h:picture.h,
    display:{profileKey:key,label:label,note:note,clipped:clip,converted:changed,partialAlpha:alpha}};
}
async function read(token,options){
  var job=tickets.get(token),deadline=Date.now()+60000,attempt=0;
  if(!job||job.reading)throw Error('画面请求已失效，请重新查看。');
  job.reading=true;
  while(Date.now()<deadline){
    if(!current(token,job))throw unavailable();
    checkDir(job);
    var file=null,stats,tail=Buffer.alloc(8);
    try{
      stats=await fsp.lstat(job.file,statOptions);
      if(!current(token,job)||!ownedFile(stats))throw unavailable();
      if(stats.size>limit)throw Error('实帧超过 96 MB，请在 AE 合成窗口查看。');
      if(stats.size>=68){
        var size=Number(stats.size);
        file=await fsp.open(job.file,'r');
        var opened=await file.stat(statOptions);
        if(!current(token,job)||!ownedFile(opened)||!same(opened,stats))throw unavailable();
        if(!unchanged(opened,stats)){await file.close();file=null;await later(attempt++);continue;}
        var end=await file.read(tail,0,8,size-8);
        if(end.bytesRead===8&&tail.toString('hex')==='49454e44ae426082'){
          if(options)await acquireDisplay();
          try{
            if(!current(token,job))throw unavailable();
            var picture=await loadExact(file,size,!!options);
            if(!unchanged(await file.stat(statOptions),opened))throw unavailable();
            await file.close();file=null;
            checkDir(job);
            if(!current(token,job)||!unchanged(fs.lstatSync(job.file,statOptions),opened))throw unavailable();
            job.ready=opened;
            if(!options)return picture;
            return await displayFrame(picture,options,function(){return current(token,job);});
          }finally{if(options)releaseDisplay();}
        }
      }
    }catch(e){
      if(!current(token,job)||!/^(ENOENT|EACCES|EBUSY)$/.test(e.code))throw e;
    }finally{if(file)await file.close();}
    await later(attempt++);
  }
  throw Error('等待 AE 实帧超时。请回到合成窗口检查。');
}
async function release(token){
  var job=tickets.get(token);
  if(!job)return false;
  tickets.delete(token);
  try{
    // Do not yield to another JS operation between the final check and disposal.
    checkDir(job);
    if(job.ready){
      if(!unchanged(fs.lstatSync(job.file,statOptions),job.ready))return false;
      fs.unlinkSync(job.file);
    }
    return recycle(job);
  }catch(ignoreHeld){return false;}
}
module.exports={begin:begin,reserve:reserve,read:read,release:release,disposeIdle:disposeIdle,close:close,
  displayKey:displayKey,checkProfile:checkProfile};
