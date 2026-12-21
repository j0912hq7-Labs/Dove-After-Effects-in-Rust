/* Continuous AE recipes. Never build an effect from the cut's two stills. */
(function (g) {
    var R=g.DoveHeritage, T=g.DoveBridge.tools, J=g.DoveJSON;
    var FX='ADBE Effect Parade', TR='ADBE Transform Group', SL='ADBE Slider Control', KNOBS='Dove Look';
    function own(o,key) { return o && Object.prototype.hasOwnProperty.call(o,key); }
    function bad(msg,code) { var e=Error(msg); e.code=code || 'NEEDS_REFRESH'; throw e; }
    function conflict() { bad('调节层已被手改，原动画已保留。请检查德芙特效合成。','CUSTOM_CURVE'); }
    function keyOf(name,i) {return name+'-'+('0000'+i).slice(-4);}
    function label(d) {return '德芙 · '+d[1];}
    function tr(l,key) {return l.property(TR).property('ADBE '+key);}
    function gainName(i) {return '故障联动 · '+(i+1);}
    function gainValue(mix,i) {return Math.round(mix.scale[i]*100000)/1000;}
    function register(types,order,pair) {
        var list=R.data.transitions,key;
        for (key in list) if (own(list,key)) {
            if (own(types,key)) bad('重复的转场编号。','ENGINE_MISSING');
            types[key]=list[key];order.push(key);
            if (list[key].pair) pair[key]=1;
        }
    }
    function validate(m,k,type) {
        var d=R.data.transitions[type],a=m.adapter,window=m.window;
        if (!d) bad('未注册的转场。','ENGINE_MISSING');
        if (a.picture!=='sequence' && (!a.stream || (d.pair && a.stream.kind!=='pairClips')))
            bad('当前镜头需要真实连续画面，请刷新转场重新取帧。');
        if (a.picture==='sequence') {
            var capture=m.stills,fd=k.out.frameDuration;
            if (!capture || window[0]<capture.first*fd-0.00001 || window[1]>capture.last*fd+0.00001)
                bad('调节后的窗口超过已取帧范围，请刷新。');
        }
        if (d.requiresAnalysis) {
            var info=m.data,required=d.requiresAnalysis;
            if (!k.data || !k.data[required] || !(k.data[required] instanceof FootageItem) ||
                k.data[required].footageMissing || !info || !info.frames || !info.sha ||
                !info.verifiedManifest || info.verifiedManifest!==info.sha.manifest ||
                !/^[0-9a-f]{64}$/.test(info.verifiedManifest) ||
                window[0]<info.frames[0]*k.out.frameDuration-0.00001 ||
                window[1]>info.frames[1]*k.out.frameDuration+0.00001)
                bad('缺少本次镜头的逐帧分析结果，请重新分析。','SILK_INCOMPLETE');
            if (d.signal) {
                var nativeMap=k.data[required],size=info.sizes && info.sizes[required];
                if (!(nativeMap.width>0 && nativeMap.height>0 && nativeMap.width<=2048 && nativeMap.height<=2048) ||
                    (size && (size[0]!==nativeMap.width || size[1]!==nativeMap.height)) ||
                    (a.writer && a.writer.fieldAsset && a.writer.fieldAsset!==nativeMap.id) ||
                    (nativeMap.useProxy || nativeMap.mainSource && nativeMap.mainSource.isStill===true))
                    bad('排序或运动序列尺寸异常，不能使用代理或静帧。','SILK_INCOMPLETE');
            }
        }
    }
    // Mask and depth sequences stay on the source clock at fractional frame
    // rates. For a split effect, clock is the matching side's remap function.
    function field(comp,footage,kind,m,h,clock) {
        var f=comp.layers.add(footage),fd=comp.frameDuration;
        var start=m.data.frames[0]*fd,span=(m.data.frames[1]-m.data.frames[0])*fd;
        f.name='Dove Data '+kind; f.startTime=0;
        if (f.audioEnabled) f.audioEnabled=false;
        h.set(tr(f,'Anchor Point'),[footage.width/2,footage.height/2]);
        h.set(tr(f,'Position'),[comp.width/2,comp.height/2]);
        h.set(tr(f,'Scale'),[100*comp.width/footage.width,100*comp.height/footage.height]);
        f.timeRemapEnabled=true; f.inPoint=0; f.outPoint=comp.duration;
        var code=clock || 'var sourceTime=time;';
        h.expression(f.property('ADBE Time Remapping'),code+'Math.max(0,Math.min('+T.num(span)+',sourceTime-('+T.num(start)+')))+'+T.num(fd/4)+';');
        return f;
    }
    function put(comp,source,name) {
        var l=comp.layers.add(source);
        l.name=name; l.startTime=0; l.inPoint=0; l.outPoint=comp.duration;
        if (l.audioEnabled) l.audioEnabled=false;
        return l;
    }
    function shape(l,points,name) {
        var mask=l.property('ADBE Mask Parade').addProperty('ADBE Mask Atom');
        var path=new Shape(),t=[],i;
        for (i=0;i<points.length;i++) t.push([0,0]);
        path.vertices=points;path.inTangents=t;path.outTangents=t;path.closed=true;
        mask.name=name;mask.maskMode=MaskMode.ADD;
        mask.property('ADBE Mask Shape').setValue(path);
        return mask;
    }
    function build(comp,m2,h,m,k) {
        var id=m2.type,p=m2.params,d=R.data.transitions[id],w=comp.width,b=comp.height,fd=comp.frameDuration;
        validate(m,k,id);
        var i,j,f,l,base,image,mask,reference,secondary,source=m2.inputA,other=m2.inputB;
        var knobs=comp.layers.addNull(comp.duration), names={}, spec, ctl;
        knobs.name=KNOBS;
        T.adopt(knobs,comp.parentFolder);
        for (i=0;i<d.defs.length;i++) {
            spec=d.defs[i];
            if (spec[0]==='facetCount' || spec[0]==='facetSeed') continue;
            names[spec[0]]=label(spec);
            ctl=h.effect(knobs,SL,label(spec));
            h.set(ctl.property(keyOf(SL,1)),p[spec[0]]);
        }
        var start=m2.timePlan.start,span=m2.timePlan.end-start,cut=m.cut;
        var scale=Math.max(w,b)/1920,small=Math.min(w,b),diag=Math.sqrt(w*w+b*b);
        var size=T.num(scale),x=T.num(w/2),y=T.num(b/2),center='['+x+','+y+']';
        var prefix=m2.strengthCode+g.DoveCurve.code(p.curve)+'\n'+
            'var U=Math.max(0,Math.min(1,(time-('+T.num(start)+'))/'+T.num(span)+')),P=Math.max(0,Math.min(1,C(U))),'+
            'S=time<'+T.num(cut)+'?1:-1,K='+size+',W=thisComp.width,H=thisComp.height;';
        var warm=[1,0.78,0.45,1], layoutSource='', backend='',vectorComp=null,lagComp=null,fieldId=0,lagId=0;
        function knob(k0) {
            if (!own(names,k0)) bad('转场参数不存在 '+k0,'BAD_REQUEST');
            return 'thisComp.layer("'+KNOBS+'").effect('+J.stringify(names[k0])+')(1)';
        }
        function expr(prop,body) {
            if (!prop || prop.canSetExpression===false) bad('当前 AE 不支持该参数表达式。','ENGINE_MISSING');
            h.expression(prop,prefix+body+';');
        }
        function effect(layer,match,title) {
            f=h.effect(layer,match,'德芙 · '+title);
            if (!f) bad('当前 AE 缺少效果 '+match,'ENGINE_MISSING');
            return f;
        }
        function prop(n) {
            var result=f.property(keyOf(f.matchName,n));
            if (!result) bad('缺少效果属性 '+keyOf(f.matchName,n),'ENGINE_MISSING');
            return result;
        }
        function set(n,v) { h.set(prop(n),v); }
        function ex(n,body) {expr(prop(n),body);}
        function mix(body) {
            var group=f.property('ADBE Effect Built In Params');
            var opacity=group && group.property('ADBE Effect Mask Opacity');
            if (!opacity) bad('无法独立调节效果不透明度。','ENGINE_MISSING');
            expr(opacity,'Math.min(100,Math.max(0,'+body+'))');
        }
        function tile(layer,rx,ry) {
            effect(layer,'CC RepeTile','镜像补边');
            set(1,Math.min(20000,Math.ceil(rx)));set(2,Math.min(20000,Math.ceil(rx)));
            set(3,Math.min(20000,Math.ceil(ry)));set(4,Math.min(20000,Math.ceil(ry)));
            set(5,4);set(6,0);
        }
        function transform(layer,amount,rotation,position,pivot,wide) {
            effect(layer,'ADBE Geometry2','镜头变换');
            if (pivot) ex(1,pivot);else set(1,[w/2,b/2]);
            if (position || pivot) ex(2,position || pivot);else set(2,[w/2,b/2]);
            set(11,wide?0:1);
            if (amount)ex(3,amount);
            if (wide)ex(4,wide);
            if (rotation)ex(7,rotation);
            set(9,0);set(10,0);set(12,2);
        }
        function directional(layer,degrees,body) {
            effect(layer,'ADBE Motion Blur','方向拖影');ex(1,degrees);ex(2,'Math.max(0,Math.min(980,'+body+'))');
        }
        function radial(layer,amount,pivot) {
            effect(layer,'CC Radial Fast Blur','径向拖影');
            if (pivot)ex(1,pivot);else set(1,[w/2,b/2]);
            ex(2,'Math.max(0,Math.min(100,'+amount+'))');set(3,1);
        }
        function soft(layer,amount) {
            effect(layer,'ADBE Gaussian Blur 2','柔和散射');ex(1,'Math.max(0,'+amount+')');set(3,1);
        }
        function lens(layer,amount,guide) {
            effect(layer,'ADBE Camera Lens Blur','光圈虚化');
            ex(1,'Math.min(500,Math.max(0,'+amount+'))');set(3,4);ex(4,knob('lensRound'));
            if (guide) {set(10,guide.index);ex(13,knob('lensDistance')+'/100');}
            if (own(names,'moveHalo')) {ex(17,'0.32*'+knob('moveHalo')+'*E');set(18,0.68);}
            set(21,1);
        }
        function optics(layer,amount) {
            effect(layer,'ADBE Optics Compensation','反向镜头畸变');set(2,1);ex(1,'Math.min(165,Math.max(0,'+amount+'))');
        }
        function exposure(layer,delta) {
            effect(layer,'ADBE Exposure2','曝光');ex(3,delta);
        }
        function glow(layer,amount,radius) {
            effect(layer,'ADBE Glo2','琥珀光晕');set(1,2);set(2,176);
            set(3,Math.min(950,radius*scale));ex(4,amount);
            set(7,2);set(12,warm);set(13,[0.82,0.37,0.14,1]);
        }
        function sweep(layer,radians,width,power) {
            effect(layer,'CC Light Sweep','掠光');
            ex(1,'[W*(0.06+0.88*P),H*0.5]');ex(2,radians);ex(4,'Math.min(4000,'+width+')');
            ex(5,power);ex(6,'0.24*('+power+')');set(8,warm);
        }
        function chroma(layer,power) {
            var vr='Mettle SkyBox Chromatic Aberrat';
            if (!g.DoveBridge.gpuOff() && layer.property(FX).canAddProperty(vr)) {
                effect(layer,vr,'光谱色散');set(9,0);set(2,1);set(3,[w/2,b/2]);set(5,0);set(7,58);
                ex(4,'-0.12*('+power+')');ex(6,'0.12*('+power+')');
                backend='chromatic';
            } else {
                effect(layer,'ADBE Channel Blur','色散柔化 · CPU');set(5,1);set(6,2);
                ex(1,'0.10*K*('+power+')');ex(3,'0.04*K*('+power+')');
                backend='channel';
            }
        }
        function bend(layer,amount,mesh) {
            effect(layer,'ADBE Turbulent Displace','流动变形');
            ex(2,amount);set(3,Math.max(2,Math.min(1000,mesh*scale)));set(5,1.8);ex(6,'320*P');
        }
        function displacement(layer,guide,dx,dy) {
            effect(layer,'ADBE Displacement Map','逐帧位移');
            set(1,guide.index);set(2,5);set(4,5);set(6,2);set(7,1);
            ex(3,dx);ex(5,dy);
        }
        function motionField(layer,str) {
            if (!k.data || !k.data.motion || !m.data || !m.data.frames) return;
            var mv=field(comp,k.data.motion,'motion',m,h,null);mv.enabled=false;
            displacement(layer,mv,str,'0.58*('+str+')');
        }
        function matteLayer(compRef,clock) {
            var layer=field(compRef,k.data.mask,'subject',m,h,clock);
            effect(layer,'ADBE Invert','反选主体');ex(2,'100*(1-'+knob('maskInvert')+')');
            // Minimax supports both contraction and dilation of a luma map.
            effect(layer,'ADBE Minimax','主体收边');
            ex(1,knob('maskContract')+'>0?1:2');ex(2,'Math.round(Math.abs('+knob('maskContract')+')*K)');
            soft(layer,knob('maskSoft')+'*K');
            bend(layer,'0.10*K*'+knob('maskOrganic'),44);
            return layer;
        }
        function matte(layer,clock,inverted) {
            var mask=matteLayer(comp,clock);
            T.setMatte(layer,mask,inverted?TrackMatteType.LUMA_INVERTED:TrackMatteType.LUMA);
            return mask;
        }
        function angle() {return '('+knob('moveAngle')+'*Math.PI/180)';}
        function focus() {return '[W*'+knob('lensX')+'/100,H*'+knob('lensY')+'/100]';}
        function swing(distance,extra) {
            return 'var a='+angle()+',v='+distance+';[W*0.5+Math.cos(a)*v'+(extra || '')+',H*0.5+Math.sin(a)*v]';
        }
        function pieces() {
            var setOf=R.layout(id,p,m2.layout),cells=setOf.cells,poly,coords,originX,originY,maskPiece,part;
            var fracture=id==='voronoi-shatter', glass=id==='crystal-facet',a,dx,dy,rotation,spread;
            layoutSource=setOf.source;
            base=put(comp,glass?source:other,'德芙 · 底片');
            for (i=0;i<cells.length;i++) {
                poly=cells[i];coords=[];originX=0;originY=0;
                for (j=0;j<poly.length;j++) {
                    coords.push([w*poly[j][0],b*poly[j][1]]);
                    originX+=coords[j][0]/poly.length;originY+=coords[j][1]/poly.length;
                }
                part=put(comp,source,'德芙 · 分块 '+(i+1));
                maskPiece=shape(part,coords,'区域 '+(i+1));
                h.set(maskPiece.property('ADBE Mask Offset'),0.65);
                var jitter=((i+1)*137+p.facetSeed*37)%101/100;
                if (glass) {
                    a=6.2831853*jitter;
                    dx=T.num(Math.cos(a)*small*0.0011);dy=T.num(Math.sin(a)*small*0.0011);
                    var move='var v=E*'+knob('facetTravel')+';';
                    expr(tr(part,'Position'),move+'['+x+'+('+dx+')*v,'+y+'+('+dy+')*v]');
                    expr(tr(part,'Opacity'),'Math.min(100,82*E)');
                } else if (fracture) {
                    h.set(tr(part,'Anchor Point'),[originX,originY]);
                    a=Math.atan2(originY-b/2,originX-w/2)+0.55*(jitter-0.5);
                    spread=diag*(0.55+0.62*jitter);
                    dx=T.num(spread*Math.cos(a));dy=T.num(spread*Math.sin(a));
                    var flight='var v=Math.pow(Math.max(0,(P-'+T.num(jitter*0.14)+')/(1-'+T.num(jitter*0.14)+')),1.55)*'+knob('facetTravel')+'/60;';
                    expr(tr(part,'Position'),flight+'['+T.num(originX)+'+('+dx+')*v,'+T.num(originY)+'+('+dy+')*v]');
                    rotation=T.num((jitter-0.5)*3);
                    expr(tr(part,'Rotate Z'),flight+'v*('+rotation+')*'+knob('facetRoll'));
                    expr(tr(part,'Opacity'),'100*Math.max(0,Math.min(1,(1-P)*4))');
                } else {
                    var order=0.45*originX/w+0.55*jitter;
                    expr(tr(part,'Opacity'),'var gap=0.86*'+knob('facetDelay')+'/100,x0='+T.num(order)+'*gap;'+
                        'var q=Math.min(1,Math.max(0,(P-x0)/(1-gap)));100*(1-q*q*(3-2*q))');
                }
            }
            if (glass) {
                var adj=put(comp,source,'德芙 · 棱面色散');
                adj.adjustmentLayer=true;
                chroma(adj,knob('moveChroma')+'*E');
            }
            return base;
        }
        function drips(layer) {
            var mask=shape(layer,[[0,0],[w,0],[w,b],[0,b]],'德芙 · 流动边界');
            var formula='var n=Math.max(2,Math.min(18,Math.round('+knob('drips')+'))),dense='+knob('viscosity')+'/100;'+
                'var y0=H*(1.72*P-0.36),amp=H*(0.08+0.22*dense)*Math.pow(Math.sin(P*Math.PI),2),'+
                'verts=[[-8,-H],[W+8,-H]],ins=[[0,0],[0,0]],outs=[[0,0],[0,0]];'+
                'for(var j=n*2;j>=0;j--){var ax=(W+16)*j/(2*n)-8,ay=y0+amp*((j%2===1?0.74:0.08)+0.23*Math.sin(2.31*j+P*4));'+
                'verts.push([ax,ay]);ins.push([j===2*n?0:W/(5*n),0]);outs.push([j===0?0:-W/(5*n),0]);}'+
                'createPath(verts,ins,outs,true)';
            expr(mask.property('ADBE Mask Shape'),formula);
            h.set(mask.property('ADBE Mask Feather'),[4*scale,4*scale]);
            glow(layer,knob('moveHalo')+'*E/100',42);
            chroma(layer,knob('moveChroma')+'*E');
        }
        function ghosts() {
            var ghost,guide,delay,remap,offset,first=T.num(start),position;
            for (var index=2;index>=1;index--) {
                ghost=put(comp,source,'德芙 · 主体分身 '+index);
                delay='var delay='+index+'*thisComp.frameDuration*Math.round('+knob('echoFrames')+');';
                remap=delay+'var sourceTime=Math.max('+first+',time-delay);';
                ghost.timeRemapEnabled=true;
                h.expression(ghost.property('ADBE Time Remapping'),remap+'sourceTime;');
                guide=matte(ghost,remap,false);
                offset=T.num(w*0.0018*(index===1?1:-1));
                position='[W/2+('+offset+')*'+knob('facetTravel')+'*E,H/2]';
                expr(tr(ghost,'Position'),position);
                expr(tr(guide,'Position'),position);
                expr(tr(ghost,'Opacity'),delay+'time-delay<'+first+'-0.00001?0:E*'+knob('echoMix')+'*'+(index===1?'0.68':'0.42'));
            }
        }
        function mapComp(raw,suffix) {
            var made=T.newComp(comp.parentFolder,comp,m.assets.stamp+suffix);
            h.ownItem(made);
            made.width=Math.max(4,raw.width);made.height=Math.max(4,raw.height);
            made.resolutionFactor=[1,1];made.motionBlur=false;
            return made;
        }
        function gray(layer) {
            var neutral=128/255;
            effect(layer,'ADBE Fill','运动零点');set(2,[neutral,neutral,neutral,1]);
        }
        function flowLayers(raw) {
            // R/G are signed displacements around 128, B is confidence.
            // Composite against the neutral vector using B as alpha. Spatial
            // and temporal displacement then use the same confidence gate.
            vectorComp=mapComp(raw,'_FlowVector');
            var zero=field(vectorComp,raw,'zero',m,h,null);gray(zero);
            var data=field(vectorComp,raw,'direction',m,h,null);
            effect(data,'ADBE Shift Channels','可信运动');set(1,4);set(2,2);set(3,3);set(4,2);
            // Difference from mid-gray is the unsigned local motion. Apply
            // contrast before mapping static to mid-gray and motion to dark.
            // The unchanged vector is kept in a separate, small composition.
            lagComp=mapComp(raw,'_FlowTime');
            put(lagComp,vectorComp,'德芙 · 运动分量');
            var base=put(lagComp,vectorComp,'德芙 · 运动绝对值');
            gray(base);base.blendingMode=BlendingMode.DIFFERENCE;
            var clockLayer=put(lagComp,vectorComp,'德芙 · 运动速度');
            clockLayer.adjustmentLayer=true;
            effect(clockLayer,'ADBE Exposure2','速度范围');set(3,2);
            effect(clockLayer,'ADBE Tint','运动延迟');set(1,[0.5,0.5,0.5,1]);set(2,[0,0,0,1]);set(3,100);
        }
        function signalLayer() {
            var list=R.data.lists[d.family],mix=R.resolveMix(d.signal,p,p._doveSignal),j,ctl;
            var raw=k.data[d.requiresAnalysis],map,lag=null;
            var guide={first:start,last:m2.timePlan.end,knob:knob};
            for (j=0;j<list.length;j++) {
                ctl=h.effect(knobs,SL,gainName(j));
                h.set(ctl.property(keyOf(SL,1)),gainValue(mix,j));
            }
            guide.gain=function (i) {
                return '(0.0001*thisComp.layer("'+KNOBS+'").effect('+J.stringify(gainName(i))+')(1))';
            };
            // A local blend gates every signal channel once, even those
            // with discrete effect properties such as Mosaic and Posterize.
            put(comp,source,'德芙 · 未处理连续镜头');
            var signal=put(comp,source,'德芙 · '+d.name);
            if (d.requiresAnalysis==='motion') {
                flowLayers(raw);
                map=put(comp,vectorComp,'Dove Data motion');
                lag=put(comp,lagComp,'Dove Data local time');lag.enabled=false;
                guide.lag=lag;lagId=lag.id;
            } else map=field(comp,raw,'sort',m,h,null);
            map.enabled=false;fieldId=map.id;
            guide.vector={index:map.index,width:raw.width,height:raw.height};
            backend=g.DoveHeritageWriter.analyzed(signal,d.signal,p,guide);
            expr(tr(signal,'Opacity'),'100*E');
            return signal;
        }
        if (d.signal) image=signalLayer();
        else if (d.layout) image=pieces();
        else if (id==='roto-glow-edge') {
            image=matteLayer(comp,null);
            image.name='德芙 · 主体光边';
            effect(image,'ADBE Find Edges','主体轮廓');set(1,1);
            effect(image,'ADBE Minimax','光边宽度');set(1,2);
            ex(2,'Math.round('+knob('maskWidth')+'*K/2)');
            effect(image,'ADBE Tint','轮廓光色');set(1,[0,0,0,1]);set(2,warm);set(3,100);
            glow(image,knob('moveHalo')+'*E/46',42);
            expr(tr(image,'Opacity'),'E*'+knob('moveHalo'));
        } else if (id==='roto-cutout') {
            image=put(comp,source,'德芙 · 背景相减');
            matte(image,null,true);
            expr(tr(image,'Opacity'),'E*'+knob('maskRemove'));
        } else if (id==='roto-bg-blur') {
            base=put(comp,source,'德芙 · 虚化背景');
            lens(base,knob('lensSize')+'*K*E',null);
            image=put(comp,source,'德芙 · 清晰主体');
            matte(image,null,false);
        } else if (id==='roto-clone-echo') {
            image=put(comp,source,'德芙 · 原始镜头');
            ghosts();
        } else if (id==='roto-glass-cloak') {
            base=put(comp,source,'德芙 · 前镜头');
            secondary=put(comp,other,'德芙 · 后镜头');
            expr(tr(secondary,'Opacity'),'var t=Math.max(0,Math.min(1,(P-0.44)/0.56));100*t*t*(3-2*t)');
            image=put(comp,other,'德芙 · 主体折射');
            matte(image,m2.clockB,false);
            bend(image,knob('meltDepth')+'*K*E',86);
            optics(image,'0.37*'+knob('meltDepth')+'*E');
            glow(image,knob('moveHalo')+'*E/56',42);
            expr(tr(image,'Opacity'),'100*Math.min(1,P*3.4)');
        } else if (id==='molten-cocoa-pour') {
            base=put(comp,source,'德芙 · 前镜头');
            image=put(comp,other,'德芙 · 可可显影');
            drips(image);
        } else if (d.pair) {
            base=put(comp,other,'德芙 · 后镜头');
            image=put(comp,source,'德芙 · 前镜头');
            if (id==='paper-fold-3d') {
                effect(image,'CC Page Turn','翻页');
                ex(1,'[W*(1.32-1.68*P),H*(0.88-0.78*P)]');
                ex(2,knob('foldAngle'));ex(3,'Math.max(4,Math.min(1000,K*'+knob('foldRadius')+'))');
                set(4,-54);ex(9,knob('foldBack'));set(6,[0.91,0.84,0.74,1]);
            } else if (id==='louver-shutter') {
                effect(image,'ADBE Venetian Blinds','百叶光栅');
                ex(1,'100*P');ex(2,knob('foldAngle'));ex(3,'Math.max(1,Math.round(K*'+knob('moveWidth')+'))');
                ex(4,'K*'+knob('foldFeather'));
            } else if (id==='liquid-glass') {
                tile(image,160*scale,160*scale);
                optics(image,'62*('+knob('moveIor')+'-1)*E');
                effect(image,'ADBE Linear Wipe','琉璃交界');ex(1,'100*P');ex(2,knob('moveAngle'));set(3,100*scale);
                bend(image,'K*'+knob('meltDepth')+'*E',108);
                chroma(image,knob('moveChroma')+'*E');
            } else bad('当前没有可用的双镜头写入器。','ENGINE_MISSING');
        } else {
            image=put(comp,source,'德芙 · '+d.name);
            var distance,flow,stretch,sizeX,sizeY,pivot,s;
            if (id==='dove-silk-glide') {
                transform(image,'100+E*'+knob('moveZoom'));
                optics(image,knob('moveBend')+'*E');
                radial(image,knob('moveBlur')+'*E');
                soft(image,knob('moveSoft')+'*K*E');
                motionField(image,'10*K*E');
            } else if (id==='dove-silk-ribbon') {
                tile(image,128*scale,128*scale);
                effect(image,'ADBE Wave Warp','丝带');
                set(1,1);ex(2,'0.56*K*E*'+knob('meltDepth'));ex(3,'K*(168+4*'+knob('moveSoft')+')');
                ex(4,knob('moveAngle'));set(5,0);ex(7,'310*P');
                directional(image,knob('moveAngle')+'+90','0.48*K*E*'+knob('moveBlur'));
                sweep(image,knob('moveAngle'),'K*(64+1.7*'+knob('moveSoft')+')','0.62*E*'+knob('moveHalo'));
            } else if (id==='elastic-chocolate-snap') {
                tile(image,0.41*w,0.41*b);
                stretch='var q=1+0.0025*E*'+knob('moveBounce')+'*Math.sin(3*Math.PI*P),'+
                    'r=100+E*'+knob('moveZoom')+',a='+angle()+',v=1+(q-1)*Math.cos(2*a);';
                sizeX=stretch+'r*v';sizeY=stretch+'r/v';
                transform(image,sizeY,null,swing('W*0.00055*'+knob('moveBounce')+'*E*Math.sin(3*Math.PI*P)'),null,sizeX);
                radial(image,knob('moveBlur')+'*E');
            } else if (id==='elastic-slide') {
                tile(image,diag*0.28,diag*0.28);
                distance='Math.min(W,H)*0.003*'+knob('moveTravel')+'*E*(S+0.004*'+knob('moveBounce')+'*Math.sin(P*4*Math.PI))';
                transform(image,'100+4*E',null,swing(distance));
            } else if (id==='golden-caramel-flare') {
                sweep(image,knob('moveAngle'),'K*'+knob('moveWidth'),'0.42*'+knob('movePower')+'*E');
                glow(image,knob('moveHalo')+'*E/100',44);
                exposure(image,'0.0032*'+knob('movePower')+'*E');
                directional(image,knob('moveAngle')+'+90','K*'+knob('moveBlur')+'*E');
            } else if (id==='meltflow-blur') {
                tile(image,240*scale,240*scale);
                bend(image,'0.65*K*E*'+knob('meltDepth'),94);
                effect(image,'CC Vector Blur','流向拖影');
                ex(2,'K*E*'+knob('moveBlur')+'*0.26');ex(3,knob('moveAngle'));set(4,12);
            } else if (id==='whip-pan-l' || id==='whip-tilt-u' || id==='whip-tilt-d') {
                tile(image,small*0.66,small*0.66);
                distance='Math.min(W,H)*0.0036*'+knob('moveTravel')+'*E*S';
                var residual='';
                if (id==='whip-tilt-d') {
                    distance+='*(0.65+0.70*P)';
                    residual='+K*E*9*Math.sin(2*Math.PI*'+knob('moveHz')+'*(time-'+T.num(start)+'))';
                    optics(image,'38*E');
                }
                transform(image,'100+9*E',null,swing(distance,residual));
                directional(image,knob('moveAngle')+'+90','K*E*'+knob('moveBlur')+'*1.65');
                chroma(image,knob('moveChroma')+'*E');
                if (id==='whip-tilt-u')exposure(image,'0.30*E');
            } else if (id==='zoom-pull' || id==='superzoom-dive') {
                pivot=focus();
                if (id==='zoom-pull') {
                    // A bounded zoom-out needs reflected picture outside the
                    // sensor. The second half re-enters from a wider crop.
                    tile(image,w*1.15,b*1.15);
                    s='100*Math.exp(-0.006*'+knob('moveZoom')+'*E*S)';
                    transform(image,s,null,null,pivot);
                } else {
                    tile(image,diag*0.40,diag*0.40);
                    s='100*Math.exp(0.006*'+knob('moveZoom')+'*E)';
                    transform(image,s,knob('moveRoll')+'*E*S',null,pivot);
                }
                radial(image,knob('moveBlur')+'*E',pivot);
            } else if (id==='spin-vortex') {
                tile(image,(diag-w)/2+32*scale,(diag-b)/2+32*scale);
                transform(image,'100+6*E','0.5*'+knob('spinTurn')+'*E*S');
                effect(image,'ADBE Twirl','漩涡');
                ex(1,knob('moveBend')+'*E*S');set(2,85);set(3,[w/2,b/2]);
                effect(image,'ADBE Radial Blur','旋转拖影');
                ex(1,'0.18*'+knob('moveBlur')+'*E');set(2,[w/2,b/2]);set(3,1);
            } else if (id==='optics-fisheye') {
                pivot=focus();
                tile(image,120*scale,120*scale);
                optics(image,'1.42*'+knob('moveBend')+'*E');
                effect(image,'CC Lens','凸透镜');
                ex(1,pivot);ex(2,'Math.max(120,260-115*E)');
                ex(3,'-0.32*'+knob('moveBend')+'*E');mix('100*E');
                transform(image,'100+20*E');
                radial(image,knob('moveBlur')+'*E',pivot);
                chroma(image,knob('moveChroma')+'*E');
            } else if (id==='bokeh-rack') {
                reference=null;
                if (k.data && k.data.depth && m.data && m.data.frames) {
                    reference=field(comp,k.data.depth,'depth',m,h,null);reference.enabled=false;
                }
                transform(image,'100+E*'+knob('moveZoom'));
                lens(image,'K*E*'+knob('lensSize')+'*(1-0.42*Math.abs(P-'+knob('lensDistance')+'/100))',reference);
            } else if (id==='anamorphic-halation') {
                tile(image,512*scale,54*scale);
                directional(image,'90','K*'+knob('moveBlur')+'*E*(0.65+0.018*'+knob('moveShutter')+')');
                glow(image,knob('moveHalo')+'*E/62',82);
                sweep(image,'90','32*K','0.38*'+knob('moveHalo')+'*E');
                exposure(image,knob('moveExposure')+'*E');
            } else if (id==='ripple-wave') {
                tile(image,72*scale,72*scale);
                effect(image,'ADBE Ripple','同心水波');
                ex(1,'Math.min(100,18+110*P)');ex(2,focus());set(4,0);
                ex(5,knob('waveLength'));ex(6,'Math.min(380,0.58*K*E*'+knob('meltDepth')+')');
                ex(7,'360*'+knob('moveHz')+'*(time-'+T.num(start)+')');
            } else if (id==='pixel-sort-melt') {
                secondary=put(comp,source,'德芙 · 明部拉丝');
                effect(secondary,'ADBE Minimax','亮纹延展');set(1,2);set(4,3);
                ex(2,'Math.round(0.48*K*E*'+knob('flowStreak')+')');
                directional(secondary,'0','K*E*'+knob('moveBlur')+'*1.6');
                reference=put(comp,source,'德芙 · 亮度分区');
                effect(reference,'ADBE Threshold2','明暗分界');ex(1,knob('flowGate')+'/100');
                soft(reference,'4*K');
                T.setMatte(secondary,reference,TrackMatteType.LUMA);
                motionField(secondary,'K*E*18');
            } else if (id==='shutter-drag') {
                effect(image,'ADBE Echo','慢门取样');
                ex(1,'-thisComp.frameDuration*(0.25+0.0065*'+knob('moveShutter')+')');
                set(2,3);set(3,1);set(4,0.68);set(5,7);
                mix(knob('echoMix')+'*E');
                directional(image,knob('moveAngle')+'+90','K*E*'+knob('moveBlur')+'*(0.3+0.01*'+knob('moveShutter')+')');
            } else if (id==='depth-parallax-dive') {
                reference=field(comp,k.data.depth,'depth',m,h,null);reference.enabled=false;
                tile(image,130*scale,130*scale);
                flow='K*E*'+knob('depthTravel')+'*S';
                displacement(image,reference,flow+'*Math.cos('+angle()+')',flow+'*Math.sin('+angle()+')');
                transform(image,'100+E*'+knob('moveZoom'));
                radial(image,'E*'+knob('moveBlur'));
            } else bad('当前没有可用的连续镜头写入器。','ENGINE_MISSING');
        }
        var report={schema:33,type:id,outputLayerId:image.id,controlsId:knobs.id,sourceLayout:layoutSource,backend:backend};
        if (d.signal) {
            report.fieldId=fieldId;report.lagId=lagId;
            report.fieldSource=vectorComp?vectorComp.id:k.data.sort.id;
            report.fieldAsset=k.data[d.requiresAnalysis].id;
        }
        if (vectorComp && lagComp) {
            report.vectorId=vectorComp.id;report.clockId=lagComp.id;
            report.vectorGraph=signature(vectorComp);report.clockGraph=signature(lagComp);
        }
        return report;
    }
    // Run once, immediately after the proxy null has been inserted. The
    // native layer-index controls must follow those precise new IDs.
    function bindFields(comp,r,verifyOnly) {
        if (!r || !r.fieldId) return;
        function match(id) {
            var x=null;
            for (var i=1;i<=comp.numLayers;i++) if (comp.layer(i).id===id) {
                if (x) conflict();
                x=comp.layer(i);
            }
            if (!x) conflict();
            return x;
        }
        var image=match(r.outputLayerId),effects=image.property(FX);
        function bind(name,layerId,sourceId) {
            var layer=match(layerId),fx=null,i;
            if (layer.enabled || !layer.source || layer.source.id!==sourceId) conflict();
            for (i=1;i<=effects.numProperties;i++) if (effects.property(i).matchName===name) {
                if (fx) conflict();
                fx=effects.property(i);
            }
            if (!fx) conflict();
            var target=fx.property(keyOf(name,1));
            if (!target || target.numKeys) conflict();
            if (target.value!==layer.index) {
                if (verifyOnly) conflict();
                target.setValue(layer.index);
            }
            if (target.value!==layer.index || comp.layer(target.value).id!==layerId) conflict();
        }
        bind('ADBE Displacement Map',r.fieldId,r.fieldSource);
        if (r.lagId) bind('ADBE Time Displacement',r.lagId,r.clockId);
    }
    // A structural rebuild is allowed only if it will not discard an edited
    // layer, effect graph, animation or mask. Read fixed properties only,
    // never sample time-varying expressions or request a rendered frame.
    function signature(comp,includeVectors) {
        var hash=2166136261,i,l;
        function push(value) {
            var s=String(value)+'|',index;
            for (index=0;index<s.length;index++) {
                hash^=s.charCodeAt(index);
                hash=(hash+(hash<<1)+(hash<<4)+(hash<<7)+(hash<<8)+(hash<<24))>>>0;
            }
        }
        function group(x,dial) {
            if (!x) return;
            push(x.matchName);push(x.name);push(x.enabled);
            if (x.numProperties) {
                for (var k0=1;k0<=x.numProperties;k0++) group(x.property(k0),dial);
                return;
            }
            try {
                if (x.numKeys) {push('keys');push(x.numKeys);
                    if(includeVectors && x.keyTime && x.keyValue)for(var j=1;j<=x.numKeys;j++){
                        push(x.keyTime(j));push(x.keyValue(j));
                    }
                    return;}
                if (x.expression) {push(x.expressionEnabled);push(x.expression);return;}
                if (dial) return;
                var v=x.value;
                if (v && v.vertices) { push(v.vertices);push(v.inTangents);push(v.outTangents); }
                else if (typeof v==='number' || typeof v==='boolean' || v instanceof Array) push(v);
            } catch (ignoreCustom) {}
        }
        for (i=1;i<=comp.numLayers;i++) {
            l=comp.layer(i);
            push(l.id);push(l.name);push(l.enabled);push(l.blendingMode);
            push(l.inPoint);push(l.outPoint);push(l.source ? l.source.id : 0);
            group(l.property(FX),l.name===KNOBS);
            group(l.property(TR),false);group(l.property('ADBE Mask Parade'),false);
            if(includeVectors) {
                push(l.startTime);push(l.stretch);push(l.motionBlur);push(l.guideLayer);
                push(l.adjustmentLayer);push(l.solo);push(l.preserveTransparency);
                push(l.parent?l.parent.id:0);push(l.trackMatteType);
                if(l.trackMatteLayer)push(l.trackMatteLayer.id);
                if(l.matchName==='ADBE Vector Layer')group(l.property('ADBE Root Vectors Group'),false);
            }
            if (l.timeRemapEnabled) group(l.property('ADBE Time Remapping'),false);
        }
        return String(hash);
    }
    function current(comp,m) {
        var writer=m.adapter.writer;
        if (!comp || !writer || !writer.protectedGraph || writer.protectedGraph!==signature(comp)) conflict();
        if (writer.vectorId || writer.clockId) {
            var v=app.project.itemByID(writer.vectorId),t=app.project.itemByID(writer.clockId);
            if (!v || !t || signature(v)!==writer.vectorGraph || signature(t)!==writer.clockGraph) conflict();
        }
        return true;
    }
    function edit(host,m,comp,p,structural,incoming) {
        var a=m.adapter,def=R.data.transitions[a.type],writer=a.writer,controls,fx,prop,i,j,spec,key;
        var delta=[],oldComment=host.comment,previous=a.params,graphChanged=!!structural;
        if (!writer || !comp) conflict();
        if (def.signal) bindFields(comp,writer,true);
        for (i=1;i<=comp.numLayers;i++) {
            var l=comp.layer(i);
            if (l.id===writer.controlsId && l.name===KNOBS) controls=l;
        }
        if (!controls) conflict();
        var group=controls.property(FX);
        for (i=0;i<def.defs.length;i++) {
            spec=def.defs[i];key=spec[0];
            if (key==='facetCount' || key==='facetSeed') {
                if (p[key]!==previous[key]) graphChanged=true;
                continue;
            }
            fx=null;
            for (j=1;j<=group.numProperties;j++) {
                var dial=group.property(j);
                if (dial.name!==label(spec)) continue;
                if (fx || dial.matchName!==SL || dial.enabled===false) conflict();
                fx=dial;
            }
            if (!fx) conflict();
            prop=fx.property(keyOf(SL,1));
            if (!prop || prop.numKeys || prop.expression || Math.abs(prop.value-previous[key])>0.0001) {
                if (p[key]!==previous[key] || graphChanged) conflict();
                continue;
            }
            if (p[key]!==previous[key]) delta.push({prop:prop,was:prop.value,next:p[key]});
        }
        if (def.signal) {
            var prior=R.resolveMix(def.signal,previous),target=R.resolveMix(def.signal,p,incoming);
            for (i=0;i<prior.scale.length;i++) {
                var left=gainValue(prior,i),right=gainValue(target,i);
                fx=null;
                for (j=1;j<=group.numProperties;j++) {
                    var gainDial=group.property(j);
                    if (gainDial.name!==gainName(i)) continue;
                    if (fx || gainDial.matchName!==SL || gainDial.enabled===false) conflict();
                    fx=gainDial;
                }
                if (!fx) conflict();
                prop=fx.property(keyOf(SL,1));
                if (!prop || prop.numKeys || prop.expression || Math.abs(prop.value-left)>0.0001) {
                    if (left!==right || graphChanged) conflict();
                } else if (left!==right) delta.push({prop:prop,was:prop.value,next:right});
            }
        }
        if (graphChanged) {current(comp,m);return false;}
        if (!delta.length) return true;
        try {
            for (i=0;i<delta.length;i++) delta[i].prop.setValue(delta[i].next);
            var next={},k;
            for (k in previous) if (own(previous,k))next[k]=previous[k];
            for (k in p) if (own(p,k))next[k]=p[k];
            a.params=next;
            g.DoveBridge.save(host,m);
        } catch (failure) {
            a.params=previous;
            var restored=true;
            for (j=Math.min(i,delta.length-1);j>=0;j--) {
                try {delta[j].prop.setValue(delta[j].was);} catch (restoreDial) {restored=false;}
            }
            try {if (host.comment!==oldComment)host.comment=oldComment;} catch (restoreComment) {restored=false;}
            failure.rolledBack=restored;
            throw failure;
        }
        return true;
    }
    g.DoveHeritageMoves={register:register,validate:validate,build:build,edit:edit,signature:signature,bindFields:bindFields};
})($.global.__DoveBoot || $.global);
