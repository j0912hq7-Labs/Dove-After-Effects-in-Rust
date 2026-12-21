//! One AEGP, one menu item. No idle hook, listening socket, command string,
//! file request, or project mutation. The refcon is an identity token only.
use crate::{
    ae,
    error::{Fault, Result, ensure},
    host,
    pica::Access,
    render,
};
use std::{
    panic::{AssertUnwindSafe, catch_unwind},
    ptr,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};

struct Plugin {
    access: Access,
    id: ae::AEGP_PluginID,
    command: ae::AEGP_Command,
    busy: AtomicBool,
}
static CURRENT: Mutex<Option<Arc<Plugin>>> = Mutex::new(None);

fn state(global: ae::AEGP_GlobalRefcon) -> Result<Arc<Plugin>> {
    let plugin = CURRENT
        .lock()
        .map_err(|_| Fault::new("plugin state lock"))?
        .as_ref()
        .filter(|p| Arc::as_ptr(p).cast_mut().cast() == global)
        .cloned()
        .ok_or(Fault::new("stale plugin state"))?;
    plugin.access.check_thread()?;
    Ok(plugin)
}

fn boundary(body: impl FnOnce() -> Result<()>) -> ae::A_Err {
    match catch_unwind(AssertUnwindSafe(body)) {
        Ok(Ok(())) => 0,
        Ok(Err(e)) if e.code > 0 => e.code,
        _ => ae::A_Err_GENERIC as _,
    }
}

struct Busy<'a>(&'a AtomicBool);
impl Drop for Busy<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

// SAFETY: AEGP supplies the valid writable handled slot for this registered hook.
unsafe extern "C" fn command(
    global: ae::AEGP_GlobalRefcon,
    _refcon: ae::AEGP_CommandRefcon,
    cmd: ae::AEGP_Command,
    priority: ae::AEGP_HookPriority,
    already: ae::A_Boolean,
    handled: *mut ae::A_Boolean,
) -> ae::A_Err {
    boundary(|| {
        let plugin = state(global)?;
        if already != 0
            || cmd != plugin.command
            || priority != ae::AEGP_HP_BeforeAE as ae::AEGP_HookPriority
        {
            return Ok(());
        }
        ensure!(!handled.is_null(), "missing command status")?;
        // SAFETY: This is the explicitly registered command and handled is the
        // host's writable response. Other commands never touch this value.
        unsafe {
            handled.write(1);
        }
        if plugin.busy.swap(true, Ordering::AcqRel) {
            return Ok(());
        }
        let _busy = Busy(&plugin.busy);
        let message = match render::capture(&plugin.access, plugin.id) {
            Ok((path, marker)) => format!("Dove 取帧试验 {marker}\n{}", path.display()),
            Err(e) => format!("Dove 取帧未完成\n{e}"),
        };
        let text: Vec<u16> = message.encode_utf16().chain([0]).collect();
        plugin.access.run(|s| {
            let api = s.suite::<ae::AEGP_UtilitySuite6>()?;
            // SAFETY: UTF-16 string is NUL-terminated and live for synchronous reporting.
            unsafe {
                call!(api, AEGP_ReportInfoUnicode, plugin.id, text.as_ptr());
            }
            Ok(())
        })
    })
}

// SAFETY: Menu update runs on the registration thread with our live host token.
unsafe extern "C" fn update(
    global: ae::AEGP_GlobalRefcon,
    _refcon: ae::AEGP_UpdateMenuRefcon,
    _window: ae::AEGP_WindowType,
) -> ae::A_Err {
    boundary(|| {
        let plugin = state(global)?;
        plugin.access.run(|s| {
            let api = s.suite::<ae::AEGP_CommandSuite1>()?;
            let enabled = !plugin.busy.load(Ordering::Acquire) && host::current_comp(s)?.is_some();
            // SAFETY: Only our own menu command is affected by this callback.
            unsafe {
                if enabled {
                    call!(api, AEGP_EnableCommand, plugin.command);
                } else {
                    call!(api, AEGP_DisableCommand, plugin.command);
                }
            }
            Ok(())
        })
    })
}

// SAFETY: The host serializes shutdown with registration. No raw handle is dereferenced.
unsafe extern "C" fn death(
    global: ae::AEGP_GlobalRefcon,
    _refcon: ae::AEGP_DeathRefcon,
) -> ae::A_Err {
    boundary(|| {
        let plugin = state(global)?;
        let mut current = CURRENT
            .lock()
            .map_err(|_| Fault::new("plugin state lock"))?;
        ensure!(
            current.as_ref().is_some_and(|p| Arc::ptr_eq(p, &plugin)),
            "invalid shutdown token",
        )?;
        *current = None;
        Ok(())
    })
}

/// Adobe General Plugin initialization entry point.
///
/// # Safety
/// The host must supply a live SPBasicSuite and writable AEGP_GlobalRefcon
/// on its main thread. Registered hooks must follow the AEGP ABI. Entry and
/// shutdown are serialized by the host.
#[unsafe(no_mangle)]
// SAFETY: Entry requires the host-owned suite and writable refcon documented above.
pub unsafe extern "C" fn EntryPointFunc(
    basic: *mut ae::SPBasicSuite,
    _major: ae::A_long,
    _minor: ae::A_long,
    id: ae::AEGP_PluginID,
    global: *mut ae::AEGP_GlobalRefcon,
) -> ae::A_Err {
    boundary(|| {
        ensure!(
            !global.is_null() && global.is_aligned() && !basic.is_null() && basic.is_aligned(),
            "invalid AEGP entry arguments",
        )?;
        ensure!(
            CURRENT
                .lock()
                .map_err(|_| Fault::new("plugin state lock"))?
                .is_none(),
            "already registered",
        )?;
        // SAFETY: Validated host output pointer and SPBasicSuite, as required
        // by this entry point's contract. We retain only its function pointers.
        let access = unsafe {
            global.write(ptr::null_mut());
            Access::new(&*basic)?
        };
        let command_id = access.run(|s| {
            let register = s.suite::<ae::AEGP_RegisterSuite5>()?;
            let menu = s.suite::<ae::AEGP_CommandSuite1>()?;
            let mut id_command = 0;
            // SAFETY: Each hook signature is typed by the SDK. No host
            // resources are retained. The menu item is inserted last.
            unsafe {
                call!(menu, AEGP_GetUniqueCommand, &mut id_command);
                ensure!(id_command > 0, "invalid menu command")?;
                call!(
                    register,
                    AEGP_RegisterDeathHook,
                    id,
                    Some(death),
                    ptr::null_mut()
                );
                call!(
                    register,
                    AEGP_RegisterUpdateMenuHook,
                    id,
                    Some(update),
                    ptr::null_mut()
                );
                call!(
                    register,
                    AEGP_RegisterCommandHook,
                    id,
                    ae::AEGP_HP_BeforeAE as _,
                    id_command,
                    Some(command),
                    ptr::null_mut()
                );
                call!(
                    menu,
                    AEGP_InsertMenuCommand,
                    id_command,
                    c"Dove Preview Test - Active Frame".as_ptr(),
                    ae::AEGP_Menu_COMPOSITION as _,
                    ae::AEGP_MENU_INSERT_AT_BOTTOM
                );
            }
            Ok(id_command)
        })?;
        let plugin = Arc::new(Plugin {
            access,
            id,
            command: command_id,
            busy: AtomicBool::new(false),
        });
        let token = Arc::as_ptr(&plugin).cast_mut().cast();
        *CURRENT
            .lock()
            .map_err(|_| Fault::new("plugin state lock"))? = Some(plugin);
        // SAFETY: This host slot remains writable during initialization. The
        // token is only compared with the live Arc address, never dereferenced.
        unsafe {
            global.write(token);
        }
        Ok(())
    })
}

const _: ae::AEGP_PluginInitFunc = Some(EntryPointFunc);
