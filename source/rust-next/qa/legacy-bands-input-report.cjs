'use strict';
// Offline extension to the existing immutable chart audit. No authority to
// operate AE or import original assets. Only outputs checked report files.
const {fs,path,A,read,child,sha}=require('./legacy-plan.cjs');
const chart=require('./legacy-chart-report.cjs'),metric=require('./legacy-chart-metric.cjs');
const bands=require('./legacy-chart-bands.cjs'),{out}=require('../inventory/legacy-data.cjs');
function verify(job,set,type,trial,wait,build,inputs,controls){
    const prep=job.data.data,q=job.req,clock=wait.data;
    A.equal(job.data.done,false);A.equal(q.preset.id,type);A.equal(q.compId,set.shot);
    A.equal(q.picture,'stills');A.equal(q.directLight,false);A.equal(q.frames,12);A.equal(q.scope,'full');
    A.equal(q.pair,true);A.equal(q.atCti,true);
    const plan=bands.sourcePlan(prep,set,trial);
    A.deepEqual(wait.job,prep.job);A.equal(clock.stills,plan.mode==='stills');A.equal(clock.rawSequence,plan.mode==='sequence');
    A.equal(clock.written,plan.selected.length);A.equal(clock.shot.job,plan.id);A.deepEqual(clock.shot.window,prep.window);
    A.equal(clock.shot.a,set.left);A.equal(clock.shot.b,set.right);A.equal(clock.shot.cut,prep.cut);
    A.equal(build.req.compId,set.shot);A.equal(build.req.job,plan.id);A.equal(build.req.depth,false);
    A.deepEqual(build.req.rustShot,clock.shot);A.deepEqual(build.req.params,q.params);A.deepEqual(build.req.preset,q.preset);
    A.equal(build.req.expect.projectKey,q.expect.projectKey);A.ok(build.data.targetId>0&&build.data.instanceUid);
    bands.verifyEvidence(plan,controls,inputs);
    return {set:set.kind,type,id:plan.id,mode:plan.mode,a:set.left,b:set.right,shot:set.shot,uid:build.data.instanceUid,
        inputs:inputs.inputs.map(({payload,...value})=>value)};
}
function audit(run,content,label){
    const base=chart.check(run,content,label);A.ok(/^bands(?:-pilot)?$/.test(base.group));
    const get=n=>read(child(base.root,n)),names=fs.readdirSync(base.root).sort(),s=get('summary.json');
    A.deepEqual(bands.options(base.group),s.plan);A.equal(s.sets.length,s.plan.charts.length);
    const records=names.filter(f=>/^\d{5}-[^.]+\.json$/.test(f)),requests=records.filter(f=>f.endsWith('-prepare.json'));
    A.equal(requests.length,records.filter(n=>n.endsWith('-waitShot.json')).length);
    A.equal(requests.length,records.filter(n=>n.endsWith('-build.json')).length);
    const evidence=names.filter(n=>n.endsWith('-inputs.json')),jobs=[],used=new Set();
    const raw=(set,frame)=>{
        const file=set.kind+'-raw-f'+frame+'.png',v=s.references.find(x=>x.file===file);A.ok(v);
        const q=metric.identify(child(base.root,file));A.equal(q.meta.sha,v.sha);A.equal(q.meta.rgba,v.rgba);A.equal(q.meta.alpha,0);
        return {meta:q.meta};
    };
    s.sets.forEach((set,j)=>{
        const def=s.plan.charts[j];A.equal(def.name,set.kind);
        const controls={17:raw(set,17),18:raw(set,18)};
        A.notEqual(controls[17].meta.rgba,controls[18].meta.rgba);
        for(const type of def.colour?['color']:['similar','bright','dark']){
            const index=records.indexOf(requests[jobs.length]);A.ok(index>0);
            const seq=records.slice(index,index+3);
            A.deepEqual(seq.map(f=>f.slice(6,-5)),['prepare','waitShot','build']);
            const name=set.kind+'-'+type+'-inputs.json';A.ok(evidence.includes(name));
            const job=verify(get(seq[0]),set,type,s.trial,get(seq[1]),get(seq[2]),get(name),controls);
            A.ok(!used.has(job.id));used.add(job.id);jobs.push({...job,records:seq,proof:name,sha:base.hashes[name]});
        }
    });
    A.equal(jobs.length,requests.length);A.equal(jobs.length,evidence.length);
    return {run,content,label,base,jobs,frames:jobs.reduce((n,v)=>n+v.inputs.length,0),verifier:sha(fs.readFileSync(__filename))};
}
function render(q){
    const md=['# 五带色卡输入序列专项复核','',
        q.content+' / '+q.label+'，共有 '+q.jobs.length+' 个取图任务，'+q.frames+' 张原始输入，另有 '+q.base.frames+' 张效果及参考图片。','',
        '对每一个输入 PNG 核验文件头、块校验码、尺寸、位深、透明度和原始 RGBA 摘要。第 18 帧前与同一张测试色卡第 17 帧的 A 画面逐像素相等。第 18 帧及以后与第 18 帧的 B 画面逐像素相等。每组独立核对图层编号和 Rust 时钟回执。','',
        '这项检查证明原始图像的来源、帧序和完整性。测试色卡在左右两段各自静止，不能单凭它证明动态影片的运动连续性。画面问题仍由颜色、镜像、明暗顺序和选色检测单列。','',
        '|色卡|效果|任务|模式|A / B 图层|帧序|核对数|',
        '|---|---|---|---|---:|---|---:|'];
    for(const j of q.jobs)md.push('|'+[j.set,bands.names[j.type],j.id,j.mode,j.a+' / '+j.b,
        j.inputs[0].frame+'–'+j.inputs.at(-1).frame,j.inputs.length].join('|')+'|');
    md.push('','色卡画面共有 '+q.base.flags.length+' 条检测信号，详见同目录的受控画面复核。','');
    return {...chart.printable([q.base]),'输入序列复核.md':md.join('\n'),'输入帧证据.json':JSON.stringify(q,null,2)+'\n'};
}
function main(){
    const [run,key]=process.argv.slice(2);A.match(key,/^[a-f0-9]{8}\/[a-z0-9_-]{1,28}$/);
    const report=audit(run,...key.split('/')),files=render(report),verify=process.argv.includes('--check');
    const dir=child(out,'五带输入-'+key.replace('/','-')+'-'+sha(JSON.stringify(files)).slice(0,12),!verify);
    for(const [name,bytes] of Object.entries(files)){
        const file=child(dir,name);
        if(verify||fs.existsSync(file))A.equal(sha(fs.readFileSync(file)),sha(bytes));
        else fs.writeFileSync(file,bytes,{flag:'wx',flush:true});
    }
    console.log(dir,report.frames,report.jobs.length,report.base.frames,report.base.flags.length);
}
module.exports={verify,audit,render};
if(require.main===module)main();

