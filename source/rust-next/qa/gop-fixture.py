"""Offline controlled long-GOP stimulus. No host integration, project editing, or network."""
import argparse, collections, hashlib, json, math, os, re, struct, subprocess, sys, time
from pathlib import Path
sys.dont_write_bytecode=True
for key in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS','NUMEXPR_NUM_THREADS'):os.environ[key]='1'
import numpy as np

ROOT=Path(__file__).resolve().parents[4]
LEDGER=ROOT/'3.3开发记录'/'2026-10-29-dove33-implementation'/'continuation'/'20261219-rust'
LAB=Path(r'C:\DoveLab\RN20261219')
BACKUP='165e3d871b1f844bd6c80f405718e6583d6be4a2b6eca6a736f66dce12626abd'
DEFAULT=Path(r'D:\LMV\LMV_5080_Offline_v2\03_runtime\ComfyUI_windows_portable\python_embeded\ffmpeg.exe')
W,H,N,FPS,INTERVAL=640,360,960,30,240
KEYS=list(range(0,N,INTERVAL))
POSITIONS=[65+30*i for i in range(18)]
SLOTS=(23,337)
COLORS=dict(gold=[251,185,36],cyan=[43,208,199],navy=[11,21,35],white=[248,248,248])
def check(test,why):
    if not test:raise ValueError(why)
def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def blob(x):return hashlib.sha256(x).hexdigest()
def persist(file,d):
    data=(json.dumps(d,sort_keys=True,ensure_ascii=True,separators=(',',':'))+'\n').encode('ascii')
    with file.open('xb') as f:f.write(data)
    return blob(data)
def bits(number):
    gray=number^(number>>1)
    body=[(gray>>j)&1 for j in reversed(range(10))]
    parity=sum(body)&1
    return [1,0,1]+body+[parity,1-parity,0,1,0]
def decode(rgb,lo=0.52):
    vals=[]
    for y in SLOTS:
        vals.append([float(np.mean(rgb[y-5:y+5,x-6:x+6,:3]))/255. for x in POSITIONS])
    a,b=vals
    margins=[a[i]-b[i] for i in range(18)]
    if min(map(abs,margins))<lo:return None
    word=[int(x>0) for x in margins]
    gray=0
    for q in word[3:13]:gray=(gray<<1)+q
    value=gray
    while gray:
        gray>>=1;value^=gray
    return value if value<N and bits(value)==word else None
def background():
    y,x=np.indices((H,W),dtype=np.int32)
    m=(x*2+y)//18
    image=np.stack([11+m//5,21+m//3,34+m//2],axis=2).astype('uint8')
    image[111:304:24,:,:]+=13;image[110:305,31::32,:]+=13
    image[:103]=COLORS['navy'];image[307:]=COLORS['navy']
    image[96:98,30:610]=[36,66,85]
    image[110:307,319:321]=[55,92,111]
    return image
SEGMENTS=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg']
def digit(img,x,y,value,color):
    for tag,i,j,w,h in [('a',3,0,18,4),('b',20,3,4,16),('c',20,21,4,16),('d',3,36,18,4),
                       ('e',0,21,4,16),('f',0,3,4,16),('g',3,18,18,4)]:
        if tag in SEGMENTS[value]:img[y+j:y+j+h,x+i:x+i+w]=color
def target(i):
    return round(319+231*math.sin(i*math.tau/167)),round(204+61*math.sin(i*math.tau/107))
def render(bg,i):
    img=bg.copy()
    for x,b in zip(POSITIONS,bits(i)):
        img[13:33,x-12:x+12]=239 if b else 16
        img[327:347,x-12:x+12]=16 if b else 239
    for n,d in enumerate(str(i).zfill(4)):digit(img,53+32*n,46,int(d),COLORS['white'])
    digit(img,565,46,i//INTERVAL,COLORS['cyan'])
    # A visible source-frame ruler and a smoothly translating cyan bar are independent of the labelled patches.
    img[64:68,204:526]=[42,78,91]
    img[62:70,204:205+round(320*i/(N-1))]=COLORS['cyan']
    x,y=target(i)
    img[y-22:y+22,x-22:x+22]=COLORS['gold'];img[y-14:y+14,x-14:x+14]=COLORS['navy']
    img[y-5:y+5,x-5:x+5]=COLORS['white']
    cx=320+round(243*math.cos(i*math.tau/183))
    img[291:299,cx-31:cx+31]=COLORS['cyan']
    img[310:313,35:36+round(567*(i%INTERVAL)/(INTERVAL-1))]=COLORS['gold']
    return img
def run(exe,args):
    p=subprocess.run([str(exe),*map(str,args)],capture_output=True,timeout=300)
    check(p.returncode==0,'Media tool returned '+str(p.returncode))
    return p.stdout
def indexed(probe,v):
    fields='stream=codec_name,codec_tag_string,profile,width,height,has_b_frames,pix_fmt,r_frame_rate,avg_frame_rate,time_base,start_time,duration,nb_frames:packet=pts,dts,duration,flags'
    payload=run(probe,['-v','error','-protocol_whitelist','file','-threads','1','-select_streams','v:0','-show_entries',fields,'-print_format','json',v])
    parsed=json.loads(payload);st=parsed['streams'][0];pk=parsed['packets']
    ordered=sorted(pk,key=lambda x:x['pts']);pts=[x['pts'] for x in ordered]
    keys=[i for i,x in enumerate(ordered) if 'K' in x.get('flags','')]
    return dict(sha256=digest(v),bytes=v.stat().st_size,stream={k:y for k,y in st.items() if k not in ('tags','disposition','side_data_list')},
        packets=len(pk),keyframes=keys,ptsFirst=pts[0],ptsLast=pts[-1],deltas=dict(collections.Counter(b-a for a,b in zip(pts,pts[1:]))),
        reordered=sum(a['pts']>b['pts'] for a,b in zip(pk,pk[1:])))
def original(probe):
    # Read only the verified disposable backup and only the two known names. Never persist the extracted locations.
    f=LAB/'backup/baseline.aep'
    check(not f.is_symlink() and f.stat().st_size==38719639 and digest(f)==BACKUP,'Wrong archived input')
    raw=f.read_bytes()
    result={'archive':BACKUP,'files':{}}
    known={'9.mp4':'8b81151b4121af828bc9afdd49d5ba506ceeacbd19188bd1a9951cce76afc818',
            '20.mp4':'883ccf9d7348ef6733c9b98780bbc83113e69beec38c391d0c592f726a58a55d'}
    for name,expected in known.items():
        matches={Path(json.loads(t)) for t in re.findall(rb'"[A-Za-z]:\\\\[^"\x00\r\n]{1,200}\\\\'+re.escape(name.encode())+b'"',raw)}
        check(len(matches)==1,'Ambiguous original')
        path=matches.pop()
        check(path.drive=='G:' and path.name==name and path.is_file() and not path.is_symlink() and
           path.stat().st_size<16*1024*1024 and digest(path)==expected,'Original unavailable or changed')
        result['files'][name]=indexed(probe,path)
    return result
def common(ff):
    return [str(ff),'-v','error','-nostdin','-n','-filter_threads','1','-filter_complex_threads','1','-threads','1']
def encode(ff,root):
    target_path=root/'long-gop.mp4'
    options='threads=1:lookahead-threads=1:keyint=240:min-keyint=240:scenecut=0:open-gop=0:bframes=3:b-adapt=0:rc-lookahead=12'
    cmd=[*common(ff),'-f','rawvideo','-video_size','640x360','-framerate','30','-pixel_format','rgb24','-i','pipe:0',
        '-map','0:v:0','-an','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
        '-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv',
        '-c:v','libx264','-profile:v','high','-crf','13','-preset','veryfast','-x264-params',options,'-threads','1',
        '-video_track_timescale','30000','-movflags','+faststart',str(target_path)]
    base=background()
    with subprocess.Popen(cmd,stdin=subprocess.PIPE,stdout=subprocess.DEVNULL) as proc:
        for i in range(N):
            img=render(base,i)
            check(decode(img)==i,'Synthetic label mismatch')
            proc.stdin.write(img.tobytes())
        proc.stdin.close();check(proc.wait(timeout=120)==0,'Encoder failed')
    ref=root/'all-intra.mkv'
    run(ff,[*common(ff)[1:],'-protocol_whitelist','file','-i',target_path,'-map','0:v:0','-threads','1','-an',
       '-map_metadata','-1','-c:v','ffv1','-level','3','-g','1','-slicecrc','1','-fflags','+bitexact','-flags:v','+bitexact',ref])
    return target_path,ref
def frame_table(fp,video):
    out=json.loads(run(fp,['-v','error','-protocol_whitelist','file','-threads','1','-select_streams','v:0','-show_frames',
       '-show_entries','frame=key_frame,pict_type,pts','-of','json',video]))['frames']
    check(len(out)==N,'Unexpected number of frames')
    return out
def raw_frames(ff,video,kind):
    cmd=[*common(ff),'-protocol_whitelist','file','-i',str(video),'-map','0:v:0','-pix_fmt',kind,
       '-fps_mode','passthrough','-threads','1','-f','rawvideo','pipe:1']
    size=W*H*3//(2 if kind=='yuv420p' else 1)
    with subprocess.Popen(cmd,stdout=subprocess.PIPE) as proc:
        for i in range(N):
            data=proc.stdout.read(size);check(len(data)==size,'Short decoder output');yield data
        check(proc.stdout.read(1)==b'' and proc.wait(timeout=60)==0,'Decoder did not finish')
def verify(ff,fp,root,write):
    video=root/'long-gop.mp4';reference=root/'all-intra.mkv'
    main=indexed(fp,video);ref=indexed(fp,reference)
    check(main['keyframes']==KEYS and main['packets']==N and main['reordered']>0 and main['deltas']=={1000:N-1}
      and main['ptsFirst']==0 and main['stream']['codec_name']=='h264' and main['stream']['avg_frame_rate']=='30/1'
      and main['stream']['time_base']=='1/30000','Expected fixed 240-frame GOP and B picture reordering')
    check(ref['packets']==N and ref['keyframes']==list(range(N)) and ref['stream']['codec_name']=='ffv1','All-intra reference')
    ft=frame_table(fp,video);counts=collections.Counter(v['pict_type'] for v in ft)
    check(counts['I']==4 and counts['B']>450 and counts['P']>=100,'Picture stratification')
    rows=[];thumb=bytearray()
    for i,buffer in enumerate(raw_frames(ff,video,'yuv420p')):
        check(i*1000==ft[i]['pts'],'PTS mismatch')
        lum=np.frombuffer(buffer,dtype=np.uint8,count=W*H).reshape(H,W)
        thumb.extend(lum[4::8,4::8].tobytes())
        rows.append(dict(i=i,pts=ft[i]['pts'],picture=ft[i]['pict_type'],key=bool(ft[i]['key_frame']),label=bits(i),
               center=target(i),yuv=blob(buffer)))
    for i,b in enumerate(raw_frames(ff,reference,'yuv420p')):
        check(blob(b)==rows[i]['yuv'],'Intra pixel mismatch at '+str(i))
    for i,b in enumerate(raw_frames(ff,video,'rgb24')):
        rgb=np.frombuffer(b,dtype=np.uint8).reshape(H,W,3)
        check(decode(rgb)==i,'Encoded label no longer matches PTS')
        rows[i]['rgb']=blob(b)
    check(len({x['yuv'] for x in rows})==N,'Unexpected duplicate')
    # Decoder-only random entry independent from the normal sequential decode.
    seeks=[959,240,239,241,480,481,479,719,721,720,77,774,611,0]
    for i in seeks:
        one=run(ff,[*common(ff)[1:],'-protocol_whitelist','file','-ss',f'{i/FPS:.9f}','-i',video,
             '-map','0:v:0','-frames:v','1','-pix_fmt','yuv420p','-threads','1','-f','rawvideo','pipe:1'])
        check(blob(one)==rows[i]['yuv'],'Random seek mismatch at '+str(i))
    truth=dict(schema='dove-gop-reference-v1',frameCount=N,fps=FPS,width=W,height=H,gop=INTERVAL,
       markers=dict(x=POSITIONS,y=SLOTS,width=24,height=20,word='101 + Gray10 + even parity + inverted parity + 010',
           bottom='logical complement'),entries=rows)
    truth_data=(json.dumps(truth,sort_keys=True,ensure_ascii=True,separators=(',',':'))+'\n').encode('ascii')
    files={'long-gop.mp4':main['sha256'],'all-intra.mkv':ref['sha256'],'truth.json':blob(truth_data),'luma.bin':blob(thumb)}
    if write:
        with (root/'truth.json').open('xb') as dst:dst.write(truth_data)
        with (root/'luma.bin').open('xb') as dst:dst.write(thumb)
        manifest=dict(schema='dove-gop-media-v1',record='offline synthetic calibration only',files=files,
           counts=dict(counts),checks=dict(labels=N,independentSeeks=seeks,equalAllIntra=N,unique=N),
           engine=run(ff,['-version']).decode(errors='replace').splitlines()[0],ffmpegSHA256=digest(ff),ffprobeSHA256=digest(fp),
           clip=main,reference=dict(bytes=ref['bytes'],sha256=ref['sha256'],packets=ref['packets'],allKeyframes=True),
           luma='960 planes, uint8 studio-range Y, shape 45 x 80, source sample (x=4+8i,y=4+8j)')
        persist(root/'manifest.json',manifest)
    for name,expected in files.items():check(digest(root/name)==expected,'Fixture changed')
    known=json.loads((root/'manifest.json').read_text('ascii'))
    check(known['files']==files and known['counts']==dict(counts),'Manifest changed')
    print(json.dumps(dict(evidence='file decoder only',marker=N,counts=dict(counts),seeks=len(seeks),sizes={k:(root/k).stat().st_size for k in files},
           manifest=digest(root/'manifest.json'),files=files),indent=2))
def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('action',choices=['make','verify','original'])
    ap.add_argument('--ffmpeg',type=Path,default=DEFAULT)
    ap.add_argument('--tag',default='labels-v1')
    args=ap.parse_args()
    check(re.fullmatch('[a-z][a-z0-9-]{0,23}',args.tag),'tag')
    ff=args.ffmpeg.resolve(strict=True);fp=ff.with_name('ffprobe'+ff.suffix)
    check(LEDGER.is_dir() and LEDGER.resolve()==LEDGER and fp.is_file(),'workspace')
    base=LEDGER/'gop-audit'
    if not base.exists():base.mkdir()
    check(base.is_dir() and not base.is_symlink() and base.resolve()==base,'workspace alias')
    if args.action=='original':
        result=original(fp);summary=base/'original-metadata.json'
        if summary.exists():check(json.loads(summary.read_bytes())==json.loads(json.dumps(result)),'Original evidence drift')
        else:persist(summary,result)
        print('2 original streams checked locally. No locations saved.',digest(summary))
        return
    root=base/args.tag
    if args.action=='make':
        root.mkdir()
        encode(ff,root)
    check(root.resolve()==root and root.is_dir() and not root.is_symlink(),'work path')
    verify(ff,fp,root,args.action=='make')
if __name__=='__main__':main()
