/* Supply current adapter and overlay control tables to the demo transport. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {makeHost}=require('../tests/ae-mock.cjs');
function registry(){
  const a=makeHost();
  const native=path.join(__dirname,'../Dove/jsx');
  const optional=fs.readdirSync(native).filter(name=>/^heritage-[A-Za-z\d-]+\.jsx$/.test(name));
  for(const name of ['cuts.jsx','capture.jsx','bridge.jsx','../js/heritage.js','heritage.jsx',
    ...optional,'stack.jsx','live.jsx','roto.jsx','../js/envelope-math.js','../js/particle-layout32.js',
    'native-extra33.jsx','native-style32.jsx','native-particles.jsx','adapter33.jsx']) a.load(name);
  return a.g;
}
function definitions(){
  const g=registry();
  return {fx:g.DoveStack.definitions(),adapter:g.DoveAdapter.definitions()};
}
async function install(tables) {
  const base=await DoveDemoHost.request('hello');
  Object.assign(base.fx.types,tables.fx.types);
  const send=DoveDemoHost.request;
  DoveDemoHost.request=async function(action,payload) {
    const result=await send.apply(this,arguments);
    function fill(value) {
      if (!value || value.mode!=='bridge')return;
      const def=tables.adapter.types[value.preset];
      if (!def) return;
      value.adapter={...def,type:value.preset,params:{...def.defaults},input:'sequence'};
      value.params={...value.params,...def.defaults,...DovePresets.find(value.preset)?.params};
    }
    fill(result);fill(result?.data);fill(result?.data?.data);
    return result;
  };
}
module.exports={definitions,install,registry};
