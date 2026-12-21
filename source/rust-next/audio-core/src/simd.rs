//! Same arithmetic for native replay and Wasm. Fixed-size contiguous arrays
//! let LLVM choose vector loads without any unchecked memory operations.
use std::ops::{Add, Mul, Sub};

#[derive(Clone, Copy)]
pub struct F4([f32; 4]);

impl F4 {
    #[inline(always)]
    pub fn load(a: &[f32]) -> Self {
        Self([a[0], a[1], a[2], a[3]])
    }
    #[inline(always)]
    pub fn store(self, a: &mut [f32]) {
        a[..4].copy_from_slice(&self.0);
    }
}

macro_rules! four_lanes {
    ($name:ident, $method:ident, $op:tt) => {
        impl $name for F4 {
            type Output = Self;
            #[inline(always)]
            fn $method(self,rhs:Self) -> Self {
                Self(std::array::from_fn(|i| self.0[i] $op rhs.0[i]))
            }
        }
    };
}
four_lanes!(Add,add,+);
four_lanes!(Sub,sub,-);
four_lanes!(Mul,mul,*);
