"""Decode a locally supplied recording of the controlled AE viewer. No desktop, host or network APIs."""
import argparse, collections, fractions, hashlib, importlib.util, json, math, os, re, statistics, subprocess, sys, tempfile
from pathlib import Path
sys.dont_write_bytecode=True
def module():
    fp=Path(__file__).with_name('gop-fixture.py');spec=importlib.util.spec_from_file_location('gop_fixture',fp)
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod
kit=module();np=kit.np;check=kit.check
MEDIA=kit.LEDGER/'gop-audit'/'labels-v1'
MEDIA_SHA='a3e34456369af2d6392494a7b9123118ae470b49f01f78b4fb4796867d70483c'
LAB=kit.LAB/'ae501'/'pending'/'gop'
DEFAULT=kit.DEFAULT
W,H=320,180
# Sample the interior of both bars, avoiding resampled outline pixels.
PX=np.array([x//2 for x in kit.POSITIONS])[None,:,None,None]+np.arange(-3,3)[None,None,None,:]
PY=np.array([11,168])[:,None,None,None]+np.arange(-2,3)[None,None,:,None]
GRID=np.array([1<<n for n in reversed(range(10))])
CONFIG=dict(minContrast=54,minBalance=.67,minChannelSpan=46,goldMass=[80,430],ringMean=.32,ringContrast=.20,centerPx=3.7,stableMs=150)
def readcode(rgb):
    v=rgb[PY,PX].mean(axis=(2,3))
    gray=v.mean(axis=2)
    dif=gray[0]-gray[1];amp=np.abs(dif)
    lo=float(amp.min());median=float(np.median(amp));balance=lo/max(median,1)
    def bad(code):
        return None,code,round(lo,1),round(balance,3)
    if lo<CONFIG['minContrast']:return bad('contrast')
    if balance<CONFIG['minBalance']:return bad('mixed')
    word=(dif>0).astype(int);g=int(word[3:13]@GRID)
    i=g
    while g:g>>=1;i^=g
    if i>=kit.N or word.tolist()!=kit.bits(i):return bad('sync-or-parity')
    black=np.median(np.minimum(v[0],v[1]),axis=0)
    span=np.median(np.maximum(v[0],v[1]),axis=0)-black
    if np.min(span)<CONFIG['minChannelSpan']:return bad('color-range')
    x,y=kit.target(i)
    a=x//2-15;b=y//2-15;roi=rgb[b:b+30,a:a+30,:].astype('float32')
    r,g,c=np.moveaxis((roi-black)/span,2,0)
    # The stimulus is a hollow 44px square with a 28px interior. Chroma
    # subsampling and scaling can move a binary pixel threshold, so compare
    # its continuous color response on the ring against the inner and outer
    # background, and check its centroid independently.
    weight=np.clip(.8*(r-c)+.6*(g-c)-.10,0,1)
    weights=weight.sum()
    if not CONFIG['goldMass'][0]<=weights<=CONFIG['goldMass'][1]:return bad('landmark')
    radius=np.maximum(np.abs((np.arange(30)[None,:]+a+.5)*2-x),np.abs((np.arange(30)[:,None]+b+.5)*2-y))
    on=weight[(radius>=15)&(radius<=21)].mean()
    off=max(weight[radius<=9].mean(),weight[radius>=26].mean())
    if on<CONFIG['ringMean'] or on-off<CONFIG['ringContrast']:return bad('shape')
    cx=(weight.sum(axis=0)@np.arange(30))/weights
    cy=(weight.sum(axis=1)@np.arange(30))/weights
    err=math.hypot((a+cx+.5)*2-x,(b+cy+.5)*2-y)
    if err>CONFIG['centerPx']:return bad('landmark')
    return i,'ok',round(lo,1),round(balance,3)
def bounds(raw,w,h):
    if raw=='full':return [0,0,w,h]
    check(re.fullmatch(r'[0-9]{1,5}(,[0-9]{1,5}){3}',raw),'ROI needs x,y,width,height')
    x,y,a,b=map(int,raw.split(','))
    check(a>=128 and b>=72 and x+a<=w and y+b<=h,'ROI outside recorded picture or too small')
    return [x,y,a,b]
def inspect_video(ff,video,roi):
    fp=ff.with_name('ffprobe'+ff.suffix)
    # No user labels, file paths, tags, text tracks or audio are retained.
    header=kit.run(fp,['-v','error','-threads','1','-protocol_whitelist','file','-select_streams','v:0',
                 '-show_entries','stream=width,height,avg_frame_rate,duration,codec_name,time_base','-of','json',video])
    s=json.loads(header)['streams'][0]
    w,h=s['width'],s['height'];check(128<=w<=4096 and 72<=h<=4096 and w*h<=9000000,'Recording dimensions')
    check(s['codec_name'] in ('h264','hevc','ffv1','prores','vp9','av1','mpeg4','mjpeg','png','rawvideo','qtrle'),'Video format')
    rate=float(fractions.Fraction(s['avg_frame_rate']))
    check(1<=rate<=240,'Unsupported recording rate')
    if 'duration' in s:check(0<float(s['duration'])<=180,'Maximum 180 seconds')
    x,y,a,b=bounds(roi,w,h)
    text=kit.run(fp,['-v','error','-threads','1','-protocol_whitelist','file','-select_streams','v:0',
       '-read_intervals','%+#30001','-show_frames','-show_entries','frame=best_effort_timestamp','-of','json',video])
    frames=json.loads(text)['frames'];check(2<=len(frames)<=30000,'Recording frame count')
    tb=fractions.Fraction(s['time_base']);origin=int(frames[0]['best_effort_timestamp'])
    pts=[round(float((int(r['best_effort_timestamp'])-origin)*1000*tb),4) for r in frames]
    gaps=[b-a for a,b in zip(pts,pts[1:])]
    check(min(gaps)>0 and pts[-1]<=180000,'Non-monotone timestamps or too long')
    interval=statistics.median(gaps);check(1.5<=interval<=1250,'Timestamp scale')
    vf=f'crop={a}:{b}:{x}:{y}:exact=1,scale={W}:{H}:flags=bilinear,format=rgb24'
    cmd=[*kit.common(ff),'-protocol_whitelist','file','-noautorotate','-i',str(video),'-map','0:v:0',
         '-vf',vf,'-fps_mode','passthrough','-threads','1','-f','rawvideo','pipe:1']
    rows=[];size=W*H*3
    with subprocess.Popen(cmd,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL) as proc:
        for t in pts:
            image=proc.stdout.read(size)
            check(len(image)==size,'Output frame count or crop')
            index,reason,contrast,balance=readcode(np.frombuffer(image,dtype='uint8').reshape(H,W,3))
            rows.append(dict(ms=t,index=index,code=reason,contrast=contrast,balance=balance))
        check(not proc.stdout.read(1) and proc.wait(timeout=30)==0,'Extra output frame')
    return dict(size=[w,h],roi=[x,y,a,b],rate=s['avg_frame_rate'],timeBase=s['time_base'],medianDt=round(interval,4),
       count=len(rows),firstPTS=origin,lastMs=pts[-1],maxGap=round(max(gaps),4),rows=rows)
def validate_events(events,last):
    check(type(events)==list and 1<=len(events)<=100,'Event count')
    out=[]
    for e in events:
        check(type(e)==dict and set(e)<={'begin','end','kind','target','input','clock'},'Event keys')
        q=dict(e);kind=q['kind']
        check(kind in ('observe','play','backwards','cold','jump','stop'),'Event kind')
        check(all(type(q[k]) in (float,int) and math.isfinite(q[k]) for k in ('begin','end')),'Finite timing')
        check(0<=q['begin']<q['end']<=last+.0001,'Window outside video')
        if kind in ('cold','jump','stop'):
            check(type(q.get('target'))==int and 61<=q['target']<=1020,'Use local comp frames 61–1020 for reverse section')
            q['source']=1020-q['target']
            check(q.get('clock','absent') in ('absent','estimate','same-pts'),'Clock')
            if 'input' in q:
                check(q.get('clock') in ('estimate','same-pts') and type(q['input']) in (float,int)
                     and q['begin']<=q['input']<q['end'],'Input timing domain')
            else:check(q.get('clock','absent')=='absent','Missing input')
        else:check(not any(k in q for k in ('input','target','clock')),'Moving interval has no stop target')
        out.append(q)
    return out
def evaluate(frames,ev,gap):
    seq=[r for r in frames if ev['begin']<=r['ms']<ev['end']]
    check(len(seq)>=2,'Need at least two recorded samples per event')
    gap_limit=gap*1.8
    holes=[];changes=[];runs=[]
    for i,x in enumerate(seq):
        n=x['index'];t=x['ms']
        if i:
            prev=seq[i-1];diff=t-prev['ms']
            if diff>gap_limit:holes.append([prev['ms'],t])
            elif n is not None and prev['index'] is not None and n!=prev['index']:
                changes.append([t,n-prev['index']])
        if not runs or runs[-1]['source']!=n or t-runs[-1]['last']>gap_limit:
            runs.append(dict(source=n,first=t,last=t,frames=1))
        else:runs[-1]['last']=t;runs[-1]['frames']+=1
    def length(row):return round(row['last']-row['first'],4)
    known=[r for r in runs if r['source'] is not None]
    span=max(known,key=length) if known else None
    report=dict(event=ev,sampled=len(seq),decoded=sum(r['index'] is not None for r in seq),distinct=len({x['source'] for x in known}),
      recordingGaps=holes,longestRepeatedLowerBoundMs=length(span) if span else None,longestRun=span,
      unreadableRuns=len(runs)-len(known),changes=len(changes))
    if ev['kind'] in ('play','backwards'):
        # In the remapped section, normal playback decrements source ID by one per comp frame.
        direction=-1 if ev['kind']=='play' else 1
        report.update(opposite=[z for z in changes if z[1]*direction<0],
             jumps=[z for z in changes if abs(z[1])>1],holdsOver100ms=[z for z in known if length(z)>100])
    if 'source' in ev:
        start=ev.get('input',ev['begin']);want=ev['source']
        after=[x for x in seq if x['ms']>=start]
        hit=next((x['ms'] for x in after if x['index']==want),None)
        rebound=next((x['ms'] for x in after if hit is not None and x['ms']>hit and x['index'] is not None and x['index']!=want),None)
        tail=runs[-1];tailStart=max(start,tail['first'])
        stable=tail['source']==want and tail['last']-tailStart>=CONFIG['stableMs'] and tail['frames']>=3
        previous=next((x for x in reversed(frames) if x['ms']<start),None)
        present=previous is not None and previous['index']==want
        actual=ev.get('clock')=='same-pts' and 'input' in ev and not present
        report.update(firstSeenMs=hit,reboundMs=rebound,settled=stable,targetAlreadyVisible=present,
          settledFromMs=tailStart if stable else None,confirmedHoldMs=round(tail['last']-tailStart,4) if stable else 0,
          inputToFirstVisibleMs=round(hit-start,4) if actual and hit is not None else None,
          uncertainty='operator-declared same recording time base' if actual else ('already visible before event' if present else 'no exact input timing'))
    return report
def analyze(data,events):
    ev=validate_events(events,data['lastMs']+data['medianDt'])
    summary=[evaluate(data['rows'],e,data['medianDt']) for e in ev]
    return dict(schema='dove-gop-viewport-v1',method='visible marker evidence only; renderer, OS and recorder cannot be separated',
       thresholds=CONFIG,reasons=collections.Counter(r['code'] for r in data['rows']),events=summary,video=data)
def selftest(ff):
    check(kit.digest(MEDIA/'manifest.json')==MEDIA_SHA,'Fixture labels drift')
    source=MEDIA/'long-gop.mp4'
    check(kit.digest(source)==json.loads((MEDIA/'manifest.json').read_bytes())['files']['long-gop.mp4'],'Fixture clip changed')
    # Only synthetic fixture data. No display access. Never place these recordings beside real field observations.
    palette={};a0=700;count=100
    material=kit.run(ff,[*kit.common(ff)[1:],'-protocol_whitelist','file','-ss',f'{a0/30:.9f}','-i',source,
        '-frames:v',str(count),'-pix_fmt','rgb24','-threads','1','-f','rawvideo','pipe:1'])
    array=np.frombuffer(material,dtype='uint8').reshape(count,360,640,3)
    for i,img in enumerate(array):
        check(kit.decode(img)==a0+i,'selftest source');palette[a0+i]=img
    extra=kit.run(ff,[*kit.common(ff)[1:],'-protocol_whitelist','file','-ss',f'{205/30:.9f}','-i',source,
        '-frames:v','100','-pix_fmt','rgb24','-threads','1','-f','rawvideo','pipe:1'])
    for i,img in enumerate(np.frombuffer(extra,dtype='uint8').reshape(100,360,640,3)):
        check(kit.decode(img)==205+i,'held-out marker mismatch');palette[205+i]=img
    results=[];negatives={}
    scope=MEDIA.parent
    with tempfile.TemporaryDirectory(prefix='display-test-',dir=scope) as raw:
        tmp=Path(raw).resolve(strict=True)
        check(tmp.parent==scope and tmp.name.startswith('display-test-'),'Unsafe temporary location')
        def take(label,fps,roi,canvas,hue,sequence,quality=24):
            x,y,w,h=roi;cw,ch=canvas;out=tmp/(label+'.mp4')
            vf=f'scale={w}:{h}:flags=bicubic,{hue},pad={cw}:{ch}:{x}:{y}:color=0x35393a,format=yuv420p'
            command=[*kit.common(ff),'-f','rawvideo','-video_size','640x360','-framerate',fps,'-pixel_format','rgb24','-i','pipe:0','-an',
                    '-vf',vf,'-threads','1','-c:v','libx264','-crf',str(quality),'-preset','veryfast','-g','60','-bf','2',str(out)]
            with subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.DEVNULL) as proc:
                for value in sequence:
                    img=palette[value] if type(value)==int else value
                    proc.stdin.write(img.tobytes())
                proc.stdin.close();check(proc.wait(timeout=45)==0,'test encode')
            stream=inspect_video(ff,out,','.join(map(str,roi)))
            check(stream['count']==len(sequence),'frame lost by encoder')
            return stream,out
        configs=[
          ('native','30',[0,0,640,360],[640,360],'null'),
          ('fractional','30000/1001',[108,52,492,278],[802,466],'eq=gamma=1.12:saturation=0.87:contrast=0.91'),
          ('laptop','60',[84,118,320,180],[640,400],'colorchannelmixer=rr=0.92:gg=0.81:bb=0.72'),
          ('narrow','24000/1001',[62,54,240,136],[416,250],'eq=gamma=0.82:contrast=1.04:brightness=-0.04'),
          ('stretched','60000/1001',[110,74,438,172],[756,358],'colorchannelmixer=rr=0.70:gg=0.88:bb=1.00'),
          ('tiny','120',[32,64,160,90],[368,230],'eq=brightness=0.08:gamma=1.06:contrast=0.83'),
          ('extra-25','25',[20,30,192,108],[300,212],'eq=gamma=1.22:saturation=0.89:brightness=-0.065'),
          ('extra-50','50',[40,24,386,214],[480,278],'colorchannelmixer=rr=0.88:gg=1.02:bb=.78'),
          ('extra-90','90',[234,18,936,492],[1248,590],'eq=gamma=1.21:saturation=0.76:contrast=1.05'),
          ('new-30','30',[34,14,464,258],[598,364],'eq=gamma=.94:brightness=.052:saturation=0.79'),
          ('new-60','60000/1001',[14,48,212,122],[364,246],'colorchannelmixer=rr=.85:gg=.77:bb=.91'),
          ('new-25','25',[116,24,200,112],[438,190],'null')]
        for label,rate,roi,canvas,fx in configs:
            hz=fractions.Fraction(rate)
            sequence=[(292 if label.startswith('new') else 773 if label.startswith('extra') else 799)-int(i*30/hz) for i in range(round(2*hz))]
            data,out=take(label,rate,roi,canvas,fx,sequence)
            correct=sum(x['index']==n for x,n in zip(data['rows'],sequence))
            wrong=sum(x['index'] is not None and x['index']!=n for x,n in zip(data['rows'],sequence))
            row=dict(name=label,rate=rate,roi=roi,canvas=canvas,filter=fx,frames=len(sequence),correct=correct,wrong=wrong,
                reject=len(sequence)-correct-wrong,diagnosis=collections.Counter(x['code'] for x in data['rows']),
                minContrast=min(x['contrast'] for x in data['rows']),sha256=kit.digest(out))
            results.append(row)
            if label=='laptop':
                off=inspect_video(ff,out,'84,82,320,180')
                negatives['misplaced']=sum(x['index'] is not None for x in off['rows'])
                negatives['misplacedTotal']=off['count']
        blank=np.zeros_like(palette[744])
        stripped=palette[745].copy();stripped[112:291]=0
        bad=palette[744].copy();bad[10:36,44:86]=136
        mixed=((palette[744].astype(np.uint16)+palette[743].astype(np.uint16))//2).astype('uint8')
        mirror=palette[744][:,::-1].copy()
        filled=palette[253].copy();tx,ty=kit.target(253);filled[ty-18:ty+18,tx-18:tx+18]=kit.COLORS['gold']
        shifted=palette[261].copy();shifted[114:299]=np.roll(shifted[114:299],15,axis=1)
        seq=[x for image in (blank,mixed,stripped,bad,mirror,filled,shifted) for x in [image]*9]
        d,_=take('adversarial','30',[60,20,480,270],[600,320],'null',seq)
        negatives['badInputTotal']=len(seq)
        negatives['badInputAccepted']=sum(x['index'] is not None for x in d['rows'])
        negatives['reasons']=collections.Counter(x['code'] for x in d['rows'])
        seq=[blank]*6+[744]*3+[743]*4+[744]*19
        data,_=take('settled','60',[80,42,480,270],[690,360],'null',seq)
        event=dict(kind='stop',target=276,begin=0,end=525,input=50,clock='same-pts')
        timing=analyze(data,[event,{**event,'clock':'estimate'}])['events']
        check(timing[0]['settled'] and timing[0]['reboundMs'] is not None and timing[0]['inputToFirstVisibleMs']==50
              and timing[1]['inputToFirstVisibleMs'] is None,'rebound timing')
        existing={**event,'begin':220,'input':260}
        already=analyze(data,[existing])['events'][0]
        check(already['targetAlreadyVisible'] and already['inputToFirstVisibleMs'] is None,'Existing target treated as fresh')
        wrong=[{**event,'target':40},{**event,'input':526},{**event,'clock':'incorrect'},dict(kind='play',begin=0,end=1,target=5)]
        for ev in wrong:
            try:validate_events([ev],550)
            except ValueError:pass
            else:raise ValueError('Bad input timing accepted')
        seq=[775,774,773,773,773,773,773,773,773,769,770,769]
        data,_=take('cadence','30',[120,52,368,204],[610,316],'null',seq)
        cadence=analyze(data,[dict(kind='play',begin=0,end=395)])['events'][0]
        check(cadence['opposite'] and cadence['jumps'] and cadence['holdsOver100ms'],'missing playback faults')
    result=dict(schema='dove-gop-display-selftest-v1',scope='synthetic files only, no monitor, no AE',manifest=MEDIA_SHA,
      fixtureSHA256=kit.digest(source),ffmpegSHA256=kit.digest(ff),thresholds=CONFIG,positive=results,negative=negatives,
      stop=timing[0],faults=cadence)
    result['ok']=all(x['wrong']==0 and x['reject']==0 for x in results) and not (negatives['misplaced'] or negatives['badInputAccepted'])
    return result
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['selftest','inspect'])
    parser.add_argument('--ffmpeg',type=Path,default=DEFAULT)
    parser.add_argument('--content')
    parser.add_argument('--tag')
    parser.add_argument('--case',default='viewport')
    parser.add_argument('--roi',help='full or x,y,width,height in recorded pixels. Do not include editor UI.')
    parser.add_argument('--emit',action='store_true',help='Write a fresh JSON-only local receipt to the case directory')
    a=parser.parse_args();ff=a.ffmpeg.resolve(strict=True)
    check(re.fullmatch('[a-z][a-z0-9-]{1,20}',a.case),'case name')
    if a.action=='selftest':
        result=selftest(ff);target=MEDIA.parent/('display-'+a.case+'-simulation.json')
        out=result
    else:
        check(a.roi and re.fullmatch('[a-f0-9]{8}',a.content or '') and re.fullmatch('[a-z][a-z0-9-]{1,10}',a.tag or ''),'lab ID or ROI')
        base=LAB/a.content/a.tag
        check(base.is_dir() and base.resolve()==base and all(not p.is_symlink() for p in (base,*base.parents)),'local lab path')
        files=[base/(a.case+x) for x in ['.mp4','.mkv','.mov','.avi'] if (base/(a.case+x)).is_file()]
        check(len(files)==1 and files[0].resolve()==files[0] and files[0].stat().st_nlink==1 and files[0].stat().st_size<2**30,'Supply one local clip under 1 GiB')
        source=files[0]
        start=base/'base-start.json'
        check(start.is_file() and start.resolve()==start and start.stat().st_size<=65536,'Missing test identity')
        meta=json.loads(start.read_bytes())
        check(meta['raw']=='ae501' and meta['manifest']==MEDIA_SHA and meta['content']==a.content and meta['tag']==a.tag,'Trial mismatched')
        sha=kit.digest(source)
        media=MEDIA/'manifest.json'
        check(kit.digest(media)==MEDIA_SHA,'Unexpected media registration')
        check(sha not in json.loads(media.read_bytes())['files'].values(),'The stimulus or reference itself cannot serve as a screen recording')
        data=inspect_video(ff,source,a.roi);check(kit.digest(source)==sha,'Recording changed')
        side=base/(a.case+'.events.json');event_hash=None
        if side.exists():
            check(side.is_file() and side.resolve()==side and side.stat().st_size<=16384,'Events path')
            raw=side.read_bytes();event_hash=kit.blob(raw);events=json.loads(raw)
        else:events=[dict(kind='observe',begin=0,end=data['lastMs']+data['medianDt'])]
        result=analyze(data,events)
        result.update(sourceSHA256=sha,eventsSHA256=event_hash,content=a.content,tag=a.tag,case=a.case,manifest=MEDIA_SHA,
          evidence='operator supplied recording; no assertion of renderer frame rate or capture provenance',
          timingProvided=any(e.get('clock')=='same-pts' for e in events),
          samplingBelow30=float(fractions.Fraction(data['rate']))<30,
          startReceiptSHA256=kit.digest(start),ffmpegSHA256=kit.digest(ff))
        result['ok']=all(x['index'] is not None for x in data['rows']) and all(e.get('settled',True) and not e.get('reboundMs') and not e['recordingGaps']
                 and not e.get('opposite') and not e.get('jumps') and not e.get('holdsOver100ms') for e in result['events'])
        target=base/(a.case+'-trace.json')
        out={k:v for k,v in result.items() if k!='video'}
    result['programSHA256']=kit.digest(Path(__file__))
    if a.emit:print('New receipt',target.name,kit.persist(target,result))
    print(json.dumps(out,ensure_ascii=False,indent=2))
    if not result['ok']:return 2
    return 0
if __name__=='__main__':sys.exit(main())
