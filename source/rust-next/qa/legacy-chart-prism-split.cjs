'use strict';
const {A,fs,path,child}=require('./legacy-plan.cjs');
const metric=require('./legacy-bpc-metric.cjs'),delta=require('./legacy-chart-prism-delta.cjs'),{stableFile}=require('./legacy-chart-probe.cjs');
const {createHash}=require('node:crypto');
const fx=['ADBE Color Shift','ADBE CHANNEL MIXER','ADBE Alpha Levels2','ADBE Alpha Levels3','ADBE Channel Blur','ADBE Extract','ADBE Minimax','ADBE Channel Combiner'];
const engine=()=>createHash('sha256').update(fs.readFileSync(require.resolve('./legacy-chart-prism-delta.cjs'))).digest('hex');
function options(group){
 if(/^prism-split-branch(?:-pilot)?$/.test(group))return require('./legacy-chart-prism-branch.cjs').options(group);
    if(group==='prism-split-layers'||group==='prism-split-toggle')return {group,depths:[32],fx:roots.slice()};
    if(group==='prism-split-native')return {group,depths:[32],fx:fx.slice()};
    return movement(group);
}
function source(x,stem){
    A.equal(x.beforeBits,32);A.equal(x.target,null);
 if(/^prism-split-branch(?:-pilot)?$/.test(x.survey))return require('./legacy-chart-prism-branch.cjs').frameSource(x,stem);
    if(x.op==='prismSplitLayers'||x.op==='prismSplitToggle')return styleSource(x,stem);
    if(x.op==='prismSplitRead')return pointSource(x,stem);
    if(x.op!=='prismSplitNative')return frameSource(x,stem);
    A.deepEqual(x.list,fx);A.ok(!x.output&&x.ids.shot>0&&x.ids.chart>0&&x.ids.shot!==x.ids.chart);
    const anchor="if(x.op==='frame')result=frame();";A.equal(stem.split(anchor).length,2);
    return stem.replace(anchor,()=>"if(x.op==='prismSplitNative')result=("+inspect.toString()+')(x,g,p,c,chart,guard);else '+anchor);
}
// No render or viewer action. Each effect gets a disabled private solid
// in a disabled layer. No layer selector or property value is written.
function inspect(x,g,p,c,chart,guard){
    function ok(v,k){if(!v)throw Error(k);}
    var tag=x.tag+' split',d,y,f,z,t,i,j,k,v,a,b,effects=app.effects,seen=[],rows=[],item;
    ok(p.bitsPerChannel===32&&x.target===null&&c.id===x.ids.shot&&chart.id===x.ids.chart&&c.numLayers===1,'wrong shot');
    guard();
    d=p.items.addComp(tag,384,192,1,36/30,30);d.comment=tag;d.time=18/30;
    ok(d.id!==c.id&&d.id!==chart.id&&d.id!==x.ids.view&&!d.numLayers,'wrong new comp');
    for(i=0;i<effects.length;i++){
        z=effects[i];
        if(/Shift|Chromat|[Cc]hannel|[Mm]atrix|[Tt]ransfer|[Aa]lpha|[Cc]lamp|[Oo]ffset|[Mm]inimax/.test(z.matchName))
            seen.push([String(z.matchName),String(z.displayName),String(z.version)]);
    }
    for(i=0;i<x.list.length;i++){
        k=x.list[i];y=d.layers.addSolid([1,1,1],tag+' '+i,384,192,1,36/30);y.comment=tag+' '+i;y.enabled=false;
        ok(y.containingComp.id===d.id&&y.index===1&&y.source.id!==chart.id&&!y.enabled,'wrong sample layer');
        a=y.property('ADBE Effect Parade');item={name:k,id:y.id,source:y.source.id,ok:false,props:[]};
        if(a.canAddProperty(k)){
            f=a.addProperty(k);ok(f&&f.matchName===k&&a.numProperties===1,'unexpected effect');
            f.enabled=false;
            ok(!f.enabled&&!y.enabled,'inspection should stay disabled');
            for(j=1;j<=f.numProperties;j++){
                t=f.property(j);b={index:j,name:t.name,key:t.matchName};
                try{
                    v=t.value;
                    if(typeof v==='string'||typeof v==='number'||typeof v==='boolean'||v instanceof Array)b.value=v;
                    if(t.hasMin)b.min=t.minValue;if(t.hasMax)b.max=t.maxValue;
                    b.expression=!!t.canSetExpression;
                }catch(ignore){b.opaque=true;}
                item.props.push(b);
            }
            item.ok=true;
        }
        rows.push(item);
    }
    ok(d.numLayers===x.list.length,'wrong number of inspected layers');
    for(i=0;i<rows.length;i++){
        y=d.layer(rows.length-i);ok(y.id===rows[i].id&&y.source.id===rows[i].source&&!y.enabled&&y.comment===tag+' '+i,'changed inspection');
    }
    if(!p.activeItem||p.activeItem.id!==c.id){
        ok(!p.activeItem||p.activeItem.id===d.id,'unexpected active comp');c.openInViewer().setActive();
    }
    guard();
    return {epoch:g.DoveRustHost.epoch(),shot:c.id,chart:chart.id,graph:d.id,registry:seen,details:rows,bits:p.bitsPerChannel};
}
function verifyNative(x,r){
    A.equal(r.epoch,x.epoch);A.equal(r.bits,32);A.equal(r.shot,x.ids.shot);A.equal(r.chart,x.ids.chart);
    A.ok(r.graph>0&&r.graph!==r.shot&&r.graph!==r.chart&&r.graph!==x.ids.view);
    A.deepEqual(r.details.map(v=>v.name),fx);A.equal(new Set(r.details.map(v=>v.id)).size,fx.length);
    A.ok(r.registry.every(z=>z.length===3&&z.every(v=>typeof v==='string')));
    for(const f of r.details){
        A.ok(f.id>0&&f.source!==r.chart&&f.source>0);
        A.ok(f.ok?f.props.length>0:f.props.length===0);
        f.props.forEach((v,i)=>{
            A.equal(v.index,i+1);A.ok(v.key);
            if(v.name===''){
                A.equal(f.name,'ADBE Color Shift');A.ok([6,11,16].includes(v.index));
                A.equal(v.key,'ADBE Color Shift-'+String(v.index).padStart(4,'0'));
                A.equal(v.opaque,true);A.ok(!Object.hasOwn(v,'value'));
            }else A.ok(typeof v.name==='string'&&v.name.length>0);
        });
    }
}
const roots=['ADBE Blend Options Group','ADBE Adv Blend Group','ADBE Effect Built In Params'];
// Try only the identified green switch and restore it within the callback.
// A hidden property is reported as unavailable, never exposed with a menu.
function trialSwitch(l,d,i){
    var style=l.property('ADBE Layer Styles'),group=style.property('ADBE Blend Options Group').property('ADBE Adv Blend Group');
    var green=group.property('ADBE G Channel Blend'),red=group.property('ADBE R Channel Blend'),blue=group.property('ADBE B Channel Blend');
    var entry={initial:green.value,active:!!green.active,style:!!style.enabled,set:null,error:null,restored:null};
    if(l.enabled||d.id!==l.containingComp.id||l.index!==1||l.adjustmentLayer!==(i===1)||green.value!==1||red.value!==1||blue.value!==1||
        green.expression||green.numKeys||l.locked)throw Error('unsafe color switch');
    try{green.setValue(0);entry.set=green.value;entry.visible=!!style.enabled;}catch(e){entry.error=String(e);}
    finally{
        if(green.value!==1)green.setValue(1);entry.restored=green.value;
    }
    if(entry.restored!==1||red.value!==1||blue.value!==1||l.enabled)throw Error('failed to restore switch');
    entry.available=entry.set===0&&!entry.error;entry.finalStyle=!!style.enabled;
    return entry;
}
function styleSource(x,stem){
    A.deepEqual(x.list,roots);A.ok(!x.output&&x.ids.shot>0&&x.ids.chart>0&&x.ids.shot!==x.ids.chart);
    const anchor="if(x.op==='frame')result=frame();";A.equal(stem.split(anchor).length,2);
    let code=styleProbe.toString();
    if(x.op==='prismSplitToggle'){
        const point='builtin:read(params,4)';A.equal(code.split(point).length,2);
        code=code.replace(point,()=>point+',toggle:('+trialSwitch.toString()+')(l,d,i)');
    }
    return stem.replace(anchor,()=>"if(x.op==='prismSplitLayers'||x.op==='prismSplitToggle')result=("+code+')(x,g,p,c,chart,guard);else '+anchor);
}
function styleProbe(x,g,p,c,chart,guard){
    function ok(v,k){if(!v)throw Error(k);}
    var tag=x.tag+' blend',d,l,y,out=[],i,style,fx,params;
    ok(p.bitsPerChannel===32&&x.target===null&&c.id===x.ids.shot&&chart.id===x.ids.chart&&c.numLayers===1,'wrong shot');
    guard();
    d=p.items.addComp(tag,384,192,1,36/30,30);d.comment=tag;d.time=18/30;
    ok(d.id!==c.id&&d.id!==chart.id&&d.id!==x.ids.view&&!d.numLayers,'wrong new comp');
    function read(u,depth){
        if(!u)return null;
        var row={name:String(u.name),key:String(u.matchName),children:[]},v,j,n;
        function flag(s){try{if(typeof u[s]==='boolean')row[s]=u[s];}catch(ignore){}}
        flag('canSetEnabled');flag('enabled');flag('canSetExpression');flag('isModified');flag('active');
        if(u.numProperties){
            n=u.numProperties;ok(n<=36&&depth>0,'unexpected nesting');
            for(j=1;j<=n;j++)row.children.push(read(u.property(j),depth-1));
        }else{
            try{
                v=u.value;if(typeof v==='number'||typeof v==='boolean')row.value=v;
                if(u.hasMin)row.min=u.minValue;
                if(u.hasMax)row.max=u.maxValue;
            }catch(ignoreRead){row.opaque=true;}
        }
        return row;
    }
    for(i=0;i<2;i++){
        l=d.layers.addSolid([1,1,1],tag+' '+i,384,192,1,36/30);l.comment=tag+' '+i;l.enabled=false;
        if(i===1)l.adjustmentLayer=true;
        ok(l.containingComp.id===d.id&&l.index===1&&!l.enabled&&!!l.adjustmentLayer===(i===1)&&l.source.id!==chart.id,'wrong blend layer');
        style=l.property('ADBE Layer Styles');
        y=style?style.property('ADBE Blend Options Group'):null;
        fx=l.property('ADBE Effect Parade').addProperty('ADBE Shift Channels');fx.enabled=false;
        params=fx.property('ADBE Effect Built In Params');
        out.push({id:l.id,source:l.source.id,adjustment:!!l.adjustmentLayer,style:style?!!style.enabled:false,blend:read(y,4),
            builtin:read(params,4)});
        ok(!l.enabled&&!fx.enabled&&l.property('ADBE Effect Parade').numProperties===1,'enabled effect');
    }
    ok(d.numLayers===2&&d.layer(1).id===out[1].id&&d.layer(2).id===out[0].id,'changed inspection');
    if(!p.activeItem||p.activeItem.id!==c.id){
        ok(!p.activeItem||p.activeItem.id===d.id,'unexpected active comp');c.openInViewer().setActive();
    }
    guard();return {epoch:g.DoveRustHost.epoch(),shot:c.id,chart:chart.id,graph:d.id,details:out,bits:p.bitsPerChannel};
}
function verifyStyle(x,r){
    A.equal(r.epoch,x.epoch);A.equal(r.bits,32);A.equal(r.shot,x.ids.shot);A.equal(r.chart,x.ids.chart);
    A.ok(r.graph>0&&r.graph!==r.shot&&r.graph!==r.chart&&r.graph!==x.ids.view);
    A.equal(r.details.length,2);A.notEqual(r.details[0].id,r.details[1].id);
    r.details.forEach((item,i)=>{
        A.equal(item.adjustment,i===1);A.ok(item.id>0&&item.source>0&&item.source!==r.chart);
        if(item.blend)A.equal(item.blend.key,roots[0]);
        if(item.builtin)A.equal(item.builtin.key,roots[2]);
        if(x.op==='prismSplitToggle'){
            const control=item.toggle;A.equal(control.initial,1);A.equal(control.restored,1);A.equal(control.style,item.style);
            A.equal(control.available,control.set===0&&!control.error);
        }else A.equal(item.toggle,undefined);
    });
}
async function run(api){
    const {plan,check,env,invoke,report,record}=api;
    A.deepEqual(plan,options(plan.group));A.equal(env.beforeBits,32);A.equal(env.target,null);
 if(/^prism-split-branch(?:-pilot)?$/.test(plan.group))return require('./legacy-chart-prism-branch.cjs').run(api,{evaluate,validateBaseline});
    if(plan.group==='prism-split-layers'||plan.group==='prism-split-toggle'){
        const toggle=plan.group==='prism-split-toggle',op=toggle?'prismSplitToggle':'prismSplitLayers';
        await check();const result=await invoke(op,{list:plan.fx});
        verifyStyle({...env,op},result);report.items.push(result);record(toggle?'split-toggle':'split-layers',result);await check();return;
    }
    if(plan.group!=='prism-split-native')return frames(api);
    await check();
    const result=await invoke('prismSplitNative',{list:plan.fx});
    verifyNative(env,result);report.items.push(result);record('split-native',result);await check();
}

// Same standalone chart as prism-delta. No sampling from an adjustment,
// no reference to another layer, no approximation of the source matte.
const pilot=['raw','empty','exposure','identity','alpha','return','vr-zero','raw-zero','matrix-zero','encoded-zero',
    'retained-zero','retained-red','retained-blue','retained-side','again'];
// Luminance is isolated within a separate adjustment. A stationary copy
// of the highlight signal is subtracted after moving the selected color.
// Only this contribution is clipped, never the underlying source.
const glintMethods=['raw','glint-zero','glint-red','glint-blue','glint-side','glint-one','glint-two','glint-luma',
    'glint-lens','glint-offaxis','glint-uniform','glint-reverse','again'];
function glint(method){
    A.ok(glintMethods.includes(method));
    const kind=method.slice(6),clip=kind==='one'?1:kind==='two'?2:3,zero=kind==='zero';
    const base=delta.channels('add-side'),menu=(match,values)=>({match,values});
    function channel(k){
        const red=k===0,n=red?1:3;
        const [encode,move,decode,diff]=base[k].effects;
        const pos=(i,v)=>{move.values.find(w=>w[0]===i)[1]=v;};
        const gain=kind==='lens'?3.4:kind==='offaxis'?14:36;
        pos(3,kind==='offaxis'?[370,128]:[192,96]);
        pos(red?4:6,zero?0:(red?-1:1)*gain);
        pos(7,kind==='uniform'?0:60);pos(8,kind==='reverse'?1:0);
        const coeff=kind==='luma'?[21.26,71.52,7.22]:red?[21,79,0]:[0,93,7];
        const values=[];
        for(let i=0;i<3;i++)for(let j=0;j<4;j++)values.push([4*i+j+1,j===3?0:coeff[j]]);
        values.push([13,0]);
        const knee=menu('ADBE Exposure2',[[1,1],[22,1],[3,0],[4,-112/255]]);
        const limiter=()=>menu('ADBE Easy Levels2',[[8,clip],[9,clip]]);
        A.equal(encode.values[0][1],9);A.equal(encode.values[1][1],n+1);
        return {blend:'ADD',effects:[menu('ADBE CHANNEL MIXER',values),knee,limiter(),encode,move,decode,diff,limiter()]};
    }
    if(kind==='red')return [channel(0)];if(kind==='blue')return [channel(1)];
    return [channel(0),channel(1)];
}
function glintStats(method,images,mode){
    const now=images[method],base=images.raw;
    const rows=[],flags=[],low=[0,0,0],loss=[0,0,0],independent=[0,0,0];
    const get=(obj,i,j)=>obj.data[i*obj.channels+j],changed=(i,j)=>get(now,i,j)-get(base,i,j);
    const cmp=method==='glint-side';
    for(let y=0;y<192;y++)for(let x=0;x<384;x++){
        const i=384*y+x;
        for(let j=0;j<3;j++){
            const d=changed(i,j);loss[j]=Math.max(loss[j],-d);
            if((x>=64&&x<=70)||(x>=133&&x<=150))low[j]=Math.max(low[j],Math.abs(d));
            if(cmp)independent[j]=Math.max(independent[j],Math.abs(get(now,i,j)-get(j===1?base:(j===0?images['glint-red']:images['glint-blue']),i,j)));
        }
    }
    for(const y of [44,96,148]){
        const sample=[];
        for(const j of [0,2]){
            let sum=0,count=0,peak=0;
            for(let x=65;x<=126;x++){
                const v=changed(y*384+x,j);
                if(v>2){sum+=v*(x-94.5);count+=v;peak=Math.max(peak,v);}
            }
            sample.push({centroid:count?+(sum/count).toFixed(5):null,peak});
        }
        rows.push(sample);
    }
    const right=rows[1][0],left=rows[1][1];
    if(!method.endsWith('-zero')){
        if(!method.endsWith('-blue')&&!(right.centroid>0))flags.push('白脉冲右侧缺红');
        if(!method.endsWith('-red')&&!(left.centroid<0))flags.push('白脉冲左侧缺蓝');
    }
    if(loss.some(v=>v>2))flags.push('有颜色被压暗');
    if(low.some(v=>v>2))flags.push('平坦暗部有变化');
    if(cmp&&independent.some(v=>v>2))flags.push('叠加影响独立通道');
    return {profile:rows,loss,low,independent:cmp?independent:null,flags};
}
const barriers=['raw','encoded-zero','encoded-side','bar-empty','bar-identity','bar-exposure','bar-level','bar-pre','bar-add','bar-tail','again'];
const alphas={thin:0.1,low:0.4,window:17.5};
function barrier(method){
    const effect=(match,values)=>({match,values});
    const rendered=delta.channels('add-side');
    const kind=method.slice(4),normal={blend:'NORMAL',effects:[]};
    if(kind==='identity')normal.effects=recipe('identity')[0].effects;
    else if(kind==='exposure')normal.effects=recipe('exposure')[0].effects;
    else if(kind==='level')normal.effects=[effect('ADBE Alpha Levels3',[[1,0],[2,1],[3,1],[4,0],[5,1]])];
    else if(kind==='pre'){
        const e=recipe('identity')[0].effects[0];
        for(const r of rendered)r.effects.unshift(e);return rendered;
    }else if(kind==='add'){
        normal.blend='ADD';
        normal.effects=[effect('ADBE Shift Channels',[[1,1],[2,10],[3,10],[4,10]])];
    }else if(kind==='tail')return [...rendered,...recipe('identity')];
    else A.equal(kind,'empty');
    return [normal,...rendered];
}
function withAlpha(trial,mode){
    if(!Object.hasOwn(alphas,mode))return trial;
    const value=alphas[mode];
    const node="src.property('ADBE Transform Group').property('ADBE Opacity')";
    const add="src.name=src.comment;",check='function surface(){';
    A.equal(trial.split(add).length,2);A.equal(trial.split(check).length,2);
    return trial.replace(add,add+node+'.setValue('+value+');').replace(check,check+
        "var opacity="+node+";ok(!opacity.numKeys&&!opacity.expression&&Math.abs(opacity.value-"+value+")<0.00001,'changed private opacity');");
}
function validateBaseline(mode,summary){
    if(Object.hasOwn(alphas,mode)){
        const a=alphas[mode]/100;
        for(const spot of Object.values(summary.samples))A.ok(Math.abs(spot[3]-a)<2.1/65535,'incorrect real opacity '+mode+' '+spot[3]);
    }else if(mode!=='signed')metric.baseline(mode,18,summary,32);
}
function movement(group){
    if(group==='prism-split-barrier')return {group,depths:[32],methods:barriers.slice(),modes:['edge','thin','low','window'],engine:engine()};
    if(group==='prism-split-glint')return {group,depths:[32],methods:glintMethods.slice(),modes:['signed','edge'],engine:engine()};
    if(group==='prism-split-points')return {group,depths:[32],methods:['raw','alpha','return','encoded-zero','encoded-side','again'],modes:['edge'],engine:engine()};
    A.ok(group==='prism-split-pilot'||group==='prism-split');
    return {group,depths:[32],methods:pilot.slice(),modes:group==='prism-split-pilot'?['edge']:['opaque','signed','edge'],engine:engine()};
}
function recipe(method){
    if(method.startsWith('bar-'))return barrier(method);
    if(method.startsWith('glint-'))return glint(method);
    if(method==='encoded-side')return delta.channels('add-side');
    A.ok(pilot.includes(method));
    const fixture=delta.channels('add-zero')[0].effects,move=fixture[1],mix=fixture[3],encode=fixture[0],decode=fixture[2];
    const identity={match:'ADBE Shift Channels',values:[[1,1],[2,2],[3,3],[4,4]]};
    const normal=(...effects)=>[{blend:'NORMAL',effects}];
    function useAlpha(effect){
        const r=structuredClone(effect);r.values[0][1]=1;return r;
    }
    if(method==='raw'||method==='again')return [];
    if(method==='empty')return normal();
    if(method==='exposure')return normal({match:'ADBE Exposure2',values:[[1,1],[22,1],[3,0],[4,0]]});
    if(method==='identity')return normal(identity);
    if(method==='alpha')return normal({match:'ADBE Shift Channels',values:[[1,1],[2,2],[3,1],[4,4]]});
    if(method==='return')return normal(encode,decode);
    if(method==='vr-zero')return normal(move);
    if(method==='raw-zero')return normal(encode,move,decode);
    if(method==='matrix-zero')return [{blend:'ADD',effects:[encode,decode,mix]}];
    if(method==='encoded-zero')return delta.channels('add-zero');
    return delta.channels('add-'+method.slice('retained-'.length)).map(r=>({blend:r.blend,effects:[useAlpha(r.effects[0]),...r.effects.slice(1)]}));
}
function key(mode,method){return 'split-'+mode+'-'+method;}
function frameSource(x,stem){
    const ending=x.op==='prismSplitEnd';
    A.ok(ending||x.op==='prismSplit');A.equal(x.frame,18);A.equal(x.engine,engine());
    const plan=movement(x.survey),i=ending?plan.methods.length:plan.methods.indexOf(x.method);
    A.ok(plan.modes.includes(x.mode)&&i>=0);A.equal(x.method,ending?'end':plan.methods[i]);
    A.deepEqual(x.meter,x.mode==='signed'?delta.meter():null);A.deepEqual(x.recipe,ending?[]:recipe(x.method));
    if(i===0){A.equal(x.before,null);A.deepEqual(x.oldRecipe,[]);}
    else{
        A.equal(x.before.method,plan.methods[i-1]);A.equal(x.before.epoch,x.epoch);A.equal(x.before.mode,x.mode);
        A.deepEqual(x.oldRecipe,recipe(x.before.method));A.equal(x.before.layers.length,x.oldRecipe.length);
        A.ok(x.before.comp>0&&x.before.source>0&&x.before.bytes>48);
        A.equal(path.resolve(x.before.output),path.resolve(x.proof,key(x.mode,x.before.method)+'.png'));
    }
    if(!ending)A.equal(path.resolve(x.output),path.resolve(x.proof,key(x.mode,x.method)+'.png'));
    const anchor="if(x.op==='frame')result=frame();";A.equal(stem.split(anchor).length,2);
    const trial=withAlpha(delta.experiment.toString().replace("x.op==='prismDeltaEnd'","x.op==='prismSplitEnd'").replace("x.tag+' delta '","x.tag+' split-test '"),x.mode);
    A.ok(trial.includes("x.op==='prismSplitEnd'")&&trial.includes("x.tag+' split-test '"));
    A.doesNotMatch(trial,/\.sampleImage\(|ADBE Set Channels|ADBE Set Matte|\.setValue\(.*\.index\)/);
    return stem.replace(anchor,()=>"if(x.op==='prismSplit'||x.op==='prismSplitEnd')result=("+trial+')(x,g,p,c,chart,guard);else '+anchor);
}
function verify(x,r){
 if(/^prism-split-branch(?:-pilot)?$/.test(x.survey))return require('./legacy-chart-prism-branch.cjs').verify(x,r);
    A.equal(r.epoch,x.epoch);A.equal(r.mode,x.mode);
    if(x.before){A.equal(r.comp,x.before.comp);A.equal(r.source,x.before.source);}
    if(x.op==='prismSplitEnd'){A.ok(r.closed);A.equal(r.count,x.meter?2:1);return;}
    A.equal(r.bits,32);A.equal(r.frame,18);A.equal(r.plate,x.ids.shot);A.equal(r.input,x.ids.chart);
    A.ok(r.comp>0&&r.source>0&&r.comp!==r.plate&&r.comp!==r.input);A.equal(r.method,x.method);
    A.equal(path.resolve(r.output),path.resolve(x.output));A.equal(!!r.meter,x.mode==='signed');
    A.equal(r.layers.length,x.recipe.length);A.equal(r.bindings.length,x.recipe.length);
    A.ok(r.layers.every(z=>z>0&&z!==r.meter&&z!==r.source&&!x.before?.layers.includes(z)));
    A.equal(new Set(r.layers).size,r.layers.length);
    function read(q,b){
        const values=q?.effects.flatMap(f=>f.values.map(v=>v[1]))||[];
        A.equal(values.length,b.length);values.forEach((v,j)=>typeof v==='number'?A.ok(Math.abs(b[j]-v)<.00001):A.deepEqual(v,b[j]));
    }
    x.recipe.forEach((q,i)=>read(q,r.bindings[i]));read(x.meter,r.readout);
}
function evaluate(mode,method,images){
    const raw=images.raw,pic=images[method],delta=metric.compare(raw,pic),columns=[],rgb=[0,0,0],changed=[0,0,0],mix=[0,0,0];
    const code=(image,i,n)=>n===3&&image.channels===3?65535:image.data[i*image.channels+n];
    const signed=x=>[0,1,2].map(n=>+(10*code(pic,96*384+x,n)/65535-.5).toFixed(7));
    const side=method==='retained-side',issues=[];
    for(let i=0;i<384*192;i++){
        const x=i%384,a=code(raw,i,3),b=code(pic,i,3);
        if(a!==b&&i>=96*384&&i<97*384)columns.push([x,a,b]);
        for(let n=0;n<3;n++){
            const v=code(pic,i,n),d=Math.abs(v-code(raw,i,n));
            rgb[n]=Math.max(rgb[n],d);if(d>2)changed[n]++;
            if(side)mix[n]=Math.max(mix[n],Math.abs(v-code(n===1?raw:images[n===0?'retained-red':'retained-blue'],i,n)));
        }
    }
    const high=mode==='signed'?signed(240):null,negative=mode==='signed'?signed(336):null;
    const control=/^(raw|empty|exposure|identity|vr-zero|matrix-zero|encoded-zero|retained-zero|again)$/.test(method);
    if(delta.different)issues.push('Alpha 变化');
    if(control&&rgb.some(v=>v>2))issues.push('无位移仍有颜色偏差');
    if(side&&mix.some(v=>v>2))issues.push('双通道与独立结果不符');
    if(/^retained-(red|blue|side)$/.test(method)){
        const target=side?[0,2]:method==='retained-red'?[0]:[2];
        if(target.some(n=>!changed[n]))issues.push('没有可测的位移');
        if(changed.some((v,i)=>v&&!target.includes(i)))issues.push('影响未移动的分量');
    }
    if(mode==='signed'&&(control||/^retained-/.test(method))){
        if(high.some((v,i)=>Math.abs(v-[3,2.48,1.84][i])>.0006))issues.push('高光读数有变化');
        if(negative.some((v,i)=>Math.abs(v-[-.25,-.205,-.15][i])>.0006))issues.push('负值读数有变化');
    }
    const record={delta,columns,rgb,changed,mix:side?mix:null,high,negative,issues};
 if(method.startsWith('fork-'))return require('./legacy-chart-prism-branch.cjs').assess(mode,method,images,record,glintStats);
    if(method.startsWith('bar-')){
        const source=images['encoded-side'],color=[0,0,0];
        for(let i=0;i<384*192;i++)for(let j=0;j<3;j++)color[j]=Math.max(color[j],Math.abs(code(source,i,j)-code(pic,i,j)));
        record.compared=color;
        if(color.some(v=>v>2))issues.push('相较独立色散新增色差');
        if(!changed[0]||!changed[2])issues.push('红蓝偏移失效或未达两码');
        if(changed[1])issues.push('绿色分量变化');
    }
    if(method.startsWith('glint-')){
        record.glint=glintStats(method,images,mode);issues.push(...record.glint.flags);
        if(method==='glint-zero'&&rgb.some(v=>v>2))issues.push('零位移有残差');
        if(changed[1]||method==='glint-red'&&changed[2]||method==='glint-blue'&&changed[0])issues.push('未移动的通道改变');
        if(mode==='signed'){
            if(high.some((v,i)=>Math.abs(v-[3,2.48,1.84][i])>.0006))issues.push('超白值被改动');
            if(negative.some((v,i)=>Math.abs(v-[-.25,-.205,-.15][i])>.0006))issues.push('负值被改动');
        }
    }
    return record;
}

// Independent text layer in a new meter comp. The target is an explicitly
// identified second layer containing the completed survey. It cannot be the
// probe itself. The source graph stays unchanged during both reads.
function meterRead(x,g,p,d,c,confirmShot){
    function ok(q,t){if(!q)throw Error(t);}
    var stamp=x.stamp,tag=x.tag+' meter '+stamp,r,render,probe,field,expr,value,error,i;
    ok(/^[a-f0-9]{12}$/.test(stamp)&&x.points.length===2&&x.points[0]===43&&x.points[1]===44,'bad meter');
    ok(d.id===x.before.comp&&d.id!==c.id&&d.id!==x.ids.chart,'wrong sample');
    r=p.items.addComp(tag,384,192,1,36/30,30);r.comment=tag;r.time=18/30;
    ok(r.id!==d.id&&r.id!==c.id&&r.id!==x.ids.chart&&r.id!==x.ids.view&&!r.numLayers,'wrong probe comp');
    render=r.layers.add(d);render.comment=tag+' render';render.name=render.comment;
    probe=r.layers.addText('read '+stamp);probe.comment=tag+' text';probe.name=probe.comment;
    probe.property('ADBE Transform Group').property('ADBE Opacity').setValue(0);
    ok(render.index===2&&probe.index===1&&render.id!==probe.id&&render.source.id===d.id&&r.numLayers===2,'meter owner');
    expr='var L=thisComp.layer(2),a=[],v;';
    for(i=0;i<2;i++){
        expr+='v=L.sampleImage(['+(x.points[i]+0.5)+',96.5],[0.5,0.5],true,time);a.push(v[0],v[1],v[2],v[3]);';
    }
    field=probe.property('ADBE Text Properties').property('ADBE Text Document');
    ok(!field.expression&&!field.numKeys,'unexpected probe content');
    try{
        field.expression=expr+'"'+stamp+'|"+a.join(",");';field.expressionEnabled=true;
        value=String(field.valueAtTime(18/30,false).text);error=String(field.expressionError||'');
    }finally{field.expression='';}
    ok(!field.expression&&render.index===2&&render.source.id===d.id&&probe.index===1&&probe.comment===tag+' text','meter changed');
    if(p.activeItem&&p.activeItem.id===r.id)c.openInViewer().setActive();
    confirmShot();
    return {epoch:g.DoveRustHost.epoch(),bpc:p.bitsPerChannel,frame:18,mode:x.mode,method:x.before.method,source:d.id,
        meter:r.id,reader:probe.id,input:render.id,points:x.points,text:value,error:error};
}
function pointSource(x,stem){
    const q=x.before,plan=movement(x.survey);
    A.equal(plan.group,'prism-split-points');A.equal(x.mode,'edge');A.equal(q.mode,x.mode);A.equal(q.epoch,x.epoch);
    A.equal(x.engine,plan.engine);A.deepEqual(x.points,[43,44]);A.equal(x.frame,18);A.match(x.stamp,/^[a-f0-9]{12}$/);
    A.equal(x.output,undefined);A.equal(x.meter,null);A.ok(q.comp>0&&q.source>0&&q.bytes>48&&!q.meter);
    A.equal(path.resolve(q.output),path.resolve(x.proof,key(x.mode,q.method)+'.png'));
    A.ok(plan.methods.includes(q.method));A.deepEqual(x.oldRecipe,recipe(q.method));A.equal(q.layers.length,x.oldRecipe.length);
    const anchor="if(x.op==='frame')result=frame();";A.equal(stem.split(anchor).length,2);
    const stop='for(i=old.length-1;i>=0;i--)owned(base.layers[i]).remove();';
    const common=delta.experiment.toString();A.equal(common.split(stop).length,2);
    const prefix=common.slice(0,common.indexOf(stop)).replace("x.op==='prismDeltaEnd'","x.op==='prismSplitRead'").replace("x.tag+' delta '","x.tag+' split-test '");
    A.ok(prefix.includes("x.op==='prismSplitRead'"));A.ok(prefix.includes("x.tag+' split-test '"));
    const program=prefix+'return ('+meterRead.toString()+')(x,g,p,d,c,confirmShot);}\nthrow Error("missing prior receipt");}';
    A.doesNotMatch(program,/\.remove\(|saveFrameToPng|\.setValue\(.*\.index\)/);
    return stem.replace(anchor,()=>"if(x.op==='prismSplitRead')result=("+program+')(x,g,p,c,chart,guard);else '+anchor);
}
function points(x,r){
    A.equal(x.op,'prismSplitRead');A.equal(r.epoch,x.epoch);A.equal(r.mode,x.mode);A.equal(r.method,x.before.method);
    A.equal(r.source,x.before.comp);A.deepEqual(r.points,x.points);A.equal(r.frame,18);A.equal(r.bpc,32);
    A.ok(r.reader>0&&r.input>0&&r.reader!==r.input&&r.meter>0&&![r.source,x.ids.shot,x.ids.chart,x.ids.view].includes(r.meter));
    A.equal(r.error,'');const [stamp,text,...extra]=r.text.split('|');A.equal(stamp,x.stamp);A.equal(extra.length,0);
    const channels=text.split(',');A.equal(channels.length,8);A.ok(channels.every(v=>v.trim().length&&Number.isFinite(Number(v))));
    const a=channels.map(Number);
    return {x43:a.slice(0,4),x44:a.slice(4),code43:Math.round(a[3]*65535),code44:Math.round(a[7]*65535)};
}
async function frames(api){
    const {plan,env,report,check,invoke,loc,record,delay,flag}=api;
    for(const mode of plan.modes){
        await check();const images={};let before=null;
        for(const method of [...plan.methods,'end']){
            const last=method==='end',id=key(mode,method),op=last?'prismSplitEnd':'prismSplit';
            const fields={mode,method,survey:plan.group,frame:18,before,engine:plan.engine,recipe:last?[]:recipe(method),
                oldRecipe:before?recipe(before.method):[],meter:mode==='signed'?delta.meter():null};
            if(!last){fields.output=child(loc.proof,id+'.png');A.ok(!fs.existsSync(fields.output));}
            const ack=await invoke(op,fields);verify({...env,...fields,op},ack);
            if(last)break;
            const {image,summary}=await stableFile(fields.output,delay);A.equal(summary.pngDepth,16);report.frames++;
            summary.bytesAtReply=ack.bytes;images[method]=image;
            const data=evaluate(mode,method,images);
            if(method==='raw'){
                validateBaseline(mode,summary);
                A.deepEqual(data.issues,[]);
            }
            if(method==='again')A.deepEqual(image.data,images.raw.data);
            const row={id,method,mode,summary,receipt:ack,...data};
            report.items.push(row);record(id,row);
            for(const why of data.issues)flag(id,why);
            before={comp:ack.comp,source:ack.source,meter:ack.meter,layers:ack.layers,method,mode,epoch:env.epoch,output:ack.output,bytes:summary.bytes};
            if(plan.group==='prism-split-points'){
                const read={survey:plan.group,mode,frame:18,before,engine:plan.engine,oldRecipe:recipe(method),meter:null,
                    points:[43,44],stamp:require('node:crypto').randomBytes(6).toString('hex')};
                const response=await invoke('prismSplitRead',read);
                const data=points({...env,...read,op:'prismSplitRead'},response);
                record(id+'-points',{id,method,mode,data,response});
            }
        }
        await check();console.log(plan.group,mode,report.frames,report.issues.length);
    }
}
module.exports={options,source,inspect,verifyNative,run,recipe,key,verify,evaluate,points,validateBaseline,verifyStyle};

