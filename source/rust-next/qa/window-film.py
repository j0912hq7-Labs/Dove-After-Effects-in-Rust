"""Join verified native 4K exactly once in order. No duplicate endpoints, optical interpolation or audio."""
from pathlib import Path
import subprocess,sys,json,hashlib,os,re
home=Path(sys.argv[1]).resolve(strict=True)
version,label=sys.argv[2:4]
assert re.fullmatch('[a-f0-9]{8}',version) and re.fullmatch('wa[0-9]{2}',label)
assert home.name=='20261219-rust'
lab=home/'ae501'
folder=lab/'sequence-chain'/version/label
rows=json.loads((folder/'fullfilm.json').read_text(encoding='utf-8'))
rate='30000/1001'
assert set(map(int,rows))==set(range(43,80))
ff=Path(os.environ['DOVE_FF']).resolve(strict=True)
out=home/'实剪'/('闪白叠画中画-'+version+'-'+label+'.mp4')
assert not out.exists()
args=[str(ff),'-hide_banner','-loglevel','error','-xerror','-n','-threads','2','-f','image2pipe','-framerate',rate,'-vcodec','png','-i','pipe:0','-an','-filter_threads','2','-vf','scale=720:1280:flags=lanczos:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-preset','medium','-crf','14','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-movflags','+faststart','-threads','3',str(out)]
ordered=[]
with subprocess.Popen(args,stdin=subprocess.PIPE) as pipe:
 for f in range(43,80):
  row=rows[str(f)]
  assert row['frame']==f and row['layers']==49 and row['width']==2160 and row['height']==3840
  assert row['key']=='sq-'+label+('-open-' if 59<=f<=65 else '-film-')+str(f)
  raw=(lab/'images'/version/(row['key']+'.png')).read_bytes()
  assert hashlib.sha256(raw).hexdigest()==row['sha']
  pipe.stdin.write(raw)
  ordered.append({'frame':f,'file':row['key']+'.png','sha256':row['sha']})
 pipe.stdin.close()
 assert pipe.wait()==0
result=subprocess.run([str(ff),'-hide_banner','-v','error','-xerror','-i',str(out),'-map','0:v','-f','framemd5','-'],stdout=subprocess.PIPE,check=True,text=True).stdout
check=[r for r in result.splitlines() if r and not r.startswith('#')]
assert len(check)==37 and '1001/30000' in result and '720x1280' in result
assert [int(r.split(',')[2]) for r in check]==list(range(37))
pairs=[i+43 for i in range(1,len(check)) if check[i].split(',')[-1]==check[i-1].split(',')[-1]]
data={'version':version,'label':label,'ordered':ordered,'sourceDimensions':[2160,3840],'size':[720,1280],'frameRate':rate,'start':43,'frames':37,'decodedIdenticalToPrior':pairs,'ffmpegMD5':result,'sha256':hashlib.sha256(out.read_bytes()).hexdigest()}
with out.with_suffix('.json').open('x',encoding='utf-8') as fp:json.dump(data,fp,ensure_ascii=False,indent=2)
print(out,len(check),pairs,data['sha256'])
