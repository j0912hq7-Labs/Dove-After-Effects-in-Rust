//! Hann-windowed FFT and per-channel spectral flux from the earlier Dove audio experiment.
use crate::simd::F4;
pub const FEATURES: usize = 5;
pub const GRID_COLS: usize = 6;
// Limit decoded PCM (all channels together) and analysis rows independently.
// A caller with a longer recording must submit smaller contiguous windows.
pub const MAX_PCM_VALUES: usize = 32 * 1024 * 1024;
pub const MAX_ROWS: usize = 2_000_000;

pub(crate) fn zeroes(rows: usize, cols: usize) -> Result<Vec<f32>, String> {
    let len = rows
        .checked_mul(cols)
        .filter(|&n| n <= MAX_PCM_VALUES)
        .ok_or("audio buffer size out of range")?;
    let mut v = Vec::new();
    v.try_reserve_exact(len)
        .map_err(|_| "audio allocation failed")?;
    v.resize(len, 0.0);
    Ok(v)
}

pub const BANDS_HZ: [(f32, f32); 4] = [
    (20.0, 60.0),
    (60.0, 250.0),
    (250.0, 4000.0),
    (4000.0, 20000.0),
];

pub struct Fft {
    n: usize,
    rev: Vec<u32>,
    tw_re: Vec<f32>,
    tw_im: Vec<f32>,
}

impl Fft {
    pub fn new(n: usize) -> Option<Self> {
        if n < 4 || !n.is_power_of_two() {
            return None;
        }
        let bits = n.trailing_zeros();
        let rev = (0..n as u32)
            .map(|i| i.reverse_bits() >> (32 - bits))
            .collect();
        let (mut tw_re, mut tw_im) = (Vec::with_capacity(n), Vec::with_capacity(n));
        let mut len = 2;
        while len <= n * 2 {
            for j in 0..len / 2 {
                let a = -2.0 * core::f64::consts::PI * j as f64 / len as f64;
                tw_re.push(a.cos() as f32);
                tw_im.push(a.sin() as f32);
            }
            len *= 2;
        }
        Some(Self {
            n,
            rev,
            tw_re,
            tw_im,
        })
    }

    // One n/2-point complex transform holds even and odd samples of a
    // single real channel. Each channel is still analyzed independently.
    fn spectrum(
        &self,
        pcm: &[f32],
        start: isize,
        win: &[f32],
        re: &mut [f32],
        im: &mut [f32],
        mag: &mut [f32],
    ) {
        let n = self.n;
        let available = usize::try_from(start)
            .ok()
            .and_then(|s| pcm.get(s..s + 2 * n));
        if let Some(full) = available {
            for (i, &j) in self.rev.iter().enumerate() {
                let p = j as usize * 2;
                re[i] = full[p] * win[p];
                im[i] = full[p + 1] * win[p + 1];
            }
        } else {
            let read = |i: usize| {
                pcm.get((start + i as isize) as usize)
                    .copied()
                    .unwrap_or(0.)
                    * win[i]
            };
            for (i, &j) in self.rev.iter().enumerate() {
                let p = j as usize * 2;
                re[i] = read(p);
                im[i] = read(p + 1);
            }
        }
        for (a, b) in re
            .as_chunks_mut::<4>()
            .0
            .iter_mut()
            .zip(im.as_chunks_mut::<4>().0)
        {
            let u = [a[0] + a[1], a[0] - a[1], a[2] + a[3], a[2] - a[3]];
            let v = [b[0] + b[1], b[0] - b[1], b[2] + b[3], b[2] - b[3]];
            *a = [u[0] + u[2], u[1] + v[3], u[0] - u[2], u[1] - v[3]];
            *b = [v[0] + v[2], v[1] - u[3], v[0] - v[2], v[1] + u[3]];
        }
        let (mut off, mut len) = (3, 8);
        while len <= n {
            let half = len / 2;
            let (wr, wi) = (&self.tw_re[off..off + half], &self.tw_im[off..off + half]);
            for s in (0..n).step_by(len) {
                {
                    let mut j = 0;
                    while j < half {
                        let (a, b) = (s + j, s + j + half);
                        let (ar, ai) = (F4::load(&re[a..]), F4::load(&im[a..]));
                        let (br, bi) = (F4::load(&re[b..]), F4::load(&im[b..]));
                        let (cr, ci) = (F4::load(&wr[j..]), F4::load(&wi[j..]));
                        let (tr, ti) = (br * cr - bi * ci, br * ci + bi * cr);
                        (ar + tr).store(&mut re[a..]);
                        (ai + ti).store(&mut im[a..]);
                        (ar - tr).store(&mut re[b..]);
                        (ai - ti).store(&mut im[b..]);
                        j += 4;
                    }
                }
            }
            off += half;
            len *= 2;
        }
        mag[0] = (re[0] + im[0]).abs();
        mag[n] = (re[0] - im[0]).abs();
        for k in 1..=n / 2 {
            let (r, i) = (re[k] + re[n - k], im[k] - im[n - k]);
            let (x, y) = (im[k] + im[n - k], re[n - k] - re[k]);
            let (c, s) = (self.tw_re[off + k], self.tw_im[off + k]);
            let (u, v) = (x * c - y * s, x * s + y * c);
            let (d, e) = (r + u, i + v);
            let (p, q) = (r - u, i - v);
            mag[k] = 0.5 * (d * d + e * e).sqrt();
            mag[n - k] = 0.5 * (p * p + q * q).sqrt();
        }
    }
}

pub fn frame_count(samples: usize, _n: usize, hop: usize) -> usize {
    if samples == 0 || hop == 0 {
        0
    } else {
        (samples / hop).saturating_add(1)
    }
}

pub fn analyze(
    pcm: &[f32],
    sr: u32,
    n: usize,
    hop: usize,
    out: &mut [f32],
    max_frames: usize,
) -> usize {
    if !(4_000..=384_000).contains(&sr) || !(64..=16384).contains(&n) || hop == 0 || hop > n {
        return 0;
    }
    let frames = frame_count(pcm.len(), n, hop)
        .min(max_frames)
        .min(out.len() / FEATURES);
    let fft = match Fft::new(n / 2) {
        Some(f) => f,
        None => return 0,
    };
    let win: Vec<f32> = (0..n)
        .map(|i| (0.5 - 0.5 * (2.0 * core::f64::consts::PI * i as f64 / n as f64).cos()) as f32)
        .collect();
    let norm = 2.0 / win.iter().sum::<f32>();
    let half = n / 2;
    let bin_hz = sr as f32 / n as f32;
    let bands: Vec<(usize, usize)> = BANDS_HZ
        .iter()
        .map(|&(lo, hi)| {
            let a = ((lo / bin_hz).ceil() as usize).clamp(1, half + 1);
            let b = ((hi / bin_hz).ceil() as usize).min(half + 1);
            (a, b.max(a))
        })
        .collect();
    let (mut re, mut im) = (vec![0.0f32; half], vec![0.0f32; half]);
    let (mut mag, mut prev) = (vec![0.0f32; half + 1], vec![0.0f32; half + 1]);
    for f in 0..frames {
        let start = (f * hop) as isize - (n / 2) as isize;
        fft.spectrum(pcm, start, &win, &mut re, &mut im, &mut mag);
        let row = &mut out[f * FEATURES..(f + 1) * FEATURES];
        for (b, &(lo, hi)) in bands.iter().enumerate() {
            row[b] = mag[lo..hi].iter().map(|m| m * m).sum::<f32>().sqrt() * norm;
        }
        let mut flux = 0.0f32;
        for k in 1..=half {
            let c = (100.0 * mag[k] * norm).ln_1p();
            if c > prev[k] {
                flux += c - prev[k];
            }
            prev[k] = c;
        }
        row[4] = flux / half as f32;
    }
    frames
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unpack_real_transform_matches_direct_spectrum() {
        for n in [64, 256, 1024, 2048] {
            let signal = (0..n)
                .map(|i| ((0.074 * i as f64).cos() * 0.45 + (0.17 * i as f64).sin() * 0.11) as f32)
                .collect::<Vec<_>>();
            let mut re = vec![0f32; n / 2];
            let mut im = re.clone();
            let mut mag = vec![0f32; n / 2 + 1];
            let win = vec![1f32; n];
            let Some(fft) = Fft::new(n / 2) else {
                panic!("invalid test transform")
            };
            for start in [0, -3, 11] {
                fft.spectrum(&signal, start, &win, &mut re, &mut im, &mut mag);
                for k in [0, 1, 2, 5, n / 8, n / 4, n / 2 - 1, n / 2] {
                    let mut x = 0.;
                    let mut y = 0.;
                    for i in 0..n {
                        let angle = 2. * core::f64::consts::PI * (k * i) as f64 / n as f64;
                        let v = f64::from(
                            signal
                                .get((start + i as isize) as usize)
                                .copied()
                                .unwrap_or(0.),
                        );
                        x += v * angle.cos();
                        y -= v * angle.sin();
                    }
                    assert!((f64::from(mag[k]) - x.hypot(y)).abs() < 1e-4);
                }
            }
        }
    }
}
