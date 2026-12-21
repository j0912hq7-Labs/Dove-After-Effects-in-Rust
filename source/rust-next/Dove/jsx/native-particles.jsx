/* Dove 3.2 continuous source-color particle geometry and retained legacy native adapters. ES3 / ASCII.
   Callable capabilities and actual pixel/alpha acceptance are recorded separately. */
(function (g) {
    function fail(code,text) { var e=Error(text);e.code=code;return e; }
    function finite(v) { return typeof v==='number' && isFinite(v); }
    function handles(type) { return type==='fracture' || type==='weather' || type==='cells'; }
    function requirements(type,enhanced){return enhanced&&(type==='fracture'||type==='weather')?{inputTopology:'singleStream',requiresSecondary:false,subjectSide:'a',requiredKinds:['mask'],analysisConsumer:'particles33',sourceColor:'nativeContinuous',holdPolicy:'none'}:null;}
    function settings(p) {
        var q={amount:60,count:9,shift:35,size:60,angle:0,seed:7},k;
        for(k in q)if(q.hasOwnProperty(k) && p && p.hasOwnProperty(k))q[k]=p[k];
        for(k in q)if(q.hasOwnProperty(k) && !finite(q[k]))throw fail('INVALID_PARTICLE_PARAM','A finite particle parameter is required: '+k);
        if(q.amount<0 || q.amount>100 || q.count<4 || q.count>64 || Math.floor(q.count)!==q.count || q.shift<0 || q.shift>100 || q.size<1 || q.size>100 || q.angle< -180 || q.angle>180 || Math.floor(q.seed)!==q.seed)throw fail('INVALID_PARTICLE_PARAM','Particle parameters exceed the explicit budget.');
        return q;
    }
    function defaults(type,p){if(!handles(type))throw fail('UNKNOWN_PARTICLE');p=p||{};var q={amount:60,durationFrames:17,peak:50,sustain:0,shift:35,angle:0,zoom:20,veil:40,sharp:45,size:60,threshold:55,radius:35,style:0,count:type==='fracture'?24:(type==='weather'?32:9),seed:7,color:[1,.96,.9,1]},k;for(k in p)if(p.hasOwnProperty(k))q[k]=p[k];settings(q);if(!finite(q.radius)||q.radius<1||q.radius>100)throw fail('INVALID_CELL_PARAM');if(!g.DoveCurve)throw fail('ENGINE_MISSING','The shared progress curve engine is required.');q.curve=g.DoveCurve.clean(p.curve||[[0,0],[1,1]]);return q;}
    function progressCode(m){var p=defaults(m.type,m.params);return g.DoveCurve.code(p.curve)+'var P=C((time-'+m.timePlan.start.toPrecision(17)+')/'+(m.timePlan.end-m.timePlan.start).toPrecision(17)+');\n';}
    function validate(type,bits,p) {
        if(!handles(type))throw fail('UNKNOWN_PARTICLE','Unknown particle adapter.');
        settings(p);
        if(type==='cells')throw fail('CELL_INPUT_PENDING','Cell regions are a mechanism prototype; two continuous color inputs are not connected.');
        if((type==='fracture' && bits!==8) || (type==='weather' && bits!==8 && bits!==16))throw fail('PARTICLE_COLOR_UNSUPPORTED','This native particle adapter cannot preserve the current color depth.');
        return {status:'experimental',inputTopology:'singleStream',temporalSampling:'nativeContinuous',alphaBehavior:'fragment-holes',physicalReturn:false};
    }
    function definitions() {
        var q=defaults('fracture',{count:24}),cell=defaults('cells',{});
        var result={schema:32,order:['fracture','weather','cells'],types:{
            fracture:{name:'\u788e\u88c2\u98de\u6563',available:true,renderer:'continuous-native-geometry',defs:[['amount','\u4e3b\u5f3a\u5ea6',0,100,60,1],['count','\u788e\u7247\u6570\u91cf',4,64,24,0],['shift','\u6563\u5f00\u529b\u5ea6',0,100,35,0],['seed','\u53d8\u5316',0,1000,7,0]],defaults:q},
            weather:{name:'\u98ce\u5316\u6d88\u6563',available:true,renderer:'continuous-native-geometry',defs:[['amount','\u4e3b\u5f3a\u5ea6',0,100,60,1],['size','\u9897\u7c92\u5bc6\u5ea6',1,100,60,0],['shift','\u98ce\u901f',0,100,35,0],['angle','\u98ce\u5411',-180,180,0,0,'dir'],['seed','\u53d8\u5316',0,1000,7,0]],defaults:defaults('weather',{})},
            cells:{name:'\u7ec6\u80de\u878d\u5408',available:true,renderer:'continuous-native-geometry',requiresSecondary:true,defs:[['amount','\u4e3b\u5f3a\u5ea6',0,100,60,1],['seed','\u5f62\u6001',0,1000,7,0],['radius','\u878d\u5408\u67d4\u548c\u5ea6',1,100,35,0]],defaults:cell}
        }};result.types.fracture.enhancedRequirements=requirements('fracture',true);result.types.weather.enhancedRequirements=requirements('weather',true);return result;
    }
    function specs(type) {
        if(type==='fracture')return [['APC Shatter','Dove Fracture']];
        if(type==='weather')return [['CC Scatterize','Dove Weather'],['ADBE Geometry2','Dove Weather Drift']];
        return [];
    }
    function opacity(f,h,code) {
        var built=f.property('ADBE Effect Built In Params'),p=built?built.property('ADBE Effect Mask Opacity'):null;
        if(!p)throw fail('PARTICLE_OPACITY_MISSING','The effect compositing opacity is unavailable.');
        h.expression(p,code+'100*Math.max(0,Math.min(1,E));');
    }
    function write(l,m,h) {
        var cap=validate(m.type,app.project.bitsPerChannel || 8,m.params),p=settings(m.params),c=l.containingComp,f,code=h.strength(),W=c.width,H=c.height;
        if(m.type==='fracture') {
            f=h.effect(l,'APC Shatter','Dove Fracture');
            h.set(f.property('APC Shatter-0002'),1);
            h.set(f.property('APC Shatter-0010'),p.count);
            h.set(f.property('APC Shatter-0024'),[W/2,H/2]);
            h.set(f.property('APC Shatter-0028'),0.8);
            h.set(f.property('APC Shatter-0030'),0.5+p.shift*0.1);
            h.set(f.property('APC Shatter-0050'),0);
            opacity(f,h,code);
        } else if(m.type==='weather') {
            f=h.effect(l,'CC Scatterize','Dove Weather');
            h.set(f.property('CC Scatterize-0001'),p.size*1.5);
            h.set(f.property('CC Scatterize-0002'),0);
            h.set(f.property('CC Scatterize-0003'),0);
            h.set(f.property('CC Scatterize-0004'),1);
            opacity(f,h,code);
            var angle=p.angle*Math.PI/180,distance=Math.min(W,H)*0.3*p.shift/100;
            var dx=Math.cos(angle)*distance,dy=Math.sin(angle)*distance;
            f=h.effect(l,'ADBE Geometry2','Dove Weather Drift');
            h.set(f.property('ADBE Geometry2-0001'),[W/2,H/2]);
            h.expression(f.property('ADBE Geometry2-0002'),code+'['+(W/2).toPrecision(17)+'+'+dx.toPrecision(17)+'*E,'+(H/2).toPrecision(17)+'+'+dy.toPrecision(17)+'*E];');
            h.set(f.property('ADBE Geometry2-0011'),1);h.set(f.property('ADBE Geometry2-0003'),100);
            h.set(f.property('ADBE Geometry2-0009'),0);h.set(f.property('ADBE Geometry2-0010'),180);h.set(f.property('ADBE Geometry2-0012'),2);
            cap.lifecycle='window-exposure; per-grain lifecycle unverified';
        }
        m.particleCapability=cap;
    }
    // One analytic geometry kernel drives the testable regions and the native vector expressions.
    // This is an alpha-region mechanism, not a completed two-color-source fusion adapter.
    function cellKernel(phase,width,height,seed) {
        var u=phase,e=(1-Math.cos(2*Math.PI*u))/2,s=Math.min(width,height);
        var radius=s*(0.11+0.09*e),distance=s*(0.31-0.22*e),angle=(((seed%8)+8)%8)*Math.PI/4;
        var dx=distance*Math.cos(angle),dy=distance*Math.sin(angle);
        return [{center:[width/2-dx,height/2-dy],radius:radius},{center:[width/2+dx,height/2+dy],radius:radius}];
    }
    function cellRegions(phase,width,height,seed) {
        if(!finite(phase) || !finite(width) || !finite(height) || width<16 || height<16 || !finite(seed) || Math.floor(seed)!==seed || Math.abs(seed)>1000000000)throw fail('INVALID_CELL_PLAN','Cell geometry requires finite dimensions, time and an integer seed.');
        return cellKernel(phase,width,height,seed);
    }
    function writeCellPrototype(l,plan,p,h) {
        if(!(l instanceof ShapeLayer))throw fail('CELL_SHAPE_REQUIRED','The region prototype requires its own blank shape layer.');
        var c=l.containingComp,seed=p && p.seed!==undefined?p.seed:7,root=l.property('ADBE Root Vectors Group');
        cellRegions(0,c.width,c.height,seed);
        if(!plan || !finite(plan.start) || !finite(plan.end) || !finite(plan.outPoint) || !(plan.end>plan.start && plan.outPoint>plan.end))throw fail('INVALID_CELL_PLAN','A finite cell window is required.');
        if(root.numProperties)throw fail('CELL_PROTOTYPE_NOT_EMPTY','Existing vector content must not be overwritten.');
        h.set(l.property('ADBE Transform Group').property('ADBE Position'),[0,0]);
        h.set(l.property('ADBE Transform Group').property('ADBE Anchor Point'),[0,0]);
        l.inPoint=plan.start;l.outPoint=plan.outPoint;
        var prefix=String(cellKernel)+'\nvar cc=cellKernel((time-'+plan.start.toPrecision(17)+')/'+(plan.end-plan.start).toPrecision(17)+','+c.width+','+c.height+','+seed+');\n',i,group,body,ellipse,fill;
        for(i=0;i<2;i++) {
            group=root.addProperty('ADBE Vector Group');group.name='Dove Cell Region '+(i+1);
            body=group.property('ADBE Vectors Group');body.addProperty('ADBE Vector Shape - Ellipse');body.addProperty('ADBE Vector Graphic - Fill');
            ellipse=body.property('ADBE Vector Shape - Ellipse');
            h.expression(ellipse.property('ADBE Vector Ellipse Position'),prefix+'cc['+i+'].center;');
            h.expression(ellipse.property('ADBE Vector Ellipse Size'),prefix+'[2*cc['+i+'].radius,2*cc['+i+'].radius];');
            fill=body.property('ADBE Vector Graphic - Fill');h.set(fill.property('ADBE Vector Fill Color'),[1,1,1,1]);h.set(fill.property('ADBE Vector Fill Opacity'),100);
        }
        return {kind:'cell-regions-only',completed:false,inputTopology:'controlField',colorInputsConnected:false,seed:seed,regionCount:2};
    }
    function continuousValidate(type,bits,p) {
        if(!handles(type))throw fail('UNKNOWN_PARTICLE','Unknown particle adapter.');settings(p);
        if(bits!==8 && bits!==16 && bits!==32)throw fail('PARTICLE_COLOR_UNSUPPORTED','Unsupported project depth.');
        return {renderer:'continuous-native-geometry',inputTopology:type==='cells'?'explicitPair':'singleStream',supportedBits:[8,16,32],alphaComposition:'ALPHA_ADD-candidate',validated:false};
    }
    function transform(l){return l.property('ADBE Transform Group');}
    function point(h,l,name,v){h.set(transform(l).property(name),v);}
    function sameInput(c,a){return a instanceof CompItem && a!==c && a.width===c.width && a.height===c.height && Math.abs(a.pixelAspect-c.pixelAspect)<1e-8 && Math.abs(a.frameDuration-c.frameDuration)<1e-8 && a.duration>=c.duration-1e-8;}
    function continuousInput(c,m) {
        if(!(c instanceof CompItem) || !sameInput(c,m.inputA) || (m.type==='cells'&&!sameInput(c,m.inputB)))throw fail('PARTICLE_INPUT_INVALID','Explicit continuous inputs must already match output geometry, time grid and duration.');
        if(c.numLayers)throw fail('PARTICLE_OUTPUT_NOT_EMPTY','Only an empty owned output composition may be populated.');
        var p=m.timePlan;if(!p || !finite(p.start)||!finite(p.end)||!finite(p.outPoint)||!(p.start<p.end&&p.end<p.outPoint)||p.start<0||p.outPoint>c.duration+1e-8)throw fail('INVALID_PARTICLE_TIME','The complete particle window must be valid.');
        if(typeof m.strengthCode!=='string'||!m.strengthCode.length)throw fail('PARTICLE_CONTROLLER_MISSING','The unique native master must be explicitly linked.');
    }
    function fullLayer(c,source,name,h){var l=c.layers.add(source);l.name=name;l.startTime=0;l.inPoint=0;l.outPoint=c.duration;l.audioEnabled=false;point(h,l,'ADBE Anchor Point',[0,0]);point(h,l,'ADBE Position',[0,0]);return l;}
    function cellQuality(c,parent){c.resolutionFactor=[1,1];c.motionBlur=true;c.shutterAngle=180;c.shutterPhase=-90;c.motionBlurSamplesPerFrame=Math.max(32,c.motionBlurSamplesPerFrame||0,parent?parent.motionBlurSamplesPerFrame||0:0);c.motionBlurAdaptiveSampleLimit=Math.max(128,c.motionBlurAdaptiveSampleLimit||0,parent?parent.motionBlurAdaptiveSampleLimit||0:0);c.preserveNestedFrameRate=false;c.preserveNestedResolution=false;}
    function cellQualityState(c){return {resolutionFactor:[c.resolutionFactor[0],c.resolutionFactor[1]],motionBlur:c.motionBlur,shutterAngle:c.shutterAngle,shutterPhase:c.shutterPhase,motionBlurSamplesPerFrame:c.motionBlurSamplesPerFrame,motionBlurAdaptiveSampleLimit:c.motionBlurAdaptiveSampleLimit,preserveNestedFrameRate:c.preserveNestedFrameRate,preserveNestedResolution:c.preserveNestedResolution};}
    function restoreCellQuality(c,q,errors){var k,a,b;for(k in q)if(q.hasOwnProperty(k))try{c[k]=q[k];}catch(e){errors.push('Quality '+k+': '+String(e));}for(k in q)if(q.hasOwnProperty(k))try{a=c[k];b=q[k];if(k==='resolutionFactor'?(a[0]!==b[0]||a[1]!==b[1]):a!==b)errors.push('Quality differs: '+k);}catch(readError){errors.push(String(readError));}}
    function cellEffect(l,match,name){var f=l.property('ADBE Effect Parade').addProperty(match);f.name=name;return f;}
    function cellDensity(c,m,p,index,blur,h){
        var l=c.layers.addShape();l.name='Dove Cell Density '+index;l.startTime=0;l.inPoint=0;l.outPoint=c.duration;l.motionBlur=true;point(h,l,'ADBE Anchor Point',[0,0]);point(h,l,'ADBE Position',[0,0]);
        var group=l.property('ADBE Root Vectors Group').addProperty('ADBE Vector Group'),body=group.property('ADBE Vectors Group');body.addProperty('ADBE Vector Shape - Ellipse');body.addProperty('ADBE Vector Graphic - Fill');
        var ellipse=body.property('ADBE Vector Shape - Ellipse'),fill=body.property('ADBE Vector Graphic - Fill'),prefix=progressCode(m)+String(cellKernel)+'\nvar cc=cellKernel(P,'+c.width+','+c.height+','+p.seed+');\n';
        h.expression(ellipse.property('ADBE Vector Ellipse Position'),prefix+'cc['+index+'].center;');h.expression(ellipse.property('ADBE Vector Ellipse Size'),prefix+'[2*cc['+index+'].radius,2*cc['+index+'].radius];');h.set(fill.property('ADBE Vector Fill Color'),[1,1,1,1]);h.set(fill.property('ADBE Vector Fill Opacity'),100);
        var fx=cellEffect(l,'ADBE Gaussian Blur 2','Dove Cell Density Blur');h.set(fx.property('ADBE Gaussian Blur 2-0001'),blur);h.set(fx.property('ADBE Gaussian Blur 2-0002'),1);h.set(fx.property('ADBE Gaussian Blur 2-0003'),1);
        // Make each softened alpha an opaque scalar field before ADD. Adding two
        // translucent white disks with normal alpha-over is not a density sum.
        fx=cellEffect(l,'ADBE Shift Channels','Dove Cell Density Channels');h.set(fx.property('ADBE Shift Channels-0002'),1);h.set(fx.property('ADBE Shift Channels-0003'),1);h.set(fx.property('ADBE Shift Channels-0004'),1);h.set(fx.property('ADBE Shift Channels-0001'),9);
        if(index)l.blendingMode=BlendingMode.ADD;return l;
    }
    function buildCells(c,m,h) {
        var owned=[],first,second,matte,matteB,field,i,p=settings(m.params),radius=m.params&&m.params.radius!==undefined?m.params.radius:35,original=cellQualityState(c),blur=Math.min(c.width,c.height)*(.03+.0014*radius);
        if(!finite(radius)||radius<1||radius>100)throw fail('INVALID_CELL_PARAM','Cell fusion softness must be between 1 and 100.');
        try {
            cellQuality(c);field=app.project.items.addComp(c.name+' / cell density field',c.width,c.height,c.pixelAspect,c.duration,1/c.frameDuration);owned.push(field);if(c.parentFolder)field.parentFolder=c.parentFolder;if(h.ownItem)h.ownItem(field);cellQuality(field,c);
            cellDensity(field,m,p,0,blur,h);cellDensity(field,m,p,1,blur,h);
            first=fullLayer(c,m.inputA,'Dove Cell Source',h);second=fullLayer(c,m.inputB,'Dove Fusion Source',h);matte=fullLayer(c,field,'Dove Connected Cell Field',h);
            var fx=cellEffect(matte,'ADBE Easy Levels2','Dove Cell Iso Surface');h.set(fx.property('ADBE Easy Levels2-0003'),.42);h.set(fx.property('ADBE Easy Levels2-0004'),.52);
            fx=cellEffect(matte,'ADBE Shift Channels','Dove Cell Coverage Alpha');h.set(fx.property('ADBE Shift Channels-0001'),2);
            h.expression(transform(matte).property('ADBE Opacity'),m.strengthCode+'var coverage=(time<='+m.timePlan.start.toPrecision(17)+'||time>='+m.timePlan.end.toPrecision(17)+')?0:Math.min(1,Math.abs(E));100*coverage;');
            matteB=matte;if(typeof first.setTrackMatte==='function'&&typeof second.setTrackMatte==='function'){first.setTrackMatte(matte,TrackMatteType.ALPHA_INVERTED);second.setTrackMatte(matte,TrackMatteType.ALPHA);}else{matte.copyToComp(c);matteB=c.layer(1);matteB.name='Dove Connected Cell Field Copy';matte.moveBefore(first);first.trackMatteType=TrackMatteType.ALPHA_INVERTED;matteB.moveBefore(second);second.trackMatteType=TrackMatteType.ALPHA;}matte.enabled=false;matteB.enabled=false;
            second.blendingMode=BlendingMode.ALPHA_ADD;
            return {schema:32,type:'cells',renderer:'continuous-two-source-metaballs',inputA:m.inputA.id,inputB:m.inputB.id,output:c.id,matteId:matte.id,complementMatteId:matteB.id,fieldCompId:field.id,firstId:first.id,secondId:second.id,colorInputsConnected:true,ownedItems:[field.id],densityBlur:blur,softness:radius,lowBitEffects:false,alphaComposition:'complementary-alpha-add',validated:false};
        }catch(e){var errors=[],ids={},j;for(i=0;i<owned.length;i++)ids['$'+owned[i].id]=true;for(i=c.numLayers;i>=1;i--)try{c.layer(i).remove();}catch(removeError){errors.push(String(removeError));}if(c.numLayers)errors.push('Owned output layers remain; preserve their field resources.');else for(i=owned.length-1;i>=0;i--)try{owned[i].remove();}catch(removeItem){errors.push(String(removeItem));}for(j=1;j<=app.project.numItems;j++)if(ids['$'+app.project.item(j).id])errors.push('Owned field item remains.');restoreCellQuality(c,original,errors);if(errors.length){e.partialMutation=true;e.cleanupError=errors.join('; ');}else e.rolledBack=true;throw e;}
    }
    function checkedGuidance(c,m,p,count,h){
        if(!m.enhanced)return null;var subject=m.subject||{},q=subject.particleGuidance,t=q&&q.timePlan,a=q&&q.analysisSpec,l=q&&q.layout,policy=q&&q.samplePolicy,frames=q&&q.frames,resources=q&&q.resources,seen={},paths={},i,j,k,e,f,v,N,fd;
        if(!q||q.schema!==33||q.type!==m.type||!m.generation||!m.sourceRevision||q.generation!==m.generation||q.sourceRevision!==m.sourceRevision||subject.generation!==m.generation||subject.sourceRevision!==m.sourceRevision||subject.side!=='a'||subject.colorInputId!==m.inputA.id)throw fail('PARTICLE_ANALYSIS_REQUIRED','Recalculate complete same-source particle guidance.');
        if(typeof h.verifyParticleGuidance!=='function'||h.verifyParticleGuidance(q)!==true)throw fail('PARTICLE_GUIDANCE_PROOF','Recalculate particle guidance with its authenticated payload.');
        if(!l||l.version!=='dove-layout32-v1'||l.width!==c.width||l.height!==c.height||l.count!==count||l.seed!==(p.seed>>>0)||l.grainSide!==Math.max(4,Math.min(16,Math.round(4+p.size*.12)))||!a||a.width!==c.width||a.height!==c.height||!q.sourceSpec||q.sourceSpec.width!==c.width||q.sourceSpec.height!==c.height||q.sourceSpec.bitDepth!==(app.project.bitsPerChannel||8))throw fail('PARTICLE_GUIDANCE_LAYOUT','The captured fragment layout or source format changed.');
        if(!t||!finite(t.startTime)||!finite(t.frameDuration)||t.frameDuration<=0||!finite(t.firstFrame)||t.firstFrame<0||t.firstFrame!==Math.floor(t.firstFrame)||!finite(t.lastFrame)||t.lastFrame!==Math.floor(t.lastFrame)||t.effectiveFrames!==t.lastFrame-t.firstFrame+1||t.effectiveFrames<2||!policy||policy.mode!=='frameGrid'||policy.sourceColor!=='nativeContinuous'||policy.continuous!==true||policy.holdPolicy!=='none'||policy.subframeAccurate!==false||(policy.sampleFactor!==1&&policy.sampleFactor!==2&&policy.sampleFactor!==4))throw fail('PARTICLE_GUIDANCE_TIME');
        fd=c.frameDuration/policy.sampleFactor;N=t.effectiveFrames;if(Math.abs(fd-t.frameDuration)>1e-9||Math.abs(t.startTime-m.timePlan.start)>1e-8||Math.abs(t.startTime+(N-1)*fd-m.timePlan.end)>1e-8||!frames||frames.length!==N||!resources||resources.length!==N+2*(N-1)||typeof h.verifyResource!=='function'||typeof h.verifySource!=='function')throw fail('PARTICLE_GUIDANCE_FRAME_SET');
        if(h.verifySource(m)!==true)throw fail('PARTICLE_GUIDANCE_STALE');
        for(i=0;i<resources.length;i++){e=resources[i];k=e.kind+':'+e.sampleIndex;if((e.kind!=='mask'&&e.kind!=='forward'&&e.kind!=='backward')||e.generation!==m.generation||e.sourceRevision!==m.sourceRevision||!finite(e.sampleIndex)||e.sampleIndex!==Math.floor(e.sampleIndex)||e.sampleIndex<0||e.sampleIndex>=N-(e.kind==='mask'?0:1)||seen[k]||!e.path||paths['$'+e.path]||!finite(e.bytes)||e.bytes<1||e.bytes!==Math.floor(e.bytes)||!/^[a-f0-9]{64}$/i.test(e.sha256||'')||h.verifyResource(e)!==true)throw fail('PARTICLE_GUIDANCE_RESOURCE');seen[k]=e;paths['$'+e.path]=true;}
        for(i=0;i<N;i++){f=frames[i];e=seen['mask:'+i];if(!f||!e||f.frame!==t.firstFrame+i||f.sampleIndex!==i||!finite(f.time)||Math.abs(f.time-t.startTime-i*fd)>1e-8||e.frame!==f.frame||e.time!==f.time||e.inputSha256!==f.inputSha256||e.sha256!==f.maskSha256||!/^[a-f0-9]{64}$/i.test(f.inputSha256||'')||!f.values||f.values.length!==count)throw fail('PARTICLE_GUIDANCE_FRAME_SET');
            if(i<N-1){e=seen['forward:'+i];v=seen['backward:'+i];if(!e||!v||e.sha256!==f.flowForwardSha256||v.sha256!==frames[i+1].flowBackwardSha256||!e.inputSha256||!v.inputSha256||e.inputSha256[0]!==f.inputSha256||e.inputSha256[1]!==frames[i+1].inputSha256||v.inputSha256[0]!==f.inputSha256||v.inputSha256[1]!==frames[i+1].inputSha256||e.bytes!==c.width*c.height*12||v.bytes!==e.bytes)throw fail('PARTICLE_GUIDANCE_FRAME_SET');}
            for(j=0;j<count;j++){v=f.values[j];if(!v||v.length!==4||!finite(v[0])||v[0]<0||v[0]>1||!finite(v[1])||!finite(v[2])||!finite(v[3])||v[3]<0||v[3]>1)throw fail('PARTICLE_GUIDANCE_VALUE');}
        }return q;
    }
    function particleGuide(values,start,fd,time){var u=Math.max(0,Math.min(values.length-1,(time-start)/fd)),i=Math.floor(u),j=Math.min(values.length-1,i+1),x=u-i,s=x*x*x*(x*(x*6-15)+10),a=values[i],b=values[j];return [a[0]+(b[0]-a[0])*s,a[1]+(b[1]-a[1])*s,a[2]+(b[2]-a[2])*s,a[3]+(b[3]-a[3])*s];}
    function guidanceExpression(q,id){var values=[],i;for(i=0;i<q.frames.length;i++)values.push('['+q.frames[i].values[id].join(',')+']');return String(particleGuide)+'\nvar content=particleGuide(['+values.join(',')+'],'+q.timePlan.startTime.toPrecision(17)+','+q.timePlan.frameDuration.toPrecision(17)+',time);\n';}
    function build(c,m,h) {
        continuousValidate(m.type,app.project.bitsPerChannel || 8,m.params);continuousInput(c,m);
        if(!g.DoveParticleLayout32)throw fail('PARTICLE_LAYOUT_MISSING','The shared geometry module is unavailable.');
        if(m.type==='cells')return buildCells(c,m,h);
        var p=settings(m.params),bits=app.project.bitsPerChannel || 8,W=c.width,H=c.height,owned=[],out=[],i,j,particleOriginal=cellQualityState(c);
        var count=m.type==='weather'?Math.min(64,4*Math.ceil(p.count/4)):p.count;
        var guidance=checkedGuidance(c,m,p,count,h);
        var layout=g.DoveParticleLayout32.plan(m.type,{width:W,height:H,count:count,seed:p.seed>>>0,grainSide:Math.max(4,Math.min(16,Math.round(4+p.size*.12))),bytesPerChannel:bits===32?4:(bits===16?2:1),budgetBytes:m.budgetBytes || 2147483648});
        var phase='P',progress=progressCode(m);
        try {
            cellQuality(c);
            var base=fullLayer(c,m.inputA,'Dove Particle Neutral',h);out.push(base);
            h.expression(transform(base).property('ADBE Opacity'),m.strengthCode+'100*(1-Math.min(1,Math.abs(E)));');
            for(i=0;i<layout.fragments.length;i++) {
                if(h.checkCancelled)h.checkCancelled();
                var f=layout.fragments[i],r=f.sourceRect,crop=app.project.items.addComp(c.name+' / color crop '+i,r[2],r[3],c.pixelAspect,c.duration,c.frameRate || 1/c.frameDuration);owned.push(crop);
                if(c.parentFolder)crop.parentFolder=c.parentFolder;if(h.ownItem)h.ownItem(crop);cellQuality(crop,c);
                var texture=fullLayer(crop,m.inputA,'Dove Continuous Texture',h);point(h,texture,'ADBE Position',[-r[0],-r[1]]);
                for(j=0;j<f.polygons.length;j++){var mask=texture.property('ADBE Mask Parade').addProperty('ADBE Mask Atom'),shape=new Shape();shape.vertices=f.polygons[j];shape.closed=true;mask.name='Dove Grain '+j;mask.maskMode=MaskMode.ADD;h.set(mask.property('ADBE Mask Shape'),shape);h.set(mask.property('ADBE Mask Feather'),[0,0]);}
                var l=fullLayer(c,crop,'Dove '+m.type+' group '+i,h);out.push(l);l.blendingMode=BlendingMode.ALPHA_ADD;l.motionBlur=true;
                point(h,l,'ADBE Anchor Point',f.localPivot);
                var args=[f.release,f.lifetime,f.velocity[0],f.velocity[1],f.rotation,f.noise],literals=[];for(j=0;j<args.length;j++)literals.push(args[j].toPrecision(17));
                var motionArgs='"'+m.type+'",'+literals.join(',')+','+phase,normal='motion('+motionArgs+',E,'+p.shift+','+p.angle+')';
                var prefix=m.strengthCode+progress+g.DoveParticleLayout32.motionSource()+'\nvar z='+normal+';\n';
                if(guidance)prefix+=guidanceExpression(guidance,i)+'var originalOpacity=z.opacity;z=motion('+motionArgs+',E*(1-.65*content[0]),'+p.shift+','+p.angle+');z.opacity=originalOpacity;var age=z.age;var travel=age*age*age*(age*(age*6-15)+10)*E*content[3]*'+((m.timePlan.end-m.timePlan.start)/guidance.timePlan.frameDuration*.18*p.shift/100).toPrecision(17)+';z.offset[0]+=content[1]*travel;z.offset[1]+=content[2]*travel;\n';
                h.expression(transform(l).property('ADBE Position'),prefix+'['+f.pivot[0].toPrecision(17)+'+z.offset[0],'+f.pivot[1].toPrecision(17)+'+z.offset[1]];');
                h.expression(transform(l).property('ADBE Rotate Z'),prefix+'z.rotation;');
                h.expression(transform(l).property('ADBE Scale'),prefix+'[z.scale,z.scale];');
                h.expression(transform(l).property('ADBE Opacity'),prefix+'z.opacity;');
                f.cropId=crop.id;f.layerId=l.id;
            }
            var ownedIds=[],fragmentRefs=[];for(i=0;i<owned.length;i++)ownedIds.push(owned[i].id);for(i=0;i<layout.fragments.length;i++){var ref=layout.fragments[i];fragmentRefs.push({id:ref.id,cropId:ref.cropId,layerId:ref.layerId,release:ref.release,lifetime:ref.lifetime});}
            if(guidance){if(h.verifyParticleGuidance(guidance)!==true)throw fail('PARTICLE_GUIDANCE_PROOF');if(h.verifySource(m)!==true)throw fail('PARTICLE_GUIDANCE_STALE');for(i=0;i<guidance.resources.length;i++)if(h.verifyResource(guidance.resources[i])!==true)throw fail('PARTICLE_GUIDANCE_RESOURCE');}
            return {schema:32,type:m.type,inputA:m.inputA.id,output:c.id,fragments:fragmentRefs,totalGrains:layout.totalGrains,ownedItems:ownedIds,lowBitEffects:false,memory:layout.memory,lifecycle:m.type==='weather'?'staggered-release-drift-shrink-death':'moving-source-texture-fragments',alphaComposition:'ALPHA_ADD-candidate',analysisConsumer:guidance?'particles33':null,analysisSamples:guidance?guidance.frames.length:0,validated:false};
        }catch(e){var errors=[],ids={};for(i=0;i<owned.length;i++)ids['$'+owned[i].id]=true;for(i=c.numLayers;i>=1;i--)try{c.layer(i).remove();}catch(removeError){errors.push(String(removeError));}if(c.numLayers)errors.push('Owned output layers remain; preserve their texture crops.');else for(i=owned.length-1;i>=0;i--)try{owned[i].remove();}catch(removeItem){errors.push(String(removeItem));}for(j=1;j<=app.project.numItems;j++)if(ids['$'+app.project.item(j).id])errors.push('Owned texture crop remains.');restoreCellQuality(c,particleOriginal,errors);if(errors.length){e.partialMutation=true;e.cleanupError=errors.join('; ');}else e.rolledBack=true;throw e;}
    }
    g.DoveNativeParticles={handles:handles,specs:specs,definitions:definitions,defaults:defaults,requirements:requirements,validate:validate,write:write,cellRegions:cellRegions,writeCellPrototype:writeCellPrototype,validateContinuous:continuousValidate,build:build};
})($.global.__DoveBoot || $.global);
