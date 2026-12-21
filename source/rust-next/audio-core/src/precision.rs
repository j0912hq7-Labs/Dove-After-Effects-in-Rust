//! Sample placement after the detector has classified events. Neither the
//! frame rate nor a beat grid is available here. An estimate never adds hits.
//!
//! A cymbal can first appear as a tiny change over a broad, loud chord. Use
//! the covariance of the local prediction error, so two microphones with
//! different gains or opposite polarities do not suppress that change.

const BLOCKS: usize = 80;
// Quantization floor of the [1,-2,1] filter for a 16-bit normalized input.
// A positive floor also handles identical and sign-inverted stereo channels.
const FLOOR: f64 = 0.5 / (32768. * 32768.);

#[derive(Clone, Copy, Default)]
struct Energy {
    ll: f64,
    rr: f64,
    lr: f64,
}
impl Energy {
    fn add(&mut self, x: Self) {
        self.ll += x.ll;
        self.rr += x.rr;
        self.lr += x.lr;
    }
    fn minus(self, x: Self) -> Self {
        Self {
            ll: self.ll - x.ll,
            rr: self.rr - x.rr,
            lr: self.lr - x.lr,
        }
    }
    fn volume(self, n: usize, stereo: bool) -> f64 {
        let k = (n as f64).recip();
        let a = self.ll * k + FLOOR;
        if !stereo {
            return a.max(FLOOR);
        }
        let b = self.rr * k + FLOOR;
        let c = self.lr * k;
        (a * b - c * c).max(FLOOR * FLOOR).sqrt()
    }
}

fn residual(channels: &[Vec<f32>], i: usize) -> Energy {
    let error = |x: &[f32]| f64::from(x[i]) - 2. * f64::from(x[i - 1]) + f64::from(x[i - 2]);
    if let [left, right] = channels {
        let l = error(left);
        let r = error(right);
        Energy {
            ll: l * l,
            rr: r * r,
            lr: l * r,
        }
    } else {
        let power = channels.iter().map(|x| error(x).powi(2)).sum::<f64>() / channels.len() as f64;
        Energy {
            ll: power,
            ..Energy::default()
        }
    }
}

// A gradual attack need not have a single large jump. Fit a constant bed,
// increasing amplitude, then a plateau in half-millisecond RMS blocks.
// The cost of each possible ramp is constant-time via prefix moments.
fn ramp(mut x: [f64; BLOCKS]) -> Option<usize> {
    let bed = x[..8].iter().sum::<f64>() / 8.;
    let mut sx = [0.; BLOCKS + 1];
    let mut si = [0.; BLOCKS + 1];
    let mut xx = 0.;
    for (i, v) in x.iter_mut().enumerate() {
        *v = (*v * *v - bed * bed).max(0.).sqrt();
        sx[i + 1] = sx[i] + *v;
        si[i + 1] = si[i] + *v * (i as f64 + 0.5);
        xx += *v * *v;
    }
    let n = BLOCKS as f64;
    let sum = sx[BLOCKS];
    let scatter = xx - sum * sum / n;
    if scatter <= FLOOR * n {
        return None;
    }
    let mut costs = [f64::INFINITY; BLOCKS];
    let mut best = f64::INFINITY;
    let mut span = 0;
    for k in 4..=BLOCKS - 10 {
        let a = sx[k] / k as f64;
        let flat = xx - 2. * a * sum + n * a * a;
        for width in [0usize, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 28] {
            let end = (k + width).min(BLOCKS);
            let count = (end - k) as f64;
            let w = width.max(1) as f64;
            let rest = (BLOCKS - end) as f64;
            let g = rest + count * count / (2. * w);
            let gg = rest + count * (4. * count * count - 1.) / (12. * w * w);
            let gx = sum - sx[end] + (si[end] - si[k] - k as f64 * (sx[end] - sx[k])) / w;
            let b = (gx - a * g) / gg;
            if b <= 0.7 * a {
                continue;
            }
            let loss = (flat - b * b * gg).max(0.);
            if loss < best {
                best = loss;
                span = width;
            }
            costs[k] = costs[k].min(loss);
        }
    }
    // A rise shorter than 1 ms is better resolved by the sample estimator.
    if span < 2 || best > 0.45 * scatter {
        return None;
    }
    // In the uncertainty interval (one log likelihood unit), take the
    // earliest supported rise rather than the loudest part of the attack.
    costs.iter().position(|&cost| cost <= best * (1. + 2. / n))
}

pub(crate) fn refine(channels: &[Vec<f32>], sr: u32, at: usize) -> usize {
    let step = ((sr as usize + 1000) / 2000).max(1);
    let radius = step * (BLOCKS / 2);
    if channels.is_empty() || at < radius + 2 || channels.iter().any(|c| c.len() < at + radius) {
        return at;
    }
    let first = at - radius;
    let stereo = channels.len() == 2;
    let size = 2 * radius;
    let mut rms = [0.; BLOCKS];
    let mut total = Energy::default();
    let mut prefix = Vec::with_capacity(size);
    for (k, v) in rms.iter_mut().enumerate() {
        let start = first + k * step;
        for i in start..start + step {
            let e = residual(channels, i);
            *v += e.ll + e.rr;
            total.add(e);
            prefix.push(total);
        }
        *v = (*v / step as f64).sqrt();
    }
    if total.ll + total.rr < FLOOR * size as f64 {
        return at;
    }
    let null = total.volume(size, stereo).ln() * size as f64;
    let mut costs = Vec::with_capacity(size);
    let mut best = f64::INFINITY;
    for i in 2 * step..size - 2 * step {
        let pre = prefix[i - 1];
        let a = pre.volume(i, stereo);
        let b = total.minus(pre).volume(size - i, stereo);
        let cost = if b > 9. * a {
            a.ln() * i as f64 + b.ln() * (size - i) as f64
        } else {
            f64::INFINITY
        };
        best = best.min(cost);
        costs.push(cost);
    }
    let gain = (null - best) / size as f64;
    if (!stereo || gain < 1.)
        && let Some(k) = ramp(rms)
    {
        return first + k * step;
    }
    if gain < 0.25 {
        return at;
    }
    match costs.iter().position(|&cost| cost <= best + 1.) {
        Some(i) => first + i + 2 * step,
        None => at,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn independent_of_mic_order_and_sign() {
        let sr = 48000;
        let at = 2501;
        let mut l = vec![0f32; 8192];
        let mut r = l.clone();
        for i in 0..l.len() {
            let tone = (0.013 * i as f32).sin() * 0.1;
            let attack = if i < at {
                0.
            } else {
                0.5 * (1.9 * (i - at) as f32).cos()
            };
            l[i] = tone + attack;
            r[i] = tone - attack;
        }
        let mut tracks = [l, r];
        for delay in [-31, 0, 1, 4, 150] {
            assert_eq!(refine(&tracks, sr, (at as isize + delay) as usize), at);
            tracks.swap(0, 1);
        }
    }
    #[test]
    fn no_move_in_silence_or_missing_context() {
        let data = [vec![0.; 5000]];
        for i in [0, 7, 1000, 2500, 4999] {
            assert_eq!(refine(&data, 48000, i), i);
        }
    }
}
