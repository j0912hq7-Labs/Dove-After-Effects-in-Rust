use crate::{
    ae,
    error::{Fault, Result, ensure},
};
use serde::Serialize;

pub(crate) const MAX_FRAME: usize = 128 * 1024 * 1024;
pub(crate) const MAX_JOB: usize = 192 * 1024 * 1024;
pub(crate) const MAX_ROW: usize = 256 * 1024;

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
pub(crate) struct Time {
    pub value: i32,
    pub scale: u32,
}
impl Time {
    pub(crate) fn new(t: ae::A_Time) -> Result<Self> {
        ensure!(t.scale > 0, "invalid time scale")?;
        Ok(Self {
            value: t.value,
            scale: t.scale,
        })
    }
    pub(crate) fn host(self) -> ae::A_Time {
        ae::A_Time {
            value: self.value,
            scale: self.scale,
        }
    }
    pub(crate) fn equal(self, other: Self) -> bool {
        i128::from(self.value) * i128::from(other.scale)
            == i128::from(other.value) * i128::from(self.scale)
    }
    pub(crate) fn inside(self, duration: Self) -> bool {
        self.value >= 0
            && i128::from(self.value) * i128::from(duration.scale)
                < i128::from(duration.value) * i128::from(self.scale)
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
pub(crate) enum Depth {
    U8,
    U16Ae,
    F32,
}
impl Depth {
    pub(crate) fn project(raw: ae::AEGP_ProjBitDepth) -> Result<Self> {
        match raw {
            x if x == ae::AEGP_ProjBitDepth_8 as ae::AEGP_ProjBitDepth => Ok(Self::U8),
            x if x == ae::AEGP_ProjBitDepth_16 as ae::AEGP_ProjBitDepth => Ok(Self::U16Ae),
            x if x == ae::AEGP_ProjBitDepth_32 as ae::AEGP_ProjBitDepth => Ok(Self::F32),
            _ => Err(Fault::new("unknown project depth")),
        }
    }
    pub(crate) fn world(self) -> ae::AEGP_WorldType {
        match self {
            Self::U8 => ae::AEGP_WorldType_8 as _,
            Self::U16Ae => ae::AEGP_WorldType_16 as _,
            Self::F32 => ae::AEGP_WorldType_32 as _,
        }
    }
    pub(crate) fn unit(self) -> usize {
        match self {
            Self::U8 => 1,
            Self::U16Ae => 2,
            Self::F32 => 4,
        }
    }
    pub(crate) fn white(self) -> f64 {
        match self {
            Self::U8 => 255.,
            Self::U16Ae => f64::from(ae::PF_MAX_CHAN16),
            Self::F32 => 1.,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
pub(crate) struct Shape {
    pub width: usize,
    pub height: usize,
    pub depth: Depth,
}
impl Shape {
    pub(crate) fn checked(width: i32, height: i32, depth: Depth) -> Result<Self> {
        ensure!(
            (1..=16384).contains(&width) && (1..=16384).contains(&height),
            "composition size outside the experiment",
        )?;
        let shape = Self {
            width: width as usize,
            height: height as usize,
            depth,
        };
        ensure!(
            shape.bytes() <= MAX_FRAME && shape.row() <= MAX_ROW,
            "frame exceeds memory limit",
        )?;
        Ok(shape)
    }
    pub(crate) fn row(self) -> usize {
        self.width * 4 * self.depth.unit()
    }
    pub(crate) fn bytes(self) -> usize {
        self.row() * self.height
    }
    pub(crate) fn validate_stride(self, step: usize) -> Result<()> {
        ensure!(
            step >= self.row()
                && step <= MAX_ROW + 4096
                && step.checked_mul(self.height).is_some_and(|s| s <= MAX_JOB),
            "invalid host row stride",
        )
    }
    pub(crate) fn reduced(self, factor: usize) -> Self {
        Self {
            width: self.width / factor,
            height: self.height / factor,
            ..self
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
pub(crate) struct Snapshot {
    pub item_id: i32,
    pub item_flags: i32,
    pub shape: Shape,
    pub pixel_aspect: [i64; 2],
    pub current: Time,
    pub step: Time,
    pub duration: Time,
    pub display_start: Time,
    pub comp_factor: [i16; 2],
    pub dirty: bool,
}
impl Snapshot {
    pub(crate) fn validate(&self) -> Result<()> {
        ensure!(
            self.item_id > 0 && self.step.value > 0 && self.current.inside(self.duration),
            "no frame at this CTI",
        )?;
        ensure!(
            self.pixel_aspect.iter().all(|&p| p > 0),
            "invalid pixel aspect",
        )?;
        ensure!(
            self.comp_factor.iter().all(|&p| p > 0),
            "invalid viewer resolution",
        )
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
pub(crate) enum Pass {
    Original,
    Proxy,
    ProxyBlack,
}
impl Pass {
    pub(crate) fn file(self) -> &'static str {
        match self {
            Self::Original => "original.rgba",
            Self::Proxy => "proxy.rgba",
            Self::ProxyBlack => "proxy-black.rgba",
        }
    }
    pub(crate) fn matte(self) -> ae::AEGP_MatteMode {
        if self == Self::ProxyBlack {
            ae::AEGP_MatteMode_PREMUL_BLACK as _
        } else {
            ae::AEGP_MatteMode_STRAIGHT as _
        }
    }
}
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
pub(crate) struct Job {
    pub pass: Pass,
    pub factor: i16,
    pub shape: Shape,
}
impl Job {
    pub(crate) fn plan(source: Shape) -> Result<Vec<Self>> {
        // Pick an exact, same-axis divisor. No rounding or upscaling. In the
        // all-prime case retain a full read and state the missing proxy.
        let divisor = (2..=16).rev().find(|&f| {
            source.width.is_multiple_of(f)
                && source.height.is_multiple_of(f)
                && source.width.min(source.height) / f >= 120
        });
        let mut jobs = Vec::new();
        if let Some(f) = divisor {
            let small = source.reduced(f);
            for pass in [Pass::Proxy, Pass::ProxyBlack] {
                jobs.push(Self {
                    pass,
                    factor: f as i16,
                    shape: small,
                });
            }
        }
        jobs.push(Self {
            pass: Pass::Original,
            factor: 1,
            shape: source,
        });
        ensure!(
            jobs.iter().map(|j| j.shape.bytes()).sum::<usize>() <= MAX_JOB,
            "capture exceeds total output cap",
        )?;
        Ok(jobs)
    }
}
