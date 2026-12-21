//! Bound AE thumbnail work independently of the full-resolution output.
//! Produce in priority order. A constrained request still gives the peak first.
use crate::clock::{grid, window};
use serde_json::{Value, json};
pub fn plan(q: &Value) -> Result<Value, String> {
    let w = window(q)?;
    let dim = |key: &str| {
        q[key]
            .as_u64()
            .filter(|n| (1..=30000).contains(n))
            .ok_or("invalid view dimensions")
    };
    let width = dim("width")?;
    let height = dim("height")?;
    let x = dim("factorX")?;
    let y = dim("factorY")?;
    if x > 99 || y > 99 {
        return Err("invalid host resolution".into());
    }
    let pixels = width.div_ceil(x) * height.div_ceil(y);
    let bpp = match q["bpc"].as_u64() {
        Some(8) => 4,
        Some(16) => 8,
        Some(32) => 16,
        _ => return Err("invalid bit depth".into()),
    };
    let bytes = pixels * bpp;
    let view=grid(&json!({"width":width,"height":height,"minWidth":width.div_ceil(18),"minHeight":height.div_ceil(18),"bpp":bpp,"budget":32*1024*1024})).ok();
    // Hold a small burst. Large native views never request a second 4K frame automatically.
    let limit = if bytes > 96 * 1024 * 1024 {
        0
    } else {
        (12 * 1024 * 1024 / bytes).clamp(1, 24) as usize
    };
    let target = w["target"].as_i64().ok_or("missing target")?;
    let cap = q["last"]
        .as_i64()
        .filter(|v| *v >= 0)
        .ok_or("missing frame count")?;
    let mut order: Vec<i64> = (w["first"].as_i64().ok_or("missing window")?.max(0)
        ..=w["last"].as_i64().ok_or("missing window")?.min(cap))
        .collect();
    order.sort_by_key(|f| (f.abs_diff(target), *f));
    order.truncate(limit);
    Ok(
        json!({"frames":order,"target":target,"memory":bytes*order.len() as u64,"grid":view,
           "exact":width%x==0 && height%y==0 && x==y,"factor":[x,y]}),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    fn request() -> Value {
        json!({"time":61./29.97,"dt":1./29.97,"frames":12,"last":1015,"width":2160,"height":3840,"factorX":18,"factorY":18,"bpc":8})
    }
    #[test]
    fn no_rounding_or_wrap() -> Result<(), String> {
        let mut q = request();
        let r = plan(&q)?;
        assert_eq!(r["frames"][0], 61);
        assert_eq!(r["frames"].as_array().map(Vec::len), Some(12));
        assert_eq!(
            (r["grid"]["width"].as_u64(), r["grid"]["height"].as_u64()),
            (Some(135), Some(240))
        );
        assert_eq!(r["exact"], false);
        q["factorX"] = 1.into();
        q["factorY"] = 1.into();
        assert_eq!(plan(&q)?["frames"], json!([61]));
        q["bpc"] = 32.into();
        assert_eq!(plan(&q)?["frames"], json!([]));
        q["factorX"] = 0.into();
        assert!(plan(&q).is_err());
        Ok(())
    }
    #[test]
    fn clip_without_moving_the_target() -> Result<(), String> {
        let mut q = request();
        q["time"] = 0.into();
        assert_eq!(plan(&q)?["frames"], json!([0, 1, 2, 3, 4, 5]));
        q["frames"] = 3.into();
        assert!(plan(&q).is_err());
        Ok(())
    }
}
