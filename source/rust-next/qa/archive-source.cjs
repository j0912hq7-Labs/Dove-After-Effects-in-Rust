'use strict';
const fs=require('fs'),p=require('path'),crypto=require('crypto'),a=require('assert/strict');
const dev=p.resolve(__dirname,'..'),name=process.argv[2];
a(/^[a-zA-Z0-9-]+$/.test(name));
const base=p.resolve(process.env.DOVE_LAB,'backup',name);
a(!fs.existsSync(base));fs.mkdirSync(base,{recursive:true});
const data={},sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function visit(src,to,prefix=''){
 const d=fs.lstatSync(src);a(d.isDirectory()&&!d.isSymbolicLink());
 for(const item of fs.readdirSync(src,{withFileTypes:true})){
  const f=p.join(src,item.name),g=p.join(to,item.name);
  a(!item.isSymbolicLink());if(item.isDirectory()){
   if(['.git','node_modules','target','.fast','__pycache__'].includes(item.name))continue;
   fs.mkdirSync(g);visit(f,g,prefix+item.name+'/');
  }else{
   a(item.isFile());const h=sha(f);fs.copyFileSync(f,g,fs.constants.COPYFILE_EXCL);a.equal(sha(g),h,f);data[prefix+item.name]=h;
  }
 }
}
visit(dev,base);fs.writeFileSync(base+'-sha256.json',JSON.stringify(data,null,2),{flag:'wx'});console.log(base,Object.keys(data).length);