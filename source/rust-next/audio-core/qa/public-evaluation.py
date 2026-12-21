"""Fetch only the selected public licensed test files. No product input is uploaded."""
import hashlib
import json
import pathlib
import sys
import urllib.request
import zipfile

URL = 'https://zenodo.org/records/4122060/files/Schubert_Winterreise_Dataset_v1-1.zip'
SIZE = 505700437

class RemoteZip:
    def __init__(self):
        self.offset = 0
        self.start = -1
        self.end = -1
        self.cache = b''

    def seekable(self):
        return True

    def tell(self):
        return self.offset

    def seek(self, offset, whence=0):
        self.offset = [0, self.offset, SIZE][whence] + offset
        if self.offset < 0 or self.offset > SIZE:
            raise ValueError('outside archive')
        return self.offset

    def read(self, n=-1):
        a = self.offset
        b = SIZE if n < 0 else min(SIZE, a+n)
        if a == b:
            return b''
        if not (self.start <= a and b <= self.end):
            end = min(SIZE, max(b, a+65536))
            if end-a > 48*1024*1024:
                raise ValueError('entry too large')
            req = urllib.request.Request(URL, headers={'Range':f'bytes={a}-{end-1}'})
            with urllib.request.urlopen(req, timeout=60) as f:
                if f.status != 206 or f.getheader('Content-Range') != f'bytes {a}-{end-1}/{SIZE}':
                    raise ValueError('unsupported byte range')
                self.cache = f.read()
                if len(self.cache) != end-a:
                    raise ValueError('partial entry')
                self.start, self.end = a, end
        self.offset = b
        return self.cache[a-self.start:b-self.start]


def main():
    base=pathlib.Path(sys.argv[1]).resolve()
    art=base/'ARTBeaT_Dataset.zip'
    art_id='55d29f0ea5c42c5babfaad6eb30e8b41d5deda9efe8b92694d8bba86a6b7edc3'
    if hashlib.file_digest(art.open('rb'),'sha256').hexdigest()!=art_id:
        raise ValueError('unexpected archive fingerprint')
    output=base/'public-evaluation'
    output.mkdir(exist_ok=True)
    manifest={}

    def extract(archive,entry):
        name=pathlib.PurePosixPath(entry).name
        target=(output/name).resolve()
        if target.parent!=output or target.suffix not in ['.csv','.wav']:
            raise ValueError('unexpected name')
        info=archive.getinfo(entry)
        if info.file_size>48*1024*1024:
            raise ValueError('extraction budget exceeded')
        if target.exists():
            buf=target.read_bytes()
            if len(buf)!=info.file_size or zipfile.crc32(buf)!=info.CRC:
                raise ValueError('existing file differs')
        else:
            buf=archive.read(info)
            with target.open('xb') as f:
                f.write(buf)
        manifest[name]=dict(entry=entry,bytes=len(buf),sha256=hashlib.sha256(buf).hexdigest())

    with zipfile.ZipFile(art) as z:
        for name in z.namelist():
            if name.startswith('ARTBeaT_Dataset/Audio/') and name.endswith('.wav'):
                extract(z,name)
            if name.startswith('ARTBeaT_Dataset/Annotations/gt_csv/') and name.endswith('.csv'):
                extract(z,name)
    print('ARTBeaT',len(manifest),flush=True)
    with zipfile.ZipFile(RemoteZip()) as z:
        for recording in ['HU33','SC06']:
            stem='Schubert_D911-01_'+recording
            extract(z,'01_RawData/audio_wav/'+stem+'.wav')
            extract(z,'02_Annotations/ann_audio_measure/'+stem+'.csv')
            print(recording,len(manifest),flush=True)
    (output/'assets.json').write_text(json.dumps(dict(swd=URL,artSha=art_id,files=manifest),indent=2),encoding='utf8')

if __name__=='__main__':
    main()
