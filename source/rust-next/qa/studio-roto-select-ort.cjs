'use strict';
// Test-only ORT boundary. The Windows worker loads this file through its
// existing --ort option. It never changes the installed runtime's settings.
const path=require('node:path'),assert=require('node:assert/strict');
const model=process.argv[process.argv.indexOf('--model')+1];
const fake=model===__filename;
if(fake){
  module.exports={
    Tensor:class{constructor(t,data){this.data=data;}},
    InferenceSession:{async create(){
      return {inputNames:['input'],outputNames:['saliency'],async release(){},
        async run({input}){
          const frame=Math.round((input.data[0]+.5)*255);
          const data=new Float32Array(1024*1024);
          data.fill(.02);
          for(let y=245;y<790;y++)data.fill(.96,y*1024+100,y*1024+388);
          if(frame!==200){
            const left=560+43*frame;
            for(let y=335;y<655;y++){
              data.fill(.24,y*1024+left-3,y*1024+left+140);
              data.fill(.88,y*1024+left,y*1024+left+137);
            }
          }
          return {saliency:{data}};
        }
      };
    }}
  };
}else{
  const root=path.join(process.env.DOVE_LAB,'studio-ort','bin');
  assert.equal(model,path.join(root,'model','isnet-general-use.onnx'));
  const ort=require(path.join(root,'ort','node_modules','onnxruntime-node'));
  module.exports={Tensor:ort.Tensor,InferenceSession:{async create(file,options){
    assert.equal(file,model);assert.deepEqual(options.executionProviders,['cpu']);
    return ort.InferenceSession.create(file,{...options,intraOpNumThreads:1,interOpNumThreads:1,executionMode:'sequential'});
  }}};
}
