/* Current-time native styles. Old Progress and the single native amplitude remain distinct. ES3. */
(function(g){
    var names={smart:'\u667a\u80fd\u8854\u63a5',similar:'\u76f8\u4f3c\u5148\u878d',bright:'\u4eae\u90e8\u5148\u884c',dark:'\u6697\u90e8\u5148\u884c',color:'\u989c\u8272\u5148\u884c',edges:'\u8f6e\u5ed3\u5148\u884c',mist:'\u96fe\u5316\u6e10\u663e',ink:'\u58a8\u67d3\u6655\u5f00',supercar:'\u8d85\u8dd1\u526a\u8f91',burn:'\u8fb9\u7f18\u53d1\u5149',silhouette:'\u526a\u5f71\u5148\u884c',liquid:'\u6db2\u6001\u6d41\u52a8',wriggle:'\u753b\u9762\u626d\u52a8',rgb:'\u8272\u5f69\u5206\u79bb',lens:'\u955c\u5934\u8d28\u611f',portal:'\u8f6e\u6bc2\u5f00\u7a97',slit:'\u6a2a\u7f1d\u5c55\u5f00',pip:'\u753b\u4e2d\u753b',match:'\u7269\u4f53\u5339\u914d',matchleak:'\u5339\u914d\u6f0f\u5149'};
    var pairs={similar:1,gradientwipe:1,portal:1,slit:1,pip:1,match:1,matchleak:1};
    var gradientControls={lumaBright:1,softness:1,smooth:1,levelsLow:1,levelsHigh:1,sliceCount:1,silhouette:1};
    var optional={smart:1,bright:1,dark:1,color:1,edges:1,mist:1,ink:1,supercar:1,burn:1,silhouette:1,'style-flash':1,'style-glow':1};
    function legacySingle(m){var old=m.previousRender;return !!(m.type==='similar'&&!m.inputB&&m.inputA&&old&&old.schema===32&&old.type==='similar'&&old.inputA===m.inputA.id&&old.inputB===null);}
    function usesPair(m){return !legacySingle(m)&&!!(pairs[m.type]||(optional[m.type]&&m.inputB));}
    var base={amount:60,mapSimilar:55,mapLuma:30,mapColor:0,mapEdges:0,lumaBright:1,colorRange:24,organic:35,softness:45,smooth:45,flow:25,flowAngle:0,flowSize:55,wriggle:18,rgb:18,blur:12,lensCA:0,bloom:0,glow:0,edgeGlow:0,edgeWidth:12,flash:0,leak:0,silhouette:0,winShape:0,winX:50,winY:50,winSize:22,winHold:35,winZoom:45,match:0,matchAX:50,matchAY:50,matchBX:50,matchBY:50,matchScale:100};
    var styles={smart:{},similar:{mapSimilar:100,mapLuma:0,softness:88,smooth:85,organic:0,flow:0,wriggle:0,rgb:0,blur:0},bright:{mapLuma:70,lumaBright:1,mapSimilar:30,edgeGlow:45,flow:18,bloom:28},dark:{mapLuma:70,lumaBright:0,mapSimilar:30,flow:10,blur:28},color:{mapColor:70,mapSimilar:30,mapLuma:0,colorRange:36,rgb:34,flow:22,bloom:30,lensCA:24},edges:{mapEdges:60,mapSimilar:40,mapLuma:0,smooth:25,softness:22,organic:15,wriggle:42,edgeGlow:30},mist:{smooth:90,softness:80,organic:20,blur:45,flow:45,flowSize:90,wriggle:0,rgb:0,bloom:40},ink:{organic:85,softness:40,mapSimilar:45,mapLuma:20,smooth:22,wriggle:55,flow:38,flowSize:30,rgb:8,blur:10},supercar:{mapLuma:55,lumaBright:0,edgeGlow:35,flash:30,lensCA:35,bloom:30,flow:20,wriggle:12},burn:{edgeGlow:70,mapLuma:60,lumaBright:1,bloom:30},silhouette:{silhouette:80,mapLuma:70,lumaBright:1,edgeGlow:25},liquid:{flow:70,flowSize:70,wriggle:30,rgb:10,blur:14},wriggle:{wriggle:75,flow:20,organic:60,rgb:12},rgb:{rgb:75,flow:20,wriggle:8,blur:0,lensCA:30},lens:{lensCA:60,bloom:45,rgb:20},portal:{winShape:0,winSize:24,winHold:40,winZoom:60,edgeGlow:35,flash:20},slit:{winShape:1,winSize:16,winHold:35,winZoom:40,flash:15},pip:{winShape:2,winSize:30,winHold:45,winZoom:25},match:{match:85,blur:25},matchleak:{match:80,leak:60,flash:10}};
    names['style-flash']='\u95ea\u767d';names['style-leak']='\u6f0f\u5149';names['style-slices']='\u5207\u7247\u9519\u4f4d';names['style-glow']='\u5149\u611f\u6eb6\u89e3';
    styles['style-flash']={flash:55,bloom:30,mapLuma:50,lumaBright:1};styles['style-leak']={leak:70,flash:15,bloom:25,flow:30};styles['style-slices']={mapSlices:60,sliceShift:55,sliceCount:14,rgb:28};styles['style-glow']={glow:60,mapLuma:50,lumaBright:1,softness:65,blur:20};
    names.gradientwipe='\u6e10\u53d8\u64e6\u9664';styles.gradientwipe={guideMode:0,wipeAngle:0,mapSimilar:0,mapLuma:0,organic:0,flow:0,wriggle:0,rgb:0,blur:0,smooth:0,softness:12};
    function fail(code,text){var e=Error(text||code);e.code=code;return e;}
    function finite(v){return typeof v==='number'&&isFinite(v);}
    function handles(id){return !!names[id];}
    function requirements(id,enhanced,p){return handles(id)&&p&&p.mapDepth>0?{inputTopology:pairs[id]?'explicitPair':'singleStream',requiresSecondary:!!pairs[id],subjectSide:'a',requiredKinds:['depth'],analysisConsumer:'style-depth33',sourceColor:'nativeContinuous',holdPolicy:'none'}:null;}
    function bridgeDefs(){if(!g.DoveBridge||!g.DoveBridge.definitions)throw fail('STYLE_DEFINITIONS_MISSING');return g.DoveBridge.definitions;}
    function defaults(id,p){if(!handles(id))throw fail('UNKNOWN_STYLE');var q={},k,i,j,defs=bridgeDefs(),ranges={amount:[0,100]};p=p||{};
        for(i=0;i<defs.length;i++){var d=defs[i];if(d[6]==='time'||d[6]==='reveal')continue;q[d[0]]=d[4];ranges[d[0]]=[d[2],d[3]];}
        if(id==='gradientwipe'){ranges.guideMode=[0,2];ranges.wipeAngle=[-180,180];}
        for(k in base)if(base.hasOwnProperty(k))q[k]=base[k];for(k in styles[id])if(styles[id].hasOwnProperty(k))q[k]=styles[id][k];for(k in q)if(q.hasOwnProperty(k)&&p.hasOwnProperty(k))q[k]=p[k];
        for(k in q)if(q.hasOwnProperty(k)){if(!finite(q[k])||!ranges[k]||q[k]<ranges[k][0]||q[k]>ranges[k][1])throw fail('INVALID_STYLE_PARAM',k);}
        if(id==='gradientwipe'&&Math.floor(q.guideMode)!==q.guideMode)throw fail('INVALID_STYLE_PARAM','guideMode');
        var colors={bridgeColor:[.85,.62,.4,1],lightColor:[1,.95,.88,1],leakColor:[1,.52,.22,1]};
        for(k in colors)if(colors.hasOwnProperty(k)){var input=p[k]||colors[k];if(!input||input.length!==4)throw fail('INVALID_STYLE_COLOR',k);q[k]=[];for(j=0;j<4;j++){if(!finite(input[j])||input[j]<0||input[j]>1)throw fail('INVALID_STYLE_COLOR',k);q[k].push(input[j]);}}
        q.shakeEnv=g.DoveShake.clean(p).shakeEnv;q.curve=g.DoveCurve.clean(p.curve||[[0,0],[.25,.12],[.75,.88],[1,1]]);return q;}
    function validate(id,bits,p,secondary){defaults(id,p);if(bits!==8&&bits!==16&&bits!==32)throw fail('STYLE_COLOR_UNSUPPORTED');if(pairs[id]&&!(secondary&&(secondary.compId||secondary.id)))throw fail('STYLE_SECONDARY_REQUIRED','Choose an explicit continuous fusion source.');return {inputTopology:pairs[id]||(optional[id]&&secondary)?'explicitPair':'singleStream',sampling:'nativeContinuous',analysis:'native-current-frame',requiresAI:false};}
    function definitions(){var order=[],types={},k,i,original=bridgeDefs();for(k in names)if(names.hasOwnProperty(k)){order.push(k);var p=defaults(k,{}),defs=[['amount','\u4e3b\u5f3a\u5ea6',0,100,60,1,'','time']];for(i=0;i<original.length;i++){var d=original[i];if(d[6]==='time'||d[6]==='reveal')continue;if(k==='gradientwipe'&&d[6]==='map'&&!gradientControls[d[0]])continue;if((d[6]==='window'&&k!=='portal'&&k!=='slit'&&k!=='pip')||(d[6]==='match'&&!pairs[k]))continue;defs.push([d[0],d[1],d[2],d[3],p[d[0]],d[5],d[7]||'',d[6]]);}if(k==='gradientwipe'){defs.push(['guideMode','\u5f15\u5bfc\u65b9\u5f0f',0,2,0,0,'','map']);defs.push(['wipeAngle','\u64e6\u9664\u65b9\u5411',-180,180,0,1,'\u00b0','map']);}types[k]={name:names[k],available:true,requiresSecondary:!!pairs[k],optionalSecondary:!!optional[k],renderer:'continuous-native-style',defaults:p,defs:defs,depthAnalysis:true,colors:k==='gradientwipe'?{lightColor:p.lightColor,leakColor:p.leakColor}:{bridgeColor:p.bridgeColor,lightColor:p.lightColor,leakColor:p.leakColor},shakeEnvelope:true};}return {schema:32,order:order,types:types};}
    function progressCode(plan,p){if(!plan||!finite(plan.start)||!finite(plan.end)||plan.end<=plan.start)throw fail('INVALID_STYLE_TIME');return g.DoveCurve.code(p.curve)+'var P=C((time-'+plan.start.toPrecision(17)+')/'+(plan.end-plan.start).toPrecision(17)+');\n';}
    function wipeThreshold(code,offset){return code+'100*Math.max(0,Math.min(1,1-P-'+offset+'));';}
    function tr(l,n){return l.property('ADBE Transform Group').property(n);}
    function fx(l,match,name){var f=l.property('ADBE Effect Parade').addProperty(match);f.name=name;return f;}
    function full(c,s,name,h){var l=c.layers.add(s);l.name=name;l.startTime=0;l.inPoint=0;l.outPoint=c.duration;l.audioEnabled=false;h.set(tr(l,'ADBE Anchor Point'),[c.width/2,c.height/2]);h.set(tr(l,'ADBE Position'),[c.width/2,c.height/2]);return l;}
    function guidanceNeeded(m){return !!m.enhanced&&(m.type==='smart'||m.type==='bright'||m.type==='dark'||m.type==='edges');}
    function gd(ok,code){if(!ok)throw fail('STYLE_GUIDANCE_'+code);}
    function digest(s){return typeof s==='string'&&/^[a-f0-9]{64}$/i.test(s);}
    function integer(n){return finite(n)&&Math.floor(n)===n;}
    function pathKey(p){return String(p).replace(/\\/g,'/');}
    function checkedStyleGuidance(c,m,h){
        if(!guidanceNeeded(m))return null;
        var subject=m.subject,streams=subject&&subject.streams,need=usesPair(m)?2:1,out={streams:[]},paths={},signatures=[],J=g.DoveJSON,i,j,k,s,q,t,a,policy,N,fd,seen,raw,forward,backward,e,f,frame,fields,entry,side,input;
        gd(subject&&subject.generation===m.generation&&subject.sourceRevision===m.sourceRevision&&m.generation&&digest(m.sourceRevision)&&streams&&streams.length===need,'REQUIRED');
        gd(m.timePlan&&finite(m.timePlan.start)&&finite(m.timePlan.end)&&m.timePlan.start>=0&&m.timePlan.end>m.timePlan.start&&m.timePlan.end<c.duration,'TIME');
        gd(J&&typeof J.parse==='function'&&typeof J.stringify==='function','CODEC');
        gd(typeof h.verifySource==='function'&&typeof h.verifyResource==='function'&&typeof h.verifyGuidance==='function','RESOURCES');if(h.verifySource(m)!==true)throw fail('SUBJECT_STALE');
        function sameTime(x,y){return x&&y&&x.firstFrame===y.firstFrame&&x.lastFrame===y.lastFrame&&x.effectiveFrames===y.effectiveFrames&&x.startTime===y.startTime&&x.frameDuration===y.frameDuration;}
        function resource(x){gd(x&&typeof x.path==='string'&&x.path.length>0&&integer(x.bytes)&&x.bytes>0&&digest(x.sha256)&&!paths['$'+pathKey(x.path)]&&x.generation===m.generation&&x.sourceRevision===m.sourceRevision&&x.side===side&&x.colorInputId===input.id,'RESOURCE_IDENTITY');paths['$'+pathKey(x.path)]=true;if(h.verifyResource(x)!==true)throw fail('SUBJECT_RESOURCE_CHANGED',x.path);}
        function region(r){gd(r&&finite(r.coverage)&&r.coverage>=0&&r.coverage<=1&&finite(r.confidence)&&r.confidence>=0&&r.confidence<=1&&r.velocity&&r.velocity.length===2&&finite(r.velocity[0])&&finite(r.velocity[1]),'MEASUREMENTS');if(r.coverage===0)gd(r.centroid===null&&r.confidence===0&&r.velocity[0]===0&&r.velocity[1]===0,'MEASUREMENTS');else gd(r.centroid&&r.centroid.length===2&&finite(r.centroid[0])&&finite(r.centroid[1])&&r.centroid[0]>=0&&r.centroid[0]<=c.width&&r.centroid[1]>=0&&r.centroid[1]<=c.height,'MEASUREMENTS');}
        function footage(kind){var foot=s[kind+'Footage'],first=seen[kind+':0'],pattern=/^(.*?)([0-9]+)(\.png)$/i.exec(pathKey(first.path)),index,rate,expected,tolerance;
            gd(foot instanceof FootageItem&&!foot.useProxy&&foot.mainSource&&!foot.mainSource.isStill&&foot.mainSource.alphaMode===AlphaMode.STRAIGHT&&foot.width===a.width&&foot.height===a.height&&foot.pixelAspect===c.pixelAspect&&finite(foot.frameDuration)&&Math.abs(foot.frameDuration-fd)<Math.max(1e-12,fd*1e-9)&&finite(foot.duration)&&Math.abs(foot.duration/foot.frameDuration-N)<Math.max(1e-6,N*1e-9)&&pattern&&foot.file&&pathKey(foot.file.fsName)===pathKey(first.path),'FOOTAGE');
            rate=foot.mainSource.conformFrameRate;expected=1/fd;tolerance=Math.pow(2,Math.floor(Math.log(expected)/Math.LN2)-23)+expected*1e-12;gd(finite(rate)&&Math.abs(rate-expected)<=tolerance,'FOOTAGE');
            for(var z=0;z<N;z++){index=String(Number(pattern[2])+z);while(index.length<pattern[2].length)index='0'+index;gd(pathKey(seen[kind+':'+z].path)===pattern[1]+index+pattern[3],'FRAME_SET');}
        }
        for(i=0;i<need;i++){
            s=streams[i];side=i?'b':'a';input=i?m.inputB:m.inputA;
            gd(s&&s.side===side&&s.colorInputId===input.id&&s.generation===m.generation&&s.sourceRevision===m.sourceRevision&&s.fieldSpec&&s.fieldSpec.schema===32&&s.fieldSpec.encoding==='rgba16-alpha-data'&&s.fieldSpec.distanceEncoding==='0.5 + signed-distance-pixels / (2 * analysis-diagonal)'&&s.fieldSpec.distanceSign==='negative-inside'&&s.fieldSpec.membershipOwnsSourceAlpha===false,'IDENTITY');
            gd(s.styleGuidance,'REQUIRED');q=J.parse(J.stringify(s.styleGuidance));t=s.timePlan||{};a=s.analysisSpec||{};policy=s.samplePolicy||{};N=t.effectiveFrames;fd=c.frameDuration/policy.sampleFactor;
            gd(q.schema===33&&q.consumer==='style-guidance33'&&q.recipeVersion==='style-guidance-v1'&&q.type===m.type&&q.side===side&&q.colorInputId===input.id&&q.generation===m.generation&&q.sourceRevision===m.sourceRevision&&q.sourceSampling==='nativeContinuous'&&q.colorProcessing==='none','IDENTITY');
            gd(integer(a.width)&&integer(a.height)&&a.width>0&&a.height>0&&q.analysisSpec&&q.analysisSpec.width===a.width&&q.analysisSpec.height===a.height&&q.sourceSpec&&q.sourceSpec.width===c.width&&q.sourceSpec.height===c.height&&q.sourceSpec.bitDepth===(app.project.bitsPerChannel||8)&&finite(q.sourceSpec.frameDuration)&&q.sourceSpec.frameDuration>0&&finite(c.frameDuration)&&c.frameDuration>0&&Math.abs(q.sourceSpec.frameDuration-c.frameDuration)<Math.max(1e-12,c.frameDuration*1e-9)&&q.sourceSpec.pixelAspect===c.pixelAspect&&input.pixelAspect===c.pixelAspect&&finite(q.boundaryWidth)&&q.boundaryWidth>0,'FORMAT');
            gd(integer(N)&&N>=2&&N<=2400&&t.firstFrame===0&&t.lastFrame===N-1&&finite(t.startTime)&&Math.abs(t.startTime-m.timePlan.start)<1e-8&&finite(t.frameDuration)&&t.frameDuration>0&&Math.abs(t.startTime+(N-1)*t.frameDuration-m.timePlan.end)<1e-8&&sameTime(q.timePlan,t),'TIME');
            gd(policy.mode==='frameGrid'&&policy.continuous===true&&policy.sourceColor==='nativeContinuous'&&policy.holdPolicy==='none'&&policy.subframeAccurate===false&&(policy.sampleFactor===1||policy.sampleFactor===2||policy.sampleFactor===4)&&finite(fd)&&Math.abs(fd-t.frameDuration)<Math.max(1e-12,fd*1e-9)&&q.samplePolicy&&q.samplePolicy.sampleFactor===policy.sampleFactor&&q.samplePolicy.mode===policy.mode&&q.samplePolicy.continuous===true&&q.samplePolicy.sourceColor==='nativeContinuous'&&q.samplePolicy.holdPolicy==='none'&&q.samplePolicy.subframeAccurate===false,'SAMPLING');
            gd(q.frames&&q.frames.length===N&&q.fieldEntries&&q.fieldEntries.length===2*N&&s.entries&&s.entries.length===2*N&&q.resources&&q.resources.length===N+2*(N-1)&&q.units&&q.units.centroid==='source-pixel-centers'&&q.units.velocity==='source-pixels-per-second'&&q.units.boundaryWidth==='analysis-pixels','FRAME_SET');
            seen={};raw={};forward={};backward={};fields=[];
            for(j=0;j<q.fieldEntries.length;j++){e=q.fieldEntries[j];k=e.kind;gd((k==='mask'||k==='distance')&&integer(e.sampleIndex)&&e.sampleIndex>=0&&e.sampleIndex<N&&!seen[k+':'+e.sampleIndex]&&e.frame===e.sampleIndex&&finite(e.time)&&Math.abs(e.time-t.startTime-e.sampleIndex*fd)<1e-8&&digest(e.inputSha256)&&e.colorSpec&&e.colorSpec.width===a.width&&e.colorSpec.height===a.height&&e.colorSpec.bitDepth===16&&e.colorSpec.colorType===6&&e.colorSpec.dataChannel==='alpha'&&e.colorSpec.alpha==='straight','FIELD_IDENTITY');
                entry=null;for(k=0;k<s.entries.length;k++)if(s.entries[k].kind===e.kind&&s.entries[k].sampleIndex===e.sampleIndex){gd(entry===null,'FRAME_SET');entry=s.entries[k];}gd(entry&&entry.path===e.path&&entry.bytes===e.bytes&&entry.sha256===e.sha256&&entry.maskSha256===e.maskSha256&&entry.analysisMaskSha256===e.analysisMaskSha256&&entry.inputSha256===e.inputSha256&&entry.generation===e.generation&&entry.sourceRevision===e.sourceRevision&&entry.frame===e.frame&&entry.time===e.time,'FIELD_IDENTITY');
                resource(e);seen[e.kind+':'+e.sampleIndex]=e;fields.push(e.sha256);
            }
            for(j=0;j<q.resources.length;j++){e=q.resources[j];resource(e);if(e.kind==='mask'){gd(integer(e.sampleIndex)&&e.sampleIndex>=0&&e.sampleIndex<N&&!raw[e.sampleIndex]&&e.frame===e.sampleIndex&&finite(e.time)&&Math.abs(e.time-t.startTime-e.sampleIndex*fd)<1e-8&&digest(e.inputSha256)&&e.colorSpec&&e.colorSpec.width===a.width&&e.colorSpec.height===a.height&&e.colorSpec.bitDepth===16&&e.colorSpec.colorType===0,'RESOURCE_IDENTITY');raw[e.sampleIndex]=e;}else{gd((e.kind==='forward'||e.kind==='backward')&&integer(e.from)&&e.from>=0&&e.from<N-1&&e.to===e.from+1&&e.bytes===a.width*a.height*12&&e.inputSha256&&e.inputSha256.length===2&&digest(e.inputSha256[0])&&digest(e.inputSha256[1]),'FLOW_IDENTITY');var rows=e.kind==='forward'?forward:backward;gd(!rows[e.from],'FRAME_SET');rows[e.from]=e;}}
            for(j=0;j<N;j++){e=seen['mask:'+j];f=seen['distance:'+j];frame=q.frames[j];gd(e&&f&&raw[j]&&e.maskSha256===e.sha256&&f.maskSha256===e.sha256&&e.analysisMaskSha256===raw[j].sha256&&f.analysisMaskSha256===raw[j].sha256&&f.inputSha256===e.inputSha256&&raw[j].inputSha256===e.inputSha256,'FIELD_IDENTITY');gd(frame&&frame.sampleIndex===j&&frame.frame===j&&frame.time===e.time&&frame.side===side&&frame.colorInputId===input.id&&frame.inputSha256===e.inputSha256&&frame.maskSha256===e.sha256&&frame.distanceSha256===f.sha256&&typeof frame.cutAdjacent==='boolean','FRAME_SET');
                if(j<N-1)gd(forward[j]&&backward[j]&&forward[j].inputSha256[0]===e.inputSha256&&forward[j].inputSha256[1]===seen['mask:'+(j+1)].inputSha256&&backward[j].inputSha256[0]===forward[j].inputSha256[0]&&backward[j].inputSha256[1]===forward[j].inputSha256[1],'FLOW_IDENTITY');
                gd(frame.flowForwardSha256===(j<N-1?forward[j].sha256:null)&&frame.flowBackwardSha256===(j?backward[j-1].sha256:null),'FLOW_IDENTITY');region(frame.foreground);region(frame.background);gd(Math.abs(frame.foreground.coverage+frame.background.coverage-1)<1e-9,'MEASUREMENTS');
                if(frame.cutAdjacent)gd(frame.foreground.confidence===0&&frame.background.confidence===0&&frame.foreground.velocity[0]===0&&frame.foreground.velocity[1]===0&&frame.background.velocity[0]===0&&frame.background.velocity[1]===0,'MEASUREMENTS');
                var boundary=frame.boundary;gd(boundary&&finite(boundary.coverage)&&boundary.coverage>=0&&boundary.coverage<=1&&(boundary.coverage===0?boundary.centroid===null:boundary.centroid&&boundary.centroid.length===2&&finite(boundary.centroid[0])&&finite(boundary.centroid[1])&&boundary.centroid[0]>=0&&boundary.centroid[0]<=c.width&&boundary.centroid[1]>=0&&boundary.centroid[1]<=c.height),'MEASUREMENTS');
            }
            gd(h.verifyGuidance(s,q)===true,'PROOF');footage('mask');footage('distance');var stream={side:side,packet:s,q:q,fieldHashes:fields};out[side]=stream;out.streams.push(stream);signatures.push([side,input.id,s.maskFootage.id,s.distanceFootage.id,q]);
        }
        out.signature=J.stringify(signatures);return out;
    }
    function depthCheck(c,m,h){
        var s=m.depthSubject||m.subject||{},t=s.timePlan||{},a=s.analysisSpec||{},policy=s.samplePolicy||{},w=m.timePlan||{},f=m.depthFootage,i,e,seen={},paths={},first,sequence,index,fd=c.frameDuration/policy.sampleFactor;
        if(!f)throw fail('STYLE_DEPTH_REQUIRED');
        if(s.schema!==32||!s.fieldSpec||s.fieldSpec.schema!==33||s.fieldSpec.encoding!=='gray16-depth-data'||s.analysisConsumer!=='style-depth33'||s.side!=='a'||s.colorInputId!==m.inputA.id||!m.generation||!m.sourceRevision||s.generation!==m.generation||s.sourceRevision!==m.sourceRevision)throw fail('STYLE_DEPTH_IDENTITY');
        if(a.width!==c.width||a.height!==c.height||!finite(t.startTime)||Math.abs(t.startTime-w.start)>1e-8||t.firstFrame!==0||t.effectiveFrames<2||t.effectiveFrames!==Math.floor(t.effectiveFrames)||t.lastFrame!==t.effectiveFrames-1||!finite(t.frameDuration)||Math.abs(t.startTime+t.lastFrame*t.frameDuration-w.end)>1e-8)throw fail('STYLE_DEPTH_TIME');
        if(policy.mode!=='frameGrid'||policy.sourceColor!=='nativeContinuous'||policy.continuous!==true||policy.holdPolicy!=='none'||policy.subframeAccurate!==false||(policy.sampleFactor!==1&&policy.sampleFactor!==2&&policy.sampleFactor!==4)||!finite(fd)||Math.abs(t.frameDuration-fd)>Math.max(1e-12,fd*1e-9))throw fail('STYLE_DEPTH_SAMPLING');
        if(!s.entries||s.entries.length!==t.effectiveFrames||typeof h.verifyResource!=='function'||typeof h.verifySource!=='function')throw fail('STYLE_DEPTH_RESOURCES');
        if(h.verifySource(m)!==true)throw fail('SUBJECT_STALE');
        for(i=0;i<s.entries.length;i++){e=s.entries[i];
            if(e.kind!=='depth'||e.generation!==m.generation||e.sourceRevision!==m.sourceRevision||!e.colorSpec||e.colorSpec.width!==a.width||e.colorSpec.height!==a.height||e.colorSpec.bitDepth!==16||e.colorSpec.colorType!==0||!/^[a-f0-9]{64}$/i.test(e.sha256||'')||!/^[a-f0-9]{64}$/i.test(e.inputSha256||''))throw fail('STYLE_DEPTH_IDENTITY');
            if(e.sampleIndex!==i||e.frame!==i||!finite(e.time)||Math.abs(e.time-t.startTime-i*t.frameDuration)>1e-8||!e.path||paths['$'+e.path]||!finite(e.bytes)||e.bytes<1||e.bytes!==Math.floor(e.bytes))throw fail('STYLE_DEPTH_FRAME_SET');
            if(h.verifyResource(e)!==true)throw fail('SUBJECT_RESOURCE_CHANGED',e.path);paths['$'+e.path]=true;seen[i]=e;
        }
        if(!(f instanceof FootageItem)||f!==s.depthFootage||f.useProxy||!f.mainSource||f.mainSource.isStill||f.width!==a.width||f.height!==a.height||!finite(f.frameDuration)||Math.abs(f.frameDuration-fd)>Math.max(1e-12,fd*1e-9)||!finite(f.duration)||Math.abs(f.duration/f.frameDuration-t.effectiveFrames)>Math.max(1e-6,t.effectiveFrames*1e-9))throw fail('STYLE_DEPTH_FOOTAGE');
        var rate=f.mainSource.conformFrameRate,expectedRate=1/t.frameDuration,tolerance=Math.pow(2,Math.floor(Math.log(expectedRate)/Math.LN2)-23)+expectedRate*1e-12;if(!finite(rate)||Math.abs(rate-expectedRate)>tolerance)throw fail('STYLE_DEPTH_FOOTAGE');
        first=seen[0];sequence=/^(.*?)([0-9]+)(\.png)$/i.exec(String(first.path).replace(/\\/g,'/'));if(!sequence||!f.file||String(f.file.fsName).replace(/\\/g,'/')!==String(first.path).replace(/\\/g,'/'))throw fail('STYLE_DEPTH_FOOTAGE');
        for(i=0;i<t.effectiveFrames;i++){index=String(Number(sequence[2])+i);while(index.length<sequence[2].length)index='0'+index;if(String(seen[i].path).replace(/\\/g,'/')!==sequence[1]+index+sequence[3])throw fail('STYLE_DEPTH_FRAME_SET');}
    }
    function quality(c,parent){c.resolutionFactor=[1,1];c.motionBlur=true;c.shutterAngle=180;c.shutterPhase=-90;c.motionBlurSamplesPerFrame=Math.max(32,c.motionBlurSamplesPerFrame||0,parent?parent.motionBlurSamplesPerFrame||0:0);c.motionBlurAdaptiveSampleLimit=Math.max(128,c.motionBlurAdaptiveSampleLimit||0,parent?parent.motionBlurAdaptiveSampleLimit||0:0);}
    function qualityState(c){return {resolutionFactor:[c.resolutionFactor[0],c.resolutionFactor[1]],motionBlur:c.motionBlur,shutterAngle:c.shutterAngle,shutterPhase:c.shutterPhase,motionBlurSamplesPerFrame:c.motionBlurSamplesPerFrame,motionBlurAdaptiveSampleLimit:c.motionBlurAdaptiveSampleLimit};}
    function restoreQuality(c,s,errors){var k,a,b;for(k in s)if(s.hasOwnProperty(k))try{c[k]=s[k];}catch(writeError){errors.push('Quality '+k+': '+String(writeError));}for(k in s)if(s.hasOwnProperty(k))try{a=c[k];b=s[k];if(k==='resolutionFactor'?(a[0]!==b[0]||a[1]!==b[1]):a!==b)errors.push('Quality did not restore: '+k);}catch(readError){errors.push('Quality verification '+k+': '+String(readError));}}
    function create(c,suffix,owned,h){var n=app.project.items.addComp(c.name+' / '+suffix,c.width,c.height,c.pixelAspect,c.duration,1/c.frameDuration);owned.push(n);if(c.parentFolder)n.parentFolder=c.parentFolder;if(h.ownItem)h.ownItem(n);quality(n,c);return n;}
    function edge(l,x,y,h){if(!finite(x)||!finite(y)||x<0||y<0||x>20000||y>20000)throw fail('STYLE_EDGE_RANGE','The requested motion needs more than 20000 pixels of edge extension.');var f=fx(l,'CC RepeTile','Dove Mirrored Edge Extension');h.set(f.property('CC RepeTile-0001'),Math.ceil(x));h.set(f.property('CC RepeTile-0002'),Math.ceil(x));h.set(f.property('CC RepeTile-0003'),Math.ceil(y));h.set(f.property('CC RepeTile-0004'),Math.ceil(y));h.set(f.property('CC RepeTile-0005'),4);h.set(f.property('CC RepeTile-0006'),0);return f;}
    function extentCode(code,value){return code+'var extent=Math.ceil('+value+');if(!isFinite(extent)||extent<0||extent>20000)throw Error("STYLE_EDGE_RANGE: required edge extent exceeds CC RepeTile capacity");extent;';}
    function dynamicEdge(l,x,y,h,code){var f=edge(l,0,0,h),i,c=l.containingComp,pre=code+'var W='+c.width+',H='+c.height+',pts=[[0,0],[W,0],[0,H],[W,H]],i,v,extra=0;';for(i=1;i<=4;i++)h.expression(f.property('CC RepeTile-000'+i),extentCode(pre+'for(i=0;i<pts.length;i++){v=thisLayer.fromComp(pts[i],time);if(!v||!isFinite(v[0])||!isFinite(v[1]))throw Error("STYLE_EDGE_RANGE: transform is singular");extra=Math.max(extra,'+(i<3?'Math.abs(v[0]-W/2)-W/2':'Math.abs(v[1]-H/2)-H/2')+');}\n','8+extra+'+(i<3?x:y)+'*Math.abs(E)'));return f;}
    function projectedEdge(l,c,h){var f=edge(l,0,0,h),i,pre='var W='+c.width+',H='+c.height+',pts=[[0,0],[W,0],[0,H],[W,H]],i,v,extent=0;';for(i=1;i<=4;i++)h.expression(f.property('CC RepeTile-000'+i),extentCode(pre+'for(i=0;i<pts.length;i++){v=thisLayer.fromCompToSurface(pts[i],time);if(!v||!isFinite(v[0])||!isFinite(v[1]))throw Error("STYLE_EDGE_RANGE: projection is singular");extent=Math.max(extent,'+(i<3?'Math.abs(v[0]-W/2)-W/2':'Math.abs(v[1]-H/2)-H/2')+');}\n','extent+8'));return f;}
    function gray(l,h){var f=fx(l,'ADBE Tint','Dove Luminance');h.set(f.property('ADBE Tint-0003'),100);}
    function sliceGuide(c,p,owned,h){if(p.mapSlices<=0&&p.sliceShift<=0)return null;var comp=create(c,'continuous slice field',owned,h),l=comp.layers.addShape(),root=l.property('ADBE Root Vectors Group'),i,n=Math.round(p.sliceCount);h.set(tr(l,'ADBE Anchor Point'),[0,0]);h.set(tr(l,'ADBE Position'),[0,0]);for(i=0;i<n;i++){var group=root.addProperty('ADBE Vector Group'),body=group.property('ADBE Vectors Group');body.addProperty('ADBE Vector Shape - Rect');body.addProperty('ADBE Vector Graphic - Fill');var rect=body.property('ADBE Vector Shape - Rect'),fill=body.property('ADBE Vector Graphic - Fill'),v=((i*7+3)%n)/(n-1);h.set(rect.property('ADBE Vector Rect Size'),[c.width+4,c.height/n+1]);h.set(rect.property('ADBE Vector Rect Position'),[c.width/2,(i+.5)*c.height/n]);h.set(fill.property('ADBE Vector Fill Color'),[v,v,v,1]);h.set(fill.property('ADBE Vector Fill Opacity'),100);}return comp;}
    function gradientGuide(c,m,p,owned,h){var map=create(c,'gradient wipe guide',owned,h),l,f;if(p.guideMode===0){l=rectangle(map,'Dove Linear Reveal Priority',h);f=fx(l,'ADBE Ramp','Dove Linear Gradient');var a=p.wipeAngle*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a),r=(Math.abs(dx)*c.width+Math.abs(dy)*c.height)/2;h.set(f.property('ADBE Ramp-0001'),[c.width/2-dx*r,c.height/2-dy*r]);h.set(f.property('ADBE Ramp-0002'),[1,1,1,1]);h.set(f.property('ADBE Ramp-0003'),[c.width/2+dx*r,c.height/2+dy*r]);h.set(f.property('ADBE Ramp-0004'),[0,0,0,1]);h.set(f.property('ADBE Ramp-0005'),1);}else{l=full(map,m.inputB,p.guideMode===1?'Dove Reveal Luminance':'Dove Reveal Contours',h);if(p.guideMode===2)fx(l,'ADBE Find Edges','Dove Reveal Edges');gray(l,h);if(p.guideMode===2||!p.lumaBright)fx(l,'ADBE Invert','Dove Higher Priority First');}f=fx(l,'ADBE Gaussian Blur 2','Dove Guide Smoothing');h.set(f.property('ADBE Gaussian Blur 2-0001'),c.width*.07*p.smooth/100);h.set(f.property('ADBE Gaussian Blur 2-0003'),1);f=fx(l,'ADBE Easy Levels2','Dove Guide Range');h.set(f.property('ADBE Easy Levels2-0003'),p.levelsLow/100);h.set(f.property('ADBE Easy Levels2-0004'),p.levelsHigh/100);return {map:map,raw:map,slices:sliceGuide(c,p,owned,h)};}
    // 5.1 priority fields. The Rust plan specifies the active planes,
    // normalized opacities, seeds and spacing. AE samples the real A/B
    // compositions and model sequences at render time. All operations in
    // this function affect the hidden guide only, never the image alpha.
    function gradient51(c,m,owned,h) {
        var g0=m.gradient,q=g0.plan,p=q.source,a=q.alpha,W=c.width,H=c.height,S=Math.min(W,H);
        var dx=q.axis[0],dy=q.axis[1],span=Math.abs(dx)*W+Math.abs(dy)*H,cross=Math.abs(dy)*W+Math.abs(dx)*H;
        var white=[1,1,1,1],black=[0,0,0,1],raw,shaped,l,f,i;
        function stage(name) {var comp=create(c,name,owned,h);comp.motionBlur=false;return comp;}
        function alpha(layer,k){h.set(tr(layer,'ADBE Opacity'),a[k]);}
        function blur(layer,size,vertical){
            var b=fx(layer,'ADBE Gaussian Blur 2','Dove Guide Smoothing');
            h.set(b.property('ADBE Gaussian Blur 2-0001'),size);
            if(vertical)h.set(b.property('ADBE Gaussian Blur 2-0002'),3);
            h.set(b.property('ADBE Gaussian Blur 2-0003'),1);
        }
        function priority(layer,low,high) {
            // AE 27 can drop Levels' pseudo input handles on reopen.
            // This field contains scalar priorities, linear in code space.
            // Apply (value-low)/(high-low) with persistent native controls.
            if(low===0&&high===1)return;
            var span=high-low,ev=Math.log(1/span)/Math.LN2,bias=-low/span;
            function range(name,gain,offset){
                var t=fx(layer,'ADBE Exposure2',name);
                h.set(t.property('ADBE Exposure2-0022'),1);
                h.set(t.property('ADBE Exposure2-0003'),gain);
                h.set(t.property('ADBE Exposure2-0004'),offset);
            }
            if(!finite(ev)||!finite(bias)||!(span>0))throw fail('INVALID_STYLE_PARAM','gwLow');
            // Offset is limited to +/-2. Narrow ranges need two passes.
            if(bias < -2){range('Dove Guide Black',0,-low);bias=0;}
            range('Dove Guide Range',ev,bias);
        }
        function sample(comp,input,name) {
            var layer=full(comp,input,name,h),keep=fx(layer,'ADBE Shift Channels','Dove Guide RGB');
            h.set(keep.property('ADBE Shift Channels-0001'),9);
            return layer;
        }
        function difference(k,tint) {
            var comp=stage(tint?'selected colour':'pair comparison'),first,b,layer;
            if(tint) {first=rectangle(comp,'Dove Selected Colour',h);colorShape(first,p.gwTint,h);}
            else first=sample(comp,m.inputA,'Dove Source A');
            b=sample(comp,m.inputB,'Dove Source B');b.blendingMode=BlendingMode.DIFFERENCE;
            layer=full(raw,comp,tint?'Dove Colour Priority':'Dove Similar Priority',h);
            gray(layer,h);if(tint)priority(layer,0,q.range);
            fx(layer,'ADBE Invert','Dove Nearby First');alpha(layer,k);
        }
        function linear(layer,x0,y0,x1,y1,radial) {
            var b=fx(layer,'ADBE Ramp','Dove Priority Field');
            h.set(b.property('ADBE Ramp-0001'),[x0,y0]);h.set(b.property('ADBE Ramp-0002'),white);
            h.set(b.property('ADBE Ramp-0003'),[x1,y1]);h.set(b.property('ADBE Ramp-0004'),black);
            h.set(b.property('ADBE Ramp-0005'),radial?2:1);
        }
        function strips() {
            // A continuous shape with a vertical Gaussian can lose up to
            // two edge rows on AE 27. Rasterize only the synthetic strips
            // into their own full-size field before blending the weights.
            var stripField=stage('strip priorities');
            var n=q.slices.length,s=stripField.layers.addShape(),j,body,rect,fill,v;
            s.name='Dove Layered Strips';s.motionBlur=false;
            h.set(tr(s,'ADBE Anchor Point'),[W/2,H/2]);h.set(tr(s,'ADBE Position'),[W/2,H/2]);
            h.set(tr(s,'ADBE Rotate Z'),p.wipeAngle);
            for(j=0;j<n;j++){
                v=q.slices[j];
                body=s.property('ADBE Root Vectors Group').addProperty('ADBE Vector Group').property('ADBE Vectors Group');
                body.addProperty('ADBE Vector Shape - Rect');body.addProperty('ADBE Vector Graphic - Fill');
                rect=body.property('ADBE Vector Shape - Rect');fill=body.property('ADBE Vector Graphic - Fill');
                h.set(rect.property('ADBE Vector Rect Size'),[span+6,cross/n+2+(j===0||j===n-1?cross/n*0.5:0)]);
                h.set(rect.property('ADBE Vector Rect Position'),[W/2,H/2+cross*((j+0.5)/n-0.5)+(j===0?-1:(j===n-1?1:0))*cross/n*0.25]);
                h.set(fill.property('ADBE Vector Fill Color'),[v,v,v,1]);h.set(fill.property('ADBE Vector Fill Opacity'),100);
            }
            blur(s,Math.max(0.25,cross/n*0.07),true);
            var channel=sample(raw,stripField,'Dove Strip Priority');
            alpha(channel,6);
        }
        function grain(k,fine){
            var layer=rectangle(raw,fine?'Dove Fine Grains':'Dove Gusts',h),n=fx(layer,'ADBE Fractal Noise','Dove Weather Field');
            h.set(n.property('ADBE Fractal Noise-0002'),fine?1:3);
            h.set(n.property('ADBE Fractal Noise-0010'),fine?Math.max(1.5,S/72):Math.max(10,S*0.14));
            h.set(n.property('ADBE Fractal Noise-0015'),fine?1:3);
            h.set(n.property('ADBE Fractal Noise-0027'),fine?23076:37347);
            alpha(layer,k);
        }
        raw=stage('gradient priority');
        if(a[0])difference(0,false);
        if(a[1]){
            l=sample(raw,m.inputB,'Dove Luminance Priority');gray(l,h);
            if(!p.gwBright)fx(l,'ADBE Invert','Dove Dark First');alpha(l,1);
        }
        if(a[2])difference(2,true);
        if(a[3]){
            l=sample(raw,m.inputB,'Dove Edge Priority');gray(l,h);f=fx(l,'ADBE Find Edges','Dove Contours');
            h.set(f.property('ADBE Find Edges-0001'),1);alpha(l,3);
        }
        if(a[4]){
            l=g.DoveLive.dataLayer(raw,g0.depth,'Dove Dynamic Depth',g0.owner);
            if(!p.gwNear)fx(l,'ADBE Invert','Dove Far First');alpha(l,4);
        }
        if(a[5]){
            var subject=stage('subject halo');
            g.DoveLive.dataLayer(subject,g0.mask,'Dove Subject Core',g0.owner);
            l=g.DoveLive.dataLayer(subject,g0.mask,'Dove Subject Halo',g0.owner);
            blur(l,Math.min(48,Math.max(2,S*0.08)),false);h.set(tr(l,'ADBE Opacity'),35);
            l=full(raw,subject,'Dove Subject Priority',h);
            if(!p.gwFirst)fx(l,'ADBE Invert','Dove Background First');alpha(l,5);
        }
        if(a[6])strips();
        if(a[7]){
            l=rectangle(raw,'Dove Direction',h);
            linear(l,(W-dx*span)/2,(H-dy*span)/2,(W+dx*span)/2,(H+dy*span)/2,false);alpha(l,7);
        }
        if(a[8]){
            var cells=stage('organic cells'),cell,bx,by;
            for(i=0;i<q.cells.length;i++){
                cell=q.cells[i];bx=W*cell[0];by=H*cell[1];
                l=rectangle(cells,'Dove Cell '+String(i+1),h);
                linear(l,bx,by,bx+S*cell[2]+Math.sqrt(W*W+H*H)*0.32,by,true);
                if(i)l.blendingMode=BlendingMode.LIGHTEN;
            }
            l=full(raw,cells,'Dove Cell Field',h);blur(l,S*0.04,false);alpha(l,8);
        }
        if(a[9])grain(9,true);
        if(a[10])grain(10,false);
        shaped=stage('gradient shaping');
        l=full(shaped,raw,'Dove Guide Shape',h);
        if(q.smooth>0)blur(l,Math.max(1,S*q.smooth),false);
        if(q.organic>0){
            f=fx(l,'ADBE Turbulent Displace','Dove Natural Warp');
            h.set(f.property('ADBE Turbulent Displace-0002'),Math.min(1000,S*q.organic));
            h.set(f.property('ADBE Turbulent Displace-0003'),Math.min(1000,Math.max(2,S*0.22)));
            h.set(f.property('ADBE Turbulent Displace-0005'),3);
            h.set(f.property('ADBE Turbulent Displace-0010'),51);
        }
        // 5.1 encoded low values first and inverted the native wipe.
        // Here priority is high first, so both level endpoints mirror.
        priority(l,1-q.high,1-q.low);
        // Native warp/blur can also attenuate alpha at raster boundaries.
        // The guide is scalar data. Never alter either displayed image.
        if(q.organic>0||q.smooth>0){
            f=fx(l,'ADBE Shift Channels','Dove Guide Coverage');
            h.set(f.property('ADBE Shift Channels-0001'),9);
        }
        return {map:shaped,raw:raw,slices:null};
    }
    function guide(c,m,p,owned,h){
        if(m.type==='gradientwipe') {
            if(m.gradient&&m.gradient.plan)return gradient51(c,m,owned,h);
            return gradientGuide(c,m,p,owned,h);
        }
        var map=create(c,'live content guide',owned,h),slices=sliceGuide(c,p,owned,h),sum=p.mapLuma+p.mapSimilar+p.mapEdges+p.mapColor+p.mapSlices+p.mapDepth;if(sum<=0)sum=1;
        var color=usesPair(m)?m.inputB:m.inputA,l=full(map,color,'Dove Current Luminance',h);gray(l,h);if(!p.lumaBright)fx(l,'ADBE Invert','Dove Dark First');h.set(tr(l,'ADBE Opacity'),100*p.mapLuma/sum);
        if(p.mapSimilar>0){var local=create(c,'live similarity',owned,h),first=full(local,m.inputA,usesPair(m)?'Dove Similarity A':'Dove Local Neighborhood',h),second;if(usesPair(m)){second=full(local,m.inputB,'Dove Similarity B',h);}else{var b=fx(first,'ADBE Gaussian Blur 2','Dove Neighborhood Radius');h.set(b.property('ADBE Gaussian Blur 2-0001'),2+c.width*.02*p.smooth/100);h.set(b.property('ADBE Gaussian Blur 2-0003'),1);second=full(local,m.inputA,'Dove Current Detail',h);}second.blendingMode=BlendingMode.DIFFERENCE;if(legacySingle(m)){gray(first,h);gray(second,h);}l=full(map,local,'Dove Similarity Priority',h);if(!legacySingle(m)){gray(l,h);fx(l,'ADBE Invert','Dove Similar Regions First');}l.blendingMode=BlendingMode.ADD;h.set(tr(l,'ADBE Opacity'),100*p.mapSimilar/sum);}
        if(p.mapEdges>0){l=full(map,color,'Dove Current Contours',h);fx(l,'ADBE Find Edges','Dove Contours');gray(l,h);fx(l,'ADBE Invert','Dove Contours First');l.blendingMode=BlendingMode.ADD;h.set(tr(l,'ADBE Opacity'),100*p.mapEdges/sum);}
        if(p.mapColor>0){l=full(map,color,'Dove Current Color Guide',h);var k=fx(l,'ADBE Linear Color Key2','Dove Selected Color');h.set(k.property('ADBE Linear Color Key2-0002'),3);h.set(k.property('ADBE Linear Color Key2-0003'),p.bridgeColor);h.set(k.property('ADBE Linear Color Key2-0005'),p.colorRange*.6);h.set(k.property('ADBE Linear Color Key2-0006'),10+p.colorRange*.4);h.set(k.property('ADBE Linear Color Key2-0007'),2);l.blendingMode=BlendingMode.ADD;h.set(tr(l,'ADBE Opacity'),100*p.mapColor/sum);}
        if(p.mapSlices>0){l=full(map,slices,'Dove Slice Guide',h);l.blendingMode=BlendingMode.ADD;h.set(tr(l,'ADBE Opacity'),100*p.mapSlices/sum);}
        if(p.mapDepth>0){l=full(map,m.depthFootage,'Dove Dynamic Depth',h);l.startTime=(m.depthSubject||m.subject).timePlan.startTime;l.inPoint=l.startTime;l.outPoint=Math.min(map.duration,l.startTime+m.depthFootage.duration);l.frameBlendingType=FrameBlendingType.NO_FRAME_BLEND;l.motionBlur=false;gray(l,h);if(p.depthNear)fx(l,'ADBE Invert','Dove Near First');l.blendingMode=BlendingMode.ADD;h.set(tr(l,'ADBE Opacity'),100*p.mapDepth/sum);}
        var shaped=create(c,'shaped live guide',owned,h),source=full(shaped,map,'Dove Guide Shape',h),f=fx(source,'ADBE Gaussian Blur 2','Dove Guide Smoothing');h.set(f.property('ADBE Gaussian Blur 2-0001'),c.width*.07*p.smooth/100+2);h.set(f.property('ADBE Gaussian Blur 2-0003'),1);
        f=fx(source,'ADBE Easy Levels2','Dove Guide Range');h.set(f.property('ADBE Easy Levels2-0003'),p.levelsLow/100);h.set(f.property('ADBE Easy Levels2-0004'),p.levelsHigh/100);
        f=fx(source,'ADBE Turbulent Displace','Dove Organic Guide');h.set(f.property('ADBE Turbulent Displace-0002'),Math.min(1000,c.width*.035*p.organic/100));h.set(f.property('ADBE Turbulent Displace-0003'),Math.min(1000,Math.max(2,c.width*.22)));h.expression(f.property('ADBE Turbulent Displace-0006'),'(time-'+m.timePlan.start+')*70;');
        return {map:shaped,raw:map,slices:slices};}
    function dataComp(c,name,owned,h){var x=create(c,name,owned,h);x.motionBlur=false;x.preserveNestedFrameRate=false;x.preserveNestedResolution=false;return x;}
    function dataSample(c,f,name,start,h){var l=full(c,f,name,h);l.startTime=start;l.inPoint=start;l.outPoint=Math.min(c.duration,start+f.duration);l.frameBlendingType=FrameBlendingType.NO_FRAME_BLEND;l.motionBlur=false;l.collapseTransformation=false;h.set(tr(l,'ADBE Anchor Point'),[f.width/2,f.height/2]);h.set(tr(l,'ADBE Scale'),[100*c.width/f.width,100*c.height/f.height]);var ch=fx(l,'ADBE Shift Channels','Dove Alpha Data');h.set(ch.property('ADBE Shift Channels-0002'),1);h.set(ch.property('ADBE Shift Channels-0003'),1);h.set(ch.property('ADBE Shift Channels-0004'),1);h.set(ch.property('ADBE Shift Channels-0001'),9);return l;}
    function protectedMap(c,base,stream,owned,h){
        var s=stream.packet,gain=dataComp(c,'subject motion gain '+stream.side,owned,h),white=rectangle(gain,'Dove Unprotected Gain',h),membership=dataSample(gain,s.maskFootage,'Dove Motion Membership '+stream.side,s.timePlan.startTime,h);white.motionBlur=false;fx(membership,'ADBE Invert','Dove Complement Membership');h.set(tr(membership,'ADBE Opacity'),65);
        var map=dataComp(c,'protected content motion '+stream.side,owned,h),neutral=rectangle(map,'Dove Neutral Displacement',h);neutral.motionBlur=false;colorShape(neutral,[.5,.5,.5,1],h);var source=full(map,base,'Dove Protected Content Field '+stream.side,h),mask=full(map,gain,'Dove Content Motion Gain '+stream.side,h);source.motionBlur=false;mask.motionBlur=false;g.DoveBridge.tools.setMatte(source,mask,TrackMatteType.LUMA);mask.enabled=false;return map;
    }
    function enhancedGuides(c,guides,checked,owned,h){
        var side=checked.b?'b':'a',stream=checked[side],s=stream.packet,priority=dataComp(c,'subject coherent reveal priority',owned,h),base=full(priority,guides.map,'Dove Original Reveal Priority',h),distance=dataSample(priority,s.distanceFootage,'Dove Subject Distance Priority '+side,s.timePlan.startTime,h),mask=dataSample(priority,s.maskFootage,'Dove Priority Membership '+side,s.timePlan.startTime,h),i;
        base.motionBlur=false;fx(distance,'ADBE Invert','Dove Inside Distance First');h.set(tr(distance,'ADBE Opacity'),18);g.DoveBridge.tools.setMatte(distance,mask,TrackMatteType.LUMA);mask.enabled=false;
        guides.baseMap=guides.map;guides.motion={};for(i=0;i<checked.streams.length;i++){stream=checked.streams[i];guides.motion[stream.side]=protectedMap(c,guides.baseMap,stream,owned,h);}guides.map=priority;guides.prioritySide=side;return guides;
    }
    function guidanceCode(stream,c,p){
        var frames=stream.q.frames,rows=[],i,f,a,b,ca,cb,edge,rad=p.flowAngle*Math.PI/180;
        for(i=0;i<frames.length;i++){f=frames[i];a=f.foreground;b=f.background;ca=a.centroid||[c.width/2,c.height/2];cb=b.centroid||[c.width/2,c.height/2];edge=f.boundary.centroid||ca;rows.push('['+[ca[0],ca[1],a.velocity[0],a.velocity[1],a.confidence,cb[0],cb[1],b.velocity[0],b.velocity[1],b.confidence,edge[0],edge[1],f.boundary.coverage,f.cutAdjacent?1:0].join(',')+']');}
        return 'var SG=['+rows.join(',')+'],su=Math.max(0,Math.min(SG.length-1,(time-'+stream.q.timePlan.startTime+')/'+stream.q.timePlan.frameDuration+')),si=Math.floor(su),sj=Math.min(SG.length-1,si+1),sf=su-si,sv=[],z;for(z=0;z<13;z++)sv[z]=SG[si][z]+(SG[sj][z]-SG[si][z])*sf;var GD=['+Math.cos(rad)+','+Math.sin(rad)+'],GC=['+c.width/2+','+c.height/2+'];if(!SG[si][13]&&(sf===0||!SG[sj][13])){var gc=.35*sv[4]+.65*sv[9],vx=.35*sv[2]*sv[4]+.65*sv[7]*sv[9],vy=.35*sv[3]*sv[4]+.65*sv[8]*sv[9],vs=Math.max(Math.abs(vx),Math.abs(vy),1),nx=vx/vs,ny=vy/vs,vm=Math.sqrt(nx*nx+ny*ny),blend=Math.min(.65,gc);if(vm>1e-12){var dx=GD[0]*(1-blend)+nx/vm*blend,dy=GD[1]*(1-blend)+ny/vm*blend,dm=Math.sqrt(dx*dx+dy*dy);if(dm>1e-12)GD=[dx/dm,dy/dm];}var ci=sv[4]>0?0:5,cc=sv[ci+4]*.65,eb=Math.min(.25,sv[12]),cx=sv[ci]+(sv[10]-sv[ci])*eb,cy=sv[ci+1]+(sv[11]-sv[ci+1])*eb;GC=[GC[0]+(cx-GC[0])*cc,GC[1]+(cy-GC[1])*cc];}\n';
    }
    function guidanceReceipt(checked,guides){if(!checked)return null;var streams=[],i,s;for(i=0;i<checked.streams.length;i++){s=checked.streams[i];var hashes=[],j;for(j=0;j<s.q.resources.length;j++)hashes.push(s.q.resources[j].sha256);streams.push({side:s.side,colorInputId:s.packet.colorInputId,sampleCount:s.q.frames.length,maskFootageId:s.packet.maskFootage.id,distanceFootageId:s.side===guides.prioritySide?s.packet.distanceFootage.id:null,distanceUse:s.side===guides.prioritySide?'priority-map-and-boundary-center':'boundary-center',motionMapId:guides.motion[s.side].id,fieldHashes:s.fieldHashes,resourceHashes:hashes});}return {schema:33,consumer:'style-guidance33',recipeVersion:'style-native-v1',measurementRecipe:'style-guidance-v1',generation:checked.a.q.generation,sourceRevision:checked.a.q.sourceRevision,prioritySide:guides.prioritySide,baseGuideId:guides.baseMap.id,priorityMapId:guides.map.id,protection:.65,distanceMix:.18,maximumDirectionBlend:.65,maximumBoundaryCenterBlend:.25,sourceSampling:'nativeContinuous',subframeAccurate:false,streams:streams};}
    function flowSizePixels(width,value){var raw=width*(.12+.005*value),top=width*.62;
        // Preserve the old scale below 900; reserve the remaining native range for every high slider value.
        if(top>1000&&raw>900)raw=900+(raw-900)*100/(top-900);
        return Math.min(1000,Math.max(2,raw));
    }
    function texture(l,mapLayer,c,m,p,code,h,sliceLayer,stream){var W=c.width,H=c.height,rad=p.flowAngle*Math.PI/180,dir=[Math.cos(rad),Math.sin(rad)],dynamic=stream?guidanceCode(stream,c,p):'',f,margin=W*(.03*p.flow/100+.03*p.wriggle/100+.35*p.sliceShift/100+.036*p.blur/100)+8;
        dynamicEdge(l,margin*2,margin*2,h,code);l.motionBlur=true;
        f=fx(l,'ADBE Turbulent Displace','Dove Liquid Flow');h.set(f.property('ADBE Turbulent Displace-0001'),4);h.set(f.property('ADBE Turbulent Displace-0005'),1);h.set(f.property('ADBE Turbulent Displace-0010'),7);h.set(f.property('ADBE Turbulent Displace-0013'),1);
        h.expression(f.property('ADBE Turbulent Displace-0002'),code+(Math.min(1000,W*.03*p.flow/100))+'*E*Math.sin(Math.PI*Math.max(0,Math.min(1,P)));');h.set(f.property('ADBE Turbulent Displace-0003'),flowSizePixels(W,p.flowSize));h.expression(f.property('ADBE Turbulent Displace-0004'),stream?code+dynamic+'[GC[0]+GD[0]*'+(W*.18)+'*P,GC[1]+GD[1]*'+(W*.18)+'*P];':code+'['+(W/2)+'+'+(dir[0]*W*.18)+'*P,'+(H/2)+'+'+(dir[1]*W*.18)+'*P];');h.expression(f.property('ADBE Turbulent Displace-0006'),'(time-'+m.timePlan.start+')*40;');
        f=fx(l,'ADBE Displacement Map','Dove Content Motion');h.set(f.property('ADBE Displacement Map-0001'),mapLayer.index);h.set(f.property('ADBE Displacement Map-0002'),5);h.set(f.property('ADBE Displacement Map-0004'),5);h.set(f.property('ADBE Displacement Map-0006'),2);h.set(f.property('ADBE Displacement Map-0007'),1);
        var movement=W*(.012*p.wriggle/100+.003*p.mapSimilar/100);h.expression(f.property('ADBE Displacement Map-0003'),code+dynamic+(stream?movement+'*(GD[0]*2)':movement*(dir[0]*2))+'*E*Math.sin(Math.PI*Math.max(0,Math.min(1,P)));');h.expression(f.property('ADBE Displacement Map-0005'),code+dynamic+(stream?movement+'*(GD[1]*2+.6)':movement*(dir[1]*2+.6))+'*E*Math.sin(Math.PI*Math.max(0,Math.min(1,P)));');
        if(sliceLayer&&p.sliceShift>0){f=fx(l,'ADBE Displacement Map','Dove Slice Motion');h.set(f.property('ADBE Displacement Map-0001'),sliceLayer.index);h.set(f.property('ADBE Displacement Map-0002'),5);h.set(f.property('ADBE Displacement Map-0004'),5);h.set(f.property('ADBE Displacement Map-0005'),0);h.set(f.property('ADBE Displacement Map-0006'),2);h.set(f.property('ADBE Displacement Map-0007'),1);h.expression(f.property('ADBE Displacement Map-0003'),code+(W*.35*p.sliceShift/100*(dir[0]<-.2?-1:1))+'*E*Math.sin(Math.PI*Math.max(0,Math.min(1,P)));');}
        f=fx(l,'ADBE Gaussian Blur 2','Dove Soft Focus');h.set(f.property('ADBE Gaussian Blur 2-0003'),1);h.expression(f.property('ADBE Gaussian Blur 2-0001'),code+(W*.012*p.blur/100)+'*Math.abs(E)*Math.pow(Math.sin(Math.PI*Math.max(0,Math.min(1,P))),1.5);');
        if(p.bloom>0||p.glow>0){f=fx(l,'ADBE Glo2','Dove Soft Light');h.set(f.property('ADBE Glo2-0002'),160);h.set(f.property('ADBE Glo2-0003'),Math.min(1000,W*(.005+.035*p.bloom/100)));h.expression(f.property('ADBE Glo2-0004'),code+(p.bloom*.0055+p.glow*.016)+'*Math.abs(E)*Math.sin(Math.PI*Math.max(0,Math.min(1,P)));');}
    }
    function whiteShape(c,name,kind,h){var l=c.layers.addShape();l.name=name;l.startTime=0;l.inPoint=0;l.outPoint=c.duration;l.motionBlur=true;h.set(tr(l,'ADBE Anchor Point'),[0,0]);h.set(tr(l,'ADBE Position'),[0,0]);var group=l.property('ADBE Root Vectors Group').addProperty('ADBE Vector Group'),body=group.property('ADBE Vectors Group');body.addProperty('ADBE Vector Shape - '+kind);body.addProperty('ADBE Vector Graphic - Fill');h.set(body.property('ADBE Vector Graphic - Fill').property('ADBE Vector Fill Color'),[1,1,1,1]);h.set(body.property('ADBE Vector Graphic - Fill').property('ADBE Vector Fill Opacity'),100);return l;}
    function shapePath(l,kind){return l.property('ADBE Root Vectors Group').property(1).property('ADBE Vectors Group').property('ADBE Vector Shape - '+kind);}
    function rectangle(c,name,h){var l=whiteShape(c,name,'Rect',h),p=shapePath(l,'Rect');h.set(p.property('ADBE Vector Rect Size'),[c.width+4,c.height+4]);h.set(p.property('ADBE Vector Rect Position'),[c.width/2,c.height/2]);return l;}
    function colorShape(l,color,h){h.set(l.property('ADBE Root Vectors Group').property(1).property('ADBE Vectors Group').property('ADBE Vector Graphic - Fill').property('ADBE Vector Fill Color'),color);}
    function windowGeometry(c,p,code,l,h){var W=c.width,H=c.height,z=p.winSize/100,kind=p.winShape===0?'Ellipse':'Rect',shape=shapePath(l,kind),prefix='ADBE Vector '+kind,diag=Math.sqrt(W*W+H*H),w0,h0,w1,h1;
        if(p.winShape===0){w0=h0=z*Math.min(W,H)*1.2;w1=h1=diag*1.08;}else if(p.winShape===1){w0=w1=W*1.15;h0=z*H*.5;h1=H*1.15;}else{w0=z*W*1.3;h0=w0*H/W;w1=W*1.15;h1=H*1.15;}
        var open=code+'var q=Math.max(0,Math.min(1,(P-'+p.winHold/100+')/'+(1-p.winHold/100)+'));q=q*q*q*(q*(q*6-15)+10);\n';
        h.expression(shape.property(prefix+' Size'),open+'['+w0+'+'+(w1-w0)+'*q,'+h0+'+'+(h1-h0)+'*q];');h.expression(shape.property(prefix+' Position'),open+'['+(p.winX*W/100)+'+'+(W/2-p.winX*W/100)+'*q,'+(p.winY*H/100)+'+'+(H/2-p.winY*H/100)+'*q];');if(kind==='Rect')h.expression(shape.property(prefix+' Roundness'),open+(p.winShape===2?Math.min(w0,h0)*.12:0)+'*(1-q);');return open;
    }
    // Preserve every built-in edge-light default (all <= 70), then use the remaining range without early saturation.
    function edgeLightOpacity(value){return value<=70?value*1.2:84+(value-70)*16/30;}
    function lightPass(c,art,map,m,p,code,owned,h){
        if(p.edgeGlow<=0&&p.leak<=0&&p.flash<=0&&p.silhouette<=0)return null;
        var out=create(c,'continuous light',owned,h),baseLayer=full(out,art,'Dove Light Base',h),l,f,band,front,lead,mapLayer,i,width=.02+.006*p.edgeWidth,bell=code+'var q=Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,P)))),K=Math.abs(E);\n';
        if(p.silhouette>0){l=full(out,usesPair(m)?m.inputB:m.inputA,'Dove Silhouette',h);gray(l,h);f=fx(l,'ADBE Easy Levels2','Dove Silhouette Range');h.set(f.property('ADBE Easy Levels2-0003'),.42);h.set(f.property('ADBE Easy Levels2-0004'),.64);f=fx(l,'ADBE Tint','Dove Silhouette Color');h.set(f.property('ADBE Tint-0001'),[0,0,0,1]);h.set(f.property('ADBE Tint-0002'),p.lightColor);h.set(f.property('ADBE Tint-0003'),100);l.blendingMode=BlendingMode.SCREEN;l.preserveTransparency=true;h.expression(tr(l,'ADBE Opacity'),bell+'var x=Math.max(0,Math.min(1,(P-.06)/.64));x=x*x*(3-2*x);'+p.silhouette+'*(1-x)*q*K;');}
        if(p.edgeGlow>0&&(m.type==='portal'||m.type==='slit'||m.type==='pip')){
            l=whiteShape(out,'Dove Window Front Light',p.winShape===0?'Ellipse':'Rect',h);windowGeometry(c,p,code,l,h);f=l.property('ADBE Root Vectors Group').property(1).property('ADBE Vectors Group').addProperty('ADBE Vector Graphic - Stroke');h.set(f.property('ADBE Vector Stroke Color'),p.lightColor);h.set(f.property('ADBE Vector Stroke Width'),c.width*(.002+.0005*p.edgeWidth));h.set(f.property('ADBE Vector Stroke Opacity'),100);h.set(l.property('ADBE Root Vectors Group').property(1).property('ADBE Vectors Group').property('ADBE Vector Graphic - Fill').property('ADBE Vector Fill Opacity'),0);l.blendingMode=BlendingMode.ADD;l.preserveTransparency=true;h.expression(tr(l,'ADBE Opacity'),bell+edgeLightOpacity(p.edgeGlow)+'*Math.min(1,q*3)*K;');
        }else if(p.edgeGlow>0){
            band=create(c,'moving front band',owned,h);mapLayer=full(band,map,'Dove Front Guide',h);mapLayer.enabled=false;front=rectangle(band,'Dove Front Trailing Threshold',h);lead=rectangle(band,'Dove Front Leading Threshold',h);
            var list=[front,lead];for(i=0;i<list.length;i++){f=fx(list[i],'ADBE Gradient Wipe','Dove Bounded Front');h.set(f.property('ADBE Gradient Wipe-0003'),mapLayer.index);h.set(f.property('ADBE Gradient Wipe-0004'),3);h.set(f.property('ADBE Gradient Wipe-0002'),p.softness/100);h.expression(f.property('ADBE Gradient Wipe-0001'),wipeThreshold(code,i===0?width:0));}
            g.DoveBridge.tools.setMatte(front,lead,TrackMatteType.ALPHA_INVERTED);lead.enabled=false;
            l=full(out,band,'Dove Content Front Light',h);f=fx(l,'ADBE Fill','Dove Front Color');h.set(f.property('ADBE Fill-0002'),p.lightColor);f=fx(l,'ADBE Gaussian Blur 2','Dove Front Softness');h.set(f.property('ADBE Gaussian Blur 2-0001'),c.width*.005);h.set(f.property('ADBE Gaussian Blur 2-0003'),1);l.blendingMode=BlendingMode.ADD;l.preserveTransparency=true;h.expression(tr(l,'ADBE Opacity'),bell+edgeLightOpacity(p.edgeGlow)+'*Math.min(1,q*3)*K;');
        }
        if(p.flash>0){l=rectangle(out,'Dove Colored Flash',h);colorShape(l,p.lightColor,h);l.blendingMode=BlendingMode.ADD;l.preserveTransparency=true;h.expression(tr(l,'ADBE Opacity'),bell+(p.flash*.75)+'*Math.pow(q,3)*K;');}
        if(p.leak>0){l=rectangle(out,'Dove Light Leak',h);f=fx(l,'ADBE Ramp','Dove Directed Leak');h.set(f.property('ADBE Ramp-0002'),p.leakColor);h.set(f.property('ADBE Ramp-0004'),[0,0,0,1]);h.set(f.property('ADBE Ramp-0005'),2);var dx=Math.cos(p.flowAngle*Math.PI/180)*c.width,dy=Math.sin(p.flowAngle*Math.PI/180)*c.height,pos=code+'var t=P*1.6-.8,x='+(c.width/2)+'+'+dx+'*t,y='+(c.height/2)+'+'+dy+'*t;';h.expression(f.property('ADBE Ramp-0001'),pos+'[x,y];');h.expression(f.property('ADBE Ramp-0003'),pos+'[x+'+(Math.max(c.width,c.height)*.85)+',y];');l.blendingMode=BlendingMode.SCREEN;l.preserveTransparency=true;h.expression(tr(l,'ADBE Opacity'),bell+(p.leak*.95)+'*Math.pow(q,1.4)*K;');}
        return out;
    }
    function scaledPose(source,neutral,code){var at=source.lastIndexOf('\n');if(at<0)throw fail('STYLE_SHAKE_EXPRESSION');return code+'var pose=(function(){'+source.substring(0,at)+'\nreturn '+source.substring(at+1)+';})();\n['+neutral[0]+'+(pose[0]-('+neutral[0]+'))*E,'+neutral[1]+'+(pose[1]-('+neutral[1]+'))*E,'+neutral[2]+'+(pose[2]-('+neutral[2]+'))*E];';}
    function shakePass(c,input,m,p,owned,h){var S=g.DoveShake;if(!S||!S.active(p))return null;var out=create(c,'three axis shake',owned,h),mid=full(out,input,'Dove Moving Picture',h),sc=S.scene(S.geometry(c.width,c.height),p,{t0:m.timePlan.start,t1:m.timePlan.end,fps:1/c.frameDuration,cut:m.timePlan.peak}),ex=S.expressions(sc),camera=out.layers.addCamera('Dove Three Axis Camera',[c.width/2,c.height/2]);
        if(typeof AutoOrientType!=='undefined')camera.autoOrient=AutoOrientType.NO_AUTO_ORIENT;
        h.set(tr(camera,'ADBE Position'),[c.width/2,c.height/2,-sc.g.Z]);h.set(tr(camera,'ADBE Orientation'),[0,0,0]);h.expression(tr(camera,'ADBE Position'),scaledPose(ex.position,[c.width/2,c.height/2,-sc.g.Z],m.strengthCode));h.expression(tr(camera,'ADBE Orientation'),scaledPose(ex.orientation,[0,0,0],m.strengthCode));h.set(camera.property('ADBE Camera Options Group').property('ADBE Camera Zoom'),sc.g.Z);mid.threeDLayer=true;mid.motionBlur=true;h.set(tr(mid,'ADBE Position'),[c.width/2,c.height/2,0]);h.set(tr(mid,'ADBE Anchor Point'),[c.width/2,c.height/2,0]);projectedEdge(mid,c,h);return out;
    }
    function matchTransform(l,c,p,code,isB,h,scaleFactor){if(p.match<=0)return;var ax=p.matchAX*c.width/100,ay=p.matchAY*c.height/100,bx=p.matchBX*c.width/100,by=p.matchBY*c.height/100,r=p.matchScale/100;
        if(isB){var x=ax,y=ay;ax=bx;ay=by;bx=x;by=y;r=1/r;}
        h.set(tr(l,'ADBE Anchor Point'),[ax,ay]);var head=code+'var t='+p.match/100+'*'+(isB?'(1-P)':'P')+'*E;';
        h.expression(tr(l,'ADBE Position'),head+'['+ax+'+'+(bx-ax)+'*t,'+ay+'+'+(by-ay)+'*t];');h.expression(tr(l,'ADBE Scale'),head+'var s=100*(1+'+(r-1)+'*t)'+(scaleFactor?'*('+scaleFactor+')':'')+';[s,s];');l.motionBlur=true;
    }
    function pairMatte(c,m,p,code,mapLayer,first,second,h){var windowed=m.type==='portal'||m.type==='slit'||m.type==='pip',kind=windowed&&p.winShape===0?'Ellipse':'Rect',matte=whiteShape(c,'Dove Shared Fusion Matte',kind,h),shape=shapePath(matte,kind),prefix='ADBE Vector '+kind;
        if(windowed){var open=windowGeometry(c,p,code,matte,h);
            h.expression(tr(second,'ADBE Scale'),open+'var s=100*(1-'+(.5*p.winZoom/100)+'*(1-q)*E);[s,s];');
            var blur=fx(matte,'ADBE Gaussian Blur 2','Dove Window Soft Edge');h.expression(blur.property('ADBE Gaussian Blur 2-0001'),open+(c.width*.03*p.softness/100)+'*(1-q);');
        }else{
            h.set(shape.property(prefix+' Size'),[c.width+4,c.height+4]);h.set(shape.property(prefix+' Position'),[c.width/2,c.height/2]);
            var wipe=fx(matte,'ADBE Gradient Wipe','Dove Content Ordered Fusion'),soft=wipe.property('ADBE Gradient Wipe-0002');
            h.set(wipe.property('ADBE Gradient Wipe-0003'),mapLayer.index);h.set(wipe.property('ADBE Gradient Wipe-0004'),3);
            h.set(soft,m.gradient&&m.gradient.plan&&soft.hasMax&&soft.maxValue>=100?p.softness:p.softness/100);
            if(m.gradient&&m.gradient.invert)h.set(wipe.property('ADBE Gradient Wipe-0005'),1);
            h.expression(wipe.property('ADBE Gradient Wipe-0001'),wipeThreshold(code,0));
        }
        if(usesPair(m)&&!(m.gradient&&m.gradient.plan))h.expression(tr(matte,'ADBE Opacity'),m.strengthCode+'100*Math.min(1,Math.abs(E));');
        var secondMatte=matte;if(typeof first.setTrackMatte!=='function'){matte.copyToComp(c);secondMatte=c.layer(1);secondMatte.name='Dove Shared Fusion Matte Copy';}
        g.DoveBridge.tools.setMatte(first,matte,TrackMatteType.ALPHA_INVERTED);g.DoveBridge.tools.setMatte(second,secondMatte,TrackMatteType.ALPHA);matte.enabled=false;secondMatte.enabled=false;second.blendingMode=BlendingMode.ALPHA_ADD;matchTransform(first,c,p,code,false,h);matchTransform(second,c,p,windowed?open:code,true,h,windowed?'1-'+(.5*p.winZoom/100)+'*(1-q)*E':null);return matte;
    }
    function channelColor(c,art,p,code,owned,h){
        if(p.rgb<=0&&p.lensCA<=0)return null;
        var output=create(c,'native separated channels',owned,h),sources=[],i,axis=p.flowAngle*Math.PI/180;
        output.motionBlur=true;output.shutterAngle=180;output.shutterPhase=-90;
        for(i=0;i<3;i++){
            var branch=create(c,'native channel '+i,owned,h),l=full(branch,art,'Dove Channel Color',h),sign=i===0?1:(i===2?-1:0),distance=c.width*.006*p.rgb/100*sign,radial=sign*p.rgb*.02+(2-i)*p.lensCA*.006;
            branch.motionBlur=true;branch.shutterAngle=180;branch.shutterPhase=-90;l.motionBlur=true;
            h.expression(tr(l,'ADBE Position'),code+'var q=Math.sin(Math.PI*Math.max(0,Math.min(1,P)));['+(c.width/2)+'+'+(Math.cos(axis)*distance)+'*q*E,'+(c.height/2)+'+'+(Math.sin(axis)*distance)+'*q*E];');
            h.expression(tr(l,'ADBE Scale'),code+'var s=100+'+radial+'*E*Math.sin(Math.PI*Math.max(0,Math.min(1,P)));[s,s];');
            var border=edge(l,0,0,h),j,pre=code+'var q=Math.sin(Math.PI*Math.max(0,Math.min(1,P))),s=Math.abs(1+'+(radial/100)+'*E*q);if(s<1e-8)throw Error("STYLE_EDGE_RANGE: scale is singular");';for(j=1;j<=4;j++)h.expression(border.property('CC RepeTile-000'+j),extentCode(pre,'8+Math.max(0,('+(j<3?c.width/2:c.height/2)+'+Math.abs('+(j<3?Math.cos(axis)*distance:Math.sin(axis)*distance)+'*q*E))/s-'+(j<3?c.width/2:c.height/2)+')'));
            sources.push(full(output,branch,'Dove Hidden Color Channel '+i,h));sources[i].enabled=false;
        }
        sources.push(full(output,art,'Dove Original Alpha',h));sources[3].enabled=false;
        var collector=full(output,art,'Dove Recombined Color',h),f=fx(collector,'ADBE Set Channels','Dove Native RGBA');
        for(i=0;i<4;i++){h.set(f.property('ADBE Set Channels-000'+(1+2*i)),sources[i].index);h.set(f.property('ADBE Set Channels-000'+(2+2*i)),i+1);}
        return output;
    }
    function build(c,m,h){var p=defaults(m.type,m.params),bits=app.project.bitsPerChannel||8;if(legacySingle(m)){if(bits!==8&&bits!==16&&bits!==32)throw fail('STYLE_COLOR_UNSUPPORTED');}else validate(m.type,bits,p,m.inputB);if(!(c instanceof CompItem)||c.numLayers||!(m.inputA instanceof CompItem)||m.inputA===c||m.inputA.width!==c.width||m.inputA.height!==c.height||m.inputA.duration<c.duration-1e-8||typeof m.strengthCode!=='string')throw fail('STYLE_INPUT_INVALID');if(usesPair(m)&&(!(m.inputB instanceof CompItem)||m.inputB===c||m.inputB.width!==c.width||m.inputB.height!==c.height||m.inputB.duration<c.duration-1e-8))throw fail('STYLE_INPUT_INVALID','The fusion source must be a complete continuous mapped composition.');if(p.mapDepth>0)depthCheck(c,m,h);
        var checked=checkedStyleGuidance(c,m,h),code=progressCode(m.timePlan,p)+m.strengthCode,owned=[],art,map,result,i,originalQuality=qualityState(c);
        try{art=create(c,'artistic '+m.type,owned,h);art.motionBlur=true;var guides=guide(c,m,p,owned,h);if(checked)enhancedGuides(c,guides,checked,owned,h);map=guides.map;var mapLayer=full(art,map,'Dove Live Guide',h);mapLayer.enabled=false;var motionA=checked?full(art,guides.motion.a,'Dove Hidden Protected Motion A',h):mapLayer,motionB=checked&&checked.b?full(art,guides.motion.b,'Dove Hidden Protected Motion B',h):motionA;motionA.enabled=false;motionB.enabled=false;var sliceLayer=guides.slices?full(art,guides.slices,'Dove Hidden Slice Field',h):null;if(sliceLayer)sliceLayer.enabled=false;var picture=full(art,m.inputA,'Dove Current Styled Color',h),second=full(art,usesPair(m)?m.inputB:m.inputA,usesPair(m)?'Dove Explicit Fusion Color':'Dove Content Ordered Color',h),matte=pairMatte(art,m,p,code,mapLayer,picture,second,h);if(usesPair(m))texture(picture,motionA,art,m,p,code,h,sliceLayer,checked&&checked.a);texture(second,motionB,art,m,p,code,h,sliceLayer,checked&&(checked.b||checked.a));
            var channels=channelColor(c,art,p,code,owned,h),light=lightPass(c,channels||art,map,m,p,code,owned,h),shaken=shakePass(c,light||channels||art,m,p,owned,h);quality(c);
            result=full(c,shaken||light||channels||art,'Dove Artistic Current Color',h);result.blendingMode=BlendingMode.NORMAL;h.set(tr(result,'ADBE Opacity'),100);
            if(p.mapDepth>0)depthCheck(c,m,h);if(checked)gd(checkedStyleGuidance(c,m,h).signature===checked.signature,'CHANGED');var ids=[];for(i=0;i<owned.length;i++)ids.push(owned[i].id);return {schema:32,type:m.type,legacySingleStream:legacySingle(m),inputA:m.inputA.id,inputB:m.inputB?m.inputB.id:null,artisticId:art.id,channelCompId:channels?channels.id:null,lightCompId:light?light.id:null,shakeCompId:shaken?shaken.id:null,guideId:map.id,sliceCompId:guides.slices?guides.slices.id:null,neutralId:null,artisticLayerId:result.id,ownedItems:ids,captureCalls:0,progressSource:'DoveCurve',sourceSampling:'nativeContinuous',alphaComposition:'single-output-complementary-native',strengthSemantics:'signed-motion-absolute-energy-bounded-coverage',styleGuidance:guidanceReceipt(checked,guides)};
        }catch(e){var cleanup=[],ownedIds={},j;for(i=0;i<owned.length;i++)ownedIds['$'+owned[i].id]=true;for(i=c.numLayers;i>=1;i--)try{c.layer(i).remove();}catch(removeLayer){cleanup.push(String(removeLayer));}for(i=owned.length-1;i>=0;i--)try{owned[i].remove();}catch(removeItem){cleanup.push(String(removeItem));}if(c.numLayers)cleanup.push('Output layers remain.');for(j=1;j<=app.project.numItems;j++)if(ownedIds['$'+app.project.item(j).id])cleanup.push('Owned item remains: '+app.project.item(j).id);restoreQuality(c,originalQuality,cleanup);if(cleanup.length){e.partialMutation=true;e.cleanupError=cleanup.join('; ');}else e.rolledBack=true;throw e;}}
    g.DoveNativeStyle32={handles:handles,definitions:definitions,defaults:defaults,requirements:requirements,validate:validate,progressCode:progressCode,build:build};
})($.global.__DoveBoot||$.global);
