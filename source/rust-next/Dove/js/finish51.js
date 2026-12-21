/* 5.1 finish controls. Register definitions only. A read never inserts
   defaults into the editor's mutable parameter object. */
(function (w) {
    'use strict';
    var expanded=false;
    function register(defs) {
        function add(key,label,min,max,digits,group) {
            defs[key]={key:key,label:label,min:min,max:max,digits:digits,def:0,group:group||'finish51'};
        }
        add('matchRot','匹配旋转 · °',-45,45,1,'match');
        add('silkStrength','运动场强度 · %',0,100,1,'texture');
        add('edgeMode','补边',0,2,0,'match');
        add('finishExposure','\u95ea\u5149\u66dd\u5149 \u00b7 EV',-3,3,1);
        add('finishRoll','\u949f\u6446\u6eda\u52a8 \u00b7 \u00b0',-25,25,1);
        add('finishHighlights','\u4ec5\u9ad8\u5149\u8272\u6563',0,1,0);
    }
    function controls(group,p,slider,seg,changed,renderGroups) {
        if(!p || typeof p.finishHighlights!=='number' ||
            typeof p.finishExposure!=='number'||typeof p.finishRoll!=='number')return;
        var active=!!(p.finishExposure||p.finishRoll||p.finishHighlights);
        var body=group('\u5149\u6548\u7ec6\u8c03',active?'\u968f\u4e3b\u5f3a\u5ea6\u53d8\u5316':'\u6309\u9700\u5f00\u542f');
        var details=document.createElement('details'),title=document.createElement('summary');
        title.textContent='\u66dd\u5149\u3001\u8272\u6563\u4e0e\u949f\u6446\u6eda\u52a8';
        details.open=active||expanded;
        details.setAttribute('data-finish','51');
        details.appendChild(title);body.appendChild(details);
        details.addEventListener('toggle',function(){
            if(details.isConnected!==false)expanded=details.open;
        });
        var content=document.createElement('div');
        content.className='body';details.appendChild(content);
        content.appendChild(slider('finishExposure'));
        content.appendChild(slider('finishRoll'));
        var mode=seg([[0,'\u5168\u753b\u9762\u8272\u6563'],[1,'\u4ec5\u9ad8\u5149\u8272\u6563']],p.finishHighlights,function(value){
            if(body.isConnected===false||value===p.finishHighlights)return;
            expanded=true;p.finishHighlights=value;changed(true,'finishHighlights');renderGroups();
        },'finishHighlights');
        mode.setAttribute('aria-label','\u8272\u6563\u8303\u56f4');
        content.appendChild(mode);
        var note=document.createElement('p');note.className='note';
        note.textContent='\u8272\u6563\u5e45\u5ea6\u7531\u8272\u5f69\u5206\u79bb\u548c\u8fb9\u7f18\u8272\u6563\u63a7\u5236\u3002\u4e24\u9879\u90fd\u4e3a\u96f6\u65f6\uff0c\u753b\u9762\u4fdd\u6301\u539f\u8272\u3002';
        content.appendChild(note);
    }
    // Keep an estimate out of the adjustment queue until it is confirmed.
    // A changed selection, frame, parameter, source or signature discards it.
    function suggest(box,ctx){
        var host=document.createElement('div'),line=document.createElement('p');
        var action=document.createElement('button'),cancel=document.createElement('button');
        var active=null,seq=0;
        host.className='picker-tools';line.className='note';line.setAttribute('role','status');
        action.className=cancel.className='ghost';cancel.textContent='取消';cancel.hidden=true;
        action.id='matchAnchor';cancel.id='matchAnchorCancel';line.id='matchAnchorResult';
        host.appendChild(action);host.appendChild(cancel);box.appendChild(host);box.appendChild(line);
        function clear(message){
            active=null;seq++;line.textContent=message||'';action.textContent='按前镜头锚点找物体';
            action.disabled=false;cancel.hidden=true;
        }
        clear('选前镜头上的一个细节，先看位置、比例和旋转建议。');
        function pending(text){line.textContent=text;action.disabled=true;cancel.hidden=false;}
        var why=['','请点一个纹理更清楚的细节。','主体靠近画边，试试靠内的细节。','两个镜头缺少相同细节，请手动定位。','有多个相似目标，请选更独特的细节。','镜头角度或尺度相差过大，请手动定位。'];
        function current(job){
            return job===active && job.seq===seq && action.isConnected!==false && ctx.valid(job.stamp);
        }
        function failed(job,e){
            if(active!==job)return;
            clear((current(job)&&e&&e.message?e.message:'画面或调节已变化。')+' 原值已保留。');
        }
        cancel.addEventListener('click',function(){clear('已取消，原值已保留。');});
        action.addEventListener('click',function(){
            if(action.disabled||action.isConnected===false)return;
            var job=active,confirming=!!(job&&job.result);
            if(!job){
                try{
                    var captured=ctx.capture();
                    job={stamp:captured.stamp,query:captured.query,seq:++seq};
                    active=job;
                }catch(e){clear(e.message);return;}
            }
            if(!current(job)){failed(job);return;}
            pending(confirming?'正在核对两侧原画面…':'正在匹配两侧细节…');
            var task;
            try{task=ctx.run(job.query,function(){return !current(job);},confirming?job.sha:null);}
            catch(e){failed(job,e);return;}
            Promise.resolve(task).then(function(reply){
                if(!current(job)){failed(job);return;}
                if(!reply||!/^[0-9a-f]{64}$/.test(reply.sha))throw Error('未取得同一组画面。');
                if(confirming){
                    if(reply.confirmed!==true||reply.sha!==job.sha)throw Error('原画面已变化。');
                    var result=job.result;
                    clear('已提交匹配。');
                    ctx.commit(result);
                    return;
                }
                var v=reply.found;
                if(!Array.isArray(v)||v.length!==12||!v.every(Number.isFinite)||!Number.isInteger(v[0])||
                   v[0]<0||v[0]>5||Math.abs(v[1]-job.query.anchor[0])>0.00001||Math.abs(v[2]-job.query.anchor[1])>0.00001)
                    throw Error('未能验证匹配结果。');
                if(v[0]){clear(why[v[0]]+' 原值已保留。');return;}
                if(v[3]<0||v[3]>1||v[4]<0||v[4]>1||v[7]<0.4||v[7]>2.5||Math.abs(v[8])>45||v[9]<0||v[9]>1)
                    throw Error('匹配位置超出范围。');
                var q=job.result={matchBX:Math.round(v[3]*1000)/10,matchBY:Math.round(v[4]*1000)/10,
                    matchScale:Math.round(v[7]*100),matchRot:Math.round(v[8]*10)/10};
                job.sha=reply.sha;
                line.textContent='后镜头 X '+q.matchBX+'% · Y '+q.matchBY+'% · 比例 '+q.matchScale+'% · 旋转 '+
                    q.matchRot+'° · 置信度 '+Math.round(v[9]*100)+'%';
                action.textContent='套用匹配';action.disabled=false;
            }).catch(function(e){failed(job,e);});
        });
    }
    w.DoveFinish51={register:register,controls:controls,suggest:suggest};
})(window);

