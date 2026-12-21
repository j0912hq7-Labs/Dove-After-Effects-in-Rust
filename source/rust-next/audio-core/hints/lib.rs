//! Inference only. Optional labels for real main onsets. No synthesis,
//! sorting, filtering, adjustment to a sample or timing decision.
mod model;
use std::cell::RefCell;
const F: usize = 32;
type Row = [f64; F];
const P: usize = F * 3 + 1;
const N: usize = 7;
const MAX: usize = 192;
#[derive(Debug, Clone, Copy, Default)]
struct Candidate {
    time: f64,
    confidence: f64,
    strength: f64,
    attack: f64,
    decay: f64,
    pair: f64,
}
fn ratio(n: f64, d: f64) -> f64 {
    ((n + 1e-9) / (d + 1e-9)).ln().clamp(-4., 4.)
}
fn closest(t: f64, x: &[Candidate]) -> usize {
    let i = x.partition_point(|c| c.time < t);
    if i == 0 {
        0
    } else if i == x.len() || t - x[i - 1].time <= x[i].time - t {
        i - 1
    } else {
        i
    }
}
fn middle(mut x: Vec<f64>) -> f64 {
    x.sort_by(f64::total_cmp);
    x[x.len() / 2]
}
fn rank(x: &[f64], v: f64) -> f64 {
    x.partition_point(|a| *a < v) as f64 / x.len().max(1) as f64
}
// Measured-envelope descriptors only. No beat labels, names, absolute
// source offsets or track identities can enter this path.
fn describe(events: &[Candidate], meter: &[[f64; 3]], step: f64) -> Vec<Row> {
    if events.is_empty() {
        return vec![];
    }
    let n = events.len();
    let mut out = vec![[0.; F]; n];
    let mut amplitude = [0.; MAX];
    let sorted: [Vec<f64>; 3] = std::array::from_fn(|j| {
        let mut vals = meter.iter().map(|a| a[j]).collect::<Vec<_>>();
        vals.sort_by(f64::total_cmp);
        vals
    });
    let global: [f64; 3] = std::array::from_fn(|j| sorted[j][sorted[j].len() * 3 / 4]);
    let mut strengths = Vec::new();
    for e in events {
        strengths.push(e.strength);
    }
    let median = middle(strengths);
    for (i, c) in events.iter().enumerate() {
        let k = ((c.time / step) as usize).min(meter.len() - 1);
        let start = k.saturating_sub(1);
        let end = (k + 5).min(meter.len());
        let mut peak = [0f64; 3];
        let mut prior = [0f64; 3];
        let mut avg = [0f64; 3];
        let a = k.saturating_sub(9);
        for z in &meter[a..start] {
            for j in 0..3 {
                prior[j] += z[j] / (start - a) as f64;
            }
        }
        for z in &meter[start..end] {
            for j in 0..3 {
                peak[j] = peak[j].max(z[j]);
                avg[j] += z[j] / (end - start) as f64;
            }
        }
        let prev = if i > 0 {
            c.time - events[i - 1].time
        } else {
            0.2
        };
        let next = if i + 1 < n {
            events[i + 1].time - c.time
        } else {
            0.2
        };
        let mut neighbors = 0.;
        let mut stronger = 0.;
        for t in events {
            if (t.time - c.time).abs() <= 0.24 {
                neighbors += 1.;
                if t.strength > c.strength {
                    stronger += 1.;
                }
            }
        }
        let row = &mut out[i];
        row[0] = c.confidence;
        row[1] = c.strength;
        row[2] = c.attack;
        row[3] = c.decay;
        row[4] = prev.min(0.6);
        row[5] = next.min(0.6);
        row[6] = c.pair;
        row[7] = stronger / neighbors;
        row[8] = neighbors;
        row[9] = ratio(c.strength, median);
        for j in 0..3 {
            row[10 + j] = ratio(peak[j], prior[j]);
            row[13 + j] = rank(&sorted[j], peak[j]);
            row[16 + j] = ratio(peak[j], global[j]);
            row[19 + j] = ratio(peak[j], avg[j]);
        }
        row[22] = row[18] - row[16]; // bass relative to in-window level
        row[23] = row[10] * row[12];
        amplitude[i] =
            (0.05 + 0.32 * row[13] + 0.22 * row[14] + 0.28 * row[15] + 0.13 * c.strength)
                .clamp(0., 1.);
    }
    // Test a small set of periods against real observed transients.
    // Optimize the pulse phase jointly across multiple observed events.
    // Missing neighbors reduce support. They never create a candidate.
    let mut best = -1.;
    for step_idx in 56..=166 {
        let period = step_idx as f64 * 0.005;
        let width = (period * 0.043).clamp(0.014, 0.029);
        let mut quality = 0.;
        let mut den = 0.;
        let mut near = [0.; MAX];
        let mut full = [0.; MAX];
        let mut balance = [0.; MAX];
        let mut min_conf = [0.; MAX];
        let mut repeat = [0.; MAX];
        for (i, c) in events.iter().enumerate() {
            let mut support = [0.; 2];
            let mut weight = 0.;
            let mut count = 0f64;
            for j in 1..=5 {
                let lag = period * j as f64;
                let w = 1. / (1. + 0.25 * (j as f64 - 1.));
                for (side, p) in [c.time - lag, c.time + lag].iter().copied().enumerate() {
                    if p < 0. || p > meter.len() as f64 * step {
                        continue;
                    }
                    count += 1.;
                    let index = closest(p, events);
                    let err = (events[index].time - p).abs();
                    let lim = width * (1. + 0.09 * (j - 1) as f64);
                    let k = 1. / (1. + (err / lim).powi(2));
                    let sim = (1. - (events[index].strength - c.strength).abs()).max(0.);
                    let acc = k * (0.25 + 0.55 * amplitude[index] + 0.2 * sim);
                    support[side] += w * acc;
                    if j == 1 {
                        near[i] += 0.5 * acc;
                    }
                    repeat[i] += w * k * sim;
                    min_conf[i] += w * k;
                    weight += w;
                }
            }
            let norm = weight.max(2.);
            full[i] = (support[0] + support[1]) / norm;
            balance[i] = support[0].min(support[1]) / norm;
            min_conf[i] /= norm;
            repeat[i] /= norm;
            let sample_weight = amplitude[i].powi(2) * count.min(6.) / 6.;
            quality += sample_weight * full[i].powi(2);
            den += sample_weight;
            out[i][24] = out[i][24].max(full[i]);
            out[i][25] = out[i][25].max(balance[i]);
        }
        quality /= den.max(0.01);
        if quality > best {
            best = quality;
            for i in 0..n {
                out[i][26] = full[i];
                out[i][27] = balance[i];
                out[i][28] = near[i];
                out[i][29] = min_conf[i];
                out[i][30] = repeat[i];
                out[i][31] = full[i] * amplitude[i];
            }
        }
    }
    out
}
fn sigmoid(x: f64) -> f64 {
    1. / (1. + (-x.clamp(-30., 30.)).exp())
}
fn predict(row: &[f64], p: &[f64]) -> f64 {
    let mut y = p[3 * F];
    for j in 0..F {
        y += ((row[j] - p[j]) * p[F + j]).clamp(-4., 4.) * p[2 * F + j];
    }
    sigmoid(y)
}
// Packed main onsets are [seconds from first sample, confidence, strength,
// attack, decay, pair, composition frame]. Meter rows are [rms, flux, bass].
// Only the low two bits are returned. The model score is not a probability
// for the user and is deliberately kept inside this inference module.
const HIGH: f64 = 0.50;
const PULSE: u8 = 1;
const CLOSE: u8 = 2;
const MAX_METER: usize = 1000;
const CAPACITY: usize = MAX * N + MAX_METER * 3;
fn classify(packed: &mut [f64], n: usize, m: usize, step: f64, head: i32, pick: i32) -> i32 {
    if n == 0
        || n > MAX
        || m == 0
        || m > MAX_METER
        || packed.len() != n * N + m * 3
        || !(0.005..=0.02).contains(&step)
        || pick < -1
        || pick >= n as i32
        || head.abs_diff(0) > 100_000_000
        || packed.iter().any(|z| !z.is_finite())
    {
        return -1;
    }
    let (input, meters) = packed.split_at(n * N);
    let mut events = Vec::with_capacity(n);
    let mut last = -1.;
    for r in input.chunks_exact(N) {
        if r[0] <= last
            || r[0] < 0.
            || r[0] > m as f64 * step + 0.001
            || !(0.0..=1.0).contains(&r[1])
            || !(0.0..=1.0).contains(&r[2])
            || !(0.0..=2.0).contains(&r[3])
            || !(0.0..=2.0).contains(&r[4])
            || !(r[5] == 0. || r[5] == 1.)
            || r[6].fract() != 0.
            || r[6].abs() > 100_000_000.
        {
            return -2;
        }
        last = r[0];
        events.push(Candidate {
            time: r[0],
            confidence: r[1],
            strength: r[2],
            attack: r[3],
            decay: r[4],
            pair: r[5],
        });
    }
    if meters.iter().any(|z| *z < 0. || *z > 1e15) {
        return -3;
    }
    let near = pick >= 0
        && input[pick as usize * N + 1] >= 0.6
        && (input[pick as usize * N + 6] - head as f64).abs() >= 3.;
    let rows = describe(&events, meters.as_chunks::<3>().0, step);
    let mut answer = [0u8; MAX];
    for (i, r) in rows.iter().enumerate() {
        let score = predict(r, &model::COEFFICIENTS);
        if !score.is_finite() {
            return -4;
        }
        let c = events[i].confidence;
        if c >= 0.60 && score >= HIGH {
            answer[i] = PULSE;
        }
        if near && (0.5..0.6).contains(&c) && input[i * N + 6] == head as f64 {
            answer[i] = CLOSE;
        }
    }
    for (a, v) in packed.iter_mut().take(n).zip(answer) {
        *a = f64::from(v);
    }
    n as i32
}
thread_local! {
    static TABLE:RefCell<Vec<f64>>=const{RefCell::new(Vec::new())};
}
#[no_mangle]
pub extern "C" fn hints_abi() -> u32 {
    10001
}
#[no_mangle]
pub extern "C" fn hints_reserve(len: usize) -> usize {
    if len == 0 || len > CAPACITY {
        return 0;
    }
    TABLE.with(|s| {
        let mut v = s.borrow_mut();
        v.resize(len, 0.);
        v.as_mut_ptr() as usize
    })
}
#[no_mangle]
pub extern "C" fn hints(n: usize, m: usize, step: f64, head: i32, pick: i32) -> i32 {
    TABLE.with(|s| classify(&mut s.borrow_mut(), n, m, step, head, pick))
}
#[no_mangle]
pub extern "C" fn hints_clear() {
    TABLE.with(|s| {
        let mut v = s.borrow_mut();
        v.fill(0.);
        v.clear();
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn trial(conf: f64, chosen: i32, head: i32) -> Vec<f64> {
        let mut b = vec![
            1., conf, 0.5, 0.02, 0.12, 1., 30., 1.15, 0.8, 0.52, 0.02, 0.1, 0., 35.,
        ];
        b.resize(2 * N + 200 * 3, 0.1);
        assert_eq!(classify(&mut b, 2, 200, 0.01, head, chosen), 2);
        b
    }
    #[test]
    fn same_frame_weak_is_a_hint() {
        assert_eq!(trial(0.595, 1, 30)[0], 2.);
    }
    #[test]
    fn no_pick_no_warning() {
        assert_eq!(trial(0.595, -1, 30)[0], 0.);
    }
    #[test]
    fn nearby_is_distinct() {
        assert_eq!(trial(0.595, 1, 31)[0], 0.);
    }
    #[test]
    fn do_not_promote_weak() {
        assert_eq!(trial(0.49, 1, 30)[0], 0.);
        assert_ne!(trial(0.60, 1, 30)[0], 2.);
    }
    #[test]
    fn reject_nonfinite_and_invalid_buffers() {
        assert_eq!(hints_reserve(CAPACITY + 1), 0);
        assert_eq!(hints(1, 200, 0.01, 0, -1), -1);
        let mut v = [f64::NAN; N + 3];
        assert_eq!(classify(&mut v, 1, 1, 0.01, 0, -1), -1);
        let mut v = [0.; N + 3];
        assert_eq!(classify(&mut v, 1, 1, 0.01, 0, 1), -1);
    }
    #[test]
    fn buffer_unused_after_release() {
        assert_ne!(hints_reserve(N + 3), 0);
        hints_clear();
        assert_eq!(hints(1, 1, 0.01, 0, -1), -1);
    }
    #[test]
    fn inference_is_deterministic() {
        let a = trial(0.97, 0, 30);
        let b = trial(0.97, 0, 30);
        assert_eq!(a, b);
    }
}
