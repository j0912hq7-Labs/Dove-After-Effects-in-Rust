'use strict';
// A read-only progress review of completed synthetic captures. Only the
// private project evidence tree receives the derived pictures. This script
// never connects to a running host, writes a batch or edits the product.
const path=require('node:path'),a=require('node:assert/strict');
const disk=require('./studio-assets.cjs'),atlas=require('./studio-atlas.cjs');
const [id,content,tagList,group='finished',select,...extra]=process.argv.slice(2);
a.equal(extra.length,0);a.match(content,/^[a-f0-9]{8}$/);
const cfg={...disk.config(id),content},tags=tagList.split(',');
const inputs=disk.stage(cfg.output,false);
const original=disk.reviewRoot;
const destination=disk.child(original,['atlas-review',id],true);
const pack=atlas.candidate(cfg,tags,group,inputs,{reviewOnly:true,select});
const home=atlas.persist({...cfg,output:destination},pack);
console.log(JSON.stringify({cards:pack.report.cards.length,needsReview:pack.report.cards.filter(c=>c.warn.length).map(c=>c.id),
 unselected:pack.report.unselected.length,home}));
