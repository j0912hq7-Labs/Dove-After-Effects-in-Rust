'use strict';
// Separate process per run. Only the designated AE operator uses the native
// driver, attachment and gallery inspection commands. This launcher makes
// no connection on its own. A target is an exact name, never a path.
const a=require('node:assert/strict'),path=require('node:path');
const targets=Object.freeze([
 'studio-assets','studio-native','studio-atlas','studio-import','studio-overlay',
 'studio-review','studio-evaluate','studio-gallery-audit','studio-gallery-blind',
 'attach-atlas','gallery-walk','chocolate-audit','chocolate-view'
]);
function resolveTarget(name){
 a(targets.includes(name),'Expected one of '+targets.join(', '));
 return path.join(__dirname,name+'.cjs');
}
if(require.main===module){
 const file=resolveTarget(process.argv[2]);
 require('./chocolate-profile.cjs').activate();
 process.argv.splice(1,2,file);
 require('node:module').runMain(file);
}
module.exports={targets,resolveTarget};
