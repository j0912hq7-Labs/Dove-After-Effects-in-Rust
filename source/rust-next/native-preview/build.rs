use pipl::{PIPLType, Property};
use std::{env, fs, path::PathBuf};

const ENTRY: &str = "EntryPointFunc";

fn main() -> Result<(), Box<dyn std::error::Error>> {
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-env-changed=AESDK_ROOT");
    if env::var_os("AESDK_ROOT").is_some_and(|p| !p.is_empty()) {
        return Err("Use the pinned SDK bindings for this isolated experiment".into());
    }
    let target = env::var("CARGO_CFG_TARGET_OS")?;
    let cpu = env::var("CARGO_CFG_TARGET_ARCH")?;
    if target != env::consts::OS {
        return Err("Build each operating system on a matching host (PiPL byte order)".into());
    }
    let out = PathBuf::from(env::var_os("OUT_DIR").ok_or("missing build output")?);
    let mut properties = vec![
        Property::Kind(PIPLType::AEGeneral),
        Property::Name("Dove Preview Test"),
        Property::Category("General Plugin"),
    ];
    match (target.as_str(), cpu.as_str()) {
        ("windows", "x86_64") => properties.push(Property::CodeWin64X86(ENTRY)),
        ("macos", "x86_64" | "aarch64") => {
            properties.push(Property::CodeMacIntel64(ENTRY));
            properties.push(Property::CodeMacARM64(ENTRY));
        }
        _ => return Err("Unsupported target for the isolated frame reader".into()),
    }
    let bytes = pipl::build_pipl(properties)?;
    fs::write(out.join("probe.pipl"), &bytes)?;
    if target == "windows" {
        // Rust's standalone GNU toolchain has no windres. Link a single
        // resource-only COFF object into the cdylib, never into test binaries.
        let object = out.join("probe-resource.obj");
        fs::write(&object, win_resource(&bytes)?)?;
        println!("cargo:rustc-cdylib-link-arg={}", object.display());
    } else {
        let data = pipl::create_rsrc(&[(b"PiPL", &[(16000, &bytes)])])?;
        fs::write(out.join("DovePreviewTest.rsrc"), data)?;
    }
    Ok(())
}

// PE/COFF .rsrc: one named PIPL type, numeric ID 16000, neutral language.
// A single AMD64_ADDR32NB relocation points at the payload relative to the
// image base. The rest of the directory offsets are section-relative.
fn win_resource(data: &[u8]) -> Result<Vec<u8>, Box<dyn std::error::Error>> {
    const SECTION: u32 = 20 + 40;
    const RECORD: u32 = 3 * 24;
    const NAME: u32 = RECORD + 16;
    const BODY: u32 = NAME + 12;
    const SUB: u32 = 1 << 31;
    if data.is_empty() || data.len() > 65535 {
        return Err("Unexpected PiPL size".into());
    }
    let mut directory = Vec::new();
    for (named, id, next) in [
        (true, SUB | NAME, SUB | 24),
        (false, 16000, SUB | 48),
        (false, 0, RECORD),
    ] {
        directory.extend([0u8; 12]);
        directory.extend(u16::from(named).to_le_bytes());
        directory.extend(u16::from(!named).to_le_bytes());
        directory.extend(id.to_le_bytes());
        directory.extend(next.to_le_bytes());
    }
    directory.extend(BODY.to_le_bytes());
    directory.extend(u32::try_from(data.len())?.to_le_bytes());
    directory.extend([0u8; 8]);
    for unit in [4u16, 80, 73, 80, 76, 0] {
        directory.extend(unit.to_le_bytes());
    }
    if directory.len() != BODY as usize {
        return Err("COFF directory size".into());
    }
    directory.extend(data);
    directory.resize(directory.len().next_multiple_of(4), 0);
    let length = u32::try_from(directory.len())?;
    let relocation = SECTION + length;
    let mut bytes = Vec::new();
    bytes.extend(0x8664u16.to_le_bytes());
    bytes.extend(1u16.to_le_bytes());
    bytes.extend([0u8; 4]);
    bytes.extend((relocation + 10).to_le_bytes());
    bytes.extend(1u32.to_le_bytes());
    bytes.extend([0u8; 4]);
    bytes.extend(b".rsrc\0\0\0");
    bytes.extend([0u8; 8]);
    for value in [length, SECTION, relocation, 0] {
        bytes.extend(value.to_le_bytes());
    }
    bytes.extend(1u32.to_le_bytes());
    bytes.extend(0x40300040u32.to_le_bytes());
    bytes.extend(directory);
    bytes.extend(RECORD.to_le_bytes());
    bytes.extend(0u32.to_le_bytes());
    bytes.extend(3u16.to_le_bytes());
    bytes.extend(b".rsrc\0\0\0");
    bytes.extend(0u32.to_le_bytes());
    bytes.extend([1, 0, 0, 0, 3, 0]);
    bytes.extend(4u32.to_le_bytes());
    Ok(bytes)
}
