//! Side-effect-free validation of the 4.0 / 5.x signal matrices and optical
//! presets. All names in the generated registry are public preset identifiers.
//! A partial edit remains partial: no card defaults, clocks or other controls
//! are merged into an existing instance. Ordered channel mixes are computed
//! only when a full matrix is present.
use serde_json::{json, Map, Value};
use std::sync::OnceLock;
mod finish51;
mod gradient;
#[path = "keyframes.rs"]
mod keyframe_plan;
mod layout;
mod lens51;
mod overlay;
pub mod sort_map;
pub use keyframe_plan::plan as keyframes;

type Params = Map<String, Value>;

fn registry() -> &'static Value {
    static REGISTRY: OnceLock<Value> = OnceLock::new();
    REGISTRY.get_or_init(|| {
        serde_json::from_str(include_str!("../registry.json")).expect("checked heritage registry")
    })
}

fn number(v: &Value, name: &str) -> Result<f64, String> {
    v.as_f64()
        .filter(|x| x.is_finite())
        .ok_or_else(|| format!("参数 {name} 需要有效数字。"))
}

fn normalize_channels(family: &str, p: &mut Params, changed: Option<&str>) -> Result<(), String> {
    let db = registry();
    let Some(keys) = db["lists"][family].as_array() else {
        return Ok(());
    };
    let idx = |s: &str| keys.iter().position(|x| x == s).expect("known channel");
    let mut levels = [0.0_f64; 8];
    let mut present = 0;
    for (i, key) in keys.iter().enumerate() {
        let key = key.as_str().expect("channel id");
        if let Some(v) = p.get(key) {
            levels[i] = number(v, key)?.clamp(0., 100.);
            present += 1;
        }
    }
    let locks = p.get("signalLocks").and_then(Value::as_f64).unwrap_or(0.) as u16;
    let locked = |i: usize| locks & (1 << i) != 0;
    let mut scale = [1.0_f64; 8];
    for pair in db["mutex"][family].as_array().expect("mutex") {
        let a = pair[0].as_str().expect("channel a");
        let b = pair[1].as_str().expect("channel b");
        let (i, j) = (idx(a), idx(b));
        if levels[i] <= 0. || levels[j] <= 0. {
            continue;
        }
        if family == "signal" {
            // In the newer bank the explicitly edited channel wins. A locked
            // channel can never disappear as a side effect of another edit.
            if locked(i) && locked(j) {
                return Err(format!("冲突通道 {a} 和 {b} 已锁定。请先解锁其中之一。"));
            }
            let keep_a = if locked(i) || locked(j) {
                locked(i)
            } else if changed == Some(a) || changed == Some(b) {
                changed == Some(a)
            } else {
                levels[i] >= levels[j]
            };
            let (victim, k) = if keep_a { (b, j) } else { (a, i) };
            if changed == Some(victim) && (locked(i) || locked(j)) {
                return Err("与已锁定的通道互斥。请先解锁另外一个通道。".into());
            }
            p.insert(victim.into(), json!(0));
            levels[k] = 0.;
        } else {
            // 4.0/5.0 preserved both dials and attenuated only the weaker
            // signal. Equal levels retain the first member in the old table.
            scale[if levels[i] < levels[j] { i } else { j }] *= 0.55;
        }
    }
    if present != keys.len() {
        return Ok(());
    }
    if family == "classic" {
        let order = [1, 3, 5, 4, 0, 7, 6, 2];
        let mut active = 0;
        let mut energy = 0.;
        for lock_pass in [true, false] {
            for i in order {
                if locked(i) != lock_pass || levels[i] <= 0. {
                    continue;
                }
                active += 1;
                if active > 5 {
                    scale[i] = 0.;
                    continue;
                }
                energy += db["weights"][i].as_f64().expect("weight") * levels[i] * scale[i] / 100.;
            }
        }
        if energy > 2.4 {
            for v in &mut scale {
                *v *= 2.4 / energy;
            }
        }
    }
    // Include the source so the host can reject stale plans after a late
    // receipt or a direct edit. This field is not part of the user's sliders.
    p.insert(
        "_doveSignal".into(),
        json!({"source":levels,"scale":scale,"locks":locks}),
    );
    Ok(())
}

/// Accept a user-facing ID or the stack's internal "fx-" ID. Unknown cards
/// and keys pass through unchanged. No host or file I/O at runtime.
pub fn plan(id: &str, params: &Value) -> Result<Value, String> {
    let mut recipe = card_plan(id, params)?;
    finish51::encode(&mut recipe)?;
    lens51::encode(&mut recipe)?;
    Ok(recipe)
}

fn card_plan(id: &str, params: &Value) -> Result<Value, String> {
    let id = id.strip_prefix("fx-").unwrap_or(id);
    if id == "gradientwipe" {
        return gradient::plan(params);
    }
    if matches!(id, "flash" | "leak" | "glow" | "slices" | "blur")
        && params["response50"].as_f64() == Some(1.)
    {
        return overlay::plan(id, params);
    }
    let db = registry();
    let Some(card) = db["cards"]
        .as_array()
        .expect("cards")
        .iter()
        .find(|c| c[0] == id)
    else {
        return Ok(params.clone());
    };
    let mut result = params.as_object().ok_or("需要参数对象。")?.clone();
    let changed = result.remove("_changed");
    let changed = changed.as_ref().and_then(Value::as_str);
    let family = card[1].as_str().expect("family");
    if family == "signal" || family == "classic" {
        result.remove("_doveSignal");
    }
    for field in card[2].as_array().expect("knobs") {
        let key = field[0].as_str().expect("knob");
        if changed.is_some_and(|k| k != key) {
            continue;
        }
        if let Some(v) = result.get_mut(key) {
            let lo = field[1].as_f64().expect("min");
            let hi = field[2].as_f64().expect("max");
            let digits = field[3].as_i64().expect("digits");
            let multiplier = 10_f64.powi(digits as i32);
            let input = number(v, key)?;
            let value = (input.clamp(lo, hi) * multiplier).round() / multiplier;
            if value != input {
                *v = if digits == 0 {
                    json!(value as i64)
                } else {
                    json!(value)
                };
            }
        }
    }
    for color in card[3].as_array().expect("colors") {
        let key = color.as_str().expect("color");
        if changed.is_some_and(|k| k != key) {
            continue;
        }
        if let Some(v) = result.get_mut(key) {
            let data = v
                .as_array_mut()
                .filter(|x| (3..=4).contains(&x.len()))
                .ok_or("颜色需要 RGB 或 RGBA 分量。")?;
            for c in data.iter_mut() {
                let x = number(c, key)?;
                if !(0.0..=1.0).contains(&x) {
                    *c = json!(x.clamp(0., 1.));
                }
            }
        }
    }
    normalize_channels(family, &mut result, changed)?;
    if family == "layout" {
        layout::plan(id, &mut result)?;
    }
    Ok(Value::Object(result))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn partial_edit_keeps_extension_and_does_not_make_defaults() -> Result<(), String> {
        let p = json!({"unknown":{"new":0.000000001},"sweepWidth":102.5,"old":true});
        let v = plan("fx-ov-anamorphic-sweep", &p)?;
        assert_eq!(
            v,
            json!({"unknown":p["unknown"],"sweepWidth":100,"old":true})
        );
        assert_eq!(plan("fx-glow", &p)?, p);
        assert_eq!(plan("bright", &p)?, p);
        Ok(())
    }
    #[test]
    fn changed_field_excludes_unrelated_quantisation() -> Result<(), String> {
        let p = json!({"orbSize":7.00000001,"_changed":"drift","drift":35.6});
        assert_eq!(
            plan("ov-cocoa-gold-bokeh", &p)?,
            json!({"orbSize":p["orbSize"],"drift":36})
        );
        assert!(plan("ov-cocoa-gold-bokeh", &json!({"drift":null})).is_err());
        assert!(plan("ov-velvet-vignette", &json!({"color":[true,0,1]})).is_err());
        Ok(())
    }
    #[test]
    fn current_mutex_is_stable_and_locked_edits_are_atomic() -> Result<(), String> {
        let m = json!({"scanlines":30,"blockTear":80,"_changed":"scanlines","signalLocks":0});
        let v = plan("gl-cyber-tear", &m)?;
        assert_eq!(v, json!({"scanlines":30,"blockTear":0,"signalLocks":0}));
        assert_eq!(plan("gl-cyber-tear", &v)?, v);
        let mut locked = m.clone();
        locked["signalLocks"] = json!(4);
        assert!(plan("gl-cyber-tear", &locked).is_err());
        Ok(())
    }
    #[test]
    fn old_matrix_preserves_knobs_and_bounds_energy() -> Result<(), String> {
        let keys = registry()["lists"]["classic"]
            .as_array()
            .ok_or("expected array in fixture")?;
        let mut p = json!({"signalLocks":4});
        for key in keys {
            p[key.as_str().ok_or("expected str in fixture")?] = json!(100);
        }
        let v = plan("vhs_tape_drop", &p)?;
        let m = &v["_doveSignal"];
        let mut active = 0;
        let mut energy = 0.;
        for (i, key) in keys.iter().enumerate() {
            assert_eq!(v[key.as_str().ok_or("expected str in fixture")?], 100);
            let s = m["scale"][i].as_f64().ok_or("expected f64 in fixture")?;
            if s > 0. {
                active += 1;
            }
            energy += s * registry()["weights"][i]
                .as_f64()
                .ok_or("expected f64 in fixture")?;
        }
        assert_eq!(active, 5);
        assert!(energy <= 2.40000001);
        assert_eq!(m["scale"][2], 1.0);
        assert_eq!(m["scale"][5], 0.55);
        assert_eq!(plan("vhs_tape_drop", &v)?, v);
        Ok(())
    }
    #[test]
    fn every_card_roundtrips_without_importing_old_defaults() -> Result<(), String> {
        for card in registry()["cards"]
            .as_array()
            .ok_or("expected array in fixture")?
        {
            let id = card[0].as_str().ok_or("expected str in fixture")?;
            let v = json!({"future_key":-0.1234567891});
            assert_eq!(plan(id, &v)?, v);
            for field in card[2].as_array().ok_or("expected array in fixture")? {
                let key = field[0].as_str().ok_or("expected str in fixture")?;
                let mut v = v.clone();
                v[key] = field[1].clone();
                assert_eq!(plan(id, &v)?, v);
                v[key] = field[2].clone();
                assert_eq!(plan(id, &v)?, v);
            }
        }
        Ok(())
    }
}
