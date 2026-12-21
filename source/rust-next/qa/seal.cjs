'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict');
const root=path.resolve(__dirname,'../Dove'),boot='jsx/bootstrap.jsx';
const get=rel=>fs.readFileSync(path.join(root,rel));
function hash(b){return crypto.createHash('sha256').update(b).digest('hex')}
function fnv(b){let h=0x811c9dc5;for(const x of b)h=Math.imul(h^x,16777619)>>>0;return h.toString(16).padStart(8,'0')}
const keys=fs.readdirSync(root,{recursive:true,withFileTypes:true}).filter(t=>t.isFile()).map(t=>path.relative(root,path.join(t.parentPath,t.name)).replace(/\\/g,'/')).sort();
assert.ok(keys.includes('wasm/engine.wasm'));assert.ok(keys.includes('wasm/audio.wasm'));
for(const file of keys){assert(!/(\.\.|^\.|;|=|^bin\/)/.test(file),file);assert(!fs.lstatSync(path.join(root,file)).isSymbolicLink());}
for(const file of ['index.html','camera.html']){
 for(const m of get(file).toString().matchAll(/(?:src|href)="((?:js|css|img)\/[^"]+)"/g))assert(keys.includes(m[1]),m[1]);
}
// Every image remains in TABLE, snap and the installer. The host checks
// the catalog, and the local reader hashes the actual bytes it decodes.
require('./studio-partition.cjs').partition(keys,get);
const table=keys.filter(k=>k!==boot).map(k=>k+'='+fnv(get(k))).join(';');
const script=get(boot).toString('utf8'),updated=script.replace(/var TABLE = '[^']*';/,"var TABLE = '"+table+"';");
assert(updated.includes("var TABLE = '"+table+"';"));
if(script!==updated)fs.writeFileSync(path.join(root,boot),updated);
const data={build:'com.local.dove.rust/3.4.0',content:fnv(Buffer.from(table)),snap:Object.fromEntries(keys.map(k=>[k,hash(get(k))]))};
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(data,null,2),{flag:'wx'});
console.log(data.build,data.content,keys.length,hash(get('wasm/engine.wasm')));
