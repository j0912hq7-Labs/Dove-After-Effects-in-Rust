//! An arcade in travertine and a glazed gallery, both modelled at street scale.
use crate::geom::{Mat::*, Mesh, V, X, Y, Z};
use std::f32::consts::PI;
pub fn set(b: bool) -> Mesh {
    let mut m = Mesh::default();
    m.slab(V(-60.0, 0.0, -6.0), V(120.0, 0.188, 2.37), Walk);
    m.slab(V(-55.0, 0.13, -19.0), V(110.0, 0.105, 13.15), Stone);
    for i in -18i32..19 {
        let a = i as f32;
        let x = a * 2.85;
        m.slab(V(x, 0.170, -3.85), V(2.842, 0.036, 0.26), Stone);
        if b {
            // The deep, blue-tinted glass facade rests on brass stringers.
            let z = -8.7;
            m.slab(V(x, 0.2, z - 0.18), V(2.85, 9.2, 0.18), GlassWall);
            m.slab(V(x, 0.0, z), V(0.044, 9.5, 0.040), Beam);
            for h in [0.25, 2.78, 5.31] {
                m.slab(V(x, h, z), V(2.85, 0.052, 0.05), Beam);
                m.slab(V(x, h + 0.08, z - 0.25), V(2.85, 0.143, 1.63), Stone);
                m.slab(V(x, h + 0.06, z + 1.352), V(2.85, 0.113, 0.072), Bronze);
            }
            if i % 3 != 0 {
                let lean = if i % 2 == 0 { 1.0 } else { -1.0 };
                m.solid(
                    V(x + 0.50, 0.0, -6.49),
                    X * 0.36,
                    V(lean * 2.1, 6.9, 0.0),
                    Z * 0.68,
                    Stone,
                );
                for j in 0..3 {
                    m.solid(
                        V(x + 0.57 + j as f32 * 0.099, 0.0, -5.81),
                        X * 0.057,
                        V(lean * 2.10, 6.9, 0.0),
                        Z * 0.066,
                        Bronze,
                    );
                }
            }
        } else {
            let x = 2.0 * x;
            if i.abs() > 10 {
                continue;
            }
            // Behind each other, two independent arched walkways cast layered shadows.
            for z in [-6.9, -11.55] {
                let y = 1.18;
                let r = 2.32;
                let shade = if z < -10.0 { Wall } else { Arch };
                let pier = (5.7 - r * 2.0) * 0.5;
                let base = V(x + r, 0.08, z);
                m.slab(base, V(2.0 * pier, 6.15, 1.00), shade);
                m.slab(
                    base - V(0.08, 0.0, 0.05),
                    V(2.0 * pier + 0.16, 0.41, 1.10),
                    Stone,
                );
                for j in 0..36 {
                    let point = |i: i32| {
                        let a = PI * i as f32 / 36.0;
                        V(x + a.cos() * r, y + a.sin() * r, z)
                    };
                    let p = point(j);
                    let q = point(j + 1);
                    let u = V(p.0, 6.23, z);
                    let v = V(q.0, 6.23, z);
                    m.quad(p, q, v, u, shade);
                    m.quad(p + Z, q + Z, v + Z, u + Z, shade);
                    m.quad(p, q, q + Z, p + Z, Wall);
                }
                m.slab(V(x - 2.85, 4.06, z - 0.06), V(5.7, 0.11, 1.18), Stone);
                m.slab(V(x - 2.85, 4.17, z - 0.08), V(5.7, 0.045, 1.14), Bronze);
            }
        }
        if i % 3 == 0 {
            // Individual lance-shaped leaves provide fine occlusion detail.
            m.slab(V(x + 0.92, 0.16, -5.36), V(1.92, 0.285, 0.78), Stone);
            for j in 0..19 {
                let d = V(x + 1.0 + j as f32 * 0.093, 0.428, -5.05);
                for n in 1..5 {
                    let a = (j * 13 + n * 5) as f32 * 1.434;
                    let r = V(a.sin(), 0.0, a.cos());
                    let h = 0.183 + 0.219 * ((j * n * 71) as f32).sin().abs();
                    let mid = d + r * 0.085 + Y * (0.53 * h);
                    let tip = d + r * (0.14 + h * 0.3) + Y * h;
                    let side = r.cross(Y) * 0.048;
                    m.quad(d, mid - side, tip, mid + side, Green);
                }
            }
        }
    }
    // A second wall outside the frame supplies real moving highlights.
    for i in -8..12 {
        let x = i as f32 * 3.5;
        let h = if i % 4 == 0 {
            1.45
        } else {
            2.5 + (i as f32 * 2.15).cos()
        };
        m.slab(
            V(x, 0.0, 9.6),
            V(2.61, h, 0.35),
            if i % 3 == 0 { GlassWall } else { Arch },
        );
    }
    m.finish()
}
