//! Compare decoded RGBA independently of deflate encoding or file dates.
//! Expected stdin is one JSON line of [reference, result] per measurement.
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::{self, BufRead, BufReader},
};
struct Picture {
    data: Vec<u8>,
    w: u32,
    h: u32,
}
fn decode(path: &str) -> Result<Picture, Box<dyn std::error::Error>> {
    let mut dec = png::Decoder::new(BufReader::new(File::open(path)?));
    dec.set_limits(png::Limits {
        bytes: 256 * 1024 * 1024,
    });
    let mut dec = dec.read_info()?;
    let size = dec.output_buffer_size().ok_or("image dimension overflow")?;
    if size > 256 * 1024 * 1024 {
        return Err("image too large".into());
    }
    let mut data = vec![0; size];
    let info = dec.next_frame(&mut data)?;
    if info.color_type != png::ColorType::Rgba
        || info.bit_depth != png::BitDepth::Eight
        || size != info.buffer_size()
    {
        return Err("need RGBA8".into());
    }
    Ok(Picture {
        data,
        w: info.width,
        h: info.height,
    })
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut a0 = None;
    for line in io::stdin().lock().lines() {
        let paths: [String; 2] = serde_json::from_str(&line?)?;
        if a0.as_ref().is_none_or(|(path, _, _)| path != &paths[0]) {
            let a = decode(&paths[0])?;
            let sha = format!("{:x}", Sha256::digest(&a.data));
            a0 = Some((paths[0].clone(), a, sha));
        }
        let (_, a, sha) = a0.as_ref().unwrap();
        let other = if paths[0] == paths[1] {
            None
        } else {
            Some(decode(&paths[1])?)
        };
        let b = other.as_ref().unwrap_or(a);
        if (a.w, a.h) != (b.w, b.h) {
            return Err("dimension change".into());
        }
        let n = u64::from(a.w) * u64::from(a.h);
        let (mut rgb, mut alpha, mut any, mut gaps, mut fill, mut dark, mut high) =
            (0_u64, 0_u64, 0_u64, 0_u64, 0_u64, 0_u64, 0_u64);
        let mut mae = [0u64; 4];
        let mut max = [0u8; 4];
        let mut maey: i64 = 0;
        let mut luma: u64 = 0;
        let mut visible = [0_u64; 2];
        let mut lit = [0_u64; 2];
        let mut semi = [0_u64; 2];
        let mut bbox = [a.w, a.h, 0, 0];
        let mut tiles = [0u64; 24];
        for (j, (x, y)) in a
            .data
            .as_chunks::<4>()
            .0
            .iter()
            .zip(b.data.as_chunks::<4>().0.iter())
            .enumerate()
        {
            let ly =
                (2126 * u32::from(y[0]) + 7152 * u32::from(y[1]) + 722 * u32::from(y[2])) as u64;
            luma += ly;
            for (side, pixel) in [x, y].iter().enumerate() {
                if pixel[3] != 0 {
                    visible[side] += 1;
                    lit[side] += u64::from(pixel[0] | pixel[1] | pixel[2] != 0);
                    semi[side] += u64::from(pixel[3] < 255);
                }
            }
            if ly < 50000 && y[3] == 255 {
                dark += 1;
            }
            if ly > 2500000 && y[3] == 255 {
                high += 1;
            }
            if x == y {
                continue;
            }
            any += 1;
            if x[..3] != y[..3] {
                rgb += 1;
            }
            if x[3] != y[3] {
                alpha += 1;
                if x[3] > y[3] {
                    gaps += 1;
                } else {
                    fill += 1;
                }
            }
            for k in 0..4 {
                let d = x[k].abs_diff(y[k]);
                mae[k] += u64::from(d);
                max[k] = max[k].max(d);
            }
            maey += ly as i64
                - (2126 * i64::from(x[0]) + 7152 * i64::from(x[1]) + 722 * i64::from(x[2]));
            let u = j as u32 % a.w;
            let v = j as u32 / a.w;
            tiles[(v * 6 / a.h * 4 + u * 4 / a.w) as usize] += 1;
            bbox[0] = bbox[0].min(u);
            bbox[1] = bbox[1].min(v);
            bbox[2] = bbox[2].max(u);
            bbox[3] = bbox[3].max(v);
        }
        let hs = if any == 0 {
            sha.clone()
        } else {
            format!("{:x}", Sha256::digest(&b.data))
        };
        println!(
            "{}",
            json!({"visible":visible,"lit":lit,"semi":semi,"w":a.w,"h":a.h,"any":any,"rgb":rgb,"alpha":alpha,"drop":gaps,"fill":fill,"max":max,"sum":mae,"dY":maey as f64/(n as f64*10000.),"luma":luma as f64/(n as f64*10000.),"dark":dark,"high":high,"bbox":if any==0{None}else{Some(bbox)},"mae":(mae[0]+mae[1]+mae[2]) as f64/(n*3) as f64,"tiles":tiles,"ref":sha,"dest":hs})
        );
    }
    Ok(())
}
