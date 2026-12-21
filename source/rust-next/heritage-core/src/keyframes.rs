//! Pure progress calculations. AE alone owns the native key values, interpolation
//! and undo history. The sorted frame lattice is merged with the selected key
//! times so a half-frame key can never be rounded onto the adjacent frame.
use serde_json::{json, Value};
use std::collections::BTreeSet;

// Bound the transport result as well as the work. This keeps the grid within
// the 256 KiB worker protocol even for non-terminating NTSC frame fractions.
const BUDGET: usize = 4096;
const POINTS: usize = 128;

fn num(v: &Value) -> Result<f64, String> {
    v.as_f64()
        .filter(|x| x.is_finite())
        .ok_or_else(|| "关键帧包含无效数值。".into())
}

fn sequence(v: &Value) -> Result<&[Value], String> {
    v.as_array()
        .map(Vec::as_slice)
        .filter(|a| !a.is_empty())
        .ok_or_else(|| "未找到已选的关键帧段。".into())
}

fn channel(v: &Value) -> Result<Vec<f64>, String> {
    if v.is_number() {
        return Ok(vec![num(v)?]);
    }
    let a = sequence(v)?;
    if a.len() > 4 {
        return Err("无法读取这种关键帧数值。".into());
    }
    a.iter().map(num).collect()
}

// A native multidimensional value is projected onto the start-to-end
// displacement. Do not silently invent progress for a zero-length segment.
fn project(v: &Value) -> Result<Vec<[f64; 2]>, String> {
    let a = sequence(v)?;
    if !(2..=POINTS).contains(&a.len()) {
        return Err("原生缓动的采样点数不正确。".into());
    }
    let first = channel(&a[0])?;
    let last = channel(&a[a.len() - 1])?;
    if first.len() != last.len() {
        return Err("关键帧的维度不一致。".into());
    }
    let dir: Vec<_> = first.iter().zip(last).map(|(x, y)| y - x).collect();
    let distance = dir.iter().map(|x| x * x).sum::<f64>();
    if !distance.is_finite() || distance < 1e-20 {
        return Err("首尾数值相同，无法提取进度。请选择有变化的一段。".into());
    }
    let mut points = Vec::with_capacity(a.len());
    for (i, row) in a.iter().enumerate() {
        let v = channel(row)?;
        if v.len() != first.len() {
            return Err("关键帧的维度不一致。".into());
        }
        let y = v
            .iter()
            .zip(&first)
            .zip(&dir)
            .map(|((x, a), d)| (x - a) * d)
            .sum::<f64>()
            / distance;
        points.push([i as f64 / (a.len() - 1) as f64, y]);
    }
    Ok(points)
}

fn parse(v: &Value) -> Result<Vec<[f64; 2]>, String> {
    let a = sequence(v)?;
    if !(2..=POINTS).contains(&a.len()) {
        return Err("曲线须有 2 至 128 个点。".into());
    }
    a.iter()
        .map(|p| {
            let pair = sequence(p)?;
            if pair.len() != 2 {
                return Err("曲线点应同时给出时间和进度。".into());
            }
            Ok([num(&pair[0])?, num(&pair[1])?])
        })
        .collect()
}
fn validate(p: &[[f64; 2]]) -> Result<(), String> {
    if p.first() != Some(&[0., 0.])
        || p.last() != Some(&[1., 1.])
        || p.windows(2).any(|s| s[1][0] - s[0][0] < 1e-6)
    {
        return Err("曲线须从原点走到终点，各点时间递增。".into());
    }
    if p.iter().any(|a| !(-10.0..=10.0).contains(&a[1])) {
        return Err("曲线超出可编辑的进度范围，请缩小超调。".into());
    }
    Ok(())
}

// Identical per-segment Fritsch-Carlson limiting to the existing DoveCurve
// expression. A reversal has zero endpoint slope at its interior extrema.
fn tangents(p: &[[f64; 2]]) -> Vec<f64> {
    let d: Vec<_> = p
        .windows(2)
        .map(|s| (s[1][1] - s[0][1]) / (s[1][0] - s[0][0]))
        .collect();
    let n = p.len();
    let mut m = vec![0.; n];
    m[0] = d[0];
    m[n - 1] = d[n - 2];
    for k in 1..n - 1 {
        if d[k - 1] * d[k] > 0.0 {
            m[k] = (d[k - 1] + d[k]) / 2.;
        }
    }
    for (k, &v) in d.iter().enumerate() {
        if v == 0. {
            m[k] = 0.;
            m[k + 1] = 0.;
            continue;
        }
        let (a, b) = (m[k] / v, m[k + 1] / v);
        let mag = a * a + b * b;
        if mag > 9. {
            let t = 3. / mag.sqrt();
            m[k] = t * a * v;
            m[k + 1] = t * b * v;
        }
    }
    m
}
fn eval(p: &[[f64; 2]], m: &[f64], u: f64) -> f64 {
    if u <= 0. {
        return 0.;
    }
    if u >= 1. {
        return 1.;
    }
    let k = p.partition_point(|x| x[0] < u) - 1;
    let h = p[k + 1][0] - p[k][0];
    let t = (u - p[k][0]) / h;
    let t2 = t * t;
    let t3 = t2 * t;
    (2. * t3 - 3. * t2 + 1.) * p[k][1]
        + (t3 - 2. * t2 + t) * h * m[k]
        + (-2. * t3 + 3. * t2) * p[k + 1][1]
        + (t3 - t2) * h * m[k + 1]
}

fn grid(times: &Value, dt: f64, left: &mut usize) -> Result<Vec<f64>, String> {
    let a = sequence(times)?;
    if a.len() < 2 || a.len() > *left {
        return Err("选中相邻关键帧，或分段烘焙较长动画。".into());
    }
    let mut out = a.iter().map(num).collect::<Result<Vec<_>, _>>()?;
    let eps = dt * 1e-7;
    if out.windows(2).any(|s| s[1] - s[0] <= eps) {
        return Err("关键帧时间重叠，请重新读取。".into());
    }
    let (start, end) = (out[0], out[out.len() - 1]);
    if start.abs().max(end.abs()) / dt > i32::MAX as f64 || (end - start) / dt > *left as f64 {
        return Err("所选动画太长，请分段烘焙。".into());
    }
    let mut index = 0;
    for n in (start / dt).ceil() as i64..=(end / dt).floor() as i64 {
        let t = n as f64 * dt;
        while index < a.len() && out[index] < t - eps {
            index += 1;
        }
        if index < a.len() && (out[index] - t).abs() <= eps {
            continue;
        }
        if out.len() >= *left {
            return Err("所选动画太长，请分段烘焙。".into());
        }
        out.push(t);
    }
    out.sort_by(f64::total_cmp);
    *left -= out.len();
    Ok(out)
}

pub fn plan(q: &Value) -> Result<Value, String> {
    let op = q["action"].as_str().ok_or("缺少关键帧操作。")?;
    let mut p = if op == "copy" && q["samples"].is_array() {
        project(&q["samples"])?
    } else {
        parse(&q["curve"])?
    };
    validate(&p)?;
    match op {
        "reverse" => {
            p.reverse();
            for r in &mut p {
                r[0] = 1. - r[0];
                r[1] = 1. - r[1];
            }
            validate(&p)?;
            Ok(json!({"curve":p}))
        }
        "copy" | "clean" => Ok(json!({"curve":p})),
        "bake" => {
            let dt = num(&q["dt"])?;
            if dt <= 0. || dt > 1. {
                return Err("请先读取合成帧率。".into());
            }
            let m = tangents(&p);
            let mut left = BUDGET;
            let mut ids = BTreeSet::new();
            let mut lanes = Vec::new();
            for lane in sequence(&q["lanes"])? {
                let id = lane["id"]
                    .as_str()
                    .filter(|s| !s.is_empty() && s.len() <= 128)
                    .ok_or("关键帧属性标记无效。")?;
                if !ids.insert(id) {
                    return Err("同一属性被多次选中，请重新读取。".into());
                }
                let mut spans = Vec::new();
                let mut last = f64::NEG_INFINITY;
                for span in sequence(&lane["spans"])? {
                    let times = grid(span, dt, &mut left)?;
                    let (a, b) = (times[0], times[times.len() - 1]);
                    if a <= last {
                        return Err("同一属性的选段重叠，请重新读取。".into());
                    }
                    last = b;
                    let samples: Vec<_> = times
                        .into_iter()
                        .map(|t| [t, eval(&p, &m, (t - a) / (b - a))])
                        .collect();
                    spans.push(samples);
                }
                lanes.push(json!({"id":id,"spans":spans}));
            }
            let result = json!({"version":1,"dt":dt,"count":BUDGET-left,"lanes":lanes});
            if result.to_string().len() > 235 * 1024 {
                return Err("关键帧数据过多，请分段烘焙。".into());
            }
            Ok(result)
        }
        _ => Err("不支持的关键帧操作。".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn native_projection_and_mirror() -> Result<(), String> {
        let r = plan(&json!({"action":"copy","samples":[[0,1],[3,3],[4,1]]}))?;
        assert_eq!(r["curve"][1], json!([0.5, 0.75]));
        let q = plan(&json!({"action":"reverse","curve":r["curve"]}))?;
        assert_eq!(q["curve"][1], json!([0.5, 0.25]));
        assert!(plan(&json!({"action":"copy","samples":[5,4,5]})).is_err());
        assert!(plan(&json!({"action":"copy","samples":[1,[2,3],4]})).is_err());
        Ok(())
    }
    #[test]
    fn signed_motion_and_fractional_keys() -> Result<(), String> {
        let dt = 1001.0 / 30000.0;
        let p = json!({"action":"bake","dt":dt,"curve":[[0,0],[0.25,-0.2],[0.75,1.2],[1,1]],
            "lanes":[{"id":"x","spans":[[-1.5*dt,0.5*dt,2.5*dt],[5.*dt,7.*dt]]}]});
        let q = plan(&p)?;
        assert_eq!(q["count"], 10);
        let a = &q["lanes"][0]["spans"][0];
        assert_eq!(a[3], json!([0.5 * dt, 0.5]));
        assert!(a[1][1].as_f64().ok_or("expected f64 in fixture")? < 0.);
        assert!(a[5][1].as_f64().ok_or("expected f64 in fixture")? > 1.);
        assert_eq!(q["lanes"][0]["spans"][1][1], json!([6. * dt, 0.5]));
        Ok(())
    }
    #[test]
    fn duplicate_and_overflow_rejected() -> Result<(), String> {
        let mut q = json!({"action":"bake","dt":0.04,"curve":[[0,0],[1,1]],"lanes":[{"id":"x","spans":[[0,1],[0.5,2]]}]});
        assert!(plan(&q).is_err());
        q["lanes"][0]["spans"] = json!([[0, 2000]]);
        assert!(plan(&q).is_err());
        q["lanes"][0]["spans"] = json!([[0, 1]]);
        let row = q["lanes"][0].clone();
        q["lanes"]
            .as_array_mut()
            .ok_or("expected array in fixture")?
            .push(row);
        assert!(plan(&q).is_err());
        Ok(())
    }
}
