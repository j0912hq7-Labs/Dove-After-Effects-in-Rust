/* 德芙 Dove — the Windows Roto engine's entry point. Runs in the bundled Node (bin/win/node/node.exe), outside
   AE's panel: subject masks with the ONNX model, then the fields and motion analysis. One JSON object per line
   on stdout, like the Mac helper; the last line carries done:true, or error:… with a non-zero exit code.
     node roto-win.js analyze --in 画面文件夹 --out 输出文件夹 --count 帧数 --ort onnxruntime目录 --model 模型文件 [--version v]
     node roto-win.js version */
'use strict';
var fs = require('fs'), path = require('path'), VERSION = '3.4.0';

function emit(o) { process.stdout.write(JSON.stringify(o) + '\n'); }
function arg(name, def) { var i = process.argv.indexOf(name); return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : def; }
function fail(msg, code) {
    var r = {error:msg};
    if (typeof code === 'string' && /^ROTO_PICK_/.test(code)) r.code = code;
    emit(r); process.exit(1);
}
function pick(side, sides) {
    var key = '--pick-' + side, i = process.argv.indexOf(key);
    if (i < 0) return null;
    var s = (process.argv[i+1] || '').split(','), p = s.map(Number);
    if (i !== process.argv.lastIndexOf(key) || sides.indexOf(side) < 0 ||
        s.length !== 2 || !s.every(function(v){ return v.trim().length > 0; }) ||
        !p.every(function(v){ return Number.isFinite(v) && v >= 0 && v <= 1; }))
        fail('所选位置不在画面内，请点主体内部。', 'ROTO_PICK_COORDINATE');
    return p;
}

async function main() {
    var cmd = process.argv[2];
    if (cmd === 'version') { emit({version:VERSION, node:process.version, platform:process.platform, arch:process.arch}); return; }
    if (cmd !== 'analyze' && cmd !== 'segment' && cmd !== 'depth') fail('用法：roto-win.js analyze|segment|depth --in 画面文件夹 --out 输出文件夹 --count 帧数 --ort onnxruntime目录 --model 模型文件');
    var inDir = arg('--in'), outDir = arg('--out'), count = parseInt(arg('--count'), 10), ortDir = arg('--ort'), model = arg('--model'), version = arg('--version', VERSION);
    var sides = arg('--sides', 'ab'), wantFields = arg('--fields', '1') !== '0', wantSubject = arg('--subject', '0') === '1';
    if (!inDir || !outDir || !(count > 0) || !ortDir || !model) fail('参数不全：需要 --in --out --count --ort --model');
    if (!fs.existsSync(inDir)) fail('找不到画面文件夹：' + inDir);
    if (!fs.existsSync(model)) fail('找不到抠图模型：' + model);
    if (!fs.existsSync(ortDir)) fail('找不到 onnxruntime：' + ortDir);
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, {recursive:true});
    var progress = function (stage, done, total) { emit({stage:stage, done:done, total:total}); }, t0 = Date.now();
    if (cmd === 'depth') {
        var sp = arg('--subject', ''), center = sp ? sp.split(',').map(Number) : null;
        var dinfo = await require('./depth-onnx.js').run({cpu:arg('--backend','auto')==='cpu', ortDir:ortDir, modelPath:model, inDir:inDir, outDir:outDir, count:count, sides:sides, subject:center && center.length === 2 ? {center:center} : null, version:version, progress:progress});
        emit({done:true, depth:true, backend:dinfo.backend, ms:Date.now() - t0}); return;
    }
    var picks = {a:pick('a',sides), b:pick('b',sides)};
    var seg = require('./roto-seg-onnx.js'), info = await seg.run({cpu:arg('--backend','auto')==='cpu', ortDir:ortDir, modelPath:model, inDir:inDir, outDir:outDir, count:count, version:version, sides:sides, picks:picks, progress:progress});
    var subject = null;
    if (wantSubject) { progress('subject', 0, 1); subject = require('./cam-subject.js').run({outDir:outDir, count:count, backend:info.backend}); progress('subject', 1, 1); }
    if (cmd === 'segment' || !wantFields) { emit({done:true, segment:true, fields:false, subject:!!subject, backend:info.backend, ms:Date.now() - t0}); return; }
    var rf = require('./roto-fields.js'), fi = rf.run({inDir:inDir, outDir:outDir, count:count, seg:info, backend:info.backend, version:version, progress:progress});
    emit({done:true, segment:true, fields:true, backend:info.backend, ms:Date.now() - t0, motion:!!(fi && fi.motion)});
}

main().catch(function (e) { fail(e && e.message ? e.message : String(e), e && e.code); });
