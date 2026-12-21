//! Offline replay. Accepts one interleaved PCM span through stdin and
//! returns binary little-endian f64 rows for the differential test harness.
use dove_audio::{Format, analyze};
use std::{
    env,
    io::{self, Read, Write},
};
fn main() -> Result<(), String> {
    let mut args = env::args().skip(1);
    let mut take = || {
        args.next()
            .ok_or("expected rate channels bits flags".to_string())?
            .parse::<u32>()
            .map_err(|e| e.to_string())
    };
    let rate = take()?;
    let channels = take()? as usize;
    let bits = take()?;
    let flags = take()?;
    if flags > 3 || args.next().is_some() {
        return Err("invalid replay arguments".into());
    }
    let format = Format {
        rate,
        channels,
        bits,
        little: flags & 1 == 1,
        float: flags & 2 == 2,
    };
    let mut buffer = Vec::new();
    io::stdin()
        .lock()
        .take(32 * 1024 * 1024 + 1)
        .read_to_end(&mut buffer)
        .map_err(|e| e.to_string())?;
    let data = analyze(&buffer, format)?;
    let mut out = io::BufWriter::new(io::stdout().lock());
    for value in data {
        out.write_all(&value.to_le_bytes())
            .map_err(|e| e.to_string())?
    }
    out.flush().map_err(|e| e.to_string())
}
