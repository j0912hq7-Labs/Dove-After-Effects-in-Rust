// Controls for the five original independent overlays. Reading a layer or
// opening its group does not create, activate, or reset the optional profile.
(function (g) {
    'use strict';
    var names = {flash:1, leak:1, glow:1, slices:1, blur:1};
    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function enable(t, p, selected) {
        if (!own(names,t) || selected === (p.response50 || 0) || (selected !== 0 && selected !== 1)) return false;
        p.response50 = selected;
        // Each profile remembers its last settings. Duration, peak and hold
        // stay on the same layer and therefore have one common time axis.
        function initial(k, v) { if (!own(p,k)) p[k] = v; }
        if (selected) {
            initial('intensity50', p.amount === 0 ? 0 : 100);
            if (t === 'flash') initial('tint50', [1,0.96,0.9,1]);
            if (t === 'leak') { initial('angle50',-20); initial('tint50',[1,0.56,0.22,1]); }
            if (t === 'slices') { initial('count50',9); initial('seed50',7); }
            if (t === 'blur') { initial('blur50',100); initial('style50',0); }
        }
        return true;
    }
    function controls(t, main, p, slider, colorRow, changed, render, seg, defOf) {
        if (!own(names,t) || !defOf || !defOf('intensity50')) return false;
        var active = p.response50 === 1;
        var selector = seg([[0,'当前调节'],[1,'5.0 曲线']], active ? 1 : 0, function (selected) {
            if (enable(t,p,selected)) { changed(true,'response50'); render(); }
        });
        selector.setAttribute('role','group');
        selector.setAttribute('aria-label','使用哪一版叠加响应');
        selector.setAttribute('data-overlay-mode',t);
        selector.title = '两版分别记住参数，共用时长、峰值和持续时间';
        main.appendChild(selector);
        if (!active) return false;
        main.appendChild(slider('intensity50'));
        if (t === 'flash') main.appendChild(colorRow('tint50','闪光颜色'));
        if (t === 'leak') {
            main.appendChild(slider('angle50'));
            main.appendChild(colorRow('tint50','漏光颜色'));
        }
        if (t === 'slices') {
            main.appendChild(slider('count50'));
            main.appendChild(slider('seed50'));
        }
        if (t === 'blur') {
            main.appendChild(slider('blur50'));
            main.appendChild(seg([[0,'柔焦'],[1,'横向'],[2,'纵向']],p.style50,function (v) {
                if (v !== p.style50) { p.style50 = v; changed(true,'style50'); render(); }
            }));
        }
        return true;
    }
    // The local colour-card preview has 0..100 dials. Fit the extended
    // intensity domain here only. AE receives the unscaled values.
    function preview(t,p,q) {
        if (!own(names,t) || p.response50 !== 1) return;
        var strength = Math.min(100, Math.max(0,p.intensity50/2));
        if (t === 'flash') { q.flash = strength; q.lightColor = p.tint50.slice(); }
        if (t === 'leak') { q.leak = strength; q.leakColor = p.tint50.slice(); q.direction = p.angle50; }
        if (t === 'glow') q.bloom = strength;
        if (t === 'slices') { q.sliceShift = strength; q.sliceCount = p.count50; }
        if (t === 'blur') q.blur = strength * p.blur50 / 300;
    }
    g.DoveOverlay50 = {controls:controls,preview:preview,enable:enable};
})(typeof window !== 'undefined' ? window : this);

