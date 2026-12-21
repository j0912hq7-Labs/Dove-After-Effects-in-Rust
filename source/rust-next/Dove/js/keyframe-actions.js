/* All keyframe actions share the original editor's busy state, selection
   snapshot and receipt handling. The clipboard holds only numeric progress. */
(function(w){
  'use strict';
  function mount(o){
    var C=w.DoveCurve,store='dove.keyframes.clip.v1',clip=null,summary,bar,footer,caption,copy,paste,reverse,bake,restore;
    var errors={
      COPY_ONE:'请只选一个有动画的源属性，再读取并复制。',
      COPY_SPAN:'请选择原曲线的完整区间，也可以只选属性后复制已有的德芙曲线。',
      COPY_HOLD:'这段包含保持关键帧，不能用连续曲线准确复制。',
      BAKED_PROPERTY:'该属性已烘焙。先还原烘焙，再改动它的曲线。',
      BAKE_TYPE:'形状和文字可用表达式保留原生插值，不做数值烘焙。',
      BAKE_UNAVAILABLE:'该属性不能安全地写回原生关键帧。',
      BAKE_SPANS:'请选择当前属性中所有由德芙曲线驱动的区间。其他区间不能丢失。',
      ROVING_KEY:'保留游移关键帧，避免相邻帧时间被影响。',
      BAKE_EDITED:'已保留手改内容。烘焙键、恢复记录或所属属性已有变化。',
      DISABLED_DOVE:'已保留手动关闭的德芙表达式。需要时在 AE 中重新启用。',
      BAKE_PLAN:'所选关键帧与帧率已变化，请重新读取后再试。',
      BAKE_INTERPOLATION:'无法完整读取原生缓动，已保留原键。',
      BAKE_VALUE:'关键帧值不适合数值烘焙，已保留原键。',
      BAKE_RECORD:'AE 没有完整保存还原记录。',
      NOT_BAKED:'该属性没有可还原的德芙烘焙。',
      BAKE_TRANSACTION:'AE 未能完成写入，本次修改已回退。请检查所选属性。'
    };
    Object.keys(errors).forEach(function(k){o.messages[k]=errors[k];});
    try{var saved=JSON.parse(w.localStorage.getItem(store)||'null');if(saved)clip=C.clean(saved);}catch(ignore){}
    function chip(id,title,description,container,work){
      var b=o.el('button','chip-btn',title);b.type='button';b.id='kf-'+id;b.title=description;
      b.addEventListener('click',function(){if(!b.disabled)o.run(work);});
      container.appendChild(b);return b;
    }
    function plan(input){
      if(!w.DoveRust||typeof w.DoveRust.keyframes!=='function')throw Error('当前版本的曲线引擎未就绪，请重新连接。');
      return w.DoveRust.keyframes(input);
    }
    function args(data){
      var s=o.inspection();
      if(!s)throw Error('请先读取 AE 选择。');
      return Object.assign({compId:s.compId,selectionToken:s.selectionToken,expect:{projectKey:s.projectKey}},data||{});
    }
    function refresh(text){
      o.say(text);
      return o.request('keyframeInspect').then(o.showInspection,function(err){
        o.showInspection(null);o.say(text+' 需要重新读取 AE 选择。');
      });
    }
    function infoText(data){
      return o.describe([].concat(data.skipped||[],data.conflicts||[],data.warnings||[]));
    }
    function targets(){
      var i=o.inspection();return i&&i.targets||[];
    }
    function bakeTargets(){
      return targets().filter(function(t){return !!t.bake;}).map(function(t){return t.bake;});
    }
    bar=o.el('div','kf-tools');bar.setAttribute('role','group');bar.setAttribute('aria-label','曲线传递');
    o.panel.insertBefore(bar,o.presets.nextSibling);
    copy=chip('copy','复制缓动','读取一个源属性的德芙曲线，或采样第一段原生进度',bar,function(){
      return o.request('keyframeCopy',args()).then(function(data){
        return plan({action:'copy',curve:data.curve,samples:data.samples}).then(function(v){
          clip=C.clean(v.curve);o.setCurve(clip);
          try{w.localStorage.setItem(store,JSON.stringify(clip));}catch(ignore){}
          o.say((data.source==='dove'?'已复制德芙曲线。':'已按 65 个采样点复制首段原生进度。')+'选好目标属性后重新读取，即可粘贴。');
        });
      });
    });
    paste=chip('paste','粘贴并应用','把复制的进度作为可移除的德芙曲线应用到所选连续区间',bar,function(){
      var request=args({boundaryPolicy:o.boundary.value});
      return plan({action:'clean',curve:clip}).then(function(v){
        request.curve=C.clean(v.curve);
        return o.request('keyframeApply',request).then(function(data){
          o.setCurve(request.curve);
          return refresh('已粘贴到 '+data.applied.length+' 项属性，保留原生关键帧。'+infoText(data));
        });
      });
    });
    reverse=chip('reverse','反向曲线','在编辑器内对调缓入和缓出，原生键值与时间保持不动',bar,function(){
      var curve=o.curve();
      var work=o.preview?Promise.resolve({curve:curve.slice().reverse().map(function(v){return [1-v[0],1-v[1]];})}):plan({action:'reverse',curve:curve});
      return work.then(function(data){o.setCurve(C.clean(data.curve));o.say('已在编辑器中反向。点“应用到所选关键帧”后生效。');});
    });
    footer=o.el('section','kf-baking');
    var heading=o.el('div','kf-bake-label');
    heading.appendChild(o.el('strong','','原生关键帧'));
    summary=o.el('span','kf-bake-summary');heading.appendChild(summary);footer.appendChild(heading);
    var row=o.el('div','kf-bake-buttons');footer.appendChild(row);
    bake=chip('bake','逐帧烘焙','将所选连续区间写成 AE 原生关键帧，保留区间内的非整帧时间',row,function(){
      var request=args({curve:o.curve(),boundaryPolicy:o.boundary.value});
      return plan({action:'bake',dt:o.inspection().frameDuration,curve:request.curve,lanes:bakeTargets()}).then(function(sheet){
        request.plan=sheet;
        return o.request('keyframeBake',request);
      }).then(function(data){
        return refresh('已烘焙 '+data.baked.length+' 项属性，共 '+data.samples+' 个采样点。'+infoText(data));
      });
    });
    restore=chip('restore','还原烘焙','还原已选属性的键值、时间、标签、缓动和原有德芙表达式。手改后自动保留现场',row,function(){
      return o.request('keyframeRestore',args()).then(function(data){
        return refresh('已还原 '+data.restored.length+' 项属性的原生关键帧。'+infoText(data));
      });
    });
    caption=o.el('p','note kf-bake-hint');footer.appendChild(caption);o.panel.insertBefore(footer,o.feedback);
    function sync(){
      var t=targets(),busy=o.busy(),native=!o.preview&&w.DoveRust&&typeof w.DoveRust.keyframes==='function';
      var available=t.filter(function(x){return !x.baked&&x.segments&&x.segments.length;}).length;
      var owned=t.filter(function(x){return x.baked;}).length;
      var eligible=bakeTargets().length,copyable=t.filter(function(x){return x.copyable;}).length;
      copy.disabled=busy||!native||copyable!==1;
      paste.disabled=busy||!native||!clip||!available;
      reverse.disabled=busy||(!o.preview&&!native);
      bake.disabled=busy||!native||!eligible;
      restore.disabled=busy||!native||!owned;
      summary.textContent=o.inspection()?'可烘焙 '+eligible+' · 已烘焙 '+owned:'';
      var hints=[];
      t.forEach(function(x){var reason=errors[x.bakeReason];if(reason&&hints.indexOf(reason)<0)hints.push(reason);});
      caption.textContent=!native?'连接 AE 后可复制原生缓动、烘焙和还原。':
        (hints.length?hints.join(' '):owned&&!eligible?'恢复记录保存在同一属性的已禁用表达式里。修改过的关键帧会保留。':
         '已有德芙曲线按 AE 实际值烘焙，其余按上方曲线。还原记录随工程保存，手改后不覆盖。');
      return {copyable:copyable,clipboard:!!clip,eligible:eligible,baked:owned};
    }
    return {sync:sync};
  }
  w.DoveKeyframeActions={mount:mount};
})(window);
