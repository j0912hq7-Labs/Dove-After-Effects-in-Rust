"""Optional Windows field-kit integration test. No real CEP, no AE, no installed plugin.
All simulated user folders are new children of this source directory and deleted on return.
"""
import argparse, contextlib, json, os, re, subprocess, sys, tempfile, zipfile
from pathlib import Path
sys.dont_write_bytecode=True
import prepare as prep
import review
b=prep.packaging
ok=prep.require
def memory_limit(cap):
    """Bound only this test interpreter and its own child processes. No kill flag, no system policy changes."""
    import ctypes as c
    from ctypes import wintypes as w
    class Basic(c.Structure):
        _fields_=[('processTime',c.c_int64),('jobTime',c.c_int64),('flags',w.DWORD),
                  ('minWS',c.c_size_t),('maxWS',c.c_size_t),('active',w.DWORD),('affinity',c.c_size_t),
                  ('priority',w.DWORD),('schedule',w.DWORD)]
    class Extended(c.Structure):
        _fields_=[('basic',Basic),('io',c.c_uint64*6),('processMemory',c.c_size_t),('jobMemory',c.c_size_t),
                   ('peakProcess',c.c_size_t),('peakJob',c.c_size_t)]
    api=c.WinDLL('kernel32',use_last_error=True)
    api.CreateJobObjectW.restype=w.HANDLE
    api.GetCurrentProcess.restype=w.HANDLE
    job=w.HANDLE(api.CreateJobObjectW(None,None))
    if not job:raise c.WinError(c.get_last_error())
    data=Extended();data.basic.flags=0x200 if cap else 0;data.jobMemory=cap*1024*1024
    if not api.SetInformationJobObject(job,9,c.byref(data),c.sizeof(data)):raise c.WinError(c.get_last_error())
    if not api.AssignProcessToJobObject(job,w.HANDLE(api.GetCurrentProcess())):raise c.WinError(c.get_last_error())
    print('Owned test job cap MiB',data.jobMemory//1048576 if cap else 'NONE - observe only',flush=True)
    def peak():
        if not api.QueryInformationJobObject(job,9,c.byref(data),c.sizeof(data),None):raise c.WinError(c.get_last_error())
        print('Owned job peak MiB',round(data.peakJob/1048576,2),'single process',round(data.peakProcess/1048576,2),flush=True)
    return peak
def capacity():
    ps=Path(os.environ['SystemRoot'])/'System32/WindowsPowerShell/v1.0/powershell.exe'
    out=subprocess.check_output([str(ps),'-NoProfile','-NonInteractive','-Command',
        "$m=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory;"
        "[string]$m.AvailableMBytes+' '+[string]($m.CommitLimit-$m.CommittedBytes)+' '+[string](Get-PSDrive C).Free+' '+[string]$PSVersionTable.PSVersion"],
        text=True,timeout=30).strip().split()
    ram,commit,disk=map(int,out[:3])
    return [round(ram/1024,1),round(commit/2**30,1),round(disk/2**30,1),out[3]]
def room(data):
    ok(data[0]>8 and data[1]>16 and data[2]>10.5, 'Insufficient RAM/commit/disk headroom')
def command(root,home,kit,name,inputs='',expected=0):
    ok(home.parent==root and kit.parent==root and root.parent==prep.HERE and root.name.startswith('test-'),'sandbox')
    e=os.environ.copy()
    e.update(APPDATA=str(home),LOCALAPPDATA=str(root/'local'),USERPROFILE=str(root/'user'),HOME=str(root/'user'),
             TEMP=str(root/'temporary'),TMP=str(root/'temporary'),DOVE_FIELD_QUIET='1',OMP_NUM_THREADS='1',UV_THREADPOOL_SIZE='1')
    ok(Path(e['APPDATA']).resolve()==home,'user isolation')
    cmd=[str(Path(os.environ['SystemRoot'])/'System32/cmd.exe'),'/d','/c',name+'.cmd']
    stats=[capacity()]
    room(stats[0])
    p=subprocess.Popen(cmd,cwd=kit,env=e,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
    once=True
    while True:
        try:
            data=p.communicate(inputs.encode() if once else None,timeout=2)[0].decode('utf8','replace')
            break
        except subprocess.TimeoutExpired:
            once=False
            stats.append(capacity())
    low=[min(x[a] for x in stats) for a in range(3)]
    print('WindowsPowerShell',stats[0][3],name,'exit',p.returncode,'min GiB',*low,flush=True)
    room(low)
    if p.returncode!=expected:
        print(data.replace(str(root),'<sandbox>')[:1200])
        raise RuntimeError('Unexpected launcher exit '+str(p.returncode))
    return data
def build(source,reference,content):
    shared=b.tree(source)
    identity=b.TOOLS['manifest'](lambda n:(source/n).read_bytes(),set(shared),'DoveRust',content)
    # Only simulated tests may mix a newer plugin and a separately reviewed immutable Windows runtime.
    runtime,_=b.reviewed_inputs(b.tree(reference),'ad6853e7','win')
    ok(len(runtime)==133,'runtime count')
    payload={**shared,**runtime}
    m=dict(identity=identity,platform='win',payload=payload,sha256=prep.sha(b'SIMULATED-ONLY\n'+prep.serial(payload)))
    return m
def exercise(home,source,reference,content,missing=False,archive=None):
    print('Simulated Windows profile, no AE. Not a release or installed-CEP test.',flush=True)
    stats=capacity();room(stats)
    m=prep.full_release(archive,source,'win',content) if archive else build(source,reference,content)
    label,pieces=prep.kit(m)
    if archive:print('exact ZIP',m['sha256'],'field',prep.sha(prep.compress(label,pieces)),flush=True)
    profile=home/'资料 用户!';kit=home/'现场 文件!';extension=profile/'Adobe/CEP/extensions/DoveRust'
    for p in [home/'user',home/'temporary',home/'local',kit,extension]:p.mkdir(parents=True)
    for name,raw in pieces.items():
        with (kit/name).open('xb') as fd:fd.write(raw)
    print('copy',1 if missing else len(m['payload']),'files to isolated fixture',flush=True)
    with (zipfile.ZipFile(archive) if archive else contextlib.nullcontext()) as z:
        prefix=b.label('win',content)+'/DoveRust/'
        for name,expected in sorted(m['payload'].items()):
            if missing and name!='bin/win/node/node.exe':continue
            ok(not Path(name).is_absolute() and '..' not in Path(name).parts and (extension/name).resolve().is_relative_to(extension),'unsafe')
            raw=z.read(prefix+name) if archive else ((b.WIN if name.startswith('bin/') else source)/name).read_bytes()
            ok(prep.sha(raw)==expected,'fixture checksum')
            (extension/name).parent.mkdir(exist_ok=True,parents=True)
            with (extension/name).open('xb') as fd:fd.write(raw)
            del raw
    print('install simulated:',m['identity']['content'],';',capacity(),flush=True)
    if missing:
        command(home,profile,kit,'01-Start',expected=2)
        run=next((kit/'Runs').iterdir())
        r=json.loads((run/'runtime.json').read_text())
        ok(set(r['checks'])=={'install'} and r['checks']['install']['error']=='MISSING','Missing input must not run plugins')
        ok(not list(run.glob('*.jsx')),'No host scripts on broken install')
        data=command(home,profile,kit,'02-Collect','1\n'+'\n'*8+'1\n'+'3\n'*6+'1\n')
        d=next((kit/'Reports').iterdir())
        result=review.inspect(d,json.loads(pieces['binding.json']),prep.sha(pieces['binding.json']))
        ok(result['receiptSHA256'] in data and result['runtime']=='fail' and result['native']=='unverified'
           and len(result['manualFollowUp'])==14 and result['manual']['repeat']=='blocked','Blocked run review')
        print('Intentionally incomplete install: no model or AE dispatch, six blocked actions retained.')
        return r
    out=command(home,profile,kit,'01-Start')
    runs=list((kit/'Runs').iterdir());ok(len(runs)==1,'run count')
    run=runs[0];r=json.loads((run/'runtime.json').read_text())
    ok(r['platform']=='win' and r['program']['arch']=='x64' and r['content']==content,'runtime version')
    ok(all(c['ok'] for c in r['checks'].values()) and len(r['checks'])==5,'checks')
    for k in ['01-Panel','02-Before','03-After']:
        ok((run/(k+'.jsx')).is_file() and not (run/(k+'.txt')).exists(),'no host calls')
    ok(not list(run.glob('*.aep')),'No AEP')
    print(json.dumps(r['checks'],ensure_ascii=False),flush=True)
    print('Step completion UTC timestamps', {k:(run/(k+'.step.json')).stat().st_mtime for k in r['checks']},flush=True)
    data=command(home,profile,kit,'02-Collect','1\n'+'\n'*9+'1\n')
    reports=list((kit/'Reports').iterdir())
    ok(len(reports)==1,'one sealed partial report')
    result=review.inspect(reports[0],json.loads(pieces['binding.json']),prep.sha(pieces['binding.json']))
    ok(result['receiptSHA256'] in data and result['runtime']=='pass' and result['native']=='unverified'
       and result['steps']==['UNTESTED']*3 and len(result['manualFollowUp'])==14,'review must preserve gaps')
    print('Independently reviewed both model PNGs. AE untested, 14 human checks pending.',flush=True)
    command(home,profile,kit,'02-Collect','1\n',expected=3)
    for n in ['field.cjs','binding.json']:
        file=kit/n; original=file.read_bytes()
        file.write_bytes(original+b'\n')
        command(home,profile,kit,'01-Start',expected=3)
        file.write_bytes(original)
    f=extension/'bin/win/node/node.exe'
    with f.open('ab') as fd:fd.write(b'\0')
    command(home,profile,kit,'01-Start',expected=3)
    ok(len(list((kit/'Runs').iterdir()))==1,'tamper must not start')
    return r
def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--source',type=Path,required=True)
    ap.add_argument('--content',required=True)
    targets=ap.add_mutually_exclusive_group(required=True)
    targets.add_argument('--archive',type=Path,help='Fully validated original Windows ZIP')
    targets.add_argument('--reference',type=Path,help='audited ad6853e7 Dove, to pin the existing Windows runtime')
    ap.add_argument('--missing',action='store_true',help='Copy only the trusted Node; verify failed install receipt and collector, no inference')
    ap.add_argument('--cap-mib',type=int,default=0,choices=(0,1350),help='Reproduce the low-commit counterexample. Default observes peak only.')
    a=ap.parse_args()
    ok(os.name=='nt' and re.fullmatch('[a-f0-9]{8}',a.content),'Windows, eight hex digits')
    final_peak=memory_limit(a.cap_mib)
    base=prep.HERE
    ok(not base.is_symlink() and base==base.resolve(),'path')
    with tempfile.TemporaryDirectory(prefix='test-',dir=base) as here:
        root=Path(here).resolve(strict=True)
        ok(root.parent==base and root.name.startswith('test-'),'test sandbox')
        try:r=exercise(root,a.source.resolve(strict=True),a.reference.resolve(strict=True) if a.reference else None,a.content,a.missing,a.archive)
        finally:final_peak()
        ok(root.parent==base and root==root.resolve() and not root.is_symlink(),'target changed')
    print('CASE_OK',r['content'],'sandbox removed',not root.exists())
if __name__=='__main__':main()
