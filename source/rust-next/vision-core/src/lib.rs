//! Safe, length-checked binary interface shared by native replay and the panel's
//! bundled Node worker. No native filenames, model code or host objects cross it.
//! Fields are little-endian. All allocations are owned by Rust.
mod cache;
mod depth;
#[path = "../../heritage-core/src/emblem.rs"]
mod emblem;
mod flow;
pub mod frame;
mod hub;
mod opaque;
mod pick;
#[path = "../../heritage-core/src/sort_map.rs"]
mod sort_map;
mod subject;

pub use cache::Cache;
use frame::Tile;
use std::cell::RefCell;
pub const MAX_INPUT: usize = 32 * 1024 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Fault {
    Geometry = 1,
    Length = 2,
    Budget = 3,
    Numeric = 4,
    Command = 5,
}
pub type Result<T> = std::result::Result<T, Fault>;

fn floats(data: &[u8]) -> Result<Vec<f32>> {
    if !data.len().is_multiple_of(4) {
        return Err(Fault::Length);
    }
    let mut v = Vec::with_capacity(data.len() / 4);
    for &b in data.as_chunks::<4>().0 {
        let a = f32::from_le_bytes(b);
        if !a.is_finite() {
            return Err(Fault::Numeric);
        }
        v.push(a);
    }
    Ok(v)
}
fn bytes(v: Vec<f32>) -> Vec<u8> {
    v.into_iter().flat_map(f32::to_le_bytes).collect()
}

#[derive(Clone, Copy, Default)]
pub struct Request {
    pub op: u32,
    pub w: usize,
    pub h: usize,
    pub dw: usize,
    pub dh: usize,
    pub channels: usize,
    pub depth: usize,
    pub first: usize,
    pub end: usize,
    pub gain: f64,
}
impl Request {
    pub fn run(self, data: &[u8], cache: &mut Cache) -> Result<Vec<u8>> {
        let Self {
            op,
            w,
            h,
            dw,
            dh,
            channels,
            depth,
            first,
            end,
            gain,
        } = self;
        if data.len() > MAX_INPUT {
            return Err(Fault::Budget);
        }
        if op == 13 {
            return opaque::rows(self, data);
        }
        if matches!(op, 1 | 8 | 10 | 11) {
            let block = Tile {
                source: [w, h],
                target: [dw, dh],
                rows: [first, end],
                channels,
                depth,
                gain,
            };
            return if op == 10 || op == 11 {
                block.anchor_tile(data, op == 11)
            } else if op == 8 {
                block.from_ae_capture(data)
            } else {
                block.resize(data)
            };
        }
        if op == 6 {
            return Ok(cache.access(data, w, h)?.to_le_bytes().to_vec());
        }
        let limit = if op == 3 { 256 } else { 2048 };
        if w == 0 || h == 0 || w > limit || h > limit {
            return Err(Fault::Geometry);
        }
        let n = w * h;
        match op {
            2 => subject::fields(data, w, h),
            3 => {
                if data.len() != 8 * n {
                    return Err(Fault::Length);
                }
                let images = floats(data)?;
                let (a, b) = images.split_at(n);
                Ok(bytes(flow::forward(a, b, w, h)))
            }
            4 => {
                if dw == 0 || dw > 2048 || data.len() != dw * dw * 4 {
                    return Err(Fault::Length);
                }
                Ok(bytes(depth::upsample(&floats(data)?, dw, w, h)?))
            }
            5 => {
                if data.len() != n * 4 && data.len() != n * 8 {
                    return Err(Fault::Length);
                }
                depth::apply(&floats(data)?, n)
            }
            7 => sort_map::rank_map(data, w, h).ok_or(Fault::Length),
            9 => pick::select(data, w, h, dw, dh, channels),
            12 => {
                if data.len() != n * 8 + 8 {
                    return Err(Fault::Length);
                }
                let (pixels, anchor) = data.split_at(n * 8);
                let (a, b) = pixels.split_at(n * 4);
                let pos = floats(anchor)?;
                let reply = emblem::match_anchors(a, b, w, h, [pos[0], pos[1]], true)
                    .map_err(|_| Fault::Geometry)?;
                Ok(bytes(reply.to_vec()))
            }
            // A single RGB reference, with a fixed size reply. No detection
            // returns eleven zeroes rather than a guessed centre.
            14 => {
                if !(48..=960).contains(&w) || !(48..=960).contains(&h) {
                    return Err(Fault::Geometry);
                }
                if data.len() != n * 3 {
                    return Err(Fault::Length);
                }
                let axes = hub::axes(data, w, h);
                let mut reply = vec![0.0; 11];
                reply[0] = axes.len() as f32;
                for (slot, a) in reply[1..].as_chunks_mut::<5>().0.iter_mut().zip(axes) {
                    slot.copy_from_slice(&[a.x, a.y, a.rx, a.ry, a.score]);
                }
                Ok(bytes(reply))
            }
            _ => Err(Fault::Command),
        }
    }
}

#[derive(Default)]
struct Exchange {
    input: Vec<u8>,
    output: Vec<u8>,
    cache: Cache,
}
thread_local! {static ARENA:RefCell<Exchange>=RefCell::default();}
#[unsafe(no_mangle)]
pub extern "C" fn vision_abi() -> u32 {
    10004
}
// Optional sorted-component selection, without changing existing operations.
#[unsafe(no_mangle)]
pub extern "C" fn vision_pick_version() -> u32 {
    1
}
#[unsafe(no_mangle)]
pub extern "C" fn vision_hub_version() -> u32 {
    1
}
#[unsafe(no_mangle)]
pub extern "C" fn vision_auto_fringe() -> u32 {
    1
}
#[unsafe(no_mangle)]
pub extern "C" fn vision_anchor_version() -> u32 {
    1
}
#[unsafe(no_mangle)]
pub extern "C" fn vision_coverage_version() -> u32 {
    1
}
#[unsafe(no_mangle)]
pub extern "C" fn vision_input(len: usize) -> usize {
    ARENA.with_borrow_mut(|a| {
        a.input.clear();
        a.output.clear();
        if len == 0 || len > MAX_INPUT || a.input.try_reserve(len).is_err() {
            return 0;
        }
        a.input.resize(len, 0);
        a.input.as_mut_ptr() as usize
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn vision_run(
    op: u32,
    w: usize,
    h: usize,
    dw: usize,
    dh: usize,
    channels: usize,
    depth: usize,
    first: usize,
    end: usize,
    gain: f64,
) -> i32 {
    ARENA.with_borrow_mut(|a| {
        a.output = Vec::new();
        let job = Request {
            op,
            w,
            h,
            dw,
            dh,
            channels,
            depth,
            first,
            end,
            gain,
        };
        let result = job.run(&a.input, &mut a.cache);
        a.input.clear();
        match result {
            Ok(out) => {
                a.output = out;
                a.output.len() as i32
            }
            Err(e) => -(e as i32),
        }
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn vision_output() -> usize {
    ARENA.with_borrow(|a| {
        if a.output.is_empty() {
            0
        } else {
            a.output.as_ptr() as usize
        }
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn vision_reset() {
    ARENA.with_borrow_mut(|a| *a = Exchange::default());
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn portal_axis_is_an_optional_bounded_reply() {
        let mut c = Cache::default();
        let r = Request {
            op: 14,
            w: 72,
            h: 64,
            ..Default::default()
        };
        let rgb = vec![0; 72 * 64 * 3];
        assert_eq!(r.run(&rgb, &mut c), Ok(vec![0; 44]));
        assert_eq!(r.run(&rgb[1..], &mut c), Err(Fault::Length));
        assert_eq!(
            Request { w: 961, ..r }.run(&[], &mut c),
            Err(Fault::Geometry)
        );
        assert_eq!(
            Request { h: 47, ..r }.run(&[], &mut c),
            Err(Fault::Geometry)
        );
    }
    #[test]
    fn coverage_is_once_and_independent_of_gain() -> Result<()> {
        let mut c = Cache::default();
        let base = Request {
            op: 10,
            w: 2,
            h: 1,
            dw: 1,
            dh: 1,
            first: 0,
            end: 1,
            channels: 4,
            depth: 8,
            gain: 1.,
        };
        let aligned = base.run(&[255, 128, 64, 128, 255, 255, 255, 0], &mut c)?;
        let pre = Request { op: 11, ..base }.run(&[128, 64, 32, 128, 255, 255, 255, 0], &mut c)?;
        assert_eq!(aligned, [64, 32, 16, 64]);
        assert_eq!(pre, aligned);
        assert_eq!(
            Request {
                op: 11,
                gain: 10.,
                ..base
            }
            .run(&[12, 8, 4, 128, 0, 0, 0, 0], &mut c)?,
            [60, 40, 20, 64]
        );
        let call = Request {
            op: 12,
            w: 120,
            h: 64,
            ..base
        };
        let mut raw = vec![0u8; 120 * 64 * 8];
        raw.extend(0.5f32.to_le_bytes());
        raw.extend(0.5f32.to_le_bytes());
        let ans = floats(&call.run(&raw, &mut c)?)?;
        assert_eq!(ans.len(), 12);
        assert_ne!(ans[0], 0.);
        raw.pop();
        assert_eq!(call.run(&raw, &mut c), Err(Fault::Length));
        Ok(())
    }
    #[test]
    fn reject_malformed_input() {
        let mut c = Cache::default();
        for op in 1..=12 {
            assert!(
                Request {
                    op,
                    w: usize::MAX,
                    h: 3,
                    ..Request::default()
                }
                .run(&[], &mut c)
                .is_err()
            );
            assert!(
                Request {
                    op,
                    w: 5,
                    h: 8,
                    ..Request::default()
                }
                .run(&[3], &mut c)
                .is_err()
            );
        }
        assert_eq!(vision_input(usize::MAX), 0);
        assert_eq!(vision_output(), 0);
    }
}
