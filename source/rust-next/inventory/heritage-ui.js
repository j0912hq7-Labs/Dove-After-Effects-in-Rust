/* ES3 source shared by CEP and the isolated ExtendScript registry. */
(function (g) {
    'use strict';
    var data = /*__DATA__*/{};
    var own = Object.prototype.hasOwnProperty;
    function has(o,k) { return !!o && own.call(o,k); }
    // Register analysis-only writers without adding extra public cards.
    for (var alternate in data.enhanced) if (has(data.enhanced,alternate)) {
        if (has(data.transitions,alternate)) throw Error('重复的分析卡片编号 '+alternate);
        data.transitions[alternate]=data.enhanced[alternate];
    }
    function copy(o) {
        var p = {}, k;
        for (k in o) if (has(o,k)) p[k] = o[k] instanceof Array ? o[k].slice() : o[k];
        return p;
    }
    function fx(type) { return has(data.fx,type) ? data.fx[type] : null; }
    function alias(id) { return has(data.aliases,id) ? data.aliases[id].join(' ') : ''; }
    function defaults(d) {
        var p = copy(d.colors || {}), i;
        if (d.frames) p.durationFrames = d.frames;
        if (typeof d.amount === 'number') p.amount = d.amount;
        if (typeof d.master === 'number') {
            p.master = d.master;
            p.flow = p.wriggle = p.blur = p.rgb = p.lensCA = p.bloom = p.glow = 0;
            p.mapLuma = p.mapSimilar = p.mapSubject = p.mapColor = p.mapEdges = 0;
            p.organic = 0;
        }
        for (i = 0; i < d.defs.length; i++) p[d.defs[i][0]] = d.defs[i][4];
        return p;
    }
    function register(types, order) {
        var id, d;
        for (id in data.fx) if (has(data.fx,id)) {
            if (has(types,id)) throw Error('重复的叠加类型 ' + id);
            d = data.fx[id];
            types[id] = {name:d.name,defs:d.defs,colors:d.colors};
            order.push(id);
        }
    }
    function mount(P) {
        if (!P || !P.libraryPresets) return;
        var k, i, d, c;
        for (i = 0; i < P.presets.length; i++) {
            c = P.presets[i];
            c.aliases = alias(c.id);
        }
        function add(card) {
            if (P.find(card.id)) return;
            card.aliases = alias(card.id);
            P.presets.push(card);
            P.libraryPresets.push(card);
        }
        for (k in data.fx) if (has(data.fx,k)) {
            d = data.fx[k];
            c={id:'fx-'+k,name:'+ '+d.name,cat:'stack',engine:'stack',fx:k,params:defaults(d),hint:d.hint || d.name,
                heritageLabel:d.family === 'overlay' ? '叠加' : '故障'};
            if (has(data.enhanced,c.id)) {
                c.analysisAdapter=c.id;
                c.analysisParams=defaults(data.enhanced[c.id]);
                c.hint=data.enhanced[c.id].requiresAnalysis==='sort'?
                    '普通模式拉长明部，丝滑模式按每帧亮度排序。':
                    '普通模式生成错帧拖影，丝滑模式按镜头运动方向拖曳。';
            }
            add(c);
        }
        for (k in data.transitions) if (has(data.transitions,k)) {
            d = data.transitions[k];
            if (d.signal) continue;
            var tag = d.requiresAnalysis === 'depth' ? '深度分析' : (d.requiresAnalysis ? '主体分析' : '特效');
            add({id:k,name:d.name,cat:d.subject ? 'roto' : 'effect',engine:'live',adapter:k,pair:!!d.pair,
                requiresAnalysis:!!d.requiresAnalysis,hint:d.hint,params:defaults(d),heritageLabel:tag});
        }
    }
    function indexOf(a,k) {
        for (var i = 0; i < a.length; i++) if (a[i] === k) return i;
        return -1;
    }
    function mutex(p, family, key) {
        var list = data.lists[family], pairs = data.mutex[family], a, b, i, l, r, win;
        if (family !== 'signal') return;
        for (i = 0; i < pairs.length; i++) {
            a = pairs[i][0]; b = pairs[i][1];
            if (!(p[a] > 0 && p[b] > 0)) continue;
            l = p.signalLocks & (1 << indexOf(list,a));
            r = p.signalLocks & (1 << indexOf(list,b));
            if (l && r) throw Error('两个互斥通道都已锁定。请先解锁其中一个。');
            if (l || r) win = !!l;
            else if (key === a || key === b) win = key === a;
            else win = p[a] >= p[b];
            p[win ? b : a] = 0;
        }
    }
    // The native Rust path supplies the multiplier of each AE slider. The
    // same solver remains available to unpack old projects, offline tools
    // and direct extension scripts. Never reuse a plan for a different dial.
    function resolveMix(type,p,incoming) {
        var d = fx(type), family = d ? d.family : '', list = data.lists[family], source = [], scale = [];
        if (!list) return null;
        mutex(p,family,null);
        var i, j, ix, count = 0, weight = 0, a, b, pairs = data.mutex[family];
        var locks = p.signalLocks || 0, valid = !!(incoming && incoming.source && incoming.scale &&
            incoming.source.length === 8 && incoming.scale.length === 8 && incoming.locks === locks);
        for (i = 0; i < list.length; i++) {
            source.push(p[list[i]] || 0);
            if (valid && (incoming.source[i] !== source[i] || typeof incoming.scale[i] !== 'number' ||
                !isFinite(incoming.scale[i]) || incoming.scale[i] < 0 || incoming.scale[i] > 1)) valid = false;
            scale.push(1);
        }
        if (valid) return {source:source,scale:incoming.scale,locks:locks};
        if (family === 'classic') {
            for (i = 0; i < pairs.length; i++) {
                a = indexOf(list,pairs[i][0]); b = indexOf(list,pairs[i][1]);
                if (source[a] > 0 && source[b] > 0) scale[source[a] < source[b] ? a : b] *= 0.55;
            }
            var order = [1,3,5,4,0,7,6,2];
            for (j = 1; j >= 0; j--) for (i = 0; i < order.length; i++) {
                ix = order[i];
                if (((locks >> ix) & 1) !== j || !source[ix]) continue;
                if (++count > 5) scale[ix] = 0;
                else weight += source[ix] * scale[ix] * data.weights[ix] / 100;
            }
            if (weight > 2.4) for (i = 0; i < scale.length; i++) scale[i] *= 2.4 / weight;
        }
        return {source:source,scale:scale,locks:locks};
    }
    // Inspector controls are built from exactly the schema used in JSX.
    // No CEP DOM, browser globals or listeners are created in ExtendScript.
    var histories = null;
    function prepareEdit(p,prior) {
        guideLimits(p,prior);
        // Called only just before a gesture is queued. Inspection, playback,
        // selection and adoption of a receipt are deliberately read-only.
        var h=histories&&histories.get(p);
        if (h && h.prepare && prior && prior!==p) h.prepare(prior);
    }
    function mixState(p,list) {
        var snap={signalSeed:p.signalSeed,signalRate:p.signalRate,signalLocks:p.signalLocks};
        for(var j=0;j<list.length;j++)snap[list[j]]=p[list[j]];
        return snap;
    }
    function changedMix(a,b) {
        var k;
        for(k in a)if(has(a,k)&&a[k]!==b[k])return true;
        return false;
    }
    function assignMix(p,snap) {
        for(var k in snap)if(has(snap,k))p[k]=snap[k];
    }
    // The 4/5 deck used SplitMix32 and an accelerating sequence of throws.
    // Keep integer multiplication exact even in a pre-ES6 extension host.
    function mixRandom(n) {
        function mul(a,b) {
            return ((a&65535)*(b&65535)+((((a>>>16)*(b&65535)+(b>>>16)*(a&65535))&65535)<<16))>>>0;
        }
        return {
            draw:function(){
                n=(n+0x9E3779B9)>>>0;
                var z=mul(n^(n>>>16),0x85EBCA6B);
                z=mul(z^(z>>>13),0xC2B2AE35);
                return ((z^(z>>>16))>>>0)/4294967296;
            },
            seed:function(){return n>>>0;}
        };
    }
    function mixAction(type,p,action) {
        var d=fx(type),family=d&&d.family,list=data.lists[family],pairs=data.mutex[family];
        if(!list)return null;
        var snap=mixState(p,list),roll=[],free=[],i,j,k,a,b,left,right,need,sum,level,count=0;
        var rng=mixRandom(typeof action.seed==='number'?action.seed:snap.signalSeed),v;
        function lock(i){return !!(snap.signalLocks&(1<<i));}
        function value(id){
            var card=fx(id);
            if(!card||card.family!==family)throw Error('请选择同组故障预设。');
            return defaults(card);
        }
        if(action.kind==='apply'||action.kind==='combine'){
            a=value(action.a);b=action.kind==='combine'?value(action.b):null;
            for(i=0;i<list.length;i++)if(!lock(i)){
                k=list[i];snap[k]=b?Math.min(100,Math.round((a[k]+b[k])*0.55)):a[k];
            }
            if(family==='classic'&&!b)snap.signalRate=a.signalRate;
        }else if(action.kind==='clear'){
            for(i=0;i<list.length;i++)if(!lock(i))snap[list[i]]=0;
        }else if(action.kind==='toggle'){
            i=indexOf(list,action.key);
            if(i<0||lock(i))return snap;
            k=list[i];snap[k]=snap[k]>0?0:(action.previous||65);
            mutex(snap,family,k);return snap;
        }else if(action.kind==='seed'){
            snap.signalSeed=((snap.signalSeed*13+7)%991)+1;return snap;
        }else if(action.kind==='random'){
            for(i=0;i<list.length;i++){
                roll.push(rng.draw());
                if(!lock(i)){free.push(i);snap[list[i]]=0;}
                else if(snap[list[i]]>0)count++;
            }
            if(!free.length)return snap;
            if(family==='classic'){
                level=Math.max(1,Math.min(5,action.level||1));
                need=2+Math.floor(rng.draw()*4);
                while(count<need&&free.length){
                    i=free.splice(Math.floor(rng.draw()*free.length),1)[0];
                    snap[list[i]]=Math.min(100,Math.round(18+roll[i]*(28+level*12)));count++;
                }
                for(j=0;j<pairs.length;j++){
                    left=indexOf(list,pairs[j][0]);right=indexOf(list,pairs[j][1]);
                    if(lock(left)||lock(right))continue;
                    if(snap[list[left]]&&snap[list[right]])snap[list[roll[left]>=roll[right]?right:left]]=0;
                }
                sum=0;
                for(i=0;i<list.length;i++)sum+=snap[list[i]];
                v=160+level*20;
                if(sum>v)for(i=0;i<list.length;i++)if(!lock(i)&&snap[list[i]]>0)
                    snap[list[i]]=Math.max(8,Math.round(snap[list[i]]*v/sum));
            }else{
                for(i=0;i<list.length;i++)if(!lock(i)&&roll[i]>.55){
                    snap[list[i]]=Math.round(30+rng.draw()*65);count++;
                }
                if(!count)snap[list[free[0]]]=45;
            }
            snap.signalSeed=rng.seed()&65535;
        }else return snap;
        // The 5.1 random and blend actions used the first of each pair.
        // Explicit locks take priority, including a locked zero.
        if(family==='signal'&&(action.kind==='combine'||action.kind==='random')){
            for(j=0;j<pairs.length;j++){
                a=pairs[j][0];b=pairs[j][1];
                if(snap[a]&&snap[b]&&!lock(indexOf(list,a))&&!lock(indexOf(list,b)))snap[b]=0;
            }
        }
        mutex(snap,family,null);return snap;
    }
    function controls(type,main,p,slider,colorRow,changed,renderGroups,group) {
        var d = fx(type);
        if (!d) return false;
        var list = data.lists[d.family], rows = {}, i, k, row, field, box = main;
        var title = d.family === 'signal' ? '互斥通道自动切换' : '保留五路，冲突时减弱较轻的一路';
        function active() { return main.isConnected!==false && (!histories || histories.get(p)===h && h.focusControl===focusControl); }
        if (list) {
            rows.signalRate=slider('signalRate','变化频率 · Hz');
            rows.signalSeed=slider('signalSeed');
            main.appendChild(rows.signalRate);
            main.appendChild(rows.signalSeed);
            box = group('故障通道',title);
        }
        for (i = 0; i < d.defs.length; i++) {
            field = d.defs[i]; k = field[0];
            if (k === 'signalLocks' || (list && (k === 'signalRate' || k === 'signalSeed'))) continue;
            row = slider(k,field[1]+(field[7] ? ' · '+field[7] : ''));
            rows[k] = row;
            box.appendChild(row);
        }
        for (k in d.colors) if (has(d.colors,k)) box.appendChild(colorRow(k, k === 'secondary' ? '渐变尾色' : '光色'));
        if (!list) {
            if (d.hint) {
                var description = document.createElement('p');
                description.className = 'note'; description.textContent = d.hint;
                box.appendChild(description);
            }
            return true;
        }
        var h = {past:[],future:[],previous:{},type:type};
        if (typeof WeakMap !== 'undefined') {
            if (!histories) histories = new WeakMap();
            if(histories.get(p)&&histories.get(p).type===type)h=histories.get(p);
            histories.set(p,h);
        }
        var toggles={},speeds={},notice,hex;
        function tell(text){
            if(!notice)return;
            notice.textContent=text;notice.hidden=!text;
        }
        function syncRows() {
            var key;
            for (key in rows) if (has(rows,key) && rows[key].paint) rows[key].paint();
            for (key in toggles) if(has(toggles,key))toggles[key].setAttribute('aria-pressed',p[key]>0?'true':'false');
            for (key in speeds) if(has(speeds,key))speeds[key].setAttribute('aria-pressed',p.signalRate===Number(key)?'true':'false');
            if(hex&&document.activeElement!==hex)hex.value='#'+('0000'+(p.signalSeed>>>0).toString(16).toUpperCase()).slice(p.signalSeed>65535?-5:-4);
            undo.disabled = !h.past.length;
            redo.disabled = !h.future.length;
        }
        // Only the released gesture is allowed to resolve conflicting dials.
        // A modal selection, undo, reconnect or polling never calls this path.
        h.prepare=function(prior){
            if(!active())return;
            var old=mixState(prior,list),snap=mixState(p,list),key,n=0,lone=null,j;
            for(key in old)if(has(old,key)){
                if(typeof old[key]!=='number'||typeof snap[key]!=='number'||!isFinite(old[key])||!isFinite(snap[key]))return;
                if(old[key]!==snap[key]&&indexOf(list,key)>=0){n++;lone=key;}
            }
            if(!changedMix(snap,old))return;
            tell('');
            if(n){
                try{mutex(snap,d.family,n===1?lone:null);}
                catch(e){assignMix(p,old);syncRows();tell('互斥的通道都已锁定，请先解锁其中一个。');return;}
                if(n===1&&p[lone]>0&&snap[lone]===0)tell('另一条互斥通道已锁定，请先解锁。');
                assignMix(p,snap);
            }
            if(changedMix(snap,old)&&!h.stepping){
                var before={},after={};
                for(key in old)if(has(old,key)&&old[key]!==snap[key]){
                    before[key]=old[key];after[key]=snap[key];
                    if(indexOf(list,key)>=0&&old[key]>0)h.previous[key]=old[key];
                }
                h.past.push({before:before,after:after});
                if(h.past.length>32)h.past.shift();
                h.future.length=0;
            }
            syncRows();
        };
        // A lock rebuilds the parameter rows. Resolve its replacement only
        // inside this exact parameter object, including two same-name layers.
        var locks={};
        function focusControl(key) {
            if (!active() || h.focusControl!==focusControl) return;
            var target=key==='undo'?(undo.disabled?redo:undo):key==='redo'?(redo.disabled?undo:redo):locks[key];
            if (!target || target.disabled || target.isConnected===false || !target.focus) return;
            target.focus({preventScroll:true});
            if (target.scrollIntoView) target.scrollIntoView({block:'nearest',inline:'nearest'});
        }
        h.focusControl=focusControl;
        function refreshControls(rebuild,origin,key,hadFocus) {
            if (!active() || h.focusControl!==focusControl) return;
            if (rebuild) {
                h.open=!!more.open;
                renderGroups();
            } else syncRows();
            var current=document.activeElement;
            if (hadFocus && (current===origin || !current || current===document.body)) h.focusControl(key);
        }
        function history(from,to) {
            if (!active() || !from.length) return;
            var entry=from[from.length-1],back=from===h.past;
            var expected=back?entry.after:entry.before,desired=back?entry.before:entry.after;
            if(changedMix(expected,p)){tell('这组参数已在别处改动。已保留当前值。');return;}
            var test=mixState(p,list),candidate;
            assignMix(test,desired);candidate=copy(test);
            try{mutex(candidate,d.family,null);}catch(e){tell('互斥通道已锁定，请先解锁。');return;}
            if(changedMix(test,candidate)){tell('互斥通道有新改动，保留当前值。');return;}
            var origin=back?undo:redo, hadFocus=document.activeElement===origin;
            to.push(from.pop());assignMix(p,desired);
            h.stepping=true;
            try{changed(true);}finally{h.stepping=false;}
            refreshControls(has(desired,'signalLocks'),origin,back?'undo':'redo',hadFocus);
        }
        function button(label,onClick,parent) {
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'chip-btn'; b.textContent = label;
            b.addEventListener('click',function (e) { e.preventDefault(); if (active()) onClick(); });
            (parent || top).appendChild(b); return b;
        }
        function channel(name,j) {
            var r = rows[name], flag = 1 << j, locked = !!(p.signalLocks & flag);
            var label = r.querySelector('label'),field=r.querySelector('input.val');
            var lock = button(locked ? '解锁' : '锁定',function () {
                var hadFocus=document.activeElement===lock;
                p.signalLocks ^= flag; changed(true);
                refreshControls(true,lock,name,hadFocus);
            },label);
            locks[name]=lock;
            lock.setAttribute('aria-pressed',locked ? 'true' : 'false');
            lock.title = locked?'解锁后可编辑和复位':'锁定后保持数值，组合、清空和复位均跳过';
            lock.setAttribute('aria-label',lock.textContent+' '+d.defs[j][1]);
            if(locked){if(r.range)r.range.disabled=true;if(field)field.disabled=true;}
            var toggle=button(d.defs[j][1],function(){perform({kind:'toggle',key:name,previous:h.previous[name]});},switches);
            toggle.disabled=locked;toggle.title='关闭或恢复这个通道';
            toggle.setAttribute('aria-label','开关 '+d.defs[j][1]);toggle.setAttribute('data-switch',name);
            toggles[name]=toggle;
        }
        function publish(snap){
            if(!snap||!changedMix(snap,p))return;
            assignMix(p,snap);changed(true);syncRows();
        }
        function perform(action){
            try{publish(mixAction(type,p,action));}catch(e){tell(e.message||String(e));}
        }
        function randomize(){
            var now=new Date().getTime(),level=now-h.lastRoll<=650?Math.min(5,h.level+1):1;
            h.level=level;h.lastRoll=now;
            perform({kind:'random',level:level});
        }
        function rowOfButtons(parent){
            var row=document.createElement('div');
            row.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:6px';
            parent.appendChild(row);return row;
        }
        function preset(parent,key,caption,first){
            var select=document.createElement('select'),k,x;
            select.setAttribute('aria-label',caption);
            select.className='chip-btn';select.style.cssText='min-width:0;max-width:100%;flex:1 1 130px;padding:0 5px';
            for(k in data.fx)if(has(data.fx,k)&&data.fx[k].family===d.family){
                x=document.createElement('option');x.value=k;x.textContent=data.fx[k].name;select.appendChild(x);
            }
            select.value=h[key]||first;
            select.addEventListener('change',function(){if(active())h[key]=select.value;});
            parent.appendChild(select);return select;
        }
        function speed(n){
            var b=button(n+' Hz',function(){publish({signalRate:n});},rates);
            b.setAttribute('data-hz',String(n));speeds[n]=b;
        }
        var top = document.createElement('div');
        top.className = 'curve-chips'; box.insertBefore(top,box.firstChild);
        var undo = button('上一步',function () { history(h.past,h.future); });
        var redo = button('下一步',function () { history(h.future,h.past); });
        button('随机组合',randomize).title=d.family==='classic'?'快速连点最多增加五档力度，保留锁定通道':'随机分配未锁定的通道';
        var more=document.createElement('details'),summary=document.createElement('summary');
        more.setAttribute('data-signal',type);more.open=!!h.open;
        summary.className='studio-disclosure';summary.textContent='通道开关、配方与频率';
        summary.style.cursor='pointer';more.appendChild(summary);
        more.addEventListener('toggle',function(){if(active())h.open=more.open;});
        box.insertBefore(more,top.nextSibling);
        notice=document.createElement('p');notice.className='note';notice.hidden=true;
        notice.setAttribute('role','status');box.insertBefore(notice,more.nextSibling);
        var switches=rowOfButtons(more),tools=rowOfButtons(more);
        button('清空未锁定',function(){perform({kind:'clear'});},tools);
        button('切换种子',function(){perform({kind:'seed'});},tools);
        if(d.family==='classic'){
            hex=document.createElement('input');hex.className='val';hex.type='text';hex.maxLength=7;
            hex.style.cssText='width:72px;text-align:center';hex.setAttribute('aria-label','十六进制种子');
            hex.title='组合编号，支持 #7A3F 或 0x7A3F。十进制范围 0–99999';
            hex.addEventListener('keydown',function(e){
                if(e.isComposing)return;
                if(e.key==='Enter'||e.key==='Escape'){
                    e.preventDefault();if(e.key==='Escape')hex.value='';hex.blur();
                }
            });
            hex.addEventListener('blur',function(){
                if(!active())return;
                var s=hex.value.replace(/^\s+|\s+$/g,'').replace(/^(0x|#)/i,''),n=parseInt(s,16);
                if(/^[0-9a-f]{1,5}$/i.test(s)&&n<=99999)publish({signalSeed:n});
                else if(s)tell('请输入 0 到 1869F 之间的十六进制编号。');
                syncRows();
            });
            tools.appendChild(hex);
        }
        var rates=rowOfButtons(more);
        speed(8);speed(12);speed(15);speed(24);speed(60);
        var first=rowOfButtons(more),choice=preset(first,'a','通道配方一',type);
        button('套用通道',function(){perform({kind:'apply',a:choice.value});},first);
        var second=rowOfButtons(more),extra=preset(second,'b','通道配方二',choice.options[choice.selectedIndex===0?1:0].value);
        button('混合两组',function(){perform({kind:'combine',a:choice.value,b:extra.value});},second);
        var hint=document.createElement('p');hint.className='note';
        hint.textContent='只换通道设置，保留当前效果和已锁定的值。两组混合时取各通道之和的 55%。';
        more.appendChild(hint);
        for (i = 0; i < list.length; i++) channel(list[i],i);
        syncRows();
        return true;
    }
    function enhancedControls(id,main,p,slider,colorRow,changed,renderGroups,group) {
        if(id==='gradientwipe'&&has(p,'gwMode'))return guideControls(main,p,slider,colorRow,changed,renderGroups,group);
        if (!has(data.enhanced,id)) return false;
        var d=data.enhanced[id],n=fx(d.signal).defs.length;
        for (var j=n;j<d.defs.length;j++) main.appendChild(slider(d.defs[j][0]));
        return controls(d.signal,main,p,slider,colorRow,changed,renderGroups,group);
    }
    function preview(type,p,q) {
        var d = fx(type);
        if (!d) return false;
        q.heritageFx = type; q.heritageParams = copy(p);
        q.rgb = q.lensCA = q.glow = q.flow = q.wriggle = q.blur = q.bloom = q.organic = 0;
        return true;
    }
    /*__GUIDE__*/
    /*__LAYOUT__*/
    /*__PREVIEW__*/
    g.DoveHeritage = {register:register,fx:fx,alias:alias,defaults:defaults,controls:controls,prepareEdit:prepareEdit,mixAction:mixAction,
        guideDefs:guideDefs,guidePatch:guidePatch,
        enhancedControls:enhancedControls,resolveMix:resolveMix,mutex:mutex,preview:preview,data:data,layout:layout};
    if (typeof window !== 'undefined' && g === window) {
        mount(g.DovePresets);
        if (g.DovePreview && typeof installPreview === 'function') installPreview(g.DovePreview);
    }
})(typeof $ !== 'undefined' && $.global ? ($.global.__DoveBoot || $.global) : window);

