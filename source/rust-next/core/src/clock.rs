//! AE owns seconds, trimmed layer objects, and the valueAtTime curve.
//! Frame coordinates here are always relative to composition zero.
use dove_shot_clock::{Recipe, Trims};
use serde_json::{Value, json};

pub fn number(q: &Value, name: &str) -> Result<f64, String> {
    q[name]
        .as_f64()
        .filter(|x| x.is_finite())
        .ok_or_else(|| format!("invalid number: {name}"))
}

pub fn frame(x: f64) -> Result<i64, String> {
    // Match Math.round, including negative offsets. Never round source times.
    if !x.is_finite() || x.abs() > 2_147_483_647.0 {
        return Err("invalid frame time".into());
    }
    let f = x.floor();
    Ok((if x - f >= 0.5 { f + 1.0 } else { f }) as i64)
}

pub fn sample(q: &Value) -> Result<Value, String> {
    let r = match q["mode"].as_str().unwrap_or("squared") {
        "squared" => Recipe::Squared,
        "linear" => Recipe::Linear,
        "full" => Recipe::Full,
        _ => return Err("unknown clock".into()),
    };
    let t = Trims::new(
        number(q, "start")?,
        number(q, "cut")?,
        number(q, "end")?,
        number(q, "dt")?,
    )
    .map_err(|e| format!("{e:?}"))?;
    let s = t
        .sample(
            number(q, "time")?,
            number(q, "current")?,
            number(q, "peak")?,
            r,
        )
        .map_err(|e| format!("{e:?}"))?;
    Ok(json!([
        s.left_seconds,
        s.right_seconds,
        s.geometry_gain,
        s.matte_gain
    ]))
}

pub fn window(q: &Value) -> Result<Value, String> {
    let dt = number(q, "dt")?;
    if dt <= 0.0 {
        return Err("invalid frame step".into());
    }
    let time = number(q, "time")?;
    let head = frame(time / dt)?;
    let target = match q.get("beat").and_then(Value::as_f64) {
        Some(b) => {
            frame(b / dt)?
                + q["offset"]
                    .as_i64()
                    .filter(|x| (-2400..=2400).contains(x))
                    .unwrap_or(0)
        }
        None => head,
    };
    let length = match q.get("frames") {
        Some(n) if !n.is_null() => n
            .as_i64()
            .filter(|n| (4..=120).contains(n))
            .ok_or("手动长度需要 4–120 个整帧，未改动剪辑。")?,
        _ => frame(0.7 / dt * q["tempo"].as_f64().unwrap_or(1.0))?.clamp(8, 48),
    };
    let peak = q["peak"].as_f64().unwrap_or(50.0);
    if !(0.0..=100.0).contains(&peak) {
        return Err("invalid peak".into());
    }
    let pre = frame((length - 1) as f64 * peak / 100.0)?.clamp(1, length - 2);
    let start = target - pre;
    let end = start + length - 1;
    let cut = q["cut"].as_f64().map(|s| frame(s / dt)).transpose()?;
    let first = q["first"].as_i64().unwrap_or(0).clamp(0, 2_147_483_647);
    let last = q["last"]
        .as_i64()
        .unwrap_or(2_147_483_647)
        .clamp(0, 2_147_483_647);
    let missing_a = (first - start).max(0);
    let missing_b = (end - last).max(0);
    // A new live layer excludes both neutral ends. Move only the bounds,
    // never the confirmed hit. Diagnostic requests and existing recipes
    // may still inspect the unconstrained window and nominal shortages.
    let (start, end) = if q["fitInterior"] == true {
        let room = last.saturating_sub(first).saturating_add(1).max(0);
        if length > room {
            return Err(format!(
                "效果要 {length} 帧，合成只有 {room} 帧。请缩短效果或延长合成。"
            ));
        }
        if target <= first {
            let n = (first + 1).saturating_sub(target);
            return Err(format!(
                "峰值前缺 {n} 帧。请把指针向后移到相对第 {} 帧，或在前面补足画面。",
                first + 1
            ));
        }
        if target >= last {
            let n = target - last + 1;
            return Err(format!(
                "峰值后缺 {n} 帧。请把指针向前移到相对第 {} 帧，或在后面补足画面。",
                last - 1
            ));
        }
        let left = start.clamp(first, last - length + 1);
        (left, left + length - 1)
    } else {
        (start, end)
    };
    let conflict = q["pair"] == true && cut.is_some_and(|f| f <= start || f >= end);
    Ok(
        json!({"head":head,"target":target,"cut":cut,"frames":length,"first":start,"last":end,
      "missingBefore":missing_a,"missingAfter":missing_b,"conflict":conflict,"dt":dt,
      "seconds":target as f64*dt,"errorSeconds":time-head as f64*dt}),
    )
}

pub fn grid(q: &Value) -> Result<Value, String> {
    use dove_preview_size::{Request, choose};
    let u = |key: &str| {
        q[key]
            .as_u64()
            .and_then(|x| u32::try_from(x).ok())
            .ok_or_else(|| format!("invalid dimension {key}"))
    };
    let req = Request {
        source: [u("width")?, u("height")?],
        minimum: [u("minWidth")?, u("minHeight")?],
        bytes_per_pixel: u("bpp")?,
        budget: q["budget"].as_u64().ok_or("invalid budget")?,
    };
    let g = choose(req, &[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 16, 18, 20])
        .map_err(|e| format!("{e:?}"))?;
    Ok(json!({"width":g.size[0],"height":g.size[1],"factor":g.factor,"bytes":g.bytes}))
}

#[cfg(test)]
mod bounds {
    use super::*;
    #[test]
    fn neutral_endpoints_are_not_candidates_for_the_hit() -> Result<(), String> {
        for fps in [
            24000.0 / 1001.0,
            24.0,
            25.0,
            29.97,
            30.0,
            50.0,
            60000.0 / 1001.0,
            60.0,
        ] {
            for len in [4, 5, 8, 12, 17, 18, 120] {
                for f in [0, 1, 2, 31, 128, 232, 237, 238, 239] {
                    let q = json!({"dt":1.0/fps,"time":f as f64/fps,"fitInterior":true,"frames":len,"last":239});
                    let w = window(&q);
                    if f == 0 || f == 239 {
                        let message = w.err().ok_or("endpoint accepted")?;
                        assert!(message.contains(if f == 0 {
                            "前缺 1 帧"
                        } else {
                            "后缺 1 帧"
                        }));
                        continue;
                    }
                    let r = w?;
                    let lo = r["first"].as_i64().ok_or("missing start")?;
                    let hi = r["last"].as_i64().ok_or("missing end")?;
                    assert_eq!(r["target"], f);
                    assert!(0 <= lo && lo < f && f < hi && hi <= 239);
                    assert_eq!(hi - lo + 1, len);
                }
            }
        }
        Ok(())
    }
    #[test]
    fn do_not_trim_a_manual_request_or_lose_diagnostic_overhang() -> Result<(), String> {
        let mut q = json!({"dt":1.0,"time":7.0,"frames":12,"last":7,"fitInterior":true});
        assert!(window(&q).is_err());
        q["fitInterior"] = json!(false);
        let w = window(&q)?;
        assert_eq!(w["target"], 7);
        assert_eq!(w["missingAfter"], 5);
        assert_eq!(w["last"], 12);
        Ok(())
    }
}
