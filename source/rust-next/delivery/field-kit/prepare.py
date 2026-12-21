"""Build an independent, offline, version-pinned field kit. Does not install anything."""
import argparse, hashlib, io, json, re, runpy, stat, sys, zipfile
from pathlib import Path
sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import bundle as packaging

COFFEE = 'cc02f8ca188b167c775a7101b5d767d1e71792cf762c33d6fa15a4599b5a8de7'
BUNDLE = 'com.local.dove.rust'
NODES = {'win': {'x64': 'bin/win/node/node.exe'},
         'mac': {k: 'bin/mac/node/'+k+'/node' for k in ('arm64','x64')}}
ACTIONS = {'01-Start':'start', '02-Collect':'collect'}
def require(v, msg):
    if not v: raise ValueError(msg)

def sha(raw): return hashlib.sha256(raw).hexdigest()
def serial(value):
    return (json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(',',':'))+'\n').encode('ascii')

def txt(template, substitutions):
    s = (HERE/template).read_text('utf-8-sig')
    for k,v in substitutions.items(): s=s.replace('@'+k+'@',v)
    require(not re.search(r'@[A-Z_]+@',s), 'Unexpanded template value in '+template)
    if template=='launch.cmd.in': s=s.replace('\n','\r\n')
    return s.encode('utf8')

def kit(report):
    identity = report['identity']
    content, kind = identity['content'], report['platform']
    payload = report['payload']
    require(identity['bundleId']==BUNDLE and identity['version']=='3.4.0'
            and kind in NODES and re.fullmatch('[a-f0-9]{8}',content), 'Unexpected release identity')
    require(re.fullmatch('[a-f0-9]{64}',report['sha256']), 'Release checksum')
    require(all(k in payload for k in ('js/rust-kernel.cjs','js/audio-analysis.js','js/roto-runner.js',
            'js/vision-engine.cjs','js/png.js','wasm/engine.wasm','wasm/vision.wasm','wasm/audio.wasm')),
            'Required probes are not in release')
    require(('js/audio-hints.js' in payload)==('wasm/audio-hints.wasm' in payload),'Hint module pair')
    raw=(packaging.QA/'mac-coffee.png').read_bytes()
    require(len(raw)==466706 and sha(raw)==COFFEE, 'Test photo differs from registered CC0 source')
    win = kind=='win'
    ext = 'cmd' if win else 'command'
    label = 'Dove-Field-'+content+'-'+('Windows-x64' if win else 'Mac')
    substitutions=dict(CONTENT=content,PLATFORM='Windows x64' if win else 'macOS · Apple 芯片 / Intel',
                       EXT=ext,VERSION=identity['version'],RELEASE=report['sha256'])
    pieces={'coffee.png':raw, 'field.cjs':txt('field.cjs',{}), 'ae.txt':txt('ae.jsx.in',{}),
            'ReadMe.html':txt('guide.html.in',substitutions)}
    binding=dict(schema='dove-field-kit-1',platform=kind,identity=identity,payload=payload,
            releaseSHA256=report['sha256'], photoSHA256=COFFEE,
            nodeFiles=NODES[kind], nodeVersion='v22.14.0', files={k:sha(v) for k,v in pieces.items()})
    pieces['binding.json']=serial(binding)
    for prefix,action in ACTIONS.items():
        values=dict(CONTENT=content, ACTION=action, SCRIPT=sha(pieces['field.cjs']), TABLE=sha(pieces['binding.json']),
                    X64=payload[NODES[kind]['x64']])
        if not win: values['ARM']=payload[NODES[kind]['arm64']]
        pieces[prefix+'.'+ext]=txt('launch.'+ext+'.in',values)
    return label,pieces

def compress(label,pieces):
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w') as z:
        for name,raw in sorted(pieces.items()):
            info=zipfile.ZipInfo(label+'/'+name,(2026,12,19,0,0,0))
            info.create_system=3
            info.external_attr=(stat.S_IFREG | (0o755 if name.endswith('.command') else 0o644))<<16
            z.writestr(info,raw,compress_type=zipfile.ZIP_STORED)
    return buf.getvalue()

def full_release(archive,source,platform,content):
    verify=runpy.run_path(str(HERE.parent/'verify-release.py'))['verify']
    return verify(archive.resolve(strict=True),source.resolve(strict=True),platform,content)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source',type=Path,required=True,help='Frozen Dove source directory')
    parser.add_argument('--archive',type=Path,required=True,help='Completed, unchanged release ZIP')
    parser.add_argument('--platform',choices=NODES,required=True)
    parser.add_argument('--content',required=True)
    group=parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--out',type=Path,help='New dedicated directory, outside product source')
    group.add_argument('--check',type=Path,help='Existing field ZIP to recheck, without writes')
    group.add_argument('--audit-only',action='store_true',help='Validate the release and calculate the exact prospective kit without writing')
    args=parser.parse_args()
    report=full_release(args.archive,args.source,args.platform,args.content)
    label,pieces=kit(report)
    blob=compress(label,pieces)
    info=dict(kit=label+'.zip',sha256=sha(blob),bytes=len(blob),releaseSHA256=report['sha256'],
              platform=args.platform,content=args.content,files=len(report['payload']),
              bindingSHA256=sha(pieces['binding.json']),verified='static',executed=False)
    if args.out:
        out=args.out.absolute()
        require(not out.exists() and out.parent.is_dir() and out.parent.resolve()==out.parent and
                all((base!=out and base not in out.parents) for base in
                    (args.source.resolve(),packaging.DEV.resolve())), 'Use a fresh output outside source')
        out.mkdir(mode=0o700)
        target=out/info['kit']
        with target.open('xb') as f: f.write(blob)
        require(target.read_bytes()==blob,'Kit write verification failed')
        with (out/'field-index.json').open('xb') as f: f.write(serial(info))
    elif args.check:
        require(args.check.is_file() and not args.check.is_symlink() and args.check.stat().st_size==len(blob)
                and args.check.read_bytes()==blob, 'Field ZIP mismatch')
    print(json.dumps(info, ensure_ascii=False,indent=2))

if __name__=='__main__': main()
