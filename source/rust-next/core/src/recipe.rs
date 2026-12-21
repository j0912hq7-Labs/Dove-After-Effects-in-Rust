use crate::clock::{number, window};
use serde_json::{Value, json};

fn unit(x: f64) -> f64 {
    (x / 100.0).clamp(0.0, 1.0)
}

/// Temporal displacement and geometric aperture must each be applied once.
/// Fields such as white flash have neutral zero, scale neutral 100.
pub fn gain(q: &Value) -> Result<Value, String> {
    let m = unit(number(q, "current")?);
    let r = m.max(unit(number(q, "peak")?));
    let neutral = q["neutral"].as_f64().unwrap_or(0.0);
    let full = q["full"].as_f64().unwrap_or(100.0);
    let value = neutral + (full - neutral) * m;
    if !value.is_finite() {
        return Err("parameter overflow".into());
    }
    Ok(json!({"m":m,"r":r,"time":m*r,"geometry":r*r,"matte":if m>0.0{r}else{0.0},"value":value}))
}

/// Cubic Bezier in time/value space. Only time is monotone. Values may
/// overshoot, dip below zero or reverse. There is no intermediate rounding.
pub fn curve(q: &Value) -> Result<Value, String> {
    let points = q["points"]
        .as_array()
        .filter(|p| p.len() == 4)
        .ok_or("four control points required")?;
    let mut x = [0.0; 4];
    let mut y = [0.0; 4];
    for (k, p) in points.iter().enumerate() {
        x[k] = p[0].as_f64().ok_or("invalid curve time")?;
        y[k] = p[1].as_f64().ok_or("invalid curve value")?;
    }
    if x[0] >= x[3] || x[1] < x[0] || x[1] > x[3] || x[2] < x[0] || x[2] > x[3] {
        return Err("invalid time handles".into());
    }
    let cubic = |c: [f64; 4], t: f64| {
        let s = 1.0 - t;
        c[0] * s * s * s + 3.0 * c[1] * s * s * t + 3.0 * c[2] * s * t * t + c[3] * t * t * t
    };
    let time = number(q, "time")?;
    if time <= x[0] {
        return Ok(json!(y[0]));
    }
    if time >= x[3] {
        return Ok(json!(y[3]));
    }
    let (mut lo, mut hi) = (0.0, 1.0);
    for _ in 0..52 {
        let m = (lo + hi) * 0.5;
        if cubic(x, m) < time { lo = m } else { hi = m }
    }
    let v = cubic(y, (lo + hi) * 0.5);
    if v.is_finite() {
        Ok(json!(v))
    } else {
        Err("curve overflow".into())
    }
}

// Candidate groups that have no amplitude in a fresh ordinary recipe.
// Some cards supply only the explicit overrides. The host must recheck
// these bits against the fully analysed and merged values before omitting
// anything. Existing instances, adapters and edited presets keep their rigs.
fn dormant_groups(id: &str, p: &Value) -> u8 {
    if !matches!(
        id,
        "smart"
            | "similar"
            | "bright"
            | "dark"
            | "color"
            | "edges"
            | "mist"
            | "ink"
            | "portal"
            | "slit"
            | "pip"
            | "supercar"
            | "burn"
            | "flash"
            | "leak"
            | "silhouette"
            | "liquid"
            | "wriggle"
            | "rgb"
            | "slices"
            | "lens"
            | "glow"
            | "match"
            | "matchleak"
    ) {
        return 0;
    }
    let neutral = |k: &str| p.get(k).is_none_or(|x| x.as_f64() == Some(0.0));
    let texture = ["flow", "wriggle", "sliceShift", "rgb", "blur"]
        .into_iter()
        .all(neutral);
    u8::from(texture)
        | (u8::from(neutral("reveal")) << 1)
        | (u8::from(neutral("silhouette")) << 2)
        | (u8::from(neutral("match")) << 3)
}

pub fn recipe(q: &Value) -> Result<Value, String> {
    let mut out = json!({});
    let id = q["card"].as_str().unwrap_or("");
    if let Some(src) = q["params"].as_object() {
        // Insert defaults only for a new instance. In-place edits are patches.
        let mut p = Value::Object(src.clone());
        if q["create"] == true {
            let defaults = match id {
                "bright" => {
                    json!({"levelsLow":20,"levelsHigh":80,"lightColor":[1.0,0.98,0.96,1.0]})
                }
                "flash" => {
                    json!({"flash":55,"bloom":30,"highlightSafe":0,"glow":0,"lensCA":0,"wriggle":0,"rgb":0,"flow":0,"blur":0})
                }
                "pip" => json!({"reveal":1,"winShape":2,"winSize":30,"winHold":45,"winZoom":25}),
                "timeslice" => json!({"count":8,"frames":3,"axis":0}),
                _ => Value::Null,
            };
            if let (Some(map), Some(d)) = (p.as_object_mut(), defaults.as_object()) {
                for (k, v) in d {
                    map.entry(k).or_insert_with(|| v.clone());
                }
            }
        }
        // The host proves that this is a fresh, independent pair, and
        // that the accepted target and the physical cut coincide. Never
        // rewrite a prior instance or a custom distribution of light.
        if id == "bright"
            && q["motionLight"] == true
            && q["identity"]["action"] == "build"
            && p["reflection"] == 0
            && p["keepMotion"] == 0
            && p["inLight"] == 65
            && p["outLight"] == 0
            && p["mapSimilar"] == 16
            && p["mapLuma"] == 84
            && p["lumaBright"] == 1
            && p["edgeGlow"] == 20
            && p["edgeWidth"] == 7
            && p["bloom"] == 12
        {
            for (k, v) in [
                ("reflection", 1),
                ("keepMotion", 1),
                ("inLight", 20),
                ("mapSimilar", 0),
                ("mapLuma", 100),
                ("edgeGlow", 25),
                ("edgeWidth", 25),
                ("bloom", 0),
            ] {
                p[k] = json!(v);
            }
        }
        if !id.is_empty() {
            p = dove_heritage::plan(id, &p)?;
        }
        // No normalisation of unowned fields or legacy curve handles.
        if matches!(id, "bright" | "flash" | "pip" | "timeslice")
            && let Some(v) = p.get("master")
        {
            let strength = v.as_f64().ok_or("invalid strength")?;
            // The native M slider has always allowed expressive overdrive up
            // to 200%. Keep that exact scalar; sampling and geometry still use
            // the separately bounded gain. Never clamp the persisted peak.
            if !(0.0..=200.0).contains(&strength) {
                return Err("主强度需在 0–200 之间。".into());
            }
            out["gain"] = gain(&json!({"current":strength,"peak":strength}))?;
        }
        if id == "timeslice" {
            if let Some(x) = p.get("bandPace") {
                let value = x
                    .as_f64()
                    .filter(|v| v.fract() == 0.0 && (-100.0..=100.0).contains(v))
                    .ok_or("时间切片节奏需为 −100 到 100 的整数。")?;
                out["slicePower"] = json!(crate::native::slice_power(value as i32)?);
            }
            if let Some(x) = p.get("bandProtect")
                && !x.as_f64().is_some_and(|v| (0.0..=100.0).contains(&v))
            {
                return Err("主体保护需在 0–100 之间。".into());
            }
        }
        if q["identity"]["action"] == "build" {
            let mask = dormant_groups(id, &p);
            if mask != 0 {
                out["dormantFx"] = json!(mask);
            }
        }
        out["params"] = p;
    }
    if let Some(w) = q["window"].as_object() {
        out["window"] = window(&Value::Object(w.clone()))?;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn editor_overdrive_is_preserved_while_sampling_stays_bounded() -> Result<(), String> {
        for card in ["bright", "flash", "pip", "timeslice"] {
            for x in [100.01, 120.0, 144.0, 199.999, 200.0] {
                let reply = recipe(
                    &json!({"identity":{"action":"update"},"params":{"master":x},"card":card}),
                )?;
                assert_eq!(reply["params"]["master"], x);
                assert_eq!(reply["gain"]["geometry"], 1.0);
                assert_eq!(reply["gain"]["time"], 1.0);
            }
            for x in [-0.0001, 200.0001] {
                assert!(
                    recipe(
                        &json!({"identity":{"action":"update"},"params":{"master":x},"card":card})
                    )
                    .is_err()
                );
            }
        }
        Ok(())
    }
    #[test]
    fn inactive_candidates_never_suppress_an_explicit_amount() -> Result<(), String> {
        assert_eq!(dormant_groups("bright", &json!({})), 15);
        assert_eq!(dormant_groups("pip", &json!({"reveal":1})), 13);
        assert_eq!(dormant_groups("timeslice", &json!({})), 0);
        assert_eq!(dormant_groups("unknown", &json!({})), 0);
        for k in ["flow", "wriggle", "sliceShift", "rgb", "blur"] {
            for x in [
                json!(0.00001),
                json!(1),
                json!(100),
                json!("0"),
                json!(null),
            ] {
                let p = json!({(k):x,"match":1,"reveal":1,"silhouette":1});
                assert_eq!(dormant_groups("smart", &p), 0);
            }
        }
        for action in ["issue", "prepare", "update", "refresh", "read"] {
            assert!(
                recipe(&json!({"identity":{"action":action},"params":{},"card":"bright"}))?
                    .get("dormantFx")
                    .is_none()
            );
        }
        Ok(())
    }
}
