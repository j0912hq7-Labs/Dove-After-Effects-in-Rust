//! Verify the exported coordinates, including the six-decimal quantization.
//! For the long check run cargo test --frozen --release --test geometry -- --ignored --nocapture
use dove_heritage::plan;
use serde_json::json;

fn check(id: &str, n: usize, seed: u32) -> Result<(f64, f64), String> {
    let data = plan(id, &json!({"facetCount":n,"facetSeed":seed}))?;
    let cells = data["_doveLayout"]["cells"].as_array().ok_or("cells")?;
    assert_eq!(cells.len(), n, "{id} {seed}");
    let mut sum = 0.0;
    let mut smallest = 1.0_f64;
    for cell in cells {
        let points = cell.as_array().ok_or("polygon")?;
        assert!(points.len() >= 3, "{id} {n} {seed}");
        let mut area = 0.0;
        for (a, b) in points.iter().zip(points.iter().cycle().skip(1)) {
            let (x, y) = (a[0].as_f64().ok_or("x")?, a[1].as_f64().ok_or("y")?);
            assert!((0.0..=1.0).contains(&x) && (0.0..=1.0).contains(&y));
            area += (x * b[1].as_f64().ok_or("y")? - y * b[0].as_f64().ok_or("x")?) * 0.5;
        }
        assert!(area > 1e-8, "{id} {n} {seed} collapsed cell");
        sum += area;
        smallest = smallest.min(area);
    }
    let error = (sum - 1.0).abs();
    assert!(error < 1e-5, "{id} {n} {seed} combined area {sum}");
    Ok((smallest, error))
}

#[test]
fn exported_masks_cover_frame_at_each_count() -> Result<(), String> {
    for (id, range) in [
        ("voronoi-shatter", 2..=100),
        ("crystal-facet", 6..=80),
        ("quadtree-mosaic", 4..=32),
    ] {
        for n in range {
            for seed in [1, 99999] {
                check(id, n, seed)?;
            }
        }
    }
    Ok(())
}

#[test]
#[ignore = "release stress, all 99999 seeds at maximum density"]
fn every_seed_at_maximum_density() -> Result<(), String> {
    let (mut min, mut error) = (1.0_f64, 0.0_f64);
    for seed in 1..=99999 {
        let (area, delta) = check("voronoi-shatter", 100, seed)?;
        min = min.min(area);
        error = error.max(delta);
        if seed % 10000 == 0 || seed == 99999 {
            eprintln!("seeds={seed} min_cell_area={min} max_area_error={error}");
        }
    }
    Ok(())
}
