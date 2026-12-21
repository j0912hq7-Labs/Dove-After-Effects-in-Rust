'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),crypto=require('crypto'),cp=require('child_process');
const [home,run,prev,id,number,action]=process.argv.slice(2);
assert(/^ae5\d\d$/.test(id));
const root=path.resolve(__dirname,'..','Dove'),out=path.join(home,id),cep=path.join(process.env.APPDATA,'Adobe/CEP/extensions'),dest=path.join(cep,'DoveRustLab_'+id),prefs=path.join(process.env.APPDATA,'Adobe/After Effects/27.0');
const proof=path.join(run,id);
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function save(filename,obj){fs.writeFileSync(filename,JSON.stringify(obj,null,2),{flag:'wx'});}
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
function inventory(dir){
 const result={};
 function visit(at,prefix){
  assert(!fs.lstatSync(at).isSymbolicLink());
  for(const t of fs.readdirSync(at,{withFileTypes:true})){
   assert(!t.isSymbolicLink());const name=prefix+t.name,f=path.join(at,t.name);
   if(t.isDirectory())visit(f,name+'/');else {assert(t.isFile()); result[name]=sha(f);}
  }
 }
 visit(dir,'');return result;
}
if(action==='check'){
 const c=read(path.join(out,'cep-stage.json'));
 if(c.zip){
  assert.equal(id,'ae501');assert.equal(c.proof,proof);assert.equal(c.output,out);
  console.log(require('./zip-host.cjs').confirm(c.content,c.zip,'check'));process.exit();
 }
 assert.equal(c.extension,dest);
 assert.deepEqual(inventory(dest),c.installed);assert.deepEqual(inventory(path.join(cep,'Dove')),c.baseline);assert.deepEqual(inventory(path.join(cep,'DoveNext')),c.next);
 console.log('verified',c.content,Object.keys(c.installed).length);process.exit();
}
assert(!fs.existsSync(out)&&!fs.existsSync(dest)&&!fs.existsSync(proof));
const plan=read(path.join(prev,'delivery-r26/payload-source.json')),next=inventory(path.join(cep,'DoveNext')),baseline=inventory(path.join(cep,'Dove'));
assert.deepEqual(next,plan.all.win);
for (const n of fs.readdirSync(cep)) {
 const file=path.join(cep,n,'CSXS/manifest.xml');
 if(fs.existsSync(file))assert(!fs.readFileSync(file,'utf8').includes('com.local.dove.rust'),n);
}
const source=path.join(home,'backup/baseline.aep'),old=read(path.join(prev,'desktop-readback.json'));
assert.equal(sha(source),old.hash.toLowerCase());assert.equal(+number,Number(number));assert(+number>1024);
fs.mkdirSync(out);fs.mkdirSync(proof);fs.mkdirSync(path.join(out,'tmp'));
const manifestFile=path.join(proof,'frozen.json');
cp.execFileSync(process.execPath,[path.join(__dirname,'seal.cjs'),manifestFile],{windowsHide:true});
const manifest=read(manifestFile),content=manifest.content;
assert.deepEqual(inventory(root),manifest.snap);
const tmp=path.join(out,'DoveStage');
fs.cpSync(root,tmp,{recursive:true,force:false,errorOnExist:true});
fs.cpSync(path.join(cep,'DoveNext/bin'),path.join(tmp,'bin'),{recursive:true});
const debug='<ExtensionList><Extension Id="com.local.dove.rust.panel"><HostList><Host Name="AEFT" Port="'+number+'"/></HostList></Extension></ExtensionList>';
fs.writeFileSync(path.join(tmp,'.debug'),debug,{flag:'wx'});
const expected={...manifest.snap,...Object.fromEntries(Object.entries(next).filter(([k])=>k.startsWith('bin/'))),'.debug':sha(path.join(tmp,'.debug'))};
assert.deepEqual(inventory(tmp),expected);
const fixture=path.join(out,'fixture.aep');fs.copyFileSync(source,fixture,fs.constants.COPYFILE_EXCL);
const before={};
for(const n of ['Workspaces-CN.xml','修改后的工作区/UserWorkspace.xml','ModifiedWorkspaces/UserWorkspace.xml','Workspaces.xml']){
 const f=path.join(prefs,n);if(!fs.existsSync(f))continue;
 const to=path.join(out,'layout-before',n);
 fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(f,to,fs.constants.COPYFILE_EXCL);before[n]=sha(f);
}
const config={run:id,port:+number,extension:dest,content,baseline,next,installed:expected,output:out,fixture,temp:path.join(out,'tmp'),proof,before,sourceSha:sha(source)};
save(path.join(out,'cep-stage.json'),config);save(path.join(proof,'cep-stage.json'),config);
const launcher=fs.readFileSync(path.join(__dirname,'launch.jsx.in'),'utf8').replace(/#OUT#/g,out.replace(/\\/g,'/')).replace(/#MENU#/g,'德芙 Dove Rust').replace(/[^\x00-\x7f]/g,t=>'\\u'+t.charCodeAt(0).toString(16).padStart(4,'0'));
fs.writeFileSync(path.join(out,'launch.jsx'),launcher,{flag:'wx'});
fs.renameSync(tmp,dest);assert.deepEqual(inventory(dest),expected);
console.log(id,content,'R26 verified',Object.keys(next).length,'Dove',Object.keys(baseline).length,'Rust',Object.keys(expected).length,config.port);
