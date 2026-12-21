//! Deterministic normalized masks. A render frame never samples a random
//! seed. Geometry depends on the explicit cell count, seed and topology only.
use serde_json::json;
type Point = [f64; 2];
type Polygon = Vec<Point>;

struct Random(u32);
impl Random {
    fn unit(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(self.0) / 4_294_967_296.0
    }
}

fn rect([x, y, w, h]: [f64; 4]) -> Polygon {
    vec![[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
}

/// Intersect with the half-space nearer the site than its neighbor. Clip a
/// convex cell using perpendicular bisectors. At most 100 sites are allowed.
fn clip(cell: Polygon, a: Point, b: Point) -> Polygon {
    let [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    let [x, y] = [(a[0] + b[0]) / 2., (a[1] + b[1]) / 2.];
    let signed = |p: Point| (p[0] - x) * dx + (p[1] - y) * dy;
    let mut out = Vec::with_capacity(cell.len() + 1);
    let mut prev = *cell.last().expect("nonempty convex cell");
    let mut u = signed(prev);
    for p in cell {
        let v = signed(p);
        if (u <= 0.) != (v <= 0.) {
            let s = u / (u - v);
            out.push([
                prev[0] + s * (p[0] - prev[0]),
                prev[1] + s * (p[1] - prev[1]),
            ]);
        }
        if v <= 0. {
            out.push(p);
        }
        u = v;
        prev = p;
    }
    out
}

fn voronoi(n: usize, rng: &mut Random) -> Vec<Polygon> {
    // Even rows with independent jitter avoid coincident sites, including
    // the last incomplete row. x/y coordinates are fractions of the source.
    let cols = (n as f64).sqrt().ceil() as usize;
    let rows = n.div_ceil(cols);
    let sites: Vec<Point> = (0..n)
        .map(|i| {
            let row = i / cols;
            let in_row = cols.min(n - row * cols);
            [
                ((i % cols) as f64 + 0.15 + 0.7 * rng.unit()) / in_row as f64,
                (row as f64 + 0.15 + 0.7 * rng.unit()) / rows as f64,
            ]
        })
        .collect();
    sites
        .iter()
        .map(|&a| {
            let mut cell = rect([0., 0., 1., 1.]);
            for &b in &sites {
                if a != b {
                    cell = clip(cell, a, b);
                }
            }
            cell
        })
        .collect()
}

fn quadtree(n: usize, rng: &mut Random) -> Vec<Polygon> {
    let mut cells = vec![[0., 0., 1., 1.]];
    while cells.len() < n {
        let mut best = 0;
        let mut weight = 0.;
        for (i, &[_, _, w, h]) in cells.iter().enumerate() {
            let key = w * h * (0.65 + rng.unit());
            if key > weight {
                best = i;
                weight = key;
            }
        }
        let [x, y, w, h] = cells.remove(best);
        if n - cells.len() >= 4 {
            let (a, b) = (w / 2., h / 2.);
            cells.extend([
                [x, y, a, b],
                [x + a, y, a, b],
                [x, y + b, a, b],
                [x + a, y + b, a, b],
            ]);
        } else if w > h || (w == h && rng.unit() > 0.5) {
            cells.extend([[x, y, w / 2., h], [x + w / 2., y, w / 2., h]]);
        } else {
            cells.extend([[x, y, w, h / 2.], [x, y + h / 2., w, h / 2.]]);
        }
    }
    cells.into_iter().map(rect).collect()
}

pub(super) fn plan(id: &str, params: &mut super::Params) -> Result<(), String> {
    params.remove("_doveLayout");
    let (Some(count), Some(seed)) = (params.get("facetCount"), params.get("facetSeed")) else {
        return Ok(());
    };
    let n = super::number(count, "facetCount")?.round() as usize;
    let seed = super::number(seed, "facetSeed")?.round() as u32;
    if !(2..=100).contains(&n) || !(1..=99_999).contains(&seed) {
        return Err("分块数量或种子超出范围。".into());
    }
    let mut random = Random(seed);
    let mut polygons = match id {
        "quadtree-mosaic" => quadtree(n, &mut random),
        "voronoi-shatter" | "crystal-facet" => voronoi(n, &mut random),
        _ => return Err("无法识别分块方式。".into()),
    };
    for point in polygons.iter_mut().flatten() {
        for axis in point {
            *axis = (axis.clamp(0., 1.) * 1_000_000.).round() / 1_000_000.;
        }
    }
    params.insert(
        "_doveLayout".into(),
        json!({"id":id,"count":n,"seed":seed,"cells":polygons}),
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn area(poly: &[Point]) -> f64 {
        poly.iter()
            .zip(poly.iter().cycle().skip(1))
            .map(|([x, y], [a, b])| x * b - y * a)
            .sum::<f64>()
            / 2.
    }
    #[test]
    fn both_topologies_cover_the_image_without_gaps_or_degenerate_cells() {
        for seed in [1, 7, 41, 65_535, 99_999] {
            for n in [2, 3, 4, 5, 12, 17, 18, 32, 80, 100] {
                for cells in [
                    quadtree(n, &mut Random(seed)),
                    voronoi(n, &mut Random(seed)),
                ] {
                    assert_eq!(cells.len(), n);
                    assert!(cells.iter().all(|p| p.len() >= 3 && area(p) > 0.));
                    assert!(cells
                        .iter()
                        .flatten()
                        .flatten()
                        .all(|x| (0.0..=1.).contains(x)));
                    assert!((cells.iter().map(|p| area(p)).sum::<f64>() - 1.).abs() < 1e-10);
                }
            }
        }
    }
    #[test]
    fn geometry_is_stable_and_bound_to_particular_controls() -> Result<(), String> {
        for id in ["quadtree-mosaic", "crystal-facet", "voronoi-shatter"] {
            let base = json!({"facetCount":12,"facetSeed":41,"later":0.000001});
            let a = super::super::plan(id, &base)?;
            assert_eq!(a["later"], base["later"]);
            assert_eq!(
                a["_doveLayout"]["cells"]
                    .as_array()
                    .ok_or("expected array in fixture")?
                    .len(),
                12
            );
            assert_eq!(a, super::super::plan(id, &a)?);
            let mut next = a.clone();
            next["facetSeed"] = json!(7);
            let b = super::super::plan(id, &next)?;
            assert_ne!(a["_doveLayout"]["cells"], b["_doveLayout"]["cells"]);
            let partial = json!({"facetSeed":41});
            assert_eq!(super::super::plan(id, &partial)?, partial);
        }
        Ok(())
    }
}
