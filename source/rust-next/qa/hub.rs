#[path = "../vision-core/src/hub.rs"]
mod hub;
use std::io::{self, Read};
fn main() -> io::Result<()> {
    let mut stream = io::stdin().lock();
    loop {
        let mut head = [0u8; 4];
        if stream.read_exact(&mut head).is_err() {
            break;
        }
        let w = u16::from_le_bytes([head[0], head[1]]) as usize;
        let h = u16::from_le_bytes([head[2], head[3]]) as usize;
        assert!(w > 0 && h > 0 && w <= 960 && h <= 960);
        let mut rgb = vec![0u8; w * h * 3];
        stream.read_exact(&mut rgb)?;
        let picks = hub::axes(&rgb, w, h);
        let states = picks
            .iter()
            .map(|p| {
                format!(
                    "{{\"x\":{},\"y\":{},\"rx\":{},\"ry\":{},\"score\":{}}}",
                    p.x, p.y, p.rx, p.ry, p.score
                )
            })
            .collect::<Vec<_>>();
        println!("[{}]", states.join(","));
    }
    Ok(())
}
