//! Every acquired suite lives for one host callback. No API handle enters
//! another thread or survives a callback, apart from the two PICA functions.
use crate::{
    ae,
    error::{Fault, Result, ensure, status},
};
use std::{
    cell::Cell,
    ffi::{c_char, c_void},
    marker::PhantomData,
    ops::Deref,
    ptr::{self, NonNull},
    rc::Rc,
    thread::{self, ThreadId},
};

// SAFETY: PICA requires its exact NUL-terminated name/version pair and a writable suite slot.
type Acquire = unsafe extern "C" fn(*const c_char, i32, *mut *const c_void) -> i32;
// SAFETY: Only release a matching, successfully acquired suite on the original thread.
type Release = unsafe extern "C" fn(*const c_char, i32) -> i32;

#[derive(Clone, Copy)]
pub(crate) struct Access {
    acquire: Acquire,
    release: Release,
    owner: ThreadId,
}

impl Access {
    pub(crate) fn new(basic: &ae::SPBasicSuite) -> Result<Self> {
        Ok(Self {
            acquire: basic.AcquireSuite.ok_or(Fault::missing("AcquireSuite"))?,
            release: basic.ReleaseSuite.ok_or(Fault::missing("ReleaseSuite"))?,
            owner: thread::current().id(),
        })
    }
    pub(crate) fn check_thread(&self) -> Result<()> {
        ensure!(
            thread::current().id() == self.owner,
            "wrong AEGP callback thread",
        )
    }
    // Cleanup failures make the whole operation fail, even if rendering worked.
    pub(crate) fn run<T>(&self, body: impl FnOnce(&Session<'_>) -> Result<T>) -> Result<T> {
        self.check_thread()?;
        let session = Session {
            access: self,
            problem: Cell::new(None),
            main: PhantomData,
        };
        let result = body(&session);
        if let Some(failure) = session.problem.get() {
            return Err(failure);
        }
        result
    }
}

pub(crate) struct Session<'a> {
    access: &'a Access,
    problem: Cell<Option<Fault>>,
    main: PhantomData<Rc<()>>,
}

impl Session<'_> {
    pub(crate) fn suite<T: SuiteType>(&self) -> Result<Suite<'_, T>> {
        self.clean()?;
        let mut raw: *const c_void = ptr::null();
        // SAFETY: SuiteType is sealed below. Each literal is NUL terminated and
        // paired with its SDK version. PICA owns the returned function table.
        let rc = unsafe { (self.access.acquire)(T::NAME.as_ptr().cast(), T::VERSION, &mut raw) };
        status(rc, T::LABEL)?;
        let leased = Suite {
            session: self,
            raw: raw.cast::<T>(),
        };
        ensure!(
            !raw.is_null() && raw.cast::<T>().is_aligned(),
            "invalid suite table",
        )?;
        Ok(leased)
    }
    fn record(&self, rc: i32, stage: &'static str) {
        if rc != 0 && self.problem.get().is_none() {
            self.problem.set(Some(Fault { stage, code: rc }));
        }
    }
    pub(crate) fn clean(&self) -> Result<()> {
        match self.problem.get() {
            Some(err) => Err(err),
            None => Ok(()),
        }
    }
}

mod sealed {
    pub trait Sealed {}
}
pub(crate) trait SuiteType: sealed::Sealed {
    const NAME: &'static [u8];
    const VERSION: i32;
    const LABEL: &'static str;
}

macro_rules! define {
    ($ty:ident, $name:ident,$v:ident) => {
        impl sealed::Sealed for ae::$ty {}
        impl SuiteType for ae::$ty {
            const NAME: &'static [u8] = ae::$name;
            const VERSION: i32 = ae::$v as i32;
            const LABEL: &'static str = stringify!($ty);
        }
    };
}
define!(
    AEGP_RegisterSuite5,
    kAEGPRegisterSuite,
    kAEGPRegisterSuiteVersion5
);
define!(
    AEGP_CommandSuite1,
    kAEGPCommandSuite,
    kAEGPCommandSuiteVersion1
);
define!(
    AEGP_UtilitySuite6,
    kAEGPUtilitySuite,
    kAEGPUtilitySuiteVersion6
);
define!(AEGP_ProjSuite6, kAEGPProjSuite, kAEGPProjSuiteVersion6);
define!(AEGP_ItemSuite9, kAEGPItemSuite, kAEGPItemSuiteVersion9);
define!(AEGP_CompSuite12, kAEGPCompSuite, kAEGPCompSuiteVersion12);
define!(
    AEGP_RenderOptionsSuite4,
    kAEGPRenderOptionsSuite,
    kAEGPRenderOptionsSuiteVersion4
);
define!(
    AEGP_RenderSuite5,
    kAEGPRenderSuite,
    kAEGPRenderSuiteVersion5
);
define!(AEGP_WorldSuite3, kAEGPWorldSuite, kAEGPWorldSuiteVersion3);
define!(
    AEGP_ColorSettingsSuite6,
    kAEGPColorSettingsSuite,
    kAEGPColorSettingsSuiteVersion6
);
define!(
    AEGP_MemorySuite1,
    kAEGPMemorySuite,
    kAEGPMemorySuiteVersion1
);

pub(crate) struct Suite<'a, T: SuiteType> {
    session: &'a Session<'a>,
    raw: *const T,
}
impl<T: SuiteType> Deref for Suite<'_, T> {
    type Target = T;
    fn deref(&self) -> &T {
        // SAFETY: Only Session::suite constructs a usable Suite. Acquisition
        // succeeded for this exact version and the lease has not been released.
        unsafe { &*self.raw }
    }
}
impl<T: SuiteType> Drop for Suite<'_, T> {
    fn drop(&mut self) {
        // SAFETY: One release per acquisition, on the callback thread.
        let rc = unsafe { (self.session.access.release)(T::NAME.as_ptr().cast(), T::VERSION) };
        self.session.record(rc, "ReleaseSuite");
    }
}

// SAFETY: SDK disposers must receive a matching live handle exactly once.
type Dispose<T> = unsafe extern "C" fn(*mut T) -> i32;

/// A pointer-valued SDK resource. The owner suite remains borrowed by the
/// caller for the lifetime of this guard. Handles may themselves be pointers.
pub(crate) struct Lease<'a, T> {
    session: &'a Session<'a>,
    value: NonNull<T>,
    release: Dispose<T>,
    stage: &'static str,
}
impl<'a, T> Lease<'a, T> {
    /// # Safety
    /// The handle must have been returned by the owning suite, with exactly one
    /// corresponding release due and a lifetime spanning this borrow.
    // SAFETY: Caller transfers exactly one matching release obligation to this guard.
    pub(crate) unsafe fn owned<S: SuiteType>(
        suite: &'a Suite<'_, S>,
        value: *mut T,
        release: Dispose<T>,
        stage: &'static str,
    ) -> Result<Self> {
        let value = NonNull::new(value).ok_or(Fault::new("host returned a null resource"))?;
        Ok(Self {
            session: suite.session,
            value,
            release,
            stage,
        })
    }
    pub(crate) fn raw(&self) -> *mut T {
        self.value.as_ptr()
    }
}
impl<T> Drop for Lease<'_, T> {
    fn drop(&mut self) {
        // SAFETY: A Lease is not cloneable and can only be made by the owner
        // of one valid, outstanding host resource.
        let rc = unsafe { (self.release)(self.raw()) };
        self.session.record(rc, self.stage);
    }
}
