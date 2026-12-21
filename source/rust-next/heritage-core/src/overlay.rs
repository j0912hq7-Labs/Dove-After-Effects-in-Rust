//! Opt-in transfer functions from the five independent 5.0 overlays.
//! A regular transition may share the id "flash". Missing opt-in, partial
//! patches and other cards are intentionally left alone.
use crate::{number, Params};
use serde_json::{json, Value};

fn bounded(p: &Params, key: &str, lo: i32, hi: i32) -> Result<Option<i32>, String> {
    let Some(v) = p.get(key) else {
        return Ok(None);
    };
    let x = number(v, key)?;
    if x.fract() != 0. || x < f64::from(lo) || x > f64::from(hi) {
        return Err(format!("叠加参数 {key} 需要 {lo}–{hi} 之间的整数。"));
    }
    Ok(Some(x as i32))
}

fn fractions(seed: u32, count: u32) -> Vec<[f64; 2]> {
    let mut state = seed;
    let mut rnd = || {
        state = state.wrapping_add(0x9e37_79b9);
        let mut z = state;
        z = (z ^ (z >> 16)).wrapping_mul(0x85eb_ca6b);
        z = (z ^ (z >> 13)).wrapping_mul(0xc2b2_ae35);
        f64::from(z ^ (z >> 16)) / 4_294_967_296.
    };
    let mut out = Vec::new();
    let mut y = 0.0;
    let n = f64::from(count);
    // The host drops strips whose final size is <= 1 pixel before imposing
    // the count limit. Keep extras here for tiny compositions.
    while y < 1. {
        let h = (0.35 + 1.1 * rnd()) / n;
        let gap = (0.2 + 0.9 * rnd()) / n;
        out.push([y, (y + h).min(1.)]);
        y += h + gap;
    }
    out
}

pub(super) fn plan(id: &str, input: &Value) -> Result<Value, String> {
    let mut p = input.as_object().ok_or("需要参数对象。")?.clone();
    p.remove("_doveOverlay50");
    let Some(intensity) = bounded(&p, "intensity50", 0, 200)? else {
        return Ok(Value::Object(p));
    };
    let i = f64::from(intensity) / 100.;
    let mut data = json!({"version":1,"kind":id,"intensity":intensity});
    data["gain"] = match id {
        "flash" => {
            data["lift"] = json!(0.12 * i);
            json!(3. * i)
        }
        "leak" => {
            let Some(angle) = bounded(&p, "angle50", -180, 180)? else {
                return Ok(Value::Object(p));
            };
            let r = f64::from(angle).to_radians();
            data["direction"] = json!([r.cos(), r.sin()]);
            json!(100. * i)
        }
        "glow" => json!(0.85 * i),
        "slices" => {
            let (Some(count), Some(seed)) = (
                bounded(&p, "count50", 2, 24)?,
                bounded(&p, "seed50", 1, 99)?,
            ) else {
                return Ok(Value::Object(p));
            };
            data["bands"] = json!(fractions(seed as u32, count as u32));
            json!(0.06 * i)
        }
        "blur" => {
            let Some(scale) = bounded(&p, "blur50", 0, 300)? else {
                return Ok(Value::Object(p));
            };
            bounded(&p, "style50", 0, 2)?;
            json!(0.025 * i * f64::from(scale) / 100.)
        }
        _ => return Ok(Value::Object(p)),
    };
    p.insert("_doveOverlay50".into(), data);
    Ok(Value::Object(p))
}

#[cfg(test)]
mod tests {
    use crate::plan;
    use serde_json::json;

    #[test]
    fn ordinary_cards_and_partial_edits_are_not_expanded() -> Result<(), String> {
        let p = json!({"master":17,"amount":55,"blur":20,"extra":[1,2]});
        for id in [
            "flash", "fx-flash", "blur", "fx-blur", "glow", "leak", "slices",
        ] {
            assert_eq!(plan(id, &p)?, p);
        }
        let partial = json!({"response50":1,"blur50":115});
        assert_eq!(plan("blur", &partial)?, partial);
        assert_eq!(plan("fx-blur", &partial)?, partial);
        let inactive = json!({"response50":0,"intensity50":155,"blur50":250,"amount":42});
        assert_eq!(plan("fx-blur", &inactive)?, inactive);
        Ok(())
    }

    #[test]
    fn extended_peak_gains_and_limits() -> Result<(), String> {
        for (id, full) in [
            ("fx-flash", 6.),
            ("fx-leak", 200.),
            ("fx-glow", 1.7),
            ("fx-slices", 0.12),
            ("fx-blur", 0.15),
        ] {
            for level in [0, 17, 55, 73, 100, 115, 150, 173, 200] {
                let input = json!({"response50":1,"intensity50":level,"blur50":300,"angle50":-20,"seed50":7,"count50":9,"amount":23,"user":"keep"});
                let result = plan(id, &input)?;
                let peak = result["_doveOverlay50"]["gain"].as_f64().ok_or("gain")?;
                assert!((peak - full * f64::from(level) / 200.).abs() < 1e-12);
                assert_eq!(result["amount"], 23);
                assert_eq!(result["user"], "keep");
            }
        }
        for bad in [json!(-1), json!(201), json!(99.5), json!("99"), json!(null)] {
            assert!(plan("glow", &json!({"response50":1,"intensity50":bad})).is_err());
        }
        assert!(plan(
            "blur",
            &json!({"response50":1,"intensity50":100,"blur50":301})
        )
        .is_err());
        Ok(())
    }

    #[test]
    fn slices_have_ordered_deterministic_ranges() -> Result<(), String> {
        for count in 2..=24 {
            for seed in 1..=99 {
                let list = super::fractions(seed, count);
                assert!(list.iter().all(|[a, b]| *a >= 0. && *b > *a && *b <= 1.));
                assert!(list.windows(2).all(|l| l[0][1] < l[1][0]));
                assert_eq!(list, super::fractions(seed, count));
                assert_ne!(list, super::fractions(seed + 1, count));
            }
        }
        Ok(())
    }
}
