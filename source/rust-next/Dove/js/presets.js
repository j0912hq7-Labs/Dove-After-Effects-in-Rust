/* 德芙 Dove 2.7.3 — styles and curves. A style pins its signature (what the eye should notice: map, movement, light,
   lens, curve); the analysis fills in the rest (colours, subject positions, duration, flow direction) when the
   transition is added. Until 2.7.2 the 衔接 styles only differed in their map weights and all shared the analysed
   movement and lens values, so they looked alike. Styles with `fx` are 叠加层: each click adds one
   more adjustment layer on top instead of replacing the transition. Styles with `roto` are Roto transitions:
   built around the subjects of two shots that overlap on the timeline (one click: render, find, build). */
(function (w) {
    'use strict';
    // Progress through the transition (time 0..1 → progress 0..1); any number of points.
    var curves = [
        {id:'gentle', name:'柔和', pts:[[0, 0], [0.25, 0.12], [0.75, 0.88], [1, 1]]},
        {id:'silk', name:'丝滑', pts:[[0, 0], [0.32, 0.07], [0.68, 0.93], [1, 1]]},
        {id:'easeIn', name:'渐入', pts:[[0, 0], [0.5, 0.2], [0.85, 0.65], [1, 1]]},
        {id:'easeOut', name:'渐出', pts:[[0, 0], [0.15, 0.35], [0.5, 0.8], [1, 1]]},
        {id:'pause', name:'停顿', pts:[[0, 0], [0.3, 0.4], [0.7, 0.6], [1, 1]]},
        {id:'linear', name:'匀速', pts:[[0, 0], [1, 1]]}
    ];
    var categories = [{id:'all', name:'全部'}, {id:'blend', name:'衔接'}, {id:'light', name:'光效'},
        {id:'texture', name:'质感'}, {id:'match', name:'匹配'}, {id:'roto', name:'Roto'}, {id:'stack', name:'叠加'}, {id:'effect', name:'特效'}];
    function cv(id) { for (var i = 0; i < curves.length; i++) if (curves[i].id === id) return curves[i].pts; return curves[0].pts; }
    function s(cat, id, name, params) {
        // The thumbnail, reset buttons and host receive the same explicit recipe.
        if (/^(flash|rgb|wriggle|liquid)$/.test(id)) {
            var clean = ['flow','wriggle','rgb','blur','lensCA','glow','bloom'];
            for (var i=0; i<clean.length; i++) if (typeof params[clean[i]] !== 'number') params[clean[i]] = 0;
        }
        return {id:id, name:name, cat:cat, params:params};
    }
    function f(type, name, params) { return {id:'fx-' + type, name:name, cat:'stack', fx:type, params:params}; }
    function r(style, name) { return {id:'roto-' + style, name:name, cat:'roto', roto:true, params:{style:style}}; }
    // 3.3 S5: a card of the adapter (jsx/adapter33.jsx: the 3.x continuous writers on the live engine's pictures) — a live card whose
    // instance carries one more comp; `adapter` names the writer's type (the host attaches it after live.build); status marks the
    // experimental / prototype ones
    function a(type, name, params, status) { return {id:type, name:name, cat:'effect', adapter:type, status:status || '', params:params}; }
    var presets = [
        s('blend', 'smart', '智能衔接', {mapSubject:40}),
        // 衔接: each one a different map AND a different movement / light / lens / curve
        // 相似先融 is the clean one: similarity alone decides the order, a very soft, smooth front and no texture, lens or light at all (2.7.4; it used to differ from 智能衔接 only in degree)
        s('blend', 'similar', '相似先融', {mapSimilar:100, mapLuma:0, mapColor:0, mapEdges:0, softness:88, smooth:85, organic:0, flow:0, wriggle:0, rgb:0, blur:0, lensCA:0, bloom:0, edgeGlow:0, curve:cv('silk')}),
        s('blend', 'bright', '亮部先行', {reflection:0, keepMotion:0, inLight:65, outLight:0, levelsLow:20, levelsHigh:80, lightColor:[1,0.98,0.96,1], mapLuma:84, lumaBright:1, mapSimilar:16, mapColor:0, softness:24, smooth:36, organic:0, edgeGlow:20, edgeWidth:7, flow:0, wriggle:0, rgb:0, blur:0, lensCA:0, bloom:12, mapSubject:40, curve:cv('silk')}),
        s('blend', 'dark', '暗部先行', {mapLuma:70, lumaBright:0, mapSimilar:30, mapColor:0, softness:32, smooth:28, organic:40, flow:10, wriggle:14, rgb:10, blur:28, bloom:0, mapSubject:40, curve:cv('easeOut')}),
        s('blend', 'color', '颜色先行', {mapColor:70, mapSimilar:30, mapLuma:0, colorRange:36, softness:50, smooth:40, organic:30, rgb:34, flow:22, wriggle:10, bloom:30, lensCA:24, mapSubject:40, curve:cv('gentle')}),
        s('blend', 'edges', '轮廓先行', {mapEdges:60, mapSimilar:40, mapLuma:0, mapColor:0, smooth:25, softness:22, organic:15, wriggle:42, flow:16, rgb:14, edgeGlow:30, edgeWidth:6, mapSubject:40, curve:cv('linear')}),
        s('blend', 'mist', '雾化渐显', {smooth:90, softness:80, organic:20, blur:45, flow:45, flowSize:90, wriggle:0, rgb:0, lensCA:0, bloom:40, curve:cv('gentle')}),
        s('blend', 'ink', '墨染晕开', {organic:85, softness:40, mapSimilar:45, mapLuma:20, mapColor:0, smooth:22, wriggle:55, flow:38, flowSize:30, rgb:8, blur:10, curve:cv('easeOut')}),
        s('window', 'portal', '轮毂开窗', {reveal:1, winShape:0, winSize:24, winHold:40, winZoom:60, edgeGlow:35, flash:20}),
        s('window', 'slit', '横缝展开', {reveal:1, winShape:1, winSize:16, winHold:35, winZoom:40, flash:15}),
        s('window', 'pip', '画中画', {reveal:1, winShape:2, winSize:30, winHold:45, winZoom:25}),
        s('light', 'supercar', '超跑剪辑', {mapLuma:55, lumaBright:0, edgeGlow:35, flash:30, lensCA:35, bloom:30, flow:20, wriggle:12}),
        s('light', 'burn', '边缘发光', {edgeGlow:70, mapLuma:60, lumaBright:1, bloom:30}),
        s('light', 'flash', '闪白', {flash:55, bloom:30, highlightSafe:0, mapLuma:50, lumaBright:1}),
        s('light', 'leak', '漏光', {leak:70, flash:15, bloom:25, flow:30}),
        s('light', 'silhouette', '剪影先行', {silhouette:80, mapLuma:70, lumaBright:1, edgeGlow:25}),
        s('texture', 'liquid', '液态流动', {flow:70, flowSize:70, wriggle:30, rgb:10, blur:14}),
        s('texture', 'wriggle', '画面扭动', {wriggle:75, flow:20, organic:60, rgb:12}),
        s('texture', 'rgb', '色彩分离', {rgb:75, flow:20, wriggle:8, blur:0, lensCA:30}),
        s('texture', 'slices', '切片错位', {mapSlices:60, sliceShift:55, sliceCount:14, rgb:28}),
        s('texture', 'lens', '镜头质感', {lensCA:60, bloom:45, rgb:20}),
        s('texture', 'glow', '光感溶解', {glow:60, mapLuma:50, lumaBright:1, softness:65, blur:20}),
        s('match', 'match', '物体匹配', {match:85, blur:25}),
        s('match', 'matchleak', '匹配漏光', {match:80, leak:60, flash:10}),
        r(0, '主体先行'),
        r(1, '剪影穿越'),
        r(2, '主体留存'),
        r(3, '遮挡擦除'),
        f('flash', '+ 闪白', {amount:65}),
        f('leak', '+ 漏光', {amount:70}),
        f('glow', '+ 柔光', {amount:60}),
        f('slices', '+ 切片', {amount:75, shift:45}),
        f('blur', '+ 柔焦', {amount:60}),
        // 特效 (3.3 S5; 06 §S5's order: the six single-stream cards, the two pair cards, then the particle ones)
        a('timeslice', '时间切片', {count:8, frames:3, axis:0}),
        a('datamosh', '数据错帧', {count:8, frames:3, seed:7, rate:3, axis:0}),
        a('lumasplit', '亮度分裂', {distance:45, angle:0, threshold:50, softness:15}),
        a('pixelstretch', '像素拉伸', {centerX:50, centerY:50, axis:0, band:3, stretch:60}),
        a('whip', '快门甩镜', {shift:60, angle:0}),
        a('zoom', '指数穿越', {zoom:50}),
        a('cardflip', '卡片翻转', {turn:180}),
        a('gradientwipe', '渐变擦除', {guideMode:0, wipeAngle:0, softness:12}),
        a('cells', '细胞融合', {seed:7, radius:35}, 'prototype'),
        a('fracture', '碎裂飞散', {count:24, shift:35, seed:7}, 'experimental'),
        a('weather', '风化消散', {size:60, shift:35, angle:0, seed:7}, 'experimental')
    ];
    // 3.3 (deep): which engine makes a new card. live = the 2.8.5 live engine (two stills over the live picture, anchored
    // at the time indicator); stack = 叠加层; roto = the 2.8.5 Roto engine. `pair` cards blend two pictures and need a cut
    // inside the window; the rest work anywhere. (S6: the 3.x continuous-input writers and their native cards are gone.)
    var PAIR = {smart:1, similar:1, bright:1, dark:1, color:1, edges:1, portal:1, slit:1, pip:1, match:1, matchleak:1, cardflip:1, gradientwipe:1, cells:1};   // (S5: the adapter's pair cards)
    presets.forEach(function (preset) {
        if (preset.fx) preset.engine = 'stack';
        else if (preset.roto) preset.engine = 'roto';
        else preset.engine = 'live';
        if (PAIR[preset.id]) preset.pair = true;
    });
    // New-card presentation is separate from the catalogue used to read old instances.
    var libraryOrder = ['smart','similar','bright','dark','color','edges','mist','ink',
        'liquid','wriggle','rgb','slices','lens','glow','match','matchleak',
        'roto-0','roto-1','roto-2','roto-3',
        'supercar','burn','silhouette',
        'flash','leak','fx-flash','fx-leak','fx-slices','fx-glow','fx-blur',
        'timeslice','datamosh','lumasplit','pixelstretch','whip','zoom','cardflip','gradientwipe','cells','fracture','weather'];
    // Retired styles still own the defaults and edit controls of existing AE
    // layers. They must never be offered for a fresh application or preview.
    function available(id) { return !/^(portal|slit|pip)$/.test(id); }
    var libraryPresets = libraryOrder.map(function (id) {
        for (var i = 0; i < presets.length; i++) if (presets[i].id === id) return presets[i];
        throw new Error('Unknown library preset: ' + id);
    });
    // What the preview assumes the analysis produced for the two chocolate shots
    // (A: the bar, left of centre; B: the silk ribbons with a small heart on the right).
    var previewBase = {durationFrames:22, peak:50, reveal:0, mapSimilar:55, mapLuma:30, lumaBright:0, mapColor:30, colorRange:24, mapEdges:0,
        mapSlices:0, sliceCount:12, silhouette:0, organic:35, softness:55, smooth:45, levelsLow:0, levelsHigh:100,
        winShape:0, winX:44, winY:50, winSize:22, winHold:35, winZoom:45, edgeGlow:0, edgeWidth:12, flash:0, leak:0,
        flow:25, flowAngle:0, flowSize:55, wriggle:18, rgb:18, sliceShift:0, blur:12, lensCA:18, bloom:18, glow:0,
        match:0, matchAX:44, matchAY:50, matchBX:72, matchBY:60, matchScale:60,
        bridgeColor:[0.62, 0.38, 0.22, 1], lightColor:[1, 0.94, 0.86, 1], leakColor:[1, 0.55, 0.25, 1], curve:curves[0].pts};
    // ae69, same moving cut. Only the keys defining this look are switched. Keep manual timing.
    var bright = presets.filter(function (p) { return p.id === 'bright'; })[0];
    bright.classic = {mapLuma:70, lumaBright:1, mapSimilar:30, mapColor:0, softness:38, smooth:35, organic:30,
        edgeGlow:45, edgeWidth:10, flow:18, wriggle:10, rgb:12, blur:12, lensCA:15, bloom:28, curve:cv('easeIn')};
    function brightLook(current, classic, reflection, keepMotion) {
        var src = classic ? bright.classic : bright.params, dest = {}, k, same = JSON.stringify(current.curve);
        for (k in bright.classic) if (Object.prototype.hasOwnProperty.call(bright.classic, k) && k !== 'curve') dest[k] = src[k];
        if (same === JSON.stringify(bright.params.curve) || same === JSON.stringify(bright.classic.curve))
            dest.curve = src.curve.map(function (point) { return point.slice(); });
        if (reflection || typeof current.reflection === 'number') dest.reflection = reflection ? 1 : 0;
        if (keepMotion || typeof current.keepMotion === 'number') dest.keepMotion = reflection && keepMotion ? 1 : 0;
        if (reflection) {
            dest.mapLuma = 100; dest.mapSimilar = 0;
            dest.edgeGlow = 28; dest.edgeWidth = 9; dest.bloom = 15;
            dest.inLight = 65; dest.outLight = 0;
            if (keepMotion) {
                dest.inLight = 20; dest.edgeGlow = 25; dest.edgeWidth = 25; dest.bloom = 0;
            }
        }
        return dest;
    }
    function flashLook(safe) {
        return safe ? {highlightSafe:1, flash:90, bloom:0} : {highlightSafe:0, flash:55, bloom:30};
    }
    w.DovePresets = {available:available, flashLook:flashLook, brightLook:brightLook, curves:curves, categories:categories, presets:presets, libraryPresets:libraryPresets, previewBase:previewBase,
        find:function (id) { for (var i = 0; i < presets.length; i++) if (presets[i].id === id) return presets[i]; return null; },
        curve:function (id) { for (var i = 0; i < curves.length; i++) if (curves[i].id === id) return curves[i].pts; return curves[0].pts; }};
})(window);
