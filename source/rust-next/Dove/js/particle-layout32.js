/* Deterministic, bounded continuous-color particle geometry. ES3 / ASCII. */
(function(root,factory){var api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.DoveParticleLayout32=api;})
(typeof $!=='undefined'&&$.global?($.global.__DoveBoot||$.global):(typeof window!=='undefined'?window:this),function(){
    function finite(v){return typeof v==='number'&&isFinite(v);}
    function integer(v,lo,hi){return finite(v)&&Math.floor(v)===v&&v>=lo&&v<=hi;}
    function fail(s){throw Error(s);}
    function random(seed){var s=seed>>>0;return function(){s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
    function clip(poly,nx,ny,limit){var out=[],i,a,b,da,db,t;for(i=0;i<poly.length;i++){a=poly[i];b=poly[(i+1)%poly.length];da=a[0]*nx+a[1]*ny-limit;db=b[0]*nx+b[1]*ny-limit;if(da<=0)out.push(a);if((da<=0)!==(db<=0)){t=da/(da-db);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}}return out;}
    function bounds(polys,W,H){var x0=W,y0=H,x1=0,y1=0,i,j,p;for(i=0;i<polys.length;i++)for(j=0;j<polys[i].length;j++){p=polys[i][j];x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1]);}x0=Math.max(0,Math.floor(x0)-1);y0=Math.max(0,Math.floor(y0)-1);return [x0,y0,Math.min(W,Math.ceil(x1)+1)-x0,Math.min(H,Math.ceil(y1)+1)-y0];}
    function validate(q){if(!q||!integer(q.width,16,16384)||!integer(q.height,16,16384)||!integer(q.count,4,64)||!integer(q.seed,0,4294967295)||!(q.bytesPerChannel===1||q.bytesPerChannel===2||q.bytesPerChannel===4)||!finite(q.budgetBytes)||q.budgetBytes<=0)fail('INVALID_PARTICLE_PLAN');}
    function finish(type,q,fragments){var crop=0,grains=0,i;for(i=0;i<fragments.length;i++){var f=fragments[i];f.sourceRect=bounds(f.polygons,q.width,q.height);f.localPivot=[f.pivot[0]-f.sourceRect[0],f.pivot[1]-f.sourceRect[1]];crop+=f.sourceRect[2]*f.sourceRect[3];grains+=f.polygons.length;}
        var estimated=(q.width*q.height*3+crop)*4*q.bytesPerChannel*2;
        if(estimated>q.budgetBytes)fail('PARTICLE_MEMORY_BUDGET');
        return {schema:32,type:type,dimensions:[q.width,q.height],seed:q.seed,fragments:fragments,totalGrains:grains,colorSampling:'continuous-native',memory:{cropPixels:crop,estimatedBytes:estimated,estimateKind:'lower-bound-not-AE-peak'}};}
    function weather(q){var side=q.grainSide===undefined?8:q.grainSide;if(q.count%4!==0||!integer(side,2,16))fail('INVALID_PARTICLE_PLAN');var blocks=q.count/4,W=q.width,H=q.height,cols=Math.min(blocks,Math.ceil(Math.sqrt(blocks*W/H))),rows=Math.ceil(blocks/cols),out=[],next=random(q.seed),b,g,x,y;
        // Equal-area row strips keep the last partial row partition complete.
        for(b=0;b<blocks;b++){var row=Math.floor(b/cols),rowN=Math.min(cols,blocks-row*cols),bx=(b%cols)*W/rowN,by=row*H/rows,bw=W/rowN,bh=H/rows,sets=[[],[],[],[]];
            for(y=0;y<side;y++)for(x=0;x<side;x++){var x0=bx+x*bw/side,y0=by+y*bh/side,x1=bx+(x+1)*bw/side,y1=by+(y+1)*bh/side;sets[(x+3*y)%4].push([[x0,y0],[x1,y0],[x1,y1],[x0,y1]]);}
            for(g=0;g<4;g++){var n=next();out.push({id:out.length,polygons:sets[g],pivot:[bx+bw/2,by+bh/2],release:.03+.48*(b+g*.25)/blocks+.025*n,lifetime:.28+next()*.18,velocity:[Math.min(W,H)*(.35+next()*.3),Math.min(W,H)*(.04+next()*.07)],rotation:(next()-.5)*100,noise:n});}}
        return finish('weather',q,out);}
    function plan(type,q){validate(q);if(type==='weather')return weather(q);if(type!=='fracture')fail('UNKNOWN_PARTICLE_LAYOUT');var W=q.width,H=q.height,next=random(q.seed),cols=Math.min(q.count,Math.ceil(Math.sqrt(q.count*W/H))),rows=Math.ceil(q.count/cols),sites=[],out=[],i,j;
        for(i=0;i<q.count;i++)sites.push([((i%cols)+.2+next()*.6)*W/cols,(Math.floor(i/cols)+.2+next()*.6)*H/rows]);
        for(i=0;i<sites.length;i++){var site=sites[i],poly=[[0,0],[W,0],[W,H],[0,H]];for(j=0;j<sites.length;j++)if(i!==j){var b=sites[j];poly=clip(poly,b[0]-site[0],b[1]-site[1],(b[0]*b[0]+b[1]*b[1]-site[0]*site[0]-site[1]*site[1])/2);}
            var a=next()*Math.PI*2,d=(.12+next()*.26)*Math.min(W,H);out.push({id:i,polygons:[poly],pivot:site,release:next()*.2,lifetime:.65+next()*.3,velocity:[Math.cos(a)*d,Math.sin(a)*d],rotation:(next()-.5)*100,noise:next()});}
        return finish(type,q,out);}
    function motion(type,release,lifetime,vx,vy,rotation,noise,phase,strength,shift,angle){function smooth(x){return x<=0?0:(x>=1?1:x*x*x*(x*(x*6-15)+10));}var u=phase,E=strength,coverage=Math.min(1,Math.abs(E)),age=u<=release?0:(u>=release+lifetime?1:(u-release)/lifetime),s=smooth(age),a=angle*Math.PI/180,wind=shift/100,fade=smooth(Math.max(0,Math.min(1,(age-.45)/.55))),excess=u<0?u:(u>1?u-1:0);s+=excess*excess*excess/(1+excess*excess);
        if(type==='weather'){var d=vx*wind*s*E,w=vy*wind*Math.sin(s*Math.PI*2+noise*Math.PI*2)*s*E;return {offset:[Math.cos(a)*d-Math.sin(a)*w,Math.sin(a)*d+Math.cos(a)*w],rotation:rotation*s*E,scale:100*(1-.78*s*E),opacity:100*coverage*(1-fade),age:age};}
        return {offset:[vx*E*s*wind,vy*E*s*wind],rotation:rotation*E*s,scale:100,opacity:100*coverage,age:age};}
    function state(type,f,phase,strength,p){p=p||{};if((type!=='fracture'&&type!=='weather')||!f||!finite(phase)||!finite(strength)||!finite(p.shift)||!finite(p.angle))fail('INVALID_PARTICLE_STATE');return motion(type,f.release,f.lifetime,f.velocity[0],f.velocity[1],f.rotation,f.noise,phase,strength,p.shift,p.angle);}
    return {plan:plan,state:state,motionSource:function(){return String(motion);}};
});
