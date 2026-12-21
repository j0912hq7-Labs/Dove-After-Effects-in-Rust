//! Three-sample median, coverage, centroid and Euclidean distance to the subject.
#![forbid(unsafe_code)]
use super::{Fault, Result};

pub(crate) fn fields(data: &[u8], w: usize, h: usize) -> Result<Vec<u8>> {
    let n = w * h;
    if data.len() != 3 * n {
        return Err(Fault::Length);
    }
    let (a, rest) = data.split_at(n);
    let (b, c) = rest.split_at(n);
    let bound = (4 * (w * w + h * h) + 1) as i32;
    let mut plane = vec![bound; n];
    let mut out = Vec::with_capacity(3 * n + 24);
    let (mut mass, mut x, mut y) = (0_u64, 0_u64, 0_u64);
    // Exact horizontal distance in two sweeps. Only the second dimension needs
    // the lower envelope of parabolas. An empty row stays infinitely far.
    for j in 0..h {
        let mut last = None;
        for i in 0..w {
            let k = j * w + i;
            let m = c[k].clamp(a[k].min(b[k]), a[k].max(b[k]));
            mass += u64::from(m);
            x += (2 * i + 1) as u64 * u64::from(m);
            y += (2 * j + 1) as u64 * u64::from(m);
            out.push(m);
            if m >= 128 {
                last = Some(i);
            }
            if let Some(q) = last {
                plane[k] = ((i - q) * (i - q)) as i32;
            }
        }
        last = None;
        for i in (0..w).rev() {
            let k = j * w + i;
            if out[k] >= 128 {
                last = Some(i);
            }
            if let Some(q) = last {
                plane[k] = plane[k].min(((q - i) * (q - i)) as i32);
            }
        }
    }
    let mut sites = vec![0_usize; h];
    let mut cuts = vec![f64::INFINITY; h + 1];
    let mut col = vec![0_i32; h];
    cuts[0] = f64::NEG_INFINITY;
    let long = w.max(h) as f64;
    out.resize(n * 3, 0);
    for i in 0..w {
        for (j, cell) in col.iter_mut().enumerate() {
            *cell = plane[j * w + i];
        }
        let mut k = 0;
        sites[0] = 0;
        cuts[1] = f64::INFINITY;
        for q in 1..h {
            let split = loop {
                let v = sites[k];
                let d =
                    (f64::from(col[q] - col[v]) + (q * q - v * v) as f64) / (2 * (q - v)) as f64;
                if k == 0 || d > cuts[k] {
                    break d;
                }
                k -= 1;
            };
            k += 1;
            sites[k] = q;
            cuts[k] = split;
            cuts[k + 1] = f64::INFINITY;
        }
        k = 0;
        for j in 0..h {
            while cuts[k + 1] < j as f64 {
                k += 1;
            }
            let d = j.abs_diff(sites[k]);
            let sq = col[sites[k]] + (d * d) as i32;
            let value = ((f64::from(sq).sqrt() / long).min(1.) * 65535.).round() as u16;
            let off = n + 2 * (j * w + i);
            out[off..off + 2].copy_from_slice(&value.to_le_bytes());
        }
    }
    let centroid = |v: u64, len: usize| {
        if mass == 0 {
            0.5
        } else {
            v as f64 / 2. / mass as f64 / len as f64
        }
    };
    for v in [
        mass as f64 / 255. / n as f64,
        centroid(x, w),
        centroid(y, h),
    ] {
        out.extend_from_slice(&v.to_le_bytes());
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn empty_full_and_single_pixel() -> Result<()> {
        let (w, h) = (13, 7);
        let n = w * h;
        let mut masks = vec![0_u8; n * 3];
        let empty = fields(&masks, w, h)?;
        assert!(empty[n..3 * n].iter().all(|&v| v == 255));
        masks[n..].fill(255);
        let full = fields(&masks, w, h)?;
        assert!(full[n..3 * n].iter().all(|&v| v == 0));
        masks[n..2 * n].fill(0);
        masks[n + 3 * w + 6] = 128;
        let point = fields(&masks, w, h)?;
        for i in 0..n {
            let x = (i % w).abs_diff(6);
            let y = (i / w).abs_diff(3);
            let dist = (((x * x + y * y) as f64).sqrt() / 13. * 65535.).round() as u16;
            let offset = n + 2 * i;
            assert_eq!(&point[offset..offset + 2], &dist.to_le_bytes());
        }
        Ok(())
    }
}
