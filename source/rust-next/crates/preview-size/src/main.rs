use dove_preview_size::{AE407, Refusal, Request, choose};
use std::io::{self, BufRead, Write};

fn parse(s: &str) -> Option<Request> {
    let mut values = s.split_whitespace();
    let request = Request {
        source: [values.next()?.parse().ok()?, values.next()?.parse().ok()?],
        minimum: [values.next()?.parse().ok()?, values.next()?.parse().ok()?],
        bytes_per_pixel: values.next()?.parse().ok()?,
        budget: values.next()?.parse().ok()?,
    };
    values.next().is_none().then_some(request)
}

fn main() -> io::Result<()> {
    let mut out = io::stdout().lock();
    for line in io::stdin().lock().lines() {
        let s = line?;
        match parse(&s)
            .ok_or(Refusal::InvalidInput)
            .and_then(|r| choose(r, &AE407))
        {
            Ok(g) => writeln!(
                out,
                "ok {} {} {} {}",
                g.factor, g.size[0], g.size[1], g.bytes
            )?,
            Err(Refusal::NoExactFit { minimum_bytes }) => writeln!(out, "budget {minimum_bytes}")?,
            Err(Refusal::InvalidInput) => writeln!(out, "invalid")?,
        }
    }
    Ok(())
}
