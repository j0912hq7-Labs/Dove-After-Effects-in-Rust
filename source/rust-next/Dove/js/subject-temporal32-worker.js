'use strict';
const fs=require('fs'),api=require('./subject-temporal32.js');
let stopped=false,activeChild=null;
process.on('SIGTERM',()=>{stopped=true;if(activeChild)activeChild.kill();});
process.on('SIGINT',()=>{stopped=true;if(activeChild)activeChild.kill();});
function emit(value){process.stdout.write(JSON.stringify(value)+'\n');}
async function main(){const job=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const result=await api.run(job.packet,Object.assign({},job.options,{stopped:()=>stopped,onChild:child=>{activeChild=child;},progress:emit}));emit({done:true,manifestPath:result.manifestPath,generation:result.generation});}
main().catch(e=>{emit({error:e.message,code:e.code||'TEMPORAL_FAILED'});process.exitCode=1;});
