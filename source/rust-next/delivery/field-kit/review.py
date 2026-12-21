"""Read-only, standard-library inspector. Never executes returned scripts, Node or AE."""
import argparse, hashlib, io, json, math, re, stat, sys, zipfile, zlib
from pathlib import Path
sys.dont_write_bytecode=True
FRAMES=[48,58,59,60,61,62,72]
QUESTIONS=['panel','normal','control','history','reopen','smooth','isolation','hostArch','fresh','repeat','upgrade','disable','restore','rollback']
CODES={'OK','SENT','FORMAT','CANCEL','PANEL','AE','PROJECT','DIAGNOSTIC','SESSION','OUTPUT','WRONG_FILE','SCOPE',
       'LAYERS','SEQUENCE','FRAME','INTERRUPTED','OTHER','UNTESTED'}
HEX=r'[a-f0-9]{64}'
def check(v,why):
    if not v: raise ValueError(why)
def fields(value,names):
    check(type(value)==dict and set(value)==set(names.split()),'Missing or unexpected fields')
def sha(blob):return hashlib.sha256(blob).hexdigest()
def exact(p,size,folder=False):
    s=p.lstat()
    check(not p.is_symlink() and not(getattr(s,'st_file_attributes',0)&1024),'Links and reparse points are not accepted')
    if folder:
        check(stat.S_ISDIR(s.st_mode),'Directory expected')
        return
    check(stat.S_ISREG(s.st_mode) and s.st_nlink==1 and 0<s.st_size<=size,'Not a single regular file or size outside limit')
    with p.open('rb') as f: blob=f.read(size+1)
    check(len(blob)==s.st_size,'File changed during read')
    return blob
def json_bytes(raw):
    def unique(entries):
        check(len(entries)==len(dict(entries)),'Duplicate JSON key')
        return dict(entries)
    def fail(_):raise ValueError('Non-finite JSON number')
    return json.loads(raw,object_pairs_hook=unique,parse_constant=fail)
def trusted_kit(file,expected):
    blob=exact(file,4*1024*1024)
    check(re.fullmatch(HEX,expected) and sha(blob)==expected,'Use the SHA-256 of the separately verified field ZIP')
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        files=z.infolist()
        check(len(files)==7 and len({x.filename for x in files})==7 and
              all(x.compress_type==zipfile.ZIP_STORED and x.file_size<=2*1024*1024 and
                  re.fullmatch(r'Dove-Field-[a-f0-9]{8}-(Mac|Windows-x64)/[A-Za-z0-9. -]+',x.filename)
                  for x in files),'Unexpected kit layout')
        prefix=files[0].filename.split('/')[0]+'/'
        raw=z.read(prefix+'binding.json')
        m=json_bytes(raw)
        fields(m,'schema platform identity payload releaseSHA256 photoSHA256 nodeFiles nodeVersion files')
        i=m['identity']
        check(m['schema']=='dove-field-kit-1' and i['bundleId']=='com.local.dove.rust' and i['version']=='3.4.0'
              and re.fullmatch('[0-9a-f]{8}',i['content']) and m['platform'] in ('win','mac')
              and re.fullmatch(HEX,m['releaseSHA256']),'Invalid binding')
        ext='command' if m['platform']=='mac' else 'cmd'
        check(prefix=='Dove-Field-'+i['content']+'-'+('Mac/' if ext=='command' else 'Windows-x64/'),'Target mismatch')
        canonical={'binding.json','field.cjs','ae.txt','ReadMe.html','coffee.png','01-Start.'+ext,'02-Collect.'+ext}
        check({x.filename for x in files}=={prefix+n for n in canonical},'Kit file names')
        for n,h in m['files'].items():check(sha(z.read(prefix+n))==h,'Embedded tool checksum')
        for n in ('01-Start.','02-Collect.'):
            info=z.getinfo(prefix+n+ext)
            check(sha(raw).encode() in z.read(info),'Starter binding')
            if ext=='command':check((info.external_attr>>16)&0o111==0o111,'Mac launcher is not executable')
        return m,sha(raw)
def picture(raw,kind):
    native=kind=='native'
    w,h=(640,360) if native else (600,400)
    check(raw[:8]==b'\x89PNG\r\n\x1a\n','Not a PNG')
    pos=8;parts=[];blocks=0;depth=0
    def number(x):return int.from_bytes(raw[x:x+4],'big')
    while pos+12<=len(raw):
        n=number(pos);end=pos+n+12;blocks+=1
        tag=raw[pos+4:pos+8]
        check(blocks<=4096 and end<=len(raw) and zlib.crc32(raw[pos+4:end-4])==number(end-4),'PNG block or CRC')
        if tag==b'IHDR':
            check(pos==8 and n==13 and number(pos+8)==w and number(pos+12)==h and raw[pos+18:pos+21]==bytes(3),'PNG header')
            depth=raw[pos+16];channels={0:1,2:3,4:2,6:4}.get(raw[pos+17],0)
            check(channels and depth in (8,16) and (channels>=3 if native else depth==(8 if kind=='mask' else 16)),'Image format')
        elif tag==b'IDAT':parts.append(raw[pos+8:end-4])
        elif tag==b'IEND':
            check(n==0 and end==len(raw),'Trailing PNG content')
            break
        else:raise ValueError('Report PNG contains extra data')
        check(depth,'First PNG block')
        pos=end
    else:raise ValueError('Incomplete PNG')
    check(depth and parts,'Missing PNG data')
    size=depth//8;bpp=channels*size;stride=w*bpp+1
    codec=zlib.decompressobj()
    data=bytearray(codec.decompress(b''.join(parts),stride*h+1))
    check(len(data)==stride*h and codec.eof and not codec.unused_data and not codec.unconsumed_tail,'Compressed image length')
    bins=set();low=1.;high=total=squares=area=0.;opaque=True
    # Only 8/16-bit grayscale and RGB(A) are needed. No platform image libraries.
    def value(j):
        return data[j]/255 if size==1 else (256*data[j]+data[j+1])/65535
    for y in range(h):
        row=stride*y;mode=data[row]
        check(mode<=4,'PNG row predictor')
        if mode:
            for j in range(row+1,row+stride):
                a=data[j-bpp] if j>row+bpp else 0
                b=data[j-stride] if y else 0
                c=data[j-bpp-stride] if j>row+bpp and y else 0
                if mode==1:pred=a
                elif mode==2:pred=b
                elif mode==3:pred=(a+b)//2
                else:
                    pa,pb,pc=abs(b-c),abs(a-c),abs(a+b-2*c)
                    pred=a if pa<=pb and pa<=pc else b if pb<=pc else c
                data[j]=(data[j]+pred)&255
        for j in range(row+1,row+stride,bpp):
            l=value(j) if channels<=2 else .2126*value(j)+.7152*value(j+size)+.0722*value(j+2*size)
            if channels%2==0 and value(j+bpp-size)<.999:opaque=False
            low=min(low,l);high=max(high,l);total+=l;squares+=l*l;area+=int(l>=.5)
            bins.add(math.floor(255*l+.5+1e-9))
    mean=total/(w*h);std=math.sqrt(max(0,squares/(w*h)-mean*mean));coverage=area/(w*h)
    valid=opaque if native else (low<.15 and high>.85 and .005<=coverage<=.995 if kind=='mask'
                                  else high-low>=.1 and std>=.01 and len(bins)>=16)
    patch=None
    if native:
        r,g,b=value(1),value(1+size),value(1+2*size)
        count=sx=sy=0
        for y in range(4,h,8):
            for x in range(4,w,8):
                offset=y*stride+1+x*bpp
                if max(abs(value(offset)-r),abs(value(offset+size)-g),abs(value(offset+2*size)-b))>.1:
                    count+=1;sx+=x;sy+=y
        patch=[math.floor(v*255+.5) for v in (r,g,b)]+[count,sx,sy]
    return dict(ok=valid,width=w,height=h,depth=depth,mean=mean,std=std,min=low,max=high,patch=patch,
                coverage=coverage,bins=len(bins),opaque=opaque,sha256=sha(raw))
def roughly(a,b):
    return type(a) in (int,float) and math.isfinite(a) and abs(a-b)<=1e-8
def compare_stats(row,stats):
    check(type(row)==dict and row.keys()==stats.keys(),'Image statistic keys')
    for k,v in stats.items():
        check(roughly(row[k],v) if type(v)==float else (type(row[k])==type(v) and row[k]==v),'Image statistic mismatch: '+k)
def verify_platform(program,m):
    mac=m['platform']=='mac'
    fields(program,'node arch machine os launcher translated'+(' arm nodeTranslated system' if mac else ''))
    p=program
    check(p['node']==m['nodeVersion'] and p['arch'] in m['nodeFiles'] and re.fullmatch('[0-9.]{1,48}',p['os']),'Node or operating system')
    if mac:
        check(p['launcher'] in ('arm64','x86_64') and p['arm'] in ('0','1','unknown') and p['nodeTranslated'] in ('0','unknown')
           and p['translated'] in ('0','1','unknown') and re.fullmatch(r'\d+(\.\d+){0,3}',p['system']),'Mac attributes')
        arm=p['arm']=='1' or p['translated']=='1' or p['launcher']=='arm64' or p['machine']=='arm64'
        check(p['arch']==('arm64' if arm else 'x64') and p['machine']==('arm64' if arm else 'x86_64'),'Mac architecture')
        return 'apple-silicon' if arm else 'intel-mac'
    check(p['arch']=='x64' and p['machine']=='x86_64' and p['launcher']=='cmd' and p['translated']=='n/a','Windows architecture')
    return 'windows-x64'
def runtime(checks,m,imgs):
    keys={'install','wasm','mask','depth','after'}
    check(type(checks)==dict and (set(checks)==keys or (set(checks)=={'install'} and not checks['install']['ok'])),'Probe set')
    expected_count=len(m['payload'])
    for k,c in checks.items():
        check(type(c['ok'])==bool and type(c['ms'])==int and 0<=c['ms']<=86400000,'Invalid duration or status')
        keys0='ok ms'
        if not c['ok']:
            keys0+=' error'
            check(re.fullmatch(r'[A-Z_]{2,35}',c['error']),'Invalid failure code')
        if c['ok'] and k in ('install','after'):
            keys0+=' count';check(c['count']==expected_count,'Payload count mismatch')
        if k=='wasm' and c['ok']:
            keys0+=' coreABI audioABI hints vision probes'
            probes=[dict(cut=v,sample=1600*(v+2),candidate=v+2,peaks=[v+1,v+2,v+3],silence=True) for v in (37,153)]
            check(c['probes']==probes and c['coreABI']==10001 and c['audioABI']==10005 and c['vision'] is True and
               c['hints']==('loaded' if 'wasm/audio-hints.wasm' in m['payload'] else 'absent'),'WASM/probe contract drift')
        if k in ('mask','depth') and k+'.png' in imgs:
            keys0+=' imageSHA256 backend';s=imgs[k+'.png']
            check(s['sha256']==c['imageSHA256'] and c['ok']==s['ok'] and
             re.fullmatch('vision|coreml|unspecified|onnx-(cpu|gpu|cuda|dml|directml|cpu-fallback)',c['backend']),'Model proof')
            check(c['ok'] or c['error']=='IMAGE_RANGE','Failure code for image')
        elif k in ('mask','depth'):check(not c['ok'] and c['error']!='IMAGE_RANGE','Missing inference PNG')
        fields(c,keys0)
    check(all(k[:-4] in checks for k in imgs if k in ('mask.png','depth.png')),'Unclaimed inference image')
    return all(c['ok'] for c in checks.values())

def host(ae,imgs,native):
    check(type(ae)==list and len(ae)==3,'Host stages')
    seen=True
    for n,a in enumerate(ae,1):
        fields(a,'step code ae sessionConfirmed cut frames')
        check(a['code'] in CODES and type(a['step'])==int and a['step']==n and re.fullmatch('[0-9.]{1,24}',a['ae']) and
           a['sessionConfirmed'] is (a['code'] in ('OK','SENT')) and all(type(a[k])==int and 0<=a[k]<=9999999999 for k in ('cut','frames')),'Host receipt')
        if a['code'] in ('OK','SENT'):
            check(a['code']==('OK' if n==1 else 'SENT'),'Submission is not image verification')
            check(seen and a['ae']==ae[0]['ae'] and int(a['ae'].split('.')[0])>=22,'AE continuity')
            if n==3:check(a['cut']==60 and a['frames']==12,'Anchor or span')
            else:check(a['cut']==0 and a['frames']==0,'Unexpected early effect')
        else:seen=False
    actual={n for n in imgs if n not in ('mask.png','depth.png')}
    allowed={side+'-'+str(f)+'.png' for side,i in [('Before',1),('After',2)] if ae[i]['code']=='SENT' for f in FRAMES}
    check(not actual or actual==allowed,'Incomplete native PNGs')
    if not seen or not actual:
        check(native is None,'Partial host test cannot claim native metrics')
        return 'unverified'
    fields(native,'frames delta controlled ok')
    delta=[imgs['After-'+str(f)+'.png']['mean']-imgs['Before-'+str(f)+'.png']['mean'] for f in FRAMES]
    controlled=True
    for f in FRAMES:
        r,_,b,n,x,y=imgs['Before-'+str(f)+'.png']['patch']
        match=(55<=n<=110 and (b-r if f<60 else r-b)>15 and abs(y/n-(103 if f<60 else 257))<=6
              and abs(x/n-(73+494*f/120 if f<60 else 567-494*f/120))<=8)
        controlled=controlled and match
    check(native['controlled'] is controlled,'Synthetic scene identity mismatch')
    passed=(controlled and all(imgs[n]['opaque'] for n in actual) and delta[3]>=.05 and
            abs(delta[3]-max(delta[1:-1]))<=.005 and abs(delta[0])<=.005 and abs(delta[-1])<=.005)
    check(native['frames']==FRAMES and type(native['delta'])==list and len(native['delta'])==7 and
        all(roughly(a,b) for a,b in zip(native['delta'],delta)) and native['ok'] is passed,'Frame scoring mismatch')
    return 'pass' if passed else 'fail'
def inspect(directory,m,binding_digest,receipt=None):
    exact(directory,0,True)
    for p in directory.parents:exact(p,0,True)
    raw=exact(directory/'field.json',65536)
    doc=json_bytes(raw)
    fields(doc,'schema id content platform releaseSHA256 bindingSHA256 program checks macSecurity finalInstall ae manual native images')
    i=m['identity'];t=doc['id']
    check(doc['schema']=='dove-field-report-1' and doc['content']==i['content'] and doc['platform']==m['platform']
          and doc['releaseSHA256']==m['releaseSHA256'] and doc['bindingSHA256']==binding_digest
          and re.fullmatch(r'\d{14}-[a-f0-9]{12}',t),'Wrong release, kit, or run')
    platform=verify_platform(doc['program'],m)
    check(directory.name=='-'.join([i['content'],m['platform'],doc['program']['arch'],t]),'Keep original report folder name')
    imgs=doc['images']
    check(type(imgs)==dict and len(imgs)<=16 and all(re.fullmatch(r'(mask|depth|(Before|After)-(48|58|59|60|61|62|72))\.png',n) for n in imgs),'Unrecognized image')
    permitted={'SHA256SUMS.txt','field.json'}|set(imgs)
    check({f.name for f in directory.iterdir()}==permitted,'Unlisted files in report')
    sums=exact(directory/'SHA256SUMS.txt',4096)
    if receipt:check(sha(sums)==receipt,'Mismatch with separately noted receipt digest')
    expected={'field.json':sha(raw)}
    measured={}
    for n in sorted(imgs):
        data=exact(directory/n,4*1024*1024);expected[n]=sha(data)
        v=picture(data,'native' if '-' in n else n[:-4])
        compare_stats(imgs[n],v)
        measured[n]=v
    check(sums==''.join(expected[n]+'  '+n+'\n' for n in sorted(expected)).encode('ascii'),'Report checksums')
    machine_pass=runtime(doc['checks'],m,measured)
    mac=doc['macSecurity']
    if m['platform']=='mac' and doc['checks']['install']['ok']:
        fields(mac,'ok files');files=mac['files'];fields(files,'arm64 x64 helper')
        ok=True
        for a in files.values():
            fields(a,'mode executable verified described adhoc quarantined')
            check(re.fullmatch('[0-7]{1,4}',a['mode']) and all(type(a[k])==bool for k in ('executable','verified','adhoc','described'))
             and (type(a['quarantined'])==bool or a['quarantined'] is None),'Mac status')
            ok=ok and (a['mode']=='755' and a['executable'] and a['verified'] and a['described']
              and a['quarantined'] is not None and not (a['adhoc'] and a['quarantined']))
        check(mac['ok'] is ok,'Mac signature status')
        if not ok:check(not any(doc['checks'][k]['ok'] for k in ('mask','depth')),'Models after blocked signing check')
        machine_pass=machine_pass and ok
    else:check(mac is None,'Unexpected Mac records')
    fi=doc['finalInstall']
    check(type(fi['ok'])==bool,'Recheck status')
    if fi['ok']:
        fields(fi,'ok count');check(fi['count']==len(m['payload']),'Final inventory count')
    else:
        fields(fi,'ok error');check(re.fullmatch('[A-Z_]{2,35}',fi['error']),'Final inventory error')
    machine_pass=machine_pass and fi['ok']
    pixel=host(doc['ae'],measured,doc['native'])
    if doc['ae'][0]['code']=='OK':check(doc['checks'].get('after',{}).get('ok') and doc['checks'].get('wasm',{}).get('ok')
        and (mac is None or mac['ok']),'Host work after failed file check')
    if m['platform']=='mac' and int(doc['program']['system'].split('.')[0])<14:
        check(not any(doc['checks'].get(k,{}).get('ok') for k in ('mask','depth')),'Unsupported model system')
    manual=doc['manual'];fields(manual,' '.join(QUESTIONS))
    check(all(v in ('pass','fail','blocked','untested') for v in manual.values()),'Manual checklist')
    return dict(schema='dove-field-review-1',integrity='verified',content=i['content'],platform=platform,run=t,
        kitBindingSHA256=binding_digest,releaseSHA256=m['releaseSHA256'],receiptSHA256=sha(sums),
        independentlyNoted=bool(receipt),program=doc['program'],runtime='pass' if machine_pass else 'fail',
        probes={k:(c.get('backend') or 'ok') if c['ok'] else c['error'] for k,c in doc['checks'].items()},
        finalInstall=fi,macSecurity=mac,panel=doc['ae'][0]['code'],aeVersion=doc['ae'][0]['ae'],steps=[a['code'] for a in doc['ae']],native=pixel,
        manual=manual,manualFollowUp=[k for k in QUESTIONS if manual[k]!='pass'],
        qualification='limited workflow only; reports are self-recorded, not signed, not full release acceptance')
def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--kit',type=Path,required=True,help='Trusted field ZIP retained by the tester or packager')
    ap.add_argument('--kit-sha256',required=True,help='Field ZIP digest from trusted preparation record')
    ap.add_argument('--report',type=Path,required=True,help='Original Reports child folder')
    ap.add_argument('--receipt-sha256',help='Optional separately recorded digest printed at collection')
    a=ap.parse_args()
    m,d=trusted_kit(a.kit,a.kit_sha256.lower())
    r=inspect(a.report.absolute(),m,d,a.receipt_sha256.lower() if a.receipt_sha256 else None)
    print(json.dumps(r,ensure_ascii=False,indent=2))
    if r['runtime']!='pass' or r['native']!='pass' or r['manualFollowUp']:return 2
    return 0
if __name__=='__main__':
    try:sys.exit(main())
    except (OSError,ValueError,TypeError,KeyError,IndexError,zipfile.BadZipFile,zlib.error,RecursionError,OverflowError) as exc:
        print('Invalid or inconsistent evidence:',exc,file=sys.stderr)
        sys.exit(1)
