"""Offline Windows Edge test for the 4K stack viewer. Uses a new test profile."""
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
 check(root.parent==lab and re.fullmatch(r'stack-check-\d+',root.name) and not root.exists(),'new QA directory required')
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
    check('exceptionDetails' not in answer,'Script exception')
    return answer['result'].get('value')
   try:
    report['browser']=call('Browser.getVersion')['product']
    tab=call('Target.createTarget',{'url':'about:blank'})['targetId']
    session=call('Target.attachToTarget',dict(targetId=tab,flatten=True))['sessionId']
    call('Page.enable');call('Runtime.enable');call('Network.enable')
    call('Network.setBlockedURLs',{'urls':['http://*','https://*','ftp://*']})
    call('Page.navigate',{'url':f.as_uri()})
    until=time.monotonic()+25
    while not js('document.readyState==="complete" && document.querySelectorAll("#frames button").length===7'):
     check(time.monotonic()<until,'page did not load')
     time.sleep(.05)
    for w,h,scale in [(320,790,1),(390,820,1),(768,900,1),(960,830,1.25),(1380,930,1)]:
     call('Emulation.setDeviceMetricsOverride',dict(width=w,height=h,deviceScaleFactor=scale,mobile=False))
     row=js("""(async()=>{
       const q=id=>document.getElementById(id), view=q('view');
       async function ready(key){
        const d=performance.now()+15000;
        while(view.dataset.ready!==key||view.classList.contains('loading')){
         if(q('err').textContent||performance.now()>d)throw Error('page state '+key);
         await new Promise(r=>setTimeout(r,32));
        }
        if(!Array.from(document.images).every(im=>im.complete&&im.naturalWidth===2160&&im.naturalHeight===3840&&im.src===im.closest('a').href&&im.src.startsWith('file:')))throw Error('missing original');
        if(+q('alpha').textContent!==0||+q('ct').textContent!==+key.split('/')[0])throw Error('stale statistics');
       }
       await document.fonts.ready;q('before').click();q('frames').querySelector('[data-id="62"]').click();
       await ready('62/100/before');const d=+q('delta').textContent;
       document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));await ready('63/100/before');
       q('levels').querySelector('[data-id="1"]').click();await ready('63/1/first');
       q('levels').querySelector('[data-id="0"]').click();await ready('63/0/first');
       if(+q('delta').textContent!==0)throw Error('not neutral');
       q('levels').querySelector('[data-id="50"]').click();q('frames').querySelector('[data-id="59"]').click();await ready('59/50/first');
       q('before').click();await ready('59/100/before');
       q('frames').querySelector('[data-id="62"]').click();await ready('62/100/before');
       let film=null;
       if(innerWidth===390||innerWidth===1380){
        q('watch').click();const m=q('film');await m.play();
        await new Promise(r=>setTimeout(r,350));q('slow').click();
        film=[m.videoWidth,m.videoHeight,m.playbackRate,m.currentTime>0,q('reel').open];q('normal').click();q('close').click();
       }
       return [location.protocol,document.documentElement.scrollWidth,d,q('err').textContent,film];
     })()""")
     check(row[:4]==['file:',w,16.9889,''],row)
     if w in [390,1380]:check(row[4]==[720,1280,.5,True,True],row)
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
