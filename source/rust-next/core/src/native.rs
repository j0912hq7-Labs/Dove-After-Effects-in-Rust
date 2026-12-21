//! AE still owns the original layer curves. The worker compiles a bounded
//! numeric shot program, then a generated ES3 binder supplies only numbers
//! and known control references to expressions stored in the project.
use crate::clock::{number, sample};
use serde_json::{Value, json};

pub const PROGRAM: u32 = 1;
pub fn shot(q: &Value) -> Result<Value, String> {
    let clock = sample(q)?;
    let start = number(q, "start")?;
    let cut = number(q, "cut")?;
    let dt = number(q, "dt")?;
    let end = number(q, "end")?;
    let left = (cut - dt).max(start);
    let values = [start, cut, end, left, end - start, left - start, end - cut];
    if values.iter().any(|v| !v.is_finite()) {
        return Err("shot range overflow".into());
    }
    Ok(
        json!({"clock":clock,"program":{"id":PROGRAM,"times":values,"dt":dt,"mix":"squared","anchor":number(q,"time")?}}),
    )
}

/// Shared between the installed numeric engine and the generated ES3
/// lookup. Positive values compress the pulse, negative values sustain
/// it. In all cases the zero endpoints and peak amplitude are unchanged.
pub fn slice_power(pace: i32) -> Result<f64, String> {
    if !(-100..=100).contains(&pace) {
        return Err("时间切片节奏需在 −100 到 100 之间。".into());
    }
    Ok(cadence_factor(pace))
}

fn cadence_factor(pace: i32) -> f64 {
    let value = 2.0_f64.powf(f64::from(pace) * 0.016);
    (value * 1e12).round() * 1e-12
}

// Distribute the bands over one full turn. A stride near the golden
// angle keeps neighbours apart. Coprimality visits every bin exactly
// once, including non-prime band counts. The seed rotates the whole set.
#[cfg(not(target_arch = "wasm32"))]
fn band_stride(count: i32) -> i32 {
    fn gcd(mut x: i32, mut y: i32) -> i32 {
        while y != 0 {
            (x, y) = (y, x % y);
        }
        x
    }
    (1..count)
        .filter(|v| gcd(*v, count) == 1)
        .min_by_key(|v| (v * 1_000_000 - 381_966 * count).abs())
        .unwrap_or(1)
}

// The formulas are generated from trusted constants at build time. Text
// arriving in an edit request is never evaluated as AE code.
#[cfg(not(target_arch = "wasm32"))]
pub fn expressions() -> String {
    let master = r#"thisComp.layer("Dove Control").effect("M")(1)"#;
    let u = "var u=Math.max(0,Math.min(1,(time-@start)/@duration));";
    let left = "var t=@start+@leftSpan*u*(2-u);";
    let right = "var t=@cut+@rightSpan*u*u;";
    let weight = format!("var g=Math.max(0,Math.min(1,({master}/100)));");
    let gain =
        format!("(Math.max(0,Math.min(1,Math.max({master},{master}.valueAtTime(@peak))/100)))");
    let blend =
        format!("{weight}var q=Math.max(@min,Math.min(@max,time));var r={gain};t=q+(t-q)*g*r;");
    // A pair of sampled sides shares one matte. Past the cut, the incoming
    // image is already the current shot. Control the remaining aperture with
    // the peak strength instead of fading in the unwarped duplicate below.
    // Only the matte uses this mapping. The B transform and the A push
    // still read the unmodified E controller and the exact squared gain.
    let e = r#"Math.max(0,Math.min(1,thisComp.layer("Dove Control").effect("E")(1)))"#;
    let aperture = format!("(time<@cut?{e}:1-(1-{e})*{gain})");
    // Hold the selected hub until the actual emphasis frame, including a
    // displaced beat. A quintic returns to centre with zero velocity and
    // acceleration at both joins. It is shared by the matte and the insert.
    let hub =
        "var ht=Math.max(0,Math.min(1,(time-(@release))/@length)),hc=ht*ht*ht*(10+ht*(-15+6*ht));";
    let incoming = format!("{weight}time<@cut?100*g:(g>0?100:0);");
    let live = format!("{weight}time<@cut&&g>0?100:0;");
    // Native Glow in an 8-bpc project rounds very small increments to zero.
    // The first 6% stays linear, then a rational quadratic segment with
    // positive endpoint slopes joins the original response at 45%.
    // No other property (including sampling time) consumes this transfer.
    let reflected = format!(
        "{weight}var y=@level,z=Math.min(1,y/0.63),s=1+2.95*(1-z)*(1-z),b=0.06*s;var u=(g-0.06)/0.39,d=(0.45-b)/0.39,a=u*(1-u);var e=g;if(g<=0.06)e=g*s;else if(g<0.45)e=b+(0.45-b)*(d*u*u+s*a)/(d+(s+1-2*d)*a);y*e*Math.pow(bell,0.9);"
    );
    // At 8 bpc, 25% layer opacity gives only 64 native steps. Split
    // the desired gain into integral coverage and residual RGB energy.
    // The source and the alpha of the fill do not move. At unity use
    // the old level verbatim, including the original light shoulders.
    let band = format!(
        "{weight}var pk=Math.max(0,Math.min(1,{master}.valueAtTime(@peak)/100));var u=thisComp.layer(\"Dove Control\").effect(\"P\")(1);var sh=Math.min(1,Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,u))))*3);var v=@level*sh*g,x=pk>0?g/pk:1;var y=Math.round(@level*sh*x*2.55)*pk,z=Math.ceil(y-1e-8);var on=pk>0&&pk<1&&x<=1.0000001&&z>0;"
    );
    // ADD onto a proven opaque image. Keep the same matte as the full
    // exposure and move only the RGB gain. Otherwise AE alternately rounds
    // fill and coverage up and down as the gain crosses a byte boundary.
    // Unknown transparency keeps the previous coverage-sensitive path.
    let steady = format!(
        "{weight}var pk=Math.max(0,Math.min(1,{master}.valueAtTime(@peak)/100));var u=thisComp.layer(\"Dove Control\").effect(\"P\")(1);var sh=Math.min(1,Math.max(0,Math.sin(Math.PI*Math.max(0,Math.min(1,u))))*3);var v=@level*sh*g;var on=pk>0&&pk<1&&g<=pk*1.0000001;"
    );
    let cadence: Vec<_> = (-100..=100).map(cadence_factor).collect();
    let strides: Vec<_> = (2..=24).map(band_stride).collect();
    let templates = json!({
     "cadence":cadence,"strides":strides,
     "steadyCover":format!("{steady}on?v/pk:v;"),
     "steadyRGB":format!("{steady}var q=on?pk:1;[value[0]*q,value[1]*q,value[2]*q,value[3]];"),
     "reflected":reflected,
     "cover":format!("{band}on?z/2.55:v;"),
     "radiance":format!("{band}var q=on?y/z:1;[value[0]*q,value[1]*q,value[2]*q,value[3]];"),
     "id":PROGRAM,"a":format!("{u}{left}"),"b":format!("{u}{right}"),
     "blend":blend, "gain":gain, "geometry":format!("({gain}*{gain})"),
     "aperture":aperture,"hub":hub,"windowIn":incoming,"windowLive":live,"on":format!("{weight}g>0?100:0;"),
     "recordedA":format!("{u}{}",left.replace("@start", "@from")),
     "capture":"Math.max(@lo,Math.min(@hi,t-@base));",
     "sample":"Math.max(0,Math.min(@limit,thisProperty.valueAtTime(t)));"
    });
    let formatters = r#"// Generated by core/src/native.rs. Do not edit the emitted file.
(function(g){
    var code=__PROGRAM__;
    function expand(text,fields,num){
        return text.replace(/@([A-Za-z]+)/g,function(_,k){
            if(!Object.prototype.hasOwnProperty.call(fields,k)||typeof fields[k]!=='number'||!isFinite(fields[k]))throw Error('Invalid shot value: '+k);
            return num(fields[k]);
        });
    }
    function accept(program,start,cut,end,dt){
        var v=program && program.times, bound=Math.max(start,cut-dt), truth=[start,cut,end,bound,end-start,bound-start,end-cut],i;
        if(!program || program.id!==code.id || program.mix!=='squared' || !v || v.length!==truth.length ||
           typeof program.dt!=='number' || !isFinite(program.dt) || Math.abs(program.dt-dt)>1e-10)return false;
        for(i=0;i<truth.length;i++)
            if(typeof v[i]!=='number'||!isFinite(v[i])||Math.abs(v[i]-truth[i])>1e-9)return false;
        return true;
    }
    function bind(m,fd,warp,num){
        var p=m.rustProgram, start=m.window[0], cut=m.cut,end=m.window[1],t;
        if(!p || p.id!==code.id)return null;
        if(accept(p,start,cut,end,fd))t=p.times;
        else{
            // User-edited trims are represented by the same operations, with
            // the composition's live time values rather than the initial ones.
            var bound=Math.max(start,cut-fd);t=[start,cut,end,bound,end-start,bound-start,end-cut];
        }
        var values={start:t[0],cut:t[1],duration:t[4],leftSpan:t[5],rightSpan:t[6],
            peak:m.envelope && m.envelope.plan ? m.envelope.plan.peak:m.cut};
        function side(first){
            values.min=first?t[0]:t[1];values.max=first?t[3]:t[2];
            return expand((first?code.a:code.b)+(warp?code.blend:''),values,num);
        }
        return {a:side(true),b:side(false)};
    }
    g.DoveClock={version:code.id,bind:bind,accept:accept,
        scatterPhase:function(seed,i,count){
            if(typeof seed!=="number" || seed!==Math.floor(seed) || seed<0 || seed>100000 ||
               count!==Math.floor(count) || count<2 || count>24 || i!==Math.floor(i) || i<0 || i>=count)
                throw Error("Dove: invalid time band");
            var start=((seed*64663+37)%104729)/104729;
            return ((start+(i*code.strides[count-2]%count)/count)%1)*2*Math.PI;
        },
        slicePower:function(value){if(typeof value!=="number" || value<-100 || value>100 || Math.round(value)!==value)throw Error("Dove: invalid cadence");return code.cadence[100+value];},
        band:function(level,peak,num,steady){var f={level:level,peak:peak};return [expand(steady?code.steadyCover:code.cover,f,num),expand(steady?code.steadyRGB:code.radiance,f,num)];},
        reflected:function(level,num){return expand(code.reflected,{level:level},num);},
        hub:function(m,fd,hold,num){
            var at=m.envelope && m.envelope.plan ? m.envelope.plan.peak:m.cut;
            var a=m.window[0],b=m.window[1];
            if(!(fd>0&&b>a&&hold>=0&&hold<=100&&at>=a-fd*.0001&&at<=b+fd*.0001))throw Error("Dove: invalid portal timing");
            var start=Math.min(b-Math.min(fd,(b-a)/2),Math.max(at,a+(b-a)*hold/100));
            return expand(code.hub,{release:start,length:b-start},num);
        },
        windowPair:function(m,fd,num){
            var peak=m.envelope && m.envelope.plan ? m.envelope.plan.peak:m.cut;
            // Match the actual inPoint of the A holdout. Tolerate only the
            // roundoff of the serialized composition time, not half a frame.
            var v={peak:peak,cut:m.cut-fd*0.00001};
            return {extent:expand(code.aperture,v,num),inside:expand(code.windowIn,v,num),
                live:expand(code.windowLive,v,num),outside:expand(code.on,v,num)};
        },
        capture:function(m,fd,num){
            var start=m.window[0],end=m.window[1],cut=m.cut,base=m.running.first;
            var lo=Math.min(start,cut-2*fd),hi=Math.max(end,cut+fd);
            if(!(fd>0&&end>start&&lo>=base-fd*.0001&&hi+fd<=m.running.end+fd*.0001&&start<=cut&&cut<=end+fd*.0001))
                throw Error("Dove: invalid captured window");
            // Keep u on the chosen edit, even with a single visible frame
            // before/after the cut. Only a source span may use a handle.
            var v={start:start,cut:cut,duration:end-start,leftSpan:cut-fd-lo,rightSpan:hi-cut};
            var a=expand(code.recordedA,{start:start,from:lo,duration:v.duration,leftSpan:v.leftSpan},num);
            var b=expand(code.b,v,num);
            if(m.windowCoverage===1 && m.fineClock===1 && m.params && m.params.reveal===1){
                // Captured B crosses the cut inside a single matte. Interpolate
                // the source time in each side's own trim, never the frame index
                // of the other shot. This recipe is opt-in on new layers only.
                var peak=m.envelope && m.envelope.plan ? m.envelope.plan.peak:cut;
                a+=expand(code.blend,{min:lo,max:cut-fd,peak:peak},num);
                b+=expand(code.blend,{min:cut,max:hi,peak:peak},num);
            }
            return {a:a+expand(code.capture,{base:base,lo:Math.max(0,lo-base),hi:cut-fd-base},num),
                b:b+expand(code.capture,{base:base,lo:cut-base,hi:hi-base},num)};
        },
        end:function(last,num){return expand(code.sample,{limit:last},num);},
        gain:function(peak,geometry,num){return expand(geometry?code.geometry:code.gain,{peak:peak},num);}};
})($.global.__DoveBoot||$.global);
"#;
    formatters.replace("__PROGRAM__", &templates.to_string())
}

#[cfg(test)]
mod slice_tests {
    use super::*;
    #[test]
    #[cfg(not(target_arch = "wasm32"))]
    fn time_bands_visit_the_whole_cycle() {
        for count in 2..=24 {
            let mut bins: Vec<_> = (0..count).map(|i| i * band_stride(count) % count).collect();
            bins.sort_unstable();
            assert!(bins.into_iter().eq(0..count));
        }
        assert_eq!(band_stride(8), 3);
    }

    #[test]
    fn cadence_keeps_the_peak_and_both_shoulders() -> Result<(), String> {
        let mut last = 0.0;
        for i in -100..=100 {
            let k = slice_power(i)?;
            assert!(k > last && (0.32..3.1).contains(&k));
            last = k;
            assert_eq!(0.0_f64.powf(k), 0.0);
            assert_eq!(1.0_f64.powf(k), 1.0);
            assert!((1.0 - k * slice_power(-i)?).abs() < 4e-12);
        }
        assert_eq!(slice_power(0)?, 1.0);
        assert!(slice_power(-101).is_err() && slice_power(101).is_err());
        Ok(())
    }
}
