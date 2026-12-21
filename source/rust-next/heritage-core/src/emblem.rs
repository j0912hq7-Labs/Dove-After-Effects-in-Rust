//! Object anchor matching for a pair of low-resolution, square-pixel images.
//! The AE anchor is on the image rectangle, so pixel (i,j) has centre
//! ((i+.5)/width,(j+.5)/height). Positive angles rotate clockwise in AE.
//! No global state, IPC, file access or dependence on the active composition.

const EMPTY: u8 = 1;
const COVERAGE: u8 = 2;
const WEAK: u8 = 3;
const AMBIGUOUS: u8 = 4;
const RANGE: u8 = 5;

#[derive(Clone, Copy)]
struct Pair<'a> {
    a: &'a [u8],
    b: &'a [u8],
    w: usize,
    h: usize,
    premultiplied: bool,
}

#[derive(Clone, Copy)]
struct Anchor {
    x: f32,
    y: f32,
    radius: f32,
}

#[derive(Clone, Copy, Default)]
struct Sample {
    // The scalar is unassociated; invisible pixels never enter the score.
    v: f32,
    a: f32,
}

fn signal(rgba: &[u8], channel: usize, premultiplied: bool) -> Sample {
    let a = rgba[3] as f32 / 255.0;
    if a < 0.04 {
        return Sample::default();
    }
    let v = if channel == 3 {
        rgba[0] as f32 * 0.2126 + rgba[1] as f32 * 0.7152 + rgba[2] as f32 * 0.0722
    } else {
        rgba[channel] as f32
    };
    Sample {
        v: if premultiplied { (v / a).min(255.) } else { v },
        a,
    }
}

impl Pair<'_> {
    // Luma by default; choose an original colour component when the
    // picked design has contrast at almost constant luminance.
    fn channel(self, anchor: Anchor) -> Result<usize, u8> {
        let mut sums = [0.; 4];
        let mut squares = [0.; 4];
        let mut weight = 0.;
        let mut count = 0;
        for y in -6..=6 {
            for x in -6..=6 {
                if x * x + y * y > 36 {
                    continue;
                }
                let i = ((anchor.x + x as f32 * anchor.radius / 6.) as usize).min(self.w - 1);
                let j = ((anchor.y + y as f32 * anchor.radius / 6.) as usize).min(self.h - 1);
                let rgba = &self.a[(j * self.w + i) * 4..];
                let a = rgba[3] as f32 / 255.;
                if x == 0 && y == 0 && a < 0.10 {
                    return Err(EMPTY);
                }
                count += 1;
                if a < 0.10 {
                    continue;
                }
                weight += a;
                for k in 0..4 {
                    let v = signal(rgba, k, self.premultiplied).v;
                    sums[k] += v * a;
                    squares[k] += v * v * a;
                }
            }
        }
        if weight < 0.12 * count as f32 {
            return Err(COVERAGE);
        }
        let mut best = 3;
        let mut var = 0.;
        for k in [3, 0, 1, 2] {
            let s = squares[k] / weight - (sums[k] / weight).powi(2);
            if s > var {
                var = s;
                best = k;
            }
            if k == 3 && var >= 64. {
                break;
            }
        }
        if var < 12. { Err(EMPTY) } else { Ok(best) }
    }
}

struct Image {
    w: usize,
    h: usize,
    p: Vec<Sample>,
    opaque: bool,
}

impl Image {
    // Exact box coverage when reducing the source. Bilinear decimation
    // of a large, detailed picture can make an object move by a pixel.
    fn make(src: &[u8], pair: Pair<'_>, channel: usize, side: usize) -> Self {
        let factor = (side as f32 / pair.w.max(pair.h) as f32).min(1.);
        let w = (factor * pair.w as f32).round().max(1.) as usize;
        let h = (factor * pair.h as f32).round().max(1.) as usize;
        let sx = pair.w as f32 / w as f32;
        let sy = pair.h as f32 / h as f32;
        let mut p = Vec::with_capacity(w * h);
        let mut opaque = true;
        if w == pair.w && h == pair.h {
            for q in src.as_chunks::<4>().0 {
                let v = signal(q, channel, pair.premultiplied);
                opaque &= v.a >= 0.999;
                p.push(v);
            }
        } else {
            for y in 0..h {
                let y0 = y as f32 * sy;
                let y1 = (y + 1) as f32 * sy;
                for x in 0..w {
                    let x0 = x as f32 * sx;
                    let x1 = (x + 1) as f32 * sx;
                    let mut sum = 0.;
                    let mut mass = 0.;
                    for j in y0 as usize..(y1.ceil() as usize).min(pair.h) {
                        let dy = y1.min((j + 1) as f32) - y0.max(j as f32);
                        for i in x0 as usize..(x1.ceil() as usize).min(pair.w) {
                            let dx = x1.min((i + 1) as f32) - x0.max(i as f32);
                            let q =
                                signal(&src[(j * pair.w + i) * 4..], channel, pair.premultiplied);
                            let weight = dx * dy * q.a;
                            mass += weight;
                            sum += weight * q.v;
                        }
                    }
                    let a = (mass / (sx * sy)).clamp(0., 1.);
                    opaque &= a >= 0.999;
                    p.push(Sample {
                        v: sum / mass.max(0.00001),
                        a,
                    });
                }
            }
        }
        Self { w, h, p, opaque }
    }

    fn smooth(&mut self) {
        // A small prefilter only for the sparse global search. Keep
        // subpixel refinement on the original image.
        let mut tmp = self.p.clone();
        for step in [1, self.w] {
            for y in 1..self.h - 1 {
                for x in 1..self.w - 1 {
                    let k = y * self.w + x;
                    let a = self.p[k - step];
                    let b = self.p[k];
                    let c = self.p[k + step];
                    let sum = a.a + 2. * b.a + c.a;
                    tmp[k] = Sample {
                        a: sum * 0.25,
                        v: (a.v * a.a + 2. * b.v * b.a + c.v * c.a) / sum.max(0.00001),
                    };
                }
            }
            std::mem::swap(&mut tmp, &mut self.p);
        }
    }

    #[inline]
    fn sample(&self, x: f32, y: f32) -> Sample {
        let i = x as usize;
        let j = y as usize;
        let k = j * self.w + i;
        let u = x - i as f32;
        let v = y - j as f32;
        let a = self.p[k];
        let b = self.p[k + 1];
        let c = self.p[k + self.w];
        let d = self.p[k + self.w + 1];
        if self.opaque {
            let first = a.v + (b.v - a.v) * u;
            let second = c.v + (d.v - c.v) * u;
            return Sample {
                v: first + (second - first) * v,
                a: 1.,
            };
        }
        let wa = (1. - u) * (1. - v) * a.a;
        let wb = u * (1. - v) * b.a;
        let wc = (1. - u) * v * c.a;
        let wd = u * v * d.a;
        let mass = wa + wb + wc + wd;
        Sample {
            a: mass,
            v: (wa * a.v + wb * b.v + wc * c.v + wd * d.v) / mass.max(0.00001),
        }
    }
}

#[derive(Clone, Copy)]
struct Point {
    x: f32,
    y: f32,
    v: f32,
    w: f32,
}

struct Patch {
    points: Vec<Point>,
    radius: f32,
    mass: f32,
    variance: f32,
}

impl Patch {
    fn new(img: &Image, pair: Pair<'_>, anchor: Anchor, steps: i32) -> Result<Self, u8> {
        let x = anchor.x * img.w as f32 / pair.w as f32 - 0.5;
        let y = anchor.y * img.h as f32 / pair.h as f32 - 0.5;
        let size = anchor.radius * img.w.min(img.h) as f32 / pair.w.min(pair.h) as f32;
        let r = size
            .min(x)
            .min(y)
            .min(img.w as f32 - 1.001 - x)
            .min(img.h as f32 - 1.001 - y);
        if r < 2.7 || r < size * 0.60 {
            return Err(COVERAGE);
        }
        let mut points = Vec::new();
        let mut sum = 0.;
        let mut mass = 0.;
        let mut total = 0.;
        for j in -steps..=steps {
            for i in -steps..=steps {
                let d = (i * i + j * j) as f32 / (steps * steps) as f32;
                if d > 1. {
                    continue;
                }
                let dx = r * i as f32 / steps as f32;
                let dy = r * j as f32 / steps as f32;
                let s = img.sample(x + dx, y + dy);
                let weight = 1. - 0.55 * d;
                total += weight;
                if s.a < 0.095 {
                    continue;
                }
                let w = weight * s.a;
                points.push(Point {
                    x: dx,
                    y: dy,
                    v: s.v,
                    w,
                });
                mass += w;
                sum += w * s.v;
            }
        }
        if mass < total * 0.11 || points.len() < 10 {
            return Err(COVERAGE);
        }
        let mut variance = 0.;
        for s in &mut points {
            s.v -= sum / mass;
            variance += s.w * s.v * s.v;
        }
        if variance < 0.6 * mass {
            return Err(EMPTY);
        }
        Ok(Self {
            points,
            radius: r,
            mass,
            variance,
        })
    }
}

#[derive(Clone, Copy)]
struct Pose {
    x: f32,
    y: f32,
    scale: f32,
    deg: f32,
    score: f32,
}

impl Pose {
    fn start(x: f32, y: f32) -> Self {
        Self {
            x,
            y,
            scale: 1.,
            deg: 0.,
            score: -1.,
        }
    }

    // The second peak must be a different object or a substantially
    // different transform, not one of the neighbours of a subpixel fit.
    fn separate(self, other: Self, r: f32) -> bool {
        let size = r * self.scale.min(other.scale);
        (self.x - other.x).hypot(self.y - other.y) > size * 0.55
            || (self.deg - other.deg).abs() > 16.
            || self.scale.max(other.scale) > self.scale.min(other.scale) * 1.24
    }
}

// A single bank of integer offsets per similarity, no allocation per
// translation. Keep spatially independent peaks even if they tie.
fn coarse(b: &Image, a: &Patch, seed: Pose) -> Vec<Pose> {
    let mut field = vec![seed; b.p.len()];
    let mut offsets = Vec::with_capacity(a.points.len());
    let w = b.w as i32;
    let h = b.h as i32;
    for scale in [
        0.42, 0.50, 0.61, 0.74, 0.87, 1., 1.16, 1.36, 1.62, 1.92, 2.24,
    ] {
        let edge = (a.radius * scale).ceil() as i32;
        let step = if edge < 8 { 1 } else { 2 };
        if 2 * edge >= w || 2 * edge >= h {
            continue;
        }
        for deg in [-40_f32, -30., -20., -10., 0., 10., 20., 30., 40.] {
            offsets.clear();
            let (sn, cs) = deg.to_radians().sin_cos();
            for v in &a.points {
                let dx = ((v.x * cs - v.y * sn) * scale).round() as i32;
                let dy = ((v.y * cs + v.x * sn) * scale).round() as i32;
                offsets.push((dy * w + dx, v.w, v.v * v.w));
            }
            for y in (edge..h - edge).step_by(step) {
                for x in (edge..w - edge).step_by(step) {
                    let k = y * w + x;
                    if b.p[k as usize].a < 0.09 {
                        continue;
                    }
                    let (mut sum, mut square, mut dot, mut missing) = (0., 0., 0., 0.);
                    for &(off, weight, q) in &offsets {
                        let v = b.p[(k + off) as usize];
                        let t = weight * v.v;
                        sum += t;
                        square += t * v.v;
                        dot += q * v.v;
                        if !b.opaque && v.a < 0.095 {
                            missing += weight;
                        }
                    }
                    let var = square - sum * sum / a.mass;
                    if var < 0.5 * a.mass || dot <= 0. || missing > 0.5 * a.mass {
                        continue;
                    }
                    let score = dot / (var * a.variance).sqrt();
                    let found = &mut field[k as usize];
                    if score > found.score {
                        *found = Pose {
                            x: x as f32,
                            y: y as f32,
                            scale,
                            deg,
                            score,
                        };
                    }
                }
            }
        }
    }
    let mut out = vec![seed];
    field.retain(|q| q.score > 0.20);
    field.sort_unstable_by(|a, b| b.score.total_cmp(&a.score));
    for q in field {
        if out[1..].iter().all(|s| q.separate(*s, a.radius)) {
            out.push(q);
            if out.len() == 17 {
                break;
            }
        }
    }
    out
}

// Alpha-aware weighted, zero-mean NCC. Out-of-image samples are not
// clamped to edge pixels. Neither hidden RGB nor a cropped template can
// manufacture a high score from repeated border texels.
fn score_at(img: &Image, patch: &Patch, q: Pose) -> f32 {
    if q.scale < 0.37 || q.scale > 2.55 || q.deg.abs() > 47. {
        return -1.;
    }
    let r = patch.radius * q.scale;
    if q.x < r || q.y < r || q.x + r >= img.w as f32 - 1.001 || q.y + r >= img.h as f32 - 1.001 {
        return -1.;
    }
    if !img.opaque && img.sample(q.x, q.y).a < 0.10 {
        return -1.;
    }
    let (sn, cs) = q.deg.to_radians().sin_cos();
    let (sin, cos) = (sn * q.scale, cs * q.scale);
    let (mut ma, mut va, mut mb, mut vb, mut xy, mut mass, mut visible) =
        (0., 0., 0., 0., 0., 0., 0.);
    for t in &patch.points {
        let s = img.sample(q.x + t.x * cos - t.y * sin, q.y + t.y * cos + t.x * sin);
        if s.a < 0.095 {
            continue;
        }
        let w = t.w * s.a;
        visible += t.w;
        mass += w;
        let av = t.v * w;
        let bv = s.v * w;
        ma += av;
        mb += bv;
        va += av * t.v;
        vb += bv * s.v;
        xy += av * s.v;
    }
    if visible < patch.mass * 0.70 || mass < 0.11 * patch.mass {
        return -1.;
    }
    va -= ma * ma / mass;
    vb -= mb * mb / mass;
    if va < 0.5 * mass || vb < 0.5 * mass {
        return -1.;
    }
    ((xy - ma * mb / mass) / (va * vb).sqrt()).clamp(-1., 1.)
        - 0.18 * (1. - visible / patch.mass).max(0.)
}

fn polish(b: &Image, a: &Patch, q: Pose, steps: &[(f32, f32, f32)]) -> Pose {
    let mut best = Pose {
        score: score_at(b, a, q),
        ..q
    };
    for &(move_step, zoom_step, turn_step) in steps {
        let p = best;
        for s in [-1., 0., 1.] {
            for angle in [-1., 0., 1.] {
                for dx in [-1., 0., 1.] {
                    for dy in [-1., 0., 1.] {
                        let t = Pose {
                            x: p.x + dx * move_step,
                            y: p.y + dy * move_step,
                            scale: p.scale * (1. + zoom_step * s),
                            deg: p.deg + angle * turn_step,
                            score: 0.,
                        };
                        let score = score_at(b, a, t);
                        if score > best.score {
                            best = Pose { score, ..t };
                        }
                    }
                }
            }
        }
    }
    best
}

fn refine(
    img: &Image,
    patch: &Patch,
    seeds: &mut Vec<Pose>,
    steps: &[(f32, f32, f32)],
    limit: usize,
) {
    for q in seeds.iter_mut() {
        *q = polish(img, patch, *q, steps);
    }
    seeds.sort_by(|a, b| b.score.total_cmp(&a.score));
    let mut count = 0;
    for i in 0..seeds.len() {
        let q = seeds[i];
        if seeds[..count].iter().all(|v| q.separate(*v, patch.radius)) {
            seeds[count] = q;
            count += 1;
            if count == limit {
                break;
            }
        }
    }
    seeds.truncate(count);
}

fn estimate(pair: Pair<'_>, anchor: Anchor) -> Result<(Pose, f32, bool), u8> {
    let channel = pair.channel(anchor)?;
    let mut a = Image::make(pair.a, pair, channel, 108);
    let mut b = Image::make(pair.b, pair, channel, 108);
    a.smooth();
    b.smooth();
    let mut pattern = Patch::new(&a, pair, anchor, 4)?;
    if !b.opaque && !b.p.iter().any(|p| p.a >= 0.10) {
        return Err(COVERAGE);
    }
    let initial = Pose::start(
        anchor.x * a.w as f32 / pair.w as f32 - 0.5,
        anchor.y * a.h as f32 / pair.h as f32 - 0.5,
    );
    let mut seeds = coarse(&b, &pattern, initial);
    refine(
        &b,
        &pattern,
        &mut seeds,
        &[(1., 0.10, 7.), (0.5, 0.055, 3.5), (0.25, 0.025, 1.8)],
        10,
    );
    let mut size = (a.w, a.h);
    for (side, steps, limit) in [(220, 7, 7), (448, 11, 6)] {
        if side == 220 || pair.w.max(pair.h) > 220 {
            a = Image::make(pair.a, pair, channel, side);
            b = Image::make(pair.b, pair, channel, side);
        }
        pattern = Patch::new(&a, pair, anchor, steps)?;
        for q in &mut seeds {
            q.x = (q.x + 0.5) * b.w as f32 / size.0 as f32 - 0.5;
            q.y = (q.y + 0.5) * b.h as f32 / size.1 as f32 - 0.5;
        }
        size = (b.w, b.h);
        let steps: &[(f32, f32, f32)] = if side == 220 {
            &[(0.8, 0.065, 4.), (0.45, 0.033, 2.), (0.20, 0.015, 1.)]
        } else {
            &[
                (0.5, 0.021, 1.25),
                (0.25, 0.011, 0.6),
                (0.12, 0.005, 0.3),
                (0.06, 0.0025, 0.15),
            ]
        };
        refine(&b, &pattern, &mut seeds, steps, limit);
    }
    let mut best = *seeds.first().ok_or(WEAK)?;
    let mut runner = seeds.get(1).map_or(0., |v| v.score.max(0.));
    // At a crop boundary an inward scale error can score unusually well:
    // all slightly larger transforms would sample outside the frame.
    // Demand room for one additional pixel of support on all four sides.
    let nearest = best
        .x
        .min(best.y)
        .min(b.w as f32 - 1. - best.x)
        .min(b.h as f32 - 1. - best.y);
    let constrained = nearest < pattern.radius * best.scale + 1.;
    // A symmetric emblem can be located precisely yet have no unique
    // orientation. A runner-up at the same centre is still ambiguous.
    for (scale, turn) in [(1., -20.), (1., 20.), (0.80, 0.), (1.25, 0.)] {
        runner = runner.max(score_at(
            &b,
            &pattern,
            Pose {
                scale: best.scale * scale,
                deg: best.deg + turn,
                ..best
            },
        ));
    }
    best.x = (best.x + 0.5) / b.w as f32;
    best.y = (best.y + 0.5) / b.h as f32;
    Ok((best, runner, constrained))
}

/// Returns a fixed packet:
/// [status, ax, ay, bx, by, dx, dy, B/A scale, clockwise degrees,
/// confidence, best weighted correlation, runner-up correlation].
/// Only status 0 may be committed to a composition. Status 1 is a flat
/// or transparent anchor, 2 insufficient support, 3 a weak match,
/// 4 an ambiguous match and 5 a transform outside the reliable range.
///
/// # Errors
/// The images must be equally sized, tightly packed RGBA8, with the same
/// alpha convention and a finite normalized anchor.
pub fn match_anchors(
    a: &[u8],
    b: &[u8],
    w: usize,
    h: usize,
    anchor: [f32; 2],
    premultiplied: bool,
) -> Result<[f32; 12], String> {
    if w.min(h) < 24 || w.max(h) > 2048 || a.len() != w * h * 4 || b.len() != a.len() {
        return Err("请使用相同尺寸的两张 RGBA 图，短边至少 24、长边最多 2048 像素。".into());
    }
    if !anchor.iter().all(|v| (0.0..=1.0).contains(v)) {
        return Err("请先在前镜头的画面内选择匹配点。".into());
    }
    let [x, y] = anchor;
    let mut out = [0., x, y, x, y, 0., 0., 1., 0., 0., 0., 0.];
    let pick = Anchor {
        x: x * w as f32,
        y: y * h as f32,
        radius: (w.min(h) as f32 * 0.16).max(4.),
    };
    if pick
        .x
        .min(w as f32 - pick.x)
        .min(pick.y.min(h as f32 - pick.y))
        < pick.radius * 0.6
    {
        out[0] = COVERAGE as f32;
        return Ok(out);
    }
    let pair = Pair {
        a,
        b,
        w,
        h,
        premultiplied,
    };
    let (best, runner, constrained) = match estimate(pair, pick) {
        Ok(pose) => pose,
        Err(reason) => {
            out[0] = reason as f32;
            return Ok(out);
        }
    };
    let score = best.score.max(0.);
    let margin = score - runner;
    out[10] = score;
    out[11] = runner;
    out[0] = if constrained && score >= 0.50 {
        COVERAGE
    } else if score < 0.68 {
        WEAK
    } else if margin < 0.04 {
        AMBIGUOUS
    } else if best.scale < 0.485 || best.scale > 2.035 || best.deg.abs() > 31. {
        RANGE
    } else {
        0
    } as f32;
    if out[0] == 0. {
        out[3] = best.x;
        out[4] = best.y;
        out[5] = best.x - x;
        out[6] = best.y - y;
        out[7] = best.scale;
        out[8] = best.deg;
        out[9] = score * ((margin - 0.015) / 0.12).clamp(0., 1.);
    }
    Ok(out)
}
