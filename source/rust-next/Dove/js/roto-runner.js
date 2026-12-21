/* 德芙 Dove — runs the Roto engine outside the page, from the panel's Node (window.cep_node.require):
   the Vision helper on the Mac (then the fields here), the bundled Node with the ONNX model on Windows
   (segmentation and fields in that process). Progress comes as one JSON object per line. Masks, fields and
   info.json land in the job's folder; a log file sits beside the job folders for when something goes wrong. */
(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('fs'), require('path'), require('child_process'), require('os'), require('./png.js'));
})(function (fs, path, cp, os, PNG) {
  'use strict';
  var LOG = '日志.txt', LOG_MAX = 1024 * 1024, LOG_KEEP = 256 * 1024, QUIET_MS = 300000;

  function pad(i) { var s = String(i); while (s.length < 4) s = '0' + s; return s; }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function stamp() { var d = new Date(); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()); }

  // ---------- log: one file beside the job folders, trimmed once it passes 1 MB ----------
  function logDir(job) { return job && job.dir ? path.dirname(job.dir) : path.join(os.homedir(), 'Documents', '德芙 Roto'); }
  function log(job, text) {
    try {
      var dir = logDir(job), file = path.join(dir, LOG);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, {recursive:true});
      try { if (fs.statSync(file).size > LOG_MAX) { var b = fs.readFileSync(file); fs.writeFileSync(file, b.slice(b.length - LOG_KEEP)); } } catch (ignore) {}
      fs.appendFileSync(file, '[' + stamp() + '] ' + (job && job.job ? job.job + ' · ' : '') + text + '\n');
      return file;
    } catch (e) { return null; }
  }

  // ---------- AE writes the frames in the background: wait until every PNG is complete ----------
  function complete(file) { try { return PNG.complete(fs.readFileSync(file)); } catch (e) { return false; } }
  function awaitFrames(inDir, count, timeoutMs, sidesText, onProgress) {
    return new Promise(function (resolve) {
      var t0 = Date.now(), sides = (typeof sidesText === 'string' && sidesText ? sidesText : 'ab').split(''), k = 0, i = 0;
      (function tick() {
        while (k < sides.length) {
          if (complete(path.join(inDir, sides[k] + '_' + pad(i) + '.png'))) {
            i++; if (onProgress) onProgress({stage:'frames', done:k * count + i, total:sides.length * count});
            if (i >= count) { k++; i = 0; }
            continue;
          }
          if (Date.now() - t0 > timeoutMs) { resolve(false); return; }
          setTimeout(tick, 150); return;
        }
        resolve(true);
      })();
    });
  }

  // ---------- a child process that reports in JSON lines; killed when it goes quiet for too long ----------
  // 2.8.5 (F09, Codex's review): one model process at a time for the whole panel (Roto, 运镜 and 转场 depth all come here;
  // each loads a model of its own). A caller waits its turn; o.stopped() true when its turn comes means it is not started;
  // o.attach(stop) hands the caller the stop for its own process only (a stopped one fails with code CANCELLED).
  var gate = Promise.resolve(), busy = 0;
  function cancelled(what) { var e = new Error('已取消' + (what || '')); e.code = 'CANCELLED'; return e; }
  function runProcess(exe, args, o) {
    var queued = busy > 0, queueCancelled = false;
    busy++;
    var turn = gate.then(function () {
      if (queueCancelled || (o.stopped && o.stopped())) throw cancelled();
      return spawnOne(exe, args, o);
    });
    gate = turn.then(function () { busy--; }, function () { busy--; });
    if (!queued) return turn;
    // behind another model process (2.8.5 review): said as such, and a stop leaves the queue at once instead of when the
    // turn comes (the turn then finds stopped() and never starts the process)
    if (o.progress) { try { o.progress({stage:'queued'}); } catch (ignoreProgress) {} }
    return new Promise(function (resolve, reject) {
      if (o.attach) o.attach(function () { queueCancelled = true; reject(cancelled(o.what ? '（' + o.what + '没有开始）' : '')); });
      turn.then(resolve, reject);
    });
  }
  function spawnOne(exe, args, o) {
    return new Promise(function (resolve, reject) {
      var child, buf = '', last = null, err = '', timer = null, done = false, drainingError = null;
      function finish(e, v) { if (done) return; done = true; clearTimeout(timer); if (e) { e.stderr = err.slice(-4000); reject(e); } else resolve(v); }
      function arm() { clearTimeout(timer); if (drainingError) return; timer = setTimeout(function () { drainingError = new Error(o.what + '超过 ' + Math.round(QUIET_MS / 60000) + ' 分钟没有进展，已停止。'); try { child.kill(); } catch (ignore) {} if (!o.drainOnCancel) finish(drainingError); }, o.quietMs || QUIET_MS); }
      try { child = cp.spawn(exe, args, {windowsHide:true, cwd:o.cwd || undefined}); } catch (e) { reject(new Error('无法启动' + o.what + '：' + e.message)); return; }
      if (o.attach) o.attach(function () { if (done) return; drainingError = cancelled(o.what ? '（' + o.what + '已停止）' : ''); try { child.kill(); } catch (ignoreKill) {} if (!o.drainOnCancel) finish(drainingError); });
      arm();
      child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
      child.stdout.on('data', function (d) {
        buf += d; var lines = buf.split('\n'); buf = lines.pop();
        lines.forEach(function (line) { line = line.replace(/\r$/, ''); if (!line) return; try { var m = JSON.parse(line); last = m; arm(); if (o.progress) o.progress(m); } catch (ignore) {} });
      });
      child.stderr.on('data', function (d) { err += d; if (err.length > 20000) err = err.slice(-10000); });
      child.on('error', function (e) { var error=new Error(o.what + '进程错误：' + e.message);if(o.drainOnCancel){drainingError=drainingError||error;clearTimeout(timer);}else finish(error); });
      child.on('close', function (code) {
        if (drainingError) { finish(drainingError); return; }
        if (buf.trim()) { try { last = JSON.parse(buf.trim()); if (o.progress) o.progress(last); } catch (ignore) {} }
        if (code === 0 && last && !last.error) finish(null, {last:last, stderr:err});
        else { var failure = new Error((last && last.error) || (o.what + '没有完成（' + (code === null ? '被中断' : code) + '）')); if (last && last.code) failure.code = last.code; finish(failure); }
      });
    });
  }
  function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }

  function addPicks(args, o) {
    ['a','b'].forEach(function (side) {
      var pt = o.picks && o.picks[side];
      if (pt == null) return;
      if ((o.sides || 'ab').indexOf(side) < 0 || !Array.isArray(pt) || pt.length !== 2 ||
          !pt.every(function (n) { return Number.isFinite(n) && n >= 0 && n <= 1; }))
        throw Object.assign(Error('所选位置不在画面内，请点主体内部。'), {code:'ROTO_PICK_COORDINATE'});
      args.push('--pick-' + side,pt.join(','));
    });
  }
  function confirmPicks(o, seg, windows) {
    ['a','b'].forEach(function (side) {
      var pt = o.picks && o.picks[side];
      if (pt == null) return;
      var ref = side === 'a' ? 0 : o.job.frames - 1, q = seg && seg[side], receipt = q && q.selection;
      var mask = path.join(o.job.outDir, side + 'mask_' + pad(ref) + '.png');
      if (windows && (!receipt || receipt.reference !== ref || receipt.frames !== o.job.frames ||
          !Array.isArray(receipt.point) || receipt.point[0] !== pt[0] || receipt.point[1] !== pt[1]))
        throw Object.assign(Error('主体选择回执与本次点选不符，已保留原遮罩。'), {code:'ROTO_PICK_RECEIPT'});
      if ((q && q.found === false) || !require('./roto-fields.js').picked(mask,pt))
        throw Object.assign(Error('选中位置没有可靠主体，请点主体内部。已保留原遮罩。'), {code:'ROTO_PICK_MISS'});
    });
  }

  function guardVision(o) {
    // Apple Vision has already selected a mask. A different identity cannot
    // be reconstructed here. Reject obvious discontinuities before binding.
    var sides = o.sides || 'ab', count = o.job.frames, dir = o.job.outDir;
    var sideIndex = 0, offset = 0, previous = null, gap = 0, W = 0, H = 0;
    function reject(code, message) { throw Object.assign(Error(message), {code:code}); }
    function inspect(side, index, manual) {
      var file = path.join(dir, side + 'mask_' + pad(index) + '.png'), f = PNG.decode(fs.readFileSync(file));
      var w = f.width, h = f.height, n = w * h, cut = f.depth === 16 ? 32768 : 128;
      if ((W && (W !== w || H !== h)) || !w || !h || (f.depth !== 8 && f.depth !== 16) || f.data.length !== f.channels * n)
        reject('ROTO_PICK_RECEIPT', '主体遮罩尺寸或位深不一致，已保留原结果。');
      W = w; H = h;
      var mask = new Uint8Array(n), area = 0, sx = 0, sy = 0, both = 0, i;
      for (i = 0; i < n; i++) if (f.data[i * f.channels] >= cut) {
        mask[i] = 1; area++; sx += i % w; sy += Math.floor(i / w);
        if (previous && previous.mask[i]) both++;
      }
      if (area < Math.max(1, Math.ceil(n / 8000))) {
        if (manual) reject('ROTO_PICK_LOST', '选中主体中途消失，已保留原遮罩。');
        if (previous) gap++;
        return;
      }
      var x = sx / area, y = sy / area;
      if (previous) {
        var dx = x - previous.x, dy = y - previous.y;
        var dice = 2 * both / (area + previous.area);
        var reach = Math.max(3, Math.min(w, h) * 0.055, 0.70 * Math.sqrt(previous.area));
        if (gap > 2 || (dice < 0.18 && dx * dx + dy * dy > reach * reach))
          reject('ROTO_PICK_LOST', '相邻遮罩无法确认是同一主体，请重新点选或缩短过渡。已保留原结果。');
      }
      previous = {mask:mask, x:x, y:y, area:area}; gap = 0;
    }
    return new Promise(function (resolve, rejectPromise) {
      function chunk() {
        try {
          if (!/^(a|b|ab|ba)$/.test(sides) || !Number.isInteger(count) || count < 1)
            reject('ROTO_PICK_RECEIPT', '主体序列不存在，已保留原遮罩。');
          var begin = Date.now(), side, manual;
          do {
            if (o.stopped && o.stopped()) throw cancelled();
            side = sides[sideIndex]; manual = o.picks && o.picks[side] != null;
            inspect(side, side === 'b' && manual ? count - 1 - offset : offset, manual);
            if (++offset === count) { sideIndex++; previous = null; offset = 0; gap = 0; }
            if (sideIndex === sides.length) {
              if (o.stopped && o.stopped()) throw cancelled();
              resolve(); return;
            }
          } while (Date.now() - begin < 12);
          setTimeout(chunk, 0);
        } catch (error) { rejectPromise(error); }
      }
      chunk();
    });
  }

  // Mac: the Vision helper writes the masks and seg.json; the fields follow here, in this process.
  function mac(o, prog) {
    if (parseInt(os.release(), 10) < 23 && !o.exe) return Promise.reject(new Error('Roto 自动抠图需要 macOS 14 或更新版本。'));
    var exe = (o.exe && o.exe.helper) || path.join(o.root, 'bin', 'mac', 'PeiBaoFlowRoto');
    if (!fs.existsSync(exe)) return Promise.reject(new Error('缺少抠图程序，请重新安装德芙。'));
    var args = ['segment', '--in', o.job.inDir, '--out', o.job.outDir, '--count', String(o.job.frames), '--timeout', '240', '--sides', o.sides || 'ab'];
    addPicks(args,o);
    log(o.job, 'helper: ' + exe + ' ' + args.join(' '));
    return runProcess(exe, args, {what:'抠图程序', progress:prog, stopped:o.stopped, attach:o.attach, drainOnCancel:true}).then(function () {
      var seg; try { seg = readJson(path.join(o.job.outDir, 'seg.json')); } catch (e) { throw new Error('抠图结果不完整。'); }
      confirmPicks(o,seg,false);
      return guardVision(o).then(function () {
        var subject = o.subject ? subjectOf(o, seg, prog) : null;
        if (o.fields === false) return {seg:seg, info:null, subject:subject};
        return fields(o, seg, prog).then(function (info) { return {seg:seg, info:info, subject:subject}; });
      });
    });
  }
  function subjectOf(o, seg, prog) {
    prog({stage:'subject', done:0, total:1});
    var out = require('./cam-subject.js').run({outDir:o.job.outDir, count:o.job.frames, backend:(seg && seg.backend) || 'vision'});
    prog({stage:'subject', done:1, total:1});
    return out;
  }
  function fields(o, seg, prog) {
    return new Promise(function (resolve, reject) {
      setTimeout(function () {   // let the panel paint the stage first
        try {
          var rf = require('./roto-fields.js');
          resolve(rf.run({inDir:o.job.inDir, outDir:o.job.outDir, count:o.job.frames, seg:seg, backend:seg.backend || 'vision', version:o.version || '',
            progress:function (s, d, t) { prog({stage:s, done:d, total:t}); }}));
        } catch (e) { reject(new Error('生成过渡遮罩失败：' + e.message)); }
      }, 60);
    });
  }
  // Windows: the bundled Node runs js/roto-win.js, which does the masks and the fields.
  function win(o, prog) {
    var e = o.exe || {}, node = e.node || path.join(o.root, 'bin', 'win', 'node', 'node.exe'), script = path.join(o.root, 'js', 'roto-win.js');
    var ortDir = e.ortDir || path.join(o.root, 'bin', 'win', 'ort', 'node_modules', 'onnxruntime-node'), model = e.model || path.join(o.root, 'bin', 'win', 'model', 'isnet-general-use.onnx');
    var missing = [node, script, ortDir, model].filter(function (p) { return !fs.existsSync(p); });
    if (missing.length) return Promise.reject(new Error('缺少 Roto 运行组件（' + path.basename(missing[0]) + '），请重新安装 Windows 版德芙。'));
    var args = [script, 'analyze', '--in', o.job.inDir, '--out', o.job.outDir, '--count', String(o.job.frames), '--ort', ortDir, '--model', model, '--version', o.version || '',
      '--sides', o.sides || 'ab', '--fields', o.fields === false ? '0' : '1', '--subject', o.subject ? '1' : '0'];
    addPicks(args,o);
    if (o.cpu) args.push('--backend','cpu');
    log(o.job, 'engine: ' + node + ' ' + args.join(' '));
    return runProcess(node, args, {what:'抠图程序', progress:prog, cwd:path.dirname(node), stopped:o.stopped, attach:o.attach, drainOnCancel:true}).then(function (r) {
      var seg, info = null, subject = null;
      try {
        seg = readJson(path.join(o.job.outDir, 'seg.json'));
        if (o.fields !== false) info = readJson(path.join(o.job.outDir, 'info.json'));
        if (o.subject) subject = readJson(path.join(o.job.outDir, 'subject.json'));
      } catch (err) { throw new Error('抠图结果不完整。'); }
      confirmPicks(o,seg,true);
      if (r.stderr) log(o.job, 'engine stderr: ' + r.stderr.slice(-1500).replace(/\s+/g, ' '));
      return {seg:seg, info:info, subject:subject};
    });
  }

  // Relative depth of the frames (Depth Anything V2 small): the Mac helper with Core ML, the bundled Node with ONNX on Windows.
  // o: {root, job:{job, dir, inDir, outDir, frames}, sides, subject:{center}, version, progress, platform?, exe?}  →  depth.json
  function depth(o) {
    var platform = o.platform || process.platform, prog = o.progress || function () {}, subj = o.subject && o.subject.center ? o.subject.center.join(',') : null, args;
    if (platform === 'darwin') {
      if (parseInt(os.release(), 10) < 23 && !o.exe) return Promise.reject(new Error('深度图要 macOS 14 或更新版本（深度图引导和运镜的深度分层都用它）。'));
      var exe = (o.exe && o.exe.helper) || path.join(o.root, 'bin', 'mac', 'PeiBaoFlowRoto'), model = (o.exe && o.exe.mlmodel) || path.join(o.root, 'bin', 'mac', 'depth', 'DepthAnythingV2SmallF16.mlpackage');
      if (!fs.existsSync(exe) || !fs.existsSync(model)) return Promise.reject(new Error('缺少深度模型，请重新安装德芙。'));
      args = ['depth', '--in', o.job.inDir, '--out', o.job.outDir, '--count', String(o.job.frames), '--model', model, '--sides', o.sides || 'a', '--timeout', '600'];
      if (subj) args.push('--subject', subj);
      log(o.job, 'depth: ' + exe + ' ' + args.join(' '));
      return runProcess(exe, args, {what:'深度程序', progress:prog, stopped:o.stopped, attach:o.attach, drainOnCancel:true}).then(function () { try { return readJson(path.join(o.job.outDir, 'depth.json')); } catch (e) { throw new Error('深度结果不完整。'); } });
    }
    if (platform === 'win32') {
      var e2 = o.exe || {}, node = e2.node || path.join(o.root, 'bin', 'win', 'node', 'node.exe'), script = path.join(o.root, 'js', 'roto-win.js');
      var ortDir = e2.ortDir || path.join(o.root, 'bin', 'win', 'ort', 'node_modules', 'onnxruntime-node'), dm = e2.depthModel || path.join(o.root, 'bin', 'win', 'model', 'depth-anything-v2-small.onnx');
      var missing = [node, script, ortDir, dm].filter(function (p2) { return !fs.existsSync(p2); });
      if (missing.length) return Promise.reject(new Error('缺少深度模型组件（' + path.basename(missing[0]) + '），请重新安装 Windows 版德芙。'));
      args = [script, 'depth', '--in', o.job.inDir, '--out', o.job.outDir, '--count', String(o.job.frames), '--ort', ortDir, '--model', dm, '--sides', o.sides || 'a', '--version', o.version || ''];
      if (subj) args.push('--subject', subj);
      if (o.cpu) args.push('--backend','cpu');
      log(o.job, 'depth: ' + node + ' ' + args.join(' '));
      return runProcess(node, args, {what:'深度程序', progress:prog, cwd:path.dirname(node), stopped:o.stopped, attach:o.attach, drainOnCancel:true}).then(function () { try { return readJson(path.join(o.job.outDir, 'depth.json')); } catch (e3) { throw new Error('深度结果不完整。'); } });
    }
    return Promise.reject(new Error('这个系统还没有深度分层。'));
  }
  // (R3, 07 §7.2) what run() / depth() would need, found without starting a process, asked before any work is spent on it:
  // js/smooth33.js before its preparation loop (the window's frames are rendered anyway — they are the 丝滑 picture — and a refusal
  // becomes the build's note), the camera panel before camPrepare (before AE renders anything). o: {root, platform?, exe?, depth?};
  // throws the message the late path would give, returns true otherwise.
  function check(o) {
    var platform = o.platform || process.platform, e = o.exe || {}, missing;
    if (platform === 'darwin') {
      if (parseInt(os.release(), 10) < 23 && !o.exe) throw new Error(o.depth ? '深度图要 macOS 14 或更新版本（深度图引导和运镜的深度分层都用它）。' : 'Roto 自动抠图需要 macOS 14 或更新版本。');
      var helper = e.helper || path.join(o.root, 'bin', 'mac', 'PeiBaoFlowRoto');
      if (!fs.existsSync(helper)) throw new Error('缺少抠图程序，请重新安装德芙。');
      if (o.depth && !fs.existsSync(e.mlmodel || path.join(o.root, 'bin', 'mac', 'depth', 'DepthAnythingV2SmallF16.mlpackage'))) throw new Error('缺少深度模型，请重新安装德芙。');
      return true;
    }
    if (platform === 'win32') {
      var node = e.node || path.join(o.root, 'bin', 'win', 'node', 'node.exe'), script = path.join(o.root, 'js', 'roto-win.js'), ortDir = e.ortDir || path.join(o.root, 'bin', 'win', 'ort', 'node_modules', 'onnxruntime-node');
      var model = e.model || path.join(o.root, 'bin', 'win', 'model', 'isnet-general-use.onnx'), dm = e.depthModel || path.join(o.root, 'bin', 'win', 'model', 'depth-anything-v2-small.onnx');
      missing = [node, script, ortDir, model].filter(function (p) { return !fs.existsSync(p); });
      if (missing.length) throw new Error('缺少 Roto 运行组件（' + path.basename(missing[0]) + '），请重新安装 Windows 版德芙。');
      if (o.depth && !fs.existsSync(dm)) throw new Error('缺少深度模型组件（' + path.basename(dm) + '），请重新安装 Windows 版德芙。');
      return true;
    }
    throw new Error('这个系统还没有 Roto 抠图。');
  }
  // o: {root, job:{job, dir, inDir, outDir, frames}, picks, version, progress(m), platform?, exe?}  →  {seg, info}
  function run(o) {
    var platform = o.platform || process.platform, prog = o.progress || function () {};
    if (platform === 'darwin') return mac(o, prog);
    if (platform === 'win32') return win(o, prog);
    return Promise.reject(new Error('这个系统还没有 Roto 抠图。'));
  }
  return {run:run, depth:depth, check:check, awaitFrames:awaitFrames, log:log, logDir:logDir, runProcess:runProcess};
});
