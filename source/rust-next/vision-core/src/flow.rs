//! Bounded forward block matching on a 4-pixel grid.
//! Preserve the legacy visit order (zero, coarse, fine) and f32 storage.
//! A tie leaves the winning vector intact but drives its confidence to zero.
#![forbid(unsafe_code)]

#[derive(Clone, Copy, Default)]
struct Vector {
    dx: f32,
    dy: f32,
    confidence: f32,
}

fn sample(a: &[f32], b: &[f32], w: usize, h: usize, x: i32, y: i32) -> Vector {
    if x < 2 || y < 2 {
        return Vector::default();
    }
    let top = (y as usize - 2) * w + x as usize - 2;
    let offsets = [
        0,
        2,
        4,
        2 * w,
        2 * w + 2,
        2 * w + 4,
        4 * w,
        4 * w + 2,
        4 * w + 4,
    ];
    let values = offsets.map(|k| f64::from(a[top + k]));
    let sum: f64 = values.iter().sum();
    let sq: f64 = values.iter().map(|v| v * v).sum();
    if sq / 9.0 - (sum / 9.0).powi(2) < 0.00005 {
        return Vector::default();
    }
    let mut best = f64::INFINITY;
    let mut second = f64::INFINITY;
    // (0,0) and all lattice points may be visited again in the fine pass.
    // Skip them by construction. There is no per-block hash table.
    let mut pick = (0_i32, 0_i32);
    let mut cost = |mx: i32, my: i32, answer: &mut (i32, i32)| {
        let tx = x + mx;
        let ty = y + my;
        if tx < 2 || tx >= w as i32 - 2 || ty < 2 || ty >= h as i32 - 2 {
            return;
        }
        let origin = (ty as usize - 2) * w + tx as usize - 2;
        let mut error = 0.;
        for i in 0..9 {
            error += (values[i] - f64::from(b[origin + offsets[i]])).abs();
        }
        error /= 9.;
        if error < best {
            second = best;
            best = error;
            *answer = (mx, my);
        } else if error < second {
            second = error;
        }
    };
    cost(0, 0, &mut pick);
    for my in (-12..=12).step_by(3) {
        for mx in (-12..=12).step_by(3) {
            if (mx, my) != (0, 0) {
                cost(mx, my, &mut pick);
            }
        }
    }
    let (bx, by) = pick;
    for my in by - 2..=by + 2 {
        for mx in bx - 2..=bx + 2 {
            if mx % 3 != 0 || my % 3 != 0 {
                cost(mx, my, &mut pick);
            }
        }
    }
    if best >= 0.08 || !second.is_finite() {
        return Vector::default();
    }
    Vector {
        dx: pick.0 as f32,
        dy: pick.1 as f32,
        confidence: (((second - best) / 0.025).clamp(0., 1.) * (1. - best / 0.08).max(0.)) as f32,
    }
}

pub(crate) fn forward(a: &[f32], b: &[f32], w: usize, h: usize) -> Vec<f32> {
    let n = w * h;
    let gw = w.div_ceil(4);
    let gh = h.div_ceil(4);
    let mut grid = Vec::with_capacity(gw * gh);
    for j in 0..gh {
        for i in 0..gw {
            let x = (w as i32 - 3).min((4 * i + 2) as i32);
            let y = (h as i32 - 3).min((4 * j + 2) as i32);
            grid.push(sample(a, b, w, h, x, y));
        }
    }
    let mut out = vec![0_f32; 3 * n];
    for y in 0..h {
        let gy = ((y as f64 - 1.5) / 4.).clamp(0., (gh - 1) as f64);
        let y0 = gy as usize;
        let y1 = (y0 + 1).min(gh - 1);
        let v = gy - y0 as f64;
        for x in 0..w {
            let gx = ((x as f64 - 1.5) / 4.).clamp(0., (gw - 1) as f64);
            let x0 = gx as usize;
            let x1 = (x0 + 1).min(gw - 1);
            let u = gx - x0 as f64;
            let tl = grid[y0 * gw + x0];
            let tr = grid[y0 * gw + x1];
            let bl = grid[y1 * gw + x0];
            let br = grid[y1 * gw + x1];
            let mix = |a: f32, b: f32, c: f32, d: f32| {
                (f64::from(a) * (1. - u) + f64::from(b) * u) * (1. - v)
                    + (f64::from(c) * (1. - u) + f64::from(d) * u) * v
            };
            let p = y * w + x;
            out[p] = (mix(tl.dx, tr.dx, bl.dx, br.dx) * w as f64 / w as f64) as f32;
            out[p + n] = (mix(tl.dy, tr.dy, bl.dy, br.dy) * h as f64 / h as f64) as f32;
            out[p + 2 * n] = mix(tl.confidence, tr.confidence, bl.confidence, br.confidence) as f32;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn flat_and_sub_block_have_no_motion() {
        for (w, h) in [(1, 1), (4, 5), (8, 9), (256, 144)] {
            let a = vec![0.46; w * h];
            assert!(forward(&a, &a, w, h).iter().all(|&v| v == 0.));
        }
    }
    #[test]
    fn follows_an_exact_translation() {
        let (w, h) = (61, 48);
        let a: Vec<_> = (0..w * h)
            .map(|i| (((i + 4) * 177013) ^ (i * 13 + 53)) as u8 as f32 / 255.)
            .collect();
        let mut b = a.clone();
        b.rotate_right(3);
        let v = sample(&a, &b, w, h, 20, 20);
        assert_eq!((v.dx, v.dy), (3., 0.));
        assert!(v.confidence > 0.5);
    }
}
