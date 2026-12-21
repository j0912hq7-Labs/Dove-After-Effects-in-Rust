"""Checks audio metadata and every frame without playback. Uses a new test profile."""
import json,os,re,subprocess,time,sys,base64,hashlib
from pathlib import Path
from websockets.sync.client import connect
EDGE=Path('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')
def check(q,why):
 if not q:raise ValueError(str(why))
def run():
 f=Path(sys.argv[1]).resolve(strict=True)
 check(f.name=='index.html' and (f.parent/'SHA256.txt').is_file() and f.as_uri().startswith('file:'),'wrong fixture')
 root=Path(sys.argv[2]).resolve(); lab=Path(os.environ['DOVE_LAB']).resolve()
 check(root.parent==lab and re.fullmatch(r'beat-check-\d+',root.name) and not root.exists(),'new QA directory required')
 root.mkdir();temp=root;report={'network':[],'rows':[]}
 if temp.parent==lab:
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
     event=json.loads(ws.recv(timeout=76))
     if event.get('method')=='Network.requestWillBeSent':
      url=event['params']['request']['url']
      if url.startswith(('http://','https://')):report['network'].append('external')
     if event.get('id')==counter:break
    check('error' not in event,event.get('error'))
    return event.get('result',{})
   def js(expression):
    answer=call('Runtime.evaluate',dict(expression=expression,returnByValue=True,awaitPromise=True))
    check('exceptionDetails' not in answer,answer.get('exceptionDetails',{}))
    return answer['result'].get('value')
   try:
    report['browser']=call('Browser.getVersion')['product']
    tab=call('Target.createTarget',{'url':'about:blank'})['targetId']
    session=call('Target.attachToTarget',dict(targetId=tab,flatten=True))['sessionId']
    call('Page.enable');call('Runtime.enable');call('Network.enable')
    call('Network.setBlockedURLs',{'urls':['http://*','https://*','ftp://*']})
    call('Page.navigate',{'url':f.as_uri()})
    until=time.monotonic()+25
    while not js('document.readyState==="complete" && document.querySelectorAll("#clips button").length===8'):
     check(time.monotonic()<until,'page did not load')
     time.sleep(.05)
    for w,h,scale in [(320,790,1),(390,820,1),(768,900,1),(960,830,1.25),(1380,930,1)]:
     call('Emulation.setDeviceMetricsOverride',dict(width=w,height=h,deviceScaleFactor=scale,mobile=False))
     row=js("""(async()=>{
       const q=id=>document.getElementById(id);
       const nav=Array.from(q('clips').children),off=Array.from(q('offset').querySelectorAll('button'));
       let good=0,clips=0,errs=[];
       for(const item of (innerWidth<=320?nav:[nav[5]])){
        item.click();
        const el=q('song'),start=performance.now();
        while(el.readyState<1&&performance.now()-start<5000&&!el.error)await new Promise(r=>setTimeout(r,20));
        if(el.error||Math.abs(el.duration-8)>.001||!el.paused)errs.push('media');
        else clips++;
        for(const shift of off){
         shift.click();const bars=Array.from(q('bars').children);
         for(const f of bars){
          f.click();
          for(const id of ['before','after']){
           let im=q(id);try{await im.decode()}catch(e){errs.push('decode '+im.src);continue;}
           if(im.naturalWidth===640&&im.naturalHeight===360&&im.currentSrc===q(id+'Link').href)good++;
          }
         }
        }
       }
       nav[5].click();await Promise.all([q('before').decode(),q('after').decode()]);
       return [location.protocol,document.documentElement.scrollWidth,good,clips,errs.slice(0,2),q('log').children.length,q('same').textContent,q('any').textContent,q('visual').textContent,q('song').paused];
     })()""")
     check(row==['file:',w,240 if w==320 else 30,8 if w==320 else 1,[],8,'2/8','5/8','24/24',True],row)
     report['rows'].append(row)
     if w in [390,1380]:
      clip=dict(x=0,y=0,width=w,height=js('document.documentElement.scrollHeight'),scale=1)
      data=call('Page.captureScreenshot',dict(format='png',captureBeyondViewport=True,clip=clip))['data']
      (root/('view-'+str(w)+'.png')).write_bytes(base64.b64decode(data))
    check(not report['network'],'unexpected network')
   finally:
    try:call('Browser.close',browser=True)
    except Exception:pass
    proc.wait(timeout=20)
  check(proc.returncode==0,'browser remained open')
  report['closed']=True
  report['html']=hashlib.sha256(f.read_bytes()).hexdigest()
  (root/'proof.json').write_text(json.dumps(report,indent=2),encoding='utf8')
  print(report)
if __name__=='__main__':run()
