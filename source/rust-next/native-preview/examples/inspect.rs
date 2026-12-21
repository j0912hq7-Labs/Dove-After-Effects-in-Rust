//! Read the adjacent Cargo output as bytes. Do not load or install a plug-in.
use sha2::{Digest, Sha256};
use std::{
    env, fs,
    io::{Error, ErrorKind, Result},
};

const PIPL: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/probe.pipl"));

fn invalid() -> Error {
    Error::new(ErrorKind::InvalidData, "unexpected plug-in artifact")
}
macro_rules! require {
    ($valid:expr $(,)?) => {{ if $valid { Ok(()) } else { Err(invalid()) } }};
}
fn has(bytes: &[u8], needle: &[u8]) -> bool {
    bytes.windows(needle.len()).any(|w| w == needle)
}
fn word(data: &[u8], offset: usize) -> Result<usize> {
    let bytes = data.get(offset..offset + 4).ok_or_else(invalid)?;
    Ok(u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as usize)
}

#[cfg(windows)]
fn validate(data: &[u8]) -> Result<()> {
    let short = |offset: usize| -> Result<usize> {
        let bytes = data.get(offset..offset + 2).ok_or_else(invalid)?;
        Ok(u16::from_le_bytes([bytes[0], bytes[1]]) as usize)
    };
    let u32_at = |off| word(data, off);
    require!(data.starts_with(b"MZ"))?;
    let pe = u32_at(60)?;
    require!(u32_at(pe)? == 0x4550 && short(pe + 4)? == 0x8664 && short(pe + 24)? == 0x20b)?;
    let count = short(pe + 6)?;
    let table = pe + 24 + short(pe + 20)?;
    let raw = |rva: usize| -> Result<usize> {
        for i in 0..count {
            let row = table + i * 40;
            let base = u32_at(row + 12)?;
            if rva >= base && rva - base < u32_at(row + 16)? {
                return Ok(u32_at(row + 20)? + rva - base);
            }
        }
        Err(invalid())
    };
    let directory = pe + 24 + 112;
    // Look at the actual linked image, not only the direct dependency graph.
    let imports = raw(u32_at(directory + 8)?)?;
    let mut libraries = Vec::new();
    for n in 0..=256 {
        require!(n < 256)?;
        let name_rva = u32_at(imports + n * 20 + 12)?;
        if name_rva == 0 {
            break;
        }
        let base = raw(name_rva)?;
        let start = data.get(base..).ok_or_else(invalid)?;
        let end = start
            .iter()
            .take(256)
            .position(|byte| *byte == 0)
            .ok_or_else(invalid)?;
        let name = std::str::from_utf8(&start[..end])
            .map_err(|_| invalid())?
            .to_ascii_lowercase();
        require!(!matches!(
            name.as_str(),
            "ws2_32.dll" | "wsock32.dll" | "winhttp.dll" | "wininet.dll" | "urlmon.dll"
        ))?;
        libraries.push(name);
    }
    libraries.sort_unstable();
    libraries.dedup();
    println!("Imports {}", libraries.join(", "));
    let exports = raw(u32_at(directory)?)?;
    require!(u32_at(exports + 24)? == 1)?;
    let names = raw(u32_at(exports + 32)?)?;
    let first = raw(u32_at(names)?)?;
    require!(
        data.get(first..)
            .is_some_and(|s| s.starts_with(b"EntryPointFunc\0")),
    )?;
    let rsrc = raw(u32_at(directory + 16)?)?;
    const HIGH: usize = 1 << 31;
    let top = u32_at(rsrc + 16)?;
    require!(top & HIGH != 0 && short(rsrc + 12)? == 1)?;
    let name = rsrc + (top & !HIGH);
    require!(
        data.get(name..)
            .is_some_and(|s| s.starts_with(b"\x04\0P\0I\0P\0L\0")),
    )?;
    let id_branch = u32_at(rsrc + 20)?;
    require!(id_branch & HIGH != 0)?;
    let id = rsrc + (id_branch & !HIGH);
    require!(u32_at(id + 16)? == 16000)?;
    let lang_branch = u32_at(id + 20)?;
    require!(lang_branch & HIGH != 0)?;
    let lang = rsrc + (lang_branch & !HIGH);
    require!(u32_at(lang + 16)? == 0)?;
    let record = rsrc + u32_at(lang + 20)?;
    let payload = raw(u32_at(record)?)?;
    let bytes = u32_at(record + 4)?;
    require!(data.get(payload..payload + bytes) == Some(PIPL))?;
    require!(has(PIPL, b"pgEA") && has(PIPL, b"MIB84668") && has(PIPL, b"EntryPointFunc\0"))?;
    println!("PE AMD64, sole export EntryPointFunc, neutral PIPL/16000, AEgp / 8664");
    Ok(())
}

#[cfg(target_os = "macos")]
fn validate(data: &[u8]) -> Result<()> {
    let resource = include_bytes!(concat!(env!("OUT_DIR"), "/DovePreviewTest.rsrc"));
    require!(word(data, 0)? == 0xfeedfacf && word(data, 12)? == 6)?;
    let architecture = if cfg!(target_arch = "aarch64") {
        0x0100000c
    } else {
        0x01000007
    };
    require!(word(data, 4)? == architecture && has(data, b"_EntryPointFunc\0"))?;
    require!(has(PIPL, b"AEgp") && has(PIPL, b"8BIMmi64") && has(PIPL, b"8BIMma64"))?;
    require!(has(resource, b"PiPL") && has(resource, PIPL))?;
    println!("Mach-O thin dylib, entry string, resource AEgp / mi64 / ma64");
    Ok(())
}

fn main() -> Result<()> {
    let exe = env::current_exe()?;
    let examples = exe.parent().ok_or_else(invalid)?;
    require!(examples.file_name() == Some(std::ffi::OsStr::new("examples")))?;
    let target = examples.parent().ok_or_else(invalid)?;
    let name = if cfg!(windows) {
        "dove_native_preview.dll"
    } else {
        "libdove_native_preview.dylib"
    };
    let path = target.join(name);
    let metadata = fs::symlink_metadata(&path)?;
    require!(metadata.is_file() && metadata.len() <= 64 * 1024 * 1024)?;
    let bytes = fs::read(path)?;
    validate(&bytes)?;
    println!(
        "{} bytes, SHA-256 {:x}",
        bytes.len(),
        Sha256::digest(&bytes)
    );
    println!(
        "PiPL {} bytes, SHA-256 {:x}",
        PIPL.len(),
        Sha256::digest(PIPL)
    );
    Ok(())
}
