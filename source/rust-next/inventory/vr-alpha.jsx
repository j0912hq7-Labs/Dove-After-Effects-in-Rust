/* Review module. Only the two adjustment slots in a newly built OUT.
   A reader of an old document must never insert this effect. */
(function (g) {
    var T=g.DoveBridge.tools,match='Mettle SkyBox Chromatic Aberrat',channels='ADBE Set Channels';
    var vr={side:'Dove \u8272\u5f69\u5206\u79bb',post:'Dove \u8fb9\u7f18\u8272\u6563'};
    var labels={side:'Dove Live Source Alpha',post:'Dove Lens Source Alpha'};
    function decline(){
        var err=Error('\u8272\u6563\u7684\u539f\u59cb\u900f\u660e\u5ea6\u901a\u9053\u5df2\u53d8\u66f4\u3002\u5df2\u4fdd\u7559\u624b\u52a8\u8c03\u6574\uff0c\u8bf7\u5728\u65b0\u5b9e\u4f8b\u4e0a\u8c03\u8282\u3002');
        err.code='OWNERSHIP_CONFLICT';throw err;
    }
    function checkBase(l,role) {
        if(!l||!l.adjustmentLayer||!l.source||l.locked||!l.containingComp||(role!=='side'&&role!=='post'))decline();
    }
    function locate(l,role) {
        checkBase(l,role);
        var i,z,idx=0,gate=null,fx=l.property('ADBE Effect Parade');
        for(i=1;i<=fx.numProperties;i++){
            z=fx.property(i);
            if(z.name===vr[role]){
                if(idx||z.matchName!==match)decline();
                idx=i;
            }
            if(z.name===labels[role]){
                if(gate||z.matchName!==channels)decline();
                gate=z;
            }
        }
        return {index:idx,gate:gate,fx:fx};
    }
    function prop(z,n){return z.property(channels+'-000'+n);}
    function expected(l){return [0,1,0,2,0,3,l.index,4,0];}
    function verify(m,l,role,copy){
        var spec=m.vrAlpha,r=spec&&spec[role],part=locate(l,role),z=part.gate;
        if(!r||spec.version!==1||!z||!part.index||z.propertyIndex!==part.index+1||!!z.enabled!==!!r.on)decline();
        if(l.source.id!==r.source||l.name!==r.name||l.comment!==r.note)decline();
        var out=l.containingComp.id,values=expected(l),i,k;
        if(copy){
            if(T.journal.open()||out===r.out||m.assets.output!==out)decline();
        }else if(l.id!==r.layer||out!==r.out)decline();
        for(i=0;i<values.length;i++){
            k=prop(z,i+1);
            if(!k||k.numKeys||k.expression||Number(k.value)!==values[i])decline();
        }
        if(copy){r.layer=l.id;r.out=out;}
        return z;
    }
    function attach(m,l,role){
        // Must run in a disposable, uncommitted graph. Appending or
        // moving a native effect invalidates all old property handles.
        var spec=m.vrAlpha;
        if(!spec)return;
        if(T.journal.open()||spec.version!==1||spec[role])decline();
        var part=locate(l,role),i,z,values;
        if(part.gate)decline();
        if(!part.index)return;
        if(!part.fx.canAddProperty(channels))decline();
        z=T.fx(l,channels,labels[role]);z.enabled=false;
        values=expected(l);
        for(i=0;i<values.length;i++)prop(z,i+1).setValue(values[i]);
        if(z.propertyIndex!==part.index+1)z.moveTo(part.index+1);
        spec[role]={source:l.source.id,layer:l.id,out:l.containingComp.id,name:l.name,note:l.comment,on:0};
        verify(m,l,role,false);
    }
    function init(m,live,post,prior){
        // A verified opaque pair already has its own post-coverage gate.
        if(m.solidPair===1||prior&&(!prior.vrAlpha||prior.vrAlpha.version!==1))return;
        if(m.vrAlpha)decline();
        m.vrAlpha={version:1};
        attach(m,live,'side');attach(m,post,'post');
    }
    function active(role,requested,p){
        if(!requested)return false;
        // Self refers to the pre-effect layer. Do not replace an intended
        // transformation, displacement or feather that precedes VR.
        if(role==='side'&&(p.flow||p.wriggle||p.sliceShift||p.blur||p.silkStrength))return false;
        return true;
    }
    function sync(m,l,role,requested,p){
        var config=m.vrAlpha;
        if(!config)return;
        if(config.version!==1)decline();
        var r=config[role];
        if(!r){if(l&&T.named(l,labels[role]))decline();return;}
        var gate=verify(m,l,role,false),enable=active(role,requested,p),was=r.on;
        if(!!was===enable)return;
        T.on(gate,enable);r.on=enable?1:0;
        T.journal.note(function(){r.on=was;});
    }
    // Before refreshing, protect any hand edits on the prior output.
    // On a duplicated OUT call rebind only after the source has passed
    // guard, the new assets.output is known, and before enabling groups.
    function guard(m,out,copy){
        if(!m.vrAlpha)return;
        if(m.vrAlpha.version!==1||!out)decline();
        var i,role,r,l,src,original,copyOf={version:1},key;
        // revise() uses a shallow metadata copy. Do not rebind the
        // published instance, even if a later operation has to abort.
        if(copy){
            for(i=0;i<2;i++){
                role=i?'post':'side';r=m.vrAlpha[role];if(!r)continue;
                copyOf[role]={};
                for(key in r)if(r.hasOwnProperty(key))copyOf[role][key]=r[key];
            }
            m.vrAlpha=copyOf;
        }
        for(i=0;i<2;i++){
            role=i?'post':'side';r=m.vrAlpha[role];
            if(!r)continue;
            if(copy){
                src=T.item(r.out);
                original=src&&T.findLayer(src,r.layer);
                verify(m,original,role,false);
                if(!original||original.index>out.numLayers)decline();
                l=out.layer(original.index);
            }else l=T.findLayer(out,r.layer);
            verify(m,l,role,!!copy);
            if(T.layerNamed(out,r.name).id!==l.id)decline();
        }
    }
    g.DoveVrAlpha={init:init,attach:attach,guard:guard,sync:sync};
})($.global.__DoveBoot || $.global);
