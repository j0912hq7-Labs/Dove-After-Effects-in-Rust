/* 5.1 finishing. Motion owns one layer. Highlight references are independent, strictly lower sources. */
(function (g) {
    var T=g.DoveBridge.tools,own=Object.prototype.hasOwnProperty;
    var fields=['finishExposure','finishHighlights','finishRoll'];
    var names=['Dove \u00b7 \u66dd\u5149\u4e0e\u5fae\u6eda','Dove \u00b7 \u9ad8\u5149\u7ea2','Dove \u00b7 \u9ad8\u5149\u84dd'];
    function fail(message,code){var err=Error(message);err.code=code;return err;}
    function has(p,k){return p&&own.call(p,k);}
    function finite(x){return typeof x==='number'&&isFinite(x);}
    function bad(){throw fail('\u5149\u6548\u914d\u65b9\u4e0e\u5f53\u524d\u53c2\u6570\u4e0d\u7b26\u3002\u539f\u753b\u9762\u5df2\u4fdd\u7559\uff0c\u8bf7\u91cd\u65b0\u8c03\u8282\u3002','INVALID_PARAM');}
    function conflict(){throw fail('\u66dd\u5149\u3001\u949f\u6446\u6216\u8272\u6563\u5c42\u5df2\u88ab\u624b\u52a8\u4fee\u6539\u3002\u539f\u753b\u9762\u5df2\u4fdd\u7559\uff0c\u8bf7\u5728\u65b0\u5b9e\u4f8b\u4e0a\u8c03\u8282\u3002','OWNERSHIP_CONFLICT');}
    function check(plan,v,i) {
        var j;
        if(!plan||plan.length!==[3,8,4][i]||plan[0]!==1||plan[1]!==v)bad();
        for(j=0;j<plan.length;j++)if(!finite(plan[j]))bad();
        if(i===0&&(Math.abs(v)>3||Math.abs(plan[2]-Math.pow(2,v))>1e-8))bad();
        if(i===1&&(v!==1||plan[2]!==0.022||plan[3]!==0.008||plan[4]!==3.4||plan[5]!==1.25||plan[6]!==160||plan[7]!==48))bad();
        if(i===2&&(Math.abs(v)>25||Math.abs(plan[2]-v*Math.PI/180)>1e-8||Math.abs(plan[3]-Math.abs(v)*0.45)>1e-8))bad();
    }
    // Empty values are true bypasses. Keep unmodified legacy records free of
    // compiler metadata. Reject non-finite input and stale or swapped plans.
    var lensFields=['matchRot','silkStrength','edgeMode'];
    function lensClean(p,q){
        var i,k,val,v;
        for(i=0;i<lensFields.length;i++){
            k=lensFields[i];if(!has(p,k))continue;
            val=p[k];if(!finite(val))bad();
            if(val===0)continue;
            v=p['_'+k];
            if(!(v instanceof Array)||v[0]!==1||v[1]!==val||!finite(v[2]))bad();
            if(i===0&&(Math.abs(val)>45||v.length!==4||v[2]!==val/2||v[3]!==-val/2))bad();
            if(i===1&&(val<0||val>100||v.length!==3||Math.abs(v[2]-36*(val/100))>1e-9))bad();
            if(i===2&&((val!==1&&val!==2)||v.length!==4||v[2]!==2-val||v[3]!==0))bad();
            q[k]=val;q['_'+k]=v.slice(0);
        }
    }
    function lensPresent(out){
        if(out.adapter||!out.stills||out.stills.directLight)return;
        var i,k,p=out.params;
        for(i=0;i<lensFields.length;i++){
            k=lensFields[i];
            if(!has(p,k))p[k]=0;
            delete p['_'+k];
        }
    }
    function clean(p,q) {
        lensClean(p,q);
        var i,k,v,plan;
        for(i=0;i<3;i++){
            k=fields[i];if(!has(p,k))continue;
            v=p[k];if(!finite(v))bad();
            if(v===0)continue;
            plan=p['_'+k];check(plan,v,i);
            q[k]=v;q['_'+k]=plan.slice(0);
        }
    }
    function high(p){return p.finishHighlights===1&&(p.lensCA>0||p.rgb>0);}
    function active(p){return !!(p.finishExposure||p.finishRoll||high(p));}
    function present(out){
        lensPresent(out);
        var p=out.params,i,k;
        for(i=0;i<3;i++){
            k=fields[i];if(!has(p,k))p[k]=0;
            delete p['_'+k];
        }
        if(active(p))out.flashPreview=false;
    }
    function route(p) {
        if(!high(p))return p;
        var q={},k;for(k in p)if(has(p,k))q[k]=p[k];
        q.rgb=0;q.lensCA=0;return q;
    }
    function signature(l) {
        var hash=2166136261;
        function put(v){
            var s=String(v)+'|',i;
            for(i=0;i<s.length;i++){
                hash^=s.charCodeAt(i);
                hash=(hash+(hash<<1)+(hash<<4)+(hash<<7)+(hash<<8)+(hash<<24))>>>0;
            }
        }
        function scan(node) {
            var i,n,v;
            if(!node)return;
            put(node.matchName);put(node.name);put(node.enabled);
            n=node.numProperties;
            if(n){for(i=1;i<=n;i++)scan(node.property(i));return;}
            if(node.numKeys){put('keys');put(node.numKeys);return;}
            try{
                if(node.expression){put(node.expressionEnabled);put(node.expression);return;}
                v=node.value;
                if(finite(v)||typeof v==='boolean'||v instanceof Array)put(v);
                else if(v&&v.vertices){put(v.vertices);put(v.inTangents);put(v.outTangents);}
            }catch(custom){}
        }
        put(l.name);put(l.comment);put(l.source?l.source.id:0);
        put(l.enabled);put(l.locked);put(l.solo);put(l.motionBlur);put(l.adjustmentLayer);
        put(l.blendingMode);put(l.preserveTransparency);put(l.trackMatteType);put(l.guideLayer);
        put(l.startTime);put(l.inPoint);put(l.outPoint);put(l.stretch);put(l.parent?l.parent.id:0);
        scan(l.property('ADBE Effect Parade'));scan(l.property('ADBE Transform Group'));scan(l.property('ADBE Mask Parade'));
        return String(hash);
    }
    function layer(out,rec,copy) {
        var l,i,candidate;
        if(copy){
            for(i=1;i<=out.numLayers;i++){
                candidate=out.layer(i);
                if(candidate.comment===rec.tag&&candidate.source&&candidate.source.id===rec.source){
                    if(l)conflict();
                    l=candidate;
                }
            }
        }else l=T.findLayer(out,rec.id);
        if(!l||l.comment!==rec.tag||!l.source||l.source.id!==rec.source||signature(l)!==rec.graph)conflict();
        return l;
    }
    var label='DOVE_FINISH51|',postName='Dove · 后期',sig8=8;
    function eq(a,b){return finite(a)&&finite(b)&&Math.abs(a-b)<0.000001;}
    function unsupported(){throw fail('当前颜色输入不能安全驱动高光色散。原图层已保留，请刷新镜头。','NEEDS_FRAMES');}
    function legacy(){throw fail('旧版光效层保持原样。请在新实例上调节。','LEGACY_READ_ONLY');}
    function count(rig){
        var v=rig.version,n=rig.layers&&rig.layers.length;
        if(v===sig8&&(n===1||n===8))return n;
        if((v===1||v===2||v===3)&&n===3)return n;
        if(v===7&&n===1)return n;
        conflict();
    }
    function stamp(l){
        return {id:l.id,source:l.source.id,tag:l.comment,graph:signature(l)};
    }
    function guardOrder(out,list,post){
        var i,j,l,found;
        if(!out||!post||!post.source||!post.adjustmentLayer||post.containingComp.id!==out.id||
            post.name!==postName)conflict();
        for(i=1;i<=out.numLayers;i++){
            l=out.layer(i);
            if(l.name===postName&&l.id!==post.id)conflict();
            if(String(l.comment).indexOf(label)!==0)continue;
            found=false;
            for(j=0;j<list.length;j++)if(list[j].id===l.id)found=true;
            if(!found)conflict();
        }
        for(i=0;i<list.length;i++){
            l=list[i];
            if(l.index!==post.index-list.length+i||l.id===post.id||l.locked||l.containingComp.id!==out.id)conflict();
        }
    }
    function inspect(m,k,copy){
        var rig=m.finish51,i,n=count(rig),l,list=[],rec,post;
        if(!k||!k.out||!rig.out||(!copy&&rig.out!==k.out.id))conflict();
        for(i=0;i<n;i++){
            rec=rig.layers[i];
            if(!rec||!rec.id||!rec.source||!rec.tag||!rec.graph)conflict();
            l=layer(k.out,rec,copy);list.push(l);
        }
        post=T.layerNamed(k.out,postName);guardOrder(k.out,list,post);
        if(rig.version===sig8){
            if(!rig.post||post.source.id!==rig.post.source||(!copy&&post.id!==rig.post.id)||
               !list[0].adjustmentLayer||list[0].source.id!==post.source.id||
               (!!rig.branch)!==(n===8))conflict();
            if(n===8)inspectBranch(rig,k.out,list,copy);
        }
        return {post:post,layers:list};
    }
    function guard(m,k){if(m.finish51)inspect(m,k,false);}
    function writable(m,k,copy){
        if(!m.finish51)return null;
        var prior=inspect(m,k,copy);
        if(m.finish51.version!==sig8)legacy();
        return prior;
    }
    function revision(m,k,p){
        var prior=writable(m,k,false);
        if(prior&&(!high(p)||prior.layers.length===8))return false;
        if(!active(p))return false;
        if(m.adapter&&g.DoveAdapter&&g.DoveAdapter.preflight)
            g.DoveAdapter.preflight(null,m,{}, {curve:p.curve});
        return true;
    }
    function props(l){return l.property('ADBE Effect Parade');}
    function tr(l,key){return l.property('ADBE Transform Group').property('ADBE '+key);}
    function ownLayer(c,item,tag,name,post,make){
        var l=c.layers.add(item);make.push(l);
        l.enabled=false;l.name=name;l.comment=tag;l.startTime=0;l.inPoint=0;l.outPoint=c.duration;
        l.motionBlur=false;l.audioEnabled=false;
        if(post)l.moveBefore(post);
        if(l.containingComp.id!==c.id||l.source.id!==item.id||l.audioEnabled)conflict();
        return l;
    }
    function makeMotion(out,post,tag,make){
        var l=ownLayer(out,post.source,tag,names[0],post,make);
        l.adjustmentLayer=true;
        T.fx(l,'ADBE Exposure2','Dove Flash EV');
        tile(l);addTransform(l,'Dove Pendulum',out.width,out.height);
        return l;
    }
    function addTransform(l,name,W,H){
        var f=T.fx(l,'ADBE Geometry2',name);
        f.property('ADBE Geometry2-0011').setValue(1);
        f.property('ADBE Geometry2-0001').setValue([W/2,H/2]);
        f.property('ADBE Geometry2-0002').setValue([W/2,H/2]);
        f.property('ADBE Geometry2-0009').setValue(0);
        f.property('ADBE Geometry2-0010').setValue(0);
        f.property('ADBE Geometry2-0012').setValue(2);
    }
    function tile(l) {
        var f=T.fx(l,'CC RepeTile','Dove Mirror');
        f.property('CC RepeTile-0005').setValue(4);
        f.property('CC RepeTile-0006').setValue(0);
    }
    // M is already the managed AE envelope. Reapplying the old bell would
    // make both shoulders too faint. Older or one-sided cards have a
    // constant M; use the original half bell cubic (.5,0,.5,1) there.
    function gain(m,k,MF) {
        var t0=T.num(m.window[0]),t1=T.num(m.window[1]),tc=T.num(finite(m.peak)?m.peak:m.cut);
        var gain=k.mf?MF:'1';
        var code='var b=(time>'+t0+'&&time<'+t1+')?Math.max(0,Math.min(2,'+gain+')):0;';
        if(!m.envelope||!k.mf){
            code+='var a='+t0+',c='+tc+',d='+t1+';c=Math.max(a,Math.min(c,d));'
                +'var u=Math.max(0,Math.min(1,time<c?(time-a)/Math.max(0.0000001,c-a):(d-time)/Math.max(0.0000001,d-c)));'
                +'var z=u-0.5,j;for(j=0;j<5;j++){z-=(z*z*z+0.75*z-u+0.5)/(3*z*z+0.75);}z+=0.5;b*=z*z*(3-2*z);';
        }
        return code;
    }
    function cover(f,x,y) {
        T.setE(f.property('CC RepeTile-0001'),x);
        T.setE(f.property('CC RepeTile-0002'),x);
        T.setE(f.property('CC RepeTile-0003'),y);
        T.setE(f.property('CC RepeTile-0004'),y);
    }
    function motion(l,base,P,p,W,H) {
        var fx=props(l),ev=fx.property(1),pad=fx.property(2),tr=fx.property(3);
        var exposure=p._finishExposure,roll=p._finishRoll,code;
        function margin(w,h){
            return code+'y<1e-8?0:Math.min(20000,Math.ceil(Math.max(0,('+w+'*x+'+h+'*y)*50/s-'+T.num(w/2)+'+2)));';
        }
        T.on(l,!!(exposure||roll));
        T.on(ev,!!exposure);T.on(pad,!!roll);T.on(tr,!!roll);
        if(exposure)T.setE(ev.property('ADBE Exposure2-0003'),base+'('+T.num(exposure[1])+')*b;');
        if(roll){
            code=base+'var r=Math.sin(2*Math.PI*('+P+'))*b,theta=('+T.num(roll[2])+')*r,s=100+'+T.num(roll[3])+'*b;';
            T.setE(tr.property('ADBE Geometry2-0007'),base+'('+T.num(roll[1])+')*Math.sin(2*Math.PI*('+P+'))*b;');
            T.setE(tr.property('ADBE Geometry2-0003'),base+'100+'+T.num(roll[3])+'*b;');
            // Invert the scaled rotation of all four corners. Pad only
            // the missing source footprint; no extra zoom or recentering.
            code+='var x=Math.abs(Math.cos(theta)),y=Math.abs(Math.sin(theta));';
            cover(pad,margin(W,H),margin(H,W));
        }
        T.setE(T.opacity(l),base+'b>0?100:0;');
    }
    // Read the supplied artwork, not a post adjustment's white backing.
    // It must be an independent earlier graph, full size and in lock step.
    function verified(out,input,left,right){
        var root=input&&T.item(input.id),seen={},todo=0;
        if(!root||!finite(input.start)||root.useProxy||root.id===out.id||
            root.width!==out.width||root.height!==out.height||
            !eq(root.pixelAspect,out.pixelAspect)||!eq(root.frameDuration,out.frameDuration)||
            !finite(root.duration)||input.start>left+.000001||
            input.start+root.duration<right+out.frameDuration-.000001)unsupported();
        function visit(c,depth){
            if(c.id===out.id||depth>12||c.useProxy||c.footageMissing)unsupported();
            if(seen['$'+c.id])return;
            seen['$'+c.id]=1;
            if(!(c instanceof CompItem))return;
            var i,l;
            for(i=1;i<=c.numLayers;i++){
                if(++todo>512)unsupported();
                l=c.layer(i);
                if(l.source)visit(l.source,depth+1);
            }
        }
        visit(root,0);
        return root;
    }
    function checkRaw(raw,out,source){
        var c=T.item(raw.id),i,l;
        if(!c||c.id===out.id||c.name!==raw.name||c.comment!==raw.name||c.useProxy||
            !c.preserveNestedFrameRate||c.numLayers!==2||!eq(c.duration,out.duration)||
            !eq(c.frameDuration,out.frameDuration)||c.width!==out.width||c.height!==out.height||
            !eq(c.pixelAspect,out.pixelAspect)||!raw.layers||raw.layers.length!==2||!raw.original||raw.original.length!==2)conflict();
        for(i=0;i<2;i++){
            l=layer(c,raw.layers[i],false);
            if(l.index!==2-i||!l.enabled||l.timeRemapEnabled||l.audioEnabled||l.solo||l.locked||
                l.parent||l.hasTrackMatte||l.isTrackMatte||l.threeDLayer||l.collapseTransformation||
                props(l).numProperties||l.source.id!==raw.original[i].source)conflict();
            if(source&&(!source[i]||source[i].id!==raw.original[i].id||
                signature(source[i])!==raw.original[i].graph))conflict();
        }
    }
    function makeRaw(k,m,made){
        var out=k.out,pair=k.finishParts,i,q,l,c,raw,name=m.assets.stamp+'_H8_SRC';
        if(!pair||pair.length!==2||!m.aId||!m.bId||pair[0].id!==m.aId||pair[1].id!==m.bId||
            pair[0].id===pair[1].id||pair[0].containingComp.id!==pair[1].containingComp.id)unsupported();
        for(i=0;i<2;i++){
            q=pair[i];
            if(!q.source||q.source.id===out.id||q.source.useProxy||q.timeRemapEnabled||
                q.parent||q.locked||q.solo||!q.enabled||q.threeDLayer||q.collapseTransformation||
                props(q).numProperties||q.hasTrackMatte||q.isTrackMatte||q.adjustmentLayer||
                !eq(q.stretch,100)||!eq(q.source.frameDuration,out.frameDuration))unsupported();
        }
        c=T.newComp(k.folder,out,name);made.push(c);c.comment=name;c.preserveNestedFrameRate=true;
        raw={id:c.id,name:name,layers:[],original:[]};
        for(i=0;i<2;i++){
            q=pair[i];raw.original.push(stamp(q));
            if(c.numLayers!==i||props(q).numProperties!==0)unsupported();
            q.copyToComp(c);
            if(c.numLayers!==i+1)conflict();
            l=c.layer(1);
            if(!l||l.id===q.id||l.containingComp.id!==c.id||!l.source||l.source.id!==q.source.id||
                !eq(l.startTime,q.startTime)||!eq(l.inPoint,q.inPoint)||!eq(l.outPoint,q.outPoint)||
                !eq(T.opacity(l).value,T.opacity(q).value)||props(l).numProperties||
                l.property('ADBE Mask Parade').numProperties!==q.property('ADBE Mask Parade').numProperties)conflict();
            l.comment=name+'|'+i;l.audioEnabled=false;l.selected=false;
            raw.layers.push(stamp(l));
        }
        checkRaw(raw,out,pair);return raw;
    }
    function material(m,k,old,made){
        var a=k.finishPicture,b=old&&old.branch,raw=b&&b.input.raw,gain;
        if(raw){
            if(!k.finishParts)unsupported();
            checkRaw(raw,k.out,k.finishParts);
        }else if(!b&&!a&&k.finishParts)raw=makeRaw(k,m,made);
        if(raw)a={id:raw.id,start:0,gain:1};
        if(!a||!a.id||!finite(a.start))unsupported();
        gain=has(a,'gain')?a.gain:1;
        if(gain!==1&&gain!==10)unsupported();
        if(b&&(a.id!==b.input.id||!eq(a.start,b.input.start)||(b.input.gain||1)!==gain))conflict();
        verified(k.out,a,m.window[0],m.window[1]);
        var pic={id:a.id,start:a.start,gain:gain};if(raw)pic.raw=raw;
        return pic;
    }
    function set(f,i,v){
        var p=f.property(f.matchName+'-'+('0000'+i).slice(-4));if(!p)conflict();p.setValue(v);
        if(!eq(Number(p.value),v))conflict();
    }
    function mixer(l,delta){
        var m=T.fx(l,'ADBE CHANNEL MIXER',delta?'Dove Highlight Difference':'Dove Highlight Luma');
        var row=delta?[[100,-100,0],[0,0,0],[0,-100,100]]:[[21,72,7],[21,72,7],[21,72,7]],i,j;
        for(i=0;i<3;i++)for(j=0;j<4;j++)set(m,1+i*4+j,j===3?0:row[i][j]);
        set(m,13,0);
    }
    function limit(l){
        var f=T.fx(l,'ADBE Easy Levels2','Dove Highlight Range');
        set(f,8,1);set(f,9,1);
    }
    function luma(l,plan){
        var f;
        mixer(l,false);
        f=T.fx(l,'ADBE Exposure2','Dove Highlight Knee');
        set(f,1,1);set(f,22,1);set(f,3,0);set(f,4,-(plan[6]-plan[7])/255);
        limit(l);
        // Only this private arithmetic input is opaque. No such operation
        // is applied to the original picture or the output adjustment.
        f=T.fx(l,'ADBE Shift Channels','Dove Highlight Signal');
        set(f,1,9);set(f,2,2);set(f,3,3);set(f,4,4);
    }
    function channelProp(f,n){return f.property('ADBE Set Channels-000'+n);}
    function binding(layers,write){
        if(layers.length!==8)conflict();
        var out=layers[0].containingComp,indices=[],a,q,i,j,k,v,f,p,z,x,coeff;
        for(i=0;i<3;i++){
            v=layers[5+i];
            if(!v||v.index<=layers[4].index||v.containingComp.id!==out.id||out.layer(v.index).id!==v.id||
                v.source.id===out.id||v.enabled||v.adjustmentLayer||v.audioEnabled||v.locked)conflict();
            for(j=0;j<i;j++)if(layers[5+j].id===v.id||layers[5+j].source.id===v.source.id)conflict();
            indices[i]=v.index;
        }
        for(k=0;k<2;k++){
            a=layers[k+1];q=layers[k+3];
            if(!a.adjustmentLayer||q.adjustmentLayer||a.preserveTransparency||q.preserveTransparency||
                q.enabled||a.audioEnabled||q.audioEnabled||a.locked||q.locked||
                a.blendingMode!==BlendingMode.NORMAL||a.index>=q.index||
                a.containingComp.id!==out.id||q.containingComp.id!==out.id)conflict();
            if(write){
                if(a.enabled||props(a).numProperties||props(q).numProperties||typeof a.setTrackMatte!=='function')conflict();
                f=T.fx(q,'ADBE Set Channels','Dove Highlight Signals');f.enabled=false;
                for(i=0;i<3;i++){
                    if(indices[i]<=q.index||out.layer(indices[i]).id!==layers[5+i].id)conflict();
                    channelProp(f,2*i+1).setValue(indices[i]);channelProp(f,2*i+2).setValue(i+1);
                }
                channelProp(f,7).setValue(0);channelProp(f,8).setValue(4);channelProp(f,9).setValue(0);
            }else f=props(q).property(1);
            if(!f||f.matchName!=='ADBE Set Channels'||!!f.enabled===!!write)conflict();
            for(i=0;i<9;i++){
                p=channelProp(f,i+1);
                if(!p||p.numKeys||p.expression||Number(p.value)!==[indices[0],1,indices[1],2,indices[2],3,0,4,0][i])conflict();
            }
            if(write){
                f.enabled=true;
                z=T.fx(q,'ADBE CHANNEL MIXER','Dove Highlight Difference');
                coeff=k===0?[100,-100,0,0]:[0,-100,100,0];
                for(i=0;i<3;i++)for(j=0;j<4;j++)set(z,1+4*i+j,coeff[j]);
                set(z,13,0);limit(q);
                x=T.fx(a,'ADBE Exposure2','Dove Highlight Gain');
                set(x,1,2);set(x,22,1);set(x,9,k===0?1:0);set(x,14,0);set(x,19,k===1?1:0);
                a.setTrackMatte(q,TrackMatteType.LUMA);q.enabled=false;
            }
            if(!a.hasTrackMatte||!a.trackMatteLayer||a.trackMatteLayer.id!==q.id||
                a.trackMatteType!==TrackMatteType.LUMA||!q.isTrackMatte||q.enabled)conflict();
        }
    }
    function branchLayer(c,v,tag,make){
        var l=ownLayer(c,v,tag,tag,null,make);
        l.enabled=true;
        return l;
    }
    function fresh(out,k,stem,layers,post,material,plan,made){
        if(!k.folder||!plan)unsupported();
        function create(kind){
            var key=stem+'_H8_'+kind,q=T.newComp(k.folder,out,key);made.push(q);
            if(!q||q.id===out.id||q.numLayers!==0)conflict();
            q.comment=key;q.preserveNestedFrameRate=true;q.motionBlur=false;
            return q;
        }
        var base=create('Y'),red=create('R'),blue=create('B'),v=[red,base,blue],l,i;
        l=branchLayer(base,T.item(material.id),base.comment+'|0',made);
        l.startTime=material.start;l.inPoint=Math.max(0,material.start);l.outPoint=Math.min(base.duration,material.start+l.source.duration);
        if(material.gain===10){if(!g.DoveCapture||!g.DoveCapture.gain)unsupported();g.DoveCapture.gain(l,10);}
        luma(l,plan);
        for(i=0;i<3;i+=2){
            l=branchLayer(v[i],base,v[i].comment+'|0',made);tile(l);
        }
        if(layers.length===1){
            var titles=['Dove · 高光红','Dove · 高光蓝','Dove · 红光差值','Dove · 蓝光差值',
                'Dove · 红光引导','Dove · 高光基准','Dove · 蓝光引导'];
            for(i=0;i<7;i++){
                l=ownLayer(out,i<4?post.source:v[i-4],label+stem+'|'+(i+1),titles[i],post,made);
                l.adjustmentLayer=i<2;l.blendingMode=BlendingMode.NORMAL;l.preserveTransparency=false;
                layers.push(l);
            }
            binding(layers,true);
        }else{
            for(i=0;i<3;i++)layers[i+5].replaceSource(v[i],false);
            binding(layers,false);
        }
        return v;
    }
    function itemRecord(c){
        return {id:c.id,name:c.name,layer:stamp(c.layer(1))};
    }
    function inspectBranch(rig,out,list,copy){
        var r=rig.branch,i,d,l,prev=[],piece;
        if(!r||!r.input||!r.comps||r.comps.length!==3||!copy&&r.outputName!==out.name)conflict();
        if(r.input.raw)checkRaw(r.input.raw,out,null);
        binding(list,false);
        for(i=0;i<3;i++){
            piece=r.comps[i];d=piece&&T.item(piece.id);
            if(!d||d.id===out.id||d.id!==list[5+i].source.id||d.numLayers!==1||d.useProxy||
                d.name!==piece.name||d.comment!==piece.name||!d.preserveNestedFrameRate||d.motionBlur||
                d.width!==out.width||d.height!==out.height||!eq(d.pixelAspect,out.pixelAspect)||
                !eq(d.duration,out.duration)||!eq(d.frameDuration,out.frameDuration))conflict();
            l=layer(d,piece.layer,false);
            if(!l.enabled||l.audioEnabled||l.parent||l.solo||l.locked||l.guideLayer||
                l.collapseTransformation||l.timeRemapEnabled||l.threeDLayer||!eq(l.stretch,100)||
                l.source.id!==(i===1?r.input.id:r.comps[1].id))conflict();
            prev.push(d);
        }
        return prev;
    }
    function xy(v,x,y,z){return v.value.length===3?'['+x+','+y+','+z+'];':'['+x+','+y+'];';}
    function edge(l,code,W,H,plan,p,sign){
        var dx=T.num(sign*W*plan[2]*(p.rgb/100)),dy=T.num(sign*H*plan[3]*(p.rgb/100));
        var s=T.num(sign*plan[4]*(p.lensCA/100)),e=code+'var s=100+('+s+')*b;',f=props(l).property(1);
        function pad(w,d){
            return e+'b>0?Math.min(20000,Math.ceil(Math.max(0,('+T.num(w/2)+'+Math.abs('+d+')*b)*100/s-'+T.num(w/2)+'+2))):0;';
        }
        var pos=tr(l,'Position'),scale=tr(l,'Scale');
        T.setE(pos,code+xy(pos,T.num(W/2)+'+('+dx+')*b',T.num(H/2)+'+('+dy+')*b',0));
        T.setE(scale,e+xy(scale,'s','s',100));
        cover(f,pad(W,dx),pad(H,dy));
    }
    function optical(out,list,comps,base,p){
        var plan=p._finishHighlights,enabled=high(p),name=String(out.name),i,code;
        if(!enabled){T.on(list[1],false);T.on(list[2],false);return;}
        if(!plan||/["\\\r\n]/.test(name))conflict();
        var sub=base.replace(/\bthisComp\b/g,function(){return 'comp("'+name+'")';});
        edge(comps[0].layer(1),sub,out.width,out.height,plan,p,1);
        edge(comps[2].layer(1),sub,out.width,out.height,plan,p,-1);
        code=base+'Math.min(100,b*'+T.num(100*Math.min(1,Math.max(p.rgb,p.lensCA)/100*plan[5]))+');';
        for(i=1;i<=2;i++){
            T.setE(T.opacity(list[i]),code);T.on(list[i],true);
        }
    }
    function cleanup(made,error){
        var i,n=0;
        for(i=made.length-1;i>=0;i--)try{made[i].remove();}catch(ignore){n++;}
        if(n){error.partialMutation=true;error.message+='。未能回收 '+n+' 项，请核对试验副本。';}
    }
    function write(m,k,p,post,P,MF){
        var old=m.finish51,out=k.out,copy=old&&old.out!==out.id;
        if(!old&&!active(p))return;
        var prior=writable(m,k,copy),made=[],list=prior?prior.layers:[],rig,base,i,comps,pic;
        var need=high(p),have=list.length===8,build=(need&&!have)||(copy&&have),stem=m.assets&&m.assets.stamp;
        if(!stem||!post||!post.source||!post.adjustmentLayer||prior&&prior.post.id!==post.id)conflict();
        guardOrder(out,list,post);
        if((!prior||build||copy)&&T.journal.open())throw fail('请刷新转场后再启用光效。','NEEDS_REFRESH');
        if(build&&(!m.assets.extra||!k.folder))unsupported();
        if(build&&have&&!need){
            // Rebuild inactive branches without enabling them or depending on stale inputs.
            if(!old.branch.plan)conflict();
        }
        rig={version:sig8,out:out.id,layers:[],post:{id:post.id,source:post.source.id}};
        base=gain(m,k,MF);
        try{
            if(need||have)pic=material(m,k,old,made);
            if(!prior)list.push(makeMotion(out,post,label+stem+'|0',made));
            if(build)comps=fresh(out,k,stem,list,post,pic,need?p._finishHighlights:old.branch.plan,made);
            else if(have)comps=inspectBranch(old,out,list,false);
            if(comps){
                optical(out,list,comps,base,p);
                rig.branch={input:pic,outputName:out.name,plan:(need?p._finishHighlights:old.branch.plan).slice(0),
                    comps:[itemRecord(comps[0]),itemRecord(comps[1]),itemRecord(comps[2])]};
            }
            motion(list[0],base,P,p,out.width,out.height);
            for(i=0;i<list.length;i++)rig.layers.push(stamp(list[i]));
            inspect({finish51:rig},k,false);
            if(build&&pic.raw&&!(old&&old.branch&&old.branch.input.raw))m.assets.extra.push(pic.id);
            if(build)for(i=0;i<3;i++)m.assets.extra.push(comps[i].id);
            if(k.finishMade)for(i=0;i<made.length;i++)if(made[i] instanceof CompItem)k.finishMade.push(made[i]);
            m.finish51=rig;
        }catch(error){cleanup(made,error);throw error;}
    }
    g.DoveFinish51={version:8,optical:"luma-pair",clean:clean,present:present,route:route,revision:revision,guard:guard,write:write};
})($.global.__DoveBoot || $.global);
