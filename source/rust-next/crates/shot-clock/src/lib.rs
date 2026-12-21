//! Times are seconds relative to the comp. The host owns source remapping, frame
//! duration, layer trims and display-start offsets. This module plans the instant
//! on each source *layer*, before its own time remap is sampled.
#![forbid(unsafe_code)]

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Recipe {
    /// Follow the complete two-sided warp. Used for the older side copies.
    Full,
    /// One clock per side. Displacement follows current strength.
    Linear,
    /// Reduce displacement at a low peak. Full-peak gestures are unchanged.
    Fine,
    /// A second experimental curve used only for A/B measurements.
    Squared,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClockError {
    NonFinite,
    InvalidTrims,
    InvalidFrameStep,
    InvalidSource,
}

#[derive(Debug, Clone, Copy)]
pub struct Trims {
    start: f64,
    left_end: f64,
    cut: f64,
    end: f64,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Sample {
    pub left_seconds: f64,
    pub right_seconds: f64,
    pub geometry_gain: f64,
    pub matte_gain: f64,
}

impl Trims {
    /// `end` is the last usable sampling time of the right shot.
    pub fn new(start: f64, cut: f64, end: f64, dt: f64) -> Result<Self, ClockError> {
        if ![start, cut, end, dt].iter().all(|x| x.is_finite()) {
            return Err(ClockError::NonFinite);
        }
        if dt <= 0.0 {
            return Err(ClockError::InvalidFrameStep);
        }
        // Frame n-1 supplied by AE can differ from (n * dt) - dt by an ULP.
        // A one-frame handle has exactly one valid sample. Keep its known
        // first timestamp. Neither short trims nor intentional subframes
        // should be rounded to the surrounding frame grid.
        let same_boundary = |a: f64, b: f64| {
            let scale = a.abs().max(b.abs()).max(cut.abs()).max(dt);
            let tolerance = (4.0 * f64::EPSILON * scale).min(dt * 1e-7);
            (a - b).abs() <= tolerance
        };
        let mut left_end = cut - dt;
        if same_boundary(left_end, start) {
            left_end = start;
        }
        let end = if same_boundary(end, cut) { cut } else { end };
        let span = end - start;
        if !span.is_finite() || span <= 0.0 || start > left_end || left_end >= cut || cut > end {
            return Err(ClockError::InvalidTrims);
        }
        Ok(Self {
            start,
            left_end,
            cut,
            end,
        })
    }

    /// Inputs use AE's percentage units. A manually raised local key may
    /// exceed the planned peak. The outside matte uses the stronger of the two.
    pub fn sample(
        &self,
        time: f64,
        current: f64,
        peak: f64,
        recipe: Recipe,
    ) -> Result<Sample, ClockError> {
        if ![time, current, peak].iter().all(|x| x.is_finite()) {
            return Err(ClockError::NonFinite);
        }
        let v = (current / 100.0).clamp(0.0, 1.0);
        let r = v.max((peak / 100.0).clamp(0.0, 1.0));
        let factor = match recipe {
            Recipe::Full | Recipe::Linear => 1.0,
            Recipe::Fine => r * (2.0 - r),
            Recipe::Squared => r,
        };
        let strength = if recipe == Recipe::Full {
            1.0
        } else {
            v * factor
        };
        let u = ((time - self.start) / (self.end - self.start)).clamp(0.0, 1.0);
        // A decelerates as B accelerates. At strength zero the live base is
        // hidden by the host. Even then no request goes outside either trim.
        let instant = |low: f64, high: f64, q: f64| {
            let base = time.clamp(low, high);
            let target = low + (high - low) * q;
            (base + (target - base) * strength).clamp(low, high)
        };
        Ok(Sample {
            left_seconds: instant(self.start, self.left_end, 1.0 - (1.0 - u).powi(2)),
            right_seconds: instant(self.cut, self.end, u * u),
            geometry_gain: r * factor,
            matte_gain: if current > 0.0 { r } else { 0.0 },
        })
    }
}

/// Apply only to a duplicate's evaluated time. Do not rewrite original keys
/// that equal the footage duration at a reversed cut.
pub fn bound_source(t: f64, duration: f64, step: f64) -> Result<f64, ClockError> {
    if ![t, duration, step].iter().all(|v| v.is_finite()) {
        return Err(ClockError::NonFinite);
    }
    if step <= 0.0 || duration <= 0.0 {
        return Err(ClockError::InvalidSource);
    }
    Ok(t.clamp(0.0, (duration - step).max(0.0)))
}
