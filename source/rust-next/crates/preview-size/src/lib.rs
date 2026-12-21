//! Select a pixel grid that will not round either composition dimension.
//! Exact geometry alone is not a promise of pixel parity with a full render.

/// Limits passed by the host. Dimensions are physical pixels, before UI fitting.
/// `bytes_per_pixel` includes all requested pixel buffers. This is not the
/// total working set of the application, plugins, GPU or cross-process copies.
#[derive(Debug, Copy, Clone, Eq, PartialEq)]
pub struct Request {
    pub source: [u32; 2],
    pub minimum: [u32; 2],
    pub bytes_per_pixel: u32,
    pub budget: u64,
}

#[derive(Debug, Copy, Clone, Eq, PartialEq)]
pub struct Grid {
    pub factor: u32,
    pub size: [u32; 2],
    pub bytes: u64,
}

#[derive(Debug, Copy, Clone, Eq, PartialEq)]
pub enum Refusal {
    InvalidInput,
    NoExactFit { minimum_bytes: u128 },
}

/// Pick the smallest tested raster covering the requested content size.
/// The caller supplies verified AE factors, including 1 if supported.
/// A missing divisor or insufficient headroom is explicit. Never stretch a
/// frame, change the user's resolution, or blindly allocate a full frame.
pub fn choose(request: Request, supported: &[u32]) -> Result<Grid, Refusal> {
    let Request {
        source: [w, h],
        minimum: [min_w, min_h],
        bytes_per_pixel,
        budget,
    } = request;
    if [w, h, min_w, min_h, bytes_per_pixel].contains(&0)
        || !supported.contains(&1)
        || supported.contains(&0)
    {
        return Err(Refusal::InvalidInput);
    }

    let mut factor = 1;
    for &n in supported {
        if n > factor
            && w.is_multiple_of(n)
            && h.is_multiple_of(n)
            && w / n >= min_w.min(w)
            && h / n >= min_h.min(h)
        {
            factor = n;
        }
    }
    let size = [w / factor, h / factor];
    let bytes = u128::from(size[0]) * u128::from(size[1]) * u128::from(bytes_per_pixel);
    let too_big = Refusal::NoExactFit {
        minimum_bytes: bytes,
    };
    if bytes > u128::from(budget) {
        return Err(too_big);
    }
    Ok(Grid {
        factor,
        size,
        bytes: u64::try_from(bytes).map_err(|_| too_big)?,
    })
}

/// AE 27.0x78 factors measured on our Windows portrait fixture.
/// Supply a new list after independently validating another host.
pub const AE407: [u32; 15] = [18, 20, 16, 15, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
