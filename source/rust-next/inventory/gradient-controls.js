    // The adapter and CEP share this schema. Real depth and subject planes
    // are opt-in and absent from instances that never received those files.
    var guideSpec = [
        ['gwMode','引导模式',-1,9,-1,0,'choice'],
        ['gwInvert','反相',0,1,0,0,'choice'],
        ['gwSimilar','相似先融',0,100,55,0,''],
        ['gwLuma','明暗',0,100,35,0,''],
        ['gwBright','明暗顺序',0,1,1,0,'choice'],
        ['gwColor','选色',0,100,0,0,''],
        ['gwRange','选色容差',1,100,35,0,''],
        ['gwEdges','轮廓',0,100,30,0,''],
        ['gwDepth','景深',0,100,0,0,''],
        ['gwNear','远近顺序',0,1,1,0,'choice'],
        ['gwSubject','主体',0,100,0,0,''],
        ['gwFirst','主体顺序',0,1,1,0,'choice'],
        ['gwSlices','切片',0,100,0,0,''],
        ['gwCount','切片数量',2,32,8,0,''],
        ['gwSmooth','图层平滑',0,100,28,0,''],
        ['gwOrganic','自然蠕动',0,100,14,0,''],
        ['gwLow','衔接起点',0,75,4,0,''],
        ['gwHigh','衔接终点',25,100,96,0,'']
    ];
    function guideDefs(ad) {
        var out=[],i,k;
        for(i=0;i<guideSpec.length;i++) {
            k=guideSpec[i][0];
            if(ad && ((!ad.gradientDepth && (k==='gwDepth'||k==='gwNear')) ||
                      (!ad.gradientMask && (k==='gwSubject'||k==='gwFirst'))))continue;
            out.push(guideSpec[i].slice());
        }
        return out;
    }
    function guideLimits(p,prior) {
        if(!has(p,'gwMode')||!prior||p.gwHigh-p.gwLow>=2)return;
        if(p.gwLow!==prior.gwLow && p.gwHigh===prior.gwHigh) p.gwHigh=p.gwLow+2;
        else if(p.gwHigh!==prior.gwHigh && p.gwLow===prior.gwLow)p.gwLow=p.gwHigh-2;
    }
    function guidePatch(target,sent) {
        if(!target||!target.adapter||target.adapter.type!=='gradientwipe'||!sent)return;
        var source=target.params||{},v={},dirty=false,i,d,k;
        if(!has(source,'gwMode'))return;
        for(i=0;i<guideSpec.length;i++) {
            d=guideSpec[i];k=d[0];
            v[k]=has(sent,k)?sent[k]:(has(source,k)?source[k]:d[4]);
            if(has(sent,k))dirty=true;
        }
        if(!dirty&&!has(sent,'gwTint')&&!(has(sent,'wipeAngle')&&v.gwMode>=0))return;
        v.wipeAngle=has(sent,'wipeAngle')?sent.wipeAngle:source.wipeAngle;
        v.gwTint=(has(sent,'gwTint')?sent.gwTint:source.gwTint).slice();
        sent._gwInput=v;
    }
    function guideControls(main,p,slider,colorRow,changed,renderGroups,group) {
        var mode=p.gwMode,deep=has(p,'gwDepth'),mask=has(p,'gwSubject'),i;
        var row=document.createElement('label'),select=document.createElement('select');
        row.className='beat-line';row.textContent='引导模式';row.appendChild(select);
        select.setAttribute('aria-label','渐变擦除引导模式');main.appendChild(row);
        var names=['经典渐变','智能七通道融合','方向丝滑渐变','明暗亮度优先','轮廓边缘优先','指定色彩优先',
            '景深层次优先','主体前景优先','分层切片渐显','有机细胞融合','风化颗粒消散'];
        for(i=-1;i<names.length-1;i++) {
            var option=document.createElement('option');
            option.disabled=(i===5&&!deep)||(i===6&&!mask);
            option.value=String(i);option.textContent=names[i+1]+(option.disabled?' · 需丝滑模式':'');
            select.appendChild(option);
        }
        select.value=String(mode);
        function set(k,v){
            if(main.isConnected===false||p[k]===v)return;
            p[k]=v;changed(true,k);renderGroups();
        }
        select.addEventListener('change',function(){set('gwMode',Number(select.value));});
        function options(box,key,title,labels) {
            var line=document.createElement('div');
            line.className='seg';line.setAttribute('role','group');line.setAttribute('aria-label',title);
            function choice(label,index) {
                var b=document.createElement('button');
                b.type='button';b.textContent=label;
                b.className=p[key]===index?'is-active':'';
                b.setAttribute('aria-pressed',String(p[key]===index));
                b.addEventListener('click',function(){set(key,index);});
                line.appendChild(b);
            }
            for(var j=0;j<labels.length;j++)choice(labels[j],j);
            box.appendChild(line);
        }
        function dial(box,key){box.appendChild(slider(key));}
        function compass() {
            var row=document.createElement('div'),angles=[0,45,90,135,180,-135,-90,-45],arrows='→↘↓↙←↖↑↗';
            row.className='dirs';row.setAttribute('role','group');row.setAttribute('aria-label','擦除方向');
            function arrow(degrees,icon){
                var b=document.createElement('button');
                b.type='button';b.textContent=icon;b.setAttribute('aria-label',String(degrees)+'°');
                var on=p.wipeAngle===degrees||(p.wipeAngle===-180&&degrees===180);
                b.className=on?'is-active':'';b.setAttribute('aria-pressed',String(on));
                b.addEventListener('click',function(){set('wipeAngle',degrees);});row.appendChild(b);
            }
            for(var j=0;j<angles.length;j++)arrow(angles[j],arrows.charAt(j));
            main.appendChild(row);
        }
        if(mode===-1)options(main,'guideMode','经典引导',['线性','亮度','轮廓']);
        options(main,'gwInvert','擦除顺序',['正向','反相']);
        if(mode===-1||mode===0||mode===1||mode===7||mode===9){
            compass();
            if(mode!==-1||p.guideMode===0)dial(main,'wipeAngle');
        }
        dial(main,'softness');
        if(mode===-1)return true;
        var section=main;
        if(mode===0) {
            section=group('通道权重',deep&&mask?'按比例混合。全部归零时按角度擦除。':'景深和主体需要丝滑模式的逐帧分析。');
            dial(section,'gwSimilar');dial(section,'gwLuma');dial(section,'gwEdges');dial(section,'gwColor');
            if(deep)dial(section,'gwDepth');if(mask)dial(section,'gwSubject');
            dial(section,'gwSlices');
        }
        if(mode===0||mode===2)options(section,'gwBright','明暗顺序',['暗部先行','亮部先行']);
        if(mode===0||mode===4) {
            section.appendChild(colorRow('gwTint','引导色','B'));dial(section,'gwRange');
        }
        if((mode===0||mode===5)&&deep)options(section,'gwNear','景深顺序',['远处先行','近处先行']);
        if((mode===0||mode===6)&&mask)options(section,'gwFirst','主体顺序',['背景先行','主体先行']);
        if(mode===0||mode===7)dial(section,'gwCount');
        section=group('渐变范围','起点与终点至少相隔 2%。');
        if(mode!==9)dial(section,'gwSmooth');
        dial(section,'gwOrganic');dial(section,'gwLow');dial(section,'gwHigh');
        return true;
    }
