'use strict';
const t=require('node:test'),a=require('node:assert/strict'),p=require('node:path'),cp=require('node:child_process');
const {once}=require('node:events'),rl=require('node:readline');
const port=require('../Dove/js/monitor-pipe.cjs'),png=require('../Dove/js/png.js');
function photo(w,h,v){
 const data=Buffer.alloc(w*h*4,v);for(let i=3;i<data.length;i+=4)data[i]=255;
 const s='data:image/png;base64,'+png.encode(w,h,'rgba',data).toString('base64');
 return {s,data};
}
const params={master:0,flash:55,bloom:30,lightColor:[1,1,1],highlightSafe:0};
t('draft IPC | pure admission no old key, stale serial, oversized or wrong digest',()=>{
 let used=0,cleared=0;
 const run=port.server({digest:'abc',attach(){used++;return true;},clear(){cleared++;},paint(d){d.fill(9);return true;}});
 const spec={op:'bind',key:7,digest:'abc',w:16,h:32,params,raw:'a',actual:'b'},draw={op:'draw',key:7,n:1,digest:'abc'};
 a.equal(run({...spec,digest:'wrong'}),false);a.equal(used,0);
 a.equal(run(spec),true);a.equal(used,1);
 a.equal(run({...spec,key:6}),false);a.equal(run({...draw,key:6,op:'close'}),false);
 a.deepEqual(Buffer.from(run(draw),'base64'),Buffer.alloc(16*32*4,9));
 a.equal(run(draw),false);a.equal(run({...draw,n:2,op:'close'}),true);
 a.equal(run({...draw,n:3}),false);
 a.equal(run({...spec,key:8,h:16385}),false);a.equal(used,1);a.equal(cleared,3);
});
t('draft IPC | real child uses the same loaded WASM, separate reply channel, zero == raw', {timeout:18000},async()=>{
 const child=cp.spawn(process.execPath,[p.join(__dirname,'../Dove/js/rust-worker.cjs')],{stdio:['pipe','pipe','pipe','ipc'],serialization:'json',windowsHide:true});
 const bus=port.client(child),lines=rl.createInterface({input:child.stdout}),closed=once(child,'close');
 try{
   const line=JSON.parse((await once(lines,'line'))[0]);a.equal(line.ready,true);
   const x=bus.open(line.sha),pic=photo(120,214,36),d=new Uint8ClampedArray(120*214*4);
   a(await x.attach(120,214,pic.s,pic.s,params));
   const hello=once(lines,'line');child.stdin.write(JSON.stringify({n:1,q:{op:'hello'}})+'\n');
   a(await x.paint(d,0,55,30));a.deepEqual(Buffer.from(d),pic.data);
   a.equal(JSON.parse((await hello)[0]).value.abi,line.abi);
   a(await x.paint(d,40,55,30));a(d[0]>36);
   const stale=x.paint(d,60,55,30);x.clear();a.equal(await stale,false);
   const y=bus.open(line.sha),big=photo(512,512,1),large=new Uint8ClampedArray(512*512*4);
   a(await y.attach(512,512,big.s,big.s,params));a(await y.paint(large,0,55,30));
   a.deepEqual(Buffer.from(large),big.data);y.clear();
   const bad=bus.open(line.sha);a.equal(await bad.attach(64,64,'bad','bad',params),false);
   a.equal(await bus.open('0'.repeat(64)).attach(120,214,pic.s,pic.s,params),false);
 } finally {
   bus.stop();child.stdin.end();const [code]=await closed;a.equal(code,0);
 }
});