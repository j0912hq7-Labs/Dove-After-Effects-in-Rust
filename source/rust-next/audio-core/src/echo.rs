//! Conservative optional echo separation for the native audio probe.
//! A quiet hit alone is never sufficient. Both its noisier attack and the next
//! part of its decay must match at one exact sample lag. The same weak copy has
//! to occur after other notes where the detector did not mark a second hit.

const MIN_EVIDENCE: usize = 2;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Echo {
    pub sample: usize,
    pub lag: usize,
    pub witnesses: usize,
}

#[derive(Clone, Copy)]
struct Fingerprint {
    agreement: f64,
    gain: f64,
}

struct Audio<'a> {
    channels: &'a [Vec<f32>],
    len: usize,
    sr: usize,
    marks: &'a [usize],
}

impl Audio<'_> {
    fn ms(&self, t: usize) -> usize {
        (self.sr * t + 500) / 1000
    }
    // A second difference suppresses the bass tail of a kick. Sum channel
    // products, never the channels themselves: anti-phase data must survive.
    fn compare(&self, begin: usize, end: usize, lag: usize, step: usize) -> Option<Fingerprint> {
        if begin < 2 || begin >= end || end.checked_add(lag)? > self.len {
            return None;
        }
        let (mut xx, mut xy, mut yy) = (0.0, 0.0, 0.0);
        for samples in self.channels {
            let delta = |i: usize| f64::from(samples[i] - 2.0 * samples[i - 1] + samples[i - 2]);
            for i in (begin..end).step_by(step) {
                let a = delta(i);
                let b = delta(i + lag);
                xx += a * a;
                yy += b * b;
                xy += a * b;
            }
        }
        // Reject a quiet noise floor and uncorrelated events regardless of gap.
        let n = ((end - begin).div_ceil(step) * self.channels.len()) as f64;
        if xx < n * 1e-6 || yy < n * 1e-10 || xy <= 0. {
            return None;
        }
        let gain = xy / xx;
        let agreement = xy / (xx * yy).sqrt();
        if !(0.008..=0.23).contains(&gain) || !agreement.is_finite() {
            return None;
        }
        Some(Fingerprint { agreement, gain })
    }

    fn confirmed(&self, t: usize, lag: usize, similarity: f64) -> Option<f64> {
        let begin = t.checked_sub(self.ms(1))?;
        let mid = t + self.ms(6);
        let front = self.compare(begin, mid, lag, 1)?;
        let tail = self.compare(mid, t + self.ms(15), lag, 1)?;
        if front.agreement >= similarity
            && tail.agreement >= 0.70
            && (0.40..=2.0).contains(&(tail.gain / front.gain))
        {
            Some(front.gain)
        } else {
            None
        }
    }

    fn match_at(&self, t: usize, gap: usize) -> Option<(usize, f64)> {
        let start = t.checked_sub(self.ms(1))?;
        let radius = self.ms(7);
        let left = gap.checked_sub(radius)?.max(self.ms(58));
        let right = gap + radius;
        let stride = (self.sr / 18000).max(1);
        let mut best = 0.78;
        let mut lag = None;
        for k in left..=right {
            if let Some(m) = self.compare(start, t + self.ms(6), k, stride)
                && m.agreement > best
            {
                lag = Some(k);
                best = m.agreement;
            }
        }
        let k = lag?;
        self.confirmed(t, k, 0.88).map(|gain| (k, gain))
    }

    fn support(&self, first: usize, lag: usize, gain: f64) -> usize {
        let mut count = 0;
        // Other unrelated attacks also carry the tap. Require two with a clear
        // neighbourhood; a loop of intentional short doubles is not evidence.
        let radius = self.ms(10);
        for &p in self.marks {
            if p.abs_diff(first) < self.ms(200) {
                continue;
            }
            let predicted = p + lag;
            let near = self
                .marks
                .partition_point(|&x| x < predicted.saturating_sub(radius));
            if self
                .marks
                .get(near)
                .is_some_and(|x| *x <= predicted + radius)
            {
                continue;
            }
            if let Some(reference) = self.confirmed(p, lag, 0.81)
                && (0.53..=1.8).contains(&(reference / gain))
            {
                count += 1;
                if count >= MIN_EVIDENCE {
                    break;
                }
            }
        }
        count
    }
}

pub(crate) fn identify(
    channels: &[Vec<f32>],
    sr: usize,
    marks: &[usize],
) -> Result<Vec<Echo>, String> {
    if !(8000..=96000).contains(&sr) || channels.is_empty() || channels.len() > 2 {
        return Err("echo review requires mono or stereo at 8 to 96 kHz".into());
    }
    let len = channels[0].len();
    if len == 0
        || channels.iter().any(|x| x.len() != len)
        || marks.last().is_some_and(|v| *v >= len)
        || marks.windows(2).any(|p| p[0] >= p[1])
        || marks.len() > 2048
    {
        return Err("echo review requires ordered attacks in a bounded audio window".into());
    }
    let signal = Audio {
        channels,
        len,
        sr,
        marks,
    };
    let mut result = Vec::<Echo>::new();
    for pair in marks.windows(2) {
        let prev = pair[0];
        let sample = pair[1];
        let gap = sample - prev;
        if gap < signal.ms(60)
            || gap > signal.ms(180)
            || result.last().is_some_and(|e| e.sample == prev)
        {
            continue;
        }
        if let Some((lag, gain)) = signal.match_at(prev, gap) {
            let witnesses = signal.support(prev, lag, gain);
            if witnesses >= MIN_EVIDENCE {
                result.push(Echo {
                    sample,
                    lag,
                    witnesses,
                });
            }
        }
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::identify;

    struct Fixture {
        tracks: Vec<Vec<f32>>,
        main: Vec<usize>,
        children: Vec<usize>,
        lag: usize,
    }

    fn scene(sr: usize, strength: f32, delay: usize) -> Fixture {
        let mut x = vec![0.0; sr * 2];
        let lag = sr * delay / 1000;
        let main = vec![sr / 5, sr * 3 / 5, sr, sr * 7 / 5];
        let mut children = Vec::new();
        let mut seed = 7_u32;
        for at in &main {
            for i in 0..sr / 32 {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                let amp = (seed as i32 as f32) * 1e-10;
                x[at + i] = amp;
                x[at + i + lag] = strength * amp;
            }
            children.push(at + lag);
        }
        let other = x.iter().map(|v| -v).collect();
        Fixture {
            tracks: vec![x, other],
            main,
            children,
            lag,
        }
    }
    fn mark(a: &Fixture, selected: &[usize]) -> Vec<usize> {
        let mut pts = a.main.clone();
        for &i in selected {
            pts.push(a.children[i]);
        }
        pts.sort_unstable();
        pts
    }

    #[test]
    fn distinct_delays_and_rates() -> Result<(), String> {
        for sr in [8000, 16000, 44100, 48000, 96000] {
            for delay in [67, 78, 95, 126, 166] {
                let mut f = scene(sr, 0.071, delay);
                let mut pts = mark(&f, &[1]);
                pts[2] -= sr / 500;
                let proof = identify(&f.tracks, sr, &pts)?;
                assert_eq!(proof.len(), 1);
                assert_eq!(proof[0].lag, f.lag);
                assert_eq!(proof[0].sample, pts[2]);
                assert_eq!(proof[0].witnesses, 2);
                f.tracks.reverse();
                assert_eq!(identify(&f.tracks, sr, &pts)?, proof);
                assert_eq!(identify(&f.tracks[..1], sr, &pts)?, proof);
            }
        }
        Ok(())
    }

    #[test]
    fn even_identical_machine_doubles_stay_without_independent_evidence() -> Result<(), String> {
        let f = scene(48000, 0.06, 84);
        for p in [vec![0, 1, 2, 3], vec![0, 1, 2]] {
            assert!(identify(&f.tracks, 48000, &mark(&f, &p))?.is_empty());
        }
        Ok(())
    }
    #[test]
    fn real_beat_over_an_echo_is_kept() -> Result<(), String> {
        let mut f = scene(48000, 0.08, 101);
        let t = f.children[2];
        for i in 0..500 {
            f.tracks[0][t + i] += 0.12 * f.tracks[0][f.main[0] + i];
        }
        assert!(identify(&f.tracks, 48000, &mark(&f, &[2]))?.is_empty());
        Ok(())
    }

    #[test]
    fn original_gain_repeats_are_not_echoes() -> Result<(), String> {
        for gain in [0.24, 0.88, 1.0] {
            let f = scene(44100, gain, 135);
            assert!(identify(&f.tracks, 44100, &mark(&f, &[0]))?.is_empty());
        }
        Ok(())
    }

    #[test]
    fn silence_crop_and_invalid_shapes() -> Result<(), String> {
        let one = vec![vec![0.; 48000]];
        assert!(identify(&one, 48000, &[0, 4000, 9000, 13000, 47998])?.is_empty());
        assert!(identify(&one, 48000, &[3200, 3100]).is_err());
        assert!(identify(&one, 48000, &[48000]).is_err());
        assert!(identify(&one, 192000, &[]).is_err());
        assert!(identify(&[vec![0.; 80], vec![0.; 82]], 8000, &[]).is_err());
        Ok(())
    }

    #[test]
    fn one_repeat_does_not_establish_an_acoustic_space() -> Result<(), String> {
        let f = scene(48000, 0.10, 113);
        assert!(identify(&f.tracks, 48000, &[f.main[0], f.children[0]])?.is_empty());
        Ok(())
    }
}
