"""Replay the display CLI in a private, synthetic directory. Does not access the desktop, lab or AE."""
import contextlib, importlib.util, io, json, shutil, sys, tempfile
from pathlib import Path
sys.dont_write_bytecode=True
path=Path(__file__).with_name('gop-display.py')
spec=importlib.util.spec_from_file_location('display_simulation',path)
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
k=d.kit;check=k.check
def reject(fn):
    try:fn()
    except (OSError,ValueError):return
    raise RuntimeError('Expected rejection')
def run():
    ff=Path(sys.argv[1]).resolve(strict=True) if len(sys.argv)>1 else d.DEFAULT
    scope=d.MEDIA.parent
    with tempfile.TemporaryDirectory(dir=scope,prefix='viewport-qa-') as tmp:
        root=Path(tmp).resolve(strict=True)
        check(root.parent==scope and root.name.startswith('viewport-qa-'),'scope')
        d.LAB=root
        base=root/'f1e1d001'/'trial';base.mkdir(parents=True)
        def inspect(tag='trial',roi='74,42,360,202',name='viewport',emit=False):
            sys.argv=[str(path),'inspect','--ffmpeg',str(ff),'--content','f1e1d001','--tag',tag,'--roi',roi,'--case',name]
            if emit:sys.argv.append('--emit')
            with contextlib.redirect_stdout(io.StringIO()):return d.main()
        k.persist(base/'base-start.json',dict(content='f1e1d001',tag='trial',raw='ae501',manifest=d.MEDIA_SHA))
        reject(inspect)
        # No provenance claim: this is a locally encoded, synthetic display stream.
        source=d.MEDIA/'long-gop.mp4'
        k.run(ff,[*k.common(ff)[1:],'-protocol_whitelist','file','-i',source,'-an','-threads','1','-vf',
              'trim=start_frame=229:end_frame=259,reverse,setpts=PTS-STARTPTS,fps=60,scale=360:202,pad=640:360:74:42:color=gray,format=yuv420p',
              '-c:v','libx264','-crf','21','-preset','veryfast',base/'viewport.mp4'])
        k.persist(base/'viewport.events.json',[dict(kind='play',begin=0,end=980)])
        check(inspect(emit=True)==0,'CLI playback')
        data=json.loads((base/'viewport-trace.json').read_bytes())
        check(data['video']['count']==60 and data['reasons']=={'ok':60} and data['programSHA256']==k.digest(path),'facts')
        check([r['index'] for r in data['video']['rows']]==[258-i//2 for i in range(60)],'incorrect PTS alignment')
        reject(lambda:inspect(emit=True))
        reject(lambda:inspect(roi='640,0,512,288'))
        reject(lambda:inspect(tag='..'))
        check(inspect(roi='full')==2,'wrong ROI should be inconclusive')
        shutil.copyfile(source,base/'stimulus.mp4')
        reject(lambda:inspect(name='stimulus',roi='full'))
        check(root.parent==scope and root==root.resolve() and not root.is_symlink(),'changed root')
        return dict(kind='synthetic CLI only',count=60,roi=data['video']['roi'],index=[258,229],negative=6,wrong=0,source=data['sourceSHA256'])
if __name__=='__main__':print(json.dumps(run()))
