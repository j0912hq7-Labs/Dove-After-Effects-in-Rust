//! Host identity exists only inside an explicit menu callback. Times are
//! composition-local rationals. Display start never enters the render time.
use crate::{
    ae,
    error::{Fault, Result, ensure},
    model::{Depth, Shape, Snapshot, Time},
    pica::Session,
};
use std::ptr;

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Target {
    project: ae::AEGP_ProjectH,
    pub(crate) item: ae::AEGP_ItemH,
    pub(crate) comp: ae::AEGP_CompH,
    pub(crate) snapshot: Snapshot,
}

pub(crate) fn current_comp(s: &Session<'_>) -> Result<Option<ae::AEGP_ItemH>> {
    let items = s.suite::<ae::AEGP_ItemSuite9>()?;
    let mut item = ptr::null_mut();
    let mut kind = 0;
    // SAFETY: PICA owns the returned active item until the host changes
    // project state. No host event loop or render between these reads.
    unsafe {
        call!(items, AEGP_GetActiveItem, &mut item);
        if item.is_null() {
            return Ok(None);
        }
        call!(items, AEGP_GetItemType, item, &mut kind);
    }
    Ok((kind == ae::AEGP_ItemType_COMP as ae::AEGP_ItemType).then_some(item))
}

impl Target {
    pub(crate) fn read(s: &Session<'_>) -> Result<Self> {
        let projects = s.suite::<ae::AEGP_ProjSuite6>()?;
        let items = s.suite::<ae::AEGP_ItemSuite9>()?;
        let comps = s.suite::<ae::AEGP_CompSuite12>()?;
        let mut project = ptr::null_mut();
        let mut comp = ptr::null_mut();
        let mut dirty = 0;
        let mut depth = 0;
        let mut count = 0;
        let mut item_id = 0;
        let mut item_flags = 0;
        let (mut width, mut height) = (0, 0);
        let mut aspect = ae::A_Ratio { num: 0, den: 0 };
        let zero = ae::A_Time { value: 0, scale: 0 };
        let (mut current, mut step, mut duration, mut display) = (zero, zero, zero, zero);
        let mut factor = ae::AEGP_DownsampleFactor { xS: 0, yS: 0 };
        let item = current_comp(s)?.ok_or(Fault::new("select an active composition"))?;
        s.clean()?;
        // SAFETY: The active item was checked for COMP and the host owns
        // the returned non-null handles. Each output has its exact SDK type.
        unsafe {
            call!(projects, AEGP_GetNumProjects, &mut count);
            ensure!(count == 1, "expected a single active project")?;
            call!(projects, AEGP_GetProjectByIndex, 0, &mut project);
            ensure!(!project.is_null(), "null project")?;
            call!(projects, AEGP_ProjectIsDirty, project, &mut dirty);
            call!(projects, AEGP_GetProjectBitDepth, project, &mut depth);
            call!(items, AEGP_GetItemID, item, &mut item_id);
            call!(items, AEGP_GetItemFlags, item, &mut item_flags);
            call!(items, AEGP_GetItemDimensions, item, &mut width, &mut height);
            call!(items, AEGP_GetItemPixelAspectRatio, item, &mut aspect);
            call!(items, AEGP_GetItemCurrentTime, item, &mut current);
            call!(items, AEGP_GetItemDuration, item, &mut duration);
            call!(comps, AEGP_GetCompFromItem, item, &mut comp);
            ensure!(!comp.is_null(), "null composition")?;
            call!(comps, AEGP_GetCompFrameDuration, comp, &mut step);
            call!(comps, AEGP_GetCompDisplayStartTime, comp, &mut display);
            call!(comps, AEGP_GetCompDownsampleFactor, comp, &mut factor);
        }
        let snapshot = Snapshot {
            item_id,
            item_flags,
            shape: Shape::checked(width, height, Depth::project(depth)?)?,
            pixel_aspect: [aspect.num.into(), aspect.den.into()],
            current: Time::new(current)?,
            step: Time::new(step)?,
            duration: Time::new(duration)?,
            display_start: Time::new(display)?,
            comp_factor: [factor.xS, factor.yS],
            dirty: dirty != 0,
        };
        snapshot.validate()?;
        Ok(Self {
            project,
            item,
            comp,
            snapshot,
        })
    }
    pub(crate) fn stamp(s: &Session<'_>) -> Result<ae::AEGP_TimeStamp> {
        let render = s.suite::<ae::AEGP_RenderSuite5>()?;
        let mut stamp = ae::AEGP_TimeStamp { a: [0; 4] };
        // SAFETY: Writable timestamp of the same RenderSuite version.
        unsafe {
            call!(render, AEGP_GetCurrentTimestamp, &mut stamp);
        }
        Ok(stamp)
    }
    pub(crate) fn unchanged(&self, s: &Session<'_>, stamp: &ae::AEGP_TimeStamp) -> Result<()> {
        // Refresh identity BEFORE passing a potentially invalidated pointer
        // back to the host following a render.
        let now = Self::read(s)?;
        ensure!(
            *self == now,
            "project, composition, CTI, dirty or resolution changed",
        )?;
        let suite = s.suite::<ae::AEGP_RenderSuite5>()?;
        let mut changed = 1;
        // SAFETY: Fresh item and times are current. Timestamp is from the
        // same render suite earlier in the same synchronous callback.
        unsafe {
            call!(
                suite,
                AEGP_HasItemChangedSinceTimestamp,
                now.item,
                &now.snapshot.current.host(),
                &now.snapshot.step.host(),
                stamp,
                &mut changed
            );
        }
        ensure!(changed == 0, "frame changed during checkout")
    }
}
