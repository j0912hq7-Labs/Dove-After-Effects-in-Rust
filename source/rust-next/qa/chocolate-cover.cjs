'use strict';
// Poster selection is editorial metadata, never passed to AE. Offset is
// relative to the captured window, not the peak nor an extra holding frame.
const a=require('node:assert/strict');
const offsets=Object.freeze({
 'fx-glow':-2, // See the halo against cream before the cut to dark praline.
 timeslice:1, // Clearly visible staggered split, clear of the signature.
 'roto-2':-2, // Retained foreground still visible as the truffle fills in.
 'voronoi-shatter':-1, // Visible shards rather than the nearly complete reveal.
 'fx-ov-anamorphic-sweep':-1, // Keep highlight on the embossed script.
 'fx-ov-velvet-vignette':-1, // The falloff is visible against a pale field.
 'pixel-sort-melt':-1, // The stepped edges are visible on the strawberry.
 'fx-gl-signal-drop':-2 // Whole bar and side edges show the signal shear together.
});
function choose(c){
 a.match(c.id,/^[\w-]+$/);a(Number.isSafeInteger(c.first)&&Number.isSafeInteger(c.last)&&Number.isSafeInteger(c.peak));
 a.equal(c.last-c.first,11);
 const recipe=c.peak-c.first;a(recipe>=0&&recipe<12,'peak beyond sample');
 const offset=Object.hasOwn(offsets,c.id)?offsets[c.id]:0;
 const value=recipe+offset;
 a(value>=0&&value<12,'poster beyond sample');
 return value;
}
function check(c){
 const slot=choose(c);
 a.equal(c.cover,slot,'unexpected cover for '+c.id);
 if(c.frames){a.equal(c.frames.length,12);a.equal(c.frames[slot].i,c.first+slot);}
 return slot;
}
module.exports={choose,check,offsets};