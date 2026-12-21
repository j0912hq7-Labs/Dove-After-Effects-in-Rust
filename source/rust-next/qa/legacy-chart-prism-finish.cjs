'use strict';
// An uninstalled, source-bound candidate. No replacement of host globals,
// no self-referencing graph, and no edits to any caller-owned layer.
const {A,fs,path,child}=require('./legacy-plan.cjs');
const {createHash}=require('node:crypto');
const metric=require('./legacy-bpc-metric.cjs'),{stableFile}=require('./legacy-chart-probe.cjs');
const origin='9879dc7660a81bf6f7b7f136808cd1739c6e4c0f2a9115e139a4520ff01e127c';
const input=path.join(__dirname,'../Dove/jsx/finish51.jsx');
const digest=s=>createHash('sha256').update(s).digest('hex');
const kinds=['post','shift','matrix'];
const versions={post:4,shift:5,matrix:6};
const modes=['signed','edge','half','window'];
const methods=['raw','red','blue','both','lens','partial','off','again'];
const params={red:[75,0,100],blue:[75,0,100],both:[75,0,100],lens:[0,85,100],partial:[75,0,17.5],off:[75,0,0]};
function candidate(kind,base=fs.readFileSync(input,'utf8')){
    A.equal(digest(base),origin,'5.1 source changed; review the candidate again');
    A.ok(kinds.includes(kind));
    const v=versions[kind],a=base.split('\n');
    // The carrier must be a verified, lower layer at its FINAL index before
    // writing any layer selector or signing any layer. Never evaluate v3.
    function put(i,s){a[i-1]=s;}
    function omit(i,j){for(;i<=j;i++)put(i,null);}
    put(123,a[122].replace('rig.version!==3','rig.version!==3&&rig.version!=='+v));
    put(166,'            // Keep the incoming alpha. Never reference this adjustment layer.');
    omit(167,168);omit(229,232);
    const helper=['    function bind(l,post,i){',
        "        var f=props(l).property(5),j,n,c;",
        '        if(!post||!post.source||post.source.id!==l.source.id||post.index<=l.index||',
        '            post.containingComp.id!==l.containingComp.id||post.id===l.id)conflict();'];
    if(kind==='post'){
        put(180,null);put(181,null);
        helper.push('        for(j=1;j<=3;j++){',
            '            n=i===1?1:3;',
            "            f.property('ADBE Set Channels-000'+(2*j-1)).setValue(j===n?0:post.index);",
            "            f.property('ADBE Set Channels-000'+(2*j)).setValue(j);",
            '        }');
    }else{
        omit(179,184);
        if(kind==='shift'){
            put(179,"            T.fx(l,'ADBE Shift Channels','Dove Channel');");
            helper.push("        f.property('ADBE Shift Channels-0001').setValue(1);",
                "        for(j=1;j<=3;j++)f.property('ADBE Shift Channels-000'+(j+1)).setValue(j===(i===1?1:3)?j+1:10);");
        }else{
            put(179,"            T.fx(l,'ADBE CHANNEL MIXER','Dove Channel');");
            // A bounded negative floor is a DIAGNOSTIC. It cannot establish
            // preservation below -2 and is never an automatic shipping choice.
            helper.push('        for(j=1;j<=3;j++){',
                '            n=i===1?1:3;',
                '            for(c=1;c<=4;c++)f.property(4*(j-1)+c).setValue(c===4?(j===n?0:-200):(j===n&&c===n?100:0));',
                '        }',
                '        f.property(13).setValue(0);');
        }
    }
    helper.push('    }');put(229,helper.join('\n'));
    put(264,"        var made=[];\n        rig={version:old?old.version:"+v+",out:out.id,layers:[]};");
    put(265,[a[264],"        if(!old){",
        "            for(i=0;i<3;i++)made[i]=make(out,post,i,'DOVE_FINISH51|'+m.assets.stamp+'|'+i);",
        "            for(i=1;i<3;i++)bind(made[i],post,i);",
        "        }"].join('\n'));
    put(267,null);put(268,'            l=old?layer(out,old.layers[i],old.out!==out.id):made[i];');
    const result=a.filter(s=>s!==null).join('\n');
    A.doesNotMatch(result,/selfChannel|setValue\(l\.index\)|setValue\(layer\.index\)/);
    return result;
}
function options(group){
    const pilot=group==='prism-finish-pilot';
    A.ok(pilot||group==='prism-finish');
    const choices=kinds.map(kind=>({kind,v:versions[kind],hash:digest(candidate(kind))}));
    return {group,depths:pilot?[32]:[32,16,8],modes:pilot?['signed','edge']:modes.slice(),
        methods:pilot?['raw','red','blue','both','again']:methods.slice(),choices,origin};
}
function key(x){return ['f4',x.beforeBits,x.surface,x.variant,x.method].join('-');}
function active(x){return params[x.method]||[0,0,100];}
function source(x,stem){
    const plan=options(x.survey),last=x.op==='prismFinishEnd',i=last?plan.methods.length:plan.methods.indexOf(x.method);
    A.ok(last?x.method==='end':x.op==='prismFinish'&&i>=0);
    A.ok(plan.depths.includes(x.beforeBits)&&plan.modes.includes(x.surface)&&kinds.includes(x.variant));
    A.equal(x.target,null);A.equal(x.frame,18);A.deepEqual(x.values,active(x));
    A.equal(x.version,versions[x.variant]);A.equal(x.hash,digest(candidate(x.variant)));
    A.ok(x.ids.shot>0&&x.ids.chart>0&&x.ids.shot!==x.ids.chart);
    if(i===0)A.equal(x.before,null);
    else{
        const b=x.before;A.equal(b.epoch,x.epoch);A.equal(b.hash,x.hash);A.equal(b.surface,x.surface);A.equal(b.bits,x.beforeBits);
        A.equal(b.method,plan.methods[i-1]);A.equal(b.plate,x.ids.shot);A.equal(b.chart,x.ids.chart);
        A.ok(b.graph>0&&b.comp>0&&b.comp!==b.graph&&b.bytes>48);
        A.equal(path.basename(b.output),key({...x,method:b.method})+'.png');
        A.equal(path.resolve(path.dirname(b.output)).toLowerCase(),path.resolve(x.proof).toLowerCase());
        A.equal(b.rig?.layers?.length||0,i===1?0:3);
    }
    if(last)A.ok(!x.output);
    else A.equal(path.resolve(x.output).toLowerCase(),path.resolve(x.proof,key(x)+'.png').toLowerCase());
    // The exact candidate closure is bound to a lexical object. Its only
    // environment dependency is a small facade over non-journalled tools.
    const end='})($.global.__DoveBoot || $.global);';
    const body=candidate(x.variant);A.equal(body.split(end).length,2);
    const isolated=body.replace(end,'})(local);');
    A.doesNotMatch(isolated,/\$\.global|\b(?:app|File|Folder|system|eval)\b/);
    const trial=experiment.toString().replace('/*CANDIDATE*/',()=>isolated);
    A.ok(trial.includes('g.DoveFinish51={'));A.doesNotMatch(trial,/\/\*CANDIDATE\*\//);
    const anchor="if(x.op==='frame')result=frame();";A.equal(stem.split(anchor).length,2);
    return stem.replace(anchor,()=>"if(x.op==='prismFinish'||x.op==='prismFinishEnd')result=("+trial+')(x,g,p,c,chart,guard);else '+anchor)
        .replace(/[^\x20-\x7e\r\n\t]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}

// ES3. No change to the existing calibration shot. A new pair of comps is
// created per depth, profile and candidate. All selectors resolve strictly
// down the layer stack, and all previous writes are checked before reuse.
function experiment(x,g,p,c,chart,guard){
    function ok(v,e){if(!v)throw Error(e);}
    function same(a,b){return Math.abs(a-b)<0.00001;}
    var before=x.before,done=x.op==='prismFinishEnd',signed=x.surface==='signed',win=x.surface==='window';
    var token=x.tag+' f4 '+x.beforeBits+' '+x.surface+' '+x.variant,ou,d,src,post,host,under=null,meter=null,mask,shape,f;
    var output,folder,held=g.DoveFinish51,tools=g.DoveBridge.tools,local={DoveBridge:{tools:tools}};
    var root='ADBE Effect Parade',roles=['motion','red','blue'],i,z,guarded,list=[],bindings=[],steps=[],targets=[];
    ok(!tools.journal.open()&&c.id===x.ids.shot&&c.numLayers===1&&chart.id===x.ids.chart&&x.target===null,'wrong test context');
    ok(x.frame===18&&x.beforeBits===p.bitsPerChannel&&x.surface!=='ramp'&&(!signed||p.bitsPerChannel===32),'wrong color depth');
    ok(x.version===(x.variant==='post'?4:(x.variant==='shift'?5:(x.variant==='matrix'?6:0)))&&x.version>0,'wrong implementation');
    /*CANDIDATE*/
    ok(local.DoveFinish51&&held===g.DoveFinish51&&held!==local.DoveFinish51,'candidate is not isolated');
    if(!done){
        output=new File(x.output);folder=new Folder(x.proof);
        ok(folder.exists&&output.parent.fsName===folder.fsName&&!output.exists&&/^[a-z0-9-]+\.png$/.test(output.name),'unavailable output');
    }
    function make(label){
        var v=p.items.addComp(token+label,384,192,1,36/30,30);
        v.comment=token+label;v.resolutionFactor=[1,1];v.time=18/30;return v;
    }
    function verifyComp(v,label){
        ok(v instanceof CompItem&&v.id!==chart.id&&v.id!==c.id&&v.name===token+label&&v.comment===token+label&&
            v.width===384&&v.height===192&&same(v.frameDuration,1/30)&&same(v.duration,36/30)&&same(v.pixelAspect,1)&&
            v.resolutionFactor[0]===1&&v.resolutionFactor[1]===1,'wrong survey comp '+label);
    }
    function verifyLayer(o,id,index,label,source,active,adj,opacity,effects){
        var l=o.layer(index),a=tools.opacity(l);
        ok(id===l.id&&l.source.id===source&&l.comment===token+label&&l.containingComp.id===o.id&&
            !l.locked&&!l.parent&&!l.solo&&!l.guideLayer&&!l.threeDLayer&&!l.motionBlur&&
            l.enabled===active&&l.adjustmentLayer===adj&&l.property(root).numProperties===effects&&
            same(l.inPoint,0)&&same(l.startTime,0)&&same(l.outPoint,36/30)&&same(l.stretch,100)&&
            same(a.value,opacity)&&a.numKeys===0&&!a.expression&&!l.timeRemapEnabled,'wrong survey layer '+label);
        return l;
    }
    function tag(l,label){
        l.comment=token+label;l.name=l.comment;l.motionBlur=false;
        l.inPoint=0;l.startTime=0;l.outPoint=36/30;return l;
    }
    function ensure(){
        ok(!tools.journal.open()&&held===g.DoveFinish51&&!p.renderQueue.rendering,'host changed');
        if(!p.activeItem||p.activeItem.id!==c.id){
            ok(!p.activeItem||p.activeItem.id===ou.id||p.activeItem.id===d.id,'external viewer');
            c.openInViewer().setActive();
        }
        guard();
    }
    function surface(){
        var alpha=win?17.5:(x.surface==='half'?50:100),w=signed?1:0,u=win?1:0,b=before;
        verifyComp(ou,' out');verifyComp(d,' screen');
        ok(ou.id!==d.id&&d.numLayers===1+u+w&&ou.numLayers===(state.finish51?5:2),'unexpected trial layer count');
        src=verifyLayer(ou,b?b.source:src.id,ou.numLayers,' source',chart.id,true,false,alpha,0);
        post=verifyLayer(ou,b?b.post:post.id,ou.numLayers-1,' post',b?b.white:post.source.id,false,true,100,0);
        ok(post.name==='Dove · 后期'&&post.source.width===384&&post.source.height===192,'wrong post carrier');
        var white=post.source.mainSource.color;
        ok(white&&same(white[0],1)&&same(white[1],1)&&same(white[2],1),'unexpected post color');
        mask=src.property('ADBE Mask Parade');
        ok(mask.numProperties===(x.surface==='edge'?1:0),'wrong input mask');
        if(x.surface==='edge')ok(mask.property(1).name===token+' edge'&&mask.property(1).maskMode===MaskMode.ADD,'input matte changed');
        host=verifyLayer(d,b?b.host:host.id,w+1,' host',ou.id,true,false,100,0);
        ok(host.collapseTransformation,'wrong host transform');
        if(win)under=verifyLayer(d,b?b.under:under.id,d.numLayers,' background',chart.id,true,false,100,0);
        if(signed){
            meter=verifyLayer(d,b?b.meter:meter.id,1,' meter',post.source.id,true,true,100,1);
            f=meter.property(root).property(1);
            ok(f.enabled&&f.matchName==='ADBE Exposure2'&&f.property('ADBE Exposure2-0022').value===1&&
                same(f.property('ADBE Exposure2-0004').value,0.5)&&same(f.property('ADBE Exposure2-0003').value,0),'wrong signed offset');
        }
    }
    var state={assets:{stamp:token},window:[12/30,24/30],peak:18/30,cut:18/30,envelope:true},k;
    if(before){
        ok(before.epoch===x.epoch&&before.bits===p.bitsPerChannel&&before.hash===x.hash&&before.plate===c.id&&
            before.chart===chart.id&&before.comp!==before.graph&&before.surface===x.surface,'wrong calibration receipt');
        d=p.itemByID(before.comp);ou=p.itemByID(before.graph);
        state.finish51=before.rig;
    }else{
        ok(x.method==='raw'&&!done,'missing baseline');
        ou=make(' out');d=make(' screen');
        src=tag(ou.layers.add(chart),' source');
        if(win||x.surface==='half')tools.opacity(src).setValue(win?17.5:50);
        if(x.surface==='edge'){
            mask=src.property('ADBE Mask Parade').addProperty('ADBE Mask Atom');mask.name=token+' edge';
            shape=new Shape();shape.vertices=[[48,-192],[336,-192],[336,384],[48,384]];
            shape.inTangents=[[0,0],[0,0],[0,0],[0,0]];shape.outTangents=[[0,0],[0,0],[0,0],[0,0]];shape.closed=true;
            mask.property('ADBE Mask Shape').setValue(shape);mask.property('ADBE Mask Feather').setValue([3,3]);mask.maskMode=MaskMode.ADD;
        }
        post=tag(ou.layers.addSolid([1,1,1],token+' white',384,192,1,36/30),' post');
        post.name='Dove · 后期';post.adjustmentLayer=true;post.enabled=false;
        if(win)under=tag(d.layers.add(chart),' background');
        host=tag(d.layers.add(ou),' host');host.collapseTransformation=true;
        if(signed){
            meter=tag(d.layers.add(post.source),' meter');meter.adjustmentLayer=true;
            f=tools.fx(meter,'ADBE Exposure2','Meter offset');
            f.property('ADBE Exposure2-0022').setValue(1);
            f.property('ADBE Exposure2-0003').setValue(0);
            f.property('ADBE Exposure2-0004').setValue(0.5);
        }
    }
    k={out:ou,mf:true};surface();ensure();
    // An isolated red-/blue-only image disables exactly one verified layer.
    // Its original state is restored before checking the production signature.
    function single(op,restore){
        var m=op==='red'?2:(op==='blue'?1:0),v,a;
        if(!m)return;
        a=state.finish51.layers[m];v=ou.layer(m+1);
        ok(v.id===a.id&&v.comment===a.tag&&v.source.id===post.source.id&&v.adjustmentLayer&&!v.locked&&
            v.enabled===(!restore)&&v.containingComp.id===ou.id&&v.index<post.index,'wrong comparison layer');
        v.enabled=restore;
    }
    if(state.finish51){
        ok(state.finish51.version===x.version&&state.finish51.out===ou.id,'wrong optical version');
        single(before.method,true);local.DoveFinish51.guard(state,k);
    }
    if(done){
        ok(before.method==='again'&&state.finish51&&!ou.layer(1).enabled&&!ou.layer(2).enabled&&!ou.layer(3).enabled,'not switched off');
        ensure();return {closed:true,epoch:x.epoch,comp:d.id,graph:ou.id,hash:x.hash,source:src.id,plate:c.id};
    }
    var rgb=x.values[0],lens=x.values[1],amplitude=x.values[2],active=!!(rgb||lens),q={};
    var spec={finishHighlights:active?1:0,rgb:rgb,lensCA:lens,finishExposure:0,finishRoll:0};
    if(active)spec._finishHighlights=[1,1,0.022,0.008,3.4,1.25,160,48];
    local.DoveFinish51.clean(spec,q);
    q.rgb=rgb;q.lensCA=lens;
    local.DoveFinish51.write(state,k,q,post,'0.5',String(amplitude/100));
    local.DoveFinish51.guard(state,k);surface();
    function values(l,slot){
        var fx=l.property(root),s=fx.property(5),a=[],n,v,special=slot===1?1:3;
        ok(fx.numProperties===5&&fx.property(4).matchName==='ADBE Exposure2'&&s.name==='Dove Channel','bad isolation chain');
        if(x.variant==='post'){
            ok(s.matchName==='ADBE Set Channels','missing post selectors');
            for(n=1;n<=4;n++){
                v=s.property('ADBE Set Channels-000'+(2*n-1)).value;
                ok(v===((n===special||n===4)?0:post.index)&&(v===0||(v>l.index&&ou.layer(v).id===post.id)),'invalid layer selector');
                ok(s.property('ADBE Set Channels-000'+(2*n)).value===n,'wrong restored component');a.push(v,n);
            }
            ok(s.property('ADBE Set Channels-0009').value===0,'unexpected inversion');a.push(0);
        }else{
            var matrix=x.variant==='matrix',channel,coeff,expected;
            ok(s.matchName===(matrix?'ADBE CHANNEL MIXER':'ADBE Shift Channels'),'wrong isolated component');
            for(n=1;n<=(matrix?13:4);n++){
                channel=1+Math.floor((n-1)/4);coeff=(n-1)%4+1;
                if(matrix)expected=n===13?0:(coeff===4?(channel===special?0:-200):(channel===special&&coeff===channel?100:0));
                else expected=n===1?1:(n===special+1?n:10);
                v=s.property(n).value;ok(same(v,expected),'wrong isolation coefficient '+n+' got '+v);a.push(v);
            }
        }
        return a;
    }
    if(state.finish51){
        for(i=0;i<3;i++){
            z=ou.layer(i+1);
            ok(z.id===state.finish51.layers[i].id&&z.index<post.index&&z.source.id===post.source.id&&z.adjustmentLayer,'wrong trial order');
            list.push(z.id);
            if(i){
                bindings.push(values(z,i));
                f=tools.opacity(z);
                steps.push(active?f.valueAtTime(18/30,false):0);
                ok(!active||(f.expressionEnabled&&!String(f.expressionError||'')),'bad opacity expression');
            }
        }
        single(x.method,false);
        for(i=1;i<=3;i++)targets.push(ou.layer(i).enabled);
    }
    ensure();d.saveFrameToPng(18/30,output);
    return {epoch:x.epoch,bits:p.bitsPerChannel,method:x.method,variant:x.variant,surface:x.surface,hash:x.hash,graph:ou.id,comp:d.id,
        source:src.id,post:post.id,white:post.source.id,host:host.id,under:under?under.id:0,meter:meter?meter.id:0,
        chart:chart.id,plate:c.id,rig:state.finish51||null,ids:list,bindings:bindings,enabled:targets,opacity:steps,
        output:output.fsName,bytes:output.length};
}


function verify(x,r){
    for(const field of ['epoch','hash'])A.equal(r[field],x[field],field);
    A.equal(r.plate,x.ids.shot);
    if(x.before)for(const k of ['comp','graph','source'])A.equal(r[k],x.before[k],k);
    if(x.op==='prismFinishEnd'){A.equal(r.closed,true);return;}
    A.equal(r.bits,x.beforeBits);A.equal(r.chart,x.ids.chart);
    for(const field of ['variant','surface','method'])A.equal(r[field],x[field]);
    A.equal(path.resolve(r.output).toLowerCase(),path.resolve(x.output).toLowerCase());
    A.equal(!!r.under,x.surface==='window');A.equal(!!r.meter,x.surface==='signed');
    if(x.before)for(const k of ['host','meter','white','under','post'])A.equal(r[k],x.before[k],k);
    const comps=[r.comp,r.graph,r.plate,r.chart,r.white];
    A.ok(comps.every(n=>n>0&&Number.isInteger(n)));A.equal(new Set(comps).size,comps.length);
    const layers=[r.source,r.post,r.host,...r.ids,...[r.under,r.meter].filter(Boolean)];
    A.ok(layers.every(n=>n>0&&Number.isInteger(n)));A.equal(new Set(layers).size,layers.length);
    const initial=r.method==='raw';
    A.equal(r.ids.length,initial?0:3);
    if(initial){
        A.equal(r.rig,null);A.deepEqual(r.enabled,[]);A.deepEqual(r.bindings,[]);A.deepEqual(r.opacity,[]);return;
    }
    A.equal(r.rig.version,x.version);A.equal(r.rig.out,r.graph);A.equal(r.rig.layers.length,3);
    A.deepEqual(r.ids,r.rig.layers.map(z=>z.id));
    A.ok(r.rig.layers.every(z=>z.source===r.white&&/^\d+$/.test(z.graph)));
    if(x.before.rig)A.deepEqual(r.ids,x.before.ids);
    const [R,B,M]=x.values,v=Math.min(100,M*Math.min(1,Math.max(R,B)*.0125));
    A.deepEqual(r.enabled,[false,!!(R||B)&&r.method!=='blue',!!(R||B)&&r.method!=='red']);
    A.equal(r.opacity.length,2);A.ok(r.opacity.every(q=>Math.abs(q-v)<.01));
    const wanted=[1,3].map(n=>{
        if(r.variant==='post')return [n===1?0:4,1,4,2,n===3?0:4,3,0,4,0];
        if(r.variant==='shift')return [1,n===1?2:10,10,n===3?4:10];
        return [...[1,2,3].flatMap(j=>[1,2,3,4].map(c=>c===4?(j===n?0:-200):(j===n&&c===n?100:0))),0];
    });
    A.deepEqual(r.bindings,wanted);
}
function signal(surface,method,images,bits){
    const src=images.raw,pic=images[method],max=src.depth===16?65535:255,n=384*192;
    const signed=surface==='signed',target={red:[0],blue:[2],both:[0,2],lens:[0,2],partial:[0,2]}[method]||[];
    A.equal(src.depth,bits===8?8:16);A.equal(pic.depth,src.depth);
    function code(p,i,j){return p.data[i*p.channels+j];}
    function point(x){return [0,1,2].map(j=>+(code(pic,384*96+x,j)/max*(bits===32?10:1)-(signed?.5:0)).toFixed(7));}
    const changed=[0,0,0],peak=[0,0,0],mix=[0,0,0],right=[0,0,0],left=[0,0,0],idle=[0,0,0];
    const both=method==='both';
    for(let i=0;i<n;i++){
        const x=i%384;if(src.channels===4&&code(src,i,3)===0&&pic.channels===4&&code(pic,i,3)===0)continue;
        for(let j=0;j<3;j++){
            const v=code(pic,i,j),a=code(src,i,j),d=Math.abs(v-a);
            if(d>1)changed[j]++;
            peak[j]=Math.max(peak[j],d);
            if(x>=99&&x<=103)right[j]=Math.max(right[j],v-a);
            if(x>=86&&x<=90)left[j]=Math.max(left[j],v-a);
            if((x>=64&&x<74)||(x>=121&&x<153))idle[j]=Math.max(idle[j],d);
            if(both)mix[j]=Math.max(mix[j],Math.abs(v-code(j===0?images.red:j===2?images.blue:src,i,j)));
        }
    }
    return {alpha:metric.compare(src,pic),changed,peak,mix:both?mix:null,limit:max,
        target,right,left,idle,extremes:signed?[point(240),point(336)]:null};
}
function flags(method,q){
    const bad=[];
    if(q.alpha.different)bad.push('透明度改变');
    if(q.alpha.solidLoss)bad.push('不透明区出现缺口');
    if(q.target.some(j=>!q.changed[j]))bad.push('目标分量没有可测偏移');
    if(q.peak.some((d,j)=>d>1&&!q.target.includes(j)))bad.push('未移动的分量改变');
    if(q.idle.some(d=>d>1))bad.push('平坦暗部被改色');
    if(q.mix?.some(d=>d>1))bad.push('叠加与单色分量不符');
    if(['red','both'].includes(method)&&q.right[0]<2)bad.push('白色脉冲右侧缺红');
    if(['blue','both'].includes(method)&&q.left[2]<2)bad.push('白色脉冲左侧缺蓝');
    if(!q.target.length&&q.peak.some(Boolean))bad.push('零值或关闭后仍有贡献');
    if(q.extremes){
        const [high,negative]=q.extremes;
        if(high.some((v,j)=>Math.abs(v-[3,2.48,1.84][j])>.0006))bad.push('超白常量区有偏差');
        if(negative.some((v,j)=>Math.abs(v-[-.25,-.205,-.15][j])>.0006))bad.push('负值常量区有偏差');
    }
    return bad;
}
async function run(api){
    const {plan,env,report,check,loc,invoke,delay,record,flag}=api;
    A.deepEqual(plan,options(plan.group));A.equal(env.beforeBits,32);A.equal(env.target,null);
    for(const bits of plan.depths){
        if(bits!==env.beforeBits){
            const ack=await invoke('depth',{bits});A.equal(ack.epoch,env.epoch);A.equal(ack.bpc,bits);env.beforeBits=bits;
        }
        await check();
        for(const surface of plan.modes){
            if(surface==='signed'&&bits!==32)continue;
            let base=null;
            for(const choice of plan.choices){
                const images={};let before=null;
                for(const method of [...plan.methods,'end']){
                    const done=method==='end',op=done?'prismFinishEnd':'prismFinish';
                    const fields={method,surface,survey:plan.group,frame:18,before,variant:choice.kind,version:choice.v,hash:choice.hash,
                        values:active({method})};
                    const id=key({...env,...fields});
                    if(!done){fields.output=child(loc.proof,id+'.png');A.ok(!fs.existsSync(fields.output));}
                    const ack=await invoke(op,fields);verify({...env,...fields,op},ack);
                    if(done)break;
                    const {image,summary}=await stableFile(fields.output,delay);report.frames++;images[method]=image;
                    summary.bytesAtReply=ack.bytes;
                    const q=signal(surface,method,images,bits),issues=flags(method,q);
                    if(method==='raw'){
                        if(surface!=='signed')metric.baseline(surface==='window'?'opaque':surface,18,summary,bits);
                        A.deepEqual(issues,[],'baseline not usable');
                        if(base)A.deepEqual(image.data,base.data,'candidate baseline differs');else base=image;
                    }
                    if(method==='again')A.deepEqual(image.data,images.raw.data,'disabled graph did not restore the image');
                    const row={id,method,surface,bits,variant:choice.kind,summary,receipt:ack,...q,issues};
                    report.items.push(row);record(id,row);for(const why of issues)flag(id,why);
                    before={...ack,bytes:summary.bytes};
                }
                await check();console.log(plan.group,bits,surface,choice.kind,report.frames,report.issues.length);
            }
        }
    }
}
module.exports={options,candidate,source,experiment,key,active,verify,signal,flags,run};

