'use strict';
const fs=require('fs'), path=require('path'), crypto=require('crypto');
const ABI=10001;
function bytesOf(){return fs.readFileSync(path.join(__dirname,'..','wasm','engine.wasm'));}
function open(){const b=bytesOf();return prepare(b,new WebAssembly.Instance(new WebAssembly.Module(b),{}));}
async function load(){const b=bytesOf();const module=await WebAssembly.compile(b);return prepare(b,await WebAssembly.instantiate(module,{}));}
function prepare(bytes,instance){
    const x=instance.exports, limit=x.dove_limit();
    function call(q){
        const text=Buffer.from(JSON.stringify(q),'utf8');
        if(text.length>limit)throw Error('参数数据超过工作区上限，请缩小本次操作范围。');
        const dest=x.dove_input();
        new Uint8Array(x.memory.buffer,dest,text.length).set(text);
        const len=x.dove_call(text.length);
        if(!len||len>limit*2)throw Error('Rust 未能返回完整结果。');
        const result=JSON.parse(Buffer.from(x.memory.buffer,x.dove_result(),len).toString('utf8'));
        if(!result.ok)throw Error(result.error||'无法求值');
        return result.data;
    }
    if(call({op:'hello'}).abi!==ABI)throw Error('时间引擎版本与面板不一致。');
    const sha=crypto.createHash('sha256').update(bytes).digest('hex');
    const monitor=()=>require('./monitor-wasm.cjs').fromExports(x,sha);
    return Object.freeze({call,abi:ABI,sha,monitor,
        page:crypto.randomBytes(12).toString('hex'),digest:q=>crypto.createHash('sha256').update(JSON.stringify(q)).digest('hex')});
}
module.exports={load,open,ABI};
