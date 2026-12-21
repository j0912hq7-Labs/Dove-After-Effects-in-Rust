//! Cache pressure policy. Input is in KiB. Measurements expire quickly,
//! and a purge decision must still pass the foreground panel and AE job guards.
use serde_json::{Value, json};
const GIB: u64 = 1 << 20;
const MAX_AGE_MS: u64 = 4_000;
const COOL_MS: u64 = 45_000;

pub fn decide(q: &Value) -> Result<Value, String> {
    let required = |key: &str| q[key].as_u64().ok_or_else(|| format!("invalid {key}"));
    let now = required("now")?;
    let measured = required("measured")?;
    let total = required("totalKB")?;
    let free = required("freeKB")?;
    let last = required("lastPurge")?;
    if total == 0 || free > total || measured > now || last > now {
        return Err("invalid memory snapshot".into());
    }
    let why = if free < 3 * GIB / 2 {
        "critical"
    } else if free < 3 * GIB || free.saturating_mul(10) < total {
        "low"
    } else {
        "ok"
    };
    if q["mode"] != "auto"
        || q["busy"] != false
        || now - measured > MAX_AGE_MS
        || why == "ok"
        || (last > 0 && now - last < COOL_MS)
    {
        return Ok(Value::Null);
    }
    Ok(json!({"target":"image","why":why,"freeGB": ((free as f64)*10.0/(GIB as f64)).round()/10.0}))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pressure_never_authorizes_undo_or_disk() -> Result<(), String> {
        let mut q = json!({"mode":"auto","busy":false,"now":100_000,"measured":99_000,"lastPurge":0,"totalKB":64*GIB,"freeKB":GIB});
        for (kb, why) in [
            (0, "critical"),
            (3 * GIB / 2 - 1, "critical"),
            (3 * GIB / 2, "low"),
            (6 * GIB, "low"),
            (7 * GIB, "ok"),
        ] {
            q["freeKB"] = json!(kb);
            let r = decide(&q)?;
            if why == "ok" {
                assert!(r.is_null());
                continue;
            }
            assert_eq!(r["why"], why);
            assert_eq!(r["target"], "image");
        }
        q["freeKB"] = json!(1);
        for (field, v) in [
            ("mode", json!("all")),
            ("busy", json!(true)),
            ("busy", Value::Null),
            ("measured", json!(95_999)),
            ("lastPurge", json!(55_001)),
        ] {
            let mut z = q.clone();
            z[field] = v;
            assert!(decide(&z)?.is_null());
        }
        for (field, v) in [
            ("totalKB", 0),
            ("freeKB", 65 * GIB),
            ("measured", 100_001),
            ("lastPurge", 100_001),
        ] {
            let mut z = q.clone();
            z[field] = json!(v);
            assert!(decide(&z).is_err());
        }
        Ok(())
    }
}
