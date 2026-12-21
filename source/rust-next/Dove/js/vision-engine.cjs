'use strict';
// Runs only in the bundled Node worker or a standalone model process.
// The browser never gets a Wasm pointer, a tensor, or a decoded full-size frame.
const fs=require('fs'), path=require('path'), crypto=require('crypto');
const file=path.join(__dirname,'..','wasm','vision.wasm');
const SHA=b=>crypto.createHash('sha256').update(b).digest();
const bad=reason=>Object.assign(Error(reason),{code:'SMOOTH_INPUT'});
const valid=(n,limit)=>Number.isSafeInteger(n)&&n>0&&n<=limit;
const bytes=a=>new Uint8Array(a.buffer,a.byteOffset,a.byteLength);

function open(){
  if(new Uint8Array(new Uint16Array([1]).buffer)[0]!==1)throw bad('当前处理器不支持本机图像计算。');
  const wasm=fs.readFileSync(file);
  const v=new WebAssembly.Instance(new WebAssembly.Module(wasm),{}).exports;
  if(v.vision_abi()!==10004)throw bad('本机图像组件版本不匹配。');
  const sha=SHA(wasm).toString('hex');
  let slots=[],hits=0,misses=0;
  function invoke(parts,expected,...args){
    let size=0;
    for(const part of parts){
      if(!ArrayBuffer.isView(part)||!part.byteLength)throw bad('图像数据为空。');
      size+=part.byteLength;
    }
    if(!valid(size,32*1024*1024))throw bad('图像分块过大，请检查原始尺寸。');
    const start=v.vision_input(size);
    if(!start)throw bad('本机图像内存不足。');
    const mem=new Uint8Array(v.memory.buffer,start,size);
    let offset=0;
    for(const part of parts){mem.set(bytes(part),offset);offset+=part.byteLength;}
    const n=v.vision_run(...args);
    if(n!==expected||n<=0)throw bad('本机图像计算失败，已保留当前效果（'+n+'）。');
    const address=v.vision_output();
    if(!address||address+n>v.memory.buffer.byteLength)throw bad('本机图像结果不完整。');
    // Callers copy out before another request can grow linear memory.
    return new Uint8Array(v.memory.buffer,address,n);
  }
  function opaqueRows(raw,w,h,depth){
    if(!v.vision_coverage_version||v.vision_coverage_version()!==1||
       !valid(w,16384)||!valid(h,16384)||w*h>33554432||
       (depth!==8&&depth!==16)||!(raw instanceof Uint8Array))return false;
    const stride=w*(depth/2)+1,rows=Math.floor(4*1024*1024/stride);
    if(raw.length!==h*stride)return false;
    for(let first=0;first<h;first+=rows){
      const end=Math.min(first+rows,h),part=raw.subarray(first*stride,end*stride);
      if(invoke([part],1,13,w,h,0,0,4,depth,first,end)[0]!==1)return false;
    }
    return true;
  }
  function resize(img,w,h,gain=1,stopped,coverage=false){
    const {width:W,height:H,channels:c,depth:d}=img;
    if(!valid(W,16384)||!valid(H,16384)||!valid(w,Math.min(W,4096))||!valid(h,Math.min(H,4096))||
       !valid(c,4)||(d!==8&&d!==16)||!(gain>0&&Number.isFinite(gain))||
       !ArrayBuffer.isView(img.data)||img.data.BYTES_PER_ELEMENT!==d/8||img.data.length!==W*H*c)throw bad('源画面尺寸、通道或位深异常。');
    const n=coverage?4:3,src=bytes(img.data),out=new Uint8Array(w*h*n),stride=W*c*(d/8);
    const op=img.rawAlpha==="black-v1"?(coverage?11:8):(coverage?10:1);
    const chunk=Math.max(1,Math.floor(4194304*h/(stride*H)));
    for(let first=0;first<h;first+=chunk){
      if(stopped&&stopped())throw Object.assign(Error('已取消。'),{code:'CANCELLED'});
      const end=Math.min(first+chunk,h),a=Math.floor(first*H/h)*stride,b=Math.floor(end*H/h)*stride;
      const part=src.subarray(a,b);
      out.set(invoke([part],(end-first)*w*n,op,W,H,w,h,c,d,first,end,gain),first*w*n);
    }
    return out;
  }
  function hub(rgb,w,h){
    if(!valid(w,960)||!valid(h,960)||!(rgb instanceof Uint8Array)||rgb.length!==w*h*3)
      throw bad('轮心参考图需要完整的 RGB 数据。');
    if(w<48||h<48||typeof v.vision_hub_version!=='function'||v.vision_hub_version()!==1)return [];
    const r=new Float32Array(invoke([rgb],44,14,w,h).slice().buffer);
    if(!Number.isInteger(r[0])||r[0]<0||r[0]>2||!r.every(Number.isFinite))
      throw bad('无法核对轮心定位结果。');
    const axes=[];
    for(let i=1;i<1+5*r[0];i+=5){
      const [x,y,rx,ry,score]=r.subarray(i,i+5);
      if(x<0||y<0||x>=w||y>=h||rx<11||ry<12||rx>w||ry>h||score<0.80||score>1)
        throw bad('轮心或轮圈尺寸超出画面。');
      axes.push({x,y,rx,ry,score});
    }
    return axes;
  }
  function anchors(a,b,w,h,xy){
    if(typeof v.vision_anchor_version!=='function'||v.vision_anchor_version()!==1)throw bad('物体匹配组件版本不符。');
    if(!valid(w,960)||!valid(h,960)||w<24||h<24||
       !Array.isArray(xy)||xy.length!==2||!xy.every(n=>Number.isFinite(n)&&n>=0&&n<=1)||
       ![a,b].every(x=>ArrayBuffer.isView(x)&&x.BYTES_PER_ELEMENT===1&&x.length===w*h*4))
      throw bad('匹配画面或锚点无效。');
    const result=invoke([a,b,Float32Array.from(xy)],48,12,w,h);
    const values=Array.from(new Float32Array(result.slice().buffer));
    if(!values.every(Number.isFinite)||!Number.isInteger(values[0])||values[0]<0||values[0]>5)
      throw bad('无法核对匹配结果。');
    return values;
  }
  function fields(a,b,c,w,h){
    const n=w*h;
    if(!valid(w,2048)||!valid(h,2048)||![a,b,c].every(x=>x.byteLength===n))throw bad('主体帧范围不符。');
    const t=invoke([a,b,c],n*3+24,2,w,h);
    const z=new DataView(t.buffer,t.byteOffset+n*3,24);
    return {mask:t.slice(0,n),dist:new Uint16Array(t.slice(n,n*3).buffer),
      coverage:z.getFloat64(0,true),cx:z.getFloat64(8,true),cy:z.getFloat64(16,true)};
  }
  // Selection is applied after inference, so identical PNGs can choose
  // different objects and the model cache never stores a user's selection.
  const canPick=typeof v.vision_pick_version==='function'&&v.vision_pick_version()===1;
  const canAutoFringe=typeof v.vision_auto_fringe==='function'&&v.vision_auto_fringe()===1;
  function selectSubject(map,w,h,point,prior,autoFringe){
    const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
    if(!canPick)fail('ROTO_PICK_UNAVAILABLE','当前图像组件不支持重选主体，请更新后重试。');
    if(!valid(w,2048)||!valid(h,2048)||!(map instanceof Float32Array)||map.length!==w*h)throw bad('主体分析尺寸不符。');
    let x=0,y=0,mode=0;
    const parts=[map],n=w*h;
    if(prior){
      if(!(prior.mask instanceof Uint8Array)||prior.mask.length!==n||prior.width!==w||prior.height!==h||
         !Number.isInteger(prior.dx)||!Number.isInteger(prior.dy)||Math.abs(prior.dx)>=w||Math.abs(prior.dy)>=h)
        throw bad('前一帧的主体尺寸或位移无效。');
      parts.push(prior.mask);mode=canAutoFringe&&autoFringe===true?3:2;x=w+prior.dx;y=h+prior.dy;
    }else if(point!=null){
      if(!Array.isArray(point)||point.length!==2||!point.every(t=>Number.isFinite(t)&&t>=0&&t<=1))
        fail('ROTO_PICK_COORDINATE','所选位置不在画面内，请点主体内部。');
      mode=1;x=Math.min(w-1,Math.floor(w*point[0]));y=Math.min(h-1,Math.floor(h*point[1]));
    }
    const data=invoke(parts,n+20,9,w,h,x,y,mode);
    const trailer=new DataView(data.buffer,data.byteOffset+n,20),u=i=>trailer.getUint32(4*i,true);
    const status=u(0),cx=u(3),cy=u(4);
    if(status===1)fail('ROTO_PICK_MISS','此处没有清晰主体，请点主体内部。已保留原遮罩。');
    if(status===2)fail('ROTO_PICK_LOST','有一帧无法跟上所选主体。请换一个位置或缩短过渡，已保留原遮罩。');
    if(status===3)fail('ROTO_PICK_AMBIGUOUS','多个主体靠得太近，无法可靠区分。请重新选择，已保留原遮罩。');
    if(status||cx>=w||cy>=h||u(2)>n)throw bad('主体结果无效。');
    return {mask:data.slice(0,n),width:w,height:h,instances:u(1),area:u(2),cx,cy,
      dx:prior?cx-prior.cx:0,dy:prior?cy-prior.cy:0};
  }
  function rankMap(rgb,w,h){
    if(!valid(w,2048)||!valid(h,2048)||rgb.byteLength!==3*w*h)throw bad('排序图尺寸不一致。');
    return invoke([rgb],rgb.byteLength,7,w,h).slice();
  }
  function forward(a,b,w,h){
    if(!valid(w,256)||!valid(h,256)||a.byteLength!==4*w*h||b.byteLength!==4*w*h)throw bad('运动分析帧尺寸不符。');
    return new Float32Array(invoke([a,b],12*w*h,3,w,h).slice().buffer);
  }
  function upsample(map,edge,w,h){
    if(!valid(w,2048)||!valid(h,2048)||!valid(edge,2048)||map.byteLength!==edge*edge*4)throw bad('深度分析尺寸不符。');
    return new Float32Array(invoke([map],w*h*4,4,w,h,edge).slice().buffer);
  }
  function depth(raw,prev,w,h){
    const n=w*h;
    if(!valid(w,2048)||!valid(h,2048)||raw.byteLength!==n*4||(prev&&prev.byteLength!==n*4))throw bad('深度序列尺寸不符。');
    const t=invoke(prev?[raw,prev]:[raw],n*6,5,w,h);
    return {plane:new Float32Array(t.slice(0,4*n).buffer),gray:new Uint16Array(t.slice(4*n).buffer)};
  }
  // One cache per model call. Reserve before inference, publish only a complete
  // plane. A failed inference invalidates the entire namespace.
  async function infer(png,w,h,compute){
    if(!valid(w,4096)||!valid(h,4096)||!png.byteLength)throw bad('模型输入尺寸异常。');
    const key=SHA(png);
    const status=invoke([key],4,6,w,h);
    const code=new DataView(status.buffer,status.byteOffset,4).getUint32(0,true);
    const i=code&65535;
    if(i>31)throw bad('模型缓存编号无效。');
    if(code&65536){
      const hit=slots[i];
      if(!hit||!hit.key.equals(key)||hit.w!==w||hit.h!==h)throw bad('模型输入已变更。');
      hits++;return hit.plane;
    }
    slots[i]=null;
    try{
      const plane=await compute();
      if(!(plane instanceof Float32Array)||plane.length!==w*h)throw bad('模型结果尺寸不符。');
      slots[i]={key,w,h,plane};misses++;return plane;
    }catch(error){reset();throw error;}
  }
  function stats(){return {sha,hits,inferences:misses,residentBytes:slots.reduce((s,e)=>s+(e?e.plane.byteLength:0),0),heap:v.memory.buffer.byteLength};}
  function reset(){slots=[];hits=0;misses=0;v.vision_reset();}
  return Object.freeze({sha,opaqueRows,resize,hub,anchors,fields,forward,depth,upsample,infer,rankMap,stats,reset,canPick,selectSubject});
}
module.exports={open};
