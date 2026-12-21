//! Beat candidates are measured attacks. A tempo grid may describe them,
//! but its empty cells must never become hits sent to the editor.

/// Local spectral-flux maxima, relative to the surrounding energy.
/// One event per transient, including isolated attacks with no tempo.
pub fn peaks(flux: &[f32], fps: f32) -> Vec<usize> {
    grouped_peaks(flux, fps, ((0.070 * fps).ceil() as usize).max(1))
}

fn grouped_peaks(flux: &[f32], fps: f32, gap: usize) -> Vec<usize> {
    if flux.is_empty() || !fps.is_finite() || fps <= 0.0 {
        return vec![];
    }
    let peak = flux.iter().copied().fold(0.0f32, f32::max);
    if peak < 1e-5 {
        return vec![];
    }
    let floor = (peak * 0.035).max(1e-5);
    let window = ((0.120 * fps).ceil() as usize).clamp(2, 512);
    let mut out = Vec::<usize>::new();
    for (i, &x) in flux.iter().enumerate() {
        if !x.is_finite()
            || x < floor
            || (i > 0 && x <= flux[i - 1])
            || (i + 1 < flux.len() && x < flux[i + 1])
        {
            continue;
        }
        let local = &flux[i.saturating_sub(window)..(i + window + 1).min(flux.len())];
        let mean = (local.iter().sum::<f32>() - x) / local.len().saturating_sub(1).max(1) as f32;
        if x < 1.75 * mean {
            continue;
        }
        if let Some(last) = out.last_mut()
            && i - *last < gap
        {
            if x > flux[*last] {
                *last = i;
            }
            continue;
        }
        out.push(i);
    }
    out
}

/// Require a measurable change above the existing spectrum. The first frame
/// has only zero padding as a predecessor. Use the following bed there.
pub fn distinct_attack(i: usize, features: &[f32], fps: f32) -> bool {
    use crate::audio::FEATURES;
    let rows = features.len() / FEATURES;
    if i >= rows || !fps.is_finite() || fps <= 0.0 {
        return false;
    }
    let energy = |k: usize| {
        let at = k * FEATURES;
        features[at..at + 4]
            .iter()
            .map(|x| x * x)
            .sum::<f32>()
            .sqrt()
    };
    let count = ((0.018 * fps).round() as usize).clamp(2, 64);
    let post_end = i.saturating_add(count).min(rows);
    let peak = (i..post_end).map(energy).fold(0.0f32, f32::max);
    if i == 0 && rows > 2 * count {
        let tail = (3 * count).min(rows);
        let bed = (2 * count..tail).map(energy).sum::<f32>() / (tail - 2 * count) as f32;
        if peak <= 1.65 * bed {
            return false;
        }
    }
    let end = i.saturating_sub(1);
    let start = end.saturating_sub(count);
    let base = (start..end).map(energy).sum::<f32>() / (end - start).max(1) as f32;
    let flux = features[i * FEATURES + 4];
    flux >= 0.012 || flux >= 0.09 * peak || (base > 0.0 && peak > 2.2 * base)
}

/// Return the strongest short-range positive energy change around a spectral peak.
/// Scan bounded 2 ms blocks, then place the result at the first significant
/// sample of the attack. Sub-sample frame snapping belongs to the host.
pub fn refine(pcm: &[f32], sr: u32, center: usize, fft: usize, hop: usize) -> Option<usize> {
    if sr == 0 || pcm.is_empty() {
        return None;
    }
    let block = (sr as usize / 500).max(2);
    let radius = (fft / 2 + hop).min(sr as usize / 10);
    let start = center.saturating_sub(radius);
    let end = center
        .saturating_add(radius)
        .saturating_add(block)
        .min(pcm.len());
    if start >= end {
        return None;
    }
    let mut best = 0.0f32;
    let mut at = start;
    let mut previous = 0.0f32;
    let mut mx = 0.0f32;
    for (i, part) in pcm[start.saturating_sub(block)..end]
        .chunks(block)
        .enumerate()
    {
        let offset = start.saturating_sub(block) + i * block;
        let energy = (part.iter().map(|x| x * x).sum::<f32>() / part.len() as f32).sqrt();
        let delta = energy - previous;
        if offset >= start && delta > best {
            best = delta;
            at = offset;
            mx = part.iter().map(|v| v.abs()).fold(0.0f32, f32::max);
        }
        previous = energy;
    }
    if best < 0.0007 || mx < 0.001 {
        return None;
    }
    let lo = at.saturating_sub(block / 2);
    let hi = (at + block).min(end);
    let sample = pcm[lo..hi]
        .iter()
        .position(|x| x.abs() >= mx * 0.28)
        .map(|n| lo + n)?;
    // With a sustained accompaniment an arbitrary bass half-cycle may be
    // stronger than the attack. Prefer the spectral peak in that case.
    let before = center.saturating_sub(block * 3).min(end);
    let start = before.saturating_sub(block * 5);
    let pre =
        pcm[start..before].iter().map(|v| v * v).sum::<f32>() / (before - start).max(1) as f32;
    if pre.sqrt() > mx * 0.055 && sample.abs_diff(center) > block * 2 {
        return Some(center.min(pcm.len() - 1));
    }
    Some(sample)
}

/// Resolve a spectral event inside the original channel samples. Keeping the
/// signed per-channel difference avoids cancellation of anti-phase percussion.
/// This is a precision adjustment only. There is no new peak or beat grid.
fn detail_onset(tracks: &[Vec<f32>], sr: u32, at: usize) -> Option<usize> {
    let step = (sr as usize + 500) / 1000;
    if tracks.is_empty() || step == 0 || step > 384 {
        return None;
    }
    let first = at.checked_sub(step * 18)?;
    let last = first.checked_add(step * 36)?;
    if first == 0 || tracks.iter().any(|x| x.len() < last) {
        return None;
    }
    let channel_count = tracks.len() as f64;
    let diff = |i: usize| {
        tracks
            .iter()
            .map(|samples| {
                let d = f64::from(samples[i]) - f64::from(samples[i - 1]);
                d * d
            })
            .sum::<f64>()
            / channel_count
    };
    let mut blocks = [0.0_f64; 36];
    for (j, energy) in blocks.iter_mut().enumerate() {
        let begin = first + j * step;
        *energy = (begin..begin + step).map(diff).sum::<f64>() / step as f64;
    }
    let mut best = None;
    let mut score = 0.0;
    for j in 6..blocks.len() - 1 {
        let post = (blocks[j] + blocks[j + 1]) * 0.5;
        let prior = (blocks[j - 6..j].iter().sum::<f64>() / 6.0).max(4e-7);
        // Skip weak texture over a cymbal tail or a continuously rising bed.
        if post <= prior * 8.0 {
            continue;
        }
        let candidate = post / prior * post.sqrt().sqrt();
        if candidate > score {
            score = candidate;
            best = Some((first + j * step, (post * 0.06).max(prior * 5.0)));
        }
    }
    let (begin, threshold) = best?;
    let hit = (begin - step..begin + 2 * step).find(|&i| diff(i) >= threshold)?;
    if hit.abs_diff(at) <= step * 12 {
        Some(hit)
    } else {
        None
    }
}

pub(crate) fn locate(
    pcm: &[f32],
    sr: u32,
    fft: usize,
    hop: usize,
    grid: &[f32],
    tracks: &[Vec<f32>],
) -> Vec<usize> {
    let mut result: Vec<usize> = vec![];
    if sr == 0 || hop == 0 {
        return vec![];
    }
    // Keep spacing in the sample clock. Rounding two absolute f32 seconds
    // before subtraction can turn a valid 62 ms separation into 61.9998 ms.
    let gap = (u64::from(sr) * 62).div_ceil(1000) as usize;
    let mut next = 0;
    for (i, row) in grid
        .as_chunks::<{ crate::audio::GRID_COLS }>()
        .0
        .iter()
        .enumerate()
    {
        if row[5] <= 0.5 {
            continue;
        }
        let Some(center) = i.checked_mul(hop) else {
            break;
        };
        if let Some(index) = refine(pcm, sr, center, fft, hop)
            && index >= next
        {
            result.push(index);
            next = index.saturating_add(gap);
        }
    }
    // Check neighbours in sample space before accepting any refinement. The
    // next event may stay where it was. Two legal beats must not become one.
    if !tracks.is_empty() {
        for i in 0..result.len() {
            if let Some(hit) = detail_onset(tracks, sr, result[i]) {
                let room_left = i == 0 || hit >= result[i - 1].saturating_add(gap);
                let room_right = i + 1 == result.len() || result[i + 1] >= hit.saturating_add(gap);
                if room_left && room_right {
                    result[i] = hit;
                }
            }
        }
    }
    result
}

/// Accumulate channel energy after computing channel-local spectra. This
/// preserves hard panning and anti-phase transients that vanish in a downmix.
pub fn analyze_tracks(
    tracks: &[Vec<f32>],
    sr: u32,
    fft: usize,
    hop: usize,
) -> Result<(Vec<f32>, Vec<f32>), String> {
    if tracks.is_empty()
        || tracks[0].is_empty()
        || tracks.len() > 8
        || !(4000..=384000).contains(&sr)
        || !(64..=16384).contains(&fft)
        || !fft.is_power_of_two()
        || hop == 0
        || hop > fft
    {
        return Err("invalid FFT, sample rate or PCM channel shape".into());
    }
    let count = tracks[0].len();
    let frames = crate::audio::frame_count(count, fft, hop);
    if frames > crate::audio::MAX_ROWS || count > crate::audio::MAX_PCM_VALUES / tracks.len() {
        return Err("analysis window is too long for this hop".into());
    }
    if tracks.iter().any(|v| v.len() != count) {
        return Err("inconsistent channel length".into());
    }
    let mut pcm = crate::audio::zeroes(count, 1)?;
    let mut feat = crate::audio::zeroes(frames, crate::audio::FEATURES)?;
    let mut tmp = crate::audio::zeroes(frames, crate::audio::FEATURES)?;
    for channel in tracks {
        if crate::audio::analyze(channel, sr, fft, hop, &mut tmp, frames) != frames {
            return Err("audio analysis failed".into());
        }
        for (d, s) in pcm.iter_mut().zip(channel) {
            *d += *s * *s;
        }
        for (d, s) in feat.iter_mut().zip(&tmp) {
            *d += *s * *s;
        }
    }
    for v in pcm.iter_mut().chain(&mut feat) {
        *v = (*v / tracks.len() as f32).sqrt();
    }
    Ok((pcm, feat))
}

/// The coarse detector groups the strongest local peaks *before* it knows
/// the sample clock. Revisit only peaks dropped near a retained neighbour.
/// A second independent increase in channel energy must survive the same
/// minimum separation on BOTH sides. Never move an established marker.
pub(crate) fn recover_pairs(
    tracks: &[Vec<f32>],
    sr: u32,
    hop: usize,
    features: &[f32],
    grid: &[f32],
    accepted: &[usize],
) -> Vec<usize> {
    use crate::audio::{FEATURES, GRID_COLS};
    if accepted.is_empty() || hop == 0 || sr == 0 {
        return vec![];
    }
    let fps = sr as f32 / hop as f32;
    let radius = ((0.070 * fps).ceil() as usize).saturating_sub(1);
    if radius == 0 {
        return vec![];
    }
    let gap = (u64::from(sr) * 62).div_ceil(1000) as usize;
    let nearby = radius.saturating_add(2).saturating_mul(hop);
    let flux = features
        .as_chunks::<FEATURES>()
        .0
        .iter()
        .map(|x| x[4].max(0.0))
        .collect::<Vec<_>>();
    let hits = grid
        .as_chunks::<GRID_COLS>()
        .0
        .iter()
        .enumerate()
        .filter_map(|(i, row)| (row[5] > 0.5).then_some(i))
        .collect::<Vec<_>>();
    let mut added: Vec<usize> = Vec::new();
    for i in grouped_peaks(&flux, fps, 1) {
        let k = hits.partition_point(|&item| item < i);
        if hits.get(k) == Some(&i) {
            continue;
        }
        let close =
            (k > 0 && i - hits[k - 1] <= radius) || (k < hits.len() && hits[k] - i <= radius);
        if !close || !distinct_attack(i, features, fps) {
            continue;
        }
        let Some(center) = i.checked_mul(hop) else {
            break;
        };
        let Some(at) = detail_onset(tracks, sr, center) else {
            continue;
        };
        let n = accepted.partition_point(|&x| x < at);
        let left = if n > 0 {
            at - accepted[n - 1]
        } else {
            usize::MAX
        };
        let right = if n < accepted.len() {
            accepted[n] - at
        } else {
            usize::MAX
        };
        if !(gap..=nearby).contains(&left.min(right)) {
            continue;
        }
        if added
            .last()
            .is_some_and(|prev| at < prev.saturating_add(gap))
        {
            continue;
        }
        added.push(at);
    }
    added
}

#[cfg(test)]
mod precision_tests {
    use super::*;
    fn pair_probe(delay: usize, prior: bool, noise: bool) -> Vec<usize> {
        use crate::audio::{FEATURES, GRID_COLS};
        let anchor = 24_000;
        let hit = anchor + delay;
        let hop = 48;
        let mut v = vec![0.0; 48_000];
        if !noise {
            for at in [anchor, hit] {
                for n in 0..64 {
                    v[at + n] = if n % 2 == 0 { 0.5 } else { -0.5 };
                }
            }
        }
        let tracks = vec![v.iter().map(|&x| -x).collect(), v];
        let mut grid = vec![0.; 1_000 * GRID_COLS];
        let mut features = vec![0.; 1_000 * FEATURES];
        let (keep, other) = if prior { (anchor, hit) } else { (hit, anchor) };
        grid[(keep / hop) * GRID_COLS + 5] = 1.;
        features[(keep / hop) * FEATURES + 4] = 1.;
        features[(other / hop) * FEATURES + 4] = 0.8;
        recover_pairs(&tracks, 48_000, hop, &features, &grid, &[keep])
    }
    #[test]
    fn dropped_on_either_side_must_retain_independent_evidence() {
        assert_eq!(pair_probe(3211, true, false), vec![27_211]);
        assert_eq!(pair_probe(3211, false, false), vec![24_000]);
        assert_eq!(pair_probe(3211, true, true), Vec::<usize>::new());
    }
    #[test]
    fn pair_review_obeys_both_sample_and_spectral_boundaries() {
        assert!(pair_probe(2975, true, false).is_empty());
        assert!(pair_probe(2975, false, false).is_empty());
        assert_eq!(pair_probe(2976, false, false), vec![24_000]);
        assert_eq!(pair_probe(2976, true, false), vec![26_976]);
        // 70 ms is already outside the merged set at this hop.
        assert!(pair_probe(3360, true, false).is_empty());
    }
    #[test]
    fn precision_is_per_channel_and_keeps_drum_on_the_edited_frame() {
        let rate = 48_000;
        // The edit crosses a frame boundary less than 2 ms before this drum.
        let hit = 20_032;
        let mut a = vec![0.0; 32_000];
        for (i, v) in a.iter_mut().enumerate() {
            *v = 0.07 * (i as f32 * 0.014).sin();
            if (hit..hit + 200).contains(&i) {
                *v += if i % 2 == 0 { 0.35 } else { -0.35 };
            }
        }
        let b = a.iter().map(|v| -v).collect::<Vec<f32>>();
        let tracks = vec![a, b];
        let early = hit - 201;
        assert_eq!((early as f64 / rate as f64 * 30.0).round(), 12.);
        assert_eq!((hit as f64 / rate as f64 * 30.0).round(), 13.);
        assert_eq!(detail_onset(&tracks, rate, early), Some(hit));
        assert_eq!(detail_onset(&tracks, rate, hit + 142), Some(hit));
    }
    #[test]
    fn tails_bounds_and_silence_cannot_invent_transients() {
        let bed = vec![vec![0.0; 9600]];
        for &at in &[0, 4, 1800, 9598, 9600, usize::MAX] {
            assert!(detail_onset(&bed, 48_000, at).is_none());
        }
        let drone = (0..9600)
            .map(|i| 0.3 * (i as f32 * 0.27).cos())
            .collect::<Vec<_>>();
        assert!(detail_onset(&[drone], 48_000, 2800).is_none());
    }
    #[test]
    fn a_loud_texture_alone_cannot_create_a_beats_list() {
        let mut pcm = vec![0.; 196_000];
        pcm[83_614] = 0.9;
        let grid = vec![0.; (pcm.len() / 32 + 1) * crate::audio::GRID_COLS];
        assert!(locate(&pcm, 48_000, 64, 32, &grid, &[pcm.clone()]).is_empty());
    }
}
