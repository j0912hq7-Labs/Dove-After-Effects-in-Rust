//! Signed anchor rotation, explicit 5.1 motion field and edge policy.
//! Plans are local to each dial so a drag doesn't reset another dial.
//! The empty plan leaves old expressions and the live clock untouched.
use serde_json::{json, Value};

fn dial(p: &Value, name: &str, min: f64, max: f64) -> Result<Option<f64>, String> {
    let Some(x) = p.get(name) else {
        return Ok(None);
    };
    let value = x
        .as_f64()
        .filter(|v| v.is_finite() && *v >= min && *v <= max)
        .ok_or_else(|| format!("参数 {name} 超出 {min} 到 {max}。"))?;
    Ok(Some(value))
}

pub(crate) fn encode(p: &mut Value) -> Result<(), String> {
    if let Some(d) = dial(p, "matchRot", -45., 45.)? {
        // A moves clockwise by half the difference and B starts the
        // opposite half-turn away. AE uses y-down screen coordinates.
        let half = d * 0.5;
        p["_matchRot"] = json!([1, d, half, -half]);
    }
    if let Some(s) = dial(p, "silkStrength", 0., 100.)? {
        // Peak 36 rendered pixels per axis at 100%, zero is a true bypass.
        // Unrelated base liquid flow remains an independent control.
        p["_silkStrength"] = json!([1, s, 36. * (s / 100.)]);
    }
    if let Some(e) = dial(p, "edgeMode", 0., 2.)? {
        if e.fract() != 0. {
            return Err("请选择镜像、平铺或保留原边。".to_string());
        }
        p["_edgeMode"] = json!([1, e, i32::from(e != 2.), i32::from(e == 0.)]);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_replaces_explicit_dials() -> Result<(), String> {
        for i in -450..=450 {
            let deg = f64::from(i) / 10.;
            let mut p = json!({"matchRot":deg,"master":0.000001,"_matchRot":[false]});
            encode(&mut p)?;
            assert_eq!(p["_matchRot"], json!([1, deg, deg * 0.5, -deg * 0.5]));
            assert_eq!(p["master"], 0.000001);
            assert!(p.get("_edgeMode").is_none() && p.get("_silkStrength").is_none());
        }
        for card in [
            "smart",
            "match",
            "matchleak",
            "pip",
            "liquid",
            "flash",
            "gradientwipe",
        ] {
            for (i, edge) in [[1, 1], [1, 0], [0, 0]].iter().enumerate() {
                let p = crate::plan(card, &json!({"edgeMode":i,"silkStrength":72}))?;
                assert_eq!(p["_edgeMode"][2], edge[0]);
                assert_eq!(p["_edgeMode"][3], edge[1]);
                assert!((p["_silkStrength"][2].as_f64().ok_or("plan")? - 25.92).abs() < 1e-8);
            }
        }
        let mut p = json!({"silkStrength":0,"matchRot":0});
        encode(&mut p)?;
        assert_eq!(p["_silkStrength"][2].as_f64(), Some(0.));
        assert_eq!(p["_matchRot"][2].as_f64(), Some(0.));
        for mut bad in [
            json!({"silkStrength":100.1}),
            json!({"matchRot":-45.1}),
            json!({"edgeMode":0.5}),
            json!({"edgeMode":-1}),
            json!({"matchRot":"1"}),
            json!({"silkStrength":false}),
        ] {
            assert!(encode(&mut bad).is_err());
        }
        Ok(())
    }
}
