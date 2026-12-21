use std::io::{self, BufRead, Write};
fn main() -> io::Result<()> {
    let mut engine = dove_engine::Engine::default();
    let mut input = io::stdin().lock();
    let mut out = io::BufWriter::new(io::stdout().lock());
    let mut line = Vec::with_capacity(4096);
    loop {
        line.clear();
        let mut limited = std::io::Read::take(&mut input, (dove_engine::LIMIT + 1) as u64);
        if limited.read_until(b'\n', &mut line)? == 0 {
            break;
        }
        if line.len() > dove_engine::LIMIT {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "input over limit",
            ));
        }
        let result = engine.process(&line);
        out.write_all(result.as_bytes())?;
        out.write_all(b"\n")?;
        out.flush()?;
    }
    Ok(())
}
