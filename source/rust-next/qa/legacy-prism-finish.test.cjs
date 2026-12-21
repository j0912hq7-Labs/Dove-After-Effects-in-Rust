'use strict';
// No AE, product loader, installed extension or sample files are used.
const A=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm'),path=require('node:path');
const trial=require('./legacy-chart-prism-finish.cjs'),prism=require('./legacy-chart-prism.cjs');
function harness(){
    let serial=30;
    const docs=new Map(),outputs=new Set(),writes=[];
    const c=Object.freeze({id:10,numLayers:1,time:.6});
    const chart=Object.freeze({id:11});
    function File(name){this.fsName=name;this.name=path.basename(name);this.parent={fsName:path.dirname(name)};
        this.exists=outputs.has(name);this.length=561;}
    function Folder(name){this.fsName=name;this.exists=true;}
    function group(name,owner){
        const kids=[];
        const g={matchName:name,name,enabled:true,get numProperties(){return kids.length;},
            property(slot){
                if(typeof slot==='number'&&kids[slot-1])return kids[slot-1];
                let key=slot;
                if(typeof key==='number')key=name+'-'+String(key).padStart(4,'0');
                const found=kids.find(v=>v.matchName===key);if(found)return found;
                const leaf={matchName:key,name:key,enabled:true,numKeys:0,value:key==='ADBE Opacity'?100:0,
                    expression:'',expressionEnabled:true,expressionError:'',
                    setValue(v){
                        if(/^ADBE Set Channels-000[1357]$/.test(key)&&v){
                            A.ok(v>owner.index,'must read a distinct lower layer');A.equal(owner.containingComp.layer(v).name,'Dove · 后期');
                        }
                        writes.push([owner.id,key]);this.value=v;
                    },
                    valueAtTime(t){A.equal(t,.6);return this.expression?vm.runInNewContext(this.expression,{time:t}):this.value;}};
                kids.push(leaf);return leaf;
            },
            addProperty(n){const x=group(n,owner);kids.push(x);return x;}};
        return g;
    }
    function CompItem(name,width,height,pixelAspect,duration,rate){
        Object.assign(this,{id:++serial,name,width,height,pixelAspect,duration,frameDuration:1/rate});
        const layers=[],comp=this;this.layers={add,addSolid(color,name,w,h){return add({id:++serial,name,width:w,height:h,mainSource:{color}});}};
        Object.defineProperty(this,'numLayers',{get(){return layers.length;}});
        this.layer=i=>layers[i-1];
        this.saveFrameToPng=(t,file)=>{A.equal(t,.6);A.ok(!outputs.has(file.fsName));outputs.add(file.fsName);};
        docs.set(this.id,this);
        function add(source){
            const props={};
            const l={id:++serial,source,containingComp:comp,enabled:true,adjustmentLayer:false,stretch:100,
                get index(){return layers.indexOf(l)+1;},
                property(k){return props[k]||(props[k]=group(k,l));},
                moveBefore(target){layers.splice(layers.indexOf(l),1);layers.splice(layers.indexOf(target),0,l);}};
            layers.unshift(l);return l;
        }
    }
    const p={bitsPerChannel:32,renderQueue:{rendering:false},activeItem:c,items:{addComp:(...a)=>new CompItem(...a)},itemByID:id=>docs.get(id)};
    const tools={journal:{open:()=>false},num:n=>String(n),fx(l,m,n){const z=l.property('ADBE Effect Parade').addProperty(m);z.name=n;return z;},
        on(l,v){l.enabled=v;},opacity:l=>l.property('ADBE Transform Group').property('ADBE Opacity'),
        setV(p,v){p.setValue(v);},setE(p,s){p.expression=s;},
        findLayer(com,id){for(let i=1;i<=com.numLayers;i++)if(com.layer(i).id===id)return com.layer(i);},
        layerNamed(com,name){for(let i=1;i<=com.numLayers;i++)if(com.layer(i).name===name)return com.layer(i);}};
    const g=Object.freeze({DoveBridge:{tools},DoveFinish51:Object.freeze({hash:'unchanged'})});
    const ctx={g,p,c,chart,File,Folder,CompItem,Shape:function(){},BlendingMode:{LIGHTEN:3},MaskMode:{ADD:1},
        guard(){A.equal(p.activeItem,c);A.ok(writes.every(w=>w[0]>30));}};
    const sandbox=vm.createContext(ctx);
    function apply(x){
        const script=prism.source(x);
        const body=script.split("if(x.op==='prismFinish'||x.op==='prismFinishEnd')result=")[1].split(";else if(x.op==='frame')")[0];
        A.doesNotMatch(body,/\$\.global|selfChannel|\.sampleImage\(|\.executeCommand\(|\.remove\(/);
        sandbox.x=JSON.parse(JSON.stringify(x));
        const ack=vm.runInContext(body,sandbox);
        const r=JSON.parse(JSON.stringify(ack));trial.verify(x,r);return {r,script};
    }
    return {ctx,p,g,docs,apply,outputs};
}
function fields(plan,choice,surface,method,before=null,bits=32){
    const x={op:method==='end'?'prismFinishEnd':'prismFinish',survey:plan.group,tag:'isolated',epoch:80,target:null,method,
        surface,beforeBits:bits,frame:18,before,values:trial.active({method}),ids:{shot:10,chart:11},version:choice.v,hash:choice.hash,
        variant:choice.kind,proof:path.resolve('never-opened')};
    if(method!=='end')x.output=path.join(x.proof,trial.key(x)+'.png');return x;
}
test('all isolated candidates use a lexical bridge, disjoint selectors and verified shutdown',()=>{
    const plan=prism.options('prism-finish'),h=harness(),ac=process.execArgv.includes('--expose-internals')?require('internal/deps/acorn/acorn/dist/acorn'):null;
    let n=0;
    for(const item of plan.choices)for(const bits of plan.depths)for(const surface of plan.modes){
        if(surface==='signed'&&bits!==32)continue;
        h.p.bitsPerChannel=bits;let before=null;
        for(const method of [...plan.methods,'end']){
            const x=fields(plan,item,surface,method,before,bits),q=h.apply(x);
            if(ac&&bits===32&&surface==='signed')ac.parse(q.script,{ecmaVersion:3,allowReserved:'never'});
            before=q.r;n++;
        }
    }
    A.equal(h.g.DoveFinish51.hash,'unchanged');A.equal(h.outputs.size,240);A.equal(n,270);
});
test('abort altered requests, preexisting destinations and damaged graphs before a capture',()=>{
    const h=harness(),plan=prism.options('prism-finish-pilot'),choice=plan.choices[0];
    const raw=fields(plan,choice,'edge','raw'),b=h.apply(raw).r;
    A.throws(()=>h.apply(raw),/unavailable output/);
    const red=fields(plan,choice,'edge','red',b);
    for(const patch of [{beforeBits:16},{variant:'x'},{values:[1,2,3]},{hash:'bad'},{version:3},{target:{id:27}},{output:'outside.png'},
        {before:{...b,bytes:-1}},{before:{...b,comp:b.graph}},{before:{...b,source:12}}])A.throws(()=>h.apply({...red,...patch}));
    const d=h.apply(red).r;
    const blue=fields(plan,choice,'edge','blue',d);
    h.docs.get(d.graph).layer(2).property('ADBE Effect Parade').property(3).name='manual';
    A.throws(()=>h.apply(blue),/已被手动修改/);
    A.equal(h.outputs.size,2);A.throws(()=>trial.candidate('post','different build'));
});
test('the color audit detects alpha holes, loss of negative light, stationary color changes and cross-talk',()=>{
    const frames={};function image(){
        const o={width:384,height:192,depth:16,channels:4,data:new Uint16Array(384*192*4)};
        for(let i=0;i<384*192;i++){
            const x=i%384,v=x===240?[3,2.48,1.84]:x===336?[-.25,-.205,-.15]:[0,0,0];
            v.forEach((q,j)=>o.data[4*i+j]=Math.round((q+.5)*6553.5));o.data[4*i+3]=65535;
        }return o;
    }
    for(const k of ['raw','red','blue','both','again']){
        const o=frames[k]=image();
        if(['red','both'].includes(k))o.data[100*4]+=3000;
        if(['blue','both'].includes(k))o.data[88*4+2]+=3000;
        A.deepEqual(trial.flags(k,trial.signal('signed',k,frames,32)),[]);
    }
    const f=frames.both.data;f[3]=0;f[(384*96+336)*4]=3277;f[73*4+1]=5000;f[100*4]+=7;
    const clues=trial.flags('both',trial.signal('signed','both',frames,32));
    for(const marker of ['透明度','缺口','负值','未移动','叠加','暗部'])A.ok(clues.some(q=>q.includes(marker)),marker);
});

// These are synthetic rows. They intentionally contain no optical change,
// which must be reported even when setup, channel order and restore pass.
function synthetic(shape){
    const z=require('node:zlib'),header=Buffer.alloc(13),row=Buffer.alloc(1+384*8);
    function be(n){const a=Buffer.alloc(4);a.writeUInt32BE(n);return a;}
    function chunk(type,bytes){const b=Buffer.concat([Buffer.from(type),bytes]);return Buffer.concat([be(bytes.length),b,be(z.crc32(b))]);}
    header.writeUInt32BE(384);header.writeUInt32BE(192,4);header[8]=16;header[9]=6;
    for(let x=0;x<384;x++){
        const a=shape==='edge'&&(x<48||x>=336)?0:1;
        const c=x===240?[3,2.48,1.84]:x===336?[-.25,-.205,-.15]:[0,0,0];
        c.forEach((v,j)=>row.writeUInt16BE(Math.max(0,Math.round((v+(shape==='signed'?.5:0))*6553.5))*a,1+x*8+2*j));
        row.writeUInt16BE(a*65535,1+x*8+6);
    }
    return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',z.deflateSync(Buffer.concat(Array(192).fill(row)))),chunk('IEND',Buffer.alloc(0))]);
}
test('a complete synthetic ledger is replayed without a host and an altered selector or byte count is rejected',async()=>{
    const fs=require('node:fs'),audit=require('./legacy-prism-finish-report.cjs');
    const h=harness(),root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'dove-f4-local-')),files=[];
    function put(key,data){
        const f=path.join(root,key);fs.writeFileSync(f,Buffer.isBuffer(data)?data:JSON.stringify(data),{flag:'wx'});files.push(f);
    }
    const env={tag:'isolated',epoch:80,target:null,session:'offline',content:'00110abc',trial:'isolated',main:'untouched',
        ids:{shot:10,chart:11},proof:root,beforeBits:32};
    const plan=prism.options('prism-finish-pilot'),s={plan,items:[],frames:0,issues:[],session:env.session,content:env.content,
        trial:env.trial,tickets:[],sets:[env.ids],returned:{epoch:81},rust:{sha:'offline'}};
    const records=[],images={edge:synthetic('edge'),signed:synthetic('signed')};
    function store(op,data,fields={}){
        const file=String(records.length+1).padStart(5,'0')+'-'+op+'.json';records.push(file);
        put(file,{request:{...env,...fields,op},data});return data;
    }
    const api={plan,env,report:s,loc:{proof:root},delay:async()=>{},check:async()=>store('check',{doc:{epoch:80,bpc:32,id:10},target:null}),
        record:(id,v)=>put(id+'.json',v),flag:(id,reason)=>s.issues.push({id,reason}),invoke:async(op,x)=>{
            const {r}=h.apply({...env,...x,op});
            if(x.output)put(path.basename(x.output),images[x.surface]);
            return store(op,r,x);
        }};
    try{
        store('create',{doc:{epoch:80,session:s.session,content:s.content,bpc:32},ids:env.ids},{epoch:79});
        await prism.run(api);
        store('restore',{epoch:81,session:s.session,content:s.content});
        const file=name=>path.join(root,name),json=name=>JSON.parse(fs.readFileSync(file(name+'.json'),'utf8'));
        const input={key:'offline',run:'offline',root,origin:root,s,original:{epoch:79,main:'untouched'},
            plan:{tag:env.tag},names:fs.readdirSync(root),file,json,records,hashes:{}};
        const report=audit.audit(input);
        A.equal(report.frames,30);A.equal(report.rows.length,30);
        A.ok(report.flags.length>15);A.ok(audit.render(report)['高光隔离复核.md'].includes('负值'));
        const target=records.find((n,i)=>n.endsWith('prismFinish.json')&&json(n.slice(0,-5)).data.method==='red');
        const old=json(target.slice(0,-5)),bad=structuredClone(old);
        bad.data.bindings[0][2]=7;
        fs.writeFileSync(file(target),JSON.stringify(bad),{flag:'r+'});A.throws(()=>audit.audit(input));
        old.request.before.bytes+=1;fs.writeFileSync(file(target),JSON.stringify(old));A.throws(()=>audit.audit(input));
    }finally{
        for(const f of files)if(path.dirname(f)===root)fs.unlinkSync(f);
        fs.rmdirSync(root);
    }
});


