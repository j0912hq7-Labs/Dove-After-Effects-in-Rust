
'use strict';
const n=require('./native-lib.cjs'),{main,js,call,log,status,probe,fixture,fs,path,cfg,out,assert,info,wait,shot}=n;
main(async()=>{
 const [op,body,filename]=process.argv.slice(3);
 if(op==='hot'){
  const v=await status();
  assert(!v.loading&&!v.locked&&!v.bound,'only empty idle');
  const panel=await js('DoveStudioState()');
  assert(!panel.busy&&!panel.editing&&!panel.uncertain);
  const st=await fixture();assert(st.instances.length===0 && st.layers===47);
  require('child_process').execFileSync(process.execPath,[path.join(__dirname,'hot.cjs'),process.env.DOVE_LAB,cfg.proof.slice(0,-(cfg.run.length+1)),path.resolve(cfg.proof,'../../20261218-rewrite'),cfg.run],{windowsHide:true,stdio:'inherit'});
  log("before-hot",{from:cfg.content,to:JSON.parse(fs.readFileSync(path.join(out,'cep-stage.json'))).content});
  await call('Page.reload',{ignoreCache:true});return;
 }
 const v=op==='read'?await probe(body):op==='dom'?await js(body):op==='status'?[await status(),await fixture()]:op==='shot'?await shot(body):null;
 if(filename)fs.writeFileSync(path.join(out,n.ensure(filename)+'.json'),JSON.stringify(v,null,2),{flag:'wx'});
 if(v!==undefined)console.log(JSON.stringify(v).slice(0,2500));
});