//! Local, dependency-free audio analysis shared by the CEP worker and native
//! test runner. Work is limited to one 10-second PCM view at a time. The
//! composition origin and fractional frame duration remain in f64 in the UI.
mod accents;
mod audio;
mod echo;
mod onsets;
mod pcm;
mod precision;
mod simd;
pub mod timing;
#[cfg(target_arch = "wasm32")]
mod wasm;

pub use pcm::Format;
pub const ABI: u32 = 10005;

#[derive(Clone, Copy)]
struct Meter {
    rms: f64,
    flux: f64,
    bass: f64,
}

fn meters(pcm: &[f32], features: &[f32], hop: usize, step: usize) -> Vec<Meter> {
    let rows = features.len() / audio::FEATURES;
    pcm.chunks(step)
        .enumerate()
        .map(|(i, row)| {
            let rms =
                (row.iter().map(|&x| f64::from(x).powi(2)).sum::<f64>() / row.len() as f64).sqrt();
            let fi = ((i * step + row.len() / 2 + hop / 2) / hop).min(rows - 1) * audio::FEATURES;
            let flux = features[fi + 4] as f64;
            let bass = f64::from(features[fi]).hypot(f64::from(features[fi + 1]));
            Meter { rms, flux, bass }
        })
        .collect()
}

#[derive(Debug, Copy, Clone, PartialEq, Eq)]
enum Kind {
    Beat,
    Pair,
    Detail,
    Echo,
}

fn event(
    out: &mut Vec<f64>,
    sample: usize,
    kind: Kind,
    meters: &[Meter],
    step: usize,
    rate: u32,
    max_rms: f64,
) {
    let i = (sample / step).min(meters.len() - 1);
    let mut peak = i;
    for k in i + 1..(i + 9).min(meters.len()) {
        if meters[k].rms > meters[peak].rms {
            peak = k
        } else if k > peak + 1 {
            break;
        }
    }
    let rms = meters[peak].rms;
    let mut first = peak;
    let mut last = peak;
    while first > 0 && peak - first < 20 && meters[first - 1].rms > rms * 0.15 {
        first -= 1
    }
    while last + 1 < meters.len() && last - peak < 150 && meters[last + 1].rms > rms * 0.20 {
        last += 1
    }
    let dt = step as f64 / rate as f64;
    let prior = &meters[i.saturating_sub(10)..i.saturating_sub(1)];
    let avg = prior.iter().map(|x| x.flux).sum::<f64>() / prior.len().max(1) as f64;
    let hit = meters[i.saturating_sub(1)..(i + 2).min(meters.len())]
        .iter()
        .map(|x| x.flux)
        .fold(0.0, f64::max);
    let contrast = (1.0 - (avg + 1e-6) / (hit + 1e-6)).clamp(0.0, 1.0);
    let strength = (rms / max_rms.max(1e-12)).clamp(0.0, 1.0);
    let confidence = match kind {
        Kind::Echo => 0.0,
        Kind::Detail => 0.25 + 0.30 * contrast,
        _ => (0.42 + 0.32 * contrast + 0.25 * strength).min(0.99),
    };
    out.extend_from_slice(&[
        sample as f64,
        confidence,
        strength,
        (peak - first + 1) as f64 * dt,
        (last - peak + 1) as f64 * dt,
        kind as u8 as f64,
    ]);
}

/// Stable packed result shared by native replay and the Wasm worker. The
/// header is followed by 3-value meter rows and 6-value event rows.
pub fn analyze(input: &[u8], fmt: Format) -> Result<Vec<f64>, String> {
    let tracks = fmt.decode(input)?;
    let sr = fmt.rate;
    let fft = (sr as usize / 50).next_power_of_two().clamp(256, 4096);
    let hop = fft / 4;
    let step = ((sr as usize + 50) / 100).max(1);
    let (pcm, feat) = onsets::analyze_tracks(&tracks, sr, fft, hop)?;
    let env = meters(&pcm, &feat, hop, step);
    let max_rms = env.iter().map(|x| x.rms).fold(0.0, f64::max);
    let silent = max_rms < 0.0001
        || env.iter().map(|x| x.rms * x.rms).sum::<f64>() < 1e-10 * env.len() as f64;
    let mut out = Vec::with_capacity(8 + env.len() * 3 + 6 * 400);
    out.extend_from_slice(&[
        f64::from(ABI),
        f64::from(sr),
        pcm.len() as f64,
        step as f64,
        env.len() as f64,
        0.0,
        f64::from(silent),
        0.0,
    ]);
    for row in &env {
        out.extend_from_slice(&[row.rms, row.flux, row.bass]);
    }
    if silent {
        return Ok(out);
    }
    let fps = sr as f32 / hop as f32;
    let flux = feat
        .as_chunks::<{ audio::FEATURES }>()
        .0
        .iter()
        .map(|row| row[4])
        .collect::<Vec<_>>();
    let mut grid = audio::zeroes(flux.len(), audio::GRID_COLS)?;
    for i in onsets::peaks(&flux, fps) {
        if onsets::distinct_attack(i, &feat, fps) {
            grid[i * audio::GRID_COLS + 5] = 1.0;
        }
    }
    let mut samples = onsets::locate(&pcm, sr, fft, hop, &grid, &tracks);
    let pairs = onsets::recover_pairs(&tracks, sr, hop, &feat, &grid, &samples);
    samples.extend_from_slice(&pairs);
    samples.sort_unstable();
    let details = accents::accents(&tracks, sr, hop, &feat, &samples);
    let echoes = if tracks.len() <= 2 {
        echo::identify(&tracks, sr as usize, &samples)?
    } else {
        vec![]
    };
    let mut events = samples
        .iter()
        .map(|&sample| {
            let kind = if echoes.binary_search_by_key(&sample, |e| e.sample).is_ok() {
                Kind::Echo
            } else if pairs.binary_search(&sample).is_ok() {
                Kind::Pair
            } else {
                Kind::Beat
            };
            (sample, kind)
        })
        .chain(details.iter().map(|&sample| (sample, Kind::Detail)))
        .collect::<Vec<_>>();
    events.sort_unstable_by_key(|&(sample, _)| sample);
    out[5] = events.len() as f64;
    // Refine only genuine attacks after echo classification. Guard both
    // neighbors to keep the existing ordering and each separate strike.
    let margin = step * 2;
    let mut previous = None;
    for (i, &(sample, kind)) in events.iter().enumerate() {
        let mut pos = if kind == Kind::Echo {
            sample
        } else {
            precision::refine(&tracks, sr, sample)
        };
        if previous.is_some_and(|prev| pos < prev + margin)
            || events
                .get(i + 1)
                .is_some_and(|&(next, _)| pos + margin > next)
        {
            pos = sample;
        }
        event(&mut out, pos, kind, &env, step, sr, max_rms);
        previous = Some(pos);
    }
    Ok(out)
}
