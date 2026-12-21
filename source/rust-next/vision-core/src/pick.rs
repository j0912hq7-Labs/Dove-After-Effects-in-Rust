//! Pick a connected foreground region on the thumbnail's actual reference
//! frame. Following frames use only the last accepted mask and displacement.
//! A failed manual match never falls back to the largest foreground object.
#![forbid(unsafe_code)]
use super::{Fault, Result};

const OK: u32 = 0;
const MISS: u32 = 1;
const LOST: u32 = 2;
const AMBIGUOUS: u32 = 3;

#[derive(Default, Clone, Copy)]
struct Region {
    area: usize,
    sx: u64,
    sy: u64,
    distance: usize,
    overlap: usize,
    peak: u8,
}

impl Region {
    fn add(&mut self, x: usize, y: usize) {
        self.area += 1;
        self.sx += x as u64;
        self.sy += y as u64;
    }
    fn center(self) -> [usize; 2] {
        let n = self.area.max(1) as u64;
        [
            ((self.sx + n / 2) / n) as usize,
            ((self.sy + n / 2) / n) as usize,
        ]
    }
    fn merit(self, prev: Self, dx: isize, dy: isize, short: usize) -> Option<f64> {
        let ratio = self.area.min(prev.area) as f64 / self.area.max(prev.area) as f64;
        // A merge or split destroys the identity even if its centroid
        // happens to be close. Reject it instead of growing into a neighbour.
        if ratio < 0.55 {
            return None;
        }
        let [px, py] = prev.center();
        let [x, y] = self.center();
        let a = (x as isize - px as isize - dx) as f64;
        let b = (y as isize - py as isize - dy) as f64;
        let radius = (0.7 * (prev.area as f64).sqrt())
            .max((short as f64) * 0.055)
            .max(3.);
        let nearness = 1. - (a * a + b * b) / (radius * radius);
        let dice = 2. * self.overlap as f64 / (self.area + prev.area) as f64;
        if dice < 0.18 && (nearness < 0.5 || ratio < 0.72) {
            return None;
        }
        Some(0.6 * dice + 0.23 * nearness.max(0.) + 0.17 * ratio)
    }
}

fn visit(i: usize, w: usize, n: usize, mut take: impl FnMut(usize)) {
    if !i.is_multiple_of(w) {
        take(i - 1);
    }
    if i % w + 1 < w {
        take(i + 1);
    }
    if i >= w {
        take(i - w);
    }
    if i + w < n {
        take(i + w);
    }
}

fn gray(value: &[u8]) -> Result<u8> {
    let f = f32::from_le_bytes(value.try_into().map_err(|_| Fault::Length)?);
    if !f.is_finite() {
        return Err(Fault::Numeric);
    }
    // JS used Math.round(clamp(value)*255) after a three-sample median.
    // The same monotonic quantizer commutes with the median.
    Ok((f64::from(f).clamp(0., 1.) * 255.).round() as u8)
}

/// Extend only automatic tracking. Never invent alpha. Discard any soft
/// island still joined to a different opaque component beyond the original
/// antialias fringe. Along each accepted path allow at most three alpha
/// units of upward quantization noise above its weakest preceding sample.
/// The existing two pixel-index vectors and one byte/pixel map suffice.
fn auto_fringe(
    map: &mut [u8],
    raw: &[u8],
    w: usize,
    winner: &mut Vec<u32>,
    candidate: &mut Vec<u32>,
) -> Result<()> {
    let n = map.len();
    let short = w.min(n / w);
    let original = winner.len();
    let budget = (n / 6).min(original.saturating_mul(2));
    candidate.clear();
    // Visited pixels carry 128 + a capped path minimum.
    for &k in winner.iter() {
        let i = k as usize;
        map[i] = 128 + gray(&raw[i * 4..i * 4 + 4])?.min(127);
    }
    // Rejected cores were consumed by the original component finder.
    for (k, v) in map.iter().enumerate() {
        if *v == 0 && gray(&raw[k * 4..k * 4 + 4])? >= 128 {
            candidate.push(k as u32);
        }
    }
    let mut next = 0;
    while next < candidate.len() {
        let index = candidate[next] as usize;
        next += 1;
        visit(index, w, n, |k| {
            if (3..128).contains(&map[k]) {
                map[k] = 0;
                candidate.push(k as u32);
            }
        });
    }
    let mut start = 0;
    // Require an actual soft structure, not single-pixel quantization noise.
    // At two more antialias widths, at least one path must retain >= 1/16
    // opacity all the way from the original subject.
    let span = 2 * (short / 160 + 1).clamp(2, 6);
    let mut supported = false;
    for depth in 1..=short.div_ceil(3).clamp(8, 96) {
        let end = winner.len();
        for j in start..end {
            let index = winner[j] as usize;
            let ceiling = map[index] - 128;
            visit(index, w, n, |k| {
                let value = map[k];
                if (3..128).contains(&value) && value <= ceiling + 3 {
                    map[k] = 128 + ceiling.min(value);
                    winner.push(k as u32);
                }
            });
        }
        if depth == span {
            supported = winner[end..].iter().any(|&k| map[k as usize] >= 128 + 16);
            if !supported {
                break;
            }
        }
        if winner.len() - original > budget {
            // A broad, uncertain background never replaces the strict matte.
            winner.truncate(original);
            break;
        }
        if end == winner.len() {
            break;
        }
        start = end;
    }
    if !supported {
        winner.truncate(original);
    }
    Ok(())
}

/// Operation 9. Raw little-endian f32 saliency followed, for modes 2/3,
/// by an 8-bit mask. Mode 0 is legacy auto. Mode 1 uses a pixel x,y.
/// Modes 2 and 3 bias their offsets by w,h. Mode 3 permits soft auto edges.
/// Output is u8 alpha followed by status, count, area, cx, cy as LE u32.
pub(super) fn select(
    data: &[u8],
    w: usize,
    h: usize,
    x: usize,
    y: usize,
    mode: usize,
) -> Result<Vec<u8>> {
    let n = w * h;
    let soft_auto = mode == 3;
    let mode = if soft_auto { 2 } else { mode };
    if mode > 2 || (mode == 1 && (x >= w || y >= h)) || (mode == 2 && (x > 2 * w || y > 2 * h)) {
        return Err(Fault::Geometry);
    }
    if data.len() != (4 + usize::from(mode == 2)) * n {
        return Err(Fault::Length);
    }
    let (raw, prior) = data.split_at(4 * n);
    let mut map = Vec::with_capacity(n + 20);
    for f in raw.as_chunks::<4>().0 {
        map.push(gray(f)?);
    }
    let mut previous = Region::default();
    for (i, &v) in prior.iter().enumerate() {
        if v >= 128 {
            previous.add(i % w, i / w);
        }
    }
    let (dx, dy) = if mode == 2 {
        (x as isize - w as isize, y as isize - h as isize)
    } else {
        (0, 0)
    };
    let short = w.min(h);
    let radius = (short / 160).clamp(1, 6);
    let minimum = n.div_ceil(2000).max(4);
    let mut candidate = Vec::<u32>::new();
    let mut winner = Vec::<u32>::new();
    let mut best = Region::default();
    let (mut top, mut second) = (-1_f64, -1_f64);
    let mut count = 0_u32;
    for i in 0..n {
        if map[i] < 128 {
            continue;
        }
        candidate.clear();
        candidate.push(i as u32);
        let mut item = Region {
            distance: usize::MAX,
            peak: map[i],
            ..Region::default()
        };
        map[i] = 0;
        let mut cursor = 0;
        while cursor < candidate.len() {
            let ix = candidate[cursor] as usize;
            cursor += 1;
            let (u, v) = (ix % w, ix / w);
            item.add(u, v);
            if mode == 1 {
                item.distance = item
                    .distance
                    .min(u.abs_diff(x).pow(2) + v.abs_diff(y).pow(2));
            } else if mode == 2 {
                let (old_x, old_y) = ((u as isize - dx) as usize, (v as isize - dy) as usize);
                if old_x < w && old_y < h && prior[old_y * w + old_x] >= 128 {
                    item.overlap += 1;
                }
            }
            visit(ix, w, n, |j| {
                if map[j] >= 128 {
                    item.peak = item.peak.max(map[j]);
                    map[j] = 0;
                    candidate.push(j as u32);
                }
            });
        }
        let viable = item.area >= minimum && item.peak >= 153;
        if viable {
            count += 1;
        }
        let score = match mode {
            0 => item.area as f64,
            1 if viable && item.distance <= radius * radius => 1. / (1. + item.distance as f64),
            2 if viable && previous.area >= minimum => {
                let Some(score) = item.merit(previous, dx, dy, short) else {
                    continue;
                };
                score
            }
            _ => continue,
        };
        if score > top {
            second = top;
            top = score;
            best = item;
            std::mem::swap(&mut winner, &mut candidate);
        } else {
            second = second.max(score);
        }
    }
    let status = if mode == 1 && winner.is_empty() {
        MISS
    } else if mode == 2 && top < 0.265 {
        LOST
    } else if mode != 0 && second >= 0. && second >= 0.83 * top {
        AMBIGUOUS
    } else {
        OK
    };
    if status != OK {
        map.fill(0);
        best = Region::default();
    } else {
        // Auto preserves the old soft background byte-for-byte. In manual
        // mode retain the narrow anti-aliased fringe of this region only.
        if mode != 0 {
            let fringe = (short / 160 + 1).clamp(2, 6);
            let mut start = 0;
            for _ in 0..fringe {
                let end = winner.len();
                for pos in start..end {
                    let j = winner[pos] as usize;
                    visit(j, w, n, |k| {
                        if map[k] >= 3 {
                            map[k] = 0;
                            winner.push(k as u32);
                        }
                    });
                }
                if winner.len() == end {
                    break;
                }
                start = end;
            }
            if soft_auto {
                auto_fringe(&mut map, raw, w, &mut winner, &mut candidate)?;
            }
            map.fill(0);
        }
        for index in winner {
            let j = index as usize;
            map[j] = gray(&raw[j * 4..j * 4 + 4])?;
        }
    }
    let [cx, cy] = best.center();
    for v in [status, count, best.area as u32, cx as u32, cy as u32] {
        map.extend_from_slice(&v.to_le_bytes());
    }
    Ok(map)
}

#[cfg(test)]
mod tests {
    use super::*;
    const W: usize = 36;
    const H: usize = 18;
    const N: usize = W * H;
    fn frame(left: usize, right: usize) -> Vec<f32> {
        let mut m = vec![0.; N];
        if left > 0 {
            for y in 3..13 {
                m[y * W + left..y * W + left + 8].fill(0.9);
            }
        }
        if right > 0 {
            for y in 5..11 {
                m[y * W + right..y * W + right + 4].fill(0.8);
            }
        }
        m
    }
    fn pack(m: Vec<f32>, prior: &[u8]) -> Vec<u8> {
        let mut p = super::super::bytes(m);
        p.extend_from_slice(prior);
        p
    }
    fn value(t: &[u8], k: usize) -> u32 {
        let i = N + k * 4;
        u32::from_le_bytes([t[i], t[i + 1], t[i + 2], t[i + 3]])
    }
    #[test]
    fn automatic_fringe_has_local_support_and_does_not_connect_two_subjects() -> Result<()> {
        let mut m = frame(2, 27);
        for row in 5..=8 {
            for i in 0..8 {
                m[row * W + 10 + i] = 0.4 - i as f32 * 0.027;
            }
        }
        let prior = select(&pack(m.clone(), &[]), W, H, 5, 6, 1)?;
        let data = pack(m.clone(), &prior[..N]);
        let manual = select(&data, W, H, W, H, 2)?;
        let automatic = select(&data, W, H, W, H, 3)?;
        let far = W * 7 + 16;
        assert_eq!(manual[far], 0);
        assert_eq!(automatic[far], (m[far] * 255.0).round() as u8);
        assert_eq!(&automatic[N..], &manual[N..]);
        assert_eq!(automatic[W * 7 + 28], 0);
        // A low-alpha bridge to another solid component must not be grown.
        m[7 * W + 18..7 * W + 27].fill(0.15);
        let linked = select(&pack(m, &prior[..N]), W, H, W, H, 3)?;
        assert_eq!(linked[far], 0);
        assert_eq!(linked[7 * W + 28], 0);
        Ok(())
    }
    #[test]
    fn smaller_subject_with_its_own_soft_edge() -> Result<()> {
        let mut m = frame(2, 24);
        m[5 * W + 23] = 0.25;
        m[5 * W + 1] = 0.25;
        let raw = pack(m, &[]);
        let auto = select(&raw, W, H, 0, 0, 0)?;
        assert_eq!(value(&auto, 1), 2);
        assert_eq!(value(&auto, 2), 80);
        assert_eq!(auto[5 * W + 23], 64);
        assert_eq!(auto[5 * W + 24], 0);
        let b = select(&raw, W, H, 26, 8, 1)?;
        assert_eq!(value(&b, 0), OK);
        assert_eq!(value(&b, 1), 2);
        assert_eq!(b[5 * W + 23], 64);
        assert_eq!(b[5 * W + 24], 204);
        assert_eq!(b[5 * W + 1], 0);
        assert_eq!(b[5 * W + 2], 0);
        assert_eq!(value(&b, 2), 24);
        assert_eq!(value(&b, 3), 26);
        Ok(())
    }
    #[test]
    fn forward_and_backward_crossing_and_loss() -> Result<()> {
        let p = select(&pack(frame(2, 24), &[]), W, H, 26, 7, 1)?;
        let q = select(&pack(frame(2, 25), &p[..N]), W, H, W, H, 2)?;
        assert_eq!(value(&q, 0), OK);
        assert_eq!(value(&q, 3), 27);
        let r = select(&pack(frame(2, 23), &q[..N]), W, H, W - 2, H, 2)?;
        assert_eq!(value(&r, 0), OK);
        assert_eq!(value(&r, 3), 25);
        let lost = select(&pack(frame(2, 0), &r[..N]), W, H, W - 2, H, 2)?;
        assert_eq!(value(&lost, 0), LOST);
        assert!(lost[..N].iter().all(|v| *v == 0));
        let merged = select(&pack(frame(21, 0), &r[..N]), W, H, W, H, 2)?;
        assert_eq!(value(&merged, 0), LOST);
        Ok(())
    }
    #[test]
    fn reject_miss_speckle_ambiguity_and_nonfinite_values() -> Result<()> {
        let mut m = frame(2, 11);
        m[W - 1] = 1.;
        let data = pack(m, &[]);
        for (x, y, code) in [(10, 7, AMBIGUOUS), (35, 17, MISS), (35, 0, MISS)] {
            let out = select(&data, W, H, x, y, 1)?;
            assert_eq!(value(&out, 0), code);
            assert!(out[..N].iter().all(|v| *v == 0));
        }
        assert_eq!(select(&data, W, H, W, 0, 1), Err(Fault::Geometry));
        assert_eq!(select(&data, W, H, 0, 0, 2), Err(Fault::Length));
        let mut invalid = frame(0, 0);
        invalid[0] = f32::NAN;
        assert_eq!(
            select(&pack(invalid, &[]), W, H, 0, 0, 0),
            Err(Fault::Numeric)
        );
        Ok(())
    }
    #[test]
    fn all_four_corners_and_equal_auto_ties() -> Result<()> {
        let mut m = vec![0.; N];
        for y in [0, 1, H - 2, H - 1] {
            for x in [0, 1, W - 2, W - 1] {
                m[y * W + x] = 0.5 + 0.25;
            }
        }
        let data = pack(m, &[]);
        let auto = select(&data, W, H, 0, 0, 0)?;
        assert_eq!(auto[0], 191);
        assert_eq!(auto[N - 1], 0);
        for (x, y) in [(0, 0), (W - 1, 0), (0, H - 1), (W - 1, H - 1)] {
            let out = select(&data, W, H, x, y, 1)?;
            assert_eq!(value(&out, 1), 4);
            assert_eq!(out[y * W + x], 191);
        }
        Ok(())
    }
}
