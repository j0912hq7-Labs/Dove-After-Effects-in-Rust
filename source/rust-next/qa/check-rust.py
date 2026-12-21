"""Run the non-Adobe Rust tests outside the product tree and record every status."""
from pathlib import Path
from registry_check import embedded_inputs
import argparse, hashlib, json, os, re, subprocess, time, sys
target='wasm32-unknown-unknown'
packages=('crates/shot-clock','crates/preview-size','heritage-core','core','audio-core','vision-core')
def sha(p):
 return hashlib.sha256(p.read_bytes()).hexdigest()
def inspect(src):
 return embedded_inputs(src) | {p.relative_to(src).as_posix():sha(p) for name in packages
  for p in sorted((src/name).rglob('*')) if p.is_file() and 'target' not in p.parts
  and (p.name in ('Cargo.toml','Cargo.lock') or p.suffix=='.rs')}
def run(src,out):
 src=src.resolve(strict=True)
 out=out.resolve()
 if out==src or out.is_relative_to(src) or out.exists():raise ValueError('Choose a fresh external work directory')
 out.mkdir(parents=True);before=inspect(src)
 tmp=out/'tmp';tmp.mkdir()
 env={k:v for k,v in os.environ.items() if k not in ['RUSTFLAGS','CARGO_ENCODED_RUSTFLAGS','CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS']}
 env.update(CARGO_TARGET_DIR=str(out/'build'),TEMP=str(tmp),TMP=str(tmp),CARGO_NET_OFFLINE='true',
            CARGO_INCREMENTAL='0',CARGO_BUILD_JOBS='2',RUST_TEST_THREADS='2')
 results=[]
 def test(label,cwd,args):
  stamp=time.monotonic();log=out/(label+'.txt')
  with log.open('xb') as f:
   r=subprocess.run([str(x) for x in args],stdin=subprocess.DEVNULL,stdout=f,stderr=subprocess.STDOUT,
          env=env,cwd=cwd,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  b=log.read_text('utf8',errors='replace')
  score=re.findall(r'test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored',b)
  result=dict(name=label,args=list(map(str,args)),exit=r.returncode,log=log.name,sha256=sha(log),
              wall=round(time.monotonic()-stamp,3),passed=sum(int(x[0]) for x in score),
              failed=sum(int(x[1]) for x in score),ignored=sum(int(x[2]) for x in score))
  results.append(result);print(label,'exit',r.returncode,'passed',result['passed'],flush=True)
  return r.returncode==0
 for package in packages:
  cwd=src/package;label=cwd.name
  test(label+'-format',cwd,['cargo','fmt','--all','--','--check'])
  test(label+'-test',cwd,['cargo','test','--frozen'])
  test(label+'-clippy',cwd,['cargo','clippy','--frozen','--all-targets','--','-D','warnings'])
  if package in ('core','audio-core','vision-core'):
   test(label+'-wasm',cwd,['cargo','clippy','--frozen','--target',target,'--lib','--','-D','warnings'])
 hints=src/'audio-core/hints'
 exe=out/('hint-test.exe' if os.name=='nt' else 'hint-test')
 if test('hint-build',hints,['rustc','--edition','2021','--test','lib.rs','-o',exe]):
  test('hint-test',hints,[exe])
 ok=all(r['exit']==0 for r in results) and before==inspect(src)
 report=dict(compiler=subprocess.check_output(['rustc','-Vv'],text=True),sources=before,checks=results,
          sameSources=before==inspect(src),ok=ok,passed=sum(x['passed'] for x in results),
          ignored=sum(x['ignored'] for x in results),failedTasks=[x['name'] for x in results if x['exit']])
 (out/'results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n','utf-8')
 print({k:report[k] for k in ('ok','passed','ignored','failedTasks')});return 0 if ok else 1
if __name__=='__main__':
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--dev',type=Path,default=Path(__file__).resolve().parents[1]);ap.add_argument('--out',type=Path,required=True)
 a=ap.parse_args();sys.exit(run(a.dev,a.out))