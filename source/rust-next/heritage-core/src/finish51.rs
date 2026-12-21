//! 5.1 optical finish. Each gesture carries only the controls it edits.
//! Keep the untouched recipe fragments (including the AE envelope) intact.
//! All channel offsets are fractions of the destination's render size.
use serde_json::{json, Value};

fn check(p: &Value, key: &str, min: f64, max: f64) -> Result<Option<f64>, String> {
    let Some(raw) = p.get(key) else {
        return Ok(None);
    };
    let x = raw
        .as_f64()
        .filter(|v| v.is_finite() && *v >= min && *v <= max)
        .ok_or_else(|| format!("参数 {key} 的值必须在 {min} 到 {max} 之间。"))?;
    Ok(Some(x))
}

pub(crate) fn encode(p: &mut Value) -> Result<(), String> {
    if let Some(ev) = check(p, "finishExposure", -3., 3.)? {
        p["_finishExposure"] = json!([1, ev, 2f64.powf(ev)]);
    }
    if let Some(roll) = check(p, "finishRoll", -25., 25.)? {
        // Geometry2 uses a uniform percentage, not a scale factor.
        // Angular travel follows progress; magnitude follows master.
        p["_finishRoll"] = json!([1, roll, roll.to_radians(), roll.abs() * 0.45]);
    }
    if let Some(high) = check(p, "finishHighlights", 0., 1.)? {
        if high != 0. && high != 1. {
            return Err("请选择全部色散或仅高光色散。".to_string());
        }
        // Full-resolution amplitudes, lens scale, mix, 8-bit threshold
        // and shoulder (AE exposes the same 0..255 scale at every depth).
        p["_finishHighlights"] = json!([1, high, 0.022, 0.008, 3.4, 1.25, 160, 48]);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserves_unrelated_dials_and_accepts_the_original_host_range() -> Result<(), String> {
        for card in [
            "gradientwipe",
            "timeslice",
            "flash",
            "smart",
            "fx-gl-crt-phosphor",
        ] {
            let raw = json!({"master":0.0001,"other":[1,-1,3],"finishExposure":-2.5});
            let plan = crate::plan(card, &raw)?;
            assert_eq!(plan["master"], raw["master"]);
            assert_eq!(plan["other"], raw["other"]);
            assert_eq!(plan["_finishExposure"][1], -2.5);
            assert!(plan.get("_finishRoll").is_none());
            assert!(plan.get("_finishHighlights").is_none());
        }
        for ev in [-3., -2., -0.1, 0., 0.1, 2.5, 3.] {
            let mut q = json!({"finishExposure":ev});
            encode(&mut q)?;
            let g = q["_finishExposure"][2].as_f64().ok_or("missing exposure")?;
            assert!((g.log2() - ev).abs() < 1e-10);
        }
        Ok(())
    }
    #[test]
    fn equal_opposite_rolls_share_a_scale_and_reject_injected_fields() -> Result<(), String> {
        for r in [0., 0.5, 2., 7.5, 15., 25.] {
            let mut q = json!({"finishRoll":r,"_finishRoll":["bad"],"finishHighlights":1});
            let mut z = json!({"finishRoll":-r});
            encode(&mut q)?;
            encode(&mut z)?;
            assert_eq!(q["_finishRoll"][3], z["_finishRoll"][3]);
            assert_eq!(q["_finishRoll"][3], r * 0.45);
            assert_eq!(q["_finishHighlights"][6], 160);
            assert_eq!(q["_finishHighlights"][7], 48);
            assert_eq!(q["_finishRoll"][1], r);
            assert_eq!(z["_finishRoll"][1], -r);
        }
        for mut bad in [
            json!({"finishExposure":3.1}),
            json!({"finishRoll":-25.1}),
            json!({"finishRoll":"7"}),
            json!({"finishHighlights":0.25}),
            json!({"finishHighlights":true}),
        ] {
            assert!(encode(&mut bad).is_err());
        }
        Ok(())
    }
}
