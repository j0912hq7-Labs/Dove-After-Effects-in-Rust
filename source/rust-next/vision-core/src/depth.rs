//! Scale model-relative inverse depth using the R26 min/max convention.
//! The raw result is immutable and reusable; the recurrence has to advance
//! for *every* timeline position, even when a frame is repeated.
#![forbid(unsafe_code)]
use super::{Fault, Result};

pub(crate) fn upsample(map: &[f32], edge: usize, w: usize, h: usize) -> Result<Vec<f32>> {
    if edge == 0 || edge > 2048 || map.len() != edge * edge {
        return Err(Fault::Length);
    }
    let mut low = f64::INFINITY;
    let mut high = f64::NEG_INFINITY;
    for &v in map {
        if !v.is_finite() {
            return Err(Fault::Numeric);
        }
        low = low.min(f64::from(v));
        high = high.max(f64::from(v));
    }
    let gain = if high - low > 1e-6 {
        1. / (high - low)
    } else {
        1.
    };
    let axis = |index: usize, len: usize| {
        let p = (index as f64 + 0.5) * edge as f64 / len as f64 - 0.5;
        let left = p.max(0.).floor() as usize;
        (left, (left + 1).min(edge - 1), p - left as f64)
    };
    let mut out = Vec::with_capacity(w * h);
    for y in 0..h {
        let (y0, y1, v) = axis(y, h);
        for x in 0..w {
            let (x0, x1, u) = axis(x, w);
            let mix = |j: usize| {
                f64::from(map[j * edge + x0]) * (1. - u) + f64::from(map[j * edge + x1]) * u
            };
            let z = ((mix(y0) * (1. - v) + mix(y1) * v - low) * gain) as f32;
            out.push(z);
        }
    }
    Ok(out)
}

pub(crate) fn apply(frames: &[f32], n: usize) -> Result<Vec<u8>> {
    if frames.len() != n && frames.len() != n * 2 {
        return Err(Fault::Length);
    }
    let (current, prev) = frames.split_at(n);
    let mut buf = Vec::with_capacity(6 * n);
    buf.resize(n * 4, 0);
    for (i, &raw) in current.iter().enumerate() {
        let z = if prev.is_empty() {
            raw
        } else {
            (0.6 * f64::from(raw) + 0.4 * f64::from(prev[i])) as f32
        };
        if !z.is_finite() {
            return Err(Fault::Numeric);
        }
        buf[i * 4..i * 4 + 4].copy_from_slice(&z.to_le_bytes());
        let sample = (f64::from(z).clamp(0., 1.) * 65535.).round() as u16;
        buf.extend_from_slice(&sample.to_le_bytes());
    }
    Ok(buf)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn inverse_depth_and_hold() -> Result<()> {
        assert_eq!(upsample(&[2., 6., 0., 10.], 2, 2, 2)?, [0.2, 0.6, 0., 1.]);
        assert_eq!(upsample(&[1.; 4], 2, 7, 3)?, vec![0.; 21]);
        assert_eq!(apply(&[1., 0.], 1)?[0..4], 0.6_f32.to_le_bytes());
        assert_eq!(apply(&[f32::NAN], 1), Err(Fault::Numeric));
        Ok(())
    }
}
