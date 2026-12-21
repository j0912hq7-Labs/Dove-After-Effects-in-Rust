//! Local, stable luma ranks for the pixel-sort displacement field.
//! Input and output are straight, row-major RGB8. This module deliberately
//! has no AE, filesystem or Wasm imports and is shared with the vision worker.
//!
//! Every pixel stores the horizontal rank delta in R, the vertical one in G,
//! and its original luma in B. A displacement at a destination points from
//! the source to the destination. R/G = 128 means no displacement. The field
//! is sampled independently per axis; use G alone for a strict column sort.
const LIMIT: usize = 2048;
const MAX_DELTA: usize = 127;
const SHADOW: u8 = 32;

pub fn rank_map(rgb: &[u8], width: usize, height: usize) -> Option<Vec<u8>> {
    if !(1..=LIMIT).contains(&width)
        || !(1..=LIMIT).contains(&height)
        || rgb.len() != width * height * 3
    {
        return None;
    }
    let span = ((width.max(height) + 4) / 8).clamp(1, MAX_DELTA);
    let mut out = Vec::with_capacity(rgb.len());
    for &[r, g, b] in rgb.as_chunks::<3>().0 {
        let y = (54 * u16::from(r) + 183 * u16::from(g) + 19 * u16::from(b) + 128) >> 8;
        out.extend_from_slice(&[128, 128, y as u8]);
    }
    for y in 0..height {
        line(&mut out, y * width * 3, 3, width, 0, span);
    }
    for x in 0..width {
        line(&mut out, x * 3, 3 * width, height, 1, span);
    }
    Some(out)
}

fn line(out: &mut [u8], start: usize, stride: usize, count: usize, channel: usize, span: usize) {
    // Store luma in the high byte, original position in the low byte. This
    // gives ties their original order without per-run allocations.
    let mut order = [0u16; MAX_DELTA + 1];
    let mut i = 0;
    while i < count {
        let first = i;
        let mut ordered = true;
        while i < count && i - first <= span {
            let light = out[start + i * stride + 2];
            if light < SHADOW {
                break;
            }
            let n = i - first;
            order[n] = (u16::from(light) << 8) | n as u16;
            ordered &= n == 0 || order[n] > order[n - 1];
            i += 1;
        }
        if first == i {
            // A dark or transparent separator never joins two bright runs.
            i += 1;
        } else if !ordered {
            let run = &mut order[..i - first];
            run.sort_unstable();
            for (dest, &item) in run.iter().enumerate() {
                let origin = usize::from(item & 255);
                let distance = dest.abs_diff(origin);
                let offset = ((distance * MAX_DELTA + span / 2) / span) as u8;
                out[start + (first + dest) * stride + channel] = if dest >= origin {
                    128 + offset
                } else {
                    128 - offset
                };
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gray(levels: &[u8]) -> Vec<u8> {
        levels.iter().flat_map(|&y| [y, y, y]).collect()
    }

    fn source(dst: usize, v: u8, span: usize) -> usize {
        let difference = (f64::from(v) - 128.) * (span as f64) / 127.;
        (dst as isize - difference.round() as isize) as usize
    }

    #[test]
    fn rejects_bad_shape_before_allocation() {
        for (w, h) in [(0, 1), (2049, 1), (1, usize::MAX), (1, 2)] {
            assert!(rank_map(&[0; 3], w, h).is_none());
        }
        assert!(rank_map(&[0; 4], 1, 1).is_none());
        assert_eq!(rank_map(&[255; 3], 1, 1), Some(vec![128, 128, 255]));
        assert_eq!(rank_map(&[0; 3], 1, 1), Some(vec![128, 128, 0]));
    }

    #[test]
    fn stable_ties_and_shadow_separation() -> Result<(), &'static str> {
        let mut levels = [0u8; 40];
        levels[..10].copy_from_slice(&[218, 32, 64, 32, 31, 255, 99, 0, 53, 80]);
        for (w, h, channel) in [(40, 1, 0), (1, 40, 1)] {
            let image = gray(&levels);
            let map = rank_map(&image, w, h).ok_or("missing tie and shadow fixture")?;
            for (i, expected) in [1, 3, 2, 0, 4, 6, 5, 7, 8, 9].into_iter().enumerate() {
                assert_eq!(source(i, map[3 * i + channel], 5), expected);
                assert_eq!(map[3 * i + 1 - channel], 128);
                assert_eq!(map[3 * i + 2], levels[i]);
            }
        }
        Ok(())
    }

    #[test]
    fn both_axes_encode_a_bounded_permutation() -> Result<(), &'static str> {
        let w = 47;
        let h = 1024;
        let rgb: Vec<_> = (0..w * h * 3)
            .map(|i| ((i * 103 + i / 331) % 256) as u8)
            .collect();
        let out = rank_map(&rgb, w, h).ok_or("missing two-axis displacement field")?;
        for (lines, length, off, stride, ch) in [(h, w, w, 1, 0), (w, h, 1, w, 1)] {
            let mut expect = vec![0; length];
            let mut got = vec![0; length];
            for p in 0..lines {
                for i in 0..length {
                    let index = 3 * (p * off + i * stride);
                    expect[i] = out[index + 2];
                    got[i] = source(i, out[index + ch], 127);
                    assert!(got[i] < length);
                    assert!(i.abs_diff(got[i]) <= 127);
                    if expect[i] < SHADOW {
                        assert_eq!(i, got[i]);
                    }
                }
                let mut pos = 0;
                while pos < length {
                    let head = pos;
                    while pos < length && pos - head <= 127 && expect[pos] >= SHADOW {
                        pos += 1;
                    }
                    if head == pos {
                        pos += 1;
                    } else {
                        let mut sorted: Vec<_> = (head..pos).collect();
                        sorted.sort_by_key(|i| expect[*i]);
                        assert_eq!(got[head..pos], sorted);
                    }
                }
            }
        }
        assert_eq!(Some(out), rank_map(&rgb, w, h));
        Ok(())
    }
}
