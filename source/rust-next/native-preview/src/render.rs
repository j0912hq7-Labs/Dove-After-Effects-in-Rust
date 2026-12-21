//! All writes target transient RenderOptions, never Comp, Item or Project.
//! A world is borrowed from a receipt. Calling WorldSuite::Dispose on it
//! would double-free host-owned memory.
use crate::{
    ae, cancel, color,
    error::{Result, ensure},
    host::Target,
    model::{Depth, Job, Snapshot, Time},
    pica::{Access, Lease, Session},
    pixels::Rows,
    store::Store,
};
use std::{path::PathBuf, ptr};

pub(crate) fn capture(access: &Access, id: ae::AEGP_PluginID) -> Result<(PathBuf, &'static str)> {
    access.check_thread()?;
    let mut output = Store::new()?;
    let (source, space) = access.run(|s| {
        let stamp = Target::stamp(s)?;
        let source = Target::read(s)?;
        let jobs = Job::plan(source.snapshot.shape)?;
        let space = color::inspect(s, id, &source)?;
        for job in jobs {
            output.stop.check()?;
            render(s, id, &source, job, &mut output)?;
            s.clean()?;
            source.unchanged(s, &stamp)?;
        }
        ensure!(
            color::inspect(s, id, &source)? == space,
            "working color settings changed",
        )?;
        source.unchanged(s, &stamp)?;
        Ok((source.snapshot, space))
    })?;
    output.finish(&source, &space)
}

fn configure(
    opts: &ae::AEGP_RenderOptionsSuite4,
    handle: ae::AEGP_RenderOptionsH,
    src: &Snapshot,
    job: Job,
) -> Result<()> {
    let world = src.shape.depth.world();
    let order = ae::AEGP_ChannelOrder_ARGB as ae::AEGP_ChannelOrder;
    let quality = ae::AEGP_ItemQuality_BEST as ae::AEGP_ItemQuality;
    let field = ae::PF_Field_FRAME as ae::PF_Field;
    let zero = ae::A_Time { value: 0, scale: 0 };
    let (mut time, mut step) = (zero, zero);
    let (mut x, mut y) = (0, 0);
    let (mut actual_type, mut matte, mut guide, mut actual_quality) = (0, 0, 1, 0);
    let (mut actual_order, mut actual_field) = (1, 1);
    // SAFETY: The private options handle is live and owned by the caller's
    // Lease. The caller retains it through checkout and receipt check-in.
    unsafe {
        call!(opts, AEGP_SetTime, handle, src.current.host());
        call!(opts, AEGP_SetTimeStep, handle, src.step.host());
        call!(opts, AEGP_SetFieldRender, handle, field);
        call!(
            opts,
            AEGP_SetDownsampleFactor,
            handle,
            job.factor,
            job.factor
        );
        call!(opts, AEGP_SetMatteMode, handle, job.pass.matte());
        call!(opts, AEGP_SetChannelOrder, handle, order);
        call!(opts, AEGP_SetRenderGuideLayers, handle, 0);
        call!(opts, AEGP_SetRenderQuality, handle, quality);
        call!(opts, AEGP_GetWorldType, handle, &mut actual_type);
        // Older SDK documentation only permits setting 8/16 explicitly.
        // A float project must already report native float support.
        if actual_type != world && src.shape.depth != Depth::F32 {
            call!(opts, AEGP_SetWorldType, handle, world);
            call!(opts, AEGP_GetWorldType, handle, &mut actual_type);
        }
        call!(opts, AEGP_GetTime, handle, &mut time);
        call!(opts, AEGP_GetTimeStep, handle, &mut step);
        call!(opts, AEGP_GetFieldRender, handle, &mut actual_field);
        call!(opts, AEGP_GetDownsampleFactor, handle, &mut x, &mut y);
        call!(opts, AEGP_GetMatteMode, handle, &mut matte);
        call!(opts, AEGP_GetChannelOrder, handle, &mut actual_order);
        call!(opts, AEGP_GetRenderGuideLayers, handle, &mut guide);
        call!(opts, AEGP_GetRenderQuality, handle, &mut actual_quality);
    }
    ensure!(
        actual_type == world,
        "render options do not preserve native depth",
    )?;
    ensure!(
        Time::new(time)?.equal(src.current) && Time::new(step)?.equal(src.step),
        "render time or step changed",
    )?;
    ensure!(
        (x, y) == (job.factor, job.factor),
        "host refused downsample factor",
    )?;
    ensure!(
        matte == job.pass.matte() && actual_order == order,
        "host refused alpha or channel order",
    )?;
    ensure!(
        actual_field == field && guide == 0 && actual_quality == quality,
        "host refused full-quality progressive frame",
    )
}

fn render(
    s: &Session<'_>,
    id: ae::AEGP_PluginID,
    target: &Target,
    job: Job,
    output: &mut Store,
) -> Result<()> {
    let options = s.suite::<ae::AEGP_RenderOptionsSuite4>()?;
    let render = s.suite::<ae::AEGP_RenderSuite5>()?;
    let worlds = s.suite::<ae::AEGP_WorldSuite3>()?;
    let dispose = required!(options, AEGP_Dispose);
    let checkin = required!(render, AEGP_CheckinFrame);
    let mut opts = ptr::null_mut();
    // SAFETY: Active item came from AEGP_GetActiveItem in this session.
    // The disposer is resolved before allocation, then registered exactly once.
    let opts = unsafe {
        call!(options, AEGP_NewFromItem, id, target.item, &mut opts);
        Lease::owned(&options, opts, dispose, "AEGP_Dispose RenderOptions")?
    };
    configure(&options, opts.raw(), &target.snapshot, job)?;
    output.stop.check()?;
    let mut receipt = ptr::null_mut();
    let checkout_start = std::time::Instant::now();
    // SAFETY: Synchronous checkout only, no nested host calls in cancel::poll.
    // The immutable Stop refcon is valid for the entire call. Successful
    // checkout transfers one check-in duty even if a subsequent check fails.
    let receipt = unsafe {
        call!(
            render,
            AEGP_RenderAndCheckoutFrame,
            opts.raw(),
            Some(cancel::poll),
            output.stop.opaque(),
            &mut receipt
        );
        Lease::owned(&render, receipt, checkin, "AEGP_CheckinFrame")?
    };
    let checkout_us = checkout_start.elapsed().as_micros();
    output.stop.check()?;
    let mut world = ptr::null_mut();
    let mut rect = ae::A_LRect {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
    };
    let (mut width, mut height, mut kind, mut stride) = (0, 0, 0, 0);
    // SAFETY: World and CPU base address are borrowed from this receipt. Only
    // access a depth-specific pointer after verifying actual world metadata.
    let rows = unsafe {
        call!(render, AEGP_GetReceiptWorld, receipt.raw(), &mut world);
        ensure!(!world.is_null(), "null receipt world")?;
        call!(render, AEGP_GetRenderedRegion, receipt.raw(), &mut rect);
        call!(worlds, AEGP_GetType, world, &mut kind);
        call!(worlds, AEGP_GetSize, world, &mut width, &mut height);
        ensure!(
            kind == job.shape.depth.world(),
            "host changed frame precision",
        )?;
        ensure!(
            width == job.shape.width as i32 && height == job.shape.height as i32,
            "unexpected receipt size",
        )?;
        ensure!(
            [rect.left, rect.top, rect.right, rect.bottom] == [0, 0, width, height],
            "partial or ambiguous rendered region",
        )?;
        call!(worlds, AEGP_GetRowBytes, world, &mut stride);
        job.shape.validate_stride(stride as usize)?;
        let base = match job.shape.depth {
            Depth::U8 => {
                let mut p = ptr::null_mut();
                call!(worlds, AEGP_GetBaseAddr8, world, &mut p);
                p.cast::<u8>()
            }
            Depth::U16Ae => {
                let mut p = ptr::null_mut();
                call!(worlds, AEGP_GetBaseAddr16, world, &mut p);
                p.cast::<u8>()
            }
            Depth::F32 => {
                let mut p = ptr::null_mut();
                call!(worlds, AEGP_GetBaseAddr32, world, &mut p);
                p.cast::<u8>()
            }
        };
        Rows::borrowed(&receipt, base, job.shape, stride as usize)?
    };
    output.stream(
        job,
        [rect.left, rect.top, rect.right, rect.bottom],
        rows,
        checkout_us,
    )
}
