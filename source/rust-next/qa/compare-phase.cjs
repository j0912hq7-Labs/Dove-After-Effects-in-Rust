'use strict';
// All numbers below are calculated from per-click pairs. Reject reordering,
// mixed content, changed panels or missing 4K captures before publishing.
const fs=require('node:fs'),p=require('node:path'),c=require('node:crypto'),a=require('node:assert/strict');
const run=p.resolve(__dirname,'../../../../3.3开发记录/2026-10-29-dove33-implementation/continuation/20261219-rust');
const [content,tag,slot,...rest]=process.argv.slice(2);
a.match(content,/^[a-f0-9]{8}$/);a.match(tag,/^[a-z]\w+$/);a.match(slot,/^hot-\d+$/);a.equal(rest.length,0);
const path=(...items)=>p.join(run,...items),dir=path('ae501','phase',content,tag),raw=f=>fs.readFileSync(f),load=n=>JSON.parse(raw(p.join(dir,n+'.json')));
const root=path('性能','亮部先行-'+content+'-'+tag),out=(name,text)=>{const f=p.join(root,name);if(!fs.existsSync(f))fs.writeFileSync(f,text,{flag:'wx'});a.equal(raw(f).toString('utf8'),text);};
const sha=f=>c.createHash('sha256').update(raw(f)).digest('hex'),e=load('review'),q=load('config'),seal=path('ae501',slot,'frozen.json'),v=JSON.parse(raw(seal));
a.equal(v.content,content);a.equal(e.revision,content);a.equal(e.engine,v.snap['wasm/engine.wasm']);a.equal(q.content,content);
a.equal(e.tag,tag);a.equal(e.id,'ae501');a.equal(e.runs,40);a.equal(q.order,'DE');a.equal(q.cycles,'20');a.equal(q.capture,'peak');
a.equal(q.clean.app.depth,8);a.equal(q.clean.q.comp,2);a.equal(q.clean.q.layers,47);a.equal(q.clean.q.frame,61);
const k=e.fingerprints.bright;a.equal(k.fields,72);a.equal(k.inF,56);a.equal(k.outF,66);
const phases=[
 ['feedback','首次反馈','点击后第一次明确显示进度'],['editable','可调','新实例与面板绑定完成'],['decoded','预览解码','浏览器已解码正确帧'],['ready','预览就绪','面板确认正确图片已就绪'],['raf','显示回调','浏览器回调，实际出光时间未测'],['save4K','4K 额外写图','预览核对后单独调用 AE 写第 61 帧 PNG'],['beforeBuild','建层前','点击至开始建层'],['prepare','宿主准备请求','准备调用的往返耗时'],['build','完整建层请求','包含宿主检查、实际建立与返回'],['buildRust','建层的 Rust 阶段','只计建层请求中的 Rust 子段'],['preview','预览请求','往返，不额外计入上面各里程碑'],['build_sideFx','两侧特效','建层内部'],['build_applyTextures','纹理写入','建层内部'],['build_mattes','遮罩','建层内部'],['build_lightRig','光效','建层内部'],['build_controls','控件','建层内部'],['build_mixMap','混合图','建层内部'],['build_place','图层放置','建层内部'],['build_applyTime','时间写入','建层内部']];
const rows=e.rows.map((x,i)=>{
 const n=String(i).padStart(3,'0'),meta=load(n),type=[0,3].includes(i%4)?'D':'E',r=Math.floor(i/2);
 a.equal(x.i,i);a.equal(x.pair,r);a.equal(x.type,type);a.equal(x.card,'bright');
 a.equal(meta.type,type);a.equal(meta.index,i);a.equal(meta.uid,load(n+'-remove').uid);
 a.equal(meta.hook.used,1);a(meta.hook.planned>0);a.equal(meta.hook.realized,type==='D'?0:meta.hook.planned);
 a(meta.mark.trusted);a.equal(meta.mark.displayed,61);a.equal(meta.images.length,1);
 const s=meta.images[0];a.equal(s.key,'phase-'+tag+'-'+n+'-61');a.deepEqual([s.width,s.height],[2160,3840]);
 a.equal(s.sha,k.png[61]);a.equal(sha(path('ae501','images',content,s.key+'.png')),s.sha);
 a.equal(sha(p.join(dir,n+'-view.png')),k.view);
 for(const [key]of phases)a(Number.isFinite(x[key])&&x[key]>=0,key);
 return x;
});
a.equal(rows.length,40);
const stats=(list)=>{const s=[...list].sort((a,b)=>a-b);a.equal(s.length,20);return {median:(s[9]+s[10])/2,p95:s[18],max:s[19]}};
const groups=phases.map(([id,name,note])=>{
 const two=['D','E'].map(t=>stats(rows.filter(x=>x.type===t).map(x=>x[id])));
 for(let i=0;i<2;i++)for(const key of Object.keys(two[i]))a(Math.abs(two[i][key]-e.statsByGroup['bright-'+['D','E'][i]][id][key])<=.002,id);
 const pairs=Array.from({length:20},(_,i)=>{const at=t=>rows.find(x=>x.pair===i&&x.type===t);return [at('D')[id],at('E')[id]]});
 return {id,name,note,two,pairs,wins:pairs.filter(([d,f])=>f<d).length,ratio:two[0].median/two[1].median};
});
const proof={content,tag,slot,rows:40,freeze:sha(seal),review:sha(p.join(dir,'review.json')),csv:sha(p.join(dir,'review.csv')),
 engine:e.engine,params:k.params,panel:k.view,png:k.png[61],pressure:e.pressure,groups};
fs.mkdirSync(root,{recursive:true});
out('pair-data.json',JSON.stringify(proof,null,1)+'\n');
const link='../../ae501/phase/'+content+'/'+tag+'/',P=e.pressure;
const fmt=v=>Number(v.toFixed(2)).toLocaleString('zh-CN',{maximumFractionDigits:2});
const ratio=r=>r.toFixed(3);
const metric=key=>groups.find(g=>g.id===key),first=metric('editable');
const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<title>亮部先行  ·  40 次点击  ·  '+content+'</title>'+
 '<style>*{box-sizing:border-box}body{font:16px/1.6 -apple-system,"Microsoft Yahei UI",sans-serif;margin:auto;max-width:1150px;padding:clamp(15px,4vw,56px);background:#fcf9f3;color:#251e1a;font-variant-numeric:tabular-nums}h1{font-size:clamp(25px,4.3vw,52px);line-height:1.2;margin:.35em 0}h2{margin:28px 0 8px;font-size:21px}small,footer{color:#725e52}em{font-style:normal;font-weight:700;color:#8a4315}a{color:#106b60;text-underline-offset:.22em;display:inline-block;margin:8px 20px 0 0}select{font:inherit;border-radius:6px;padding:5px;background:#fffdf9;border:1px solid #b79584;max-width:100%}header,.line,.keys{display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;gap:4px 14px}.keys{justify-content:start;font-size:14px}.old,.new{color:#925122}.new{color:#006c61}.bar{display:grid;grid-template-columns:32px 1fr minmax(80px,15%);align-items:center;gap:6px;font-size:14px}.bar span{font-size:12px;color:#726354}.bar input{width:100%}.bar b{text-align:right;font-weight:500}.rail{position:relative;height:21px}.dot{position:absolute;top:6px;left:var(--x);width:9px;height:9px;border-radius:20px;background:currentColor;transform:translateX(-50%)}.join{position:absolute;top:9px;height:3px;left:var(--l);width:var(--w);background:#c5bbae}.bar:focus,.bar:hover{background:#ede6da;outline:solid #b79f88 1px}.scroller{overflow:auto}table{border-collapse:collapse;min-width:720px;width:100%}th,td{padding:6px;text-align:right;font-size:14px;border-bottom:1px solid #e4dace;white-space:nowrap}td:first-child,th:first-child{text-align:left}tr.selected{background:#e6efe7}#stat{margin:6px 0}#hit{font-size:14px;color:#665144;min-height:2em}details{margin:1em 0;overflow-wrap:anywhere}summary{cursor:pointer}footer{font-size:13px;padding-top:12px}</style>'+
 '<header><em>德芙 Dove　/　等待时间实测</em><small>Windows x64　·　AE 2027　·　'+content+' / '+tag+'</small></header>'+
 '<h1>亮部先行，从点击到可调</h1><p>同机交错点击 40 次。完整建层的中位数为 <strong>'+(first.two[0].median/1000).toFixed(3)+' 秒</strong>，按需建层为 <strong>'+(first.two[1].median/1000).toFixed(3)+' 秒</strong>。两者相除为 '+ratio(first.ratio)+' 倍。两组同一内容号，完整建层组在测试中关闭按需建立，仅比较建层方式。R26 的历史数据另外记录。</p>'+
 '<p>四十次点击均已核对 UID、面板解码图和第 61 帧 2160 × 3840 原生 PNG。每次 72 个参数相同，帧窗为 12 帧，8 位，全画面普通模式，未启用震动和卡点。首次点击反馈、可调和看见正确画面是三个不同指标。</p>'+
 '<div class="line"><h2>逐对查看</h2><select id="choice" aria-label="切换指标">'+phases.map(([id,n])=>'<option value="'+id+'" '+(id==='editable'?'selected':'')+'>'+n+'</option>').join('')+'</select></div>'+
 '<p id="stat"></p><div class="keys"><span class="old">● 完整建层</span><span class="new">● 按需建层</span><small>从 0 到当前最大值，右栏为节省的毫秒数</small></div><div id="hit" aria-live="polite"></div><div id="graph"></div>'+
 '<h2>原始耗时统计</h2><small>单位为毫秒。每组 20 次，P95 取升序第 19 项。各段有包含关系，请勿相加。</small><div class="scroller"><table><thead><tr><th>阶段</th><th>完整中位数</th><th>按需中位数</th><th>完整 P95</th><th>按需 P95</th><th>完整最慢</th><th>按需最慢</th></tr></thead><tbody>'+
 groups.map(g=>'<tr id="r-'+g.id+'"><td>'+g.name+'</td>'+['median','p95','max'].map(k=>g.two.map((x,b)=>'<td class="'+(b?'new':'old')+'">'+fmt(x[k])+'</td>').join('')).join('')+'</tr>').join('')+'</tbody></table></div>'+
 '<h2>资源与统计范围</h2><p>共采 '+P.n+' 次资源读数。AE 工作集采样峰值 '+fmt(P.hostWorkingMiB.max)+' MiB，私有内存峰值 '+fmt(P.privateMiB.max)+' MiB。整机最低可用内存 '+fmt(P.availableMiB.min)+' MiB，整机显存最高占用 '+fmt(P.gpuMiB.max)+' MiB，C 盘最低余量 '+fmt(P.diskCMiB.min)+' MiB。后台应用也会影响整机数据。</p>'+
 '<p>本组先预热后交错执行，完整在先和按需在先各 10 对。P99、冷启动、取消恢复、持续播放、最终视频输出与显示器真正点亮时间不在本次统计范围。浏览器显示回调只能说明预览绘制进度。100 倍目标尚未达到。</p>'+
 '<p><a href="'+link+'review.csv">原始 40 行 CSV</a><a href="'+link+'review.json">测量记录</a><a href="pair-data.json">配对与校验</a><a href="../../ae501/images/'+content+'/phase-'+tag+'-000-61.png">第 61 帧 4K</a></p>'+
 '<details><summary>核对 SHA-256</summary><p>冻结清单　'+proof.freeze+'</p><p>参数　'+proof.params+'</p><p>预览　'+proof.panel+'</p><p>4K　'+proof.png+'</p></details>'+
 '<footer>各版本与运行环境需独立测量，长镜头和其他卡片请查实测报告。</footer>'+
 '<script>const rows='+JSON.stringify(groups)+',q=id=>document.getElementById(id),num=n=>n.toLocaleString("zh-CN",{maximumFractionDigits:2});'+
 'function draw(){const sel=q("choice").value,r=rows.find(v=>v.id===sel),max=Math.max(1,...r.pairs.flat());for(let item of rows)q("r-"+item.id).classList.toggle("selected",item.id===sel);q("graph").replaceChildren();'+
 'q("stat").textContent=r.note+"。按需较快 "+r.wins+" / 20 对。两组中位数分别为 "+num(r.two[0].median)+" 和 "+num(r.two[1].median)+" 毫秒。";'+
 'r.pairs.forEach(([d,e],i)=>{const div=document.createElement("div"),x=100*d/max,y=100*e/max,amount=num(d-e),message="第 "+(i+1)+" 对　完整 "+num(d)+" ms　按需 "+num(e)+" ms　"+(i%2?"按需在先":"完整在先");div.className="bar";div.tabIndex=0;div.setAttribute("aria-label",message);div.onfocus=div.onmouseenter=()=>q("hit").textContent=message;'+
 'div.innerHTML="<span>"+(i+1)+"</span><div class=rail><i class=join style=\\"--l:"+Math.min(x,y)+"%;--w:"+Math.abs(x-y)+"%\\"></i><i class=\\"dot old\\" style=\\"--x:"+x+"%\\"></i><i class=\\"dot new\\" style=\\"--x:"+y+"%\\"></i></div><b>"+amount+"</b>";q("graph").appendChild(div);if(!i)div.onfocus()})}q("choice").onchange=draw;draw()</script></html>';
out('index.html',html);console.log(JSON.stringify({content,tag,pairs:first.pairs.length,median:first.two,ratio:first.ratio,wins:first.wins,html:sha(p.join(root,'index.html'))}));
