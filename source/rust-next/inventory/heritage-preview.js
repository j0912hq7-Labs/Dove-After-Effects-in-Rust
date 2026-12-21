    // A bounded illustration of a preset on the same two procedurally drawn
    // demo shots as the original library. The actual-frame path stays in CEP
    // and always requests the real composition from After Effects.
    function installPreview(V) {
        if (!V.Renderer || !V.Renderer.prototype || !V.Renderer.prototype.frame || !V.shots) return;
        var original=V.Renderer.prototype.frame;
        function clamp(x) {return Math.max(0,Math.min(1,x));}
        function paintColor(rgb,alpha) {
            return 'rgba('+Math.round(255*clamp(rgb[0]))+','+Math.round(255*clamp(rgb[1]))+','+
                Math.round(255*clamp(rgb[2]))+','+clamp(alpha)+')';
        }
        function canvas(w,h) {var cv=document.createElement('canvas');cv.width=w;cv.height=h;return cv;}
        function frame(host,p,t,id,d,stack) {
            var w=host.canvas.width,h=host.canvas.height,cache=host.dovePaint;
            if (!cache || cache.w!==w || cache.h!==h) {
                cache={w:w,h:h,composite:canvas(w,h),effect:canvas(w,h),data:canvas(w,h)};
                host.dovePaint=cache;
            }
            var fps=V.fps || 30,span=Math.max(4,Math.round(p.durationFrames || d.frames || 16))/fps,half=span+0.8;
            var clock=((t%(2*half))+2*half)%(2*half),reverse=clock>=half,local=clock-(reverse?half:0)-0.4;
            var u=clamp(local/span),P=u,turn=p.peak/100 || 0.5,part=u<turn?(turn-u)/turn:(u-turn)/(1-turn);
            if (V.curve && p.curve) P=clamp(V.curve(p.curve)(u));
            var param=stack?p.heritageParams:p,hold=(param.sustain||0)/100;
            var e=part<=hold?1:0.5+0.5*Math.cos(Math.PI*clamp((part-hold)/Math.max(0.000001,1-hold)));
            var amount=clamp((stack?param.amount:param.master)/100);
            if (!isFinite(amount)) amount=1;
            var gain=e*amount;
            var shots=V.shots(),a=reverse?shots.b:shots.a,b=reverse?shots.a:shots.b;
            var scene=u<turn?a:b,ctx=cache.composite.getContext('2d'),c=cache.effect.getContext('2d');
            ctx.clearRect(0,0,w,h);ctx.drawImage(scene,0,0,w,h);
            if (gain<=0.000001 || local<0 || local>span) return cache.composite;
            var i,j,angle=(param.moveAngle||0)*Math.PI/180,unit=w/1920,sign=u<turn?1:-1;
            var x=w/2,y=h/2,prism=param.moveChroma || 0,light=param.color || [1,0.76,0.41];
            var seed=param.signalSeed || param.facetSeed || 1;
            function next() {seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
            function draw(image,alpha,mode,blur,dx,dy) {
                c.save();
                c.globalAlpha=clamp(alpha);c.globalCompositeOperation=mode||'source-over';
                if(blur>0)c.filter='blur('+Math.min(42,blur*unit)+'px)';
                c.drawImage(image,dx||0,dy||0,w,h);c.restore();
            }
            function background() {draw(scene,1);}
            function layer(alpha,mode) {
                c.globalCompositeOperation=mode||'source-over';c.globalAlpha=clamp(alpha);
            }
            function orb(cx,cy,rgb,radius,alpha,sharp) {
                c.save();layer(1,'screen');
                var gr=c.createRadialGradient(cx,cy,0,cx,cy,Math.max(1,radius));
                gr.addColorStop(0,paintColor(rgb,alpha));
                if(sharp)gr.addColorStop(Math.min(0.96,sharp),paintColor(rgb,alpha*0.8));
                gr.addColorStop(1,paintColor(rgb,0));c.fillStyle=gr;
                c.fillRect(cx-radius,cy-radius,radius*2,radius*2);c.restore();
            }
            function band(cx,cy,radius,tilt,color,power) {
                c.save();layer(1,'screen');c.translate(cx,cy);c.rotate(tilt);
                var r=Math.max(1,radius),g=c.createLinearGradient(-r,0,r,0);
                g.addColorStop(0,paintColor(color,0));g.addColorStop(0.5,paintColor(color,power));g.addColorStop(1,paintColor(color,0));
                c.fillStyle=g;c.fillRect(-r,-2*w,2*r,4*w);c.restore();
            }
            function mirror(image,dx,dy,scaleX,scaleY,rotation,anchorX,anchorY,blur) {
                c.save();c.translate(dx+anchorX,dy+anchorY);c.rotate(rotation);c.scale(scaleX,scaleY);c.translate(-anchorX,-anchorY);
                if(blur>0)c.filter='blur('+Math.min(24,unit*blur)+'px)';
                for(var row=-1;row<=1;row++)for(var col=-1;col<=1;col++){
                    c.save();c.translate(col<0?0:(col>0?2*w:0),row<0?0:(row>0?2*h:0));
                    c.scale(col?-1:1,row?-1:1);c.drawImage(image,0,0,w,h);c.restore();
                }
                c.restore();
            }
            function dataOf(image) {
                var buffer=cache.data.getContext('2d');
                buffer.clearRect(0,0,w,h);buffer.drawImage(image,0,0,w,h);
                return buffer.getImageData(0,0,w,h);
            }
            // The demo samples the built-in shots only. Keep a tiny order
            // table per shot so scrubbing the preview never calls the worker.
            function demoOrder(src) {
                var key=scene===shots.a?'orderA':'orderB';
                if (cache[key]) return cache[key];
                var delta=new Int16Array(w*h*2),span=Math.max(1,Math.min(127,Math.round(Math.max(w,h)/8)));
                function numeric(a,b) {return a-b;}
                function line(base,step,n,axis) {
                    var i=0,run=[],first,index,v,j;
                    while (i<n) {
                        first=i;run.length=0;
                        while (i<n && i-first<=span) {
                            index=(base+i*step)*4;
                            v=(54*src[index]+183*src[index+1]+19*src[index+2]+128)>>8;
                            if (v<32) break;
                            run.push((v<<8)+(i-first));i++;
                        }
                        if (i===first) i++;
                        else {
                            run.sort(numeric);
                            for (j=0;j<run.length;j++) delta[(base+(first+j)*step)*2+axis]=(run[j]&255)-j;
                        }
                    }
                }
                for(var yy=0;yy<h;yy++) line(yy*w,1,w,0);
                for(var xx=0;xx<w;xx++) line(xx,w,h,1);
                cache[key]=delta;return delta;
            }
            function glitch() {
                var type=d.signal || id,levels={},list=data.lists[d.family],j0;
                for(j0=0;j0<list.length;j0++)levels[list[j0]]=param[list[j0]];
                levels.signalLocks=param.signalLocks;
                var mix=resolveMix(type,levels,null);
                function ch(name) {var ix=indexOf(list,name);return ix<0?0:mix.source[ix]*mix.scale[ix]/100;}
                var rgb=ch('rgb_split')+ch('rgbSplit'),scan=ch('scanline_crt')+ch('scanlines'),slice=ch('slice_displace');
                var blocks=ch('block_corrupt')+ch('blockTear'),drift=ch('displacement'),echo=ch('time_stutter');
                var streak=ch('pixel_sort'),grain=ch('signal_noise'),flip=ch('color_invert')+ch('lumaInvert');
                var poster=ch('posterize')+0.45*ch('color_invert'),strobe=ch('strobe'),melt=ch('datamoshGpu');
                var src=dataOf(scene).data,dst=c.createImageData(w,h),to=dst.data,tick=Math.floor(local*param.signalRate);
                var order=d.requiresAnalysis==='sort' && streak ? demoOrder(src) : null;
                var stretch=type==='pixel_sort_drip'?(order?param.rankStreak/8:7)*streak:0;
                var noise=(tick*37+seed*13)%101/100,split=Math.ceil(w*0.022*rgb*(0.65+noise));
                var arcade=type==='gl-arcade-8bit',corrupt=type==='gl-pixel-corrupt';
                var L=arcade?Math.max(3,Math.round(3+26*Math.pow(1-poster,2)+1.2*noise)):Math.max(2,Math.round(12-9*poster)),q=255/L;
                if (arcade) poster=Math.min(1,2*poster);
                var bx=Math.max(1,Math.round(1+blocks*(arcade?7:19*(0.75+0.5*noise))));
                var by=arcade?bx:Math.max(1,Math.round(1+blocks*8*(0.95+0.2*noise)));
                var bright=1+strobe*((tick+seed)%2?-.42:0.72),row,shift,left,right,ix,y0,x0,chIndex,srcOffset,luma,shadow,grainy;
                seed=(seed*37+tick*977)>>>0;
                for(var yy=0;yy<h;yy++){
                    if (yy%Math.max(1,Math.round(h/22))===0)shift=(next()-0.5)*slice*0.32;
                    row=shift+drift*0.062*Math.sin(yy/h*17+tick)+melt*0.07*Math.sin(yy/h*6+tick*0.3);
                    if(blocks && yy%Math.max(1,Math.round(h/12))===0)left=(next()-0.5)*0.28*blocks;
                    shadow=(yy%4<2?1-0.52*scan:1)*bright;
                    for (var xx=0;xx<w;xx++){
                        x0=Math.round(xx+w*(row+(!arcade&&!corrupt&&(xx%67)<31?(left||0):0)));
                        x0=(x0+w)%w;
                        y0=Math.round(yy+Math.sin(xx*0.21)*h*streak*0.12);
                        if (type==='pixel_sort_drip') {
                            y0=yy;
                            if (order) {
                                var ordinal=2*(yy*w+xx);
                                x0=(x0+w+Math.round(order[ordinal]*streak*param.rankX/100))%w;
                                y0=(yy+h+Math.round(order[ordinal+1]*streak*param.rankY/100))%h;
                            }
                        }
                        if(blocks && (arcade || corrupt)){
                            x0-=x0%bx;y0-=y0%by;
                        } else if(blocks && (xx%67)<31){
                            var step=Math.max(1,Math.round(1+blocks*7));x0-=x0%step;y0-=y0%step;
                        }
                        y0=(y0+h)%h;
                        srcOffset=(y0*w+x0)*4;ix=(yy*w+xx)*4;
                        grainy=grain*(next()-0.5)*132;
                        for(chIndex=0;chIndex<3;chIndex++){
                            right=(x0+w+(1-chIndex)*split)%w;
                            luma=src[(y0*w+right)*4+chIndex]*shadow;
                            if (stretch>0) {
                                var trail=src[(Math.max(0,y0-Math.round(stretch))*w+right)*4+chIndex];
                                if (trail>100) luma+=Math.max(0,trail-luma)*0.48*streak;
                            }
                            if (type==='motion_datamosh' && chIndex===0)
                                luma+=(src[srcOffset+1]-luma)*echo*(d.signal?param.motionTint/100:0.4);
                            if(poster)luma=luma*(1-poster)+Math.round(luma/q)*q*poster;
                            if(flip)luma+=(255-2*luma)*flip*(noise>0.35?1:0.3);
                            to[ix+chIndex]=luma+grainy;
                        }
                        to[ix+3]=src[srcOffset+3];
                    }
                }
                c.putImageData(dst,0,0);
                if(echo)draw(scene,echo*0.45,'screen',0,0.04*w*(d.signal?param.motionPull/100+param.motionDelay/8:1),0);
            }
            function overlay() {
                background();
                if(id==='ov-cocoa-gold-bokeh'){
                    for(i=0;i<14;i++){
                        var cx=w*(0.06+next()*0.88)+w*0.0013*param.drift*(u-0.5);
                        var cy=h*(0.06+next()*0.88)-h*0.002*param.drift*(u-0.5);
                        var rr=h*(0.018+0.038*next())*param.orbSize/42;
                        orb(cx,cy,light,rr*(1+param.orbSoft/145),0.46+0.46*Math.sin(next()*6.28+u*3),1-param.orbSoft/110);
                    }
                }else if(id==='ov-prism-leak'){
                    var r=param.lightSpan*w/100,theta=param.lightAngle*Math.PI/180;
                    orb(x+Math.cos(theta)*w*(u-0.87),y+Math.sin(theta)*h*(u-0.87),light,r,0.96);
                    orb(x+(u-0.20)*w,0.18*h,param.secondary,r*0.75,param.prismGlow/80);
                }else if(id==='ov-anamorphic-sweep'){
                    var sy=h*(param.sweepHeight+(u-0.5)*param.sweepTravel)/100;
                    band(x,sy,unit*param.sweepWidth*4,Math.PI/2,light,0.88);orb(x,sy,light,w*0.21,0.48);
                }else if(id==='ov-velvet-vignette'){
                    var ox=w*param.focusX/100,oy=h*param.focusY/100;
                    var rad=w*0.006*param.vignetteSpan*(1+0.0025*param.breath*Math.cos(6.283*u));
                    var shade=c.createRadialGradient(ox,oy,0,ox,oy,rad);
                    shade.addColorStop(0,paintColor(light,0));shade.addColorStop(1,paintColor(light,0.97));
                    c.fillStyle=shade;c.fillRect(0,0,w,h);
                }else if(id==='ov-film-halftone'){
                    seed+=Math.floor(local*param.signalRate);
                    draw(scene,param.filmBloom/240,'screen',26);
                    var size=Math.max(1,unit*param.grainSize*0.4);
                    c.fillStyle=paintColor(light,param.grainNoise/126);
                    for (i=0;i<1800;i++)c.fillRect(next()*w,next()*h,size,size);
                }else if(id==='ov-flash-pulse'){
                    orb(x,y,light,w*param.pulseRadius/100,1);
                    draw(scene,param.pulseGlow/100,'screen',26);
                }else if(id==='ov-slice-band'){
                    var bw=Math.max(1,Math.round(unit*param.bandWidth));
                    for(i=0;i<h;i+=2*bw){
                        c.save();c.beginPath();c.rect(0,i,w,bw);c.clip();
                        mirror(scene,sign*w*0.0015*param.bandShift,0,1,1,0,x,y,param.bandTrail*0.15);c.restore();
                    }
                }else if(id==='ov-soft-focus'){
                    draw(scene,1,'source-over',param.softRadius);
                    draw(scene,(1.2-param.softThreshold/100)*param.softGlow/100,'screen',36);
                }
            }
            function partitions(){
                var key=id+'|'+param.facetCount+'|'+param.facetSeed;
                if(cache.shapeKey!==key){
                    cache.cells=layout(id,param,null).cells;
                    cache.shapeKey=key;
                }
                draw(id==='crystal-facet'?scene:b,1);
                for(i=0;i<cache.cells.length;i++){
                    var poly=cache.cells[i],cx=0,cy=0,dx=0,dy=0,rot=0,alpha=1;
                    var q=((i+1)*137+param.facetSeed*37)%101/100;
                    for(j=0;j<poly.length;j++){cx+=w*poly[j][0]/poly.length;cy+=h*poly[j][1]/poly.length;}
                    if(id==='voronoi-shatter'){
                        var v=Math.pow(clamp((P-q*0.14)/(1-q*0.14)),1.55)*param.facetTravel/60;
                        var r=Math.atan2(cy-y,cx-x)+0.55*(q-0.5);
                        var size=Math.sqrt(w*w+h*h)*(0.55+0.62*q);
                        dx=size*v*Math.cos(r);dy=size*v*Math.sin(r);rot=v*(q-0.5)*3*param.facetRoll*Math.PI/180;
                    }else if(id==='quadtree-mosaic'){
                        var gap=param.facetDelay*0.0086,delay=(0.45*cx/w+0.55*q)*gap;
                        var progress=clamp((P-delay)/(1-gap));alpha=1-progress*progress*(3-2*progress);
                    }
                    c.save();c.translate(cx+dx,cy+dy);c.rotate(rot);c.translate(-cx,-cy);
                    c.beginPath();c.moveTo(w*poly[0][0],h*poly[0][1]);
                    for(j=1;j<poly.length;j++)c.lineTo(w*poly[j][0],h*poly[j][1]);
                    c.closePath();c.clip();
                    if(id==='crystal-facet'){
                        draw(scene,0.85,'source-over',0,h*0.0011*param.facetTravel*Math.cos(q*6.28),h*0.0011*param.facetTravel*Math.sin(q*6.28));
                        c.strokeStyle=paintColor(light,prism/120);c.lineWidth=1;c.stroke();
                    }else draw(a,alpha);
                    c.restore();
                }
            }
            function dual(){
                if(id==='molten-cocoa-pour'){
                    draw(a,1);c.save();c.beginPath();c.moveTo(0,0);c.lineTo(w,0);
                    var last=0,n=param.drips,y0=h*(1.72*P-0.36),amp=h*(0.08+0.0022*param.viscosity)*e;
                    for(i=n*2;i>=0;i--){
                        var ax=w*i/(2*n),ay=y0+amp*((i%2?0.74:0.08)+0.23*Math.sin(2.31*i+P*4));
                        if(i===2*n)c.lineTo(ax,ay);
                        else c.bezierCurveTo(ax+w*0.3/n,last,ax+w*0.2/n,ay,ax,ay);
                        last=ay;
                    }
                    c.closePath();c.clip();draw(b,1);c.strokeStyle=paintColor(light,param.moveHalo/65);
                    c.lineWidth=1+prism*0.02;c.stroke();c.restore();return;
                }
                draw(b,1);c.save();c.beginPath();
                var theta=param.foldAngle*Math.PI/180;
                if(id==='louver-shutter'){
                    c.translate(x,y);c.rotate(theta);
                    var width=Math.max(1,param.moveWidth*unit);
                    for(i=-w;i<w;i+=width)c.rect(i,-w,width*(1-P),w*2);
                    c.rotate(-theta);c.translate(-x,-y);
                }else if(id==='paper-fold-3d'){
                    var mid=w*(1.18-1.36*P),rise=0.47*h*Math.sin(theta);
                    c.moveTo(0,0);c.lineTo(mid-rise,0);c.lineTo(mid+rise,h);c.lineTo(0,h);c.closePath();
                }else{
                    c.moveTo(0,0);
                    for(i=0;i<=h;i+=2)c.lineTo(w*(1-P)+Math.sin(i*0.084+P*6)*param.meltDepth*unit,i);
                    c.lineTo(0,h);c.closePath();
                }
                c.clip();draw(a,1);
                if(id==='paper-fold-3d'){
                    band(mid,y,param.foldRadius*unit,theta,[0.97,0.94,0.88],param.foldBack/100);
                }else if(id==='liquid-glass'){
                    band(w*(1-P),y,w*0.09,angle*0.2,light,(param.moveIor-1)*0.62);
                }
                c.restore();
            }
            function subjects(){
                var art=g.DoveArt && g.DoveArt.layers?g.DoveArt.layers((scene===shots.b?'b':'a')):null;
                if(!art){background();return;}
                if(id==='depth-parallax-dive'){
                    var travel=sign*param.depthTravel*unit*gain;
                    mirror(art.scene,-travel*0.45,0,1.05,1.05,0,x,y,0.1*param.moveBlur);
                    var z=1+gain*param.moveZoom/100;
                    c.save();c.translate(x+travel*Math.cos(angle),y+travel*Math.sin(angle));c.scale(z,z);c.translate(-x,-y);
                    draw(art.subject,1);c.restore();return;
                }
                if(id==='roto-glass-cloak'){
                    var side=g.DoveArt.layers(reverse?'a':'b');
                    draw(a,1);draw(b,clamp((P-0.44)/0.56));
                    draw(side.subject,clamp(3.4*P),'source-over',0,param.meltDepth*unit*e,0);
                    draw(side.subject,param.moveHalo/100,'screen',18);return;
                }
                if(id==='roto-cutout'){
                    var cell=w/22;
                    for(j=0;j<h/cell;j++)for(i=0;i<22;i++){
                        c.fillStyle=(i+j)%2?'#514643':'#3e3736';c.fillRect(i*cell,j*cell,cell+1,cell+1);
                    }
                    draw(art.scene,1-param.maskRemove/100);draw(art.subject,1);
                }else if(id==='roto-bg-blur'){
                    draw(art.scene,1,'source-over',param.lensSize);draw(art.subject,1);
                }else if(id==='roto-glow-edge'){
                    draw(art.scene,1);c.save();c.shadowColor=paintColor([1,0.73,0.22],1);c.shadowBlur=unit*(param.maskWidth*5+16);
                    c.shadowOffsetX=2*unit;c.shadowOffsetY=1*unit;
                    for (i=0;i<4;i++) draw(art.subject,1);
                    draw(art.subject,param.moveHalo/100,'screen',param.maskWidth);c.restore();draw(art.subject,1);
                }else{
                    background();
                    for(i=1;i<=2;i++)draw(art.subject,param.echoMix/(110*i),'screen',0,(i===1?1:-1)*w*param.facetTravel*0.004,i*unit*param.echoFrames);
                }
            }
            function move(){
                if(d.requiresAnalysis){subjects();return;}
                if(d.layout){partitions();return;}
                if(d.pair){dual();return;}
                var dx=0,dy=0,zx=1,zy=1,r=0,amount0,ax=w*(param.lensX==null?50:param.lensX)/100;
                var ay=h*(param.lensY==null?50:param.lensY)/100,soft=0;
                if(id==='dove-silk-glide'||id==='bokeh-rack'||id==='superzoom-dive'||id==='zoom-pull'){
                    zx=zy=id==='zoom-pull'?Math.exp(-0.006*param.moveZoom*sign):1+param.moveZoom/100;
                    r=(param.moveRoll||0)*sign*Math.PI/180;
                    soft=param.lensSize||param.moveSoft||param.moveBlur*0.21;
                }else if(id==='elastic-slide'||id.indexOf('whip-')===0){
                    amount0=0.0034*h*param.moveTravel*(sign+(param.moveBounce||0)*Math.sin(4*Math.PI*P)/240);
                    dx=Math.cos(angle)*amount0;dy=Math.sin(angle)*amount0;
                    if(param.moveHz)dx+=unit*9*Math.sin(2*Math.PI*param.moveHz*local);
                    soft=0.12*(param.moveBlur||0);
                }else if(id==='elastic-chocolate-snap'){
                    var bounce=1+0.0025*param.moveBounce*Math.sin(3*Math.PI*P);
                    zx=(1+param.moveZoom/100)*bounce;zy=(1+param.moveZoom/100)/bounce;
                }else if(id==='spin-vortex'){
                    r=0.5*param.spinTurn*sign*Math.PI/180;soft=param.moveBlur*0.09;
                }else if(id==='optics-fisheye'){
                    zx=zy=1+param.moveBend/115;
                }
                // A single moving picture must be transformed once. Blending
                // it against a second untransformed copy creates a ghost.
                mirror(scene,gain*dx,gain*dy,1+gain*(zx-1),1+gain*(zy-1),r*gain,ax,ay,soft*gain);
                if(id==='meltflow-blur'||id==='dove-silk-ribbon'||id==='ripple-wave'||id==='pixel-sort-melt'){
                    var src=dataOf(scene).data,dst=c.createImageData(w,h),output=dst.data;
                    for(j=0;j<h;j++)for(i=0;i<w;i++){
                        var u0=i,v0=j,from,into=(j*w+i)*4;
                        if(id==='ripple-wave'){
                            var vx=i-ax,vy=j-ay,dist=Math.sqrt(vx*vx+vy*vy)||1;
                            var phase=2*Math.PI*(dist/(unit*param.waveLength+1)-param.moveHz*local);
                            var slide=unit*param.meltDepth*Math.sin(phase)*0.42*gain;
                            u0+=slide*vx/dist;v0+=slide*vy/dist;
                        }else if(id==='pixel-sort-melt'){
                            var travel0=Math.round(h*param.flowStreak*0.0045*gain);
                            var gate=Math.max(0,j-travel0);
                            if(src[into]>param.flowGate*2.55)v0=Math.round(gate+(j-gate)*clamp(0.30+Math.sin(i*0.41)*0.27));
                        }else{
                            var wig=Math.sin(15*(i*Math.sin(angle)+j*Math.cos(angle))/h+P*6)*unit*param.meltDepth*gain;
                            u0+=wig*Math.cos(angle);v0+=wig*Math.sin(angle);
                        }
                        from=4*(Math.round(clamp(v0/(h-1))*(h-1))*w+Math.round(clamp(u0/(w-1))*(w-1)));
                        output[into]=src[from];output[into+1]=src[from+1];output[into+2]=src[from+2];output[into+3]=255;
                    }
                    c.putImageData(dst,0,0);
                }
                if(id==='shutter-drag'||id==='anamorphic-halation'){
                    var shift=param.moveShutter*unit*gain;
                    for(i=1;i<5;i++)draw(scene,(param.echoMix||param.moveHalo)/400,'screen',param.moveBlur*0.13,shift*i*Math.cos(angle),shift*i*Math.sin(angle));
                }
                if(id==='dove-silk-ribbon'||id==='golden-caramel-flare'||id==='anamorphic-halation'){
                    band(w*(0.06+0.88*P),y,(param.moveWidth||146)*unit,id==='anamorphic-halation'?1.57:angle,light,gain*(param.movePower||72)/110);
                    orb(w*P,y,light,w*0.42,param.moveHalo*gain/120);
                }
                if(prism) {
                    var buf=cache.data.getContext('2d');buf.clearRect(0,0,w,h);buf.drawImage(cache.effect,0,0);
                    draw(cache.data,prism*gain/420,'screen',0,unit*prism*0.4*gain,0);
                }
                if(id==='bokeh-rack')draw(scene,param.moveHalo*gain/200,'screen',param.lensSize);
            }
            c.save();c.clearRect(0,0,w,h);
            try {
                if (d.family==='classic'||d.family==='signal')glitch();
                else if(stack)overlay();
                else move();
            } finally {c.restore();}
            ctx.save();ctx.globalAlpha=(stack || d.signal || d.pair || d.subject || d.layout)?gain:1;
            ctx.drawImage(cache.effect,0,0);ctx.restore();
            return cache.composite;
        }
        V.Renderer.prototype.frame=function (p,t) {
            if (p && has(data.fx,p.heritageFx) && p.heritageParams) return frame(this,p,t,p.heritageFx,data.fx[p.heritageFx],true);
            if (p && has(data.transitions,p.heritageMove)) return frame(this,p,t,p.heritageMove,data.transitions[p.heritageMove],false);
            return original.call(this,p,t);
        };
    }
