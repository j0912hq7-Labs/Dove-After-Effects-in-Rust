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
    call('Page.navigate',{'url':f.as_uri()})
    until=time.monotonic()+10
    while not js('document.readyState==="complete" && document.querySelectorAll("#frames button").length===3'):
     check(time.monotonic()<until,'page did not load')
     time.sleep(.05)
    for w,h,scale in [(320,790,1),(390,820,1),(768,900,1),(960,830,1.25),(1380,930,1)]:
     call('Emulation.setDeviceMetricsOverride',dict(width=w,height=h,deviceScaleFactor=scale,mobile=False))
     row=js("""(async()=>{
     await document.fonts.ready;
     const link=[...document.querySelectorAll('figure a')],buttons=[...document.querySelectorAll('#frames button')],q=id=>document.getElementById(id);
     const pause=()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
     const metrics=[];
     for(const i of [0,2,1]){
      buttons[i].click();await Promise.all([...document.images].map(x=>x.decode()));await pause();
      const selected=buttons[i].getAttribute('aria-pressed')==='true';
      if(!selected||q('pair').classList.contains('loading')||q('flag').textContent)throw Error('not ready');
      if(![...document.images].every((v,k)=>v.src===link[k].href&&v.src.startsWith('file:')&&v.src.endsWith('-'+(61+i)+'.png')&&v.naturalWidth===2160&&v.naturalHeight===3840))throw Error('source mismatch');
      function active(){return [...document.querySelectorAll('canvas')].map(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(n=>n!==0));}
      q('mask').click();const shown=active();q('plain').click();let hidden=active();
      if(!shown[0]||shown[1]||hidden[0]||hidden[1])throw Error('indicator');
      q('mask').click();metrics.push(+document.querySelector('figure strong').textContent.replace(/[^0-9]/g,''));
     }
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft'}));await pause();const prev=buttons[0].getAttribute('aria-pressed');
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));await Promise.all([...document.images].map(x=>x.decode()));await pause();
     return [location.protocol,document.documentElement.scrollWidth,metrics,prev,buttons[1].getAttribute('aria-pressed'),q('flag').textContent]})()""")
     check(row==['file:',w,[2110,1578,5273],'true','true',''],row)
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
