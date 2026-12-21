//! The exported input buffer is fixed-size. A synchronous, single-owner call
//! consumes it before the next request. No pointers are accepted from JS.
use crate::{Engine, LIMIT};
use std::cell::RefCell;

thread_local! {
    static IN:RefCell<Vec<u8>>=RefCell::new(vec![0;LIMIT]);
    static OUT:RefCell<String>=const{RefCell::new(String::new())};
    static ENGINE:RefCell<Engine>=RefCell::new(Engine::default());
}
#[unsafe(no_mangle)]
pub extern "C" fn dove_input() -> *mut u8 {
    IN.with_borrow_mut(|v| v.as_mut_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn dove_limit() -> usize {
    LIMIT
}
#[unsafe(no_mangle)]
pub extern "C" fn dove_call(n: usize) -> usize {
    if n > LIMIT {
        return 0;
    }
    let result = IN.with_borrow(|buf| ENGINE.with_borrow_mut(|e| e.process(&buf[..n])));
    let len = result.len();
    OUT.with_borrow_mut(|out| *out = result);
    len
}
#[unsafe(no_mangle)]
pub extern "C" fn dove_result() -> *const u8 {
    OUT.with_borrow(|s| s.as_ptr())
}
