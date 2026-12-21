#!/usr/bin/env python3
"""QA only. Start a dedicated, offline Edge instance with a private local profile.
Do not attach to any existing browser or load external pages."""
import sys
sys.dont_write_bytecode=True
import argparse,base64,hashlib,tempfile,time,os,re,json,subprocess,struct,shutil
from pathlib import Path
from websockets.sync.client import connect
import bundle as b
import fixtures as f
EDGE=Path('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')
LAB=f.LAB
WINDOWS=[(320,640,1),(360,720,1),(390,840,1),(480,780,1.25),(640,800,1),(641,800,1),(768,860,1),(960,860,1.25),(1280,860,1),(1920,1080,1)]
MEASURE=r"""(async()=>{
 await document.fonts.ready;
 await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const $=s=>Array.from(document.querySelectorAll(s));
 const rect=n=>n.getBoundingClientRect();
 const width=document.documentElement.clientWidth;
 const over=$('header,nav,main,section,h1,h2,li,aside,p,dt,dd,small,code,a').filter(n=>{
  const r=rect(n);return r.left<-.25||r.right>width+.25||(n.clientWidth>0&&n.scrollWidth>n.clientWidth+1);
 }).map(n=>n.tagName+' '+n.textContent.slice(0,23));
 const collision=$('dt').filter(n=>{
  const a=rect(n),b=rect(n.nextElementSibling);
  return a.left<b.right&&b.left<a.right-.5&&a.top<b.bottom&&b.top<a.bottom-.5;
 }).length;
 return {width,page:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,
  header:Math.round(rect(document.querySelector('header')).height),ratio:devicePixelRatio,
  lineHeight:parseFloat(getComputedStyle(document.body).lineHeight),wrong:over,collision,
  style:getComputedStyle(document.querySelector('dl div')).display,nav:$('nav a').map(x=>x.getAttribute('href')),
  terms:$('dt').map(x=>x.textContent),local:location.protocol==='file:'};
})()"""
def check(v,msg):
 if not v:raise ValueError(str(msg))
def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('label');parser.add_argument('content');parser.add_argument('--source',type=Path,required=True)
 args=parser.parse_args();label,content=args.label,args.content
 check(re.fullmatch('guide-local-[0-9]{2}',label) and re.fullmatch('[a-f0-9]{8}',content),'Arguments')
 source=b.normalized(args.source)
 shared=b.TOOLS['manifest'](lambda k:(source/k).read_bytes(),set(b.tree(source)),'DoveRust',content)['shared']
 root=b.normalized(LAB)/label
 check(not os.path.lexists(root),'Use an untouched test directory')
 root.mkdir()
 guides={}
 for k,n in [('win',133),('mac',7)]:
  file=root/(k+'.html')
  file.write_bytes(b.guide(k,content,shared,n));guides[k]=file
 report={'scope':'Edge headless, new private profile, local generated guides only, no existing profile, no Adobe connection',
  'sha256':{k:b.filehash(file) for k,file in guides.items()},'rows':[],'screens':{},'anchors':[],'network':[]}
 with tempfile.TemporaryDirectory(prefix='doc-',dir=root,ignore_cleanup_errors=True) as raw:
  temp=b.normalized(Path(raw))
  profile=temp/'profile'
  env={k:v for k,v in os.environ.items() if not k.upper().startswith(('NODE_','HTTP_PROXY','HTTPS_PROXY','ALL_PROXY'))}
  for k in ('TMP','TEMP','HOME','APPDATA','USERPROFILE','LOCALAPPDATA'):env[k]=str(temp)
  args=[str(EDGE),'--headless=new','--disable-gpu','--disable-background-networking','--disable-sync','--disable-crash-reporter',
    '--disable-breakpad','--disable-component-update','--disable-extensions','--disable-default-apps','--disable-logging',
    '--disable-features=msEdgeFirstRunExperience,MediaRouter,Translate','--host-resolver-rules=MAP * ~NOTFOUND',
    '--proxy-server=http://127.0.0.1:9','--hide-scrollbars','--no-first-run','--no-default-browser-check',
    '--renderer-process-limit=1','--js-flags=--max-old-space-size=96','--disk-cache-size=1048576',
    '--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+str(profile),'about:blank']
  proc=subprocess.Popen(args,env=env,cwd=temp,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
    creationflags=subprocess.CREATE_NO_WINDOW)
  portFile=profile/'DevToolsActivePort'
  until=time.monotonic()+20
  while time.monotonic()<until:
   check(proc.poll() is None,'Isolated browser exited')
   try:
    lines=portFile.read_text('ascii').splitlines()
    if len(lines)>=2 and re.fullmatch(r'/devtools/browser/[a-z0-9-]{36}',lines[1]):break
   except (FileNotFoundError,PermissionError):pass
   time.sleep(.12)
  else:raise TimeoutError('Private profile endpoint not ready')
  port,route=lines[:2]
  check(port.isdigit() and re.fullmatch(r'/devtools/browser/[a-z0-9-]+',route),'Unexpected private debug endpoint')
  with connect('ws://127.0.0.1:'+port+route,proxy=None,compression=None,max_size=14*1024**2,open_timeout=8) as ws:
   counter=0;session=None
   def call(method,params=None,browser=False):
    nonlocal counter
    counter+=1;message={'id':counter,'method':method,'params':params or {}}
    if session and not browser:message['sessionId']=session
    ws.send(json.dumps(message))
    while True:
     event=json.loads(ws.recv(timeout=14))
     if event.get('method')=='Network.requestWillBeSent':
      url=event['params']['request']['url']
      if url.startswith(('http://','https://')):report['network'].append('external')
     if event.get('id')==counter:break
    check('error' not in event,event.get('error'))
    return event.get('result',{})
   def js(expression):
    answer=call('Runtime.evaluate',dict(expression=expression,returnByValue=True,awaitPromise=True))
    check('exceptionDetails' not in answer,'Script exception')
    return answer['result'].get('value')
   try:
    report['browser']=call('Browser.getVersion')['product']
    tab=call('Target.createTarget',{'url':'about:blank'})['targetId']
    session=call('Target.attachToTarget',dict(targetId=tab,flatten=True))['sessionId']
    call('Page.enable');call('Runtime.enable');call('Network.enable')
    call('Network.setBlockedURLs',{'urls':['http://*','https://*','ftp://*']})
    for kind,file in guides.items():
     result=call('Page.navigate',{'url':file.as_uri()});check('errorText' not in result,result)
     until=time.monotonic()+8
     while not js("document.readyState==='complete'&&document.body&&document.querySelectorAll('dt').length===5&&location.pathname.endsWith('/"+kind+".html')"):
      check(time.monotonic()<until,'Local page failed');time.sleep(.05)
     for w,h,scale in WINDOWS:
      call('Emulation.setDeviceMetricsOverride',dict(width=w,height=h,deviceScaleFactor=scale,mobile=False))
      row=js(MEASURE)
      row.update(kind=kind,viewport=[w,h]);report['rows'].append(row)
      check(row['local'] and row['width']==row['page']==w and not row['wrong'] and not row['collision'],row)
      check(row['style']==('block' if w<=640 else 'grid'),'Wrong media rule')
      if w in (390,1280):
       clip={'x':0,'y':0,'width':w,'height':row['height'],'scale':1}
       shot=call('Page.captureScreenshot',{'format':'png','captureBeyondViewport':True,'clip':clip})['data']
       name=kind+'-'+str(w)+'.png';png=base64.b64decode(shot)
       check(struct.unpack('>II',png[16:24])==(w,row['height']),'Wrong screenshot dimensions')
       (root/name).write_bytes(png);report['screens'][name]=b.sha(png)
     for anchor in ['first','versions','help','scope']:
      result=js("""(async()=>{const key='"""+anchor+"""';document.querySelector('a[href="#'+key+'"]').click();
       await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
       const b=document.getElementById(key).getBoundingClientRect();
       return location.hash==='#'+key&&b.top<innerHeight&&b.bottom>0;})()""")
      check(result,'Anchor did not reveal section');report['anchors'].append(kind+'-'+anchor)
    check(not report['network'],'Unexpected external requests')
   finally:
    try:call('Browser.close',browser=True)
    except Exception:pass
    proc.wait(timeout=20)
  check(proc.returncode==0,'Browser did not close cleanly')
  report['closed']=True
  check(temp.is_relative_to(root) and b.normalized(temp)==temp and temp.name.startswith('doc-'),'Temp folder drift')
 report['profileRemoved']=not temp.exists()
 b.emit(root/'result.json',report)
 print(b.js(dict(rows=len(report['rows']),screens=report['screens'],browser=report['browser'],anchors=len(report['anchors']),offline=not report['network'],closed=report['closed'],profileRemoved=report['profileRemoved'])))
if __name__=='__main__':main()
