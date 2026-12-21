use crate::{
    ae,
    error::{Fault, Result, ensure},
};
use std::{
    ffi::c_void,
    fs,
    io::ErrorKind,
    panic,
    path::{Path, PathBuf},
    ptr,
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};

/// No AEGP calls, user input, or path dereference inside the cancel callback.
/// AE may poll from a rendering thread during synchronous checkout.
pub(crate) struct Stop {
    began: Instant,
    limit: Duration,
    marker: PathBuf,
    requested: AtomicBool,
}

impl Stop {
    pub(crate) fn new(dir: &Path) -> Self {
        Self {
            began: Instant::now(),
            limit: Duration::from_secs(60),
            marker: dir.join("CANCEL"),
            requested: AtomicBool::new(false),
        }
    }
    pub(crate) fn check(&self) -> Result<()> {
        ensure!(self.began.elapsed() < self.limit, "capture time limit")?;
        ensure!(!self.requested.load(Ordering::Relaxed), "capture cancelled")?;
        match fs::symlink_metadata(&self.marker) {
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
            other => {
                self.requested.store(true, Ordering::Relaxed);
                match other {
                    Err(e) => Err(e.into()),
                    Ok(_) => Err(Fault::new("capture cancelled")),
                }
            }
        }
    }
    #[cfg(test)]
    pub(crate) fn simulate_late_cancel(&self) {
        self.requested.store(true, Ordering::Relaxed);
    }
    pub(crate) fn opaque(&self) -> ae::AEGP_CancelRefcon {
        ptr::from_ref(self).cast_mut().cast()
    }
    pub(crate) fn millis(&self) -> u128 {
        self.began.elapsed().as_millis()
    }
}

// SAFETY: The host only uses this callback during the synchronous render with the provided refcon.
pub(crate) unsafe extern "C" fn poll(
    context: *mut c_void,
    answer: *mut ae::A_Boolean,
) -> ae::A_Err {
    if answer.is_null() {
        return ae::A_Err_PARAMETER as _;
    }
    let cancel = panic::catch_unwind(|| {
        // SAFETY: only the synchronous render call receives this refcon,
        // Stop outlives that call and is Sync. On missing state, fail closed.
        unsafe { context.cast::<Stop>().as_ref() }.is_none_or(|stop| stop.check().is_err())
    })
    .unwrap_or(true);
    // SAFETY: AE provided a writable Boolean for this poll.
    unsafe { answer.write(u8::from(cancel)) };
    0
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn timeout_and_sticky_marker() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut stop = Stop::new(dir.path());
        stop.check()?;
        fs::write(&stop.marker, [])?;
        let mut answer = 0;
        // SAFETY: live Stop refcon and writable flag for synchronous poll.
        let rc = unsafe { poll(stop.opaque().cast(), &mut answer) };
        assert_eq!((rc, answer), (0, 1));
        fs::remove_file(&stop.marker)?;
        assert_eq!(stop.check(), Err(Fault::new("capture cancelled")));
        stop.limit = Duration::ZERO;
        assert_eq!(stop.check(), Err(Fault::new("capture time limit")));
        Ok(())
    }
}
