//! Deterministic host-free ABI exercise. The same production entry point,
//! suite lookup, options roundtrip, receipt and file paths run in these tests.
use crate::{
    ae::*,
    error::{Fault, Result},
    model::{Depth, Job, Shape, Time},
    pica::{Access, SuiteType},
    pixels::{MatteCheck, Rows, Stats, reorder},
    render,
    store::Store,
};
use sha2::{Digest, Sha256};
use std::{
    any::Any,
    cell::RefCell,
    ffi::{CStr, c_char, c_void},
    fs, mem, ptr,
};

#[derive(Debug, Default, PartialEq, Eq, Clone, Copy)]
enum Issue {
    #[default]
    None,
    NoComp,
    Partial,
    NullWorld,
    WrongDepth,
    NoFloat,
    WrongTime,
    WrongFactor,
    NoCheckout,
    RegionError,
    LateCancel,
    CheckinError,
    DisposeError,
    Changed,
    CtiDrift,
    Dirty,
    WrongStride,
    NonFinite,
    BlackMismatch,
    InvalidIcc,
    Ocio,
    NoProfile,
    SuiteRelease,
    Opaque,
}

#[derive(Default)]
struct Host {
    issue: Issue,
    depth: Option<Depth>,
    acquired: u32,
    released: u32,
    allocated: u32,
    disposed: u32,
    checked_out: u32,
    returned: u32,
    profiles: u32,
    freed_profiles: u32,
    locks: u32,
    unlocks: u32,
    freed_icc: u32,
    order: Vec<&'static str>,
    current_factor: i16,
    matte: i32,
    requested: Vec<(i16, i32)>,
    current_time: Option<(i32, u32)>,
    step: Option<(i32, u32)>,
    data: Vec<u8>,
    icc: Vec<u8>,
    menu_enabled: bool,
    command: AEGP_CommandHook,
    update: AEGP_UpdateMenuHook,
    death: AEGP_DeathHook,
    reports: Vec<String>,
}

impl Host {
    fn depth(&self) -> Depth {
        self.depth.unwrap_or(Depth::U8)
    }
    fn side(&self) -> i32 {
        240 / i32::from(self.current_factor.max(1))
    }
    fn stride(&self) -> usize {
        self.side() as usize * 4 * self.depth().unit() + 16
    }
    fn channel(&self, v: f32) -> Vec<u8> {
        match self.depth() {
            Depth::U8 => vec![(255. * v).round() as u8],
            Depth::U16Ae => ((32768. * v).round() as u16).to_le_bytes().to_vec(),
            Depth::F32 => v.to_le_bytes().to_vec(),
        }
    }
    fn prepare(&mut self) {
        let side = self.side() as usize;
        let mut row = Vec::new();
        for x in 0..side {
            let alpha = if self.issue == Issue::Opaque {
                1.
            } else {
                [0.5, 0., 1.][x % 3]
            };
            let scale = if self.matte == AEGP_MatteMode_PREMUL_BLACK as AEGP_MatteMode
                && self.issue != Issue::BlackMismatch
            {
                alpha
            } else {
                1.
            };
            let (g, b) = if self.depth() == Depth::F32 {
                (-0.25, 2.)
            } else {
                (0.25, 1.)
            };
            let red = if self.issue == Issue::NonFinite {
                f32::NAN
            } else {
                0.75
            };
            for channel in [alpha, red * scale, g * scale, b * scale] {
                row.extend(self.channel(channel));
            }
        }
        row.extend([0xee; 16]); // Verify that neither file bytes nor statistics consume padding.
        self.data = row.repeat(side);
    }
}

thread_local! {
    static HOST:RefCell<Host>=RefCell::new(Host::default());
    static TABLES:Vec<Binding>=tables();
}

fn host<T>(action: impl FnOnce(&mut Host) -> T) -> T {
    HOST.with_borrow_mut(action)
}
fn issue(i: Issue) -> bool {
    host(|h| h.issue == i)
}
fn out<T>(dest: *mut T, value: T) -> i32 {
    if dest.is_null() || !dest.is_aligned() {
        return 17;
    }
    // SAFETY: Only called by the fake ABI functions below with their typed
    // output argument provided by the production bridge.
    unsafe {
        dest.write(value);
    }
    0
}
fn token<T>() -> *mut T {
    ptr::dangling_mut::<T>()
}
struct Binding {
    name: &'static [u8],
    version: i32,
    table: Box<dyn Any>,
}
macro_rules! table{
    ($ty:ident { $($field:ident($($arg:ident : $argty:ty),*) => $body:expr),+ $(,)? })=>{{
        // SAFETY: These bindgen suites consist entirely of nullable function
        // pointers. Unlisted operations must remain None to fail closed.
        let mut entry:$ty=unsafe{mem::zeroed()};
        $({
            // SAFETY: Each stub is called through its exact bindgen ABI on this test thread.
            unsafe extern "C" fn fake($($arg:$argty),*)->i32{$body}
            entry.$field=Some(fake);
        })+
        Binding{name:$ty::NAME,version:$ty::VERSION,table:Box::new(entry)}
    }}
}

// SAFETY: PICA calls use static suite names and a live output slot for each test.
unsafe extern "C" fn acquire(name: *const c_char, version: i32, slot: *mut *const c_void) -> i32 {
    // SAFETY: Access passes one of the sealed static SDK name constants.
    let name = unsafe { CStr::from_ptr(name) }.to_bytes_with_nul();
    TABLES.with(|all| {
        let Some(rec) = all
            .iter()
            .find(|rec| rec.name == name && rec.version == version)
        else {
            return 21;
        };
        host(|h| h.acquired += 1);
        out(slot, ptr::from_ref(rec.table.as_ref()).cast())
    })
}
// SAFETY: Fake release counts a matching suite release and retains no raw pointer.
unsafe extern "C" fn release(_name: *const c_char, _version: i32) -> i32 {
    host(|h| h.released += 1);
    if issue(Issue::SuiteRelease) { 23 } else { 0 }
}
fn basic() -> SPBasicSuite {
    // SAFETY: SPBasicSuite contains only nullable function pointers.
    let mut api: SPBasicSuite = unsafe { mem::zeroed() };
    api.AcquireSuite = Some(acquire);
    api.ReleaseSuite = Some(release);
    api
}
fn reset(depth: Depth, fault: Issue) -> Result<Access> {
    host(|h| {
        *h = Host {
            depth: Some(depth),
            issue: fault,
            ..Host::default()
        }
    });
    TABLES.with(|_| {});
    Access::new(&basic())
}

fn tables() -> Vec<Binding> {
    vec![
        table!(AEGP_ProjSuite6{
            AEGP_GetNumProjects(p:*mut i32)=>out(p,1),
            AEGP_GetProjectByIndex(_i:i32,p:*mut AEGP_ProjectH)=>out(p,token()),
            AEGP_ProjectIsDirty(_h:AEGP_ProjectH,p:*mut u8)=>out(p,u8::from(issue(Issue::Dirty)&&host(|h|h.returned>0))),
            AEGP_GetProjectBitDepth(_h:AEGP_ProjectH,p:*mut AEGP_ProjBitDepth)=>out(p,host(|h|match h.depth(){
                Depth::U8=>AEGP_ProjBitDepth_8 as _,Depth::U16Ae=>AEGP_ProjBitDepth_16 as _,Depth::F32=>AEGP_ProjBitDepth_32 as _})),
        }),
        table!(AEGP_ItemSuite9{
            AEGP_GetActiveItem(p:*mut AEGP_ItemH)=>out(p,if issue(Issue::NoComp){ptr::null_mut()}else{token()}),
            AEGP_GetItemType(_h:AEGP_ItemH,p:*mut AEGP_ItemType)=>out(p,AEGP_ItemType_COMP as _),
            AEGP_GetItemID(_h:AEGP_ItemH,p:*mut i32)=>out(p,777),
            AEGP_GetItemFlags(_h:AEGP_ItemH,p:*mut i32)=>out(p,AEGP_ItemFlag_HAS_VIDEO as _),
            AEGP_GetItemDimensions(_h:AEGP_ItemH,x:*mut i32,y:*mut i32)=>out(x,240)|out(y,240),
            AEGP_GetItemPixelAspectRatio(_h:AEGP_ItemH,p:*mut A_Ratio)=>out(p,A_Ratio{num:4,den:3}),
            AEGP_GetItemCurrentTime(_h:AEGP_ItemH,p:*mut A_Time)=>out(p,A_Time{value:if issue(Issue::CtiDrift)&&host(|h|h.returned>0){62062}else{61061},scale:30000}),
            AEGP_GetItemDuration(_h:AEGP_ItemH,p:*mut A_Time)=>out(p,A_Time{value:12,scale:1}),
            AEGP_GetItemMRUView(_h:AEGP_ItemH,p:*mut AEGP_ItemViewP)=>out(p,token()),
        }),
        table!(AEGP_CompSuite12{
            AEGP_GetCompFromItem(_i:AEGP_ItemH,p:*mut AEGP_CompH)=>out(p,token()),
            AEGP_GetCompFrameDuration(_c:AEGP_CompH,p:*mut A_Time)=>out(p,A_Time{value:1001,scale:30000}),
            AEGP_GetCompDisplayStartTime(_c:AEGP_CompH,p:*mut A_Time)=>out(p,A_Time{value:3600,scale:1}),
            AEGP_GetCompDownsampleFactor(_c:AEGP_CompH,p:*mut AEGP_DownsampleFactor)=>out(p,AEGP_DownsampleFactor{xS:3,yS:3}),
        }),
        color_table(),
        memory_table(),
        options_table(),
        render_table(),
        world_table(),
        register_table(),
        menu_table(),
        utility_table(),
    ]
}

fn color_table() -> Binding {
    table!(AEGP_ColorSettingsSuite6{
        AEGP_IsOCIOColorManagementUsed(_i:i32,p:*mut u8)=>out(p,u8::from(issue(Issue::Ocio))),
        AEGP_DoesViewHaveColorSpaceXform(_v:AEGP_ItemViewP,p:*mut u8)=>out(p,1),
        AEGP_GetNewWorkingSpaceColorProfile(_i:i32,_c:AEGP_CompH,p:*mut AEGP_ColorProfileP)=>{
            if issue(Issue::NoProfile){out(p,ptr::null_mut())}
            else{host(|h|h.profiles+=1);out(p,token())}
        },
        AEGP_DisposeColorProfile(_p:AEGP_ColorProfileP)=>{host(|h|{h.freed_profiles+=1;h.order.push("dispose ICC")});0},
        AEGP_IsRGBColorProfile(_c:AEGP_ConstColorProfileP,p:*mut u8)=>out(p,1),
        AEGP_GetNewICCProfileFromColorProfile(_i:i32,_c:AEGP_ConstColorProfileP,p:*mut AEGP_MemHandle)=>{
            host(|h|{
                h.icc=vec![0xaa;132];
                h.icc[..4].copy_from_slice(&128u32.to_be_bytes());
                h.icc[16..20].copy_from_slice(b"RGB ");
                if h.issue!=Issue::InvalidIcc{h.icc[36..40].copy_from_slice(b"acsp");}
            });
            out(p,token())
        },
    })
}

fn memory_table() -> Binding {
    table!(AEGP_MemorySuite1{
        AEGP_GetMemHandleSize(_h:AEGP_MemHandle,p:*mut AEGP_MemSize)=>out(p,host(|h|h.icc.len() as u32)),
        AEGP_LockMemHandle(_h:AEGP_MemHandle,p:*mut *mut c_void)=>out(p,host(|h|{h.locks+=1;h.icc.as_mut_ptr().cast()})),
        AEGP_UnlockMemHandle(_h:AEGP_MemHandle)=>{host(|h|{h.unlocks+=1;h.order.push("unlock ICC")});0},
        AEGP_FreeMemHandle(_h:AEGP_MemHandle)=>{host(|h|{h.freed_icc+=1;h.order.push("free ICC")});0},
    })
}

fn options_table() -> Binding {
    table!(AEGP_RenderOptionsSuite4{
        AEGP_NewFromItem(_i:i32,_item:AEGP_ItemH,p:*mut AEGP_RenderOptionsH)=>{
            host(|h|h.allocated+=1);out(p,token())
        },
        AEGP_Dispose(_h:AEGP_RenderOptionsH)=>{
            host(|h|{h.disposed+=1;h.order.push("dispose options")});
            if issue(Issue::DisposeError){36}else{0}
        },
        AEGP_SetTime(_h:AEGP_RenderOptionsH,t:A_Time)=>{host(|h|h.current_time=Some((t.value,t.scale)));0},
        AEGP_SetTimeStep(_h:AEGP_RenderOptionsH,t:A_Time)=>{host(|h|h.step=Some((t.value,t.scale)));0},
        AEGP_GetTime(_h:AEGP_RenderOptionsH,t:*mut A_Time)=>out(t,A_Time{value:if issue(Issue::WrongTime){61}else{61061},scale:30000}),
        AEGP_GetTimeStep(_h:AEGP_RenderOptionsH,t:*mut A_Time)=>out(t,A_Time{value:2002,scale:60000}),
        AEGP_SetFieldRender(_h:AEGP_RenderOptionsH,f:PF_Field)=>i32::from(f!=0),
        AEGP_GetFieldRender(_h:AEGP_RenderOptionsH,p:*mut PF_Field)=>out(p,0),
        AEGP_SetDownsampleFactor(_h:AEGP_RenderOptionsH,x:i16,y:i16)=>{host(|h|h.current_factor=x);i32::from(x!=y)},
        AEGP_GetDownsampleFactor(_h:AEGP_RenderOptionsH,x:*mut i16,y:*mut i16)=>{
            let f=host(|h|h.current_factor);
            out(x,f)|out(y,if issue(Issue::WrongFactor){f+1}else{f})
        },
        AEGP_SetMatteMode(_h:AEGP_RenderOptionsH,m:AEGP_MatteMode)=>{host(|h|h.matte=m);0},
        AEGP_GetMatteMode(_h:AEGP_RenderOptionsH,m:*mut AEGP_MatteMode)=>out(m,host(|h|h.matte)),
        AEGP_SetChannelOrder(_h:AEGP_RenderOptionsH,m:AEGP_ChannelOrder)=>i32::from(m!=0),
        AEGP_GetChannelOrder(_h:AEGP_RenderOptionsH,m:*mut AEGP_ChannelOrder)=>out(m,0),
        AEGP_SetRenderGuideLayers(_h:AEGP_RenderOptionsH,g:u8)=>i32::from(g),
        AEGP_GetRenderGuideLayers(_h:AEGP_RenderOptionsH,g:*mut u8)=>out(g,0),
        AEGP_SetRenderQuality(_h:AEGP_RenderOptionsH,q:AEGP_ItemQuality)=>i32::from(q!=1),
        AEGP_GetRenderQuality(_h:AEGP_RenderOptionsH,q:*mut AEGP_ItemQuality)=>out(q,1),
        AEGP_GetWorldType(_h:AEGP_RenderOptionsH,w:*mut AEGP_WorldType)=>out(w,if issue(Issue::NoFloat){Depth::U8.world()}else{host(|h|h.depth().world())}),
    })
}

fn render_table() -> Binding {
    table!(AEGP_RenderSuite5{
        AEGP_GetCurrentTimestamp(p:*mut AEGP_TimeStamp)=>out(p,AEGP_TimeStamp{a:[1,2,3,4]}),
        AEGP_HasItemChangedSinceTimestamp(_h:AEGP_ItemH,_t:*const A_Time,_s:*const A_Time,_stamp:*const AEGP_TimeStamp,p:*mut u8)=>out(p,u8::from(issue(Issue::Changed))),
        AEGP_RenderAndCheckoutFrame(_h:AEGP_RenderOptionsH,cancel:AEGP_RenderSuiteCheckForCancel,ctx:AEGP_CancelRefcon,p:*mut AEGP_FrameReceiptH)=>{
            let Some(poll)=cancel else{return 41;};
            let mut stop=1;
            // SAFETY: Same callback/context pair the bridge just provided.
            if unsafe{poll(ctx.cast(),&mut stop)}!=0 || stop!=0{return 42;}
            if issue(Issue::NoCheckout){return 43;}
            if issue(Issue::LateCancel){
                // SAFETY: The production checkout retains this Stop until the mock returns.
                unsafe {&*ctx.cast::<crate::cancel::Stop>()}.simulate_late_cancel();
            }
            host(|h|{h.prepare();h.requested.push((h.current_factor,h.matte));h.checked_out+=1;});
            out(p,token())
        },
        AEGP_CheckinFrame(_h:AEGP_FrameReceiptH)=>{
            host(|h|{h.returned+=1;h.data.clear();h.order.push("checkin")});
            if issue(Issue::CheckinError){44}else{0}
        },
        AEGP_GetReceiptWorld(_h:AEGP_FrameReceiptH,p:*mut AEGP_WorldH)=>out(p,if issue(Issue::NullWorld){ptr::null_mut()}else{token()}),
        AEGP_GetRenderedRegion(_h:AEGP_FrameReceiptH,p:*mut A_LRect)=>{
            if issue(Issue::RegionError){return 45;}
            let side=host(|h|h.side());
            out(p,A_LRect{left:0,top:0,right:side,bottom:side-i32::from(issue(Issue::Partial))})
        },
    })
}

fn world_table() -> Binding {
    table!(AEGP_WorldSuite3{
        AEGP_GetType(_w:AEGP_WorldH,p:*mut AEGP_WorldType)=>out(p,if issue(Issue::WrongDepth){99}else{host(|h|h.depth().world())}),
        AEGP_GetSize(_w:AEGP_WorldH,x:*mut i32,y:*mut i32)=>out(x,host(|h|h.side()))|out(y,host(|h|h.side())),
        AEGP_GetRowBytes(_w:AEGP_WorldH,p:*mut u32)=>out(p,if issue(Issue::WrongStride){1}else{host(|h|h.stride() as u32)}),
        AEGP_GetBaseAddr8(_w:AEGP_WorldH,p:*mut *mut PF_Pixel8)=>out(p,host(|h|h.data.as_mut_ptr().cast())),
        AEGP_GetBaseAddr16(_w:AEGP_WorldH,p:*mut *mut PF_Pixel16)=>out(p,host(|h|h.data.as_mut_ptr().cast())),
        AEGP_GetBaseAddr32(_w:AEGP_WorldH,p:*mut *mut PF_PixelFloat)=>out(p,host(|h|h.data.as_mut_ptr().cast())),
    })
}

fn register_table() -> Binding {
    table!(AEGP_RegisterSuite5{
        AEGP_RegisterDeathHook(_id:i32,h:AEGP_DeathHook,_r:AEGP_DeathRefcon)=>{host(|s|s.death=h);0},
        AEGP_RegisterUpdateMenuHook(_id:i32,h:AEGP_UpdateMenuHook,_r:AEGP_UpdateMenuRefcon)=>{host(|s|s.update=h);0},
        AEGP_RegisterCommandHook(_id:i32,_p:AEGP_HookPriority,_c:AEGP_Command,h:AEGP_CommandHook,_r:AEGP_CommandRefcon)=>{host(|s|s.command=h);0},
    })
}
fn menu_table() -> Binding {
    table!(AEGP_CommandSuite1{
        AEGP_GetUniqueCommand(p:*mut i32)=>out(p,590),
        AEGP_InsertMenuCommand(c:i32,_name:*const A_char,_m:AEGP_MenuID,_pos:i32)=>i32::from(c!=590),
        AEGP_EnableCommand(c:i32)=>{host(|s|s.menu_enabled=true);i32::from(c!=590)},
        AEGP_DisableCommand(c:i32)=>{host(|s|s.menu_enabled=false);i32::from(c!=590)},
    })
}
fn utility_table() -> Binding {
    table!(AEGP_UtilitySuite6{
        AEGP_ReportInfoUnicode(_id:i32,text:*const u16)=>{
            let mut data=Vec::new();
            for n in 0..4096{
                // SAFETY: The production caller supplies NUL-terminated UTF-16.
                let unit=unsafe{*text.add(n)};
                if unit==0{break;}
                data.push(unit);
            }
            host(|s|s.reports.push(String::from_utf16_lossy(&data)));
            0
        },
    })
}

fn balanced() {
    host(|h| {
        assert_eq!(h.acquired, h.released);
        assert_eq!(h.allocated, h.disposed);
        assert_eq!(h.checked_out, h.returned);
        assert_eq!(h.profiles, h.freed_profiles);
        assert_eq!(h.locks, h.unlocks);
        assert_eq!(h.locks, h.freed_icc);
        for (i, action) in h.order.iter().enumerate() {
            if *action == "checkin" {
                assert_eq!(h.order[i + 1], "dispose options");
            }
            if *action == "unlock ICC" {
                assert_eq!(h.order[i + 1..i + 3], ["free ICC", "dispose ICC"]);
            }
        }
    });
}
fn verify(
    dir: &std::path::Path,
    marker: &str,
    depth: Depth,
) -> std::result::Result<serde_json::Value, Box<dyn std::error::Error>> {
    assert_eq!(dir.parent(), Some(std::env::temp_dir().as_path()));
    assert!(
        dir.file_name()
            .is_some_and(|n| n.to_string_lossy().starts_with("DoveFrame-v1-"))
    );
    assert!(matches!(marker, "REVIEW" | "READY"));
    let report = fs::read(dir.join("report.json"))?;
    let json: serde_json::Value = serde_json::from_slice(&report)?;
    assert_eq!(
        fs::read_to_string(dir.join(marker))?,
        format!("{:x}\n", Sha256::digest(&report))
    );
    assert_eq!(json["schema"], "dove-frame/v1");
    assert_eq!(json["source"]["item_id"], 777);
    assert_eq!(json["source"]["current"]["value"], 61061);
    assert_eq!(json["source"]["step"]["value"], 1001);
    assert_eq!(json["source"]["display_start"]["value"], 3600);
    assert_eq!(json["source"]["comp_factor"], serde_json::json!([3, 3]));
    assert_eq!(json["matte"]["samples"], 120 * 120);
    for (i, name) in ["proxy.rgba", "proxy-black.rgba", "original.rgba"]
        .iter()
        .enumerate()
    {
        let frame = &json["frames"][i];
        let raw = fs::read(dir.join(name))?;
        let side = if i == 2 { 240 } else { 120 };
        assert_eq!(frame["name"], **name);
        assert_eq!(frame["output_row_bytes"], side * 4 * depth.unit());
        assert_eq!(frame["host_row_bytes"], side * 4 * depth.unit() + 16);
        assert_eq!(frame["sha256"], format!("{:x}", Sha256::digest(&raw)));
        assert!(
            frame["checkout_us"].is_u64()
                && frame["stream_us"].is_u64()
                && json["verify_us"].is_u64()
        );
        assert_eq!(raw.len(), side * side * 4 * depth.unit());
        if i != 1 && !issue(Issue::Opaque) {
            let pixel = match depth {
                Depth::U8 => vec![191, 64, 255, 128],
                Depth::U16Ae => [24576_u16, 8192, 32768, 16384]
                    .into_iter()
                    .flat_map(u16::to_le_bytes)
                    .collect(),
                Depth::F32 => [0.75_f32, -0.25, 2., 0.5]
                    .into_iter()
                    .flat_map(f32::to_le_bytes)
                    .collect(),
            };
            assert_eq!(&raw[..pixel.len()], pixel);
            assert_eq!(frame["stats"]["alpha_zero"], side * side / 3);
            assert_eq!(frame["stats"]["alpha_partial"], side * side / 3);
            if depth == Depth::F32 {
                assert_eq!(frame["stats"]["negative_rgb"], side * side);
                assert_eq!(frame["stats"]["hdr_rgb"], side * side);
            }
        }
        fs::remove_file(dir.join(name))?;
    }
    fs::remove_file(dir.join("report.json"))?;
    fs::remove_file(dir.join(marker))?;
    fs::remove_dir(dir)?;
    Ok(json)
}

#[test]
fn three_native_depths_exact_pixels_rational_time_and_release()
-> std::result::Result<(), Box<dyn std::error::Error>> {
    for depth in [Depth::U8, Depth::U16Ae, Depth::F32] {
        let access = reset(depth, Issue::None)?;
        let (dir, marker) = render::capture(&access, 57)?;
        let json = verify(&dir, marker, depth)?;
        assert_eq!(marker, "READY");
        assert_eq!(json["alpha_test"], "partial-alpha-checked");
        assert_eq!(json["color"]["working"]["Icc"]["length"], 128);
        assert_eq!(
            json["color"]["working"]["Icc"]["sha256"],
            host(|h| format!("{:x}", Sha256::digest(&h.icc[..128])))
        );
        assert_eq!(json["color"]["view_transform"], true);
        host(|h| {
            assert_eq!(h.current_time, Some((61061, 30000)));
            assert_eq!(h.step, Some((1001, 30000)));
            assert_eq!(h.requested, [(2, 0), (2, 1), (1, 0)]);
            assert_eq!(h.returned, 3);
        });
        balanced();
    }
    Ok(())
}

#[test]
fn all_failure_injections_fail_closed_and_release() -> Result<()> {
    for fault in [
        Issue::NoComp,
        Issue::Partial,
        Issue::NullWorld,
        Issue::WrongDepth,
        Issue::NoFloat,
        Issue::WrongTime,
        Issue::WrongFactor,
        Issue::NoCheckout,
        Issue::RegionError,
        Issue::LateCancel,
        Issue::CheckinError,
        Issue::DisposeError,
        Issue::Changed,
        Issue::CtiDrift,
        Issue::Dirty,
        Issue::WrongStride,
        Issue::NonFinite,
        Issue::InvalidIcc,
        Issue::SuiteRelease,
    ] {
        let access = reset(Depth::F32, fault)?;
        let failure = render::capture(&access, 57).expect_err("unexpected capture");
        balanced();
        match fault {
            Issue::CheckinError => assert_eq!(failure.stage, "AEGP_CheckinFrame"),
            Issue::DisposeError => assert_eq!(failure.stage, "AEGP_Dispose RenderOptions"),
            Issue::SuiteRelease => assert_eq!(failure.stage, "ReleaseSuite"),
            Issue::WrongFactor | Issue::WrongTime | Issue::NoFloat | Issue::NoCheckout => {
                assert_eq!(host(|h| h.returned), 0)
            }
            Issue::NoComp | Issue::InvalidIcc => assert_eq!(host(|h| h.allocated), 0),
            _ => assert_eq!(host(|h| h.returned), 1, "{fault:?}"),
        }
    }
    Ok(())
}

#[test]
fn matte_mismatch_and_opaque_never_claim_alpha_validation()
-> std::result::Result<(), Box<dyn std::error::Error>> {
    for (fault, expected) in [
        (Issue::BlackMismatch, "matte-mismatch"),
        (Issue::Opaque, "no-partial-alpha"),
    ] {
        let access = reset(Depth::U8, fault)?;
        let (dir, marker) = render::capture(&access, 57)?;
        let json = verify(&dir, marker, Depth::U8)?;
        assert_eq!(marker, "REVIEW");
        assert_eq!(json["alpha_test"], expected);
        balanced();
    }
    Ok(())
}

#[test]
fn ocio_and_unmanaged_never_fabricate_icc() -> std::result::Result<(), Box<dyn std::error::Error>> {
    for (fault, expected) in [(Issue::Ocio, "Ocio"), (Issue::NoProfile, "NoProfile")] {
        let access = reset(Depth::U8, fault)?;
        let (dir, marker) = render::capture(&access, 57)?;
        let json = verify(&dir, marker, Depth::U8)?;
        assert_eq!(json["color"]["working"], expected);
        assert_eq!(host(|h| h.profiles), 0);
        balanced();
    }
    Ok(())
}

#[test]
fn entry_point_needs_an_explicit_command_and_valid_active_comp()
-> std::result::Result<(), Box<dyn std::error::Error>> {
    let _access = reset(Depth::U8, Issue::NoComp)?;
    let mut api = basic();
    let mut global = ptr::null_mut();
    // SAFETY: Typed basic suite and writable global slot remain alive for
    // the duration of this fake host's callback sequence.
    let init = unsafe { crate::plugin::EntryPointFunc(&mut api, 1, 0, 57, &mut global) };
    assert_eq!(init, 0);
    let (Some(command), Some(update), Some(death)) = host(|h| (h.command, h.update, h.death))
    else {
        return Err("host did not receive all three hooks".into());
    };
    assert!(!global.is_null());
    let mut handled = 0;
    // SAFETY: All callbacks came from this live plugin's register suite.
    unsafe {
        assert_eq!(update(global, ptr::null_mut(), 0), 0);
        assert!(!host(|h| h.menu_enabled));
        host(|h| h.issue = Issue::None);
        assert_eq!(update(global, ptr::null_mut(), 0), 0);
        assert!(host(|h| h.menu_enabled));
        for (id, priority, previous) in [(591, 1, 0), (590, 1, 1), (590, 2, 0)] {
            assert_eq!(
                command(
                    global,
                    ptr::null_mut(),
                    id,
                    priority,
                    previous,
                    &mut handled
                ),
                0
            );
            assert_eq!(handled, 0);
        }
        assert_eq!(host(|h| h.allocated), 0);
        assert_eq!(command(global, ptr::null_mut(), 590, 1, 0, &mut handled), 0);
        assert_eq!(handled, 1);
        assert_eq!(death(global, ptr::null_mut()), 0);
        // Invalid token must be rejected before making any PICA calls.
        assert_ne!(update(ptr::null_mut(), ptr::null_mut(), 0), 0);
    }
    assert_eq!(host(|h| h.returned), 3);
    assert_eq!(host(|h| h.reports.len()), 1);
    let message = host(|h| h.reports[0].clone());
    let Some(path) = message.strip_prefix("Dove 取帧试验 READY\n") else {
        return Err("missing report".into());
    };
    verify(std::path::Path::new(path), "READY", Depth::U8)?;
    balanced();
    Ok(())
}

#[test]
fn wrong_thread_and_missing_api_are_rejected_before_acquire() -> Result<()> {
    let access = reset(Depth::U8, Issue::None)?;
    let outcome = std::thread::spawn(move || render::capture(&access, 57))
        .join()
        .map_err(|_| Fault::new("unexpected worker panic"))?;
    assert_eq!(outcome, Err(Fault::new("wrong AEGP callback thread")));
    let mut unavailable = basic();
    unavailable.ReleaseSuite = None;
    assert!(Access::new(&unavailable).is_err());
    assert_eq!(host(|h| h.acquired), 0);
    Ok(())
}

#[test]
fn resource_and_timing_limits() -> Result<()> {
    let high = Shape::checked(2160, 3840, Depth::F32)?;
    let jobs = Job::plan(high)?;
    assert_eq!(
        jobs.iter().map(|j| j.factor).collect::<Vec<_>>(),
        [16, 16, 1]
    );
    assert_eq!((jobs[0].shape.width, jobs[0].shape.height), (135, 240));
    assert_eq!(Job::plan(Shape::checked(3839, 2160, Depth::U8)?)?.len(), 1);
    for (w, h) in [(0, 1), (1, -1), (1, 16385), (7680, 4320)] {
        assert!(Shape::checked(w, h, Depth::F32).is_err());
    }
    assert!(high.validate_stride(usize::MAX).is_err());
    assert!(high.validate_stride(high.row() - 1).is_err());
    assert!(Time::new(A_Time { value: 0, scale: 0 }).is_err());
    let duration = Time::new(A_Time {
        value: 10,
        scale: 1,
    })?;
    assert!(!duration.inside(duration));
    assert!(
        Time {
            value: 299999,
            scale: 30000
        }
        .inside(duration)
    );
    assert!(
        !Time {
            value: -1,
            scale: 30000
        }
        .inside(duration)
    );
    Ok(())
}

#[test]
fn no_padding_no_nan_no_overread_and_negative_zero_survives() -> Result<()> {
    let shape = Shape::checked(1, 1, Depth::F32)?;
    let raw: Vec<u8> = [0.25_f32, -0., 2., -1.]
        .into_iter()
        .flat_map(f32::to_le_bytes)
        .collect();
    // SAFETY: One complete visible scanline is owned by raw.
    let rows = unsafe { Rows::borrowed(&raw, raw.as_ptr(), shape, shape.row())? };
    assert!(rows.get(1).is_err());
    let mut out = [0; 16];
    let mut stats = Stats::default();
    reorder(rows.get(0)?, &mut out, Depth::F32, &mut stats, None)?;
    assert_eq!(out[..4], (-0.0_f32).to_le_bytes());
    assert_eq!(stats.negative_rgb, 1);
    assert_eq!(stats.hdr_rgb, 1);
    assert!(reorder(&raw[..15], &mut out, Depth::F32, &mut stats, None).is_err());
    let mut check = MatteCheck::default();
    reorder(
        &[0, 0, 0, 0],
        &mut [0; 4],
        Depth::U8,
        &mut Stats::default(),
        Some((&[0, 0, 0, 128], &mut check)),
    )?;
    assert_eq!(check.alpha_mismatch, 1);
    assert!(!check.passes());
    Ok(())
}

#[test]
fn private_store_rejects_collisions_and_cancellation_leaves_no_output() -> Result<()> {
    let parent;
    {
        let mut store = Store::new()?;
        parent = store.path().to_path_buf();
        let shape = Shape::checked(1, 1, Depth::U8)?;
        let job = Job::plan(shape)?[0];
        let raw = [0u8; 4];
        // SAFETY: Exactly one 4-byte pixel, retained through stream().
        let rows = unsafe { Rows::borrowed(&raw, raw.as_ptr(), shape, 4)? };
        fs::write(parent.join(job.pass.file()), b"sentinel")?;
        assert!(store.stream(job, [0, 0, 1, 1], rows, 0).is_err());
        assert_eq!(fs::read(parent.join(job.pass.file()))?, b"sentinel");
        fs::write(parent.join("CANCEL"), [])?;
        assert!(store.stop.check().is_err());
        assert!(!parent.join("READY").exists());
        assert!(!parent.join("REVIEW").exists());
    }
    assert!(!parent.exists());
    Ok(())
}
