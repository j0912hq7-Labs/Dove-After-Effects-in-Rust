//! No RGB transform is applied. Reorder ARGB into tightly packed RGBA,
//! preserving signed zero, negative values, HDR and the native sample bits.
use crate::{
    ae,
    error::{Fault, Result, ensure},
    model::{Depth, Shape},
};
use serde::Serialize;
use std::{
    marker::PhantomData,
    mem::{offset_of, size_of},
    slice,
};

const _: () = {
    assert!(
        size_of::<ae::PF_Pixel8>() == 4
            && size_of::<ae::PF_Pixel16>() == 8
            && size_of::<ae::PF_PixelFloat>() == 16
    );
    assert!(
        offset_of!(ae::PF_Pixel8, alpha) == 0
            && offset_of!(ae::PF_Pixel8, red) == 1
            && offset_of!(ae::PF_Pixel8, green) == 2
            && offset_of!(ae::PF_Pixel8, blue) == 3
    );
    assert!(
        offset_of!(ae::PF_Pixel16, alpha) == 0
            && offset_of!(ae::PF_Pixel16, red) == 2
            && offset_of!(ae::PF_Pixel16, green) == 4
            && offset_of!(ae::PF_Pixel16, blue) == 6
    );
    assert!(
        offset_of!(ae::PF_PixelFloat, alpha) == 0
            && offset_of!(ae::PF_PixelFloat, red) == 4
            && offset_of!(ae::PF_PixelFloat, green) == 8
            && offset_of!(ae::PF_PixelFloat, blue) == 12
    );
    assert!(cfg!(target_endian = "little"));
};

pub(crate) struct Rows<'a> {
    base: *const u8,
    pub shape: Shape,
    pub step: usize,
    borrowed: PhantomData<&'a [u8]>,
}
impl<'a> Rows<'a> {
    /// # Safety
    /// The pointer is borrowed from the checked-out CPU world belonging to
    /// owner. It must cover each indicated visible scanline until owner drops.
    // SAFETY: The receipt must keep all visible pixels initialized and readable until drop.
    pub(crate) unsafe fn borrowed<T>(
        _owner: &'a T,
        base: *const u8,
        shape: Shape,
        step: usize,
    ) -> Result<Self> {
        ensure!(!base.is_null(), "null world data")?;
        shape.validate_stride(step)?;
        Ok(Self {
            base,
            shape,
            step,
            borrowed: PhantomData,
        })
    }
    pub(crate) fn get(&self, row: usize) -> Result<&[u8]> {
        ensure!(row < self.shape.height, "row outside frame")?;
        // SAFETY: Row and stride were bounded, total host span <= MAX_JOB.
        // Borrowed allocation and lifetime follow the live frame receipt.
        // Row padding may be uninitialized, so only visible bytes are read.
        Ok(unsafe { slice::from_raw_parts(self.base.add(row * self.step), self.shape.row()) })
    }
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub(crate) struct Stats {
    pub min: [f64; 4],
    pub max: [f64; 4],
    pub alpha_zero: u64,
    pub alpha_partial: u64,
    pub alpha_outside: u64,
    pub negative_rgb: u64,
    pub hdr_rgb: u64,
}
impl Default for Stats {
    fn default() -> Self {
        Self {
            min: [f64::MAX; 4],
            max: [f64::MIN; 4],
            alpha_zero: 0,
            alpha_partial: 0,
            alpha_outside: 0,
            negative_rgb: 0,
            hdr_rgb: 0,
        }
    }
}
impl Stats {
    fn observe(&mut self, values: [f64; 4]) {
        for (i, v) in values.iter().enumerate() {
            self.min[i] = self.min[i].min(*v);
            self.max[i] = self.max[i].max(*v);
        }
        let [r, g, b, a] = values;
        self.alpha_zero += u64::from(a == 0.);
        self.alpha_partial += u64::from(a > 0. && a < 1.);
        self.alpha_outside += u64::from(!(0.0..=1.0).contains(&a));
        self.negative_rgb += u64::from(r < 0. || g < 0. || b < 0.);
        self.hdr_rgb += u64::from(r > 1. || g > 1. || b > 1.);
    }
}

#[derive(Default, Serialize, Debug, PartialEq)]
pub(crate) struct MatteCheck {
    pub samples: u64,
    pub alpha_mismatch: u64,
    pub color_mismatch: u64,
    pub max_alpha_error: f64,
    pub max_color_error: f64,
}
impl MatteCheck {
    fn compare(&mut self, straight: [f64; 4], black: [f64; 4], depth: Depth) {
        let delta = (black[3] - straight[3]).abs();
        let allowance = if depth == Depth::F32 {
            2e-6
        } else {
            1. / depth.white()
        };
        self.samples += 1;
        self.max_alpha_error = self.max_alpha_error.max(delta);
        self.alpha_mismatch += u64::from(delta > allowance);
        let mut bad = false;
        for i in 0..3 {
            let expected = straight[i] * straight[3];
            let error = (black[i] - expected).abs();
            // Two integer code values cover unpremultiplication and rounding.
            let limit = if depth == Depth::F32 {
                2e-5 * expected.abs().max(1.)
            } else {
                2. * allowance
            };
            self.max_color_error = self.max_color_error.max(error);
            bad |= error > limit;
        }
        self.color_mismatch += u64::from(bad);
    }
    pub(crate) fn passes(&self) -> bool {
        self.samples > 0 && self.alpha_mismatch == 0 && self.color_mismatch == 0
    }
}

fn rgba(bytes: &[u8], depth: Depth) -> Result<[f64; 4]> {
    let mut values = [0.; 4];
    for (value, channel) in values.iter_mut().zip(bytes.chunks_exact(depth.unit())) {
        *value = match depth {
            Depth::U8 => f64::from(channel[0]) / 255.,
            Depth::U16Ae => f64::from(u16::from_le_bytes([channel[0], channel[1]])) / depth.white(),
            Depth::F32 => f64::from(f32::from_le_bytes([
                channel[0], channel[1], channel[2], channel[3],
            ])),
        };
        if !value.is_finite() {
            return Err(Fault::new("non-finite host sample"));
        }
    }
    Ok(values)
}

pub(crate) fn reorder(
    argb: &[u8],
    dst: &mut [u8],
    depth: Depth,
    stats: &mut Stats,
    mut pair: Option<(&[u8], &mut MatteCheck)>,
) -> Result<()> {
    let step = depth.unit();
    let pixel = step * 4;
    ensure!(
        !argb.is_empty()
            && argb.len().is_multiple_of(pixel)
            && argb.len() == dst.len()
            && pair.as_ref().is_none_or(|(r, _)| r.len() == dst.len()),
        "row shape mismatch",
    )?;
    for (i, (src, out)) in argb
        .chunks_exact(pixel)
        .zip(dst.chunks_exact_mut(pixel))
        .enumerate()
    {
        out[..3 * step].copy_from_slice(&src[step..]);
        out[3 * step..].copy_from_slice(&src[..step]);
        let sample = rgba(out, depth)?;
        stats.observe(sample);
        if let Some((straight, metric)) = pair.as_mut() {
            metric.compare(
                rgba(&straight[i * pixel..(i + 1) * pixel], depth)?,
                sample,
                depth,
            );
        }
    }
    Ok(())
}
