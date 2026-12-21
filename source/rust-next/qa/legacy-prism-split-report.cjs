'use strict';
// Read completed chart receipts only. An interrupted registry inspection is
// accepted separately, never counted as a completed measurement.
const {A,path,read}=require('./legacy-plan.cjs');
const d=require('./legacy-chart-prism-split.cjs'),m=require('./legacy-bpc-metric.cjs');
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function audit({run,key,root,origin,s,original,plan,names,file,json,records,hashes,interruptedNative}){
    A.deepEqual(s.tickets,[]);A.equal(s.sets.length,1);A.deepEqual(s.plan,d.options(s.plan.group));
    const toggled=s.plan.group==='prism-split-toggle',styles=toggled||s.plan.group==='prism-split-layers',
        native=styles||s.plan.group==='prism-split-native',rows=[],flags=[],graphs=new Set(),pictures=new Set();
    let i=0,idx=0,before=null,epoch=original.epoch,images={},registry=null;
    const measured=s.plan.group==='prism-split-points',stamps=new Set(),readers=new Set();
    const order=native?[]:s.plan.modes.flatMap(mode=>[...s.plan.methods,'end'].map(method=>({mode,method})));
    for(const name of records){
        A.equal(+name.slice(0,5),++i);const op=name.slice(6,-5),{request:req,data:r}=read(file(name));
        A.equal(req.session,s.session);A.equal(req.tag,plan.tag);A.equal(req.content,s.content);A.equal(req.op,op);
        A.equal(req.epoch,epoch);A.equal(req.target,null);
        A.ok(same(req.main,original.main)&&same(req.trial,s.trial)&&same(req.proof,origin));
        if(op==='create'||op==='restore'){
            const doc=r.doc||r;A.equal(doc.content,s.content);A.equal(doc.session,s.session);A.notEqual(doc.epoch,epoch);
            if(op==='create'){A.equal(i,1);A.equal(doc.bpc,32);A.deepEqual(r.ids,s.sets[0]);}
            else {A.equal(i,records.length);A.equal(req.beforeBits,32);A.deepEqual(req.ids,s.sets[0]);}
            epoch=doc.epoch;continue;
        }
        A.deepEqual(req.ids,s.sets[0]);A.equal(req.beforeBits,32);
        if(op==='check'){
            A.equal(r.doc.epoch,epoch);A.equal(r.doc.bpc,32);A.equal(r.doc.id,req.ids.shot);A.equal(r.target,null);continue;
        }
        d.source(req,"if(x.op==='frame')result=frame();");
        if(op==='prismSplitRead'){
            A.ok(measured&&before);A.deepEqual(req.before,before);
            const current=rows.at(-1);A.ok(current&&!current.floats);A.equal(current.method,before.method);
            A.ok(!stamps.has(req.stamp)&&!readers.has(r.meter));stamps.add(req.stamp);readers.add(r.meter);
            const data=d.points(req,r);
            A.deepEqual(json(current.id+'-points'),{id:current.id,method:current.method,mode:current.mode,data,response:r});
            current.floats=data;current.meter=name;continue;
        }
        if(measured&&before)A.ok(rows.at(-1).floats);
        if(native){
            A.equal(op,toggled?'prismSplitToggle':styles?'prismSplitLayers':'prismSplitNative');A.equal(registry,null);
            if(styles)d.verifyStyle(req,r);else d.verifyNative(req,r);registry=r;continue;
        }
        const {mode,method}=order[idx++],end=method==='end';
        A.equal(op,end?'prismSplitEnd':'prismSplit');A.equal(req.mode,mode);A.equal(req.method,method);A.deepEqual(req.before,before);
        A.equal(req.survey,s.plan.group);A.equal(req.engine,s.plan.engine);d.verify(req,r);
        if(end){before=null;images={};continue;}
        if(!before){A.ok(!graphs.has(r.comp));graphs.add(r.comp);}
        const id=d.key(mode,method),f=id+'.png',row=s.items[rows.length];
        A.ok(!pictures.has(f));pictures.add(f);A.ok(same(r.output,path.join(origin,f)));
        A.deepEqual(row,json(id));
        const {image,summary}=m.identify(file(f));A.equal(summary.pngDepth,16);A.equal(summary.file,f);hashes[f]=summary.sha;
        summary.bytesAtReply=r.bytes;images[method]=image;
        const data=d.evaluate(mode,method,images);
        if(method==='raw'){
            d.validateBaseline(mode,summary);
            A.deepEqual(data.issues,[]);
        }
        if(method==='again')A.deepEqual(image.data,images.raw.data);
        A.deepEqual(row,{id,method,mode,summary,receipt:r,...data});
        for(const reason of data.issues)flags.push({id,reason});
        rows.push({...row,record:name});
        before={comp:r.comp,source:r.source,meter:r.meter,layers:r.layers,method,mode,epoch,output:r.output,bytes:summary.bytes};
    }
    A.equal(!!registry,native);A.equal(before,null);A.equal(idx,order.length);A.equal(rows.length,s.frames);
    if(native&&interruptedNative){
        A.deepEqual(s.items,[]);A.equal(records.length,5);A.equal(records[3],'00004-prismSplitNative.json');
        A.deepEqual(registry.details[0].props.filter(z=>z.name==='').map(z=>z.index),[6,11,16]);
    }else if(native){A.deepEqual(s.items,[registry]);A.deepEqual(json(toggled?'split-toggle':styles?'split-layers':'split-native'),registry);}
    else {A.equal(graphs.size,s.plan.modes.length);A.equal(rows.length,s.items.length);}
    A.equal(names.filter(f=>f.endsWith('.png')).length,rows.length);
    if(measured){
        A.equal(readers.size,rows.length);A.equal(stamps.size,rows.length);
        A.equal(names.filter(f=>f.endsWith('-points.json')).length,rows.length);
        A.deepEqual(rows.at(-1).floats,rows[0].floats);
    }
    A.equal(epoch,s.returned.epoch);A.equal(records.at(-1).slice(6),'restore.json');A.deepEqual(s.issues,flags);
    return {run,key,root,group:s.plan.group,session:s.session,content:s.content,label:s.label,engine:s.rust.sha,original:original.sha,
        restored:s.returned.sha,frames:s.frames,rows,flags,hashes,source:plan.sources,records:i,registry,interrupted:s.error||null};
}
function render(r){
    const result={'逐帧复核.json':JSON.stringify(r,null,2)+'\n'};
    const header=r.content+' / '+r.label+' · AE 32 位 · '+r.frames+' 张图、'+r.records+' 份回执。原 47 层试验副本已还原。';
    if(r.group==='prism-split-layers'||r.group==='prism-split-toggle'){
        const doc=['# 混合选项原生属性','',header,'',r.group==='prism-split-layers'?
            '仅查看两层禁用的独立纯色层。没有启用图层样式或修改原生混合控制。':
            '仅对禁用的临时纯色层尝试切换绿色通道，随后读回并恢复。属性可写不能单独证明画面有效。'];
        for(const z of r.registry.details){
            doc.push('','## '+(z.adjustment?'调整层':'普通层'),'','|匹配名|名称|值|已启用|可写表达式|','|---|---|---:|---|---|');
            const visit=q=>{
                if(!q)return;
                doc.push('|'+[q.key,q.name,q.value,q.enabled,q.canSetExpression].join('|')+'|');
                q.children.forEach(visit);
            };
            visit(z.blend);visit(z.builtin);
            if(z.toggle)doc.push('',z.toggle.available?'绿色选项已成功写入 0。':'绿色选项未能写入 0，返回 '+String(z.toggle.error||z.toggle.set)+'。',
                '恢复读数为 '+z.toggle.restored+'。');
        }
        result['混合选项.md']=doc.join('\n')+'\n';
    }else if(r.registry){
        const doc=['# 分量与透明度原生属性','',header,'',
            r.interrupted?'本组在空字段校验中止。第 4 条回执包含全部属性。仅重新离线读取，未重发，仍按失败组归档。':'已核对每一项属性的回执。','',
            '各效果只在新合成的禁用层上检查。没有启用效果，没有更改参数，没有渲染图像。色偏一项的分隔符 6、11、16 没有显示名称，按指定序号和匹配名验证。'];
        for(const item of r.registry.details){
            doc.push('','## '+item.name,'',item.ok?'已注册。':'未注册。','',
                '|索引|匹配名|显示名|默认值|最小值|最大值|','|---:|---|---|---|---:|---:|');
            for(const p of item.props)doc.push('|'+[p.index,p.key,p.name||'（空）',JSON.stringify(p.value),p.min,p.max].join('|')+'|');
        }
        result['属性复核.md']=doc.join('\n')+'\n';
    }else{
        const doc=['# 通道逐步复核','',header,'',
            '比较边缘羽化、通道传递和位移。前一张 PNG 完整落盘后才允许改变测试合成。首尾两张图像逐像素一致。Alpha 峰值以 65535 个刻度计，列位置是第 96 行的横坐标，RGB 逐分量统计超出两个码值的像素。','',
            '|测试表面|步骤|Alpha 变化像素|最大码差|第 96 行范围|变色像素 R/G/B|检测信号|',
            '|---|---|---:|---:|---|---|---|'];
        for(const v of r.rows){
            const cols=v.columns.length<9?v.columns.map(z=>z[0]+' '+z[1]+'→'+z[2]).join('，'):v.columns.length+' 列';
            doc.push('|'+[v.mode,v.method,v.delta.different,Math.round(v.delta.worst*65535),cols||'—',v.changed.join(' / '),v.issues.join('、')||'—'].join('|')+'|');
        }
 if(r.group.startsWith('prism-split-branch')){
  doc.push('','本组只读取独立预合成。四路来源都在收集层下方，有不同的图层 ID。红蓝分支只在独立运算图中使用不透明工作信号，绿色和 Alpha 始终读取未经改动的素材。没有从原有调整层取图。静止或关闭时虽有相同内容，画面仍须与未启用收集层时一致。','',
   'same 只接入颜色。work 启用红蓝工作通道。zero 同时计算静止高光。red、blue、both 分别测量独立分量和合成结果。lens 只测镜头缩放。window 权重为 17.5%。off 测零权重，again 已移除收集效果。表内数据只适用于本次临时合成。','');
 }else doc.push('','换回 Alpha 优先核查 return，未启用 VR 或通道混合器。retained 组保留原始 Alpha 后再尝试解码。表内数据只代表测试合成。','');
        if(r.rows[0]?.floats){
            doc.push('## 独立合成浮点复读','','每帧落盘后再创建外部取样合成，第 1 层文本只读取第 2 层。下表读取纵坐标 96.5，RGBA 直接来自采样值，末两列为透明度折算码值。','',
                '|步骤|x 43|x 44|43 码|44 码|','|---|---|---|---:|---:|');
            for(const v of r.rows)doc.push('|'+[v.method,v.floats.x43.join(' / '),v.floats.x44.join(' / '),v.floats.code43,v.floats.code44].join('|')+'|');
            doc.push('');
        }
        result['分步复核.md']=doc.join('\n');
        if(r.rows.some(z=>z.glint)){
            const tracks=['# 高光位移与脉冲方向','',header,'',
                '测量白色脉冲的两侧亮度增量重心。红色期望向右，蓝色期望向左，不同纵坐标处分别统计。坐标相对原脉冲中心，原有 5.1 水平几何位移为正负 6.336 像素。示例脉冲本身宽 6 像素，增量重心不能直接替代几何位移。','',
                '|表面和分支|第 44 行红蓝|第 96 行红蓝|第 148 行红蓝|最大压暗码差|平坦暗区码差|高光 RGB|负值 RGB|',
                '|---|---|---|---|---|---|---|---|'];
            const join=a=>a?a.map(v=>v===null?'—':+v.toFixed(5)).join(' / '):'—';
            for(const z of r.rows.filter(z=>z.glint))tracks.push('|'+[z.mode+' '+z.method,...z.glint.profile.map(a=>join(a.map(v=>v.centroid))),
                join(z.glint.loss),join(z.glint.low),join(z.high),join(z.negative)].join('|')+'|');
  if(r.group.startsWith('prism-split-branch'))tracks.push('','上述方向针对平移分支。镜头分支是在图像中心周围缩放，左侧脉冲期望红色向左、蓝色向右。单分量、关闭和静止分支按各自启用情况判断。');
  result['高光方向.md']=tracks.join('\n')+'\n';
        }
    }
    return result;
}
module.exports={audit,render};

