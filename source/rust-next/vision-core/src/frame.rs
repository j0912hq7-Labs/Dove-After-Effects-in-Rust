//! Tile boundaries are in destination rows. Always use *global* pixel boundaries
//! for the box filter so an odd ratio or the last partial tile cannot move a seam.
#![forbid(unsafe_code)]
use super::{Fault, MAX_INPUT, Result};

#[derive(Clone, Copy)]
pub struct Tile {
    pub source: [usize; 2],
    pub target: [usize; 2],
    pub rows: [usize; 2],
    pub channels: usize,
    pub depth: usize,
    pub gain: f64,
}

impl Tile {
    pub fn region(self) -> Result<(usize, usize)> {
        let [sw, sh] = self.source;
        let [dw, dh] = self.target;
        let [first, end] = self.rows;
        if sw == 0
            || sh == 0
            || sw > 16384
            || sh > 16384
            || dw == 0
            || dh == 0
            || dw > 4096
            || dh > 4096
            || dw > sw
            || dh > sh
            || first >= end
            || end > dh
            || !(1..=4).contains(&self.channels)
            || !matches!(self.depth, 8 | 16)
            || !self.gain.is_finite()
            || self.gain <= 0.
            || self.gain > 65536.
        {
            return Err(Fault::Geometry);
        }
        let stride = sw * self.channels * (self.depth / 8);
        let start = (first * sh / dh) * stride;
        let stop = (end * sh / dh) * stride;
        if stop - start > MAX_INPUT || (end - first) * dw * 3 > MAX_INPUT {
            return Err(Fault::Budget);
        }
        Ok((start, stop))
    }
    pub fn resize(self, data: &[u8]) -> Result<Vec<u8>> {
        self.reduce::<false>(data, false)
    }
    /// AE saveFrameToPng stores colour multiplied by coverage over black.
    /// Keep gain separate, including over-white channels exceeding coverage.
    pub fn from_ae_capture(self, data: &[u8]) -> Result<Vec<u8>> {
        self.reduce::<false>(data, true)
    }
    /// Coverage is needed for two-shot registration. In pre-multiplied
    /// form RGB is the box-filtered black plate; alpha uses no exposure gain.
    pub fn anchor_tile(self, data: &[u8], premultiplied: bool) -> Result<Vec<u8>> {
        self.reduce::<true>(data, premultiplied)
    }
    fn reduce<const KEEP_ALPHA: bool>(self, data: &[u8], premultiplied: bool) -> Result<Vec<u8>> {
        let (start, end) = self.region()?;
        if data.len() != end - start {
            return Err(Fault::Length);
        }
        let [sw, sh] = self.source;
        let [dw, dh] = self.target;
        let [first, limit] = self.rows;
        let c = self.channels;
        let origin = first * sh / dh;
        let bytes = (limit - first) * dw * (3 + usize::from(KEEP_ALPHA));
        if bytes > MAX_INPUT {
            return Err(Fault::Budget);
        }
        let mut out = Vec::with_capacity(bytes);
        let max = if self.depth == 16 { 65535. } else { 255. };
        let gain = self.gain / max;
        let read = |i: usize| {
            if self.depth == 16 {
                f64::from(u16::from_le_bytes([data[2 * i], data[2 * i + 1]]))
            } else {
                f64::from(data[i])
            }
        };
        for y in first..limit {
            let y0 = y * sh / dh - origin;
            let y1 = (y + 1) * sh / dh - origin;
            for x in 0..dw {
                let x0 = x * sw / dw;
                let x1 = (x + 1) * sw / dw;
                let mut accum = [0_f64; 3];
                let mut coverage = 0.;
                for sy in y0..y1 {
                    for sx in x0..x1 {
                        let i = (sy * sw + sx) * c;
                        // Straight files still contribute alpha once. In an AE capture
                        // colour already includes alpha. Discard unassociated RGB at zero.
                        let alpha = if c == 4 || c == 2 {
                            let a = read(i + c - 1);
                            if premultiplied {
                                if a == 0. { 0. } else { 1. }
                            } else {
                                a / max
                            }
                        } else {
                            1.
                        };
                        if KEEP_ALPHA {
                            coverage += if c == 4 || c == 2 {
                                read(i + c - 1)
                            } else {
                                max
                            };
                        }
                        let r = read(i) * alpha;
                        accum[0] += r;
                        if c >= 3 {
                            accum[1] += read(i + 1) * alpha;
                            accum[2] += read(i + 2) * alpha;
                        } else {
                            accum[1] += r;
                            accum[2] += r;
                        }
                    }
                }
                let count = ((y1 - y0) * (x1 - x0)) as f64;
                out.extend(accum.map(|v| ((v / count * gain).min(1.) * 255.).round() as u8));
                if KEEP_ALPHA {
                    out.push((255. * coverage / (count * max)).round() as u8);
                }
            }
        }
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn gutter_free_4k() -> Result<()> {
        let tile = Tile {
            source: [2160, 3840],
            target: [576, 1024],
            rows: [0, 89],
            channels: 4,
            depth: 16,
            gain: 10.,
        };
        let mut offset = 0;
        for first in (0..1024).step_by(89) {
            let (a, b) = Tile {
                rows: [first, (first + 89).min(1024)],
                ..tile
            }
            .region()?;
            assert_eq!(a, offset);
            offset = b;
        }
        assert_eq!(offset, 2160 * 3840 * 8);
        assert_eq!(
            Tile {
                rows: [0, 1024],
                ..tile
            }
            .region(),
            Err(Fault::Budget)
        );
        Ok(())
    }
    #[test]
    fn capture_uses_coverage_once() -> Result<()> {
        let t = Tile {
            source: [2, 1],
            target: [2, 1],
            rows: [0, 1],
            channels: 4,
            depth: 8,
            gain: 1.,
        };
        let half = [128, 61, 32, 128, 129, 255, 99, 0];
        assert_eq!(t.from_ae_capture(&half)?, [128, 61, 32, 0, 0, 0]);
        assert_eq!(t.resize(&half)?, [64, 31, 16, 0, 0, 0]);
        let t16 = Tile {
            depth: 16,
            gain: 10.,
            ..t
        };
        let mixed: Vec<u8> = [3275_u16, 1965, 65, 32767, 19659, 3276, 6553, 65535]
            .into_iter()
            .flat_map(u16::to_le_bytes)
            .collect();
        assert_eq!(t16.from_ae_capture(&mixed)?, [127, 76, 3, 255, 127, 255]);
        let mono = Tile { channels: 2, ..t };
        assert_eq!(
            mono.from_ae_capture(&[73, 90, 192, 0])?,
            [73, 73, 73, 0, 0, 0]
        );
        Ok(())
    }
    #[test]
    fn alpha_only_once() -> Result<()> {
        let tile = Tile {
            source: [2, 1],
            target: [1, 1],
            rows: [0, 1],
            channels: 4,
            depth: 8,
            gain: 1.,
        };
        assert_eq!(
            tile.resize(&[255, 127, 0, 128, 255, 255, 255, 0])?,
            [64, 32, 0]
        );
        assert_eq!(tile.resize(&[1, 2]), Err(Fault::Length));
        Ok(())
    }
}
