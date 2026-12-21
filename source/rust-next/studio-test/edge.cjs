/* Local, disposable Edge profile. The HTTP server only serves static panel
   files. It never exposes an evalScript bridge, a project or user footage. */
'use strict';
const fs = require('node:fs');
const cp = require('node:child_process');
const os = require('node:os');
const crypto = require('node:crypto');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const wait = ms => new Promise(ok => setTimeout(ok,ms));
const panel = path.resolve(__dirname,'../Dove');
const evidence = path.resolve(process.env.DOVE_STUDIO_EVIDENCE || path.join(__dirname,'evidence'));
const browser = process.env.STUDIO_BROWSER || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
function local(assets,fixture) {
  const cache = new Map(), base=fs.realpathSync(panel);
  const types = {'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml',
    '.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.wasm':'application/wasm'};
  return http.createServer(async(req,res) => {
    let key;
    try { key = decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname.slice(1)); }
    catch(e){ res.writeHead(400); res.end(); return; }
    const ext = path.extname(key);
    if (req.method !== 'GET' || !types[ext] || !/^(?:(?:index|camera)\.html|(?:css|js|img|wasm)\/[A-Za-z0-9_./-]+)$/.test(key) ||
        key.includes('..')) { res.writeHead(404); res.end(); return; }
    if (fixture?.missing instanceof Set && /^img\/studio\/[\w-]+\.png$/.test(key) && fixture.missing.has(key)) {
      res.writeHead(404);res.end();return;
    }
    // Resolve and freeze the exact served bytes for this one test session.
    // Repeated page reloads use those bytes, never a half-rewritten bundle.
    if (!cache.has(key)) cache.set(key,(async()=>{
      if (typeof fixture==='function' && /^img\/studio\/[\w-]+\.png$/.test(key)) {
        const chart=fixture(key);
        if (chart) {
          assets[key]={synthetic:true,bytes:chart.length,sha256:crypto.createHash('sha256').update(chart).digest('hex')};
          return chart;
        }
      }
      if(fixture?.media instanceof Map && fixture.media.has(key)){
        const data=fixture.media.get(key);
        assert.ok(Buffer.isBuffer(data));
        assets[key]={fixture:fixture.kind,bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')};
        return data;
      }
      const file=await fs.promises.realpath(path.join(panel,key));
      if (!file.startsWith(base+path.sep)) throw Error('outside panel');
      const data=await fs.promises.readFile(file);
      assets[key]={bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')};
      return data;
    })());
    let data;
    try {data=await cache.get(key);}
    catch(e){res.writeHead(404); res.end(); return;}
    res.setHeader('content-type',types[ext] + (/^\.(js|css|html)$/.test(ext) ? '; charset=UTF-8' : ''));
    res.setHeader('cache-control',fixture?.cacheStatic?'private,max-age=600':'no-store');
    res.end(data);
  });
}
async function connect(url) {
  const socket = new WebSocket(url), pending = new Map(), errors = [];
  let sequence = 0;
  await new Promise((ok,fail) => { socket.onopen = ok; socket.onerror = fail; });
  socket.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a=>a.description || a.value).join(' '));
    if (!m.id || !pending.has(m.id)) return;
    const {ok,fail,timer} = pending.get(m.id);
    pending.delete(m.id); clearTimeout(timer);
    if (m.error) fail(Error(JSON.stringify(m.error))); else ok(m.result);
  };
  socket.onclose = () => {
    for (const task of pending.values()) { clearTimeout(task.timer); task.fail(Error('CDP closed')); }
    pending.clear();
  };
  function call(method,params={}) {
    return new Promise((ok,fail) => {
      const id = ++sequence;
      const timer = setTimeout(()=>{ pending.delete(id); fail(Error('CDP timeout '+method)); },90000);
      pending.set(id,{ok,fail,timer});
      socket.send(JSON.stringify({id,method,params}));
    });
  }
  async function js(expression) {
    const r = await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
  async function until(expression, ms=10000) {
    const end = Date.now()+ms;
    while(Date.now()<end) {
      if (await js(expression)) return;
      await wait(40);
    }
    throw Error('Timed out '+expression+' '+JSON.stringify(errors));
  }
  async function size(width,height,deviceScaleFactor=1) {
    await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile:false});
    await wait(110);
  }
  async function shot(key) {
    assert.match(key,/^[a-zA-Z0-9_-]+$/);
    const {data} = await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});
    fs.writeFileSync(path.join(evidence,key+'.png'),Buffer.from(data,'base64'));
  }
  async function rect(sel,scroll=true) {
    const key=JSON.stringify(sel);
    const r = await js('(()=>{const el=document.querySelector('+key+');if(!el)return null;' +
      (scroll?'el.scrollIntoView({block:"nearest",inline:"nearest"});':'')+
      'const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height};})()');
    assert.ok(r && r.w && r.h, 'invisible '+sel);
    return r;
  }
  async function mouse(type,at,extra={}) {
    return call('Input.dispatchMouseEvent',{type,x:at.x,y:at.y,button:'left',
      buttons:type==='mouseReleased'?0:1,clickCount:1,...extra});
  }
  async function click(sel,extra={}) {
    const pos = await rect(sel);
    await mouse('mouseMoved',pos,{...extra,button:'none',buttons:0});
    const hit = await js('document.elementFromPoint('+pos.x+','+pos.y+')?.closest('+JSON.stringify(sel)+')!=null');
    assert.equal(hit,true,'obscured control '+sel+' '+JSON.stringify(pos));
    await mouse('mousePressed',pos,extra);
    await mouse('mouseReleased',pos,extra);
  }
  async function key(key,opts={}) {
    const code = {Escape:27,Enter:13,Home:36,End:35,Tab:9,ArrowLeft:37,ArrowRight:39,ArrowUp:38,ArrowDown:40,Shift:16}[key] || 0;
    for (const type of ['keyDown','keyUp']) await call('Input.dispatchKeyEvent',{key,type,code:key,windowsVirtualKeyCode:code,...opts});
  }
  async function type(text) { await call('Input.insertText',{text}); }
  async function reload() {
    await js('window.__doveOldPage=true');
    await call('Page.reload',{ignoreCache:true});
    const end=Date.now()+90000;
    while(Date.now()<end) {
      try {
        if (await js('!window.__doveOldPage && window.DoveStudio && window.DovePanelInfo && DovePanelInfo().connected && !!document.querySelector(".studio-item")'))return;
      } catch(e) {
        if(!/execution context|Cannot find context/i.test(e.message))throw e;
      }
      await wait(60);
    }
    throw Error('Reload did not complete '+JSON.stringify(errors));
  }
  async function cameraClick(selector) {
    const pos = await js('(()=>{let f=document.getElementById("module-camera"), e=f.contentDocument.querySelector('+JSON.stringify(selector)+');'+
      'e.scrollIntoView({block:"nearest"});let a=f.getBoundingClientRect(),b=e.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;'+
      'return {ok:e.contains(f.contentDocument.elementFromPoint(x,y)),x:a.left+x,y:a.top+y}})()');
    assert.ok(pos.ok,'obscured camera control '+selector);
    await mouse('mouseMoved',pos,{button:'none',buttons:0});
    await mouse('mousePressed',pos); await mouse('mouseReleased',pos);
  }
  return {call,js,until,size,shot,rect,mouse,click,key,type,cameraClick,reload,wait,errors,socket};
}
async function run(main,fixture) {
  fs.mkdirSync(evidence,{recursive:true});
  const assets={}, server = local(assets,fixture), base = fs.realpathSync(os.tmpdir());
  const test=path.basename(process.argv[1],'.cjs').replace(/[^a-zA-Z\d_-]/g,'');
  const start=new Date().toISOString();
  const tmp = fs.mkdtempSync(path.join(base,'dove-studio-profile-'));
  let proc, page, isolated;
  try {
    await new Promise((ok,fail)=>{ server.on('error',fail);server.listen(0,'127.0.0.1',ok); });
    const origin = 'http://127.0.0.1:'+server.address().port;
    proc = cp.spawn(browser,['--headless=new','--remote-debugging-port=0','--user-data-dir='+tmp,
      '--no-first-run','--no-default-browser-check','--disable-sync','--disable-background-networking',
      '--disable-component-update','--disable-crash-reporter','--disable-extensions','--disable-notifications',
      '--renderer-process-limit=2','--mute-audio','--proxy-server=127.0.0.1:9','about:blank'],
      {stdio:'ignore',windowsHide:true});
    const active = path.join(tmp,'DevToolsActivePort');
    let port=null,browserPath=null;
    for(let i=0;i<300;i++){
      try{
        const [n,route]=fs.readFileSync(active,'utf8').trim().split(/\r?\n/);
        if(/^\d{1,5}$/.test(n)&&/^\/devtools\/browser\/[\da-f-]{36}$/i.test(route||'')){
          port=Number(n);browserPath=route;break;
        }
      }catch(e){if(!['ENOENT','EACCES','EPERM','EBUSY'].includes(e.code))throw e;}
      await wait(100);
    }
    assert.ok(port>0&&port<=65535&&browserPath,'Isolated browser did not publish a debug endpoint');
    let tab;
    for(let i=0;i<90 && !tab;i++) {
      const tabs = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
      tab = tabs.find(t=>t.type==='page' && t.url==='about:blank');
      if(!tab) await wait(100);
    }
    assert.ok(tab,'No isolated Edge page');
    page = await connect(tab.webSocketDebuggerUrl);
    await page.call('Runtime.enable');
    await page.call('Page.enable');
    const browserVersion = (await page.call('Browser.getVersion')).product;
    await page.size(...(fixture?.initialSize||[620,414]));
    // Optional diagnostics receive only this process's isolated debugging endpoint.
    if (fixture?.beforeNavigate) {
      isolated=await connect('ws://127.0.0.1:'+port+browserPath);
      await fixture.beforeNavigate({...page,browserCall:isolated.call,pid:proc.pid,origin});
    }
    if(fixture?.blindFile){
      const name=path.resolve(fixture.blindFile),dir=path.dirname(name);
      assert.equal(path.basename(name),'review.html');
      assert.match(path.basename(dir),/^[a-z][a-z0-9-]{0,17}$/);
      assert.equal(path.dirname(dir),path.join(path.dirname(evidence),'atlas-review','blind'));
      assert.equal(fs.realpathSync(name),name);
      await page.call('Page.navigate',{url:require('node:url').pathToFileURL(name).href});
      await page.until('document.readyState==="complete"&&document.getElementById("once")&&!document.getElementById("once").disabled',15000);
    }else if(fixture?.standalone){
      assert.ok(fixture.media.has('img/qa/index.html'));
      await page.call('Page.navigate',{url:origin+'/img/qa/index.html'});
      await page.until('document.readyState==="complete"&&document.getElementById("play")',90000);
    }else{
      await page.call('Page.navigate',{url:origin+'/index.html?preview=1'});
      await page.until('window.DoveStudio && window.DovePanelInfo && DovePanelInfo().connected && document.querySelector(".studio-item")',90000);
    }
    await main({...page, origin, evidence, browserVersion, browserCall:isolated?.call, pid:proc.pid});
    assert.deepEqual(page.errors,[]);
    if (!process.env.STUDIO_SAMPLE) fs.writeFileSync(path.join(evidence,test+'-assets.json'),
      JSON.stringify({start,end:new Date().toISOString(),browserVersion,assets},null,2)+'\n');
  } finally {
    if (page) {
      await page.call('Browser.close').catch(()=>{});
      page.socket.close();
    }
    if(isolated)isolated.socket.close();
    server.closeAllConnections();server.close();
    if (proc) {
      for(let i=0;i<600 && proc.exitCode===null;i++) await wait(100);
      if (proc.exitCode===null) { console.warn('Isolated Edge profile still open, preserving '+tmp); }
      else if (fs.existsSync(tmp) && fs.realpathSync(tmp)===tmp && path.dirname(tmp)===base && /^dove-studio-profile-[A-Za-z0-9]{6}$/.test(path.basename(tmp)))
        fs.rmSync(tmp,{recursive:true,force:false,maxRetries:5,retryDelay:300});
    }
  }
}
module.exports = {run,wait};
