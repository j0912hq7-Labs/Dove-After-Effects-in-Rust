//! Exact source clock. JS validates WAV/AIFF chunks before copying a single
//! bounded interleaved PCM span here. Rust repeats the shape/value checks.
#[derive(Debug, Copy, Clone)]
pub struct Format {
    pub rate: u32,
    pub channels: usize,
    pub bits: u32,
    pub little: bool,
    pub float: bool,
}

pub const LIMIT_BYTES: usize = 32 * 1024 * 1024;

impl Format {
    pub fn decode(self, input: &[u8]) -> Result<Vec<Vec<f32>>, String> {
        if !(8_000..=96_000).contains(&self.rate)
            || !(1..=8).contains(&self.channels)
            || !matches!(self.bits, 16 | 24 | 32)
            || self.float && self.bits != 32
        {
            return Err("Unsupported PCM format".into());
        }
        let bytes = (self.bits / 8) as usize;
        let stride = bytes * self.channels;
        let n = input.len() / stride;
        if input.len() > LIMIT_BYTES
            || n == 0
            || n > 10 * self.rate as usize
            || !input.len().is_multiple_of(stride)
        {
            return Err("Invalid PCM byte count".into());
        }
        let mut tracks: Vec<Vec<f32>> = (0..self.channels)
            .map(|_| crate::audio::zeroes(n, 1))
            .collect::<Result<_, _>>()?;
        let signed_scale = 1.0 / 2_147_483_648.0_f32;
        for (i, frame) in input.chunks_exact(stride).enumerate() {
            for (channel, a) in tracks.iter_mut().zip(frame.chunks_exact(bytes)) {
                // Sign-extend using the high bits in i32 for every integer depth.
                channel[i] = match (self.bits, self.little, self.float) {
                    (16, true, _) => i16::from_le_bytes([a[0], a[1]]) as f32 / 32768.0,
                    (16, false, _) => i16::from_be_bytes([a[0], a[1]]) as f32 / 32768.0,
                    (24, true, _) => {
                        i32::from_le_bytes([0, a[0], a[1], a[2]]) as f32 * signed_scale
                    }
                    (24, false, _) => {
                        i32::from_be_bytes([a[0], a[1], a[2], 0]) as f32 * signed_scale
                    }
                    (_, true, false) => {
                        i32::from_le_bytes([a[0], a[1], a[2], a[3]]) as f32 * signed_scale
                    }
                    (_, false, false) => {
                        i32::from_be_bytes([a[0], a[1], a[2], a[3]]) as f32 * signed_scale
                    }
                    (_, little, true) => {
                        let word = [a[0], a[1], a[2], a[3]];
                        let v = if little {
                            f32::from_le_bytes(word)
                        } else {
                            f32::from_be_bytes(word)
                        };
                        if !v.is_finite() || v.abs() > 16.0 {
                            return Err("Invalid or unbounded PCM sample.".into());
                        }
                        v
                    }
                };
            }
        }
        Ok(tracks)
    }
}
