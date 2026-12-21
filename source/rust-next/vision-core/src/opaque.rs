//! Check the alpha plane of a non-interlaced RGBA PNG while the rows are
//! still filtered. RGB and alpha have independent predictors. By induction, if
//! every previous alpha byte was 255, the filtered residual below is the only
//! one that can encode another 255. Both bytes must match for 16-bit alpha.
use super::{Fault, Request, Result};

pub(super) fn rows(req: Request, data: &[u8]) -> Result<Vec<u8>> {
    let Request {
        w,
        h,
        channels,
        depth,
        first,
        end,
        ..
    } = req;
    if w == 0
        || h == 0
        || w > 16384
        || h > 16384
        || channels != 4
        || !matches!(depth, 8 | 16)
        || first >= end
        || end > h
    {
        return Err(Fault::Geometry);
    }
    let width = depth / 8;
    let bpp = channels * width;
    let stride = w * bpp + 1;
    if stride.checked_mul(end - first) != Some(data.len()) {
        return Err(Fault::Length);
    }
    for (row, line) in data.chunks_exact(stride).enumerate() {
        let top = first == 0 && row == 0;
        let (head, tail) = match line[0] {
            0 => (255, 255),
            1 => (255, 0),
            2 if top => (255, 255),
            2 => (0, 0),
            3 if top => (255, 128),
            3 => (128, 0),
            4 if top => (255, 0),
            4 => (0, 0),
            _ => return Err(Fault::Command),
        };
        for (index, pixel) in line[1..].chunks_exact(bpp).enumerate() {
            let expected = if index == 0 { head } else { tail };
            if pixel[bpp - 1] != expected || (width == 2 && pixel[bpp - 2] != expected) {
                return Ok(vec![0]);
            }
        }
    }
    Ok(vec![1])
}

#[cfg(test)]
mod tests {
    use super::*;

    // Independent PNG forward filtering. Exercise unrelated colour planes,
    // both alpha bytes, and a split that starts below the first scanline.
    fn encode(req: Request, filter: u8) -> Vec<u8> {
        let bpp = req.depth / 2;
        let mut out = Vec::new();
        for y in req.first..req.end {
            out.push(filter);
            for x in 0..req.w {
                for c in 0..bpp {
                    if c < 3 * req.depth / 8 {
                        out.push((c * 83 + x * 7 + y * 19) as u8);
                        continue;
                    }
                    let a: i32 = if x > 0 { 255 } else { 0 };
                    let b: i32 = if y > 0 { 255 } else { 0 };
                    let d: i32 = a.min(b);
                    let pred = match filter {
                        0 => 0,
                        1 => a,
                        2 => b,
                        3 => (a + b) / 2,
                        _ => {
                            let p = a + b - d;
                            [a, b, d]
                                .into_iter()
                                .min_by_key(|z| (p - z).abs())
                                .unwrap_or(0)
                        }
                    };
                    out.push((255 - pred) as u8);
                }
            }
        }
        out
    }
    fn req(depth: usize, first: usize, end: usize) -> Request {
        Request {
            op: 13,
            w: 37,
            h: 5,
            channels: 4,
            depth,
            first,
            end,
            ..Request::default()
        }
    }
    #[test]
    fn alpha_residuals_are_exact_for_every_filter_and_row_boundary() {
        for filter in 0..=4 {
            for depth in [8, 16] {
                for (start, end) in [(0, 5), (0, 1), (1, 4), (4, 5)] {
                    let r = req(depth, start, end);
                    let mut buf = encode(r, filter);
                    assert_eq!(rows(r, &buf), Ok(vec![1]));
                    let stride = 1 + r.w * depth / 2;
                    for j in 0..end - start {
                        for x in [0, 1, 23, 36] {
                            for byte in 0..depth / 8 {
                                let i = j * stride + (x + 1) * depth / 2 - byte;
                                buf[i] ^= 1;
                                assert_eq!(rows(r, &buf), Ok(vec![0]));
                                buf[i] ^= 1;
                            }
                        }
                    }
                }
            }
        }
    }
    #[test]
    fn ambiguous_geometry_or_incomplete_rows_never_prove_coverage() {
        let r = req(8, 0, 1);
        let mut buf = encode(r, 1);
        assert_eq!(rows(r, &buf[1..]), Err(Fault::Length));
        buf[0] = 5;
        assert_eq!(rows(r, &buf), Err(Fault::Command));
        for v in [
            req(8, 1, 1),
            req(32, 0, 1),
            req(8, 0, 6),
            Request { w: usize::MAX, ..r },
            Request { channels: 3, ..r },
        ] {
            assert_eq!(rows(v, &buf), Err(Fault::Geometry));
        }
    }
}
