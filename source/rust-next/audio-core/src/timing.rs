//! Choose an audible event in composition seconds; use integer frame indices
//! only when placing the editable effect. An optional physical cut and a
//! user lock survive independently of the pointer and the signed offset.
#[derive(Debug, Clone, Copy)]
pub struct Hit {
    pub time: f64,
    pub confidence: f64,
    pub strength: f64,
    pub attack: f64,
    pub decay: f64,
}

#[derive(Debug, Clone, Copy)]
pub enum Rule {
    Nearest,
    Strongest,
    Locked(usize),
}

#[derive(Debug, Clone, Copy)]
pub struct Context {
    pub cut: f64,
    pub pointer: f64,
    pub edit_frame: Option<i32>,
    pub frame_duration: f64,
    pub first: i32,
    pub last: i32,
    pub tempo: f64,
    pub desired: f64,
    pub manual: Option<i32>,
    pub offset: i32,
    pub rule: Rule,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Timing {
    pub index: usize,
    pub start: i32,
    pub peak: i32,
    pub frames: i32,
    pub pre: i32,
    pub post: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(i32)]
pub enum Conflict {
    NoNearby = 1,
    LowConfidence = 2,
    Invalid = 3,
    NoRoom = 4,
    StaleLock = 5,
}

fn nearest(v: f64) -> i32 {
    // Math.round ties go toward +infinity, even for negative comp times.
    let lo = v.floor();
    lo as i32 + i32::from(v - lo >= 0.5)
}
// Treat representational noise at a sample exactly halfway between two
// composition frames as a tie. Preserve the sample time. The host may
// serialize a 30 fps frame duration as 0.03333333333333. Bound the tolerance
// at half a millionth of a frame, far below one supported sample.
// Keep the same rule as audio-analysis.js and timing-plan.js.
fn event_frame(time: f64, fd: f64) -> i32 {
    let x = time / fd;
    let lo = x.floor();
    let tolerance = (x.abs() * 1e-12).clamp(1e-9, 5e-7);
    lo as i32 + i32::from(x - lo >= 0.5 - tolerance)
}

fn usable(h: Hit) -> bool {
    h.time.is_finite()
        && h.time.abs() <= 1e9
        && (0.0..=1.0).contains(&h.confidence)
        && (0.0..=1.0).contains(&h.strength)
        && h.attack.is_finite()
        && h.attack >= 0.0
        && h.decay.is_finite()
        && h.decay >= 0.0
}
fn choose(c: Context, hits: &[Hit]) -> Result<usize, Conflict> {
    if let Rule::Locked(i) = c.rule {
        return hits
            .get(i)
            .filter(|&&b| usable(b))
            .map(|_| i)
            .ok_or(Conflict::StaleLock);
    }
    let mut best: Option<(usize, i32, f64)> = None;
    let mut near = false;
    let frame = nearest(c.pointer / c.frame_duration);
    for (i, &b) in hits.iter().enumerate() {
        if !usable(b) || (b.time - c.pointer).abs() > 0.2 + 1e-9 {
            continue;
        }
        near = true;
        if b.confidence < 0.6 {
            continue;
        }
        let delta = (event_frame(b.time, c.frame_duration) - frame).abs();
        let value = match c.rule {
            Rule::Strongest => b.strength,
            _ => b.confidence,
        };
        let better = best.is_none_or(|(_, dist, score)| match c.rule {
            Rule::Strongest => value > score || value == score && delta < dist,
            _ => delta < dist || delta == dist && b.confidence > score,
        });
        if better {
            best = Some((i, delta, value))
        }
    }
    best.map(|b| b.0).ok_or(if near {
        Conflict::LowConfidence
    } else {
        Conflict::NoNearby
    })
}
pub fn plan(c: Context, hits: &[Hit]) -> Result<Timing, Conflict> {
    let fd = c.frame_duration;
    if hits.len() > 2000
        || !(0.001..=1.0).contains(&fd)
        || !c.cut.is_finite()
        || !c.pointer.is_finite()
        || (c.cut / fd).abs() > 100_000_000.0
        || (c.pointer / fd).abs() > 100_000_000.0
        || c.first < -100_000_000
        || c.last > 100_000_000
        || c.first >= c.last
        || c.edit_frame.is_some_and(|x| x < c.first || x >= c.last)
        || !(20.0..=80.0).contains(&c.desired)
        || !c.tempo.is_finite()
        || c.tempo <= 0.0
        || !(-120..=120).contains(&c.offset)
        || c.manual.is_some_and(|n| !(4..=120).contains(&n))
    {
        return Err(Conflict::Invalid);
    }
    let index = choose(c, hits)?;
    let chosen = hits[index];
    if (chosen.time / fd).abs() > 100_000_000.0 {
        return Err(Conflict::Invalid);
    }
    let peak = event_frame(chosen.time, fd) + c.offset;
    let max = nearest(0.90 / fd).clamp(4, 120);
    let mut frames = if let Some(n) = c.manual {
        n
    } else {
        let mut seconds = (chosen.attack + chosen.decay).clamp(0.18, 0.90);
        for (i, &b) in hits.iter().enumerate() {
            let gap = (b.time - chosen.time).abs();
            if i != index && usable(b) && b.confidence >= 0.6 && gap > 0.04 {
                seconds = seconds.min(gap.max(0.18))
            }
        }
        nearest((seconds * c.tempo).clamp(0.18, 0.90) / fd).clamp(4, max)
    };
    let cut = c.cut / fd;
    let edit = c.edit_frame.map(f64::from).unwrap_or(cut);
    let lo_mark = cut.min(edit).min(peak as f64);
    let hi_mark = cut.max(edit).max(peak as f64);
    loop {
        let span = frames - 1;
        let low = (f64::from(c.first)
            .max(hi_mark - span as f64 + 1.0)
            .max(peak as f64 - 0.8 * span as f64)
            - 1e-7)
            .ceil() as i32;
        let high = (f64::from(c.last - frames)
            .min(lo_mark - 1.0)
            .min(peak as f64 - 0.2 * span as f64)
            + 1e-7)
            .floor() as i32;
        if low <= high {
            let start = (peak - nearest(span as f64 * c.desired / 100.0)).clamp(low, high);
            let pre = peak - start;
            return Ok(Timing {
                index,
                start,
                peak,
                frames,
                pre,
                post: span - pre,
            });
        }
        if c.manual.is_some() || frames >= max {
            return Err(Conflict::NoRoom);
        }
        frames += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn context(frame: i32, fd: f64) -> Context {
        Context {
            cut: frame as f64 * fd,
            pointer: frame as f64 * fd,
            edit_frame: None,
            frame_duration: fd,
            first: 0,
            last: 1016,
            tempo: 1.0,
            desired: 50.,
            manual: Some(12),
            offset: 0,
            rule: Rule::Nearest,
        }
    }
    fn hit(frame: i32, fd: f64) -> Hit {
        Hit {
            time: frame as f64 * fd,
            confidence: 0.86,
            strength: 0.72,
            attack: 0.03,
            decay: 0.4,
        }
    }
    #[test]
    fn exact_frames_and_conflicts() -> Result<(), Conflict> {
        for fps in [
            24000. / 1001.,
            24.,
            25.,
            30000. / 1001.,
            30.,
            50.,
            60000. / 1001.,
            60.,
        ] {
            let fd = 1.0 / fps;
            for frame in [37, 153] {
                let mut ctx = context(frame, fd);
                let beats = [hit(frame + 2, fd)];
                for d in [-1, 0, 1] {
                    ctx.offset = d;
                    assert_eq!(plan(ctx, &beats)?.peak, frame + 2 + d);
                    assert_eq!(plan(ctx, &[]), Err(Conflict::NoNearby));
                }
                ctx.manual = Some(3);
                assert_eq!(plan(ctx, &beats), Err(Conflict::Invalid));
            }
        }
        Ok(())
    }
    #[test]
    fn cut_and_beat_must_both_fit() -> Result<(), Conflict> {
        let fd = 1001. / 30000.;
        let mut ctx = context(417, fd);
        ctx.edit_frame = Some(410);
        ctx.rule = Rule::Locked(0);
        let beats = [hit(417, fd)];
        let t = plan(ctx, &beats)?;
        assert_eq!(t.peak, 417);
        assert!(t.start < 410);
        ctx.manual = Some(8);
        assert_eq!(plan(ctx, &beats), Err(Conflict::NoRoom));
        ctx.rule = Rule::Locked(1);
        assert_eq!(plan(ctx, &beats), Err(Conflict::StaleLock));
        Ok(())
    }
    #[test]
    fn choosing_a_rule_is_explicit() -> Result<(), Conflict> {
        let fd = 1. / 30.;
        let mut ctx = context(120, fd);
        let beats = [
            Hit {
                confidence: 0.97,
                strength: 0.44,
                ..hit(121, fd)
            },
            hit(123, fd),
        ];
        assert_eq!(plan(ctx, &beats)?.peak, 121);
        ctx.rule = Rule::Strongest;
        assert_eq!(plan(ctx, &beats)?.peak, 123);
        assert_eq!(nearest(-4.5), -4);
        Ok(())
    }
}

#[cfg(test)]
mod event_clock_tests {
    use super::event_frame;

    #[test]
    fn exact_half_and_adjacent_samples() {
        for (sample, num, den, frame) in [
            (98400, 30, 1, 62),
            (27840, 25, 1, 15),
            (20020, 30000, 1001, 13),
        ] {
            let fd = f64::from(den) / f64::from(num);
            for delta in [-1, 0, 1] {
                let time = f64::from(sample + delta) / 48000.;
                assert_eq!(event_frame(time, fd), frame - i32::from(delta < 0));
            }
        }
        assert_eq!(event_frame(-2.05, 1. / 30.), -61);
    }
}
