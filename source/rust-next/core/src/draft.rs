//! Small 8-bit monitor for a direct additive or screen flash. Both the
//! untouched image and a verified AE render of the current setting are needed.
//! The result is a drag aid only and must never be written to the project.
use std::cell::RefCell;
const CAP: usize = 262_144;
const SIDE: usize = 1_280;
const UNIT: f32 = 255.0;

#[derive(Clone, Copy, Debug, PartialEq)]
struct Light {
    amount: f32,
    flash: f32,
    bloom: f32,
    screen: bool,
    rgb: [f32; 3],
}
impl Light {
    fn from_args(x: [f32; 7]) -> Option<Self> {
        let [amount, flash, bloom, mode, r, g, b] = x;
        if !(0.0..=200.0).contains(&amount)
            || !(0.0..=100.0).contains(&flash)
            || !(0.0..=100.0).contains(&bloom)
            || (mode != 0.0 && mode != 1.0)
            || ![r, g, b].into_iter().all(|v| (0.0..=1.0).contains(&v))
        {
            return None;
        }
        Some(Self {
            amount,
            flash,
            bloom,
            screen: mode == 1.0,
            rgb: [r, g, b],
        })
    }
    fn flare(self) -> f32 {
        (self.amount * (self.flash * 0.000075)).min(1.0)
    }
    fn glow(self) -> f32 {
        let x = self.bloom * 0.01;
        self.amount * 0.01 * 0.63 * x * (0.48 + 0.52 * x)
    }
    fn add(self) -> [f32; 3] {
        let opacity = (self.flare() * UNIT).round();
        self.rgb
            .map(|x| ((x * UNIT).round() * opacity / UNIT).round())
    }
}

#[derive(Default)]
struct Proof {
    width: usize,
    height: usize,
    original: Vec<u8>,
    confirmed: Vec<u8>,
    output: Vec<u8>,
    blur: Vec<f32>,
    line: Vec<f32>,
    seed: Option<Light>,
}
fn intensity(x: f32) -> f32 {
    x.clamp(0.0, UNIT)
}
fn add_flash(scene: u8, flux: f32, screen: bool) -> f32 {
    let x = scene as f32;
    if screen {
        (x + flux * (1.0 - x / UNIT)).round()
    } else {
        (x + flux).min(UNIT)
    }
}
fn blur_line(src: &[f32], dst: &mut [f32], w: usize, h: usize, r: usize, vertical: bool) {
    let (n, m, step, skip) = if vertical { (h, w, w, 1) } else { (w, h, 1, w) };
    let scale = 1.0 / (2 * r + 1) as f32;
    for j in 0..m {
        let o = j * skip;
        let mut sum = 0.0_f32;
        for t in 0..=r {
            sum += src[o + t * step];
        }
        for i in 0..n {
            dst[o + i * step] = sum * scale;
            let add = if i + r + 1 < n {
                src[o + (i + r + 1) * step]
            } else {
                0.
            };
            let sub = if i >= r { src[o + (i - r) * step] } else { 0. };
            sum += add - sub;
        }
    }
}
fn radius(w: usize, h: usize, scale: f32) -> usize {
    ((w as f32 * scale).round() as usize).clamp(1, w.min(h) - 1)
}
impl Proof {
    fn scatter(&mut self, c: usize, pad: usize) {
        let w = self.width + 2 * pad;
        let h = self.height + 2 * pad;
        // Glow is zero outside the image, but energy scattered past an
        // edge in pass one can still enter pass two. Keep that halo on
        // both axes until the last pass. The source RGBA never expands.
        self.blur.fill(0.);
        for (src, row) in self
            .output
            .chunks_exact(self.width * 4)
            .zip(self.blur.chunks_exact_mut(w).skip(pad))
        {
            for (pixel, d) in src.as_chunks::<4>().0.iter().zip(&mut row[pad..]) {
                let value = pixel[c] as f32;
                *d = UNIT * ((value - 160.0) / 32.0 + 0.5).clamp(0.0, 1.0);
            }
        }
        for r in [radius(self.width, self.height, 0.017), pad] {
            blur_line(&self.blur, &mut self.line, w, h, r, false);
            blur_line(&self.line, &mut self.blur, w, h, r, true);
        }
    }
    fn resize(&mut self, w: usize, h: usize) -> bool {
        self.seed = None;
        self.width = 0;
        self.height = 0;
        if !(16..=SIDE).contains(&w) || !(16..=SIDE).contains(&h) || w * h > CAP {
            return false;
        }
        let n = w * h;
        self.original.resize(4 * n, 0);
        self.confirmed.resize(4 * n, 0);
        self.output.resize(4 * n, 0);
        // A caller which abandoned a partial decode must not reuse old data.
        self.original.fill(0);
        self.confirmed.fill(0);
        let pad = radius(w, h, 0.010);
        let plane = (w + 2 * pad) * (h + 2 * pad);
        self.line.resize(plane, 0.);
        self.blur.resize(plane, 0.);
        self.width = w;
        self.height = h;
        true
    }
    fn accept(&mut self, model: Light) -> bool {
        self.seed = None;
        if self.width == 0
            || self
                .original
                .as_chunks::<4>()
                .0
                .iter()
                .zip(self.confirmed.as_chunks::<4>().0.iter())
                .any(|(x, y)| x[3] != 255 || y[3] != 255)
        {
            return false;
        }
        self.draw(model);
        let mut sum = 0usize;
        let mut far = 0usize;
        for (p, q) in self.confirmed.iter().zip(&self.output) {
            let magnitude = p.abs_diff(*q) as usize;
            sum += magnitude;
            if magnitude > 16 {
                far += 1;
            }
        }
        // Decline drafts for a different shot, custom compositing, mismatched
        // transfer or a layer whose fresh reference cannot be approximated.
        let channels = self.width * self.height * 3;
        if sum > channels * 4 || far * 100 > channels * 4 {
            return false;
        }
        self.seed = Some(model);
        true
    }
    fn render(&mut self, amount: f32, flash: f32, bloom: f32) -> bool {
        let Some(seed) = self.seed else { return false };
        let Some(x) = Light::from_args([
            amount,
            flash,
            bloom,
            if seed.screen { 1.0 } else { 0.0 },
            seed.rgb[0],
            seed.rgb[1],
            seed.rgb[2],
        ]) else {
            return false;
        };
        let delta = usize::from(seed.amount != amount)
            + usize::from(seed.flash != flash)
            + usize::from(seed.bloom != bloom);
        // The endpoint is the actual captured image. Avoid drift on a return
        // to the reference. Multi-field edits and structural changes go to AE.
        if delta == 0 {
            self.output.copy_from_slice(&self.confirmed);
            return true;
        }
        if delta != 1 {
            return false;
        }
        if x.amount == 0.0 {
            self.output.copy_from_slice(&self.original);
            return true;
        }
        // A large gain without a usable reference can visibly misstate the
        // falloff of AE's native glow. Keep the last labelled frame instead.
        let anchored = seed.bloom != bloom && seed.glow() >= 0.085;
        if x.glow() > 0.20 && !anchored {
            return false;
        }
        self.draw(x);
        true
    }
    fn draw(&mut self, x: Light) {
        let glow = x.glow();
        let add = x.add();
        let n = self.width * self.height;
        for i in 0..n {
            for (c, v) in add.iter().enumerate() {
                let j = i * 4 + c;
                self.output[j] = add_flash(self.original[j], *v, x.screen) as u8;
            }
            self.output[i * 4 + 3] = 255;
        }
        if glow == 0.0 {
            return;
        }
        let anchor = self.seed;
        let compensation = anchor.is_some_and(|b| b.bloom != x.bloom && b.glow() >= 0.085);
        let ratio = if compensation {
            anchor.map_or(1.0, |b| glow / b.glow())
        } else {
            1.0
        };
        let pad = radius(self.width, self.height, 0.010);
        let stride = self.width + 2 * pad;
        for c in 0..3 {
            self.scatter(c, pad);
            for (i, light) in self
                .blur
                .chunks_exact(stride)
                .skip(pad)
                .take(self.height)
                .flat_map(|row| &row[pad..pad + self.width])
                .enumerate()
            {
                let j = i * 4 + c;
                let scene = self.output[j] as f32;
                let measured = self.confirmed[j] as f32;
                let approx = scene + glow * light;
                let value = if compensation {
                    if measured < UNIT {
                        scene + (measured - scene).max(0.0) * ratio
                    } else if ratio >= 1.0 {
                        UNIT
                    } else {
                        approx.max(scene + (UNIT - scene) * ratio)
                    }
                } else {
                    approx
                };
                self.output[j] = intensity(value).round() as u8;
            }
        }
    }
}
thread_local! {
    static FRAME:RefCell<Proof>=RefCell::new(Proof::default());
}
// The CEP presentation lane owns a separate WASM instance. It only borrows
// JS array views across a single synchronous call. The control worker and
// the host journal never consume pixels from this memory.
#[unsafe(no_mangle)]
pub extern "C" fn dove_draft_open(w: usize, h: usize) -> *mut u8 {
    FRAME.with_borrow_mut(|f| {
        if f.resize(w, h) {
            f.original.as_mut_ptr()
        } else {
            std::ptr::null_mut()
        }
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn dove_draft_confirmed() -> *mut u8 {
    FRAME.with_borrow_mut(|f| {
        if f.width == 0 {
            std::ptr::null_mut()
        } else {
            f.confirmed.as_mut_ptr()
        }
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn dove_draft_bind(m: f32, f: f32, b: f32, s: f32, r: f32, g: f32, z: f32) -> i32 {
    FRAME.with_borrow_mut(|v| {
        v.seed = None;
        i32::from(Light::from_args([m, f, b, s, r, g, z]).is_some_and(|q| v.accept(q)))
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn dove_draft_draw(master: f32, flash: f32, bloom: f32) -> *const u8 {
    FRAME.with_borrow_mut(|v| {
        if v.render(master, flash, bloom) {
            v.output.as_ptr()
        } else {
            std::ptr::null()
        }
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn dove_draft_clear() {
    FRAME.with_borrow_mut(|v| *v = Proof::default());
}

#[cfg(test)]
mod tests {
    use super::*;
    fn make() -> (Proof, Light) {
        let mut q = Proof::default();
        assert!(q.resize(24, 18));
        let Some(s) = Light::from_args([100.0, 55.0, 30.0, 0.0, 1.0, 0.95, 0.88]) else {
            panic!("fixture")
        };
        for (i, buf) in q.original.as_chunks_mut::<4>().0.iter_mut().enumerate() {
            buf.copy_from_slice(&[i as u8, (i / 3) as u8, 155, 255]);
        }
        q.draw(s);
        q.confirmed.copy_from_slice(&q.output);
        assert!(q.accept(s));
        (q, s)
    }
    #[test]
    fn cancel_return_and_zero() {
        let (mut q, s) = make();
        let raw = q.original.clone();
        let exact = q.confirmed.clone();
        assert!(q.render(5.0, s.flash, s.bloom));
        assert_ne!(q.output, exact);
        assert!(q.render(0.0, s.flash, s.bloom));
        assert_eq!(q.output, raw);
        assert!(q.render(s.amount, s.flash, s.bloom));
        assert_eq!(q.output, exact);
        assert!(!q.render(20.0, 0.0, s.bloom));
        assert_eq!(q.original, raw);
        assert!(!q.render(f32::NAN, s.flash, s.bloom));
        assert!(!q.render(201.0, s.flash, s.bloom));
    }
    #[test]
    fn limited_and_fresh() {
        let (mut q, _) = make();
        for (w, h) in [
            (0, 128),
            (usize::MAX, 600),
            (127, 1),
            (2160, 3840),
            (999, 999),
        ] {
            assert!(!q.resize(w, h));
            assert!(!q.render(5.0, 55.0, 30.0));
        }
        assert!(q.resize(135, 240));
        assert!(q.original.iter().all(|x| *x == 0));
        assert!(!q.render(5.0, 55.0, 30.0));
    }
    #[test]
    fn reject_translucent_and_stale() {
        let (mut q, s) = make();
        q.original[15] = 254;
        assert!(!q.accept(s));
        q.original[15] = 255;
        q.confirmed[19] = 0;
        assert!(!q.accept(s));
        q.confirmed.fill(255);
        assert!(!q.accept(s));
        assert!(!q.render(10.0, s.flash, s.bloom));
    }
    #[test]
    fn opaque_signals_stay_opaque() {
        let (mut q, s) = make();
        let f = s.add();
        assert_eq!(f, [105.0, 100.0, 92.0]);
        assert!(q.render(100.0, 55.0, 100.0));
        assert!(q.output.chunks(4).all(|b| b[3] == 255));
        assert!(q.render(100.0, 55.0, 1.0));
        let lo = q.output.clone();
        for x in [1.0, 2.0, 10.0, 50.0, 91.0, 100.0] {
            assert!(q.render(100.0, 55.0, x));
            assert!(q.output.iter().zip(&lo).all(|(a, b)| a >= b));
        }
    }
    #[test]
    fn coloured_highlights_do_not_bleed_into_unlit_channels() {
        let (mut q, mut s) = make();
        s.flash = 0.0;
        for colour in [
            [115, 191, 75, 255],
            [179, 111, 42, 255],
            [70, 21, 194, 255],
            [65, 88, 94, 255],
        ] {
            q.seed = None;
            for px in q.original.as_chunks_mut::<4>().0.iter_mut() {
                px.copy_from_slice(&colour);
            }
            q.draw(s);
            // Two radius-one passes integrate [1,2,3,2,1]/9 on each axis.
            // A constant picture has no light source beyond the image.
            let edge = |i: usize, n: usize| match i.min(n - 1 - i) {
                0 => 6.0 / 9.,
                1 => 8.0 / 9.,
                _ => 1.0,
            };
            for (k, px) in q.output.as_chunks::<4>().0.iter().enumerate() {
                let contribution =
                    (s.glow() * UNIT * edge(k % q.width, q.width) * edge(k / q.width, q.height))
                        .round() as u8;
                for i in 0..3 {
                    assert_eq!(
                        px[i],
                        colour[i] + if colour[i] >= 176 { contribution } else { 0 }
                    );
                }
                assert_eq!(px[3], 255);
            }
        }
    }
    #[test]
    fn constant_border_and_impulse() {
        for vertical in [false, true] {
            let mut pixels = vec![1.0; 35];
            let mut dst = vec![0.0; 35];
            blur_line(&pixels, &mut dst, 7, 5, 2, vertical);
            assert!((dst[0] - 0.6).abs() < 1e-6);
            assert!((dst[17] - 1.0).abs() < 1e-6);
            assert!((dst[34] - 0.6).abs() < 1e-6);
            pixels.fill(0.0);
            pixels[17] = 1.0;
            blur_line(&pixels, &mut dst, 7, 5, 1, vertical);
            assert!((dst.iter().sum::<f32>() - 1.0).abs() < 1e-6);
        }
    }
    #[test]
    fn halo_matches_full_precision_reference_on_small_and_short_grids() {
        // Independent brute-force convolution. Both the first and last
        // pixel include part of the first-pass halo outside the image.
        fn kernel(d: isize, r: isize, s: isize) -> f32 {
            let n = (-s..=s).filter(|&u| (d - u).abs() <= r).count();
            n as f32 / ((2 * r + 1) * (2 * s + 1)) as f32
        }
        for (w, h) in [(16, 16), (135, 240), (320, 17), (1280, 16), (17, 998)] {
            let mut q = Proof::default();
            assert!(q.resize(w, h));
            let r = radius(w, h, 0.017);
            let s = radius(w, h, 0.010);
            for (x, y) in [(0, 0), (w - 1, h - 1), (w / 2, h / 2), (2, h - 2)] {
                q.output.fill(0);
                q.output[(x + y * w) * 4 + 1] = 255;
                q.scatter(1, s);
                for (yy, xx) in [
                    (y, x),
                    (0, 0),
                    (0, 1),
                    (h - 1, w - 1),
                    (h / 2, w / 2),
                    (y, (x + 1).min(w - 1)),
                ] {
                    let k = |z| kernel(z, r as isize, s as isize);
                    let expected = UNIT * k(xx as isize - x as isize) * k(yy as isize - y as isize);
                    let got = q.blur[(yy + s) * (w + 2 * s) + xx + s];
                    assert!(
                        (got - expected).abs() < 0.0001,
                        "{w}x{h} expected {expected} got {got}"
                    );
                }
                q.scatter(0, s);
                assert!(q.blur.iter().all(|&v| v == 0.));
            }
        }
    }
    #[test]
    fn padding_is_bounded_and_reused_across_drag_values() {
        let (mut q, mut s) = make();
        for w in 16..=SIDE {
            let h = (CAP / w).min(SIDE);
            let p = radius(w, h, 0.01);
            assert!((w + 2 * p) * (h + 2 * p) <= 302_000);
        }
        assert!(q.resize(1280, 204));
        let memory = (q.blur.as_ptr(), q.line.as_ptr(), q.output.as_ptr());
        for v in [1., 37., 92., 99.] {
            s.amount = v;
            q.draw(s);
        }
        assert_eq!(
            memory,
            (q.blur.as_ptr(), q.line.as_ptr(), q.output.as_ptr())
        );
    }
    #[test]
    fn gain_and_limits() {
        assert!(Light::from_args([5., 50., 16., 0., 1., -0.1, 0.]).is_none());
        assert!(Light::from_args([5., 50., 16., 1., 1., 0., f32::INFINITY]).is_none());
        let (mut q, s) = make();
        let c = Light {
            bloom: 0.0,
            screen: true,
            ..s
        };
        q.seed = None;
        q.draw(c);
        q.confirmed.copy_from_slice(&q.output);
        assert!(q.accept(c));
        assert!(!q.render(100., 55., 100.));
        assert!(q.render(100., 55., 20.));
        assert!(q.render(100., 0., 0.));
        assert_eq!(q.output, q.original);
    }
}
