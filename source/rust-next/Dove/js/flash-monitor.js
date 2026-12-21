/* The monitor never becomes a "confirmed" proof. It owns a disposable
   canvas. Holding, seeking, copying or replaying an AE frame only use the
   separate confirmed image. */
(function(w,doc){
 'use strict';
 if(!w.cep_node||w.parent!==w||!w.requestAnimationFrame)return;
 var current=null,epoch=0,drawn=0,declined=0,reason="";
 function node(id){return doc.getElementById(id);}
 function owner(s){
  var b=s&&s.bound;
  return b&&b.targetId&&b.uid&&b.compId===s.compId&&b.preset==='flash'&&b.active===true&&!b.roto&&
    b.engine==='live'&&b.picture==='stills'&&b.dataState==='none'&&b.scope&&b.scope.mode==='full'&&b.cue&&
    !s.locked&&!s.uncertain&&s.session&&s.projectKey?
    JSON.stringify([s.session,s.projectKey,s.compId,b.targetId,b.uid,b.sig,b.window,b.cue.peak,s.frame,s.displayProfile]):'';
 }
 function display(s){
  var p=s.displayProfile;
  return !!(p&&p.source==='saveFrameToPng'&&p.bpc===8&&p.gain===1&&p.space==='None'&&p.linear===false&&p.blendGamma===false&&p.ocio===false);
 }
 function opaque(d){return d&&!d.clipped&&!d.partialAlpha&&!d.converted&&d.profileKey;}
 function sameParams(a,b,except){
  if(!a||!b)return false;
  var keys=Object.keys(a);
  return keys.length===Object.keys(b).length && keys.every(function(k){
    return k===except||a[k]===b[k]||JSON.stringify(a[k])===JSON.stringify(b[k]);
  });
 }
 function matches(c,s){
  return c===current&&c.epoch===epoch&&!doc.hidden&&!doc.body.classList.contains('module-open')&&
   node('page-adjust').classList.contains('is-active')&&c.key===owner(s)&&s.revision===c.revision&&
   c.img&&c.img.src===c.proof&&!c.img.hidden&&c.img.complete&&!c.img.classList.contains('enlarged')&&
   node('proofNav').dataset.frame===String(c.frame);
 }
 function aligned(c){
  if(!c.canvas.getBoundingClientRect||!c.img.getBoundingClientRect)return true;
  var cv=c.canvas.getBoundingClientRect(),im=c.img.getBoundingClientRect();
  return !!(cv.width&&cv.height&&Math.abs(cv.left-im.left)<=1&&Math.abs(cv.top-im.top)<=1&&
    Math.abs(cv.width-im.width)<=1&&Math.abs(cv.height-im.height)<=1&&
    w.getComputedStyle(c.canvas).visibility==='visible');
 }
 function stopRetaining(c){
  if(c.check&&w.cancelAnimationFrame)w.cancelAnimationFrame(c.check);
  if(c.expiry)w.clearTimeout(c.expiry);
  c.check=0;c.expiry=0;c.retained=false;
 }
 // Do not switch back to the full-strength AE frame between paints.
 // Only this gesture can keep its previous pixels. They retain their
 // original value/revision and never count as a fresh result or proof.
 function retain(c){
  if(!c.box||c.box.hidden||!c.displayed||c.displayed>=c.revision)return;
  c.box.dataset.pending=String(c.revision);
  var button=node('viewPeak');
  if(button)button.textContent='上一快览 · 更新中';
  if(c.retained)return; // additional input never extends the grace period
  c.retained=true;
  c.box.className='studio-overlay flash-retained';
  c.badge.textContent='上一快览';
  var until=Date.now()+80;
  c.expiry=w.setTimeout(function(){
   if(c===current&&c.retained)hide(c);
  },80);
  c.check=w.requestAnimationFrame(function check(){
   if(c!==current||!c.retained)return;
   c.check=0;
   try{
    var s=w.DoveStudioState();
    if(!s.editing||s.busy||!matches(c,s)||!c.box||c.box.parentElement!==c.img.parentElement||
       c.canvas.parentElement!==c.box||!aligned(c)){reset();return;}
    if(Date.now()>=until){hide(c);return;}
    c.check=w.requestAnimationFrame(check);
   }catch(e){if(c===current)reset();}
  });
 }
 function hide(c){
  if(c.retained){
   var button=node('viewPeak');
   if(button&&button.textContent==='上一快览 · 更新中')button.textContent='上次实帧 · 等待中';
  }
  stopRetaining(c);
  if(c.hold)w.clearTimeout(c.hold);
  c.hold=0;
  if(c.box){c.box.hidden=true;c.box.remove();c.box=null;}
 }
 function reset(){
  var c=current;current=null;epoch++;
  if(c)hide(c);
  if(c&&c.pipe)c.pipe.clear();
 }
 function eligible(frame,s,p){
  return frame.active&&frame.peak===frame.frame&&frame.peak===s.bound.cue.peak&&s.bound.sig&&
   !s.busy&&!s.editing&&display(s)&&p&&p.shakeOn===0&&p.glow===0&&p.leak===0&&p.lensCA===0&&
   p.edgeGlow===0&&p.blur===0&&p.sliceShift===0&&p.wriggle===0&&p.rgb===0&&p.flow===0;
 }
 function prime(frame,picture,params){
  reset();
  var s=w.DoveStudioState(),img=node('peakFrame'),key=owner(s);
  if(!key||!eligible(frame,s,params)||!opaque(picture.display)||picture.w*picture.h>262144||picture.w<16||picture.h<16)return;
  var next=current={epoch:epoch,key:key,revision:s.revision,img:img,proof:picture.src,frame:frame.frame,
    w:picture.w,h:picture.h,params:JSON.parse(JSON.stringify(params)),ready:false};
  if(!matches(next,s)){reset();return;}
  var request={id:'flash-monitor-'+epoch,frame:frame.frame,original:true,revision:s.revision,
     session:s.session,projectKey:s.projectKey,compId:s.compId,uid:s.bound.uid,targetId:s.bound.targetId};
  reason='';
  var detail=w.DoveRust.details();
  if(!detail||!detail.alive||!detail.sha){reset();return;}
  var pipe=next.pipe=w.DoveRust.monitor();
  if(!pipe||pipe.digest!==detail.sha){reset();return;}
  w.DoveProofSource.read(request).then(function(original){
    var live=w.DoveStudioState();
    if(next!==current)return;
    if(!matches(next,live)||live.busy||live.editing||original.width!==next.w||original.height!==next.h||
       opaque(original.display)!==opaque(picture.display)||original.uid!==request.uid||original.revision!==next.revision||
       original.targetId!==request.targetId||original.frame!==frame.frame||original.id!==request.id||
       original.session!==s.session||original.projectKey!==s.projectKey||original.compId!==s.compId||
       pipe.digest!==w.DoveRust.details().sha)throw Error('stale');
    return pipe.attach(next.w,next.h,original.src,picture.src,next.params);
  }).then(function(ok){
    if(next!==current)return;
    var live=w.DoveStudioState();
    if(!ok)throw Error('ineligible');
    if(!matches(next,live)||live.busy||live.editing){reset();return;}
    next.ready=true;
  }).catch(function(e){if(next===current){declined++;reason=/^(stale|ineligible)$/.test(e.message)?e.message:'unavailable';reset();}});
 }
 function paint(c){
  var s=w.DoveStudioState(),v=c.value;
  if(!matches(c,s)||!s.editing||s.busy||!v){if(c===current)reset();return;}
  if(!c.canvas){
   var canvas=doc.createElement('canvas');canvas.width=c.w;canvas.height=c.h;
   c.ctx=canvas.getContext('2d',{alpha:false});c.data=c.ctx.createImageData(c.w,c.h);c.canvas=canvas;
  }
  var rev=c.revision;
  return c.pipe.paint(c.data.data,v[0],v[1],v[2]).then(function(ok){
   if(c!==current||c.revision!==rev)return;
   var live=w.DoveStudioState();
   if(!matches(c,live)||!live.editing||live.busy){reset();return;}
   if(!ok){hide(c);declined++;reason='unsupported';return;}
   present(c);
  });
 }
 function present(c){
  c.ctx.putImageData(c.data,0,0);
  if(!c.box){
   var box=doc.createElement('div'),badge=doc.createElement('span');
   box.className='studio-overlay flash-monitor';box.setAttribute('aria-hidden','true');
   badge.textContent='快速预览';box.appendChild(c.canvas);box.appendChild(badge);
   c.img.parentElement.appendChild(box);c.box=box;c.badge=badge;
  }
  if(c.retained){
   stopRetaining(c);
   c.box.className='studio-overlay flash-monitor';
   c.badge.textContent='快速预览';
   delete c.box.dataset.pending;
  }
  c.displayed=c.revision;
  c.box.dataset.revision=String(c.revision);c.box.dataset.parameter=c.field;
  c.box.dataset.value=String(c.requested);
  c.box.hidden=false;
  // A legacy dock stylesheet can hide proof canvases. Never cover the
  // confirmed AE picture unless the estimate occupies that exact viewport.
  if(!aligned(c)){hide(c);declined++;reason='layout';return;}
  drawn++;
  var button=node('viewPeak');
  button.textContent='快览 · '+c.frame;
  button.title='使用同帧原片与已确认的实帧估算。松开后由 AE 核对。';
 }
 function change(field,params){
  var c=current,s=w.DoveStudioState();
  if(!c||!c.ready||c.hold||!s.editing||s.busy||s.revision!==c.revision+1||
       !/^(master|flash|bloom)$/.test(field)||(c.field&&c.field!==field)||!sameParams(c.params,params,field)){
    reset();return;
  }
  c.field=field;c.revision=s.revision;
  if(!matches(c,s)){reset();return;}
  c.requested=params[field];c.value=[params.master,params.flash,params.bloom];
  retain(c);
  schedule(c);
 }
 function schedule(c){
  if(c.waiting||c!==current)return;
  c.waiting=true;
  var sent;
  // A single pending drawing and a replaceable latest value. The reply must
  // still refer to the visible AE proof and the exact edit when presented.
  Promise.resolve().then(function(){
    if(c!==current)return;
    sent=c.revision;return paint(c);
  }).then(function(){
    c.waiting=false;
    if(c===current&&c.revision!==sent)schedule(c);
  }).catch(function(){if(c===current){declined++;reason='worker';reset();}});
 }
 function release(){
  var c=current;
  if(!c||!c.ready||!c.box||c.box.hidden||c.displayed!==c.revision||!matches(c,w.DoveStudioState())){reset();return;}
  c.badge.textContent='AE 核对中';
  c.hold=w.setTimeout(function(){
   if(c===current){reset();var b=node('viewPeak');if(b)b.textContent='上次实帧 · 等待中';}
  },1600);
 }
 function safe(fn){return function(){try{return fn.apply(null,arguments);}catch(e){reset();}};}
 w.DoveFlashMonitor=Object.freeze({prime:safe(prime),clear:safe(reset),change:safe(change),release:safe(release),
  info:function(){return {ready:!!(current&&current.ready),frame:current&&current.frame,drawn:drawn,
    visible:!!(current&&current.box&&!current.box.hidden&&!current.retained&&current.displayed===current.revision),
    retained:!!(current&&current.retained&&current.box&&!current.box.hidden),
    displayed:current&&current.box?current.displayed:null,declined:declined,reason:reason};}});
 w.addEventListener('pagehide',reset);
 w.addEventListener('blur',function(){if(current&&current.retained)reset();});
 doc.addEventListener('visibilitychange',function(){if(doc.hidden)reset();});
})(window,document);
