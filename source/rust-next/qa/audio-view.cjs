'use strict';
// The report inlines the original PNG bytes. No external dependencies, no
// network access and no interpolation between AE-rendered frames.
function report({tag,prefix,title,summary,tableColumns,columns,runs,pictures,switches}){
 const options=runs.map((r,i)=>'<option value="'+i+'"'+(r.name==='v2-mix-exact'?' selected':'')+'>'+title(r)+'</option>').join('');
 const records=runs.map((r,i)=>'<tr><th><button type="button" class="row" data-id="'+i+'">'+title(r)+'</button></th>'+
  columns(r).slice(1).map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('');
 const data=runs.map(r=>({title:title(r),id:r.name,head:r.frame,candidate:r.candidate,target:r.target,
  ms:r.sampleTime===null?null:r.sampleTime*1000,confidence:r.confidence,frames:r.frames.map(f=>({n:f.frame,dy:f.dY,
   before:pictures('audio-'+r.name+'-before-'+f.frame+'.png'),after:pictures('audio-'+r.name+'-after-'+f.frame+'.png')})),
  analyze:pictures(r.name+'-analyze.png'),apply:pictures(r.name+'-apply.png')}));
 const first=pictures('audio-anti-first.png',true),second=pictures('audio-head-only.png',true);
 return [
'<!doctype html><html lang="zh-Hans"><head><meta charset="utf-8">',
'<meta name="viewport" content="width=device-width, initial-scale=1">',
'<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data:">',
'<title>德芙 · 闪白卡点实测</title><style>',
'*{box-sizing:border-box}body{margin:0;background:#191a1e;color:#f5f3ed;font:15px/1.65 system-ui,"Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}',
'main{max-width:1260px;margin:auto;padding:36px clamp(14px,4vw,56px)}h1,h2,p,figure{margin:0}h1{font-size:clamp(23px,3.7vw,43px);letter-spacing:-.04em}p{color:#c3c4cd}header{border-bottom:1px solid #41424a;padding-bottom:22px}strong,a,.kicker,.focus,p b{color:#f3bc70}a{text-decoration-thickness:1px;text-underline-offset:3px}',
'section{padding:24px 0;border-bottom:1px solid #41424a}h2{font-size:20px;font-weight:620;margin-bottom:8px}.kicker{letter-spacing:.06em;font:600 13px/2 system-ui}',
'button,select,summary{font:inherit;cursor:pointer;color:inherit}button,select{background:#303137;border:1px solid #53555e;border-radius:6px;padding:5px 10px}button:hover,button:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid #f3bc70;outline-offset:2px}select{font-size:17px;min-width:min(245px,100%);max-width:100%}',
'.controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px}.controls span{margin-left:auto}.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:14px}img{width:100%;display:block}figcaption{color:#d9dae1;font-size:13px;padding-bottom:5px}',
'.frames{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin:12px 0}.frame{padding:6px;background:#202126;color:#c7c8d1;text-align:left}.frame.active{border-color:#f3bc70;box-shadow:inset 0 0 0 1px #f3bc70}.frame span{display:block;margin:4px 0;white-space:nowrap}.frame i{display:block;background:#af8554;height:4px;border-radius:1px}.frame.peak i{background:#f3bc70}.frame.peak span{color:#f3bc70}',
'.scroll{overflow:auto;margin:12px 0}table{width:100%;border-collapse:collapse;white-space:nowrap;font-size:14px}td,th{text-align:right;padding:7px;border-bottom:1px solid #36383f}tr th:first-child{text-align:left}thead{color:#c7c9d1}tr[data-current="yes"]{background:#37312a}td:nth-child(7){color:#f3bc70}.row{border:0;background:none;padding:2px 3px}',
'details{margin-top:15px}details img{width:auto;max-width:100%;margin:auto}summary{color:#f3bc70;padding:8px 0}footer{padding-top:18px;font-size:13px}.nowrap{white-space:nowrap}',
 '@media(max-width:680px){.pair{grid-template-columns:1fr}.frames{gap:4px}.frame{font-size:11px;padding:3px}.frame span{white-space:normal}.controls span{margin-left:0;width:100%}main{padding-top:22px}td,th{padding:5px}.kicker{font-size:12px}}',
'</style></head><body><main><header><div class="kicker">'+prefix+'</div>',
'<h1>闪白最亮增量落在目标帧</h1>',
'<p>共 <b>'+summary.covered+'/'+summary.cases+' 组</b>。独立解码 '+summary.pairs+' 对原片与效果帧，最大整帧偏差 <b>'+summary.maxDelta+' 帧</b>。每组取目标前后各两帧，使用 640 × 360 合成测试片、30 fps、普通模式、手动 12 帧。</p></header>',
'<section id="scope"><div class="controls"><button id="prev" aria-label="上一组">‹</button><select id="case" aria-label="测试案例">'+options+'</select><button id="next" aria-label="下一组">›</button><span id="meta"></span></div>',
'<p id="sample"></p><div class="pair"><figure><figcaption id="beforeLabel">原片</figcaption><img id="original" alt="AE 生成前同一帧"></figure><figure><figcaption id="afterLabel">效果</figcaption><img id="effect" alt="AE 闪白生成后同一帧"></figure></div>',
'<div class="frames" id="frames"></div><p>点任意缩略图对照同帧原片和效果。每条色带表示相对原片的平均增亮，金色标出五帧中实测最高值。</p>',
'<details><summary>本组面板截图</summary><div class="pair"><figure><figcaption>分析后</figcaption><img id="analysis" alt="分析阶段面板"></figure><figure><figcaption>闪白生成后</figcaption><img id="applied" alt="生成后面板"></figure></div></details></section>',
'<section><h2>14 组操作与画面核对</h2><p>点击案例名切换上方画面。没有可靠拍时，存储帧取原实例锚点。增亮按 8 位 RGB 的加权平均亮度差计算。</p>',
'<div class="scroll"><table><thead><tr>'+tableColumns.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+records+'</tbody></table></div>',
'<p>震动关闭和开启时比对同帧标记重心。卡点关闭时最大位移 '+switches[0].largestShiftPixels.toFixed(2)+' 像素在 37 帧，开启后 '+switches[1].largestShiftPixels.toFixed(2)+' 像素在 39 帧。没有测量完整窗口和子帧。</p></section>',
'<section><h2>没有可见镜头时仍可分析声音</h2><p>旧内容 7fac62c0 的合成 5601 在 37 帧报告 NO_TARGET。新内容 71519ccc 保留同一指针，单独听音定位到 39 帧。下图仅记录分析，未在这一合成生成闪白。</p>',
'<details><summary>查看修复前后的面板</summary><div class="pair"><figure><figcaption>修复前 · 没有可接镜头</figcaption><img src="data:image/png;base64,'+first+'" alt="原始失败面板"></figure><figure><figcaption>修复后 · 保留指针 37，候选 39</figcaption><img src="data:image/png;base64,'+second+'" alt="修复后分析面板"></figure></div></details></section>',
'<footer><p>图像均为本次 AE 回执中的原始 PNG。点击等待、原始歌曲听感、其他转场和 macOS 需分别验证。<a href="'+tag+'.md">详细说明</a> · <a href="'+tag+'.tsv">表格</a> · <a href="'+tag+'.json">逐帧指标与指纹</a></p></footer></main>',
'<script>',
'const rows='+JSON.stringify(data).replace(/</g,'\\u003c')+';',
'const el=id=>document.getElementById(id),put=(id,value)=>{el(id).textContent=value},img=(id,png)=>{el(id).src="data:image/png;base64,"+png};',
'function draw(index,jump){',
' const k=(index+rows.length)%rows.length,r=rows[k];el("case").value=String(k);',
' put("meta","指针 "+r.head+"　"+(r.candidate===null?"手动":"候选 "+r.candidate)+"　目标 "+r.target);',
' put("sample",r.ms===null?"无同步拍，使用原指针与手动长度。":"合成采样时刻 "+r.ms.toFixed(3)+" ms　可信度 "+Math.round(r.confidence*100)+"%　偏移 "+(r.target-r.candidate)+" 帧");',
' img("analysis",r.analyze);img("applied",r.apply);',
' const chart=el("frames");chart.replaceChildren();const highest=Math.max(...r.frames.map(v=>v.dy));',
' function select(i){const frame=r.frames[i];img("original",frame.before);img("effect",frame.after);',
'  put("beforeLabel","原片 · "+frame.n+" 帧");put("afterLabel","闪白 · "+frame.n+" 帧　增亮 +"+frame.dy.toFixed(3));',
'  Array.from(chart.children).forEach((node,z)=>{node.classList.toggle("active",i===z);node.setAttribute("aria-pressed",String(i===z));});}',
' r.frames.forEach((f,i)=>{const btn=document.createElement("button"),pic=new Image(),label=document.createElement("span"),bar=document.createElement("i");',
'  btn.className="frame"+(f.dy===highest?" peak":"");label.textContent=f.n+" 帧　+"+f.dy.toFixed(1);pic.alt="";pic.src="data:image/png;base64,"+f.after;',
'  bar.style.width=(f.dy/highest*100).toFixed(1)+"%";btn.append(pic,label,bar);btn.addEventListener("click",()=>select(i));chart.appendChild(btn);});',
' select(r.frames.findIndex(f=>f.dy===highest));',
' Array.from(document.querySelectorAll("tbody tr")).forEach((tr,i)=>tr.setAttribute("data-current",i===k?"yes":"no"));',
' if(jump)el("scope").scrollIntoView({block:"start"});',
'}',
'el("case").onchange=()=>draw(Number(el("case").value));el("next").onclick=()=>draw(Number(el("case").value)+1);el("prev").onclick=()=>draw(Number(el("case").value)-1);',
'document.querySelectorAll(".row").forEach(b=>b.onclick=()=>draw(Number(b.dataset.id),true));draw(Number(el("case").value));',
'</script></body></html>'
 ].join('\n');
}
module.exports=report;
