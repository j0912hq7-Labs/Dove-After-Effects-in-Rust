'use strict';
// Offline only. legacy-prism-report verifies the host, session, content,
// project restoration, source listing and original 47 layers beforehand.
const {A,path,read}=require('./legacy-plan.cjs');
const d=require('./legacy-chart-prism-finish.cjs'),m=require('./legacy-bpc-metric.cjs');
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function audit({run,key,root,origin,s,original,plan,names,file,json,records,hashes}){
    A.deepEqual(s.tickets,[]);A.equal(s.sets.length,1);A.deepEqual(s.plan,d.options(s.plan.group));
    let epoch=original.epoch,before=null,index=0,i=0,all=0,bits=32;
    const rows=[],flags=[],diagrams=new Set(),pictures=new Set(),order=[],base=new Map();
    let images={};
    for(const depth of s.plan.depths){
        if(depth!==32)order.push({op:'depth',depth});
        for(const surface of s.plan.modes){
            if(surface==='signed'&&depth!==32)continue;
            for(const c of s.plan.choices)for(const method of [...s.plan.methods,'end'])
                order.push({op:method==='end'?'prismFinishEnd':'prismFinish',depth,surface,method,c});
        }
    }
    for(const name of records){
        A.equal(+name.slice(0,5),++i);
        const op=name.slice(6,-5),entry=read(file(name)),req=entry.request,result=entry.data;
        A.equal(req.session,s.session);A.equal(req.tag,plan.tag);A.equal(req.content,s.content);A.equal(req.op,op);
        A.equal(req.epoch,epoch);A.equal(req.target,null);
        A.ok(same(req.main,original.main)&&same(req.trial,s.trial)&&same(req.proof,origin));
        if(op==='create'||op==='restore'){
            const doc=result.doc||result;
            A.equal(doc.content,s.content);A.equal(doc.session,s.session);A.notEqual(doc.epoch,epoch);
            if(op==='create'){A.equal(i,1);A.equal(doc.bpc,32);A.deepEqual(result.ids,s.sets[0]);}
            else {A.equal(i,records.length);A.equal(req.beforeBits,bits);A.deepEqual(req.ids,s.sets[0]);}
            epoch=doc.epoch;continue;
        }
        A.deepEqual(req.ids,s.sets[0]);A.equal(req.beforeBits,bits);
        if(op==='check'){
            A.equal(result.doc.epoch,epoch);A.equal(result.doc.bpc,bits);A.equal(result.doc.id,req.ids.shot);
            A.equal(result.target,null);continue;
        }
        const {op:wanted,depth,surface,method,c}=order[index++];A.equal(op,wanted);
        if(op==='depth'){
            A.equal(req.bits,depth);A.equal(result.bpc,depth);A.equal(result.epoch,epoch);
            A.equal(before,null);bits=depth;continue;
        }
        const end=method==='end';
        A.equal(bits,depth);A.equal(req.method,method);A.equal(req.surface,surface);
        A.equal(req.hash,c.hash);A.equal(req.version,c.v);A.equal(req.variant,c.kind);A.equal(req.survey,s.plan.group);
        A.deepEqual(req.before,before);
        d.source(req,"if(x.op==='frame')result=frame();");d.verify(req,result);
        if(end){before=null;images={};continue;}
        if(!before){
            for(const id of [result.comp,result.graph]){A.ok(!diagrams.has(id));diagrams.add(id);}
        }
        const row=s.items[all++],id=d.key(req),f=id+'.png';
        A.equal(row.id,id);A.ok(same(path.join(origin,f),result.output));A.ok(!pictures.has(f));pictures.add(f);
        A.deepEqual(row,json(id));
        const {image,summary}=m.identify(file(f));A.equal(summary.pngDepth,bits===8?8:16);A.equal(summary.file,f);
        hashes[f]=summary.sha;summary.bytesAtReply=result.bytes;images[method]=image;
        const observed=d.signal(surface,method,images,bits),issues=d.flags(method,observed);
        if(method==='raw'){
            if(surface!=='signed')m.baseline(surface==='window'?'opaque':surface,18,summary,bits);
            A.deepEqual(issues,[]);const ref=bits+'-'+surface;
            if(base.has(ref))A.deepEqual(image.data,base.get(ref));else base.set(ref,image.data);
        }
        if(method==='again')A.deepEqual(image.data,images.raw.data);
        A.deepEqual(row,{id,method,surface,bits,variant:req.variant,summary,receipt:result,...observed,issues});
        for(const reason of issues)flags.push({id,reason});
        rows.push({...row,record:name});before={...result,bytes:summary.bytes};
    }
    A.equal(before,null);A.equal(index,order.length);A.equal(all,s.frames);A.equal(s.items.length,all);
    A.equal(names.filter(f=>f.endsWith('.png')).length,all);A.equal(diagrams.size,all/s.plan.methods.length*2);
    A.equal(epoch,s.returned.epoch);A.equal(records.at(-1).slice(6),'restore.json');A.deepEqual(s.issues,flags);
    return {run,key,root,group:s.plan.group,session:s.session,content:s.content,label:s.label,engine:s.rust.sha,original:original.sha,
        restored:s.returned.sha,frames:s.frames,rows,flags,hashes,source:plan.sources,records:i,choices:s.plan.choices,base:s.plan.origin};
}
function render(r){
    const out=['# 高光色散隔离测试','',r.content+' / '+r.label+' · '+r.frames+' 张图、'+r.records+' 份原始回执、'+r.flags.length+' 条检测信号。','',
        '此记录只验证临时合成，未替换已加载的插件。每次只写入一个新文件，等图片完整且长度稳定后再变更比较图层。每个组的原片彼此相同，末帧关闭色散后与组内原片逐像素相同。原有 47 层工程副本已复原。','',
        'post 取下方白实底调整层的两个未移动通道。shift 将这两个通道置零。matrix 用通道混合器将这两个通道设为负二，仅作有界诊断。后两者不引用任何图层。矩阵不能证明对低于负二的输入仍保持原值。','',
        '有符号样本仅在读出层加 0.5，再按 32 位浮点项目的 PNG 实测比例折回。下表是量化读数，不能替代直接浮点探测。透明度变化逐像素精确计数，未移动分量和叠加分别与同一原片、单通道版本对比。红色应出现在白脉冲右侧，蓝色应出现在左侧。','',
        '候选源文件的 SHA-256 为 '+r.base+'。','',...r.choices.map(c=>'- '+c.kind+' 版 '+c.v+' 的 SHA-256 为 '+c.hash+'。'),'',
        '|位深及表面|候选|方法|Alpha 变化像素|Alpha 最大码差|变色像素 R/G/B|叠加分量最大码差|高光 RGB|负值 RGB|检测信号|',
        '|---|---|---|---:|---:|---|---|---|---|---|'];
    const join=a=>a?a.map(q=>+q.toFixed(5)).join(' / '):'—';
    for(const row of r.rows)out.push('|'+[row.bits+' '+row.surface,row.variant,row.method,row.alpha.different,
        Math.round(row.alpha.worst*row.limit),join(row.changed),join(row.mix),join(row.extremes?.[0]),join(row.extremes?.[1]),row.issues.join('、')||'—'].join('|')+'|');
    out.push('','图层编号、通道逐项回读、层签名与逐帧摘要保存在同目录的逐帧复核文件中。当前证据不覆盖真实剪辑源、保存重开、撤销、商业母版或用户工程。','');
    return {'高光隔离复核.md':out.join('\n'),'逐帧复核.json':JSON.stringify(r,null,2)+'\n'};
}
module.exports={audit,render};

