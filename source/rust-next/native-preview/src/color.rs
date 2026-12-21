//! Working space fingerprint only. No display conversion or ICC data, view
//! names, configuration paths or project file names leave the host.
use crate::{
    ae,
    error::{Result, ensure},
    host::Target,
    pica::{Lease, Session},
};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{ptr, slice};

#[derive(Debug, PartialEq, Eq, Serialize)]
pub(crate) struct Color {
    view_transform: Option<bool>,
    working: Space,
}
#[derive(Debug, PartialEq, Eq, Serialize)]
enum Space {
    Ocio,
    NoProfile,
    Icc {
        rgb: bool,
        length: u32,
        sha256: String,
    },
}

pub(crate) fn inspect(s: &Session<'_>, id: ae::AEGP_PluginID, target: &Target) -> Result<Color> {
    let cs = s.suite::<ae::AEGP_ColorSettingsSuite6>()?;
    let items = s.suite::<ae::AEGP_ItemSuite9>()?;
    let mut ocio = 0;
    let mut transform = 0;
    let mut view = ptr::null_mut();
    // SAFETY: Target belongs to the active project and the view (if any)
    // is only borrowed for this immediate query. No ownership transfer.
    unsafe {
        call!(items, AEGP_GetItemMRUView, target.item, &mut view);
        if !view.is_null() {
            call!(cs, AEGP_DoesViewHaveColorSpaceXform, view, &mut transform);
        }
        call!(cs, AEGP_IsOCIOColorManagementUsed, id, &mut ocio);
    }
    let view_transform = (!view.is_null()).then_some(transform != 0);
    if ocio != 0 {
        return Ok(Color {
            view_transform,
            working: Space::Ocio,
        });
    }
    let dispose = required!(cs, AEGP_DisposeColorProfile);
    let mut profile = ptr::null_mut();
    // SAFETY: target.comp is current. If a profile is returned, its first
    // use is to establish a unique guard with its matching disposal routine.
    let profile = unsafe {
        call!(
            cs,
            AEGP_GetNewWorkingSpaceColorProfile,
            id,
            target.comp,
            &mut profile
        );
        if profile.is_null() {
            return Ok(Color {
                view_transform,
                working: Space::NoProfile,
            });
        }
        Lease::owned(&cs, profile, dispose, "AEGP_DisposeColorProfile")?
    };
    let mem = s.suite::<ae::AEGP_MemorySuite1>()?;
    let free = required!(mem, AEGP_FreeMemHandle);
    let unlock = required!(mem, AEGP_UnlockMemHandle);
    let mut rgb = 0;
    let mut handle = ptr::null_mut();
    let mut length = 0;
    let mut data = ptr::null_mut();
    // SAFETY: The profile stays owned throughout both calls. Guards are
    // declared in acquisition order so memory unlock precedes handle free.
    let sha256 = unsafe {
        call!(cs, AEGP_IsRGBColorProfile, profile.raw(), &mut rgb);
        call!(
            cs,
            AEGP_GetNewICCProfileFromColorProfile,
            id,
            profile.raw(),
            &mut handle
        );
        let bytes = Lease::owned(&mem, handle, free, "AEGP_FreeMemHandle")?;
        call!(mem, AEGP_GetMemHandleSize, bytes.raw(), &mut length);
        ensure!(
            (128..=4 * 1024 * 1024).contains(&length),
            "ICC profile length outside budget",
        )?;
        call!(mem, AEGP_LockMemHandle, bytes.raw(), &mut data);
        let _lock = Lease::owned(&mem, bytes.raw(), unlock, "AEGP_UnlockMemHandle")?;
        ensure!(!data.is_null(), "locked ICC profile is null")?;
        // The host owns this range. Consume the initialized ICC image only,
        // not potential trailing padding in the enclosing handle.
        let head = slice::from_raw_parts(data.cast::<u8>(), 128);
        let size = u32::from_be_bytes([head[0], head[1], head[2], head[3]]);
        ensure!(
            (128..=length).contains(&size) && &head[36..40] == b"acsp",
            "invalid ICC header",
        )?;
        ensure!(
            (rgb != 0) == (&head[16..20] == b"RGB "),
            "inconsistent ICC color model",
        )?;
        length = size;
        let image = slice::from_raw_parts(data.cast::<u8>(), size as usize);
        format!("{:x}", Sha256::digest(image))
    };
    Ok(Color {
        view_transform,
        working: Space::Icc {
            rgb: rgb != 0,
            length,
            sha256,
        },
    })
}
