//! Compile the opt-in motion controls to numeric coefficients, never to code.
//! The host provides dimensions and the exact window after checking the live
//! layer. Normalized factors stay valid after moving or trimming that layer.
use serde_json::{Value, json};

const SHAKE: [&str; 2] = ["shakeLoop", "shakeIso"];
const CAMERA: [&str; 5] = ["camRev", "camLoop", "camPitch", "camYaw", "camRoll"];

fn number(p: &Value, k: &str, default: f64, min: f64, max: f64) -> Result<f64, String> {
    match p.get(k) {
        None => Ok(default),
        Some(value) => value
            .as_f64()
            .filter(|n| n.is_finite() && (min..=max).contains(n))
            .ok_or_else(|| format!("invalid motion parameter {k}")),
    }
}

fn flag(p: &Value, k: &str, default: f64, max: f64) -> Result<f64, String> {
    let n = number(p, k, default, 0.0, max)?;
    if n.fract() != 0.0 {
        return Err(format!("invalid motion choice {k}"));
    }
    Ok(n)
}

// Math.round is half towards positive infinity. Keep one decimal for angles
// and six for coefficients shared with the two expression generators.
fn quantize(x: f64, scale: f64) -> f64 {
    let y = x * scale;
    let low = y.floor();
    let rounded = if y - low < 0.5 { low } else { low + 1.0 };
    if rounded == 0.0 { 0.0 } else { rounded / scale }
}

fn shake(p: &mut Value) -> Result<(), String> {
    let periodic = flag(p, "shakeLoop", 0.0, 1.0)?;
    let only = flag(p, "shakeIso", 0.0, 3.0)?;
    if let Some(map) = p.as_object_mut() {
        map.remove("shakeMotion");
    }
    if periodic == 0.0 && only == 0.0 {
        return Ok(());
    }

    // Isolate the same coordinate in both vector spaces. Do not overwrite the
    // six source values: the editor must reveal them exactly when isolation ends.
    let strength = number(p, "shakeAmp", 100.0, 0.0, 200.0)? / 100.0;
    let pos = flag(p, "shakePos", 1.0, 1.0)? * strength / 100.0;
    let rot = flag(p, "shakeRot", 1.0, 1.0)? * strength;
    let component = |key, default, axis, gain: f64, limit: f64| {
        number(p, key, default, -limit, limit).map(|v| {
            if only == 0.0 || only == axis {
                quantize(v * gain, 1e6)
            } else {
                0.0
            }
        })
    };
    // Position is relative to width, width, -camera depth. Rotation is degrees.
    p["shakeMotion"] = json!([
        1,
        periodic,
        only,
        component("shakeX", 0.0, 1.0, pos, 50.0)?,
        component("shakeY", 10.0, 2.0, pos, 50.0)?,
        component("shakeZ", 3.0, 3.0, -pos, 50.0)?,
        component("shakeRx", 0.0, 1.0, rot, 30.0)?,
        component("shakeRy", 0.0, 2.0, rot, 30.0)?,
        component("shakeRz", 0.0, 3.0, rot, 30.0)?
    ]);
    Ok(())
}

fn camera(p: &mut Value, kind: Option<&str>) -> Result<(), String> {
    let origin = flag(p, "camRev", 0.0, 1.0)?;
    let periodic = flag(p, "camLoop", 0.0, 1.0)?;
    if periodic > 0.0 && kind.is_some_and(|name| name != "handheld") {
        return Err("only handheld movement has periodic noise".to_owned());
    }
    let mut angles = [0.0_f64; 3];
    for (k, angle) in ["camPitch", "camYaw", "camRoll"]
        .into_iter()
        .zip(&mut angles)
    {
        if p.get(k).is_some() {
            *angle = quantize(number(p, k, 0.0, -45.0, 45.0)?, 10.0);
            p[k] = json!(*angle);
        }
    }
    if let Some(map) = p.as_object_mut() {
        map.remove("camMotion");
    }
    if origin == 0.0 && periodic == 0.0 && angles == [0.0; 3] {
        return Ok(());
    }
    let gain = number(p, "amount", 50.0, 0.0, 100.0)? / 100.0;
    let hz = number(p, "freq", 1.6, 0.2, 6.0)?;
    let seed = flag(p, "seed", 1.0, 99.0)?;
    if seed < 1.0 {
        return Err("invalid motion parameter seed".to_owned());
    }
    // u' = origin + slope*u. Rotation offsets follow a half sine in u.
    // Handheld X/Y use width/height; roll is half strength at 70% frequency.
    p["camMotion"] = json!([
        1,
        origin,
        1.0 - 2.0 * origin,
        periodic,
        angles[0],
        angles[1],
        angles[2],
        quantize(0.012 * gain, 1e6),
        quantize(1.2 * gain, 1e6),
        quantize(0.6 * gain, 1e6),
        hz,
        quantize(0.7 * hz, 1e6),
        seed
    ]);
    Ok(())
}

fn requested(p: &Value, fields: &[&str], compiled: &str) -> bool {
    fields.iter().any(|k| p.get(*k).is_some()) || p.get(compiled).is_some()
}

pub(crate) fn attach(q: &Value, out: &mut Value) -> Result<(), String> {
    if let Some(p) = out.get_mut("params") {
        if requested(p, &SHAKE, "shakeMotion") {
            shake(p)?;
        }
        if requested(p, &CAMERA, "camMotion") {
            camera(p, None)?;
        }
    }
    if let Some(mv) = q.get("cameraMove")
        && requested(&mv["params"], &CAMERA, "camMotion")
    {
        let mut staged = mv.clone();
        camera(&mut staged["params"], mv["type"].as_str())?;
        out["cameraMove"] = staged;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_values_are_untouched() -> Result<(), String> {
        let mv = json!({"type":"push","params":{"roll":17}});
        let mut reply = json!({"params":{"shakeOn":1,"shakeX":4.5,"roll":6},"serial":42});
        let original = reply.clone();
        attach(&json!({"cameraMove":mv}), &mut reply)?;
        assert_eq!(reply, original);
        Ok(())
    }

    #[test]
    fn isolation_preserves_sources_and_ignores_a_stale_plan() -> Result<(), String> {
        let mut out = json!({"params":{"shakeIso":3,"shakeAmp":150,"shakeY":9,"shakeZ":-4,
             "shakeRy":7.2,"shakeRz":-2.5,"shakeMotion":[1,99]}});
        attach(&Value::Null, &mut out)?;
        assert_eq!(
            out["params"]["shakeMotion"],
            json!([1, 0.0, 3.0, 0.0, 0.0, 0.06, 0.0, 0.0, -3.75])
        );
        assert_eq!(out["params"]["shakeY"], 9);
        let prior = out.clone();
        attach(&Value::Null, &mut out)?;
        assert_eq!(out, prior);
        out["params"]["shakeIso"] = json!(0);
        attach(&Value::Null, &mut out)?;
        assert!(out["params"].get("shakeMotion").is_none());
        assert!(out["params"].get("shakeLoop").is_none());
        Ok(())
    }

    #[test]
    fn build_add_and_update_have_the_same_clock_and_camera_coefficients() -> Result<(), String> {
        let mv = json!({"type":"handheld","params":{"camRev":1,"camLoop":1,"camPitch":-4.25,
                        "camRoll":3.75,"freq":2.2,"amount":95,"seed":7,"roll":13}});
        let mut edit = json!({"params":mv["params"]});
        let mut build = json!({});
        attach(&Value::Null, &mut edit)?;
        attach(&json!({"cameraMove":mv}), &mut build)?;
        assert_eq!(build["cameraMove"]["params"], edit["params"]);
        assert_eq!(
            edit["params"]["camMotion"],
            json!([
                1, 1.0, -1.0, 1.0, -4.2, 0.0, 3.8, 0.0114, 1.14, 0.57, 2.2, 1.54, 7.0
            ])
        );
        assert_eq!(edit["params"]["roll"], 13);
        assert!(edit["params"].get("camYaw").is_none());
        Ok(())
    }

    #[test]
    fn reject_bad_input_before_issue() {
        for p in [
            json!({"shakeIso":-1}),
            json!({"shakeLoop":"1"}),
            json!({"camRev":0.5}),
            json!({"camYaw":45.1}),
            json!({"camPitch":null}),
            json!({"camLoop":1,"seed":0}),
        ] {
            assert!(attach(&Value::Null, &mut json!({"params":p})).is_err());
        }
        assert!(
            attach(
                &json!({"cameraMove":{"type":"orbit","params":{"camLoop":1}}}),
                &mut json!({})
            )
            .is_err()
        );
    }
}
