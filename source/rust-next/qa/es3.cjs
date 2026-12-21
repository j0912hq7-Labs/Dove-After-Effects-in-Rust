'use strict';
const fs=require('fs'),path=require('path'),acorn=require('internal/deps/acorn/acorn/dist/acorn');
const root=path.join(__dirname,'../Dove'),file='jsx/bootstrap.jsx';
const target=[file,...Array.from(fs.readFileSync(path.join(root,file),'utf8').matchAll(/load\('(.+?)',/g),m=>m[1])];
let errors=0;
for(const f of target){
 const code=fs.readFileSync(path.join(root,f),'utf8');
 try{acorn.parse(code,{ecmaVersion:3,allowReserved:'never'})}catch(e){console.error(f,e.message);errors++}
}
console.log('ES3',target.length,'errors',errors);if(errors)process.exitCode=1;
