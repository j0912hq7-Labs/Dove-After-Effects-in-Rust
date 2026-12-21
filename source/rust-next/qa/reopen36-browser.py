"""Checks both frames on the saved/zeroed comparison page. Uses a new test profile."""
import json,os,re,subprocess,time,sys,base64,hashlib
from pathlib import Path
from websockets.sync.client import connect
EDGE=Path('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')
def check(q,why):
 if not q:raise ValueError(str(why))
def run():
 f=Path(sys.argv[1]).resolve(strict=True)
 check(f.name=='index.html' and (f.parent/'check.json').is_file() and f.as_uri().startswith('file:'),'wrong fixture')
 root=Path(sys.argv[2]).resolve(); lab=Path(os.environ['DOVE_LAB']).resolve()
 check(root.parent==lab and re.fullmatch(r'reopen-check-\d+',root.name) and not root.exists(),'new QA directory required')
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
    while not js('document.readyState==="complete" && document.querySelectorAll("#cards button").length===3'):
     check(time.monotonic()<until,'page did not load')
     time.sleep(.05)
    for w,h,scale in [(320,790,1),(390,820,1),(768,900,1),(960,830,1.25),(1380,930,1)]:
     call('Emulation.setDeviceMetricsOverride',dict(width=w,height=h,deviceScaleFactor=scale,mobile=False))
     row=js("""(async()=>{
       const q=id=>document.getElementById(id),cards=q('cards').children,frames=q('frames').children;
       const displayed=async id=>{
         const i=q(id), url=i.src;
         if(!url.startsWith('file:'))throw Error('not local');
         // A click may synchronously supersede several previous source assignments.
         // Decode only the image selected after Chromium's current paint update.
         await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
         if(url!==i.src)throw Error('selection changed before decode');
         try{await i.decode()}catch(error){
          throw Error([error.name,id,i.getAttribute('src'),i.currentSrc,i.complete,i.naturalWidth].join(' / '));
         }
         if(!i.complete||i.currentSrc!==url||i.src!==url||i.naturalWidth!==2160||i.naturalHeight!==3840)throw Error('stale or incorrect picture '+url);
       };
       let checks=0;
       for(const card of (innerWidth===320?Array.from(cards):[cards[0]])){
        card.click();
        for(const frame of (innerWidth===320?Array.from(frames):[frames[1]])){
         frame.click();
         for(const pair of (innerWidth===320?[...q('matrix').querySelectorAll('button'),q('raw')]:[q('raw')])){
          pair.click();
          await Promise.all(['left','right'].map(displayed));
          if(q('compare').classList.contains('changed')!==(pair===q('raw')))throw Error('mismatch');
          checks++;
         }
        }
       }
       cards[0].click();frames[1].click();q('zoom').click();if(!document.querySelector('figure.zoom'))throw Error('zoom');
       q('zoom').click();await Promise.all(['left','right'].map(displayed));
       return [location.protocol,document.documentElement.scrollWidth,checks,q('note').textContent,q('matrix').children.length];
     })()""")
     check(row[:2]==['file:',w] and row[2]==(9*(1+row[4]//2) if w==320 else 1) and not row[3] and row[4] in (6,12),row)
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
