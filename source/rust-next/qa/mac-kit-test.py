#!/usr/bin/env python3
"""Host-free tests for mac-audit.py and mac-prepare.py. Never install or execute the Mac payload."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import runpy
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile

HERE=Path(__file__).resolve().parent
a=runpy.run_path(str(HERE/'mac-audit.py'))
kit=runpy.run_path(str(HERE/'mac-prepare.py'))
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--mac-runtime',type=Path,required=True,help='Source of the seven verified bin/mac files, starting at Dove')
parser.add_argument('--evidence',type=Path,required=True)
parser.add_argument('--shell',type=Path,default=Path('/bin/sh'))
arg=parser.parse_args()
output=arg.evidence.resolve(strict=True)
check=a['require']
tests=[]


def ok(name,passed):
    check(passed,name)
    tests.append(name)


def reject(name,fn,contains):
    try:
        fn()
    except ValueError as e:
        check(contains in str(e),str(e))
        tests.append(name)
    else:
        raise AssertionError('Unexpected acceptance: '+name)


def names(*records):
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w') as z:
        for key, mode in records:
            info=zipfile.ZipInfo(key)
            info.create_system=3
            info.external_attr=mode<<16
            z.writestr(info,b'x')
    with zipfile.ZipFile(buf) as z:
        return list(a['names_in'](z))


def call(stage,content):
    return subprocess.run([sys.executable,'-B',str(HERE/'mac-prepare.py'),str(stage),'--content',content],
                          shell=False,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=120)


mode=stat.S_IFREG|0o644
ok('valid regular file',names(('root/file',mode))==['file'])
reject('directory traversal',lambda:names(('root/../escape',mode)),'Unsafe path')
reject('linked archive entry',lambda:names(('root/linked',stat.S_IFLNK|0o755)),'Unix regular')
reject('group writability',lambda:names(('root/a',stat.S_IFREG|0o664)),'Unsafe mode')
reject('case collision',lambda:names(('root/X',mode),('root/x',mode)),'Duplicate')
reject('NFC collision',lambda:names(('root/\u00e9',mode),('root/e\u0301',mode)),'Duplicate')
reject('file as parent',lambda:names(('root/a',mode),('root/a/b',mode)),'path collision')
reject('duplicate JSON keys',lambda:json.loads('{"k":1,"k":2}',object_pairs_hook=a['unique_object']),'Repeated')
runtime=arg.mac_runtime.resolve(strict=True)
for key,sha in a['R26_RUNTIME'].items():
    check(a['file_hash'](runtime/key)==sha,'Runtime mismatched '+key)
helper=bytearray((runtime/a['HELPER']).read_bytes())
parts=a['inspect_macho'](helper)
ok('universal helper',[p['arch'] for p in parts]==['x86_64','arm64'])
ok('helper target',all(p['minimum']=='14.0.0' for p in parts))
ok('ad-hoc only',all(p['signature']['kind']=='ad-hoc' for p in parts))
reject('truncated universal executable',lambda:a['inspect_macho'](helper[:8192]),'range')
# In-memory negative fixture. No changed executable is written or run.
start=int.from_bytes(helper[16:20],'big')
helper[start+8192]^=1
reject('inconsistent code page digest',lambda:a['inspect_macho'](helper),'differs from CodeDirectory')
with tempfile.TemporaryDirectory(prefix='mac-qa-owned-',dir=output) as generated:
    tmp=Path(generated).resolve(strict=True)
    check(tmp.parent==output and tmp.name.startswith('mac-qa-owned-'),'Unexpected staging path')
    stage=tmp/'sealed stage with spaces'
    payload=stage/'DoveRust'
    stage.mkdir()
    source=(HERE/'../Dove').resolve()
    records=a['plain_files'](source)
    check(not any(n.startswith('bin/') or n=='.debug' for n in records),'Unexpected product inventory')
    # Only copies into this new test stage. The original product tree is read-only.
    for filename in [*records,*a['R26_RUNTIME']]:
        dest=payload/filename
        dest.parent.mkdir(exist_ok=True,parents=True)
        sourceFile=(runtime if filename.startswith('bin/') else source)/filename
        with sourceFile.open('rb') as stream, dest.open('xb') as out:
            shutil.copyfileobj(stream,out,512*1024)
    targets={**records,**a['R26_RUNTIME']}
    identity=a['manifest'](lambda n:(payload/n).read_bytes(),set(targets),'DoveRust')
    content=identity['content']
    stale='0'*8 if content!='0'*8 else '1'*8
    reject('content mismatch',lambda:kit['generated'](stage,stale),'Actual content')
    result=call(stage,content)
    check(result.returncode==0,'Kit could not be generated: '+result.stderr.decode(errors='replace'))
    files=json.loads(result.stdout)['files']
    ok('5 additions outside payload',len(files)==5 and all(not name.startswith('DoveRust/') for name in files))
    ok('payload bytes unchanged',a['plain_files'](payload)==targets)
    embedded=json.loads((stage/'MacQA/expected.json').read_text(encoding='utf8'))
    ok('installed file hashes and content represented',embedded['payload']==targets and embedded['identity']==identity)
    launcher=(stage/'Verify-Mac.command').read_text(encoding='utf8')
    ok('launcher hash pins',all(v in launcher for v in [targets[a['ARM']],targets[a['INTEL']],a['COFFEE'],
        files['MacQA/expected.json'],files['MacQA/check.cjs']]))
    ok('refuses to overwrite earlier evidence',call(stage,content).returncode!=0)
    ok('no settings edits',all(x not in launcher for x in ['chmod','spctl','xattr -d','defaults write','sudo']))
    proc=subprocess.run([str(arg.shell),'-n','Verify-Mac.command'],cwd=stage,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    ok('POSIX shell syntax',proc.returncode==0)
    if sys.platform!='darwin':
        proc=subprocess.run([str(arg.shell),'Verify-Mac.command'],cwd=stage,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        ok('non-Mac launcher refuses',proc.returncode!=0 and b'macOS' in proc.stderr)
ok('test staging cleaned',not tmp.exists())
sources={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(HERE.glob('mac-*')) if p.is_file()}
print(json.dumps({'type':'kit-static-tests','testedContent':content,'targetFiles':len(targets),'identity':identity,
                  'tests':tests,'generated':files,'sources':sources,'AE':False,'native':False},indent=2))