//! Optional portal anchor. Identify a tyre around a textured rim, never the
//! best arbitrary circle. Coordinates refer to pixel centres of a small RGB
//! reference already captured by the host. No network, model or second render.
use std::f32::consts::TAU;

const N: usize = 48;
const MAX_EDGE: usize = 20000;
#[derive(Copy, Clone, Debug, Default)]
pub struct Axis {
    pub x: f32,
    pub y: f32,
    pub rx: f32,
    pub ry: f32,
    pub score: f32,
}
#[derive(Clone, Copy)]
struct Edge {
    x: f32,
    y: f32,
    dx: f32,
    dy: f32,
    weight: u16,
}
struct Ref<'a> {
    w: usize,
    h: usize,
    y: Vec<f32>,
    rgb: &'a [u8],
    rays: [[f32; 2]; N],
}
impl<'a> Ref<'a> {
    fn build(w: usize, h: usize, rgb: &'a [u8]) -> Self {
        let y = rgb
            .as_chunks::<3>()
            .0
            .iter()
            .map(|p| (77.0 * p[0] as f32 + 150.0 * p[1] as f32 + 29.0 * p[2] as f32) / 256.0)
            .collect();
        Self {
            w,
            h,
            y,
            rgb,
            rays: std::array::from_fn(|i| {
                let t = TAU * i as f32 / N as f32;
                [t.cos(), t.sin()]
            }),
        }
    }
    #[inline]
    fn sample(&self, x: f32, y: f32) -> f32 {
        let i = (x as usize).min(self.w - 2);
        let j = (y as usize).min(self.h - 2);
        let a = (x - i as f32).clamp(0.0, 1.0);
        let b = (y - j as f32).clamp(0.0, 1.0);
        let k = j * self.w + i;
        let r = k + self.w;
        let u = self.y[k] * (1.0 - a) + self.y[k + 1] * a;
        let v = self.y[r] * (1.0 - a) + self.y[r + 1] * a;
        u * (1.0 - b) + v * b
    }
    fn edges(&self) -> Vec<Edge> {
        let w = self.w;
        let mut list = Vec::new();
        for y in 2..self.h - 2 {
            for x in 2..w - 2 {
                let q = y * w + x;
                let a = &self.y;
                let dx = a[q + 1] - a[q - 1]
                    + 0.5 * (a[q - w + 1] - a[q - w - 1] + a[q + w + 1] - a[q + w - 1]);
                let dy = a[q + w] - a[q - w]
                    + 0.5 * (a[q + w - 1] - a[q - w - 1] + a[q + w + 1] - a[q - w + 1]);
                let sq = dx * dx + dy * dy;
                if sq < 48.0 * 48.0 {
                    continue;
                }
                let mag = sq.sqrt();
                list.push(Edge {
                    x: x as f32,
                    y: y as f32,
                    dx: dx / mag,
                    dy: dy / mag,
                    weight: (mag / 40.0).clamp(1.0, 5.0) as u16,
                });
            }
        }
        // Thin a noisy frame uniformly. Avoid losing one edge of a panning shot.
        if list.len() > MAX_EDGE {
            let len = list.len();
            for i in 0..MAX_EDGE {
                list[i] = list[i * len / MAX_EDGE]
            }
            list.truncate(MAX_EDGE);
        }
        list
    }
    fn seed(&self) -> Vec<Axis> {
        let edges = self.edges();
        if edges.len() < 36 {
            return Vec::new();
        }
        let w = self.w.div_ceil(3);
        let h = self.h.div_ceil(3);
        let mut map = vec![0u16; w * h];
        let mut peaks = Vec::new();
        let dim = self.w.min(self.h) as f32;
        for ratio in [1.0f32, 0.80, 0.62, 0.47] {
            // A gradient at the inside of a black tyre points toward its bright rim.
            // For an ellipse, scale the normal twice before projecting to the centre.
            let mut radius = (dim * 0.022).max(8.0);
            while radius < dim * 0.39 {
                map.fill(0);
                for e in &edges {
                    let nd = e.dx * ratio;
                    let k = radius / (nd * nd + e.dy * e.dy).sqrt();
                    let i = ((e.x + nd * ratio * k) / 3.0).floor() as i32;
                    let j = ((e.y + e.dy * k) / 3.0).floor() as i32;
                    if i >= 0 && j >= 0 && (i as usize) < w && (j as usize) < h {
                        let bin = &mut map[j as usize * w + i as usize];
                        *bin = bin.saturating_add(e.weight);
                    }
                }
                let mut group = Vec::new();
                for j in 1..h - 1 {
                    for i in 1..w - 1 {
                        let t = j * w + i;
                        let b = map[t];
                        if b < 7
                            || b < map[t - 1]
                            || b <= map[t + 1]
                            || b < map[t - w]
                            || b <= map[t + w]
                        {
                            continue;
                        }
                        let mut count = 0;
                        let mut xx = 0;
                        let mut yy = 0;
                        for v in j - 1..=j + 1 {
                            for u in i - 1..=i + 1 {
                                let z = map[v * w + u] as usize;
                                count += z;
                                xx += z * u;
                                yy += z * v;
                            }
                        }
                        if count < 34 {
                            continue;
                        }
                        let a = Axis {
                            x: xx as f32 * 3.0 / count as f32 + 1.0,
                            y: yy as f32 * 3.0 / count as f32 + 1.0,
                            rx: radius * ratio / 0.745,
                            ry: radius / 0.745,
                            score: (count as f32 + b as f32) / radius.sqrt(),
                        };
                        if self.fits(a) {
                            group.push(a)
                        }
                    }
                }
                group.sort_unstable_by(|x, y| y.score.total_cmp(&x.score));
                peaks.extend(group.into_iter().take(9));
                radius = (radius * 1.135).max(radius + 1.25);
            }
        }
        peaks.sort_unstable_by(|x, y| y.score.total_cmp(&x.score));
        peaks.truncate(180);
        peaks
    }
    fn fits(&self, a: Axis) -> bool {
        a.rx >= 7.0
            && a.ry >= 9.0
            && a.x >= a.rx * 0.94
            && a.y >= a.ry * 0.94
            && a.x + a.rx * 0.94 < self.w as f32 - 1.0
            && a.y + a.ry * 0.94 < self.h as f32 - 1.0
    }
    fn probe(&self, axis: Axis) -> Features {
        let mut r = Features::default();
        let mut spoke = [0f32; N];
        let mut sectors = [0f32; 8];
        for (i, [nx, ny]) in self.rays.iter().copied().enumerate() {
            let x = axis.rx * nx;
            let y = axis.ry * ny;
            let sample = |u| self.sample(axis.x + x * u, axis.y + y * u);
            let rim = f32::max(sample(0.68), sample(0.735));
            let tyre = (sample(0.846) + sample(0.917)) * 0.5;
            let face = (sample(0.44) + sample(0.57)) * 0.5;
            let back = sample(1.125).max(sample(1.215));
            let delta = rim - tyre;
            let d = (delta / (22.0 + tyre * 0.38)).clamp(0.0, 1.0);
            let spoke_light = ((face - tyre) / (23.0 + tyre * 0.23)).clamp(0.0, 1.0);
            r.rim += d;
            r.outside += ((back - tyre) / (28.0 + tyre * 0.42)).clamp(0.0, 1.0);
            r.dark += ((116.0 - tyre) * 0.018).clamp(0.0, 1.0);
            r.texture += spoke_light;
            r.ink += tyre;
            r.luma += face;
            r.line += ((sample(0.714) - sample(0.808)) / (22.0 + tyre * 0.68)).clamp(-0.25, 1.25);
            sectors[i / (N / 8)] += d;
            spoke[i] = face;
            let k = ((axis.y + y * 0.88).round() as usize * self.w
                + (axis.x + x * 0.88).round() as usize)
                * 3;
            let p = &self.rgb[k..k + 3];
            let high = p[0].max(p[1]).max(p[2]);
            let low = p[0].min(p[1]).min(p[2]);
            r.neutral += (1.0 - (high - low) as f32 / (24.0 + tyre * 0.65)).clamp(0.0, 1.0);
        }
        let m = N as f32;
        r.rim /= m;
        r.dark /= m;
        r.texture /= m;
        r.outside /= m;
        r.line /= m;
        r.ink /= m;
        r.luma /= m;
        r.neutral /= m;
        r.uniform = sectors
            .into_iter()
            .map(|s| (s * 8.0 / m / 0.62).min(1.0))
            .sum::<f32>()
            / 8.0;
        // Alternating bright spokes and shadow, independent of the roll angle.
        let mut sharp = 0f32;
        let mut n = 0;
        for i in 0..N {
            let z = spoke[i] - (spoke[(i + N - 2) % N] + spoke[(i + 2) % N]) * 0.5;
            sharp += z.abs().min(60.0);
            if z.abs() > 6.0 {
                n += 1;
            }
        }
        r.detail = (sharp / m / (5.0 + r.luma * 0.07)).min(1.0) * (n as f32 / 17.0).min(1.0);
        r
    }
}
#[derive(Default, Debug, Clone, Copy)]
struct Features {
    rim: f32,
    outside: f32,
    dark: f32,
    texture: f32,
    ink: f32,
    luma: f32,
    line: f32,
    uniform: f32,
    detail: f32,
    neutral: f32,
}
impl Features {
    fn score(self) -> f32 {
        0.21 * self.rim
            + 0.16 * self.line
            + 0.13 * self.outside
            + 0.1 * self.dark
            + 0.09 * self.texture
            + 0.11 * self.uniform
            + 0.15 * self.detail
            + 0.05 * self.neutral
    }
}
fn separate(a: Axis, b: Axis) -> bool {
    let dx = (a.x - b.x) / (a.rx + b.rx);
    let dy = (a.y - b.y) / (a.ry + b.ry);
    dx * dx + dy * dy > 0.28
}
fn pair(a: Axis, b: Axis) -> bool {
    let unit = (a.ry + b.ry) * 0.5;
    let ratio = a.ry / b.ry;
    let dx = (a.x - b.x).abs() / unit;
    let dy = (a.y - b.y).abs() / unit;
    (0.62..=1.62).contains(&ratio) && (2.45..=10.8).contains(&dx) && dy < 0.45 + dx * 0.12
}
impl Ref<'_> {
    fn refine(&self, mut a: Axis) -> Axis {
        for step in [2.6, 1.4, 0.72, 0.35] {
            for dim in [0, 1, 2, 3] {
                let prev = a;
                for delta in [-step, step] {
                    let mut b = prev;
                    match dim {
                        0 => b.x += delta,
                        1 => b.y += delta,
                        2 => b.rx += delta,
                        _ => b.ry += delta,
                    }
                    if !self.fits(b) || b.rx > b.ry * 1.12 || b.rx < b.ry * 0.37 {
                        continue;
                    }
                    b.score = self.probe(b).score();
                    if b.score > a.score {
                        a = b;
                    }
                }
            }
        }
        a
    }
}
// Fit the visible rim in image space. A general ellipse is an axis-
// aligned ellipse with a horizontal shear. Track the two centres and
// the three shape parameters separately. Robust radial weights keep a
// fence or bright bodywork on a short arc from dragging the centre.
fn solve(mut z: [[f64; 6]; 5]) -> Option<[f32; 5]> {
    for j in 0..5 {
        let mut best = j;
        for i in j + 1..5 {
            if z[i][j].abs() > z[best][j].abs() {
                best = i
            }
        }
        z.swap(best, j);
        let d = z[j][j];
        if d.abs() < 1e-6 {
            return None;
        }
        for x in &mut z[j][j..] {
            *x /= d
        }
        let pivot = z[j];
        for (i, row) in z.iter_mut().enumerate() {
            if i == j {
                continue;
            }
            let q = row[j];
            for (x, y) in row[j..].iter_mut().zip(&pivot[j..]) {
                *x -= q * y
            }
        }
    }
    Some(std::array::from_fn(|i| z[i][5] as f32))
}
impl Ref<'_> {
    // A visible hub is stronger evidence than the tyre arc when part
    // of the wheel is behind a barrier. Refine only if at least two
    // thirds of a ring agree on a small dark centre and a bright edge.
    fn hub_cap(&self, mut a: Axis, shear: f32) -> Axis {
        if a.rx.min(a.ry) < 17.0 {
            return a;
        }
        let (mut px, mut py) = (a.x, a.y);
        let mut best = 0.0;
        for pass in 0..2 {
            let (ox, oy) = (px, py);
            let stride = if pass == 0 {
                a.ry * 0.03
            } else {
                (a.ry * 0.0075).max(0.35)
            };
            let count = if pass == 0 { 7 } else { 4 };
            for i in -count..=count {
                for j in -count..=count {
                    let (x, y) = (ox + i as f32 * stride, oy + j as f32 * stride);
                    let dist = ((x - a.x) / a.rx).hypot((y - a.y) / a.ry);
                    if dist > 0.23 {
                        continue;
                    }
                    for scale in [0.094, 0.115, 0.136, 0.158, 0.185] {
                        let mut bright = 0.0;
                        let mut darker = 0.0;
                        let mut votes = 0;
                        for [u, v] in self.rays.iter().copied().step_by(3) {
                            let tx = scale * (u * a.rx + shear * v);
                            let ty = scale * v * a.ry;
                            let s = |r| self.sample(x + tx * r, y + ty * r);
                            let dark = s(0.67);
                            let rim = s(0.91).max(s(1.05)).max(s(1.17));
                            let contrast = ((rim - dark) / (40.0 + 0.4 * dark)).clamp(0.0, 1.0);
                            if contrast > 0.4 {
                                votes += 1;
                            }
                            bright += contrast;
                            darker += ((126.0 - dark) / 75.0).clamp(0.0, 1.0);
                        }
                        if votes < 11 || darker < 10.0 {
                            continue;
                        }
                        let score = bright + 0.25 * darker - 13.0 * dist;
                        if score > best {
                            best = score;
                            px = x;
                            py = y;
                        }
                    }
                }
            }
        }
        if best > 12.5 {
            a.x = px;
            a.y = py;
        }
        a
    }
    // A long, straight edge crossing the cap belongs to foreground
    // geometry, unlike the short spokes. Count strong normal gradients
    // whose tangential variations on either side are small. The line
    // must continue outside the wheel (25 samples over 2.4 radii).
    fn covered(&self, a: Axis) -> bool {
        let d = (a.ry * 0.042).clamp(1.6, 3.9);
        for i in 0..90 {
            let (s, c) = (TAU * i as f32 / 180.0).sin_cos();
            let radius = 1.0 / (c / a.rx).hypot(s / a.ry);
            let along = |u: f32, v: f32| self.sample(a.x + c * u - s * v, a.y + s * u + c * v);
            for offset in -6..=6 {
                let v = offset as f32 * 0.03 * a.ry;
                let mut support = 0;
                for j in -12..=12 {
                    let u = j as f32 * radius * 0.1;
                    let normal = (along(u, v - d) - along(u, v + d)).abs();
                    if normal > 29.0 {
                        let tangent = |t| (along(u + d, t) - along(u - d, t)).abs();
                        if normal > 0.9 * (tangent(v - d) + tangent(v + d)) {
                            support += 1;
                            if support >= 18 {
                                return true;
                            }
                        }
                    }
                    if support + (12 - j) < 18 {
                        break;
                    }
                }
            }
        }
        false
    }
    // The projected centre can be accurate even when a rail is in front
    // of it. Require contrast on opposite arcs of the cap, independently
    // of the rim fit. Also require rubber outside the rim. A bright second
    // metal rim (for instance on a vent) is a reason to leave the shot alone.
    fn visible_centre(&self, a: Axis) -> bool {
        let mut outer = 0;
        let mut arcs = [0u64; 6];
        for (i, [u, v]) in self.rays.iter().copied().enumerate() {
            let sample = |t| self.sample(a.x + u * t * a.rx, a.y + v * t * a.ry);
            let tyre = (sample(0.845) + sample(0.92)) * 0.5;
            if sample(0.92).max(sample(0.97)).max(sample(1.01)) > tyre * 1.28 + 28.0 {
                outer += 1;
            }
            for (mask, r) in arcs.iter_mut().zip([0.1, 0.115, 0.14, 0.16, 0.18, 0.20]) {
                let inner = sample(r * 0.67);
                let edge = sample(r * 0.91).max(sample(r * 1.05)).max(sample(r * 1.17));
                if inner < 88.0 && edge > inner + 19.0 {
                    *mask |= 1 << i;
                }
            }
        }
        outer < N / 2
            && arcs
                .into_iter()
                .any(|mask| mask.count_ones() >= 20 && (mask & (mask >> (N / 2))).count_ones() >= 6)
    }
    fn rim(&self, original: Axis) -> Option<Axis> {
        let mut a = original;
        let mut shear = 0.0_f32;
        let mut quality = 0.0;
        for pass in 0..7 {
            let mut z = [[0.0f64; 6]; 5];
            let mut sectors = [0f32; 8];
            let mut error = 0.0;
            let mut sum = 0.0;
            let sigma = match pass {
                0 => 0.30,
                1 => 0.23,
                2 => 0.17,
                3 => 0.115,
                _ => 0.085,
            };
            for (i, [u, v]) in self.rays.iter().copied().enumerate() {
                let dx = 0.745 * (a.rx * u + shear * v);
                let dy = 0.745 * a.ry * v;
                let d = dx.hypot(dy);
                if d < 4.0 {
                    continue;
                }
                let sample = |r| self.sample(a.x + dx * r, a.y + dy * r);
                let step = 0.7 / d;
                let off = 1.1 / d;
                let span = (sigma * 1.55f32).max(2.2 / d);
                let mut r = 1.0 - span;
                let (mut best, mut pick) = (0f32, 1.0);
                while r <= 1.0 + span {
                    let inner = sample(r - off);
                    let rubber = sample(r + off);
                    if inner > rubber + 7.0 {
                        let dark = sample(r + off + 0.047);
                        let desc = (inner - 0.55 * rubber - 0.45 * dark) / (23.0 + dark * 0.45);
                        let shade = ((136.0 - dark) * 0.017).clamp(0.0, 1.0);
                        let score =
                            desc.clamp(0.0, 3.0) * shade / (1.0 + ((r - 1.0) / sigma).powi(2));
                        if score > best {
                            best = score;
                            pick = r;
                        }
                    }
                    r += step;
                }
                if best < 0.22 {
                    continue;
                }
                // The normalised radial error has two first and three second
                // harmonics. Opposite rim segments must vote for the same axis.
                let residual = pick - 1.0;
                let wt = (best * 0.65).min(1.0);
                let row = [u, v, u * u, v * v, u * v, residual];
                for (k, b) in z.iter_mut().enumerate() {
                    for j in 0..6 {
                        b[j] += (wt * row[k] * row[j]) as f64
                    }
                }
                sectors[i / 6] += wt;
                error += wt * residual.abs();
                sum += wt;
            }
            let count = sectors.iter().filter(|t| **t > 0.6).count();
            if sum < 9.0 || count < 5 {
                return None;
            }
            quality = (sum / N as f32) * (count as f32 / 8.0) / (1.0 + 10.0 * error / sum);
            for (i, row) in z.iter_mut().enumerate() {
                row[i] += if i == 4 { 1.4 } else { 0.35 }
            }
            let [x, y, rx, ry, k] = solve(z)?;
            let (ax, ay) = (a.rx, a.ry);
            a.x += 0.745 * (ax * x + shear * y) * 0.90;
            a.y += 0.745 * ay * y * 0.90;
            a.rx *= 1.0 + 0.9 * rx;
            a.ry *= 1.0 + 0.9 * ry;
            shear += 0.90 * (k * ax + shear * ry);
            if !(0.62..1.55).contains(&(a.rx / original.rx))
                || !(0.62..1.55).contains(&(a.ry / original.ry))
                || shear.abs() > a.ry * 0.7
                || !self.fits(a)
                || ((a.x - original.x) / original.rx).hypot((a.y - original.y) / original.ry) > 0.48
            {
                return None;
            }
        }
        if quality < 0.17 {
            return None;
        }
        a = self.hub_cap(a, shear);
        a.rx = a.rx.hypot(shear);
        a.score = (0.85 * a.score + 0.15 * quality).min(1.0);
        (self.visible_centre(a) && !self.covered(a)).then_some(a)
    }
}

pub fn axes(rgb: &[u8], w: usize, h: usize) -> Vec<Axis> {
    if !(48..=960).contains(&w) || !(48..=960).contains(&h) || rgb.len() != w * h * 3 {
        return Vec::new();
    }
    let frame = Ref::build(w, h, rgb);
    let mut seeds = frame.seed();
    for a in &mut seeds {
        a.score = frame.probe(*a).score()
    }
    seeds.retain(|a| a.score > 0.435);
    seeds.sort_unstable_by(|a, b| b.score.total_cmp(&a.score));
    let mut local = Vec::new();
    for a in seeds {
        if local.iter().all(|b| separate(a, *b)) {
            local.push(frame.refine(a))
        }
        if local.len() >= 16 {
            break;
        }
    }
    let mut candidates = Vec::new();
    for &a in &local {
        let f = frame.probe(a);
        let supported = local
            .iter()
            .any(|b| pair(a, *b) && b.score > 0.70 && frame.probe(*b).rim > 0.6);
        let keep = f.dark > 0.51
            && f.neutral > 0.55
            && f.rim > 0.51
            && f.texture > 0.25
            && f.uniform > 0.66
            && f.outside > 0.34
            && f.detail > 0.36
            && a.score >= if supported { 0.717 } else { 0.797 };
        if keep {
            let mut b = a;
            b.score = (0.84 * a.score
                + 0.10 * (a.rx * a.ry).sqrt() / (w.min(h) as f32 * 0.135)
                + if supported { 0.06 } else { 0.0 })
            .clamp(0.0, 1.0);
            if let Some(fitted) = frame.rim(b) {
                candidates.push(fitted)
            }
        }
    }
    candidates.sort_unstable_by(|a, b| b.score.total_cmp(&a.score));
    let mut result = Vec::new();
    for a in candidates {
        // Missing or weak geometry preserves the general subject anchor.
        // A close, detailed rim is safer than targeting a distant circular highlight.
        if a.score >= 0.80 && a.rx >= 11.0 && a.ry >= 12.0 && result.iter().all(|b| separate(a, *b))
        {
            result.push(a)
        }
        if result.len() == 2 {
            break;
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_bar_in_front_of_the_cap_is_not_a_spoke() {
        let axis = Axis {
            x: 90.,
            y: 90.,
            rx: 48.,
            ry: 48.,
            score: 0.96,
        };
        for angle in [0.0f32, 0.21, 0.57, 1.3, 1.56, 2.73] {
            for (half, width, expected) in [(8., 82., true), (4., 24., false)] {
                let mut b = vec![16; 180 * 180 * 3];
                for j in 0..180 {
                    for i in 0..180 {
                        let (s, c) = angle.sin_cos();
                        let x = i as f32 - axis.x;
                        let y = j as f32 - axis.y;
                        if (s * x - c * y).abs() <= half && (c * x + s * y).abs() < width {
                            b[(i + j * 180) * 3..][..3].fill(180);
                        }
                    }
                }
                assert_eq!(Ref::build(180, 180, &b).covered(axis), expected, "{angle}");
            }
        }
    }
    #[test]
    fn no_circle_no_target() {
        for dims in [(800, 600), (0, 0), (usize::MAX, 1), (960, 961), (40, 18)] {
            assert!(axes(&[13; 18], dims.0, dims.1).is_empty());
        }
        assert!(axes(&vec![53; 96 * 128 * 3], 96, 128).is_empty());
    }
    #[test]
    fn box_decals_and_plain_badge_are_ambiguous() {
        for kind in [0, 1, 2] {
            let mut b = vec![210; 208 * 128 * 3];
            for y in 0..128 {
                for x in 0..208 {
                    let dx = x as f32 - 130.0;
                    let dy = y as f32 - 73.0;
                    let r = if kind == 0 {
                        dx.abs().max(dy.abs())
                    } else {
                        dx.hypot(dy)
                    };
                    let l = if r < 22.0 {
                        if kind == 2 { 32 } else { 255 }
                    } else if r < 30.0 {
                        12
                    } else {
                        205
                    };
                    b[3 * (x + y * 208)..][..3].fill(l);
                }
            }
            assert!(axes(&b, 208, 128).is_empty());
        }
    }
}
