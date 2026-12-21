'use strict';
const test=require('node:test'),A=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm');
const prism=require('./legacy-chart-prism.cjs'),split=require('./legacy-chart-prism-split.cjs');
const delta=require('./legacy-chart-prism-delta.cjs'),chart=require('./legacy-chart.cjs');
const base={beforeBits:32,target:null,ids:{shot:1,chart:2,view:3},proof:path.resolve('never-used'),epoch:8,frame:18};
const groups=['native','pilot','','points','glint','barrier','layers','toggle'];
test('isolated split survey uses fixed plans and only distinct readout layers',()=>{
    const ac=process.execArgv.includes('--expose-internals')?require('internal/deps/acorn/acorn/dist/acorn'):null;
    let n=0;
    function inspect(x){
        const s=prism.source(x);if(ac)ac.parse(s,{ecmaVersion:3,allowReserved:'never'});else new vm.Script(s);
        A.doesNotMatch(s,/executeCommand\(|\.purge\(|ADBE Set Channels|ADBE Set Matte|CC Composite|\.setValue\(.*\.index\)/);
        n++;
    }
    for(const key of groups){
        const group='prism-split'+(key?'-'+key:''),plan=chart.options(group);
        A.deepEqual(plan,prism.options(group));
        if(plan.fx){
            const op=key==='toggle'?'prismSplitToggle':key==='layers'?'prismSplitLayers':'prismSplitNative';
            const req={...base,op,list:plan.fx};inspect(req);A.throws(()=>prism.source({...req,list:['other']}));continue;
        }
        for(const mode of plan.modes){
            let before=null;
            for(const method of [...plan.methods,'end']){
                const end=method==='end',output=path.join(base.proof,split.key(mode,method)+'.png'),recipe=end?[]:split.recipe(method);
                const req={...base,mode,method,before,output,recipe,op:end?'prismSplitEnd':'prismSplit',engine:plan.engine,survey:group,
                    oldRecipe:before?split.recipe(before.method):[],meter:mode==='signed'?delta.meter():null};
                inspect(req);
                A.throws(()=>prism.source({...req,engine:'invalid'}));
                if(!end)A.throws(()=>prism.source({...req,output:'outside.png'}));
                if(before)A.throws(()=>prism.source({...req,before:{...before,bytes:-1}}));
                if(recipe.length)A.throws(()=>prism.source({...req,recipe:[{...recipe[0],blend:'INVALID'}]}));
                before={comp:4,source:5,method,mode,epoch:8,output,bytes:555,layers:recipe.map((v,i)=>i+18)};
                if(key==='points'&&!end){
                    const q={...base,mode,before,op:'prismSplitRead',engine:plan.engine,survey:group,oldRecipe:recipe,meter:null,points:[43,44],stamp:'a123456789ab'};
                    inspect(q);
                    A.throws(()=>prism.source({...q,points:[0,384]}));
                    const r={epoch:8,bpc:32,method,mode,source:4,reader:33,input:34,meter:19,frame:18,points:q.points,error:'',
                        text:q.stamp+'|0,0,0,0.0001,0,0,0,1'};
                    A.equal(split.points(q,r).code43,7);
                    A.throws(()=>split.points(q,{...r,input:r.reader}));
                    A.throws(()=>split.points(q,{...r,text:r.text+'bad'}));
                    A.throws(()=>split.points(q,{...r,meter:4}));
                }
            }
        }
    }
    A.ok(n>=156);
});
test('the only allowed blank property names are three identified separators',()=>{
    const plan=split.options('prism-split-native');
    const info={epoch:8,bits:32,shot:1,chart:2,graph:4,registry:[],details:plan.fx.map((name,i)=>({
        id:i+9,source:30+i,name,ok:true,props:Array.from({length:i?1:16},(_,j)=>({index:j+1,
            key:name+'-'+String(j+1).padStart(4,'0'),name:!i&&[5,10,15].includes(j)?'':'known',opaque:true}))}))};
    split.verifyNative(base,info);
    for(const key of ['name','key','opaque']){
        const q=structuredClone(info);q.details[0].props[key==='name'?3:5][key]=key==='opaque'?false:'';
        A.throws(()=>split.verifyNative(base,q));
    }
});
test('edge and flat samples detect alpha and RGB changes independently',()=>{
    const raw={width:384,height:192,depth:16,channels:4,data:new Uint16Array(384*192*4)},pic=structuredClone(raw);
    const frame=96*384+43;pic.data[4*frame+3]=71;
    const r=split.evaluate('edge','return',{raw,return:pic});
    A.deepEqual(r.columns,[[43,0,71]]);A.ok(r.issues.includes('Alpha 变化'));
    pic.data[4*frame+3]=0;raw.data[4*frame+3]=11467;pic.data[4*frame+3]=11467;
    raw.data[4*frame+1]=2841;pic.data[4*frame+1]=851;
    const f=split.evaluate('window','encoded-zero',{raw,'encoded-zero':pic});
    A.equal(f.delta.different,0);A.equal(f.rgb[1],1990);A.ok(f.issues.includes('无位移仍有颜色偏差'));
});

