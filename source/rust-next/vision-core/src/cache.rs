//! A single model invocation owns this LRU. Slots never cross a model, job,
//! project epoch or interpreter; only independent inference output is cached.
#![forbid(unsafe_code)]
use super::{Fault, Result};

const MAX_SLOTS: usize = 32;
const BUDGET: usize = 96 * 1024 * 1024;
#[derive(Clone, Default, Copy)]
struct Slot {
    digest: [u8; 32],
    tick: u64,
}
#[derive(Default)]
pub struct Cache {
    slots: [Slot; MAX_SLOTS],
    tick: u64,
    shape: Option<(usize, usize)>,
}

impl Cache {
    pub fn access(&mut self, key: &[u8], w: usize, h: usize) -> Result<u32> {
        let digest: [u8; 32] = key.try_into().map_err(|_| Fault::Length)?;
        if w == 0 || h == 0 || w > 4096 || h > 4096 {
            return Err(Fault::Geometry);
        }
        if self.shape.get_or_insert((w, h)) != &(w, h) {
            return Err(Fault::Geometry);
        }
        let count = (BUDGET / (4 * w * h)).min(MAX_SLOTS);
        if count == 0 {
            return Err(Fault::Budget);
        }
        self.tick = self.tick.checked_add(1).ok_or(Fault::Budget)?;
        let mut victim = 0;
        for i in 0..count {
            if self.slots[i].tick != 0 && self.slots[i].digest == digest {
                self.slots[i].tick = self.tick;
                return Ok(i as u32 | 0x10000);
            }
            if self.slots[i].tick < self.slots[victim].tick {
                victim = i;
            }
        }
        self.slots[victim] = Slot {
            digest,
            tick: self.tick,
        };
        Ok(victim as u32)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn duplicates_keep_their_positions() -> Result<()> {
        let mut c = Cache::default();
        let mut computed = 0;
        for frame in (0..12).chain(0..12) {
            let code = c.access(&[frame; 32], 1024, 576)?;
            computed += u8::from(code < 65536);
            assert_eq!(code & 0xffff, frame as u32);
        }
        assert_eq!(c.tick, 24);
        assert_eq!(computed, 12);
        assert_eq!(c.access(&[0; 32], 1, 3), Err(Fault::Geometry));
        Ok(())
    }
    #[test]
    fn eviction_is_bounded() -> Result<()> {
        let mut c = Cache::default();
        for i in 0..80 {
            assert_eq!(c.access(&[i; 32], 2048, 2048)?, i as u32 % 6);
        }
        assert!(c.access(&[0; 32], 2048, 2048)? < 65536);
        Ok(())
    }
}
