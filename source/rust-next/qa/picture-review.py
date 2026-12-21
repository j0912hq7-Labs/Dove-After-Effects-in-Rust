"""Verifies the four comparison controls against every local 4K frame. Uses a new test profile."""
import json,os,re,subprocess,time,sys,base64,hashlib
from pathlib import Path
from websockets.sync.client import connect
EDGE=Path('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')
def check(q,why):
 if not q:raise ValueError(str(why))
def run():
 f=Path(sys.argv[1]).resolve(strict=True)
 check(f.name=='index.html' and (f.parent/'check.json').is_file() and f.as_uri().startswith('file:'),'wrong fixture')
 root=Path(sys.argv[2]).resolve(); lab=Path(r'D:\DoveLab\RN20261219\chocolat\temp').resolve(strict=True)
 check(root.parent==lab and re.fullmatch(r'compare-check-\d+',root.name) and not root.exists(),'new QA directory required')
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
    while not js('document.readyState==="complete" && document.querySelectorAll("#cards button").length===4'):
     check(time.monotonic()<until,'page did not load')
     time.sleep(.05)
    for w,h,scale in [(330,830,1),(620,880,1),(1280,1030,1)]:
     call('Emulation.setDeviceMetricsOverride',dict(width=w,height=h,deviceScaleFactor=scale,mobile=False))
     report['rows'].append(js("""(async()=>{
       let b=document.documentElement;
       if(b.scrollWidth>innerWidth||!q('fail').hidden||model.blocks.length!==4)throw Error('overflow '+b.scrollWidth);
       return [innerWidth,b.scrollWidth,b.scrollHeight];
     })()"""))
    report['cards']=[]
    for n in range(4):
     result=js("""(async()=>{
        const n="""+str(n)+""",c=model.blocks[n],pause=ms=>new Promise(r=>setTimeout(r,ms));
        tabs[n].click();
        let checks=0;
        const verify=async name=>{
          const a=q(name),url=new URL(c.data[i][name==='old'&&raw?'raw':name],location.href).href;
          await a.decode();
          if(a.src!==url||a.parentElement.href!==url||a.naturalWidth!==2160||a.naturalHeight!==3840||!q('fail').hidden)throw Error('source '+url);
          checks++;
        };
        for(const b of frames){
          b.click();await Promise.all([verify('old'),verify('current')]);
        }
        q('source').click();if(!raw)throw Error('original');await verify('old');q('source').click();
        q('toggle').click();
        for(let j=0;j<60&&q('movie').readyState<2;j++)await pause(60);
        await pause(160);
        const v=q('movie'),actual=v.currentTime;
        if(v.error||v.videoWidth!==1080||v.videoHeight!==960||!v.loop||v.paused||!v.currentSrc.endsWith(c.video)||!q('fail').hidden)throw Error('playback '+c.id);
        q('toggle').click();q('next').click();if(i!==0)throw Error('next');
        q('previous').click();if(i!==10)throw Error('previous');
        return {key:c.id,checks,actual,changed:c.changed};
     })()""")
     check(result['checks']==23,result)
     report['cards'].append(result)
     for tick in [[61],[61],[61,63,64,65],[58,59,60,61,62,63]][n]:
      js("""(async()=>{frames["""+str(tick-56)+"""].click();await Promise.all([q('old').decode(),q('current').decode()]);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));return true})()""")
      data=call('Page.captureScreenshot',dict(format='png',captureBeyondViewport=True,clip=dict(x=0,y=0,width=1280,height=js('document.documentElement.scrollHeight'),scale=1)))['data']
      (root/(result['key']+'-'+str(tick)+'.png')).write_bytes(base64.b64decode(data))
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

