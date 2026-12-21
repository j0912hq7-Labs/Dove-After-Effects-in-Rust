//! Local fixture checker. One whitespace-separated sample per input line.
//! curve dt start cut end time now peak
use dove_shot_clock::{Recipe, Trims};
use std::io::{self, BufRead, Write};

fn row(line: &str) -> Result<String, &'static str> {
    let mut fields = line.split_ascii_whitespace();
    let curve = match fields.next() {
        Some("full") => Recipe::Full,
        Some("linear") => Recipe::Linear,
        Some("fine") => Recipe::Fine,
        Some("squared") => Recipe::Squared,
        _ => return Err("unknown curve"),
    };
    let mut args = [0.0f64; 7];
    for x in &mut args {
        *x = fields
            .next()
            .ok_or("short row")?
            .parse()
            .map_err(|_| "number")?;
    }
    if fields.next().is_some() {
        return Err("extra field");
    }
    let [dt, first, cut, last, t, m, peak] = args;
    let shot = Trims::new(first, cut, last, dt).map_err(|_| "bad trims")?;
    let s = shot.sample(t, m, peak, curve).map_err(|_| "bad control")?;
    Ok(format!(
        "{:.15} {:.15} {:.15} {:.15}",
        s.left_seconds, s.right_seconds, s.geometry_gain, s.matte_gain
    ))
}

fn main() -> io::Result<()> {
    let input = io::stdin();
    let mut out = io::BufWriter::new(io::stdout().lock());
    for (n, line) in input.lock().lines().enumerate() {
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        let result = row(&line).map_err(|msg| {
            io::Error::new(io::ErrorKind::InvalidInput, format!("row {}: {msg}", n + 1))
        })?;
        writeln!(out, "{result}")?;
    }
    out.flush()
}
