/* ES3 host writer. One named native adjustment or transparency-preserving
   light layer per overlay. No imported guides, file access or global lookup. */
(function (g) {
    var R = g.DoveHeritage;
    if (!R || !R.resolveMix) throw Error('缺少德芙配方。');
    var SL = 'ADBE Slider Control', COLOR = 'ADBE Color Control';
    var VR = 'Mettle SkyBox Chromatic Aberrat', FX = 'ADBE Effect Parade';
    var TR = 'ADBE Transform Group', OP = 'ADBE Opacity', GROUP = 'ADBE Effect Built In Params';
    var TERMS = {amount:'强度',peak:'峰值位置',sustain:'持续',color:'光色',secondary:'渐变尾色'};
    function own(o,k) { return Object.prototype.hasOwnProperty.call(o,k); }
    function bad(msg,code) { var e = Error(msg); e.code = code || 'CUSTOM_CURVE'; throw e; }
    function conflict(label) { bad('“'+label+'”已被手改、禁用或移除。原值已保留，请在 AE 检查该参数。'); }
    function join(id,n) { return id+'-'+('0000'+n).slice(-4); }
    function precise(v) { return String(Math.round(v*1000000000)/1000000000); }
    function label(d,key) {
        var i;
        for (i=0;i<d.defs.length;i++) if (d.defs[i][0]===key) return '德芙 · '+d.defs[i][1];
        return '德芙 · '+TERMS[key];
    }
    function eachDial(d,fn) {
        var i,key;
        fn('amount',SL); fn('peak',SL); fn('sustain',SL);
        for (i=0;i<d.defs.length;i++) {
            key=d.defs[i][0];
            if (key!=='signalLocks') fn(key,SL);
        }
        for (key in d.colors) if (own(d.colors,key)) fn(key,COLOR);
    }
    function slot(layer,match,name) {
        var fxs=layer.property(FX),i,f,p=null;
        for (i=1;i<=fxs.numProperties;i++) {
            f=fxs.property(i);
            if (f.name!==name) continue;
            if (p || f.matchName!==match) conflict(name);
            p=f;
        }
        if (!p) conflict(name);
        return p;
    }
    function control(l,d,key,match) {
        var name=label(d,key), fx=slot(l,match,name), prop=fx.property(join(match,1));
        if (!prop || fx.enabled===false) conflict(name);
        return prop;
    }
    function close(a,b) {
        if (typeof a==='number' && typeof b==='number') return Math.abs(a-b)<0.00001;
        if (!a || !b || typeof a.length!=='number' || a.length!==b.length) return false;
        for (var j=0;j<a.length;j++) if (typeof a[j]!=='number'||Math.abs(a[j]-b[j])>0.00001) return false;
        return true;
    }
    function field(type) {
        return type==='ov-cocoa-gold-bokeh' || type==='ov-prism-leak' || type==='ov-velvet-vignette' ||
               type==='ov-film-halftone' || type==='ov-flash-pulse';
    }
    function available(l,match) {
        try { return !!l.property(FX).canAddProperty(match); } catch (ignore) { return false; }
    }
    function chooseBackend(l,d) {
        if (!R.data.lists[d.family]) return '';
        return available(l,VR) && !g.DoveBridge.gpuOff() ? 'chromatic' : 'channel';
    }
    function add(layer,match,name) {
        var f=layer.property(FX).addProperty(match);
        if (!f) bad('当前 AE 缺少效果 '+match+'。','ENGINE_MISSING');
        f.name=name;
        return f;
    }
    function rasterCard(type) {
        return type==='crt_phosphor_burn' || type==='gl-crt-phosphor';
    }
    function revisionFor(type,bits) {
        // The 8-bit profile has a different tiling path. Preserve it.
        if(type==='ov-soft-focus' && (bits===16 || bits===32))return 19;
        var family=R.fx(type).family;
        var result=geometryRevision(type,bits);
        // +20 marks the cancellation-safe inverse gate and high-depth
        // polar guard. Keep previously saved native stacks untouched.
        // 16-bpc Posterize can lose a level of half coverage when the
        // two native mix weights round down separately. Older envelopes
        // and their literal expressions keep their original version.
        // +100 changes the phase of the impact card only. Earlier stacks
        // must keep their exact exposure expression on edits and reopen.
        var phaseLock=type==='gl-strobe-flash'?100:0;
        if(bits===16 && family==='signal')return result+60+phaseLock;
        if(phaseLock)return result+20+phaseLock;
        return family==='signal' || family==='classic' ? result+20 : result;
    }
    function geometryRevision(type,bits) {
        var d=R.fx(type);
        // The tens digit records the per-line exposure. Keep the original
        // geometry branch in the units digit even after a depth switch.
        if (rasterCard(type)) {
            if (bits===32) return 18;
            if (bits===16) return 16;
            return d.family==='classic' ? 14 : 13;
        }
        // Profiles are chosen only on creation. /6 keeps the floating-point
        // graph but no longer extends opaque pixels across a transparent
        // border. /7 keeps 8-bit geometry and changes specific native steps.
        if ((bits===16 || bits===32) && (d.family==='signal' || d.family==='classic' ||
            type==='ov-slice-band' || type==='ov-soft-focus')) return bits===32 ? 8 : 6;
        if (type==='chroma_feedback' || type==='ov-soft-focus' || type==='signal_loss_static') return 7;
        return d.family==='classic' ? 4 : 3;
    }
    // The 32-bit native glow adds coverage on bright translucent pixels.
    // Encode a bounded highlight signal in RGB, convolve RGB alone, then
    // undo the encoding. The through component stays signed and unclipped.
    // Let u=(x-t)/w and C(u)=clamp(u,0,1). The first mix is
    // z=(u+K*C(u))/(K+1). The second subtracts a bounded shoulder. At
    // zero gain or uniform black the two transfers reduce to the identity.
    function light32(threshold,radius,gain,soft,classic) {
        var groups=[],f,K=63,w=soft?0.4:0.125,i;
        var tone=soft?[1,1,1]:(classic?[1,0.88,0.7]:[1,0.90,0.80]);
        var q=soft?'var a=Math.min(1,Math.max(0,'+gain+'/100)),n=64+2*a;':'';
        function fx(match,name) {
            f={match:match,name:'德芙 · 画面 · '+name,steps:[]};groups.push(f);
        }
        function put(key,v,dynamic) {
            var id=key==='mix'?key:join(f.match,key),code=null;
            if(soft && dynamic){
                code=q+'a>0?('+(typeof v==='string'?v:precise(v))+'):0;';
                v=null;
            }
            f.steps.push({id:id,v:v,code:code});
        }
        function single(name,key,v) {
            fx('ADBE Exposure2',name);put(1,1);put(22,1);
            put(3,key===3?v:0,key===3);put(4,key===4?v:0,key===4);
        }
        function scale(name,inverse) {
            fx('ADBE Exposure2',name);put(1,2);put(22,1);
            for(i=0;i<3;i++) {
                var ww=w*tone[i],e;
                if(!inverse)e=Math.log(1/ww)/Math.LN2;
                else if(soft)e='Math.log((n+63)*0.4)/Math.LN2';
                else e=Math.log(ww*(127-gain/w))/Math.LN2;
                put(8+i*5,e,true);put(9+i*5,0);
            }
        }
        function shoulder(name,reverse,mix) {
            fx('ADBE Easy Levels2',name);
            put(3,0);put(4,1);put(5,1);put(6,reverse?1:0);put(7,reverse?0:1);
            put(8,1);put(9,1);put('mix',mix,true);
        }
        var t=soft?'Math.min(1,Math.max(0,'+threshold+'/100))':threshold;
        var ratio=soft?'63/(n+63)':(63-gain/w)/(127-gain/w);
        single('柔光阈值',4,soft?'-'+t:-t);
        scale('分离高光',false);
        shoulder('高光信号',false,100*K/(K+1));
        fx('ADBE Channel Blur','柔光半径');
        for(i=1;i<=3;i++)put(i,radius,true);
        put(4,0);put(5,1);put(6,1);
        put('mix',soft?'30*a/(63*0.4)':100*gain/(K*w),true);
        if(soft)single('高光过渡',3,'Math.log(64/n)/Math.LN2');
        shoulder('还原层次',true,soft?'100*'+ratio:100*ratio);
        single('归还黑位',4,soft?'-'+ratio:-ratio);
        scale('还原曝光',true);
        single('恢复底色',4,t);
        return groups;
    }
    // Revision 19 and opticsRevision 6 are the first depth-aware graphs.
    // Older layers still compare against their literal authored expressions.
    // Missing project data selects the native low-depth glow, never signed
    // threshold processing on an integer surface.
    var depthSource='var hDove32=0;try{hDove32=Number(thisProject.bitsPerChannel)===32;}catch(hErr){hDove32=0;}';
    function depthLight(blocks,fallback) {
        var i,j,g,s,b,prefix,code,parts;
        if(!fallback||fallback.match!=='ADBE Glo2')conflict('低位柔光');
        for(i=0;i<blocks.length;i++){
            g=blocks[i];s=null;
            for(j=0;j<g.steps.length;j++)if(g.steps[j].id==='mix')s=g.steps[j];
            if(!s){s={id:'mix',v:100,code:null};g.steps.push(s);}
            prefix='';
            if(s.code){
                parts=s.code.split(';');
                if(parts.length!==3||parts[2]!=='')conflict('柔光曲线');
                prefix=parts[0]+';';code=parts[1];
            }else code=String(s.v);
            s.v=null;s.code=depthSource+prefix+'hDove32?('+code+'):0;';
        }
        fallback.steps.push({id:'mix',v:null,code:depthSource+'hDove32?0:100;'});
        blocks.push(fallback);
        return blocks;
    }
    function lightChanges(l,before,after) {
        var i,j,p,q,x,y,idx,changes=[];
        if(!l.adjustmentLayer||l.preserveTransparency===true||l.effectsActive===false||
           l.blendingMode!==BlendingMode.NORMAL)conflict('柔光合成');
        // A newly authored graph is checked once, after its structure is
        // final. Record every name, including duplicate and unrelated names.
        // Updates and old instances retain the original lookup path.
        var roster=null,list,key,n,total;
        if(before===after){
            list=l.property(FX);total=list.numProperties;roster={};
            for(n=1;n<=total;n++){
                key='$'+list.property(n).name;
                roster[key]=own(roster,key)?0:n;
            }
        }
        for(i=0;i<before.length;i++) {
            x=before[i];y=after[i];
            if(!y||x.match!==y.match||x.name!==y.name||x.steps.length!==y.steps.length)conflict(x.name);
            if(roster){
                key='$'+x.name;
                if(!own(roster,key)||!roster[key])conflict(x.name);
                p=list.property(roster[key]);
                if(p.matchName!==x.match||p.name!==x.name)conflict(x.name);
            }else p=slot(l,x.match,x.name);
            if(p.enabled===false||(idx&&p.propertyIndex!==idx+1))conflict(x.name);
            idx=p.propertyIndex;
            for(j=0;j<x.steps.length;j++) {
                var old=x.steps[j],next=y.steps[j];
                q=stepProp(p,old);
                if(q.numKeys||old.id!==next.id||(old.code?q.expressionEnabled===false||q.expressionError||
                  q.expression!==old.code:!!q.expression||!close(q.value,old.v)))conflict(x.name);
                if(old.code!==next.code||(old.v!==next.v&&!(old.v instanceof Array&&close(old.v,next.v))))
                    changes.push({prop:q,step:next});
            }
        }
        return changes;
    }
    // Never retain a Property pointer across addProperty. Complete the
    // indexed group first so no expression is live while appending effects.
    function layoutLight(l,groups) {
        var i,j,f,s,p,list,start=l.property(FX).numProperties,late=[];
        for(i=0;i<groups.length;i++){
            if(groups[i].area)conflict(groups[i].name);
            add(l,groups[i].match,groups[i].name);
        }
        list=l.property(FX);
        if(list.numProperties!==start+groups.length)conflict('柔光合成');
        for(i=0;i<groups.length;i++) {
            f=list.property(start+i+1);
            if(f.name!==groups[i].name||f.matchName!==groups[i].match)conflict(groups[i].name);
            for(j=0;j<groups[i].steps.length;j++) {
                s=groups[i].steps[j];p=stepProp(f,s);
                if(s.code)late.push({prop:p,code:s.code});
                else p.setValue(s.v);
            }
        }
        for(i=0;i<late.length;i++)expr(late[i].prop,late[i].code);
    }
    function addLight(l,groups) {
        layoutLight(l,groups);
        lightChanges(l,groups,groups);
    }
    function recipe(type,p,c,backend,version,guide) {
        // The tag is saved with each layer. Old graphs must keep their exact
        // match names, expressions and attenuation order on later edits.
        var revision=version===true?1:(version===false?2:(version||3));
        var floatLight=(revision===9||revision===19) && type==='ov-soft-focus';
        var depthAware=floatLight&&revision===19;
        if(floatLight)revision=8;
        var phaseLock=revision>=100;
        if(phaseLock)revision-=100;
        var evenPoster=revision>=60;
        if(evenPoster)revision-=40;
        var guarded=revision>=20;
        if (guarded) revision-=20;
        var scanProfile=(revision===13 || revision===14 || revision===16 || revision===18) && rasterCard(type);
        if (scanProfile) revision-=10;
        var nativeEdges=revision===6 || revision===8, signed=revision===8;
        var legacy=revision===1,fresh=revision>=3,deep=revision===5 || nativeEdges;
        var singleGlow=nativeEdges || revision===7;
        var d=R.fx(type), signal=R.data.lists[d.family], mix=R.resolveMix(type,p,p._doveSignal);
        var groups=[],masks=[],current=null, w=c.width,h=c.height, scale=Math.max(w,h)/1920, radius=Math.sqrt(w*w+h*h)/2;
        function knob(k) { return guide ? guide.knob(k) : 'effect("'+label(d,k)+'")(1)'; }
        function channel(k) {
            var i;
            for (i=0;i<signal.length;i++) if (signal[i]===k) {
                var gain=guide ? guide.gain(i) : precise(mix.scale[i]/100);
                return '('+knob(k)+'*'+gain+')';
            }
            bad('未知故障通道 '+k,'BAD_REQUEST');
        }
        function select(match,name) {
            current={match:match,name:'德芙 · 画面 · '+name,steps:[]};
            groups.push(current);
        }
        function step(key,value,code) {
            var id=typeof key==='number' ? join(current.match,key) : key;
            current.steps.push({id:id,v:value,code:code});
        }
        function set(key,value) { step(key,value,null); }
        function expr(key,body) { step(key,null,body); }
        function amount(code) { expr('mix','Math.min(100,Math.max(0,100*('+code+')));'); }
        var k=precise(scale), diag=precise(radius), small=precise(Math.min(w,h));
        var frame='var fd=thisComp.frameDuration,n=Math.max(2,Math.round((outPoint-inPoint)/fd)-1),u=Math.max(0,Math.min(1,(time-inPoint)/(n*fd)));';
        var env=guide ? '' : frame+'var pk=Math.max(1,Math.min(n-1,Math.round(n*'+knob('peak')+'/100)))/n,s=Math.min(1,Math.max(0,'+knob('sustain')+'/100));'+
            'var d=u<pk?(pk-u)/pk:(u-pk)/(1-pk),e=d<=s?1:0.5+0.5*Math.cos(Math.PI*Math.min(1,(d-s)/Math.max(0.000001,1-s)));';
        var opacity=guide ? '' : env+'Math.max(0,Math.min(100,'+knob('amount')+'*e));';
        var origin=guide?precise(guide.first):'inPoint';
        var clock='var t=Math.floor((time-'+origin+')*'+knob('signalRate')+'+0.000001),seed=Math.round('+knob('signalSeed')+');'+
            'var j=((t*37+seed*13)%101)/100;';
        var tile=function () {
            if (nativeEdges) return;
            if (deep) {
                var dx=Math.min(20000,Math.ceil(w*0.30)+4);
                var dy=Math.min(20000,Math.ceil(h*(type==='signal_loss_static'?0.42:0.30))+4);
                select('CC RepeTile','镜像延展');
                set(1,dx);set(2,dx);set(3,dy);set(4,dy);set(5,2);
                return;
            }
            select('ADBE Tile','镜像延展');set(4,160);
            if (revision===7 && type==='signal_loss_static') {
                // Keep the exact old tile while the displaced picture fits.
                // The largest authored roll is 39% of the frame height.
                expr(5,clock+'var h=thisComp.height,r=Math.abs(j-0.5)*0.78*'+channel('signal_noise')+';'+
                    'r+2/h>0.30?Math.max(182,Math.ceil(178+400/h)):160;');
            } else set(5,160);
            set(6,1);
        };
        function sampleRange(name,reverse,str) {
            if (!signed) return;
            var pairs=g.DoveStack.sampleRange(name,reverse),i,j,step,pair;
            for(i=0;i<pairs.length;i++){
                pair=pairs[i];select(pair.match,pair.name);
                for(j=0;j<pair.fields.length;j++){
                    step=pair.fields[j];
                    if ((step[0]===3 || step[0]===4) && step[1]!==0)
                        expr(step[0],'('+str+')>0?'+precise(step[1])+':0;');
                    else set(step[0],step[1]);
                }
            }
        }
        function inset(factor) {
            if (!nativeEdges) return;
            var u=Math.min(2,Math.floor((Math.min(w,h)-1)/2));
            var code=factor ? 'var w=thisComp.width,h=thisComp.height,m=Math.min(w,h),'+
                'p=Math.min(Math.floor((m-1)/2),3+Math.ceil(Math.abs(effect("'+current.name+'")(2))*'+precise(factor)+'));'+
                'createPath([[p,p],[w-p,p],[w-p,h-p],[p,h-p]],[],[],true);' : '';
            current.area={name:'德芙 · 取样 · '+current.name.slice(10),code:code,
                vertices:[[u,u],[w-u,u],[w-u,h-u],[u,h-u]]};
        }
        function bandArea(step) {
            // Link this contour to the shift only. The connecting edges
            // run outside the raster. Other filters still see every row.
            var code='var w=thisComp.width,h=thisComp.height,p=Math.max(2,Math.min(200,Math.round('+step+'))),'+
                'd=Math.max(1,Math.round(p*0.38)),v=[[-12,0]],y=0,last=0;'+
                'for(y=0;y<h;y+=p){last=y+d;v.push([-8,y],[w+8,y],[w+8,last],[-8,last]);}'+
                'v.push([-12,last]);createPath(v,[],[],true);';
            current.area={name:'德芙 · 光栅间距',code:code,vertices:[[-8,0],[w+8,0],[w+8,1],[-8,1]]};
        }
        function raster(name,height,width,phase) {
            // Wave Warp truncates floating point RGB and alpha even at zero
            // height. The native horizontal displacement keeps signed samples.
            select('ADBE Turbulent Displace',name);
            set(1,8);expr(2,height);expr(3,width);set(5,1);expr(6,phase);set(12,3);
        }
        function streak(name,axis,scope,length) {
            // AE Directional Blur samples outside the layer, even over
            // fully opaque footage. A one-pass directional box is the
            // equivalent axis-aligned average with edge sampling enabled.
            if (nativeEdges) {
                select('ADBE Box Blur2',name);
                expr(1,scope+'Math.max(0,Math.min(999,0.5*('+length+')));');
                set(2,1);set(3,axis===90?2:3);set(4,1);
            } else {
                select('ADBE Motion Blur',name);set(1,axis);
                expr(2,scope+length+';');
            }
        }
        function echo(str) {
            select('ADBE Echo','局部错时');
            expr(1,clock+'-thisComp.frameDuration*(1+Math.floor(j*1.99));');
            set(2,2);
            if (revision<4) { set(3,1);set(4,0.46);set(5,7);amount(str);return; }
            // Add with the native decay sums three opacities. Scale the echo
            // branch to unit coverage, then preserve the old RGB weights:
            // gain*(1-adjusted) = 1-m and gain*adjusted*scale = m.
            // An empirical fraction of one code avoids losing one opaque
            // code after AE's intermediate rounding (rd2, Echo operator 7).
            var scale=deep ? 1/(1+0.46+0.46*0.46)+0.00004 : 0.6005;
            var calc='var m=Math.max(0,Math.min(1,'+str+')),s='+precise(scale)+',g=1-m+m/s;';
            set(3,scale);set(4,0.46);set(5,7);
            expr('mix',calc+'Math.min(100,100*m/(s*g));');
            select('ADBE Exposure2','错时亮度补偿');
            set(1,1);set(22,1);expr(3,calc+'Math.log(g)/Math.LN2;');set(4,0);
        }
        var sweep=function () {
            if(fresh){
                // Light Sweep changes the alpha of bright highlights on an
                // adjustment layer. Restrict the light with an editable native
                // mask instead, and operate only on the underlying colours.
                var beam=frame+'var y=thisComp.height*('+knob('sweepHeight')+'+(u-0.5)*'+knob('sweepTravel')+')/100,'+
                    'r=Math.max(0.5,'+k+'*'+knob('sweepWidth')+'*0.65),w=thisComp.width;'+
                    'createPath([[-w,y-r],[2*w,y-r],[2*w,y+r],[-w,y+r]],[],[],true);';
                masks.push({name:'德芙 · 横向光带',shape:beam,feather:'[0,Math.max(1,'+k+'*'+knob('sweepWidth')+'*2)];'});
                select('ADBE Exposure2','横向扫光');set(1,2);
                // Linear per-channel gains. No black/white remapping, gamma
                // clipping or replacement of source alpha.
                expr(8,'Math.log(1+2.4*'+knob('color')+'[0])/Math.LN2;');
                expr(13,'Math.log(1+2.4*'+knob('color')+'[1])/Math.LN2;');
                expr(18,'Math.log(1+2.4*'+knob('color')+'[2])/Math.LN2;');
                return;
            }
            select('CC Light Sweep','横向扫光');
            expr(1,frame+'[thisComp.width*0.5,thisComp.height*('+knob('sweepHeight')+'+(u-0.5)*'+knob('sweepTravel')+')/100];');
            set(2,90);expr(4,'Math.min(4000,'+k+'*'+knob('sweepWidth')+'*2.5);');
            set(5,92);set(6,16);expr(8,knob('color')+';');
        };
        function glow(name,threshold,rad,str) {
            select('ADBE Glo2',name); set(1,2);
            if (singleGlow) set(5,3);
            if (typeof threshold==='number') set(2,threshold); else expr(2,threshold+';');
            set(3,Math.min(1000,rad*scale));
            if (typeof str==='number') set(4,str); else expr(4,str+';');
        }
        function radial(start,end,from,to) {
            select('ADBE Ramp','径向光色');set(5,2);
            expr(1,start+';');expr(3,end+';');
            if (typeof from==='string') expr(2,from+';');else set(2,from);
            if (typeof to==='string') expr(4,to+';');else set(4,to);
        }
        function chroma(str) {
            if (backend==='chromatic') {
                select(VR,'色差分离');
                set(9,0);set(2,1);set(3,[w/2,h/2]);set(5,0);set(7,65);
                expr(4,clock+'-26*'+str+'*(0.65+0.35*j);');expr(6,clock+'26*'+str+'*(0.65+0.35*j);');
                if (guarded && nativeEdges) {
                    // VR chromatic aberration wraps the extreme rows at
                    // the poles. Limit just this native effect. The full
                    // picture, both sides and source alpha stay in place.
                    var polar='var w=thisComp.width,h=thisComp.height,s=Math.abs(effect("'+current.name+'")("'+join(VR,4)+'")),'+
                        'p=s>0?Math.max(0,Math.min(Math.floor((h-1)/2),Math.ceil(1+s*h/1000))):-8;'+
                        'createPath([[-8,p],[w+8,p],[w+8,h-p],[-8,h-p]],[],[],true);';
                    current.area={name:'德芙 · 色差极区',code:polar,vertices:[[-8,-8],[w+8,-8],[w+8,h+8],[-8,h+8]]};
                }
            } else {
                select('ADBE Channel Blur','色差柔化 · CPU');
                set(5,1);set(6,2);expr(1,clock+'18*'+k+'*'+str+'*(0.65+0.35*j);');
                expr(3,clock+'7*'+k+'*'+str+'*(0.55+0.45*j);');
            }
        }
        function block(str,chunk) {
            sampleRange('色块',false,str);
            mosaic(str,chunk);
            inset(0);
            sampleRange('色块',true,str);
        }
        function mosaic(str,chunk) {
            select('ADBE Mosaic','失真块');
            // Damaged video has broad, wandering macroblocks. An arcade
            // display keeps a square, screen-locked grid as the palette shifts.
            if (!legacy && (type==='gl-pixel-corrupt' || type==='gl-arcade-8bit')) {
                var arcade=type==='gl-arcade-8bit',sizeX,sizeY;
                if (arcade) {
                    sizeX='(1+Math.round(15*'+k+'*'+str+'))';sizeY=sizeX;
                } else {
                    sizeX='(1+42*'+k+'*'+str+'*(0.75+0.50*j))';
                    sizeY='(1+17*'+k+'*'+str+'*(0.95+0.20*j))';
                }
                expr(1,clock+'Math.max(1,Math.min(4000,Math.round(thisComp.width/'+sizeX+')));');
                expr(2,clock+'Math.max(1,Math.min(4000,Math.round(thisComp.height/'+sizeY+')));');
                set(3,1);amount('Math.min(1,2*'+str+')');return;
            }
            expr(1,clock+'Math.max(1,Math.min(4000,Math.round(thisComp.width/(1+'+chunk+'*'+k+'*(0.7+0.6*j)))));');
            expr(2,clock+'Math.max(1,Math.min(4000,Math.round(thisComp.height/(1+14*'+k+'*(0.65+0.4*j)))));');
            set(3,1);amount(str);
        }
        function warp(str,mesh,name) {
            select('ADBE Turbulent Displace',name);
            expr(2,clock+'65*'+str+'*'+k+'*(0.55+0.6*j);');set(3,Math.max(2,Math.min(1000,mesh*scale)));
            set(5,1.8);expr(6,clock+'t*91+seed*17;');
        }
        function scan(str) {
            oldScan(str);
            if (!scanProfile) return;
            // Legacy blinds reduced coverage instead of changing the
            // brightness of the line. Keep the 2/6-pixel pitch, with one
            // native exposure scoped to the selected rows. Layer opacity
            // already supplies the frame envelope and master intensity.
            select('ADBE Exposure2','显像管扫描线');
            set(1,1);set(22,1);
            expr(3,'-0.6*Math.max(0,Math.min(1,'+str+'));');set(4,0);
            expr('mix','('+str+')>0?100:0;');
            bandArea(type==='crt_phosphor_burn'?'2':'6');
        }
        function oldScan(str) {
            // Venetian Blinds alone only removes pixels from a plain
            // adjustment layer. Modulate the exposure between the slats.
            select('ADBE Exposure2','显像管闪烁'); expr(3,clock+'(j-0.39)*0.85*'+str+';');
            if(fresh){
                // A Venetian Blinds transition subtracts coverage, including
                // on fully opaque footage. Shift alternating raster lines by
                // a fraction of their pitch without keying out any pixels.
                var pitch=Math.max(3,Math.round(7*scale));
                if(deep){
                    raster('隔行扫描',clock+'(0.68+0.32*j)*'+precise(pitch*0.46)+'*'+str+';',
                        precise(Math.min(1000,pitch))+';',clock+'(t*180+seed*17)%360;');
                    return;
                }
                select('ADBE Wave Warp','隔行扫描');set(1,2);set(3,pitch);set(4,0);set(5,0);set(6,2);
                expr(2,clock+'(0.68+0.32*j)*'+precise(pitch*0.46)+'*'+str+';');
                expr(7,clock+'(t*180+seed*17)%360;');
                return;
            }
            select('ADBE Venetian Blinds','隔行栅格');
            set(2,90);set(3,Math.max(3,Math.round(7*scale)));set(4,1);
            expr(1,'46*'+str+';');
        }
        function pulse(str) {
            select('ADBE Invert','反相脉冲');
            if (guarded) {
                // A half mix with a negative turns every value into 0.5.
                // Check the native mix AND the final adjustment-layer mix.
                // The signal family has the 5.1 crisp, envelope-driven
                // threshold. Classic cards retain their seeded cadence.
                var a=guide?'1':'Math.max(0,Math.min(1,'+knob('amount')+'*e/100))';
                var gate=env+clock+'var a='+a+',z=Math.max(0,Math.min(1,'+str+')),m=z*a,';
                if (d.family==='signal') gate+='r=(m-0.22)>1e-12?0.82+0.18*Math.min(1,(m-0.22)/0.32):0;';
                else gate+='r=z*(j>0.35?1:0.3);';
                expr(2,gate+'if(r>0.4&&r<0.6)r=(r<0.5?0.4:0.6);'+
                    'if(a*r>0.4&&a*r<0.6)r=(a>=0.6?0.6/a:0.4);100-100*Math.min(1,r);');
                return;
            }
            expr(2,clock+'100-Math.min(100,100*'+str+'*(j>0.35?1:0.3));');
        }
        function posterOpacity(code) {
            if(!evenPoster){amount(code);return;}
            expr('mix','100*Math.round(16384*Math.max(0,Math.min(1,('+code+'))))/16384;');
        }
        function poster(str) {
            select('ADBE Posterize','色阶量化');
            if (!legacy && type==='gl-arcade-8bit') {
                expr(1,clock+'Math.max(3,Math.round(3+26*Math.pow(1-'+str+',2)+1.2*j));');
                posterOpacity('Math.min(1,2*'+str+')');return;
            }
            expr(1,clock+'Math.max(3,Math.round(21-16*'+str+'+4*j));');
            posterOpacity(str);
        }
        function vector(str) {
            var sort=type==='pixel_sort_drip',map=guide.vector;
            var maxSide=Math.max(map.width,map.height),span=Math.max(1,Math.min(127,Math.round(maxSide/8)));
            var norm=sort ? span : 16;
            var mx=precise(norm*w/map.width),my=precise(norm*h/map.height);
            select('ADBE Displacement Map',sort?'亮度排序':'光流方向');
            set(1,map.index);set(2,1);set(4,2);set(6,2);set(7,0);
            expr(3,mx+'*'+str+'*'+knob(sort?'rankX':'motionPull')+'/100;');
            expr(5,my+'*'+str+'*'+knob(sort?'rankY':'motionPull')+'/100;');
        }
        function localLag(str) {
            // The map is neutral gray for static or unreliable pixels, darker
            // for faster motion. Never sample outside the captured window.
            select('ADBE Time Displacement','光流错时');
            set(1,guide.lag.index);
            expr(2,'Math.max(0,Math.min(time-'+precise(guide.first)+','+precise(guide.last)+'-time,'+
                knob('motionDelay')+'*thisComp.frameDuration))*'+str+';');
            set(3,1/c.frameDuration);set(4,1);
            vector(str);
        }
        var a,b,anchor;
        if (d.family==='signal') {
            tile();
            block(channel('blockTear'),34);
            warp(channel('displacement'),26,'信号漂移');
            warp(channel('datamoshGpu'),55,'数据块溶解');
            chroma(channel('rgbSplit'));
            poster(channel('posterize'));
            pulse(channel('lumaInvert'));
            select('ADBE Exposure2','脉冲曝光');
            if(phaseLock && !guide) {
                // Use the envelope's discrete peak. The seed nudges the
                // surrounding flashes by at most 1/6 cycle, never the crest.
                var phaseClock=frame+'var q=Math.max(1,Math.min(n-1,Math.round(n*'+knob('peak')+'/100))),'+
                    'seed=Math.round('+knob('signalSeed')+'),j=((seed*37)%101-50)/300;'+
                    'var t=Math.floor((time-inPoint-q*fd)*'+knob('signalRate')+'+0.5+j+0.000001);';
                expr(3,phaseClock+'(t%2===0?1.8:-0.7)*'+channel('strobe')+';');
            } else expr(3,clock+'((t+seed)%2===0?1.8:-0.7)*'+channel('strobe')+';');
            scan(channel('scanlines'));
        } else if (d.family==='classic') {
            tile();
            a=channel('slice_displace');
            if(deep){
                raster('横向失步',clock+'32*'+k+'*'+a+'*(0.45+j);',
                    clock+'Math.min(1000,Math.max(4,Math.round((32+50*j)*'+k+')));',clock+'t*137+seed*17;');
            }else{
                select('ADBE Wave Warp','横向失步');set(1,2);set(4,0);set(5,0);
                expr(2,clock+'32*'+k+'*'+a+'*(0.45+j);');expr(3,clock+'Math.max(4,Math.round((32+50*j)*'+k+'));');
                expr(7,clock+'t*137+seed*17;');
            }
            block(channel('block_corrupt'),21);
            a=channel('time_stutter');
            if (guide && type==='motion_datamosh') localLag(a);
            else echo(a);
            a=channel('pixel_sort');
            if (guide && type==='pixel_sort_drip') {
                vector(a);
                streak('排序拖曳',0,'','Math.min(900,'+knob('rankStreak')+'*'+k+'*'+a+')');
            } else {
                select('ADBE Minimax','纵向延展');set(1,2);set(4,3);
                expr(2,'Math.round(12*'+k+'*'+a+');');
                streak('拉丝拖曳',0,clock,'Math.min(900,(45+165*j)*'+k+'*'+a+')');
                if (fresh && type==='pixel_sort_drip') {
                    // Enhance bright vertical streaks in colour. Extract is a
                    // keyer and silently made the shadows transparent.
                    select('ADBE Unsharp Mask2','亮纹分离');
                    expr(1,'80*'+a+';');set(2,Math.max(0.2,Math.min(500,5*scale)));
                } else if (!legacy && type==='pixel_sort_drip') {
                    select('ADBE Extract','亮纹分离');set(2,1);
                    expr(3,'Math.max(0,Math.min(255,255-140*'+a+'));');set(4,255);set(5,36);amount(a);
                }
            }
            chroma(channel('rgb_split'));
            poster(channel('color_invert'));
            pulse(channel('color_invert'));
            select('ADBE Noise2','磁带雪花');set(2,0);set(3,0);expr(1,clock+'(14+42*j)*'+channel('signal_noise')+';');
            if (type==='crt_phosphor_burn') {
                select('ADBE Optics Compensation','显像管曲面'); set(2,1);
                expr(1,'35*'+channel('scanline_crt')+';');
            } else if (type==='signal_loss_static') {
                if(nativeEdges){
                    a=channel('signal_noise');
                    sampleRange('滚屏',false,a);
                    select('ADBE Offset','纵向滚屏');set(2,0);
                    expr(1,clock+'[thisComp.width/2,thisComp.height*(0.5+(j-0.5)*0.78*'+a+')];');
                    expr('mix','('+a+')>0?100:0;');
                    sampleRange('滚屏',true,a);
                }else if(deep){
                    select('ADBE Geometry2','纵向滚屏');set(1,[w/2,h/2]);set(9,0);set(10,0);
                    expr(2,clock+'[thisComp.width/2,thisComp.height*(0.5+(j-0.5)*0.78*'+channel('signal_noise')+')];');
                }else{
                    select('ADBE Offset','纵向滚屏');
                    expr(1,clock+'[thisComp.width/2,thisComp.height*(0.5+(j-0.5)*0.78*'+channel('signal_noise')+')];');
                }
            } else if (type==='motion_datamosh') {
                a=channel('time_stutter');
                if (!guide) warp(a,48,'错时形变');
                if (!legacy) {
                    if (!guide) {
                        select('ADBE Motion Blur','错时拖尾');
                        expr(1,clock+'j*360;');expr(2,clock+'Math.min(900,(20+72*j)*'+k+'*'+a+');');
                        inset(1);
                    }
                    select('ADBE Shift Channels','错时色移');set(2,3);
                    amount((guide ? knob('motionTint')+'/100' : '0.40')+'*'+a);
                }
            } else if (type==='chroma_feedback') {
                glow('荧光反馈',146,24,'0.70*'+channel('rgb_split'));
            } else if (type==='vhs_tape_drop') {
                select('ADBE Channel Blur','磁带色度');set(5,1);set(6,2);
                expr(3,'8*'+k+'*'+channel('rgb_split')+';');
            } else if (type==='cyber_shatter_glitch') {
                warp(channel('block_corrupt'),135,'破面错移');
            }
            scan(channel('scanline_crt'));
        } else if (type==='ov-cocoa-gold-bokeh') {
            select('ADBE Tint','光斑着色');set(1,[0,0,0,1]);expr(2,knob('color')+';');set(3,100);
            select('ADBE Gaussian Blur 2','焦外散射');
            expr(1,knob('orbSoft')+'*0.18*'+k+';'); set(3,1);
            glow('金色光晕',141,34,0.75);
        } else if (type==='ov-anamorphic-sweep') {
            sweep();
        } else if (type==='ov-velvet-vignette') {
            anchor='[thisComp.width*'+knob('focusX')+'/100,thisComp.height*'+knob('focusY')+'/100]';
            radial(anchor,frame+anchor+'+['+diag+'*'+knob('vignetteSpan')+'/100*(1+0.0025*'+knob('breath')+'*Math.cos(u*6.2831853)),0]',
                [1,1,1,1],knob('color'));
        } else if (type==='ov-film-halftone') {
            select('ADBE Fractal Noise','胶片底纹');
            set(4,185);set(5,-42);expr(10,'Math.max(1,'+k+'*'+knob('grainSize')+');');
            expr(23,clock+'t*97+seed*13;');set(15,3);
            select('ADBE Noise2','乳剂微粒');expr(1,knob('grainNoise')+';');set(2,1);
            select('ADBE Tint','胶片暖调');set(1,[0.025,0.008,0.006,1]);expr(2,knob('color')+';');set(3,85);
            glow('胶片光晕',165,34,'0.015*'+knob('filmBloom'));
        } else if (type==='ov-prism-leak') {
            a='var a='+knob('lightAngle')+'*Math.PI/180,v=[Math.cos(a),Math.sin(a)];';
            anchor='[thisComp.width*0.5,thisComp.height*0.5]+v*'+diag+'*(u-0.87)';
            radial(frame+a+anchor,frame+a+anchor+'+v*'+diag+'*'+knob('lightSpan')+'/65',knob('color'),[0,0,0,1]);
            glow('棱镜泛光',165,50,'0.02*'+knob('prismGlow'));
            set(7,2);expr(12,knob('color')+';');expr(13,knob('secondary')+';');
        } else if (type==='ov-flash-pulse') {
            radial('[thisComp.width/2,thisComp.height/2]','[thisComp.width/2+'+diag+'*'+knob('pulseRadius')+'/100,thisComp.height/2]',knob('color'),[0.12,0.06,0.02,1]);
            glow('闪白脉冲',172,64,'0.016*'+knob('pulseGlow'));
        } else if (type==='ov-slice-band') {
            tile();
            if(nativeEdges){
                a='Math.abs('+knob('bandShift')+')';
                sampleRange('条带',false,a);
                select('ADBE Offset','条带横移');set(2,0);
                expr(1,frame+'[thisComp.width*(0.5+(u<0.5?1:-1)*'+knob('bandShift')+'*0.0015),thisComp.height/2];');
                expr('mix',a+'>0?100:0;');
                bandArea(knob('bandWidth'));
                sampleRange('条带',true,a);
            }else if(deep){
                raster('条带横移',frame+'thisComp.width*(u<0.5?1:-1)*'+knob('bandShift')+'*0.0015;',
                    'Math.max(2,Math.round('+knob('bandWidth')+'));','0;');
            }else if(fresh){
                select('ADBE Wave Warp','条带横移');set(1,2);set(4,0);set(5,0);set(6,2);
                expr(2,frame+'thisComp.width*(u<0.5?1:-1)*'+knob('bandShift')+'*0.0015;');
                expr(3,'Math.max(2,Math.round('+knob('bandWidth')+'));');
            }else{
                select('ADBE Offset','条带横移');
                expr(1,frame+'[thisComp.width*(0.5+(u<0.5?1:-1)*'+knob('bandShift')+'*0.0015),thisComp.height/2];');
            }
            streak('条带拖尾',90,'',k+'*'+knob('bandTrail'));
            if(!fresh){select('ADBE Venetian Blinds','条带数量');set(1,48);set(2,90);expr(3,knob('bandWidth')+';');set(4,3);}
        } else if (type==='ov-soft-focus') {
            tile();
            select('ADBE Box Blur2','散焦镜');set(2,3);set(4,revision===5?0:1);
            expr(1,knob('softRadius')+'*'+k+';');
            if(depthAware){
                glow('高光柔化','2.55*'+knob('softThreshold'),34,'0.0125*'+knob('softGlow'));
                var low=groups.pop();
                groups=groups.concat(depthLight(light32(knob('softThreshold'),Math.min(1000,34*scale),
                    knob('softGlow'),true,false),low));
            }else if(floatLight)groups=groups.concat(light32(knob('softThreshold'),Math.min(1000,34*scale),knob('softGlow'),true,false));
            else glow('高光柔化','2.55*'+knob('softThreshold'),34,'0.0125*'+knob('softGlow'));
        } else bad('未注册的叠加配方。','BAD_REQUEST');
        return {groups:groups,masks:masks,opacity:opacity,field:field(type),knob:knob,frame:frame};
    }
    function stepProp(f,s) {
        if (s.id==='mix') {
            var built=f.property(GROUP), mix=built && built.property('ADBE Effect Mask Opacity');
            if (!mix) bad('当前 AE 无法设置独立效果不透明度。','ENGINE_MISSING');
            return mix;
        }
        var prop=f.property(s.id);
        if (!prop) bad('当前 AE 缺少 '+s.id+'。','ENGINE_MISSING');
        return prop;
    }
    function expr(prop,code) {
        if (prop.canSetExpression===false) bad('当前 AE 不支持表达式 '+prop.matchName+'。','ENGINE_MISSING');
        prop.expression=code;
        if (prop.expressionError) bad('德芙表达式错误 '+prop.matchName+' '+prop.expressionError,'EXPRESSION_ERROR');
    }
    function bokeh(l,r) {
        var c=l.containingComp,w=c.width,h=c.height,s=Math.min(w,h),i,b,dx,dy,rr,kk;
        var seed=79851, masks=l.property('ADBE Mask Parade');
        function next() { seed=(seed*1664525+1013904223)>>>0; return seed/4294967296; }
        for (i=0;i<14;i++) {
            var mask=masks.addProperty('ADBE Mask Atom'), path=new Shape();
            mask.name='德芙 · 金光斑 '+(i+1); mask.maskMode=MaskMode.ADD;
            dx=w*(0.06+next()*0.88);dy=h*(0.06+next()*0.88);rr=s*(0.018+next()*0.038);kk=rr*0.55228475;
            path.vertices=[[dx-rr,dy],[dx,dy-rr],[dx+rr,dy],[dx,dy+rr]];
            path.inTangents=[[0,kk],[-kk,0],[0,-kk],[kk,0]];
            path.outTangents=[[0,-kk],[kk,0],[0,kk],[-kk,0]];path.closed=true;
            mask.property('ADBE Mask Shape').setValue(path);
            expr(mask.property('ADBE Mask Offset'),precise(rr)+'*('+r.knob('orbSize')+'/42-1);');
            expr(mask.property('ADBE Mask Opacity'),r.frame+'16+50*(0.5+0.5*Math.sin('+precise(next()*6.283)+'+u*3+'+r.knob('signalSeed')+'));');
        }
        var p=l.property(TR).property('ADBE Position');
        expr(p,r.frame+'var m='+r.knob('drift')+'*(u-0.5)*0.002;[thisComp.width*(0.5+m*0.65),thisComp.height*(0.5-m)];');
    }
    function bindArea(layer,spec) {
        var area=spec.area;
        if (!area) return;
        // A mask used by a native effect still needs ADD mode. NONE
        // leaves a valid-looking reference which AE ignores when rendering.
        var masks=layer.property('ADBE Mask Parade'),mask=masks.addProperty('ADBE Mask Atom');
        mask.name=area.name;mask.maskMode=MaskMode.ADD;
        var shape=new Shape(),path=mask.property('ADBE Mask Shape');
        shape.closed=true;shape.vertices=area.vertices;path.setValue(shape);
        if (area.code) expr(path,area.code);
        var idx=mask.propertyIndex,effect=slot(layer,spec.match,spec.name),options=effect.property(GROUP);
        var refs=options && options.property('ADBE Effect Mask Parade');
        if (!refs || refs.numProperties || !refs.canAddProperty('ADBE Effect Mask'))
            bad('当前 AE 无法单独限定滤镜的取样区域。','ENGINE_MISSING');
        var atom=refs.addProperty('ADBE Effect Mask'),ref=atom && atom.property('ADBE Effect Path Stream Ref');
        if (!ref || !idx) bad('无法关联滤镜与取样遮罩。','ENGINE_MISSING');
        ref.setValue(idx);
        if (ref.value!==idx) bad('滤镜取样遮罩未能关联，已停止添加。','ENGINE_MISSING');
        checkArea(layer,spec);
    }
    function checkArea(layer,spec) {
        var area=spec.area,f=slot(layer,spec.match,spec.name),built=f.property(GROUP);
        var refs=built && built.property('ADBE Effect Mask Parade'),all=layer.property('ADBE Mask Parade');
        if (f.enabled===false || !refs || refs.numProperties!==1) conflict(area.name);
        var ref=refs.property(1).property('ADBE Effect Path Stream Ref');
        if (!ref || ref.numKeys || ref.value<1 || ref.value>all.numProperties) conflict(area.name);
        var m=all.property(ref.value),p=m.property('ADBE Mask Shape'),v,i;
        if (m.name!==area.name || m.inverted===true || m.maskMode!==MaskMode.ADD || p.numKeys) conflict(area.name);
        if (area.code) {
            if (p.expressionEnabled===false || p.expressionError || p.expression!==area.code) conflict(area.name);
        } else {
            if (p.expression) conflict(area.name);
            v=p.value;
            if (!v || !v.closed || v.vertices.length!==area.vertices.length) conflict(area.name);
            for (i=0;i<v.vertices.length;i++) {
                if (!close(v.vertices[i],area.vertices[i]) ||
                    (v.inTangents && v.inTangents.length && !close(v.inTangents[i],[0,0])) ||
                    (v.outTangents && v.outTangents.length && !close(v.outTangents[i],[0,0]))) conflict(area.name);
            }
        }
        for (i=0;i<spec.steps.length;i++) if (spec.steps[i].id==='mix') {
            var mix=stepProp(f,spec.steps[i]);
            if (mix.numKeys || mix.expressionEnabled===false || mix.expressionError || mix.expression!==spec.steps[i].code)
                conflict(spec.name);
        }
    }
    function write(l,type,p) {
        var version=revisionFor(type,app.project.bitsPerChannel);
        var d=R.fx(type),backend=chooseBackend(l,d),r=recipe(type,p,l.containingComp,backend,version);
        var i,j,f,a,s,prop;
        l.adjustmentLayer=!r.field;
        if (r.field) {
            l.preserveTransparency=true;
            l.blendingMode=type==='ov-velvet-vignette' ? BlendingMode.MULTIPLY : BlendingMode.SCREEN;
        } else l.blendingMode=BlendingMode.NORMAL;
        eachDial(d,function (key,match) {
            var fx=add(l,match,label(d,key));
            fx.property(join(match,1)).setValue(p[key]);
        });
        if(version===19)layoutLight(l,r.groups);
        else for (i=0;i<r.groups.length;i++) {
            a=r.groups[i]; f=add(l,a.match,a.name);
            for (j=0;j<a.steps.length;j++) {
                s=a.steps[j]; prop=stepProp(f,s);
                if (s.code) expr(prop,s.code);
                else prop.setValue(s.v);
            }
            bindArea(l,a);
        }
        for(i=0;i<r.masks.length;i++){
            var item=r.masks[i],mask=l.property('ADBE Mask Parade').addProperty('ADBE Mask Atom');
            mask.name=item.name;mask.maskMode=MaskMode.ADD;
            expr(mask.property('ADBE Mask Shape'),item.shape);
            expr(mask.property('ADBE Mask Feather'),item.feather);
        }
        if (type==='ov-cocoa-gold-bokeh') bokeh(l,r);
        expr(l.property(TR).property(OP),r.opacity);
        if(version===9||version===19)lightChanges(l,r.groups,r.groups);
        // Keep the original expression schema for switches made on an
        // existing project, including attenuation changes after a hand edit.
        return (backend||'native')+'/'+version;
    }
    function read(l,type,p) {
        var d=R.fx(type);
        eachDial(d,function (key,match) {
            // Polling must never write controls or disable custom expressions.
            try {
                var x=control(l,d,key,match),v;
                if (x.expression || x.numKeys) return;
                v=x.value;
                if (match===COLOR && v && v.length===4) p[key]=v;
                if (match===SL && typeof v==='number' && isFinite(v)) p[key]=v;
            } catch (ignored) {}
        });
        delete p._doveSignal;
        return p;
    }
    function update(l,m,old,p,callbacks) {
        var d=R.fx(m.type),c=l.containingComp, tool=g.DoveBridge.tools, delta=[],i,j,x,t;
        var tag=m.heritageBackend||'',suffix=/^([^\/]*)\/([23456789]|19|[13][3468]|2[34678]|[67]6|123|128|166)$/.exec(tag);
        var version=suffix?Number(suffix[2]):1,backend=suffix?suffix[1]:tag;
        if((version===9||version===19) && (m.type!=='ov-soft-focus'||backend!=='native'))conflict('柔焦版本');
        if(version>=100 && m.type!=='gl-strobe-flash')conflict('频闪图层版本');
        if(version>=60 && d.family!=='signal')conflict('色阶通道版本');
        if(version>=20 && !R.data.lists[d.family])conflict('故障图层版本');
        if(version!==19 && (version%20)>=10 && !rasterCard(m.type))conflict('显像管图层版本');
        if(backend==='native'&&version>=3)backend='';
        if(backend!==''&&backend!=='channel'&&backend!=='chromatic')conflict('故障图层版本');
        var before=recipe(m.type,old,c,backend,version),after=recipe(m.type,p,c,backend,version);
        if(version===9||version===19)lightChanges(l,before.groups,after.groups);
        if (l.adjustmentLayer===after.field) conflict(m.type);
        if (after.field && l.preserveTransparency===false) conflict('保留透明度');
        eachDial(d,function (key,match) {
            if (close(p[key],old[key])) return;
            var prop=control(l,d,key,match);
            if (prop.numKeys || prop.expression) conflict(label(d,key));
            if (close(prop.value,p[key])) return;
            if (!close(prop.value,old[key])) conflict(label(d,key));
            delta.push({prop:prop,v:p[key]});
        });
        // Only an altered attenuation coefficient needs a new expression.
        // Pull each effect by matchName and instance name after ALL adds.
        for (i=0;i<after.groups.length;i++) {
            var prior=before.groups[i],next=after.groups[i];
            var scanChange=prior.area && prior.match==='ADBE Exposure2' &&
                (old.scanline_crt!==p.scanline_crt || old.scanlines!==p.scanlines ||
                 prior.steps[2].code!==next.steps[2].code);
            var polarChange=prior.area && prior.match===VR &&
                (old.rgbSplit!==p.rgbSplit || old.rgb_split!==p.rgb_split ||
                 old.signalSeed!==p.signalSeed || old.signalRate!==p.signalRate ||
                 prior.steps[5].code!==next.steps[5].code);
            var inverseChange=version>=20 && prior.match==='ADBE Invert' &&
                (old.color_invert!==p.color_invert || old.lumaInvert!==p.lumaInvert ||
                 prior.steps[0].code!==next.steps[0].code);
            if (scanChange || polarChange || inverseChange) {
                if (prior.area) checkArea(l,prior);
                var rasterFx=slot(l,prior.match,prior.name),rp,rs;
                if (rasterFx.enabled===false) conflict(prior.name);
                for(j=0;j<prior.steps.length;j++) {
                    rs=prior.steps[j];rp=stepProp(rasterFx,rs);
                    if (rp.numKeys || (rs.code ? rp.expressionEnabled===false || rp.expressionError || rp.expression!==rs.code :
                        !!rp.expression || !close(rp.value,rs.v))) conflict(prior.name);
                }
            }
            if (prior.area &&
                ((prior.match==='ADBE Mosaic' && (old.blockTear!==p.blockTear || old.block_corrupt!==p.block_corrupt)) ||
                 (prior.match==='ADBE Offset' && (old.bandWidth!==p.bandWidth || old.bandShift!==p.bandShift)) ||
                 (prior.match==='ADBE Motion Blur' && old.time_stutter!==p.time_stutter))) checkArea(l,prior);
            // The Echo and its RGB compensation are one calibrated pair.
            // A changed decay/operator must never receive a new coefficient.
            if (version>=4 && next.match==='ADBE Echo' &&
                (old.time_stutter!==p.time_stutter || prior.steps[5].code!==next.steps[5].code)) {
                var pair,part,slotFx,step0,ctrl;
                for (pair=i;pair<=i+1;pair++) {
                    part=before.groups[pair];slotFx=slot(l,part.match,part.name);
                    if (slotFx.enabled===false) conflict(part.name);
                    for (j=0;j<part.steps.length;j++) {
                        step0=part.steps[j];ctrl=stepProp(slotFx,step0);
                        if (ctrl.numKeys || (step0.code ? ctrl.expressionEnabled===false || ctrl.expression!==step0.code :
                            !!ctrl.expression || !close(ctrl.value,step0.v))) conflict(part.name);
                    }
                }
            }
            for (j=0;j<next.steps.length;j++) {
                x=next.steps[j];
                if (!x.code || x.code===prior.steps[j].code) continue;
                var f=slot(l,next.match,next.name), q=stepProp(f,x);
                if (f.enabled===false || q.numKeys || q.expressionEnabled===false || q.expression!==prior.steps[j].code) conflict(next.name);
                delta.push({prop:q,code:x.code});
            }
        }
        callbacks.place();
        for (i=0;i<delta.length;i++) {
            t=delta[i];
            if (t.code) tool.setE(t.prop,t.code);
            else tool.setV(t.prop,t.v);
        }
        callbacks.save();
        return l;
    }
    // The outer transition owns the strength envelope, the source frames and
    // all control dials. Reuse the native signal recipes without creating any
    // adjustment layers in the original composition.
    function analyzed(layer,type,p,guide) {
        var version=revisionFor(type,app.project.bitsPerChannel);
        var backend=chooseBackend(layer,R.fx(type)),r=recipe(type,p,layer.containingComp,backend,version,guide);
        var i,j,f,a,s,prop;
        for (i=0;i<r.groups.length;i++) {
            a=r.groups[i];f=add(layer,a.match,a.name);
            for (j=0;j<a.steps.length;j++) {
                s=a.steps[j];prop=stepProp(f,s);
                if (s.code) expr(prop,s.code);else prop.setValue(s.v);
            }
            bindArea(layer,a);
        }
        return (backend||'native')+'/'+version;
    }
    g.DoveHeritageWriter={write:write,read:read,update:update,field:field,recipe:recipe,analyzed:analyzed,revisionFor:revisionFor,
        light32:light32,lightChanges:lightChanges,addLight:addLight,depthSource:depthSource,depthLight:depthLight};
})($.global.__DoveBoot || $.global);

