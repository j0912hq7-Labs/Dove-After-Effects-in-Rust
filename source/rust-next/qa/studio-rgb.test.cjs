'use strict';
// Entirely synthetic. Never connects to AE. Ticket tests use in-memory stat
// records and an in-memory PNG, so no project files or temp files are opened.
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const path=require('node:path'),vm=require('node:vm'),z=require('node:zlib');
const {crc,decode,sample,compare}=require('./studio-rgb-codec.cjs');
const {profile,match}=require('./studio-rgb-display.cjs');
const replay=require('./studio-rgb-replay.cjs').open();
const src=name=>fs.readFileSync(path.join(__dirname,'../Dove/js',name),'utf8');
const bridge=src('frame-view.js');
function chunk(type,data){
  const b=Buffer.alloc(data.length+12);
  b.writeUInt32BE(data.length); b.write(type,4,'ascii');data.copy(b,8);b.writeUInt32BE(crc(b,4,b.length-4),b.length-4);
  return b;
}
function chart(bits,alpha,filter,options={}){
  const w=384,h=192,c=options.rgb?3:4,unit=bits===8?1:2,step=c*unit,stride=w*step,max=unit===1?255:65535;
  const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);
  header[8]=unit*8;header[9]=c===4?6:2;
  const raw=Buffer.alloc((stride+1)*h),previous=Buffer.alloc(stride),row=Buffer.alloc(stride);
  for(let y=0;y<h;y++){
    const f=filter===-1?y%5:filter,start=y*(1+stride);raw[start]=f;
    for(let x=0;x<w;x++){
      const cover=alpha&&c===4?[0,.25,.5,1][(x+y)%4]:1;
      const values=[(x%127)/127,.36,1,cover];
      for(let ch=0;ch<c;ch++){
        const v=Math.round(max*values[ch]*(ch===3?1:cover/(bits===32?10:1)));
        if(unit===1)row[x*step+ch]=v;
        else row.writeUInt16BE(v,x*step+ch*2);
      }
    }
    for(let i=0;i<stride;i++){
      const left=i>=step?row[i-step]:0,up=previous[i],corner=i>=step?previous[i-step]:0;
      const estimate=left+up-corner;
      const err=[left,up,corner].map(v=>Math.abs(v-estimate));
      const p=[left,up,corner][err.indexOf(Math.min(...err))];
      const pred=[0,left,up,Math.floor((left+up)/2),p][f];
      raw[start+1+i]=(row[i]-pred)&255;
    }
    row.copy(previous);
  }
  const data=z.deflateSync(raw);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    ...(options.tagged?[chunk('sRGB',Buffer.from([0]))]:[]),
    chunk('IDAT',data.subarray(0,9)),chunk('IDAT',data.subarray(9)),chunk('IEND',Buffer.alloc(0))]);
}
test('8/16/32 straight display, all PNG filters, RGB and RGBA, exact alpha',async()=>{
  for(const bits of [8,16,32]){
    for(const [alpha,rgb] of [[false,false],[true,false],[false,true]]){
      const b=chart(bits,alpha,-1,{rgb}),got=await replay.display(b,profile(bits));
      const d=match(decode(b),decode(got.bytes),bits===32?10:1);
      a.equal(d.wrongAlpha,0);a.ok(d.worst<=.5+1e-6);
      a.equal(got.display.converted,bits===32||alpha);
      if(!alpha&&bits!==32)a.deepEqual(got.bytes,b);
    }
  }
});
test('a nonzero first row filter is correctly recognized as fully opaque',async()=>{
  for(const f of [1,2,3,4]){
    const b=chart(16,false,f);a.ok((await replay.display(b,profile(16))).bytes.equals(b));
  }
});
test('managed, unverified and mismatched profiles never produce a misleading preview',async()=>{
  const b=chart(32,true,0);
  for(const p of [null,profile(8),profile(32,{gain:1}),profile(32,{linear:true}),profile(32,{space:'Rec.709 Gamma 2.4'}),
    profile(32,{ocio:true}),profile(32,{engine:'OCIO'}),profile(32,{space:null})]){
    await a.rejects(replay.display(b,p),{code:'PREVIEW_COLOR'});
  }
  await a.rejects(replay.display(b,profile(32),profile(16)),{code:'PREVIEW_COLOR'});
  await a.rejects(replay.display(chart(16,true,0,{tagged:true}),profile(16)),{code:'PREVIEW_COLOR'});
  const unknown=await replay.display(b,profile(32,{platform:'Macintosh',ae:'unverified'}));
  a.match(unknown.display.note,/未校准/);
});
test('color probe and independent codec reject stale and damaged evidence',()=>{
  const stamp='0123456789ab',line=stamp+'|1,3,-.25,1';
  a.deepEqual(sample(stamp,[144],line,''),{grey:[1,3,-.25,1]});
  for(const bad of [line+'x',line.replace('3,','NaN,'),line.replace('3,',','),'x'+line])
    a.throws(()=>sample(stamp,[144],bad,''));
  a.throws(()=>sample(stamp,[144],line,'expression'));
  a.equal(compare({grey:[.1,.3,0,1]},{grey:[1,3,-.25,1]},10).negativeLoss,.25);
  const png=chart(8,false,0);png[44]^=32;
  a.throws(()=>decode(png),/CRC/);
});
function virtualReader(bytes){
  let inode=0,active=0,peak=0,decodes=0,delay=null;
  const names=new Map(),dirs=new Map(),events=[];
  function stat(file,directory=false){
    return {isDirectory:()=>directory,isFile:()=>!directory,isSymbolicLink:()=>false,nlink:1n,
      birthtimeNs:1n,mtimeNs:1n,ctimeNs:1n,size:BigInt(bytes.length),dev:2n,ino:BigInt(++inode)};
  }
  const get=file=>{const s=names.get(file)||dirs.get(file);if(!s)throw Error('unknown virtual file');return s;};
  const filesystem={promises:{
    mkdir:async file=>dirs.set(file,stat(file,true)),lstat:async file=>get(file),
    open:async(file,mode)=>{a.equal(mode,'r');return {stat:async()=>get(file),close:async()=>{},
      read:async(dst,off,len,pos)=>({bytesRead:bytes.copy(dst,off,pos,pos+len)})};}
  },lstatSync:get,readdirSync:dir=>Array.from(names.keys()).filter(f=>path.dirname(f)===dir),
  unlinkSync:file=>{events.push(file);a.ok(names.delete(file));},rmdirSync:file=>a.ok(dirs.delete(file))};
  const root=path.resolve(__dirname,'in-memory-only');
  const module={exports:{}};
  const zip={...z,inflate:(b,o,cb)=>{
    active++;decodes++;peak=Math.max(peak,active);
    const done=()=>z.inflate(b,o,(e,data)=>{active--;cb(e,data);});
    if(delay)delay(done);else setTimeout(done,3);
  }};
  vm.runInNewContext(bridge,{Buffer,module,require:k=>{
    if(k==='os')return {tmpdir:()=>root};
    if(k==='fs')return filesystem;
    if(k==='zlib')return zip;
    if(['path','crypto'].includes(k))return require(k);
    throw Error('unexpected dependency '+k);
  },setImmediate,setTimeout,clearTimeout});
  const api=module.exports;
  async function ticket(){
    const key=await api.reserve(),file=path.join(root,'DoveView-'+key.group,'peak-'+key.token+'.png');
    names.set(file,stat(file));return key.token;
  }
  return {api,ticket,events,stats:()=>({active,peak,decodes}),hold:f=>{delay=f;}};
}
test('concurrent originals drain serially, cancel during inflate never publishes, fresh request wins',async()=>{
  const t=virtualReader(chart(32,true,-1)),keys=await Promise.all([t.ticket(),t.ticket(),t.ticket()]);
  let fresh=true,resume;
  const entered=new Promise(resolve=>t.hold(done=>{resolve();resume=done;t.hold(null);}));
  const reads=keys.map((token,i)=>t.api.read(token,{profile:profile(32),current:()=>i!==0||fresh}));
  const settled=Promise.allSettled(reads);
  await entered;fresh=false;resume();
  const result=await settled;
  a.equal(result[0].reason.code,'CANCELLED');
  a.ok(result.slice(1).every(r=>r.status==='fulfilled'&&r.value.display.converted));
  a.equal(t.stats().peak,1);a.equal(t.stats().decodes,3);
  for(const key of keys)await t.api.release(key);
  t.api.close();a.equal(t.events.length,3);
});
test('a rejected profile drains its own file and never enters inflate',async()=>{
  const t=virtualReader(chart(16,false,0)),id=await t.ticket();
  await a.rejects(t.api.read(id,{profile:profile(16,{linear:true})}),{code:'PREVIEW_COLOR'});
  a.equal(t.stats().decodes,0);a.ok(await t.api.release(id));t.api.close();
  a.equal(t.events.length,1);
});

function proofHost(){
  const state={session:'host-v1',projectKey:'epoch-a',compId:15,frameDuration:1/30,
    frameCount:60,revision:9,bound:{compId:15,targetId:29,uid:'instance-1'},displayProfile:profile(32)};
  const q={id:'next',session:state.session,projectKey:state.projectKey,revision:9,uid:'instance-1',compId:15,targetId:29,frame:18};
  const w={DoveStudioState:()=>({...state}),DoveTransport:{root:()=>'/demo'},
    DoveRust:{call:async()=>({frames:[17,18],grid:[17,18],exact:true,factor:[1,1]})},
    addEventListener(){},cep_node:{require:key=>{a.equal(key,'/demo/js/frame-view.js');return api;}}};
  const req={compId:15,atCti:true,expect:{time:.6},frames:12};
  const meta={width:384,height:192,bpc:32,factor:[1,1],displayProfile:state.displayProfile};
  const instance={compId:15,targetId:29,instanceUid:'instance-1'};
  const records={created:[],released:[],read:[]};
  let defer=null;
  const api={checkProfile:require('../Dove/js/frame-view.js').checkProfile,
    reserve:async()=>{const token=String(records.created.length+1);records.created.push(token);return {token,group:'unit'};},
    read:async(token,options)=>{
      records.read.push(token);
      if(defer)await defer();
      api.checkProfile(options.profile,options.expected);
      if(!options.current())throw Object.assign(Error('stale'),{code:'CANCELLED'});
      return {src:'data:image/png;base64,'+token,w:384,h:192,display:{label:'32 位 · SDR 预览'}};
    },
    release:async token=>records.released.push(token)};
  w.parent=w;
  vm.runInNewContext(src('real-proof.js'),{window:w});
  w.DoveRawView.init({signature:()=>q.uid,matches:()=>true,request:async(op,p)=>{
    if(op==='beforeFrames')return {compId:15,projectKey:'epoch-a',displayProfile:profile(32),count:p.frames.length};
    a.equal(op,'previewPeak');
    return {frame:p.requestedFrame,token:p.token,group:p.group,displayProfile:profile(32),targetId:p.targetId,compId:p.compId};
  }});
  return {state,q,raw:w.DoveRawView,proof:w.DoveProofSource,req,meta,instance,records,hold:f=>{defer=f;}};
}
test('an original is scoped by the session, document, layer, comp and display profile',async()=>{
  const {state,q,raw,proof,req,meta,instance,records}=proofHost();
  const batch=await raw.capture(req,meta,()=>false);
  a.equal(batch.files.length,2);a.deepEqual(records.created,records.released);
  raw.keep(instance,batch);const before={...q,original:true};
  a.match((await proof.read(before)).display.label,/SDR/);
  // A request queued before reopening a project cannot reuse either kind
  // of picture, even if IDs, revision and session happen to match.
  for(const projectKey of ['epoch-old',undefined])for(const original of [true,false]){
    await a.rejects(proof.read({...q,projectKey,original}),{code:'CANCELLED'});
    a.equal(records.created.length,2);a.equal(raw.state().pending,0);
  }
  for(const key of ['session','projectKey','compId','displayProfile']){
    const saved=state[key];state[key]=key==='displayProfile'?profile(16):'changed';
    await a.rejects(proof.read(before));state[key]=saved;
  }
  for(const key of ['uid','targetId']){
    const saved=state.bound[key];state.bound[key]='different';
    await a.rejects(proof.read(before));state.bound[key]=saved;
  }
  await a.rejects(proof.read({...before,frame:21}),/峰值/);
  a.equal(records.created.length,2);
  raw.clear();a.equal(raw.state().bytes,0);a.equal(raw.state().pending,0);
  await a.rejects(proof.read(before),/会话/);
  state.displayProfile=profile(32,{space:'sRGB'});
  const skipped=await raw.capture(req,{...meta,displayProfile:state.displayProfile},()=>false);
  a.equal(skipped,null);a.equal(records.created.length,2);
});
test('a delayed proof times out of scope when cancelled, edited or color settings change',async()=>{
  for(const change of ['cancel','revision','profile']){
    const t=proofHost();
    let resume,started;
    const pending=new Promise(resolve=>{started=resolve;});
    t.hold(()=>new Promise(resolve=>{resume=resolve;started();}));
    const proof=t.proof.read(t.q);await pending;
    if(change==='cancel')t.proof.cancel(t.q.id);
    if(change==='revision')t.state.revision++;
    if(change==='profile')t.state.displayProfile=profile(8);
    resume();await a.rejects(proof,{code:'CANCELLED'});
    a.deepEqual(t.records.created,t.records.released);a.equal(t.raw.state().pending,0);
  }
});
