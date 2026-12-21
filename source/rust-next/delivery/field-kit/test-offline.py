"""Self-contained simulated tests. Does not inspect or modify real Adobe locations."""
import argparse, json, os, shutil, struct, subprocess, sys, tempfile, zlib
from pathlib import Path
sys.dont_write_bytecode=True
import prepare as kit
import review
check=kit.require
HERE=kit.HERE
TOKEN='20261219124500-aaaaaaaaaaaa'
def reject(fn):
    try:fn()
    except (ValueError,OSError):return
    raise RuntimeError('Negative case accepted')
def scene(frame,after):
    side=frame<60
    strength={58:32,59:56,60:90,61:58,62:31}.get(frame,0) if after else 0
    def pixel(rgb):
        return bytes([min(v+strength,255) for v in rgb]+[255])
    bg=pixel((14,54,107) if side else (104,28,36));fg=pixel((237,173,31) if side else (71,224,168))
    x=round(73+494*frame/120 if side else 567-494*frame/120);y=103 if side else 257
    base=bg*640;stripe=bg*(x-36)+fg*72+bg*(640-x-36)
    return encode(640,360,8,6,[stripe if y-36<=i<y+36 else base for i in range(360)])
def scalar(kind):
    depth=8 if kind=='mask' else 16
    raw=b''.join((round((2**depth-1)*x/599)).to_bytes(depth//8,'big') for x in range(600))
    return encode(600,400,depth,0,[raw]*400)
def encode(width,height,depth,mode,rows):
    def block(name,data):
        return struct.pack('>I',len(data))+name+data+struct.pack('>I',zlib.crc32(name+data))
    raw=b''.join(b'\x00'+r for r in rows)
    header=struct.pack('>IIBBBBB',width,height,depth,mode,0,0,0)
    return (b'\x89PNG\r\n\x1a\n'+block(b'IHDR',header)+block(b'tEXt',b'Test\0PRIVATE_NOTE')+
          block(b'IDAT',zlib.compress(raw,2))+block(b'IEND',b''))
def make_report(kind):
    source={k:kit.sha(k.encode()) for k in ['js/rust-kernel.cjs','js/audio-analysis.js','js/roto-runner.js',
        'js/vision-engine.cjs','js/png.js','js/audio-hints.js','wasm/audio.wasm','wasm/audio-hints.wasm',
        'wasm/vision.wasm','wasm/engine.wasm']}
    return dict(identity=dict(bundleId=kit.BUNDLE,version='3.4.0',content='f1e1d001',shared=len(source)),
                sha256=kit.sha(b'TEST RELEASE ONLY - '+kind.encode()),platform=kind,
                payload={**source,**{k:kit.sha(k.encode()) for k in kit.NODES[kind].values()}})
def both(work):
    data={}
    for kind in ('mac','win'):
        report=make_report(kind)
        name,pieces=kit.kit(report);z=kit.compress(name,pieces)
        check(kit.compress(*kit.kit(report))==z,'Nondeterministic')
        file=work/(name+'.zip');file.write_bytes(z)
        digest=kit.sha(z)
        m,h=review.trusted_kit(file,digest)
        reject(lambda:review.trusted_kit(file,'0'*64))
        check(m['platform']==kind and m['payload']==report['payload'],'kit identity')
        for k in ['01-Start','02-Collect']:
            s=pieces[k+('.command' if kind=='mac' else '.cmd')].decode()
            check(not any(x in s for x in ['-ExecutionPolicy','chmod ','xattr ','sudo ','reg add','defaults write']),'security settings')
            if kind=='mac' and shutil.which('sh') and os.name!='nt':
                subprocess.run(['sh','-n'],input=s.encode(),check=True)
        if kind=='win':
            for k,b in pieces.items():(work/k).write_bytes(b)
            for k in report['payload']:
                p=work/'mock'/k;p.parent.mkdir(exist_ok=True,parents=True);p.write_bytes(k.encode())
        data[kind]=(m,h)
    return data
def fixture(work):
    folder=work/TOKEN;folder.mkdir()
    for name in ('mask','depth'):(folder/(name+'.png')).write_bytes(scalar(name))
    for side in ('Before','After'):
        dst=folder/side;dst.mkdir()
        for frame in review.FRAMES:(dst/(str(frame)+'.png')).write_bytes(scene(frame,side=='After'))
def mock_mac_blocked(work,m,h,source,arm):
    doc=json.loads((source/'field.json').read_text())
    doc.update(platform='mac',program=arm,bindingSHA256=h,releaseSHA256=m['releaseSHA256'],images={},native=None,
       ae=[dict(step=i,code='UNTESTED',sessionConfirmed=False,ae='0',cut=0,frames=0) for i in (1,2,3)])
    count=len(m['payload'])
    for key in ('install','after'):doc['checks'][key]['count']=count
    for key in ('mask','depth'):doc['checks'][key]=dict(ok=False,ms=0,error='SIGNATURE')
    doc['finalInstall']=dict(ok=True,count=count)
    signed=dict(mode='755',executable=True,verified=True,described=True,adhoc=False,quarantined=False)
    doc['macSecurity']=dict(ok=False,files=dict(arm64=signed,x64=signed,helper={**signed,'adhoc':True,'quarantined':True}))
    d=work/(doc['content']+'-mac-arm64-'+doc['id']);d.mkdir()
    def emit():
        data=kit.serial(doc)
        (d/'field.json').write_bytes(data)
        (d/'SHA256SUMS.txt').write_bytes((kit.sha(data)+'  field.json\n').encode('ascii'))
    emit()
    result=review.inspect(d,m,h)
    check(result['runtime']=='fail' and result['panel']=='UNTESTED' and result['macSecurity']['ok'] is False,'Mac blocked receipt')
    doc['macSecurity']['ok']=True
    emit()
    reject(lambda:review.inspect(d,m,h))
def run(node):
    subprocess.run([str(node),str(HERE/'test-ae.cjs')],check=True,cwd=HERE)
    with tempfile.TemporaryDirectory(dir=HERE,prefix='test-') as d:
        work=Path(d).resolve(strict=True)
        check(work.parent==HERE and work.name.startswith('test-'),'bad temp')
        data=both(work);fixture(work)
        m,h=data['win'];mac,mh=data['mac']
        base=dict(node='v22.14.0',os='24.0.0',system='15.0',nodeTranslated='0')
        intel=dict(**base,arch='x64',machine='x86_64',arm='0',launcher='x86_64',translated='0')
        arm=dict(**base,arch='arm64',machine='arm64',arm='1',launcher='arm64',translated='0')
        check(review.verify_platform(intel,mac)=='intel-mac','Intel')
        check(review.verify_platform(arm,mac)=='apple-silicon','Arm')
        check(review.verify_platform({**arm,'launcher':'x86_64','translated':'1'},mac)=='apple-silicon','translated launcher')
        reject(lambda:review.verify_platform({**intel,'arm':'1'},mac))
        reject(lambda:review.verify_platform({**arm,'nodeTranslated':'1'},mac))
        reject(lambda:review.verify_platform({**intel,'node':'v20.0.0'},mac))
        subprocess.run([str(node),str(HERE/'test-report.cjs'),str(work)],check=True,cwd=HERE)
        report=next((work/'Reports').iterdir())
        result=review.inspect(report,m,h)
        mock_mac_blocked(work,mac,mh,report,arm)
        check(result['native']=='pass' and result['runtime']=='pass' and len(result['manualFollowUp'])==14,'native round trip')
        reject(lambda:review.inspect(report,mac,mh))
        reject(lambda:review.inspect(report,m,h,'0'*64))
        extra=report/'unlisted.aep';extra.write_bytes(b'private')
        reject(lambda:review.inspect(report,m,h));extra.unlink()
        first=report/'Before-48.png';original=first.read_bytes();first.write_bytes(original[:-3])
        reject(lambda:review.inspect(report,m,h));first.write_bytes(original)
        meta=report/'field.json';doc=json.loads(meta.read_text())
        doc['images']['After-60.png']['mean']+=.1
        meta.write_bytes(kit.serial(doc))
        # A recomputed local digest must not convert false image statistics into a pass.
        manifest=report/'SHA256SUMS.txt'
        manifest.write_text(''.join(kit.sha(p.read_bytes())+'  '+p.name+'\n' for p in sorted(
           (f for f in report.iterdir() if f!=manifest),key=lambda x:x.name)),encoding='ascii',newline='')
        reject(lambda:review.inspect(report,m,h))
        check(work.parent==HERE and work==work.resolve() and not work.is_symlink(),'changed temp')
    print('Two-platform deterministic packaging and independent review passed. Mock data only.')
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--node',type=Path,required=True)
    run(p.parse_args().node.resolve(strict=True))
