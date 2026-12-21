/* Shared signed progress graph. X is time; Y is progress, not velocity. */
(function (w) {
  'use strict';
  var PAD = 26;
  function range(pts) {
    var lo = -1, hi = 2;
    pts.forEach(function (p) { lo = Math.min(lo, Math.floor(p[1])); hi = Math.max(hi, Math.ceil(p[1])); });
    return [lo, hi];
  }
  function layout(cv, pts) {
    var r = cv.getBoundingClientRect(), bounds = cv._doveDragRange || range(pts);
    return {r:r, lo:bounds[0], hi:bounds[1], width:r.width, height:r.height};
  }
  function xy(p, W, H, b) { return [PAD + p[0] * (W - 2 * PAD), H - PAD - (p[1] - b[0]) / (b[1] - b[0]) * (H - 2 * PAD)]; }
  function fromEvent(e, cv, pts) {
    var a = layout(cv, pts);
    return [(e.clientX - a.r.left - PAD) / (a.width - 2 * PAD), a.lo + (a.height - PAD - e.clientY + a.r.top) / (a.height - 2 * PAD) * (a.hi - a.lo)];
  }
  function hit(e, cv, pts) {
    var a = layout(cv, pts), best = -1, distance = 14;
    pts.forEach(function (p, i) {
      if (!i || i === pts.length - 1) return;
      var q = xy(p, a.width, a.height, [a.lo, a.hi]), dx = e.clientX - a.r.left - q[0], dy = e.clientY - a.r.top - q[1], d = Math.sqrt(dx * dx + dy * dy);
      if (d < distance) { distance = d; best = i; }
    });
    return best;
  }
  function draw(g, W, H, pts, opts) {
    opts = opts || {}; var b = opts.range || range(pts), N = 180, i, q;
    function point(x,y) { return xy([x,y], W,H,b); }
    function line(x1,y1,x2,y2) { var a = point(x1,y1), z = point(x2,y2); g.beginPath(); g.moveTo(a[0],a[1]); g.lineTo(z[0],z[1]); g.stroke(); }
    g.clearRect(0,0,W,H);
    if (opts.grid) {
      g.font = '10px sans-serif'; g.fillStyle = '#b99b79';
      for (i=0;i<=4;i++) { g.strokeStyle='rgba(246,224,189,.08)'; line(i/4,b[0],i/4,b[1]); }
      var ys=[b[0],0,1,b[1]];
      ys.forEach(function(y,n) {
        if (ys.indexOf(y)!==n) return;
        g.strokeStyle=y===0?'rgba(226,178,123,.48)':'rgba(246,224,189,.12)'; line(0,y,1,y);
        var z=point(0,y);g.fillText(Math.round(y*100)+'%',1,z[1]-3);
      });
    }
    g.lineWidth=opts.line||2.6;g.lineJoin='round';g.lineCap='round';g.strokeStyle='#f6dfb8';g.beginPath();
    for(i=0;i<=N;i++){q=point(i/N,w.DoveCurve.evaluate(pts,i/N));if(i)g.lineTo(q[0],q[1]);else g.moveTo(q[0],q[1]);}g.stroke();
    if(opts.points)pts.forEach(function(p,k){q=point(p[0],p[1]);g.beginPath();g.arc(q[0],q[1],k===opts.selected?7:5,0,Math.PI*2);g.fillStyle=(k===0||k===pts.length-1)?'#a17a54':(k===opts.selected?'#e2b27b':'#fff4e6');g.fill();});
  }
  w.DoveCurveView={range:range,draw:draw,fromEvent:fromEvent,hit:hit,freeze:function(cv,pts){cv._doveDragRange=range(pts);},release:function(cv){delete cv._doveDragRange;}};
})(window);
