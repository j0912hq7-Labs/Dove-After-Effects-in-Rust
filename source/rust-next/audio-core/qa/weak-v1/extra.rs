//! Research only. Run by the offline test harness. This file is never linked into
//! the CEP module. Only physical changes in the input can produce an extra event.
use dove_audio::Format;
use std::io::{self, Read};

#[derive(Clone, Copy, Default)]
struct Block {
    // full, high-passed, second difference. Sum squares per channel so that
    // a phase inversion cannot zero out an attack.
    band: [f64; 3],
}
fn envelope(samples: &[Vec<f32>], step: usize) -> Vec<Block> {
    let n = samples[0].len() / step;
    let gain = 1.0 / (samples.len() * step) as f64;
    let mut blocks = vec![Block::default(); n];
    for ch in samples {
        let mut prior = ch[0] as f64;
        let mut d = 0.0;
        for (i, b) in blocks.iter_mut().enumerate() {
            for &sample in &ch[i * step..(i + 1) * step] {
                let x = f64::from(sample);
                let delta = x - prior;
                let error = delta - d;
                b.band[0] += x * x;
                b.band[1] += delta * delta;
                b.band[2] += error * error;
                prior = x;
                d = delta;
            }
        }
    }
    for b in &mut blocks {
        for v in &mut b.band {
            *v = (*v * gain).sqrt();
        }
    }
    blocks
}

fn average(blocks: &[Block]) -> [f64; 3] {
    let mut a = [0.0; 3];
    for b in blocks {
        for (total, &v) in a.iter_mut().zip(&b.band) {
            *total += v;
        }
    }
    a.map(|x| x / blocks.len() as f64)
}

// Compare a short post-attack head against both a recent and a longer bed.
// Demand persistence and local dynamic range to reject slow changes or noise.
fn physical_strength(b: &[Block], i: usize) -> f64 {
    let short = average(&b[i - 5..i]);
    let prior = average(&b[i - 24..i - 5]);
    let head = average(&b[i..i + 3]);
    let tail = average(&b[i + 3..i + 9]);
    let mut votes = [0.0; 3];
    for k in 0..3 {
        let floor = [0.0015, 0.00035, 0.00024][k];
        let bed = short[k].max(prior[k] * 0.6) + floor;
        let ratio = head[k] / bed;
        let tail_ratio = tail[k] / bed;
        let dynamic = head[k].min(tail[k]) / floor;
        if ratio >= 2.0 && tail_ratio >= 1.5 && dynamic > 3.0 {
            votes[k] = ratio.min(14.0).ln() * tail_ratio.min(4.0).sqrt() * dynamic.min(120.0).ln();
        }
    }
    // A sustained low chord can have substantial beat-frequency amplitude
    // modulation even without a new note. Require a new prediction residual.
    if votes[2] == 0.0 || head[2] < head[1] * 0.06 || tail[2] < tail[1] * 0.06 {
        return 0.0;
    }
    votes.sort_by(f64::total_cmp);
    votes[2] + votes[1] * 0.5
}

fn refine(samples: &[Vec<f32>], step: usize, index: usize) -> usize {
    let first = (index - 1) * step;
    let last = (index + 3) * step;
    let energy = |i: usize| {
        samples
            .iter()
            .map(|ch| {
                let d = f64::from(ch[i]) - f64::from(ch[i - 1]);
                d * d
            })
            .sum::<f64>()
    };
    let before = ((index - 8) * step..first).map(energy).sum::<f64>() / (7 * step) as f64;
    let head = (first..last).map(energy).sum::<f64>() / (last - first) as f64;
    let gate = (before * 14.0).max(head * 0.45);
    (first..last)
        .find(|&i| energy(i) > gate)
        .unwrap_or(index * step)
}

fn detect(samples: &[Vec<f32>], rate: u32) -> Vec<(usize, f64)> {
    let step = ((rate + 500) / 1000) as usize;
    let b = envelope(samples, step);
    if b.len() < 35 {
        return vec![];
    }
    let mut hits = Vec::<(usize, f64)>::new();
    let scores = (0..b.len())
        .map(|i| {
            if i >= 24 && i + 9 <= b.len() {
                physical_strength(&b, i)
            } else {
                0.0
            }
        })
        .collect::<Vec<_>>();
    for i in 24..b.len() - 9 {
        let s = scores[i];
        if s < 4.0 || s <= scores[i - 1] || s < scores[i + 1] {
            continue;
        }
        let at = refine(samples, step, i);
        if let Some(last) = hits.last_mut() {
            if at.saturating_sub(last.0) < (rate as usize * 45).div_ceil(1000) {
                if s > last.1 {
                    *last = (at, s)
                }
                continue;
            }
        }
        hits.push((at, s));
    }
    hits
}

fn main() -> Result<(), String> {
    let args = std::env::args()
        .skip(1)
        .map(|x| x.parse::<u32>())
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    if args.len() != 4 || args[3] > 3 {
        return Err("rate channels bits flags".to_owned());
    }
    let format = Format {
        rate: args[0],
        channels: args[1] as usize,
        bits: args[2],
        little: args[3] & 1 != 0,
        float: args[3] & 2 != 0,
    };
    let mut raw = Vec::new();
    io::stdin()
        .lock()
        .take(32 * 1024 * 1024 + 1)
        .read_to_end(&mut raw)
        .map_err(|e| e.to_string())?;
    let tracks = format.decode(&raw)?;
    let start = std::time::Instant::now();
    let hits = detect(&tracks, format.rate);
    let elapsed = start.elapsed().as_micros();
    println!("{} {}", elapsed, hits.len());
    for (q, s) in hits {
        println!("{} {:.8}", q, s)
    }
    Ok(())
}

#[test]
fn no_steady_or_silent_hits() {
    for level in [0.0, 0.1, 0.99] {
        let x = vec![level; 48000];
        assert!(detect(&[x], 48000).is_empty());
    }
}

#[test]
fn stereo_antiphase_sign() {
    let mut left = vec![0.0f32; 48000];
    for (i, v) in left.iter_mut().enumerate().skip(21123).take(1500) {
        *v = (i as f32 * 0.83).cos() * 0.5;
    }
    let right = left.iter().map(|&x| -x).collect::<Vec<_>>();
    let stereo = detect(&[left.clone(), right], 48000);
    let mono = detect(&[left], 48000);
    assert_eq!(stereo, mono);
    assert_eq!(mono[0].0, 21123);
    assert_eq!(mono.len(), 1);
}
