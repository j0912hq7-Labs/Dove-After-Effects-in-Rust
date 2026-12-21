/* \u5fb7\u8299 Dove 2.4 bootstrap. CEP passes the real extension path (may contain spaces or CJK).
   Every packaged file is checked against the release table before any of it runs. */
(function (G) {
    var TABLE = 'CSXS/manifest.xml=e308b43b;camera.html=d789db6c;css/atelier.css=694320d8;css/audio-near.css=7be0840b;css/dove.css=bd43bdde;css/keyframe-actions.css=449a2afc;css/motion.css=317574ff;css/studio.css=0945366e;img/dove-mark.svg=7d5e0228;img/dove-scene.svg=94266ccc;img/dove-script.svg=4e8a2ea0;img/dove-subject.svg=624db9f0;img/studio/anamorphic-halation.png=c4d610ee;img/studio/bokeh-rack.png=f57523e6;img/studio/breathe.png=ebc79ff4;img/studio/bright.png=9fb2a0d0;img/studio/burn.png=3ba67129;img/studio/cardflip.png=8ca9d451;img/studio/cells.png=f3e09ef9;img/studio/color.png=041ea868;img/studio/crystal-facet.png=9722bab8;img/studio/dark.png=e7c906c2;img/studio/datamosh.png=f459b930;img/studio/depth-parallax-dive.png=e4b4f2c5;img/studio/dollyZoom.png=f7556a08;img/studio/dove-silk-glide.png=f99b20a7;img/studio/dove-silk-ribbon.png=f3af1abf;img/studio/edges.png=7a5b938a;img/studio/elastic-chocolate-snap.png=cd89cd1b;img/studio/elastic-slide.png=56bd18ab;img/studio/flash.png=a281c32e;img/studio/fracture.png=f071c58c;img/studio/fx-bitcrush_poster.png=40c09ba8;img/studio/fx-blur.png=8761996e;img/studio/fx-chroma_feedback.png=b3c65ce5;img/studio/fx-crt_phosphor_burn.png=8ad5cf9b;img/studio/fx-cyber_shatter_glitch.png=89c4cbc5;img/studio/fx-flash.png=a27df4a5;img/studio/fx-gl-arcade-8bit.png=69dc20a7;img/studio/fx-gl-cocoa-corrupt.png=c83e116f;img/studio/fx-gl-crt-phosphor.png=5c51df25;img/studio/fx-gl-cyber-tear.png=f0ce56b1;img/studio/fx-gl-datamosh-gpu.png=de0d44ad;img/studio/fx-gl-micro-jitter.png=93ae6db1;img/studio/fx-gl-negative-pulse.png=241620e3;img/studio/fx-gl-pixel-corrupt.png=c5f3c585;img/studio/fx-gl-prism-glitch.png=0d09ae30;img/studio/fx-gl-signal-drop.png=1b210459;img/studio/fx-gl-strobe-flash.png=13e09dc6;img/studio/fx-gl-vhs-tracking.png=713f25e1;img/studio/fx-glow.png=da464473;img/studio/fx-interlace_comb.png=5e516ea6;img/studio/fx-jpeg_dct_melt.png=0baf1008;img/studio/fx-leak.png=4aa7de60;img/studio/fx-motion_datamosh.png=e8497b7c;img/studio/fx-ov-anamorphic-sweep.png=415be57d;img/studio/fx-ov-cocoa-gold-bokeh.png=66eb3b1a;img/studio/fx-ov-film-halftone.png=32d204d4;img/studio/fx-ov-flash-pulse.png=f8cee27c;img/studio/fx-ov-prism-leak.png=1250f155;img/studio/fx-ov-slice-band.png=89f57132;img/studio/fx-ov-soft-focus.png=ee7847cc;img/studio/fx-ov-velvet-vignette.png=9569b2b0;img/studio/fx-pixel_sort_drip.png=d8e866bd;img/studio/fx-rgb_prism_tear.png=85521b24;img/studio/fx-scan_slice_snap.png=baf8e6c2;img/studio/fx-signal_loss_static.png=4cda9535;img/studio/fx-slices.png=d07d538e;img/studio/fx-vhs_tape_drop.png=760c842c;img/studio/glow.png=3853a322;img/studio/golden-caramel-flare.png=ebc1fafe;img/studio/gradientwipe.png=eb8384b8;img/studio/handheld.png=dcd4052f;img/studio/impact.png=d7e1adc9;img/studio/ink.png=5dde68d8;img/studio/leak.png=bc57efcb;img/studio/lens.png=786b8577;img/studio/liquid-glass.png=95f278d5;img/studio/liquid.png=899fc2a5;img/studio/louver-shutter.png=27e08571;img/studio/lumasplit.png=c7daa52a;img/studio/match.png=97cc1115;img/studio/matchleak.png=0355b14e;img/studio/meltflow-blur.png=248d3600;img/studio/mist.png=59fb09bd;img/studio/molten-cocoa-pour.png=1dd14cfc;img/studio/optics-fisheye.png=3acaaaa6;img/studio/orbitL.png=d379be7c;img/studio/orbitR.png=f56f4b40;img/studio/panL.png=ae47a861;img/studio/panR.png=8b8a5014;img/studio/paper-fold-3d.png=7781fd68;img/studio/pixel-sort-melt.png=2b1e1163;img/studio/pixelstretch.png=d33ec174;img/studio/pull.png=97464f87;img/studio/push.png=6383bcf2;img/studio/quadtree-mosaic.png=1bb30da1;img/studio/rgb.png=22535947;img/studio/ripple-wave.png=25e9b95a;img/studio/riseDown.png=c98cb466;img/studio/riseUp.png=86fd8e7e;img/studio/rotatePush.png=eaa34a5f;img/studio/roto-0.png=61c4ce65;img/studio/roto-1.png=f75580b1;img/studio/roto-2.png=5b41f7c8;img/studio/roto-3.png=1bc49087;img/studio/roto-bg-blur.png=fe8c5697;img/studio/roto-clone-echo.png=4826043a;img/studio/roto-cutout.png=11292ef8;img/studio/roto-glass-cloak.png=f50501a1;img/studio/roto-glow-edge.png=c092c15b;img/studio/shutter-drag.png=cf334ded;img/studio/silhouette.png=5835efc7;img/studio/similar.png=5dafb3d0;img/studio/slices.png=2f42db32;img/studio/smart.png=067c9f13;img/studio/spin-vortex.png=c6517d49;img/studio/supercar.png=e70072c8;img/studio/superzoom-dive.png=f9579ff7;img/studio/timeslice.png=0af290e9;img/studio/voronoi-shatter.png=59701d52;img/studio/weather.png=a8ff4601;img/studio/whip-pan-l.png=69f5a438;img/studio/whip-tilt-d.png=1e711ffa;img/studio/whip-tilt-u.png=4bf75204;img/studio/whip.png=c9f111e3;img/studio/whipL.png=d13dd401;img/studio/whipR.png=865e4745;img/studio/wriggle.png=6012ce82;img/studio/zoom-pull.png=723a1ce0;img/studio/zoom.png=cd2c1710;img/studio/zoomIn.png=76f2d172;img/studio/zoomOut.png=118fd8a7;index.html=52a173ed;js/audio-analysis.js=87629421;js/audio-hints.js=234f35fd;js/audio-runner.js=889cda4b;js/audio-ui.js=ef774f00;js/audio-worker.js=a35d77d1;js/bridge.js=c935cf60;js/cam-math.js=12e437ba;js/cam-subject.js=0621af12;js/camera-panel.js=150eb6e9;js/camera-presets.js=800736ed;js/camera-preview.js=3e58cfd8;js/card-previews.js=91c34fdd;js/card-reader.cjs=8becf1c7;js/cep-env.js=82629fae;js/coverage.cjs=44acccca;js/curve-model.js=cc2d09f5;js/curve-view.js=f3926c7c;js/demo-host.js=b2682bd1;js/depth-onnx.js=a4d8eb4a;js/embedded.js=09c48bf8;js/envelope-math.js=a0532d07;js/finish51.js=9a8075d0;js/flash-monitor.js=1dbd56bb;js/frame-view.js=8b32d39e;js/generate.js=cf35a320;js/heritage.js=c24bbde3;js/kernel.js=92ad3a73;js/keyframe-actions.js=ba774c67;js/keyframe-panel.js=1b6a4f44;js/machine-mac.js=a4b84a21;js/memory-watch.js=1884a906;js/monitor-pipe.cjs=86b65f17;js/monitor-wasm.cjs=0edb86bd;js/motion-ui.js=4917109f;js/native-memory.js=d1c58e09;js/overlay-50.js=b53d3b88;js/panel.js=e6a64c53;js/param-edit.js=3c70d9c5;js/particle-layout32.js=a1a34263;js/peak-time.js=aff95ae4;js/png.js=bba39e37;js/presets.js=983a780d;js/preview.js=a62c1dfe;js/real-proof.js=66f139b7;js/roto-fields.js=112c7602;js/roto-runner.js=c9743ca3;js/roto-seg-onnx.js=6be98e13;js/roto-win.js=cd6ea2b1;js/rust-client.cjs=f4f5356e;js/rust-dispatch.js=e1e33b42;js/rust-kernel.cjs=a60ab90a;js/rust-worker.cjs=4a844dd3;js/shake-ball.js=fda96807;js/shake-env-view.js=7b7528d2;js/shake-math.js=8f7082d0;js/shell.js=1fce755c;js/smooth33.js=9435081a;js/stills.js=bd51680b;js/studio-input.js=de03c5dd;js/studio-proof.js=ca52a2a8;js/studio.js=2fff343c;js/subject-fields32.js=6e262835;js/subject-temporal32-worker.js=4aadbd4d;js/subject-temporal32.js=67a133c8;js/timing-plan.js=05353682;js/ui.js=6929412f;js/vision-client.cjs=391f48b3;js/vision-engine.cjs=918cb01f;js/vision-worker.cjs=d6568318;jsx/adapter33.jsx=cd17d25f;jsx/audio.jsx=dae59231;jsx/bridge.jsx=ee9c5822;jsx/camera.jsx=a652d049;jsx/capture.jsx=ad275e3a;jsx/cuts.jsx=18e278a3;jsx/finish51.jsx=95646caa;jsx/heritage.jsx=edcf208a;jsx/host.jsx=2bd6ca8f;jsx/keyframes.jsx=3ce259aa;jsx/live.jsx=f937fa4f;jsx/native-extra33.jsx=1d9bc554;jsx/native-particles.jsx=ddc769bc;jsx/native-style32.jsx=4aae6f2f;jsx/roto.jsx=68071a32;jsx/rust-clock.jsx=dc0c8052;jsx/rust-host.jsx=bab79a57;jsx/stack.jsx=72756ede;jsx/vendor/json2.js=5f45f0dd;wasm/audio-hints.wasm=d3dd345f;wasm/audio.wasm=5840c5c8;wasm/engine.wasm=9e87b404;wasm/vision.wasm=b720926e';
    function quote(s) {
        return '"' + String(s).replace(/[\\"\u0000-\u001f\u2028\u2029]/g, function (c) {
            var h = c.charCodeAt(0).toString(16); return '\\u' + ('0000' + h).slice(-4);
        }) + '"';
    }
    function fnv(s) { var h = 0x811c9dc5, i; for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i) & 255; h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0; } return h >>> 0; }
    // Windows paths use backslashes; a mixed C:\\x/y path is not guaranteed to resolve.
    var SEP = $.os.indexOf('Windows') >= 0 ? '\\' : '/';
    function child(root, relative) { return new File(root.fsName + SEP + relative.split('/').join(SEP)); }
    function bytes(f) { f.encoding = 'BINARY'; if (!f.open('r')) throw Error('\u65e0\u6cd5\u8bfb\u53d6\uff1a' + f.name); var s = f.read(); f.close(); return s; }
    function verify(root) {
        var rows = TABLE.split(';'), i, parts, f, h;
        if (!TABLE) return;
        for (i = 0; i < rows.length; i++) {
            if (!rows[i]) continue;
            parts = rows[i].split('=');
            // A corrupt poster must not take down editing. The sealed reader
            // checks the bytes against the sealed catalog SHA before display.
            if (/^img\/studio\/[A-Za-z0-9][A-Za-z0-9_-]{0,63}\.png$/.test(parts[0])) continue;
            f = child(root, parts[0]);
            if (!f.exists) throw Error('\u7f3a\u5c11\u6587\u4ef6\uff1a' + parts[0]);
            h = fnv(bytes(f)).toString(16);
            while (h.length < 8) h = '0' + h;
            if (h !== parts[1]) throw Error('\u5fb7\u8299\u6587\u4ef6\u5df2\u88ab\u4fee\u6539\uff0c\u8bf7\u91cd\u65b0\u5b89\u88c5\u3002');
        }
    }
    // 2.8.3: every Dove build keeps its engine in its own registry, $.global.__DoveBuilds[BUILD]. AE runs ONE ExtendScript
    // engine for all panels: another Dove (Codex's verification copy, an older install) registering the same globals took
    // over the engine, and this panel's requests reached its code ("Unknown Dove operation: prepare", layers that could not
    // be adjusted). The modules register into the registry while __DoveBoot points at it during the loads.
    var BUILD = 'com.local.dove.rust/3.4.0', builds = G.__DoveBuilds || (G.__DoveBuilds = {}), g = builds[BUILD] || (builds[BUILD] = {});
    g.DoveBuild = BUILD;
    g.DoveCEPBootstrap = {build:BUILD, start:function (encodedRoot) {
        // The registry object is captured by the old dispatcher. Preserve its identity and
        // keep the last good module set and receipts if ANY module fails to register.
        var loading = '', snapshot = null, own = Object.prototype.hasOwnProperty, k;
        try {
            if (typeof encodedRoot !== 'string' || encodedRoot.length > 10000) throw Error('\u6269\u5c55\u8def\u5f84\u65e0\u6548\u3002');
            var root = new Folder(decodeURIComponent(encodedRoot));
            if (!root.exists) throw Error('\u627e\u4e0d\u5230\u5fb7\u8299\u6269\u5c55\u76ee\u5f55\u3002');
            verify(root);
            snapshot = {};
            for (k in g) if (own.call(g, k)) snapshot[k] = g[k];
            g.DoveExtensionRoot = root.fsName;
            // 2.8.5: what this engine is made of (the integrity table covers every runtime file but this one): the panel shows it
            // and the acceptance compares it with the package's
            var ch = fnv(TABLE).toString(16); while (ch.length < 8) ch = '0' + ch; g.DoveContent = ch;
            function load(relative, slot) {
                var f = child(root, relative), previous = g[slot];
                if (!f.exists) throw Error('\u7f3a\u5c11\u6587\u4ef6\uff1a' + relative);
                loading = relative;
                $.evalFile(f);
                // A previous export cannot prove that evalFile installed a new one.
                if (!g[slot] || g[slot] === previous) throw Error('\u6a21\u5757\u6ca1\u6709\u5b8c\u6210\u6ce8\u518c\uff0c\u8bf7\u91cd\u65b0\u8fde\u63a5\u3002');
                if (slot === 'DoveCEP21' && (g[slot].build !== BUILD || typeof g[slot].dispatch !== 'function'))
                    throw Error('\u547d\u4ee4\u5165\u53e3\u4e0e\u5f53\u524d\u7248\u672c\u4e0d\u4e00\u81f4\uff0c\u8bf7\u91cd\u65b0\u8fde\u63a5\u3002');
                loading = '';
            }
            var before = G.__DoveBoot;
            G.__DoveBoot = g;
            try {
            load('jsx/vendor/json2.js', 'DoveJSON');
            if (!g.DoveJSON || g.DoveJSON.parse('{"ok":1}').ok !== 1) throw Error('JSON \u521d\u59cb\u5316\u5931\u8d25\u3002');
            load('jsx/cuts.jsx', 'DoveCuts');
            load('js/curve-model.js', 'DoveCurve');
            load('jsx/capture.jsx', 'DoveCapture');
            load('jsx/bridge.jsx', 'DoveBridge');
            load('jsx/finish51.jsx', 'DoveFinish51');
            load('js/heritage.js', 'DoveHeritage');
            load('jsx/heritage.jsx', 'DoveHeritageWriter');
            load('jsx/stack.jsx', 'DoveStack');
            load('jsx/rust-clock.jsx', 'DoveClock');
            if(g.DoveClock.version!==1 || typeof g.DoveClock.bind!=='function' || typeof g.DoveClock.accept!=='function')throw Error('时间表达式组件不完整。');
            load('jsx/live.jsx', 'DoveLive');
            load('jsx/roto.jsx', 'DoveRoto');
            load('js/cam-math.js', 'DoveCamMath');
            load('js/shake-math.js', 'DoveShake');
            load('js/peak-time.js', 'DovePeakTime');
            load('jsx/audio.jsx', 'DoveAudio');
            load('jsx/camera.jsx', 'DoveCamera');
            load('jsx/keyframes.jsx', 'DoveKeyframes');
            load('js/envelope-math.js', 'DoveEnvelope');
            load('js/particle-layout32.js', 'DoveParticleLayout32');
            load('jsx/native-extra33.jsx', 'DoveNativeExtra33');
            load('jsx/native-style32.jsx', 'DoveNativeStyle32');
            load('jsx/native-particles.jsx', 'DoveNativeParticles');
            load('jsx/adapter33.jsx', 'DoveAdapter');
            load('jsx/rust-host.jsx', 'DoveRustHost');
            load('jsx/host.jsx', 'DoveCEP21');
            } finally { G.__DoveBoot = before; }
            return '{"ok":true,"data":{"version":"3.4.0","build":"' + BUILD + '","content":"' + g.DoveContent + '"}}';
        } catch (e) {
            if (snapshot) {
                for (k in g) if (own.call(g, k) && !own.call(snapshot, k)) delete g[k];
                for (k in snapshot) if (own.call(snapshot, k)) g[k] = snapshot[k];
            }
            return '{"ok":false,"error":' + quote('\u5fb7\u8299\u8fde\u63a5\u5931\u8d25\uff1a' + (loading ? '[' + loading + ':' + (e.line || '?') + '] ' : '') + (e.message || String(e))) + '}';
        }
    }};
})($.global);
