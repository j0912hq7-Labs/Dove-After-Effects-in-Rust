//! Plan the 5.1 gradient guide in AE as editable layers. The seven
//! signals are not a LUT or a replacement for the time-varying A/B inputs.
//! The dispatcher supplies a read-only snapshot along with the user's patch.
//! Only the patch survives as user parameters. The host checks the snapshot
//! before committing, including after save/reopen and on queued gestures.
use serde_json::{json, Value};

const FIELDS: [(&str, i32, i32); 18] = [
    ("gwMode", -1, 9),
    ("gwInvert", 0, 1),
    ("gwSimilar", 0, 100),
    ("gwLuma", 0, 100),
    ("gwBright", 0, 1),
    ("gwColor", 0, 100),
    ("gwRange", 1, 100),
    ("gwEdges", 0, 100),
    ("gwDepth", 0, 100),
    ("gwNear", 0, 1),
    ("gwSubject", 0, 100),
    ("gwFirst", 0, 1),
    ("gwSlices", 0, 100),
    ("gwCount", 2, 32),
    ("gwSmooth", 0, 100),
    ("gwOrganic", 0, 100),
    ("gwLow", 0, 75),
    ("gwHigh", 25, 100),
];

// Same 24-bit sequence and independent streams used by the 5.1 map kernel.
fn stream(seed: u32) -> impl FnMut() -> f64 {
    let mut s = seed;
    move || {
        s = s.wrapping_add(0x9e37_79b9);
        let mut z = s;
        z = (z ^ (z >> 16)).wrapping_mul(0x85eb_ca6b);
        z = (z ^ (z >> 13)).wrapping_mul(0xc2b2_ae35);
        f64::from((z ^ (z >> 16)) >> 8) / 16_777_216.
    }
}

fn cells() -> Vec<[f64; 3]> {
    let mut next = stream(51 ^ 0xce11_5100);
    (0..7)
        .map(|i| {
            let (x, y) = match i {
                0 => (0.34, 0.41),
                1 => (0.66, 0.55),
                _ => (0.14 + 0.72 * next(), 0.14 + 0.72 * next()),
            };
            [x, y, 0.12 + 0.14 * next()]
        })
        .collect()
}

// Low-to-high layer insertion order. Each layer is an opaque *guide* and
// normal-over receives its share of the running total (not the grand total).
// The resulting coefficients are exactly w_i / sum(w), including in HDR.
fn mixture(input: &[i32; 18]) -> ([f64; 11], u32) {
    let mut w = [0; 11];
    match input[0] {
        0 => {
            w[..7].copy_from_slice(&[
                input[2], input[3], input[5], input[7], input[8], input[10], input[12],
            ]);
            if w.iter().all(|&v| v == 0) {
                w[7] = 100;
            }
        }
        1 => w[7] = 100,
        2 => w[1] = 100,
        3 => w[3] = 100,
        4 => w[2] = 100,
        5 => w[4] = 100,
        6 => w[5] = 100,
        7 => w[6] = 100,
        8 => w[8] = 100,
        9 => {
            w[7] = 58;
            w[9] = 28;
            w[10] = 14;
        }
        _ => {}
    }
    let mut alpha = [0.; 11];
    let mut bits = 0;
    let mut total = 0;
    for (i, weight) in w.into_iter().enumerate() {
        if weight == 0 {
            continue;
        }
        bits |= 1 << i;
        total += weight;
        alpha[i] = 100.0 * f64::from(weight) / f64::from(total);
    }
    (alpha, bits)
}

fn compile(snapshot: &Value) -> Result<Value, String> {
    let mut v = [0; 18];
    for (i, &(key, min, max)) in FIELDS.iter().enumerate() {
        let x = snapshot
            .get(key)
            .and_then(Value::as_f64)
            .filter(|x| x.fract() == 0.0 && *x >= f64::from(min) && *x <= f64::from(max))
            .ok_or_else(|| format!("渐变引导 {key} 需要 {min}–{max} 之间的整数。"))?;
        v[i] = x as i32;
    }
    if v[17] - v[16] < 2 {
        return Err("衔接起点与终点至少相隔 2%。".into());
    }
    let color = &snapshot["gwTint"];
    if color.as_array().is_none_or(|a| {
        a.len() != 4
            || a.iter()
                .any(|z| z.as_f64().is_none_or(|x| !(0.0..=1.0).contains(&x)))
    }) {
        return Err("渐变引导颜色无效。".into());
    }
    // The classic panel and its saved instances allow tenths of a degree.
    let angle = snapshot["wipeAngle"]
        .as_f64()
        .filter(|x| (-180.0..=180.0).contains(x) && (x * 10.0 - (x * 10.0).round()).abs() < 1e-8)
        .ok_or("擦除角度需要在 -180° 到 180° 之间，保留一位小数。")?;
    let mut source = json!({"gwTint":color,"wipeAngle":angle});
    for (i, &(key, _, _)) in FIELDS.iter().enumerate() {
        source[key] = json!(v[i]);
    }
    let angle = angle.to_radians();
    let (alpha, bits) = mixture(&v);
    let mut result = json!({
        "version":1, "source":source, "mask":bits, "alpha":alpha,
        "axis":[angle.cos(),angle.sin()],
        "range":0.12 + 0.0088*f64::from(v[6]),
        "smooth":if v[0]==9 {0.0} else {0.00045*f64::from(v[14])},
        "organic":0.00035*f64::from(v[15]),
        "low":0.01*f64::from(v[16]),"high":0.01*f64::from(v[17])
    });
    if bits & 64 != 0 {
        let mut next = stream(51 ^ 0x511c_e051);
        // Respect the two-slice lower bound exposed by the 5.1 panel.
        let raw: Vec<_> = (0..v[13]).map(|_| next()).collect();
        let lo = raw.iter().copied().fold(1.0, f64::min);
        let hi = raw.iter().copied().fold(0.0, f64::max);
        let levels: Vec<_> = raw
            .iter()
            .map(|x| 1. - (x - lo) / (hi - lo).max(1e-9))
            .collect();
        result["slices"] = json!(levels);
    }
    if bits & 256 != 0 {
        result["cells"] = json!(cells());
    }
    Ok(result)
}

pub(crate) fn plan(p: &Value) -> Result<Value, String> {
    let Some(snapshot) = p.get("_gwInput") else {
        return Ok(p.clone());
    };
    let mut out = p.clone();
    let obj = out.as_object_mut().ok_or("渐变引导缺少参数。")?;
    obj.remove("_gwInput");
    obj.insert("_gwPlan".into(), compile(snapshot)?);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn input(mode: i32) -> Value {
        let mut p = json!({"gwTint":[0.97,0.82,0.60,1.0]});
        for (k, lo, _) in FIELDS {
            p[k] = json!(lo);
        }
        p["gwMode"] = json!(mode);
        p["gwHigh"] = json!(100);
        p["wipeAngle"] = json!(0);
        p
    }
    #[test]
    fn priority_and_weather_are_independent() -> Result<(), String> {
        for (mode, bits) in [
            (-1, 0),
            (0, 128),
            (1, 128),
            (2, 2),
            (3, 8),
            (4, 4),
            (5, 16),
            (6, 32),
            (7, 64),
            (8, 256),
            (9, 1664),
        ] {
            let mut x = input(mode);
            x["gwSmooth"] = json!(41);
            let r = compile(&x)?;
            assert_eq!(r["mask"], bits);
            assert_eq!(r["axis"], json!([1.0, 0.0]));
            if mode == 9 {
                assert_eq!(r["smooth"], 0.);
                assert_eq!(r["alpha"][10], 14.0);
            }
            if mode == 8 {
                assert_eq!(r["cells"].as_array().map(Vec::len), Some(7));
            }
            if mode == 7 {
                assert_eq!(r["slices"].as_array().map(Vec::len), Some(2));
            }
        }
        Ok(())
    }
    #[test]
    fn all_seven_have_exact_normalized_influence() -> Result<(), String> {
        let mut p = input(0);
        for (i, k) in [
            "gwSimilar",
            "gwLuma",
            "gwColor",
            "gwEdges",
            "gwDepth",
            "gwSubject",
            "gwSlices",
        ]
        .iter()
        .enumerate()
        {
            p[*k] = json!((i + 1) * 7);
        }
        let r = compile(&p)?;
        assert_eq!(r["mask"], 127);
        let mut remain = 1.;
        for i in (0..7).rev() {
            let a = r["alpha"][i].as_f64().ok_or("missing alpha")? / 100.;
            assert!((remain * a - (i + 1) as f64 / 28.).abs() < 1e-10);
            remain *= 1. - a;
        }
        assert!(remain.abs() < 1e-10);
        Ok(())
    }
    #[test]
    fn patch_scope_and_bad_values() -> Result<(), String> {
        let mut tilt = input(7);
        tilt["wipeAngle"] = json!(-153.8);
        assert_eq!(compile(&tilt)?["source"]["wipeAngle"], -153.8);
        tilt["wipeAngle"] = json!(17.32);
        assert!(compile(&tilt).is_err());
        let v = json!({"master":0.0001,"gwMode":-1,"custom":[1,3,2]});
        assert_eq!(plan(&v)?, v);
        let mut x = input(0);
        x["gwCount"] = json!(32);
        let r = plan(&json!({"_gwInput":x,"gwCount":32,"master":0.0001}))?;
        assert_eq!(r["gwCount"], 32);
        assert_eq!(r["master"], 0.0001);
        assert!(r.get("_gwInput").is_none() && r.get("gwMode").is_none());
        for (k, v) in [
            ("gwLow", json!(-1)),
            ("gwTint", json!([0, 1])),
            ("gwMode", json!(10)),
            ("gwDepth", json!(true)),
            ("gwCount", json!(2.01)),
            ("gwRange", json!(0)),
        ] {
            let mut bad = x.clone();
            bad[k] = v;
            assert!(compile(&bad).is_err());
        }
        x["gwLow"] = json!(75);
        x["gwHigh"] = json!(76);
        assert!(compile(&x).is_err());
        Ok(())
    }
}
