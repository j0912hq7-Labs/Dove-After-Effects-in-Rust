//! Optional stereo detail pass for short attacks masked by a common background.
//! Always return these independently of the main beat grid and shake driver.
use crate::audio::FEATURES;
use crate::onsets::distinct_attack;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Channel {
    Left,
    Right,
}

#[derive(Clone, Copy, Default)]
struct Covariance {
    left: f64,
    right: f64,
    cross: f64,
}
impl Covariance {
    fn add(&mut self, l: f64, r: f64) {
        self.left += l * l;
        self.right += r * r;
        self.cross += l * r;
    }
    fn mean(xs: &[Self]) -> Self {
        let mut sum = Self::default();
        for x in xs {
            sum.left += x.left;
            sum.right += x.right;
            sum.cross += x.cross;
        }
        let n = xs.len() as f64;
        Self {
            left: sum.left / n,
            right: sum.right / n,
            cross: sum.cross / n,
        }
    }
    fn power(self) -> f64 {
        self.left + self.right
    }
    fn residual(self, gain: f64, dominant: Channel) -> f64 {
        let (a, b) = if dominant == Channel::Left {
            (self.left, self.right)
        } else {
            (self.right, self.left)
        };
        ((b + gain * (gain * a - 2. * self.cross)) / (1. + gain * gain)).max(0.)
    }
}

fn localized_pair(tracks: &[Vec<f32>], center: usize, step: usize) -> Option<usize> {
    let first = center.checked_sub(20 * step)?;
    let end = first.checked_add(36 * step)?;
    if first == 0 || end > tracks[0].len() || end > tracks[1].len() {
        return None;
    }
    let diff = |ch: usize, i: usize| f64::from(tracks[ch][i]) - f64::from(tracks[ch][i - 1]);
    let mut blocks = [Covariance::default(); 36];
    for (k, b) in blocks.iter_mut().enumerate() {
        let start = first + k * step;
        for i in start..start + step {
            b.add(diff(0, i), diff(1, i));
        }
    }
    let mut best = None;
    let mut best_score = 0.;
    let floor = 1e-7 * step as f64;
    // Fit the louder channel to its companion over 12 ms of prior audio.
    // A shared tail is suppressed. A new direction must persist in two
    // adjacent 4 ms blocks, not just one noisy sample.
    for j in 12..=28 {
        let pre = Covariance::mean(&blocks[j - 12..j]);
        let loud = pre.left.max(pre.right);
        if loud < floor || pre.left.min(pre.right) < 0.05 * loud {
            continue;
        }
        let axis = if pre.left >= pre.right {
            Channel::Left
        } else {
            Channel::Right
        };
        let gain = pre.cross / loud;
        let baseline = pre.residual(gain, axis).max(floor);
        let a = Covariance::mean(&blocks[j..j + 4]);
        let b = Covariance::mean(&blocks[j + 4..j + 8]);
        let head = a.residual(gain, axis);
        let tail = b.residual(gain, axis);
        if head < 0.01 * a.power() || head < 8. * baseline || tail < 8. * baseline {
            continue;
        }
        // A decaying diffuse tail alone is not a new onset.
        if a.power() < pre.power() * 0.8 {
            continue;
        }
        let score = head.min(tail) / baseline;
        if score > best_score {
            best_score = score;
            best = Some((
                first + j * step,
                gain,
                axis,
                (baseline * 5.).max(head * 0.05) / step as f64,
            ));
        }
    }
    let (start, gain, axis, gate) = best?;
    (start - step..start + step * 2).find(|&i| {
        let mut sample = Covariance::default();
        sample.add(diff(0, i), diff(1, i));
        sample.residual(gain, axis) > gate
    })
}

pub(crate) fn accents(
    tracks: &[Vec<f32>],
    sr: u32,
    hop: usize,
    features: &[f32],
    beats: &[usize],
) -> Vec<usize> {
    if tracks.len() != 2
        || !(8000..=384000).contains(&sr)
        || hop == 0
        || features.len() < 3 * FEATURES
    {
        return vec![];
    }
    let count = features.len() / FEATURES;
    let flux = |i: usize| features[i * FEATURES + 4];
    let peak = (0..count).map(flux).fold(0.0f32, f32::max);
    let floor = (peak * 0.035).max(1e-5);
    let fps = sr as f32 / hop as f32;
    let side = ((0.12 * fps).ceil() as usize).clamp(2, 512);
    let step = (sr as usize + 500) / 1000;
    let gap = (sr as usize * 62).div_ceil(1000);
    let near = |t: usize| {
        let j = beats.partition_point(|&b| b < t);
        (j > 0 && t - beats[j - 1] < gap) || (j < beats.len() && beats[j] - t < gap)
    };
    let mut found = Vec::new();
    let mut next = 0;
    for i in 1..count - 1 {
        let x = flux(i);
        if x < floor || x <= flux(i - 1) || x < flux(i + 1) {
            continue;
        }
        let Some(center) = i.checked_mul(hop) else {
            break;
        };
        if center < next || near(center) {
            continue;
        }
        let start = i.saturating_sub(side);
        let end = (i + side + 1).min(count);
        let average = ((start..end).map(flux).sum::<f32>() - x) / (end - start - 1) as f32;
        if x < 1.30 * average || !distinct_attack(i, features, fps) {
            continue;
        }
        if let Some(at) = localized_pair(tracks, center, step)
            && at >= next
            && !near(at)
        {
            found.push(at);
            next = at.saturating_add(gap);
        }
    }
    found
}

// Direction changes over a common bed are supplementary only. Unit tests
// use independent data, without any of the music score or host fixtures.
#[cfg(test)]
mod tests {
    use super::*;
    fn click(seed: &mut u32) -> f32 {
        *seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (*seed >> 8) as f32 / 8_388_608. - 1.
    }
    fn test_pair(rate: usize, simultaneous: bool) -> Vec<Vec<f32>> {
        let mut seed = 84951;
        let mut l = Vec::new();
        let mut r = Vec::new();
        let mid = rate / 2;
        for i in 0..rate {
            let bed = click(&mut seed) * 0.035;
            let z = if i >= mid && i < mid + rate / 24 {
                click(&mut seed) * 0.036
            } else {
                0.
            };
            l.push(bed + z * 0.3);
            r.push((bed + z * if simultaneous { 0.3 } else { 1. }) * 0.78);
        }
        vec![l, r]
    }
    #[test]
    fn no_detail_if_the_new_signal_matches_the_previous_direction() {
        let tracks = test_pair(48_000, true);
        assert_eq!(localized_pair(&tracks, 24_000, 48), None);
    }
    #[test]
    fn stereo_change_is_localized_within_a_millisecond_in_both_permutations() -> Result<(), String>
    {
        for rate in [16_000, 32_000, 44_100, 48_000, 96_000] {
            let mut tracks = test_pair(rate, false);
            let step = (rate + 500) / 1000;
            for _ in 0..2 {
                let measured = localized_pair(&tracks, rate / 2 + step * 2, step)
                    .ok_or("undetected transient")?;
                assert!(measured.abs_diff(rate / 2) <= step);
                tracks.reverse();
            }
        }
        Ok(())
    }
    #[test]
    fn a_stereo_detail_cannot_replace_a_nearby_beat() {
        let tracks = test_pair(48_000, false);
        let mut features = vec![0.; FEATURES * 100];
        features[50 * FEATURES + 4] = 0.1;
        let a = accents(&tracks, 48_000, 480, &features, &[]);
        assert_eq!(a.len(), 1);
        for primary in [a[0] - 2400, a[0], a[0] + 2400] {
            assert!(accents(&tracks, 48_000, 480, &features, &[primary]).is_empty());
        }
        assert!(accents(&tracks[..1], 48_000, 480, &features, &[]).is_empty());
        assert!(accents(&tracks, 48_000, 480, &features[..2], &[]).is_empty());
    }
    #[test]
    fn avoid_missing_input_at_edges_and_slow_level_changes() {
        let mut pair = test_pair(32_000, true);
        for (i, sample) in pair[0].iter_mut().enumerate() {
            *sample *= (i as f32 / 32000.) * 0.4 + 0.6;
        }
        for t in (0..32_000).step_by(280) {
            assert_eq!(localized_pair(&pair, t, 32), None);
        }
    }
}
