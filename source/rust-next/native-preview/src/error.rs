use std::fmt;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Fault {
    pub stage: &'static str,
    pub code: i32,
}

pub(crate) type Result<T> = std::result::Result<T, Fault>;

impl Fault {
    pub const fn new(stage: &'static str) -> Self {
        Self { stage, code: 0 }
    }
    pub const fn missing(stage: &'static str) -> Self {
        Self { stage, code: -1 }
    }
}

impl fmt::Display for Fault {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        if self.code == 0 {
            return f.write_str(self.stage);
        }
        write!(f, "{} ({})", self.stage, self.code)
    }
}
impl std::error::Error for Fault {}
impl From<std::io::Error> for Fault {
    fn from(err: std::io::Error) -> Self {
        Self {
            stage: "private capture I/O",
            code: err.raw_os_error().unwrap_or(-2),
        }
    }
}

pub(crate) fn status(code: i32, stage: &'static str) -> Result<()> {
    if code == 0 {
        Ok(())
    } else {
        Err(Fault { stage, code })
    }
}

// Check a predicate in place without turning it into a boolean mode flag.
macro_rules! ensure {
    ($condition:expr, $stage:expr $(,)?) => {{
        if $condition {
            Ok(())
        } else {
            Err($crate::error::Fault::new($stage))
        }
    }};
}
pub(crate) use ensure;
