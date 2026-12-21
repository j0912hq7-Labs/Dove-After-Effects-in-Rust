'use strict';
// These tests cover parser and data-quality checks only. No emulation of
// Darwin, executable permissions, signatures or model inference.
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs');
const path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const check=require('./mac-check.cjs');
const png=require('../Dove/js/png.js');
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const root=path.resolve(process.argv[2]||process.env.DOVE_MAC_TEST_DIR||'.');
test('non-Mac execution exits before reading applications or writing outputs',{skip:process.platform==='darwin'},()=>{
 const res=cp.spawnSync(process.execPath,[path.join(__dirname,'mac-check.cjs')],{encoding:'utf8',windowsHide:true});
 assert.equal(res.status,64);assert.match(res.stderr,/macOS/);
});
test('fixture is exact public CC0 file with expected dimensions and checksum',()=>{
 const b=fs.readFileSync(path.join(__dirname,'mac-coffee.png'));
 assert.equal(sha(b),'cc02f8ca188b167c775a7101b5d767d1e71792cf762c33d6fa15a4599b5a8de7');
 const img=png.decode(b);assert.deepEqual([img.width,img.height,img.depth,img.channels],[600,400,8,3]);
});
test('audio smoke on this platform uses the actual shipped Wasm',()=>{
 const a=check.audioProbe(require('../Dove/js/audio-analysis.js'));
 assert.deepEqual(a,{abi:10004,sample:62400,candidate:39});
});
test('mask signal must be nonconstant and have foreground and background',()=>{
 const b=new Uint8Array(600*400);
 const metrics=()=>check.decodeSummary(png,png.encode(600,400,'gray8',b),'mask');
 assert.equal(metrics().ok,false);b.fill(255);assert.equal(metrics().ok,false);
 for(let i=0;i<b.length;i++)b[i]=i%600<300?0:255;
 const x=metrics();assert.equal(x.ok,true);assert.equal(x.coverage,.5);
});
test('depth signal must include populated bins and sufficient range',()=>{
 const b=new Uint16Array(600*400);
 const metrics=()=>check.decodeSummary(png,png.encode(600,400,'gray16',b),'depth');
 b.fill(32767);assert.equal(metrics().ok,false);
 for(let i=0;i<b.length;i++)b[i]=i%600<300?0:65535;
 assert.equal(metrics().ok,false);
 for(let i=0;i<b.length;i++)b[i]=Math.round((i%600)/599*65535);
 const r=metrics();assert(r.ok&&r.bins8===256&&r.depth===16);
});
test('CRC, truncated image, incorrect resolution and depth are rejected',()=>{
 const b=png.encode(600,400,'gray8',new Uint8Array(600*400));
 assert.throws(()=>check.decodeSummary(png,b,'depth'),/位深/);
 assert.throws(()=>check.decodeSummary(png,b.subarray(0,b.length-1),'mask'),/尺寸/);
 const wrong=png.encode(599,400,'gray8',new Uint8Array(599*400));
 assert.throws(()=>check.decodeSummary(png,wrong,'mask'),/尺寸/);
 b[46]^=1;
 assert.throws(()=>check.decodeSummary(png,b,'mask'),/校验/);
});
test('relative paths reject traversal and foreign path syntax',()=>{
 for(const k of ['/root','../x','a/./b','a//b','D:job','a\\b','a/\0x'])assert.throws(()=>check.relative(root,k));
 assert.equal(check.relative(root,'bin/mac/node'),path.join(root,'bin/mac/node'));
});
test('empty inventory cannot claim a match, injected files are rejected',()=>{
 const folder=path.join(__dirname,'../Dove/wasm');
 const keys=fs.readdirSync(folder).sort();
 const files=Object.fromEntries(keys.map(name=>[name,sha(fs.readFileSync(path.join(folder,name)))]));
 assert(check.inventory(folder,files).ok);
 const changed={...files,[keys[0]]:'0'.repeat(64)};
 assert.deepEqual(check.inventory(folder,changed).changes,[keys[0]]);
 assert.deepEqual(check.inventory(folder,{...files,'missing.wasm':'0'.repeat(64)}).missing,['missing.wasm']);
 assert.throws(()=>check.inventory(folder,{}),/额外文件/);
});
