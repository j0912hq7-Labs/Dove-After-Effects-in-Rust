'use strict';
// The shipped panel controller and its actual DOM click/change listeners against the real host dispatch (tests/host-harness.cjs
// over tests/ae-mock.cjs). DOM/canvas and AE are boundary doubles: this is not CEF or a rendered AE visual/Undo acceptance test.
// Shared by tests/cep-33-routing.test.cjs (3.3 deep: engine routing) and the other panel tests (3.3 S6: the 3.x panel paths are gone).
//   panel(options): options.time / options.select set the viewer's time and selection before the panel starts (default
//   1.25 s with shot A selected; select:null clears); options.live = true gives the panel the Node pieces a live-engine card
//   needs (js/stills.js over the mock's own small stills; frames are flushed by waitFrames); options.node(file, host) may
//   answer any cep_node.require; options.reply/beat/preview/settings/storage as before; options.beforeStart(window, storage, host)
//   runs after bridge.js (options.bridge) and before panel.js: the page as the panel finds it on start (camera-startup-isolation33).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {edit} = require('./host-harness.cjs');
const root = path.join(__dirname, '../Dove');

function panel(options = {}) {
  const host = edit(), calls = [], timers = [], intervals = [], windowEvents = {};
  host.c.time = typeof options.time === 'number' ? options.time : 1.25;
  if (options.select === null) host.select(); else host.select(options.select || host.A);
  const context2d = new Proxy({}, {get(o, k) { return k in o ? o[k] : (() => context2d); }});
  let document;
  class Element {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attributes = {}; this.style = {setProperty() {}}; this.dataset = {}; this.className = ''; this.events = {}; this.hidden = false; this.disabled = false; this._text = ''; this.clientWidth = 600; this.width = 600; this.height = 300; }
    get classList() { const e = this; return {contains(c) { return e.className.split(/\s+/).includes(c); }, add(c) { if (!this.contains(c)) e.className += ' ' + c; }, remove(c) { e.className = e.className.split(/\s+/).filter(x => x !== c).join(' '); }, toggle(c, force) { const yes = force === undefined ? !this.contains(c) : force; if (yes) this.add(c); else this.remove(c); return yes; }}; }
    appendChild(e) { if (!e) throw new Error('Cannot append missing node'); if(e.parentElement)e.remove(); e.parentElement = this; this.children.push(e); return e; }
    insertBefore(e, ref) {
      if (!ref) return this.appendChild(e);
      if (e === ref) return e;
      if (!this.children.includes(ref)) throw new Error("Unknown reference node");
      if (e.parentElement) e.remove();
      this.children.splice(this.children.indexOf(ref),0,e);e.parentElement=this;
      return e;
    }
    remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(x => x !== this); this.parentElement = null; }
    set textContent(value) { this._text = String(value); this.children = []; }
    get textContent() { return this._text + this.children.map(x => x.textContent).join(''); }
    set innerHTML(value) { this.children = []; if (value) this.appendChild(new Element('svg')); }
    get firstChild() { return this.children[0] || null; }
    setAttribute(k, v) { this.attributes[k] = String(v); if (k === 'id') this.id = v; if (k === 'class') this.className = v; if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v; }
    getAttribute(k) { return this.attributes[k] ?? null; }
    addEventListener(k, fn) { (this.events[k] ||= []).push(fn); }
    removeEventListener(k, fn) { this.events[k] = (this.events[k] || []).filter(x => x !== fn); }
    emit(type, extra = {}) { if (this.disabled && type === 'click') return; const event = {type, target:this, currentTarget:this, button:0, buttons:1, preventDefault() {}, stopPropagation() { this.stopped = true; }, ...extra}; let current = this; while (current) { for (const fn of current.events[type] || []) fn.call(current, event); if (event.stopped) break; current = current.parentElement; } return event; }
    click(extra) { this.emit('click', extra); }
    focus() { document.activeElement = this; this.emit('focus'); }
    blur() { if (document.activeElement === this) document.activeElement = document.body; this.emit('blur'); }
    select() {}
    getContext() { return context2d; }
    getBoundingClientRect() { return {left:0, top:0, right:600, bottom:300, width:600, height:300}; }
    matches(selector) { const tag = /^[a-z][\w-]*/i.exec(selector); if (tag && tag[0].toUpperCase() !== this.tagName) return false; const id = /#([\w-]+)/.exec(selector); if (id && this.id !== id[1]) return false; for (const c of selector.matchAll(/\.([\w-]+)/g)) if (!this.classList.contains(c[1])) return false; for (const a of selector.matchAll(/\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]/g)) { if (this.getAttribute(a[1]) === null) return false; if (a[2] !== undefined && this.getAttribute(a[1]) !== a[2]) return false; } return true; }
    querySelectorAll(selector) { const parts = selector.trim().split(/\s+/), result = []; const visit = node => { for (const child of node.children) { if (child.matches(parts.at(-1))) { let ancestor = child.parentElement, i = parts.length - 2; while (i >= 0 && ancestor) { if (ancestor.matches(parts[i])) i--; ancestor = ancestor.parentElement; } if (i < 0) result.push(child); } visit(child); }}; visit(this); return result; }
    querySelector(s) { return this.querySelectorAll(s)[0] || null; }
    closest(s) { for (let n = this; n; n = n.parentElement) if (n.matches(s)) return n; return null; }
  }
  document = new Element('document');
  const stack = [document];
  for (const m of fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/<\/?([\w-]+)([^>]*)>|([^<]+)/g)) {
    if (m[3]) { stack.at(-1)._text += m[3].trim(); continue; }
    if (m[0][1] === '/') { const i = stack.map(e => e.tagName).lastIndexOf(m[1].toUpperCase()); if (i > 0) stack.length = i; continue; }
    const e = new Element(m[1]); for (const a of m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) { e.setAttribute(a[1], a[2] ?? ''); if (a[1] === 'hidden') e.hidden = true; }
    stack.at(-1).appendChild(e); if (!/^(meta|link|img|input|br|hr|path|rect|circle)$/i.test(m[1])) stack.push(e);
  }
  document.documentElement = document.querySelector('html'); document.head = document.querySelector('head'); document.body = document.querySelector('body'); document.activeElement = document.body;
  document.getElementById = id => document.querySelector('#' + id); document.createElement = tag => new Element(tag); document.createTextNode = text => { const e = new Element('text'); e.textContent = text; return e; }; document.hasFocus = () => true; document.visibilityState = 'visible';
  const generate = {defaultOffset:() => -1, stopBeat() {}, beat(o) { if (options.beat) return options.beat(o); throw new Error('Unexpected audio analysis'); },
    // the live engine's frames: the mock renders them at once; a real AE writes them in the background
    waitFrames(j, o) { host.flushFrames(); if (o && o.progress) o.progress(j.last - j.first + 1); return Promise.resolve(); },
    warning(timing) { return timing && timing.reason ? String(timing.reason) : '没有可用的节拍'; }, reason(e) { return e && e.message ? e.message : String(e); }};
  const window = {document, addEventListener(k, fn) {(windowEvents[k] ||= []).push(fn);},
    removeEventListener(k, fn) { windowEvents[k] = (windowEvents[k] || []).filter(x => x !== fn); }, __adobe_cep__:{registerKeyEventsInterest() {}}, DoveKernel:{mount() {}, onLock() {}}, DovePreview:{supported:() => false}, DoveCurveView:{draw() {}, release() {}, freeze() {}}, DoveGenerate:generate};
  if (options.preview) window.DovePreview = options.preview;
  if (options.live || options.node) window.cep_node = {require(file) {
    if (options.node) { const m = options.node(file, host); if (m !== undefined) return m; }
    if (options.live && file.endsWith('/js/stills.js')) return {prepare(j) { host.panelStills(j, {depth:false}); return {small:j.small || null}; }, depth() { return Promise.reject(Object.assign(new Error('no depth in the harness'), {code:'NO_DEPTH'})); }};
    throw new Error('harness: no module ' + file);   // os / child_process: machineCheck says nothing without them
  }};
  // (R3) options.observing() says whether a selected / status observation is in flight (the transport's observationPending)
  window.DoveTransport = {connect:() => Promise.resolve(), commands() {}, onStart() {}, unsettled:() => [], root:() => root, observationPending:() => !!(options.observing && options.observing()), request(action, payload = {}) {
    calls.push({action, payload:JSON.parse(JSON.stringify(payload))});
    if (options.reply) { const reply = options.reply(action, payload, host); if (reply !== undefined) return Promise.resolve(reply); }
    const r = host.dispatch(action, payload); if (!r.ok) return Promise.reject(Object.assign(new Error(r.error || r.message || 'Host refused'), r));
    return Promise.resolve(r.data);
  }};
  const settings = Object.assign({autoPurge:false}, options.settings), taskStorage = Object.assign({}, options.storage);
  const g = {window, document, navigator:{platform:'Win32', userAgent:'CEP DOM harness'}, location:{search:''}, localStorage:{getItem:k => k === 'dove.settings.21' ? JSON.stringify(settings) : (taskStorage[k] || null), setItem(k, v) { if (k === 'dove.settings.21') Object.assign(settings, JSON.parse(v)); else taskStorage[k] = v; }}, performance:{now:() => 0}, setTimeout(fn, ms) { const t = {fn, ms}; timers.push(t); return t; }, clearTimeout(t) { if (t) t.off = true; }, setInterval(fn) { intervals.push(fn); return fn; }, requestAnimationFrame:() => 1, Promise, console};
  g.self = window; g.clearInterval = function () {};
  vm.createContext(g);
  // options.bridge: the real js/bridge.js over an evalScript double that serializes each request and dispatches it to the host
  // (the transport boundary of the panel tests replaced by the shipped one); options.nativeReply(req, reply, done, host) may hold
  // a reply back and return true, which is how the CEF/AE queue is reproduced (cep-read-pending33, read-pending-identity33)
  if (options.bridge) {
    window.parent = window; window.localStorage = g.localStorage; window.setTimeout = g.setTimeout; window.clearTimeout = g.clearTimeout;
    window.DoveKernel.token = function (id) { let n = 0x811c9dc5; const s = 'c10427ca:' + id + ':silk'; for (let i = 0; i < s.length; i++) { n ^= s.charCodeAt(i); n = (n + (n << 1) + (n << 4) + (n << 7) + (n << 8) + (n << 24)) >>> 0; } return n.toString(16).padStart(8, '0'); };
    window.__adobe_cep__.getSystemPath = () => root;
    window.__adobe_cep__.evalScript = function (code, cb) {
      const match = /\.dispatch\(("(?:\\.|[^"\\])*")\)/.exec(code);
      if (!match) { cb(JSON.stringify({ok:true, data:{version:'3.4.0'}})); return; }
      const req = JSON.parse(decodeURIComponent(JSON.parse(match[1]))); calls.push({action:req.action, payload:req});
      const reply = host.dispatch(req.action, req), done = () => cb(JSON.stringify(reply));
      if (!options.nativeReply || options.nativeReply(req, reply, done, host) !== true) done();
    };
    delete window.DoveTransport;
    vm.runInContext(fs.readFileSync(path.join(root, 'js/bridge.js'), 'utf8'), g, {filename:'bridge.js'});
  }
  // options.beforeStart: storage records of an earlier session, a transport method missing, a storage read that throws (the parent
  // panel of camera-startup-isolation33: what S1 removed from cep-32.test.cjs that file used to slice)
  if (options.beforeStart) options.beforeStart(window, taskStorage, host);
  for (const file of ['param-edit.js','curve-model.js', 'cam-math.js', 'shake-math.js', 'peak-time.js', 'shake-ball.js', 'shake-env-view.js', 'memory-watch.js', 'presets.js', 'panel.js']) vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8'), g, {filename:file});
  // (R3) each pass fires the timers it found; a timer armed by one of them fires on the next pass (a poll that re-arms itself,
  // panel.js observationsSettled, would otherwise never end the pass)
  async function settle() { for (let i = 0; i < 40; i++) { await Promise.resolve(); for (const t of timers.slice()) if (!t.off && t.ms < 100) { t.off = true; t.fn(); } } }
  const card = id => { const preset = window.DovePresets.find(id); assert.ok(preset, id); const result = document.getElementById('grid').children.find(e => e.textContent.startsWith(preset.name)); assert.ok(result, 'Visible card ' + id); return result; };
  return {host, calls, document, window, settings, settle, card, advance(ms) { for (const t of timers.slice()) if (!t.off && t.ms <= ms) { t.off = true; t.fn(); } }, poll:() => intervals.forEach(fn => fn()), focus:() => (windowEvents.focus || []).forEach(fn => fn()), blur:() => (windowEvents.blur || []).forEach(fn => fn())};
}
module.exports = {panel, root};
