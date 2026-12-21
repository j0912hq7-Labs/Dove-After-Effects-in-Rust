/* Dove 2.7.4FIX — selected AE property curves, shared by all three workspaces. */
(function (w) {
  'use strict';
  function init() {
    var page=document.getElementById('page-curves');if(!page)return;
    var C=w.DoveCurve,V=w.DoveCurveView,preview=/[?&]preview=1(?:&|$)/.test(location.search);
    var curve=[[0,0],[0.25,0.12],[0.75,0.88],[1,1]],selected=-1,inspection=null,busy=false,aeMode=false,extra=null;
    try{var saved=JSON.parse(localStorage.getItem('dove.keyframe.curve.v1')||'null');if(saved)curve=C.clean(saved);}catch(ignore){}
    function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
    var legacy=el('div','dove-curve-legacy');while(page.firstChild)legacy.appendChild(page.firstChild);
    var tabs=el('div','seg kf-target'),own=el('button','is-active','德芙图层'),ae=el('button','','AE 关键帧');tabs.appendChild(own);tabs.appendChild(ae);page.appendChild(tabs);page.appendChild(legacy);
    var panel=el('section','kf-panel');panel.hidden=true;page.appendChild(panel);
    panel.appendChild(el('p','note','在 AE 中选中属性和至少两个相邻关键帧。原关键帧保留，曲线通过可移除的表达式驱动。'));
    var actions=el('div','kf-actions'),inspect=el('button','go','读取所选关键帧');actions.appendChild(inspect);panel.appendChild(actions);
    var result=el('div','kf-result','尚未读取 AE 选择。');result.setAttribute('role','status');panel.appendChild(result);
    var cv=el('canvas','kf-canvas');cv.id='kfCanvas';cv.tabIndex=0;cv.setAttribute('aria-label','关键帧进度曲线，可拖动至零轴下方');panel.appendChild(cv);
    var nums=el('div','kf-numbers'),x=el('input'),y=el('input');x.type=y.type='number';x.step=y.step='1';x.min='0';x.max='100';y.min='-1000';y.max='1000';x.setAttribute('aria-label','关键点时间百分比');y.setAttribute('aria-label','关键点进度百分比');
    nums.appendChild(el('label','','时间 %'));nums.appendChild(x);nums.appendChild(el('label','','进度 %'));nums.appendChild(y);panel.appendChild(nums);
    var presets=el('div','kf-presets');panel.appendChild(presets);
    [['匀速',[[0,0],[1,1]]],['柔和',[[0,0],[0.25,0.12],[0.75,0.88],[1,1]]],['折返',[[0,0],[0.3,0.7],[0.65,0.25],[1,1]]],['负向回弹',[[0,0],[0.25,-0.2],[0.5,0.8],[0.75,0.4],[1,1]]]].forEach(function(p){var b=el('button','chip-btn',p[0]);b.addEventListener('click',function(){curve=C.clean(p[1]);selected=-1;save();draw();});presets.appendChild(b);});
    var del=el('button','chip-btn','删除选中点');del.addEventListener('click',removePoint);presets.appendChild(del);
    panel.appendChild(el('p','note','横轴是时间，纵轴是进度。下降段让动画回走；用于时间重映射时可倒放。形状和文字保留其原有插值，不做数值外推。'));
    var boundaryRow=el('label','kf-boundary','素材时间越界 '),boundary=el('select');[['hold','停在有效首尾帧'],['reject','拒绝越界应用']].forEach(function(p){var o=el('option','',p[1]);o.value=p[0];boundary.appendChild(o);});boundaryRow.appendChild(boundary);panel.appendChild(boundaryRow);
    var apply=el('button','go','应用到所选关键帧'),remove=el('button','chip-btn','移除德芙曲线'),foot=el('div','kf-actions');foot.appendChild(apply);foot.appendChild(remove);panel.appendChild(foot);
    var feedback=el('p','note kf-feedback','');feedback.setAttribute('role','status');panel.appendChild(feedback);
    var messages={NO_COMP:'请先打开合成，再选中属性关键帧。',PROPERTY_GROUP:'请选择具体属性；不会自动展开整个图层或属性组。',ISOLATED_KEY:'孤立关键帧未处理，请选择同一属性上至少两个相邻关键帧。',LOCKED_LAYER:'所选图层已锁定。',UNSUPPORTED_TYPE:'此属性类型不能用曲线驱动（如标记或插件自定义值）。',SEPARATED_LEADER:'位置已分离维度，请选择对应的 X、Y 或 Z 属性。',READ_ONLY:'此属性不支持表达式，未修改。',EXISTING_EXPRESSION:'保留已有的其他表达式，包括已禁用的表达式。',OWNERSHIP_CONFLICT:'德芙表达式已被手动改动或移动，已保留。',NO_SELECTED_KEYS:'请选择此属性上至少两个相邻关键帧。',STALE_SELECTION:'AE 的合成、选择或关键帧内容已变化，请重新读取。',SOURCE_TIME_DOMAIN:'无法确认素材可用时间范围，未应用。',SOURCE_TIME_OUT_OF_BOUNDS:'曲线可能超出素材有效帧范围，已按你的选择拒绝应用。',SOURCE_TIME_CLIPPED:'超出素材范围的时间已停在有效首尾帧，可能出现停顿。',TYPED_ENDPOINT_HOLD:'形状和文字按原插值回走，超出 0–100% 时停在端点。',SOURCE_TIME_GUARD:'时间重映射受素材有效帧范围限制。',NATIVE_VALUE_BOUNDS:'此属性仍遵守 AE 的原生数值范围。',TOO_MANY_SEGMENTS:'此属性累计超过 64 段，请先移除其德芙曲线再应用。',NOT_OWNED:'此属性没有可移除的德芙关键帧曲线。'};
    messages.NO_PROPERTIES='请在 AE 中选中具体属性和关键帧，仅选中图层不会处理整层动画。';
    messages.PROPERTY_UNREADABLE='无法读取所选属性，请检查图层和属性状态后重新读取。';
    messages.PROPERTY_IDENTITY='无法识别所选属性所属图层，请重新选择。';
    messages.NO_CODEC=messages.NO_CURVE_MODEL='德芙曲线引擎未完整加载，请重新打开面板。';
    messages.SOURCE_TIME_VALUE='时间重映射中存在非数值关键帧，未应用。';
    messages.SOURCE_TIME_INTERPOLATION='无法确认时间重映射的插值范围，未应用。';
    messages.EXPRESSION_VALIDATION='AE 表达式检查未通过，请检查所选属性。';
    messages.EXPRESSION_WRITE='AE 未保存表达式修改，请检查属性是否可编辑。';
    messages.BOUNDARY_POLICY='请选择素材时间越界时停在首尾帧，或拒绝应用。';
    messages.KEY_TIME_RANGE='所选关键帧时间范围无效，请重新读取。';
    function message(item){if(item.unknownOutcome)return 'AE 尚未确认操作结果，请核对时间线并重新连接，不要重复执行。';if(item.code==='KEYFRAME_TRANSACTION_FAILED')return item.unknownOutcome?'应用失败且未能完全恢复，请检查 AE 并撤销这次操作。':'应用失败，已恢复本次修改的表达式。';return messages[item.code]||item.reason||item.message||item.code||String(item);}
    function request(action,payload){
      payload=payload||{};
      if(!preview&&action!=='keyframeInspect'){
        var state=w.DoveStudioState&&w.DoveStudioState();
        if((state&&(state.locked||state.uncertain||state.busy||state.editing))||(w.DoveTransport.unsettled&&w.DoveTransport.unsettled().length))
          return Promise.reject(Error('请先结束正在进行的调节，核对 AE 中未完成的操作。'));
        if(inspection&&inspection.projectKey&&!payload.expect)payload.expect={projectKey:inspection.projectKey};
      }
      return (preview?w.DoveDemoHost:w.DoveTransport).request(action,payload);
    }
    function save(){try{localStorage.setItem('dove.keyframe.curve.v1',JSON.stringify(curve));}catch(ignore){}}
    function controls(){
      var t=inspection&&inspection.targets||[];
      panel.setAttribute('aria-busy',busy?'true':'false');
      x.disabled=y.disabled=busy||selected<=0||selected>=curve.length-1;del.disabled=x.disabled;
      if(selected>0&&selected<curve.length-1){x.value=Math.round(curve[selected][0]*1000)/10;y.value=Math.round(curve[selected][1]*1000)/10;}
      else{x.value='';y.value='';}
      apply.disabled=busy||!t.some(function(a){return !a.baked&&a.segments&&a.segments.length;});
      remove.disabled=busy||!t.some(function(a){return a.owned;});
      boundary.disabled=inspect.disabled=busy;
      Array.prototype.forEach.call(presets.querySelectorAll('button'),function(b){if(b!==del)b.disabled=busy;});
      if(extra)extra.sync();
    }
    function draw(){var W=cv.clientWidth,H=cv.clientHeight;if(W&&H){var dpr=w.devicePixelRatio||1;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);var g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);V.draw(g,W,H,curve,{grid:true,points:true,selected:selected,range:cv._doveDragRange});}controls();}
    function put(i,p){if(i<=0||i>=curve.length-1)return;curve[i]=[Math.max(curve[i-1][0]+0.001,Math.min(curve[i+1][0]-0.001,p[0])),Math.max(C.minY,Math.min(C.maxY,p[1]))];save();draw();}
    function removePoint(){if(selected>0&&selected<curve.length-1){curve.splice(selected,1);selected=-1;save();draw();}}
    x.addEventListener('change',function(){if(curve[selected]&&isFinite(Number(x.value)))put(selected,[Number(x.value)/100,curve[selected][1]]);});y.addEventListener('change',function(){if(curve[selected]&&isFinite(Number(y.value)))put(selected,[curve[selected][0],Number(y.value)/100]);});
    cv.addEventListener('mousedown',function(e){if(e.button!==0)return;e.preventDefault();cv.focus();V.freeze(cv,curve);var hit=V.hit(e,cv,curve),p=V.fromEvent(e,cv,curve);if(hit<0){if(p[0]<=.001||p[0]>=.999||curve.length>=C.MAX_POINTS){V.release(cv);return;}var at=1;while(at<curve.length&&curve[at][0]<p[0])at++;if(p[0]-curve[at-1][0]<.002||curve[at][0]-p[0]<.002){V.release(cv);return;}curve.splice(at,0,p);hit=at;}selected=hit;put(selected,p);function move(ev){put(selected,V.fromEvent(ev,cv,curve));}function up(){document.removeEventListener('mousemove',move);document.removeEventListener('mouseup',up);V.release(cv);save();draw();}document.addEventListener('mousemove',move);document.addEventListener('mouseup',up);});
    cv.addEventListener('keydown',function(e){if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();e.stopPropagation();removePoint();}});
    function mode(on){aeMode=on;legacy.hidden=on;panel.hidden=!on;ae.classList.toggle('is-active',on);own.classList.toggle('is-active',!on);draw();if(!on)w.dispatchEvent(new Event('resize'));}
    own.addEventListener('click',function(){mode(false);});ae.addEventListener('click',function(){mode(true);});
    function showInspection(data){inspection=data;if(!data){result.textContent="请重新读取 AE 选择。";controls();return;}var lines=(data.targets||[]).map(function(t){return (t.layerName||'图层')+' · '+t.propertyName+'（'+t.keyCount+' 键）'+(t.baked?' · 已烘焙':t.owned?' · 德芙曲线':'');});var skipped=(data.skipped||[]).map(function(t){return '未处理：'+(t.propertyName||t.layerName||'')+' '+message(t);});result.textContent=[lines.length+' 项可用属性'].concat(lines,skipped).join('\n');controls();}
    function run(work){if(busy)return;busy=true;feedback.textContent='处理中…';controls();Promise.resolve().then(work).catch(function(e){feedback.textContent=message(e);if(e.code==='STALE_SELECTION'||e.code==='COMP_CHANGED'||e.code==='PROJECT_CHANGED'||e.unknownOutcome)showInspection(null);}).then(function(){busy=false;controls();});}
    inspect.addEventListener('click',function(){run(function(){return request('keyframeInspect').then(function(data){showInspection(data);feedback.textContent='已读取。更改 AE 的选择后，请重新读取。';});});});
    function describe(items){var seen=[];return (items||[]).map(function(it){var text=message(it);if(seen.indexOf(text)>=0)return '';seen.push(text);return text;}).filter(Boolean).join('；');}
    apply.addEventListener('click',function(){if(!inspection)return;run(function(){return request('keyframeApply',{compId:inspection.compId,selectionToken:inspection.selectionToken,curve:C.clean(curve),boundaryPolicy:boundary.value}).then(function(data){feedback.textContent='已应用 '+(data.applied||[]).length+' 项属性。'+describe(data.warnings)+' '+describe(data.skipped);return request('keyframeInspect').then(showInspection);});});});
    remove.addEventListener('click',function(){if(!inspection)return;run(function(){return request('keyframeRemove',{compId:inspection.compId,selectionToken:inspection.selectionToken}).then(function(data){feedback.textContent='已恢复 '+(data.restored||[]).length+' 项属性。'+describe(data.conflicts)+' '+describe(data.skipped);return request('keyframeInspect').then(showInspection);});});});
    w.addEventListener('resize',draw);if(w.ResizeObserver)new ResizeObserver(draw).observe(cv);
    w.DoveKeyframePanel={mode:mode,info:function(){return {aeMode:aeMode,curve:JSON.parse(JSON.stringify(curve)),inspection:inspection,busy:busy,feedback:feedback.textContent};},setCurve:function(pts){curve=C.clean(pts);selected=-1;save();draw();}};
    if(w.DoveKeyframeActions)extra=w.DoveKeyframeActions.mount({
      el:el,panel:panel,presets:presets,feedback:feedback,boundary:boundary,messages:messages,preview:preview,
      request:request,run:run,showInspection:showInspection,describe:describe,setCurve:w.DoveKeyframePanel.setCurve,
      say:function(text){feedback.textContent=text;},curve:function(){return C.clean(curve);},
      busy:function(){return busy;},inspection:function(){return inspection;}
    });
    controls();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})(window);
