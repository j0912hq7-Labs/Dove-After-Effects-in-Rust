// Behavioural AE host mock: it does not render pixels or certify Adobe effects.
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
let sequence = 10;
// opts.shared: the object that stands for $.global when the engine loads into its own registry (2.8.3: jsx/bootstrap.jsx
// points $.global.__DoveBoot at $.global.__DoveBuilds[BUILD] while it loads the modules). `g` is then that registry.
function makeHost(opts = {}) {
  const items = [];
  const frameBlendModes = {NO_FRAME_BLEND:'NO_FRAME_BLEND', FRAME_MIX:'FRAME_MIX', PIXEL_MOTION:'PIXEL_MOTION'};
  let failures = {};
  // AE's renderer: a test may answer expressions (renderer.expression(prop, t) returns the value, or undefined for the
  // mock's plain value); app.purge calls are recorded.
  const renderer = {expression:null}, purges = [];
  // AE property ranges (scalar): setValue outside them throws, exactly what a 4K composition hit with 雾化渐显 (2.7.5)
  const RANGES = {'ADBE Turbulent Displace-0003':[2, 1000], 'ADBE Turbulent Displace-0002':[0, 1000], 'ADBE Glo2-0003':[0, 1000], 'ADBE Gaussian Blur 2-0001':[0, 32767], 'ADBE Gradient Wipe-0002':[0, 100], 'ADBE Tile-0004':[0, 1000], 'ADBE Tile-0005':[0, 1000]};
  class Prop {
    constructor(name, layer, parent) { this.name = name; this.matchName = name; this.layer = layer; this.parent = parent; this.children = []; this.expression = ''; this.expressionError = ''; this._value = 0; this.enabled = true; this.numKeys = 0;
      const r = RANGES[name]; this.hasMin = !!r; this.hasMax = !!r; this._min = r ? r[0] : undefined; this._max = r ? r[1] : undefined;
      // (2.8.5: a property AE has is always inside its range; one made here starts at its minimum, so putting it back works as in AE)
      if (r && this._value < r[0]) this._value = r[0]; }
    get minValue() { if (!this.hasMin) throw Error('Unable to call "minValue": this property has no minimum.'); return this._min; }
    set minValue(v) { this._min = v; this.hasMin = v !== undefined; }
    get maxValue() { if (!this.hasMax) throw Error('Unable to call "maxValue": this property has no maximum.'); return this._max; }
    set maxValue(v) { this._max = v; this.hasMax = v !== undefined; }
    get value() { this._check(); return this._target ? this._target.index : this._value; }
    setValue(v) { this._check(); if (typeof v === 'number' && this.hasMax && (v < this._min || v > this._max)) throw Error('参数无法调用 setValue，值 ' + v + ' 不在 ' + this.minValue + ' 至 ' + this.maxValue + ' 范围'); this._value = v; if (this.parent && (this.parent.matchName === 'ADBE Layer Control' || (this.parent.matchName === 'ADBE Set Channels' && /-000[1357]$/.test(this.matchName)))) this._target = v ? this.layer.containingComp.layer(v) : null; }
    setValueAtTime(t, v) { if(typeof v === 'number' && (this.matchName === 'ADBE Slider Control-0001' || this.parent?.matchName === 'ADBE Slider Control')) v=Math.fround(v); this._keys=this._keys||[]; let k=this._keys.find(k=>Math.abs(k.time-t)<1e-10); if(k)k.value=v;else this._keys.push({time:t,value:v,inType:'LINEAR',outType:'LINEAR',inEase:[{speed:0,influence:16.666666667}],outEase:[{speed:0,influence:16.666666667}],continuous:false,autoBezier:false});this._keys.sort((a,b)=>a.time-b.time);this._value=v;this.numKeys=this._keys.length; }
    setValueAtKey(i,v) { if(typeof v === 'number' && (this.matchName === 'ADBE Slider Control-0001' || this.parent?.matchName === 'ADBE Slider Control')) v=Math.fround(v); this._keys[i-1].value=v; }
    removeKey(i) { this._keys.splice(i-1,1);this.numKeys=this._keys.length; }
    setInterpolationTypeAtKey(i,a,b) { this._keys[i-1].inType=a;this._keys[i-1].outType=b; }
    keyInInterpolationType(i) {return this._keys[i-1].inType;}
    keyOutInterpolationType(i) {return this._keys[i-1].outType;}
    // temporal ease (R1b): AE's defaults for a 1D key; setTemporalEaseAtKey turns a LINEAR key BEZIER (a restore sets the types last)
    keyInTemporalEase(i) { return (this._keys[i-1].inEase || [{speed:0, influence:16.666666667}]).map(e => ({speed:e.speed, influence:e.influence})); }
    keyOutTemporalEase(i) { return (this._keys[i-1].outEase || [{speed:0, influence:16.666666667}]).map(e => ({speed:e.speed, influence:e.influence})); }
    setTemporalEaseAtKey(i, inEase, outEase) { const k = this._keys[i-1]; k.inEase = inEase.map(e => ({speed:e.speed, influence:e.influence})); k.outEase = outEase.map(e => ({speed:e.speed, influence:e.influence})); if (k.inType === 'LINEAR') k.inType = 'BEZIER'; if (k.outType === 'LINEAR') k.outType = 'BEZIER'; }
    keyTemporalContinuous(i) { return !!this._keys[i-1].continuous; }
    keyTemporalAutoBezier(i) { return !!this._keys[i-1].autoBezier; }
    setTemporalContinuousAtKey(i, v) { this._keys[i-1].continuous = !!v; }
    setTemporalAutoBezierAtKey(i, v) { this._keys[i-1].autoBezier = !!v; }
    get expressionEnabled() { return this._expOn === undefined ? !!this.expression : this._expOn; }
    set expressionEnabled(v) { this._expOn=!!v; }
    valueAtTime(t) { if (this.expression && renderer.expression) { const out = renderer.expression(this, t); if (out !== undefined) return out; } return this.value; }
    keyTime(i) { return this._keys ? this._keys[i-1].time : 0; } keyValue(i) { return this._keys ? this._keys[i-1].value : this.value; }
    get numProperties() { return this.children.length; }
    get propertyIndex() { return this.parent ? this.parent.children.indexOf(this) + 1 : 1; }
    property(key) { this._check(); let p = typeof key === 'number' ? this.children[key - 1] : this.children.find(p => p.matchName === key || p.name === key); if (!p) { p = new Prop(key, this.layer, this); this.children.push(p); } return p; }
    addProperty(key) { if (failures.effect === key) throw Error('Injected unavailable effect: ' + key); const p = new Prop(key, this.layer, this); this.children.push(p); return p; }
    canAddProperty(key) { return key !== 'Mettle SkyBox Chromatic Aberrat'; }
    remove() { this.parent.children.splice(this.propertyIndex - 1, 1); }
    // AE invalidates the script object after moveTo ("对象无效"): callers must set values first or re-acquire the property
    moveTo(i) { this.remove(); const q = this.clone(this.layer, this.parent); this.parent.children.splice(i - 1, 0, q); this._dead = true; }
    _check() { if (this._dead) throw Error('对象无效'); }
    clone(layer, parent) { const q = new Prop(this.matchName, layer, parent); q.name = this.name; q.hasMin = this.hasMin; q.hasMax = this.hasMax; q._min = this._min; q._max = this._max; q._value = Array.isArray(this._value) ? this._value.slice() : this._value; q._target = this._target; q.expression = this.expression; q._expOn=this._expOn; q.enabled = this.enabled; q.numKeys = this.numKeys; q._keys = this._keys ? JSON.parse(JSON.stringify(this._keys)) : undefined; q.children = this.children.map(c => c.clone(layer, q)); return q; }
  }
  class FolderItem { constructor(name) { this.id = ++sequence; this.name = name; this.parentFolder = null; items.push(this); } get members() { return items.filter(i => i.parentFolder === this); } get numItems() { return this.members.length; } item(i) { return this.members[i - 1]; } remove() { for (const c of this.members) c.remove(); const at = items.indexOf(this); if (at >= 0) items.splice(at, 1); } }
  class SolidSource { constructor() { this.color=[1,1,1]; } }
  class FootageItem { constructor(name, solid = false) { this.id = ++sequence; this.name = name; this.duration = 40; this.mainSource = solid ? new SolidSource() : { isStill:false }; this.width = 1920; this.height = 1080; this.pixelAspect = 1; items.push(this); } get usedIn() { return items.filter(c => c instanceof CompItem && c._layers.some(l => l.source === this)); } remove() { items.splice(items.indexOf(this), 1); } }
  class AVLayer {
    constructor(comp, source, name) { this.id = ++sequence; this.containingComp = comp; this.source = source; this.name = name || source?.name || 'Layer'; this.comment = ''; this.startTime = 0; this.inPoint = 0; this.outPoint = comp.duration; this.stretch = 100; this.enabled = true; this.solo = false; this.audioEnabled = true; this.selected = false; this.locked = false; this.adjustmentLayer = false; this.nullLayer = false; this.threeDLayer = false; this.guideLayer = false; this.timeRemapEnabled = false; this.canSetTimeRemapEnabled = true; this.blendingMode = 'NORMAL'; this.hasTrackMatte = false; this.trackMatteType = 'NO_TRACK_MATTE'; this.trackMatteLayer = null; this.props = new Prop('root', this); comp._layers.unshift(this); }   // (R2b: a layer blends normally unless set otherwise, as in AE)
    // (R2b, I1 review I-6) the pre-23 way of setting a matte (trackMatteType on the layer below it): hasTrackMatte follows, as in AE
    get trackMatteType() { return this._trackMatteType; }
    set trackMatteType(v) { this._trackMatteType = v; this.hasTrackMatte = v !== 'NO_TRACK_MATTE'; }
    // AE 26.2x49: frameBlending is a read-only status. Configure its enum instead.
    get frameBlendingType() { return this._frameBlendingType || frameBlendModes.NO_FRAME_BLEND; }
    set frameBlendingType(value) { if (!Object.values(frameBlendModes).includes(value)) throw Error('Invalid FrameBlendingType'); this._frameBlendingType = value; }
    get frameBlending() { return this.frameBlendingType !== frameBlendModes.NO_FRAME_BLEND; }
    set frameBlending(value) { throw Error('Unable to set frameBlending: it is a readOnly property.'); }
    get index() { return this.containingComp._layers.indexOf(this) + 1; }
    property(key) { return this.props.property(key); }
    remove() { this.containingComp._layers.splice(this.index - 1, 1); }
    moveToBeginning() { this.remove(); this.containingComp._layers.unshift(this); }
    moveToEnd() { this.remove(); this.containingComp._layers.push(this); }
    moveBefore(other) { this.remove(); this.containingComp._layers.splice(other.index - 1, 0, this); }
    moveAfter(other) { this.remove(); this.containingComp._layers.splice(other.index, 0, this); }
    copyToComp(comp) { return this.clone(comp); }
    replaceSource(source, fixExpressions) { this.source = source; }
    clone(comp) { const q = new this.constructor(comp, this.source, this.name); const omit = ['id','containingComp','props']; for (const key of Object.keys(this)) if (!omit.includes(key)) q[key] = this[key]; q.props = this.props.clone(q); return q; }
    setTrackMatte(m, type) { this.trackMatteLayer = m; this.trackMatteType = type; this.hasTrackMatte = true; m.isTrackMatte = true; }   // (R1a: AE marks the matte layer; cuts.jsx isShot leaves it out)
    // (AE 23+: as setTrackMatte; 2.8.5 rollbacks use it)
    removeTrackMatte() { const m = this.trackMatteLayer; this.trackMatteLayer = null; this.trackMatteType = 'NO_TRACK_MATTE'; this.hasTrackMatte = false; if (m) m.isTrackMatte = this.containingComp._layers.some(l => l.trackMatteLayer === m); }   // (R2b: the matte layer is one no longer, unless another layer still uses it)
  }
  class ShapeLayer extends AVLayer {}
  class TextLayer extends AVLayer {}
  class CameraLayer extends AVLayer {}
  class LightLayer extends AVLayer {}
  class CompItem {
    constructor(name, w = 1920, h = 1080, pa = 1, duration = 8, fps = 24) { this.id = ++sequence; this.name = name; this.comment = ''; this.width = w; this.height = h; this.pixelAspect = pa; this.duration = duration; this.frameRate = fps; this.frameDuration = 1 / fps; this.displayStartTime = 0; this.time = 0; this._layers = []; this.bgColor = [0,0,0]; this.resolutionFactor = [1,1]; this.motionBlur = false; this.shutterAngle = 180; this.shutterPhase = -90; items.push(this); this.layers = {add:src => new AVLayer(this, src), addSolid:(color, name, w, h, pa) => new AVLayer(this, Object.assign(new FootageItem(name, true),{width:w,height:h,pixelAspect:pa,mainSource:Object.assign(new SolidSource(),{color:color.slice()})})), addNull:() => { const l = new AVLayer(this, new FootageItem('Null',true)); l.nullLayer = true; return l; }, addShape:() => new ShapeLayer(this), addText:txt => new TextLayer(this, null, txt), addCamera:name => new CameraLayer(this,null,name), addLight:name => new LightLayer(this,null,name)}; }
    get numLayers() { return this._layers.length; }
    get selectedLayers() { return this._layers.filter(l => l.selected); }
    get usedIn() { return items.filter(c => c instanceof CompItem && c._layers.some(l => l.source === this)); }
    layer(i) { return typeof i === 'number' ? this._layers[i - 1] : this._layers.find(l => l.name === i); }
    duplicate() { if (failures.duplicate) throw Error('Injected duplicate failure'); const q = new CompItem(this.name, this.width, this.height, this.pixelAspect, this.duration, this.frameRate); q.comment = this.comment; q.displayStartTime = this.displayStartTime; q.bgColor = this.bgColor.slice(); q.motionBlur = this.motionBlur; const map = new Map(); for (const l of this._layers.slice().reverse()) map.set(l, l.clone(q)); for (const l of q._layers) { if (l.parent) l.parent = map.get(l.parent); if (l.trackMatteLayer) l.trackMatteLayer = map.get(l.trackMatteLayer); const repair = p => { if(p._target) p._target = map.get(p._target) || p._target; p.children.forEach(repair); }; repair(l.props); } return q; }
    remove() { items.splice(items.indexOf(this), 1); }
  }
  const project = { items:{addComp:(...a)=>new CompItem(...a),addFolder:n=>new FolderItem(n)}, item:i=>items[i-1], itemByID:id=>items.find(i=>i.id===id), gpuAccelType:'SOFTWARE', get numItems(){return items.length;}, file:null };
  project.rootFolder = new FolderItem('root');

  // ---------- 2.8.2: the disk, AE's PNG frames and footage import ----------
  // A virtual file system (paths with forward slashes). A frame AE writes is a string ending like a real PNG (IEND and its
  // CRC); its body records what the frame shows: the composition, the time and the layers that were switched on at the
  // call (saveFrameToPng renders the state at the moment it is called). `disk.async` holds the writes back until
  // `flushFrames()`, as AE writes them in the background after the call returns.
  const disk = {files:new Map(), dirs:new Set(['/virtual', '/virtual/Documents', '/virtual/Temp']), async:false, pending:[], writes:0};
  const norm = p => String(p).replace(/\\/g, '/').replace(/\/+$/, '');
  const PNG_TAIL = '\u0000\u0000\u0000\u0000IEND\u00aeB`\u0082';
  function pngText(meta) { const body = '\u0089PNG' + JSON.stringify(meta); return body + ' '.repeat(Math.max(0, 70 - body.length)) + PNG_TAIL; }
  function pngMeta(text) { try { return JSON.parse(text.slice(4, text.lastIndexOf('}') + 1)); } catch (e) { return null; } }
  class Folder {
    constructor(p) { this.fsName = norm(p); }
    get name() { return this.fsName.slice(this.fsName.lastIndexOf('/') + 1); }
    get exists() { return disk.dirs.has(this.fsName); }
    get parent() { return new Folder(this.fsName.slice(0, this.fsName.lastIndexOf('/'))); }
    create() { const parts = this.fsName.split('/'); for (let i = 2; i <= parts.length; i++) disk.dirs.add(parts.slice(0, i).join('/')); return true; }
    getFiles() {
      const inside = p => p.startsWith(this.fsName + '/') && !p.slice(this.fsName.length + 1).includes('/');
      return [...disk.dirs].filter(inside).map(p => new Folder(p)).concat([...disk.files.keys()].filter(inside).map(p => new File(p)));
    }
    remove() { if (this.getFiles().length) return false; return disk.dirs.delete(this.fsName); }
  }
  Folder.myDocuments = new Folder('/virtual/Documents'); Folder.temp = new Folder('/virtual/Temp');
  class File {
    constructor(p) { this.fsName = norm(p); this.encoding = 'UTF-8'; this._at = 0; }
    get name() { return this.fsName.slice(this.fsName.lastIndexOf('/') + 1); }
    get exists() { return disk.files.has(this.fsName); }
    get parent() { return new Folder(this.fsName.slice(0, this.fsName.lastIndexOf('/'))); }
    get length() { return this.exists ? disk.files.get(this.fsName).length : -1; }
    get modified() { return new Date(0); }
    open(mode) { if (mode === 'r' && !this.exists) return false; if (mode === 'w') disk.files.set(this.fsName, ''); this._at = 0; return true; }
    seek(n) { this._at = n; return true; }
    read(n) { const t = disk.files.get(this.fsName) || '', out = n === undefined ? t.slice(this._at) : t.slice(this._at, this._at + n); this._at += out.length; return out; }
    write(s) { disk.files.set(this.fsName, (disk.files.get(this.fsName) || '') + String(s)); return true; }
    close() { return true; }
    remove() { return disk.files.delete(this.fsName); }
  }
  function writeFile(p, text) { new Folder(p.slice(0, p.lastIndexOf('/'))).create(); disk.files.set(p, text); disk.writes++; }
  function flushFrames() { const list = disk.pending.splice(0); for (const [p, t] of list) writeFile(p, t); return list.length; }
  // 2.8.3: what the panel makes from the two stills (js/stills.js): small copies, and B's depth when asked; each records
  // the frame it was made from
  function panelStills(job, opts = {}) {
    const dir = norm(job.dir), frame = n => pngMeta(disk.files.get(dir + '/f_' + String(n).padStart(6, '0') + '.png'));
    const size = job.small || [960, 540], sf = job.stillFrames || [job.first, job.last];   // (3.3 S4a: a sequence capture names its still frames, as js/stills.js reads them)
    writeFile(dir + '/A_small.png', pngText({small:'A', of:frame(sf[0]), size}));
    writeFile(dir + '/B_small.png', pngText({small:'B', of:frame(sf[1]), size}));
    if (opts.depth) writeFile(dir + '/depth.png', pngText({depth:'B', of:frame(sf[1]), size}));
  }
  // What a frame shows: the comp's layers switched on (and their solo state) at this time
  CompItem.prototype.saveFrameToPng = function (t, file) {
    if (failures.saveFrame) throw Error('Injected saveFrameToPng failure');
    const fd = this.frameDuration, visible = this._layers.filter(l => l.enabled && l.inPoint <= t + 1e-9 && t < l.outPoint - 1e-9).map(l => l.id);
    const text = pngText({comp:this.id, t, frame:Math.round(t / fd), visible, res:this.resolutionFactor.slice(), size:[this.width, this.height], blur:!!this.motionBlur});
    if (disk.async) disk.pending.push([norm(file.fsName), text]); else writeFile(norm(file.fsName), text);
  };
  class ImportOptions { constructor(file) { this.file = file; this.sequence = false; this.forceAlphabetical = false; } }
  // A numbered sequence counts the files that follow the first one's number in its folder (AE takes the frame numbers
  // from the names); its duration follows the frame rate it is conformed to.
  project.importFile = io => {
    if (failures.importFile) throw Error('Injected import failure');
    const first = norm(io.file.fsName), text = disk.files.get(first);
    if (text === undefined) throw Error('File not found: ' + first);
    const meta = pngMeta(text) || {}, f = new FootageItem(first.slice(first.lastIndexOf('/') + 1));
    // (3.3 S4c: a real PNG, as js/png.js writes the analysis pictures: its size from the header)
    if (!meta.size && text.charCodeAt(0) === 0x89 && text.slice(1, 4) === 'PNG') { const u = o => ((text.charCodeAt(o) << 24) | (text.charCodeAt(o + 1) << 16) | (text.charCodeAt(o + 2) << 8) | text.charCodeAt(o + 3)) >>> 0; meta.size = [u(16), u(20)]; }
    let count = 1;
    const m = /^(.*\/[a-z]+_)(\d{6})\.png$/.exec(first);   // (3.3 S4c: the analysis sequences mask_/dist_/depth_/motion_ count too)
    if (io.sequence && m) { const start = Number(m[2]); while (disk.files.has(m[1] + String(start + count).padStart(6, '0') + '.png')) count++; }
    f._frames = count; f.file = new File(first);
    const source = {isStill:!io.sequence, file:f.file, alphaMode:'IGNORE', _rate:30};
    Object.defineProperty(source, 'conformFrameRate', {get() { return this._rate; }, set(v) { this._rate = v; f.duration = count / v; f.frameDuration = 1 / v; }, enumerable:true});
    f.mainSource = source; f.duration = count / 30;
    if (meta.size) { f.width = meta.size[0]; f.height = meta.size[1]; }
    Object.defineProperty(f, 'footageMissing', {get() { return !disk.files.has(first); }, configurable:true});
    return f;
  };
  // The frames a footage item shows, as recorded when AE wrote them (tests read what the picture contained)
  function framesOf(footage) {
    const first = norm(footage.file.fsName), m = /^(.*\/f_)(\d{6})\.png$/.exec(first), out = [];
    if (!m) return out;
    for (let i = 0; i < footage._frames; i++) out.push(pngMeta(disk.files.get(m[1] + String(Number(m[2]) + i).padStart(6, '0') + '.png')));
    return out;
  }

  const g = {DoveJSON:JSON, DoveCuts:{version:'3.4.0'}}, G = opts.shared || g;
  if (opts.shared) { G.__DoveBuilds = G.__DoveBuilds || {}; G.__DoveBuilds['com.local.dove/3.4.0'] = g; G.__DoveBoot = g; g.DoveBuild = 'com.local.dove/3.4.0'; }
  const context = vm.createContext({$:{global:G, sleep(){}},app:{project,beginUndoGroup(){},endUndoGroup(){},purge(target){ purges.push(target); },version:'Mock'},
    KeyframeInterpolationType:{LINEAR:'LINEAR',BEZIER:'BEZIER',HOLD:'HOLD'}, KeyframeEase:function(speed,influence){this.speed=speed;this.influence=influence;}, FrameBlendingType:frameBlendModes,
    PurgeTarget:{ALL_CACHES:'ALL_CACHES', UNDO_CACHES:'UNDO_CACHES', SNAPSHOT_CACHES:'SNAPSHOT_CACHES', IMAGE_CACHES:'IMAGE_CACHES'},CompItem,AVLayer,FootageItem,FolderItem,SolidSource,ShapeLayer,TextLayer,CameraLayer,LightLayer,Shape:function(){},BlendingMode:new Proxy({}, {get:(o,k)=>k}),TrackMatteType:{NO_TRACK_MATTE:'NO_TRACK_MATTE',ALPHA:'ALPHA',ALPHA_INVERTED:'ALPHA_INVERTED',LUMA:'LUMA',LUMA_INVERTED:'LUMA_INVERTED'},GpuAccelType:{SOFTWARE:'SOFTWARE'},MaskMode:{ADD:'ADD'},
    File, Folder, ImportOptions, AlphaMode:{STRAIGHT:'STRAIGHT', PREMULTIPLIED:'PREMULTIPLIED', IGNORE:'IGNORE'},
    Math,Date,Object,Array,Error,isFinite,Number,String,parseInt,decodeURIComponent,decodeURI,encodeURIComponent});
  // Script arrays and the JSON codec must share AE's single JavaScript realm.
  vm.runInContext('Array = [].constructor; ($.global.__DoveBoot || $.global).DoveJSON = JSON;', context);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../Dove/js/curve-model.js'),'utf8'),context,{filename:'curve-model.js'});
  // the shake maths (2.7.5) ride on the camera maths; bridge.jsx reaches both through $.global at call time, like the host does
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../Dove/js/cam-math.js'),'utf8'),context,{filename:'cam-math.js'});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../Dove/js/shake-math.js'),'utf8'),context,{filename:'shake-math.js'});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../Dove/js/peak-time.js'),'utf8'),context,{filename:'peak-time.js'});
  // bridge.jsx needs the capture module (2.8.2), loaded first as bootstrap.jsx does
  function load(name) {
    if (name === 'bridge.jsx' && !g.DoveCapture) load('capture.jsx');
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../Dove/jsx',name),'utf8'),context,{filename:name});
  }
  // A transition made the way the host makes one (2.8.2): its window's frames are rendered (capture.start), written, and
  // the transition is built on them. opts: {mode:'full'|'layer', skip, beat, async} — async leaves the frames unwritten.
  function create(c, cut, p, name, opts = {}) {
    const br = g.DoveBridge, CAP = g.DoveCapture, find = id => c._layers.find(l => l.id === id) || null;
    const q = br.clean(p || br.defaults()), A = cut.aId ? find(cut.aId) : null, B = find(cut.bId), w = br.timing(c, q, cut, A, B, opts.beat || null);
    q.durationFrames = w.frames; w.explicit = !!cut.explicit;
    const job = CAP.start(c, {cut, mode:opts.mode || 'full', window:w, skip:opts.skip || []});
    job.window = [w.t0, w.t1]; job.peak = typeof w.peak === 'number' ? w.peak : null;
    if (!opts.async) flushFrames();
    const made = br.build(c, A, B, w, q, name, null, {job, skip:job.skip, timing:opts.beat || null});
    CAP.done(job.id);
    return made;
  }
  // bridge.rebuild with the frames it needs: the transition and its helper are left out of the picture
  function rebuild(host, p, opts = {}) {
    const br = g.DoveBridge, CAP = g.DoveCapture, m = br.metadata(host), c = host.containingComp, cut = br.cutFor(host, m);
    const find = id => c._layers.find(l => l.id === id) || null, q = br.clean(p);
    const w = br.timing(c, q, cut, cut.aId ? find(cut.aId) : null, find(cut.bId), opts.beat || null);
    const own = br.tools.clearOf(host, m), skip = [host.id].concat(own ? [own.id] : []);
    const job = CAP.start(c, {cut, mode:opts.mode || (m.scope && m.scope.mode) || 'full', window:w, skip, anchor:host.id});
    flushFrames();
    const made = br.rebuild(host, q, {job, skip}, opts.beat || null);
    CAP.done(job.id);
    return made;
  }
  // A Roto transition's first two steps as the host plays them (2.8.2): the window's frames (rotoCapture), then the shot
  // pictures and the helper's input frames on them (rotoPrepare). `fields` writes what the helper would leave in outDir.
  const FIELDS = ['afield_0000.png', 'bfield_0000.png', 'tfield.png', 'amask_0000.png'];
  function rotoPrepare(c, p, host, opts = {}) {
    const R = g.DoveRoto, CAP = g.DoveCapture, q = R.clean(p || R.defaults()), plan = R.plan(c, q, host || null);
    const cap = CAP.start(c, {cut:{time:plan.w.cut, aId:plan.A ? plan.A.id : null, bId:plan.B.id, explicit:true}, mode:'full', window:plan.w, skip:plan.skip});
    cap.roto = {mode:plan.mode, window:[plan.w.t0, plan.w.t1], cut:plan.w.cut, frames:plan.w.frames, replace:host ? host.id : null};
    flushFrames();
    const job = R.prepare(c, q, host || null, cap);
    CAP.done(cap.id);
    flushFrames();
    if (opts.fields !== false) for (const n of FIELDS) writeFile(norm(job.outDir) + '/' + n, pngText({field:n, size:job.size}));
    return {job, cap, plan};
  }
  return {g,context,project,items,CompItem,AVLayer,FootageItem,FolderItem,SolidSource,ShapeLayer,CameraLayer,LightLayer,load,fail:(key,v)=>failures[key]=v,renderer,purges,
    disk, File, Folder, flushFrames, panelStills, framesOf, pngMeta, create, rebuild, rotoPrepare, writeFile:(p, t) => writeFile(norm(p), t), FIELDS};
}
module.exports = {makeHost};
