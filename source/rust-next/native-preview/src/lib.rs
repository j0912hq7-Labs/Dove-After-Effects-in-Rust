//! A menu-only AE General Plugin readback experiment. No normal Dove imports.
//! The host entry point and all callbacks are isolated from panic propagation.

use after_effects_sys as ae;

// These macros deliberately do not hide an unsafe block. The caller is
// responsible for the safety and lifetime of every SDK argument.
macro_rules! required {
    ($table:expr,$field:ident) => {
        ($table)
            .$field
            .ok_or(crate::error::Fault::missing(stringify!($field)))?
    };
}
macro_rules! call {
    ($table:expr,$field:ident $(,$arg:expr)* $(,)?) => {{
        let fun = required!($table,$field);
        crate::error::status(fun($($arg),*),stringify!($field))?;
    }};
}

mod cancel;
mod color;
mod error;
mod host;
mod model;
mod pica;
mod pixels;
mod plugin;
mod render;
mod store;
#[cfg(test)]
mod tests;
