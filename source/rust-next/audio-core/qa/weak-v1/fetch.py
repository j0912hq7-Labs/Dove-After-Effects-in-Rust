"""Fetch exactly the registered WAV, beat and JAMS entries from two open datasets.
Fetching is opt-in and requires a sealed analysis protocol. No upload or AE access.
"""
import collections
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import re
import sys
import time
import urllib.error
import urllib.request
import zipfile

HERE = Path(__file__).resolve().parent
SPLIT = 'aa31f46af9b692882a026eb94e8635705e8e3dda2752831c5d5eb9a19be01249'
BRID = [1,3,8,12,20,24,32,44,49,57,74,91]
ARCHIVES = {
    14051323: [('audio.zip',944409073), ('annotations.zip',84989)],
    3371780: [('audio_mono-mic.zip',656927981), ('annotation.zip',39132574)],
}

def sha(data):
    return hashlib.sha256(data).hexdigest()

def retry(work):
    for delay in (3,7,15,None):
        try:
            return work()
        except (urllib.error.URLError, TimeoutError) as error:
            if delay is None or getattr(error,'code',0) in (400,401,403,404,416):
                raise
            print('network retry', getattr(error,'code','timeout'), flush=True)
            time.sleep(delay)

def get_json(url):
    with urllib.request.urlopen(url,timeout=20) as f:
        return json.loads(f.read(1<<20))

def remote(record, archive, size):
    # Reader verifies 206, exact requested range and the published object size.
    loc = importlib.util.spec_from_file_location('remote',HERE.parent/'public-evaluation.py')
    m = importlib.util.module_from_spec(loc)
    loc.loader.exec_module(m)
    m.URL = f'https://zenodo.org/records/{record}/files/{archive}'
    m.SIZE = size
    return m.RemoteZip()

def immutable(path, blob):
    if path.exists():
        if not path.is_file() or path.is_symlink() or path.read_bytes()!=blob:
            raise RuntimeError('refusing changed file '+str(path))
        return
    with path.open('xb') as f:
        f.write(blob)

def fetch(base):
    if sha((base/'split.json').read_bytes()) != SPLIT:
        raise RuntimeError('study split changed')
    lock = json.loads((base/'lock.json').read_bytes())
    if lock['split'] != SPLIT or lock['study']!='weak-v1':
        raise RuntimeError('incorrect study')
    for name,digest in lock['code'].items():
        if sha((HERE/name).read_bytes()) != digest:
            raise RuntimeError('study code changed '+name)
    assets=base/'inputs'
    assets.mkdir(exist_ok=True)
    if assets.is_symlink():
        raise RuntimeError('invalid folder')
    seen=collections.defaultdict(list)
    output={'protocol':sha((base/'lock.json').read_bytes()),'sources':{},'files':{}}
    for key,archives in ARCHIVES.items():
        rec=retry(lambda: get_json('https://zenodo.org/api/records/'+str(key)))
        if rec['metadata']['license']['id']!='cc-by-4.0':
            raise RuntimeError('unexpected license')
        output['sources'][str(key)] = dict(
            record=key,doi=rec['doi'],creator=rec['metadata']['creators'],
            title=rec['metadata']['title'],version=rec['metadata'].get('version'),
            entries=[(x['key'],x['size'],x['checksum']) for x in rec['files']],
            license='cc-by-4.0'
        )
        for archive,size in archives:
            if not any(f['key']==archive and f['size']==size for f in rec['files']):
                raise RuntimeError('unexpected archive')
            with retry(lambda: zipfile.ZipFile(remote(key,archive,size))) as z:
                entries=sorted(z.namelist())
                picks=[]
                if key==14051323:
                    for track in BRID:
                        maybe=[e for e in entries if f'[{track:04d}] M' in e and e.endswith(('.wav','.beats'))]
                        if len(maybe)!=1:
                            raise RuntimeError('missing mixture '+str(track))
                        picks.append((f'BRID-{track:04d}',maybe[0]))
                else:
                    for player in range(6):
                        for kind,offset in [('comp',1),('solo',3)]:
                            maybe=[e for e in entries if re.match(r'^0'+str(player)+'_.+_'+kind+r'(_mic\.wav|\.jams)$',e)]
                            if len(maybe)!=30:
                                raise RuntimeError('unexpected guitar entries '+str(len(maybe)))
                            entry=maybe[player*5+offset]
                            stem=entry.replace('_mic.wav','').replace('.jams','')
                            picks.append(('GuitarSet-'+stem,entry))
                for sid,entry in picks:
                    info=z.getinfo(entry)
                    dest=assets/(sid+Path(entry).suffix)
                    if info.file_size>16*1024**2 or dest.resolve().parent!=assets:
                        raise RuntimeError('invalid output')
                    if not dest.exists():
                        immutable(dest,retry(lambda: z.read(info)))
                    blob=dest.read_bytes()
                    if len(blob)!=info.file_size or zipfile.crc32(blob)!=info.CRC:
                        raise RuntimeError('invalid CRC or length')
                    seen[sid].append(dest.suffix)
                    output['files'][dest.name]=dict(record=key,archive=archive,entry=entry,
                        bytes=info.file_size,sha256=sha(blob))
                    print(sid,dest.suffix,len(blob),flush=True)
    if len(seen)!=24 or not all(len(v)==2 and '.wav' in v for v in seen.values()):
        raise RuntimeError('missing matched annotation or audio')
    immutable(base/'assets.json',(json.dumps(output,indent=2)+'\n').encode())

if __name__=='__main__':
    if len(sys.argv)!=2:
        raise SystemExit('usage: python -B fetch.py STUDY_EVIDENCE_DIR')
    sys.dont_write_bytecode=True
    fetch(Path(sys.argv[1]).resolve())
