//! A single worker owns a single module instance. Only offsets into the
//! module's own initialized buffers cross the boundary. No caller pointer
//! is accepted. Reacquire views after every call that can grow memory.
use crate::{ABI, Format, analyze, pcm::LIMIT_BYTES};
use std::cell::RefCell;

#[derive(Default)]
struct Job {
    input: Vec<u8>,
    result: Vec<f64>,
}
thread_local! {
    static JOB:RefCell<Job>=RefCell::new(Job::default());
}

#[unsafe(no_mangle)]
pub extern "C" fn audio_abi() -> u32 {
    ABI
}

#[unsafe(no_mangle)]
pub extern "C" fn audio_reserve(len: usize) -> usize {
    JOB.with_borrow_mut(|job| {
        job.result.clear();
        job.input.clear();
        if len == 0 || len > LIMIT_BYTES || job.input.try_reserve_exact(len).is_err() {
            return 0;
        }
        job.input.resize(len, 0);
        job.input.as_mut_ptr() as usize
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn audio_measure(rate: u32, channels: usize, bits: u32, flags: u32) -> usize {
    JOB.with_borrow_mut(|job| {
        job.result.clear();
        if flags > 3 {
            return 0;
        }
        let fmt = Format {
            rate,
            channels,
            bits,
            little: flags & 1 == 1,
            float: flags & 2 == 2,
        };
        let data = analyze(&job.input, fmt);
        job.input.clear();
        match data {
            Ok(rows) => {
                job.result = rows;
                job.result.len()
            }
            Err(_) => 0,
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn audio_result() -> usize {
    JOB.with_borrow(|job| {
        if job.result.is_empty() {
            0
        } else {
            job.result.as_ptr() as usize
        }
    })
}

// Request fields [cut, pointer, fd, first, last, tempo, desired, frames,
// offset, rule, lockedIndex, editFrame, hasEdit] then [time,conf,strength,attack,decay].
// Read little-endian bytes without assuming the input allocation's alignment.
#[unsafe(no_mangle)]
pub extern "C" fn audio_window() -> i32 {
    use crate::timing::{Conflict, Context, Hit, Rule, plan};
    JOB.with_borrow_mut(|job| {
        job.result.clear();
        let invalid = -(Conflict::Invalid as i32);
        if !job.input.len().is_multiple_of(8)
            || job.input.len() < 13 * 8
            || job.input.len() > (13 + 5 * 2000) * 8
        {
            return invalid;
        }
        let words = job
            .input
            .as_chunks::<8>()
            .0
            .iter()
            .map(|&w| f64::from_le_bytes(w))
            .collect::<Vec<_>>();
        job.input.clear();
        if !words.iter().all(|v| v.is_finite())
            || !(words.len() - 13).is_multiple_of(5)
            || [3, 4, 7, 8, 9, 10, 11, 12]
                .iter()
                .any(|&i| words[i].fract() != 0.0 || words[i].abs() > 1e9)
        {
            return invalid;
        }
        let rule = match words[9] as i32 {
            0 => Rule::Nearest,
            1 => Rule::Strongest,
            2 if words[10] >= 0. => Rule::Locked(words[10] as usize),
            _ => return invalid,
        };
        let context = Context {
            cut: words[0],
            pointer: words[1],
            frame_duration: words[2],
            first: words[3] as i32,
            last: words[4] as i32,
            tempo: words[5],
            desired: words[6],
            manual: (words[7] != -1.0).then_some(words[7] as i32),
            offset: words[8] as i32,
            rule,
            edit_frame: (words[12] == 1.0).then_some(words[11] as i32),
        };
        let hits = words[13..]
            .as_chunks::<5>()
            .0
            .iter()
            .map(|b| Hit {
                time: b[0],
                confidence: b[1],
                strength: b[2],
                attack: b[3],
                decay: b[4],
            })
            .collect::<Vec<_>>();
        match plan(context, &hits) {
            Ok(t) => {
                job.result.extend_from_slice(&[
                    t.index as f64,
                    t.start as f64,
                    t.peak as f64,
                    t.frames as f64,
                    t.pre as f64,
                    t.post as f64,
                ]);
                6
            }
            Err(e) => -(e as i32),
        }
    })
}
