//! Original non-branded coupé: separate body, glazing, wheel and brake meshes.
use crate::geom::{Mat, Mat::*, Mesh, V, X, Y, Z};
use std::f32::consts::{PI, TAU};
pub const AXLE: f32 = 1.436;
pub const RADIUS: f32 = 0.368;
fn ramp(x: f32, a: f32, b: f32) -> f32 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
fn bump(x: f32) -> f32 {
    1.0 / (1.0 + x * x)
}
fn width(x: f32) -> f32 {
    0.897 + 0.127 * bump((x + 1.50) / 0.51) + 0.086 * bump((x - 1.43) / 0.49)
        - 0.097 * ramp(x, 1.73, 2.30)
        - 0.036 * ramp(-x, 1.90, 2.30)
}
fn belt(x: f32) -> f32 {
    0.828 - 0.031 * x + 0.072 * bump((x + 1.43) / 0.47) + 0.10 * bump((x - 1.43) / 0.46)
        - 0.24 * ramp(x, 1.71, 2.34)
        - 0.063 * ramp(-x, 1.83, 2.30)
}
fn edge(x: f32, z: f32) -> f32 {
    x + z * z * (0.14 * ramp(-x, 1.83, 2.30) - 0.255 * ramp(x, 1.80, 2.30))
}
fn bottom(x: f32) -> f32 {
    let d = (x.abs() - AXLE).abs();
    0.154 + 0.214 * ramp(d, 0.450, 0.393) + (0.402 * 0.402 - d * d).max(0.0).sqrt()
}
fn side(x: f32, t: f32, k: f32) -> V {
    let y = bottom(x) * (1.0 - t) + belt(x) * t;
    let z = width(x) - 0.076 * (1.0 - t).powi(3) + 0.015 * (t * TAU - 0.46).sin()
        - 0.046 * t.powi(13)
        + 0.022 * bump((t - 0.811) / 0.16);
    V(edge(x, z), y, z * k)
}
fn hood(x: f32, t: f32, k: f32) -> V {
    let z = side(x, 1.0, 1.0).2 * t;
    let y = belt(x) - (1.0 - t.powi(2)) * (0.066 + 0.058 * ramp(x, 0.52, 1.50))
        + 0.018 * (t * PI * 3.0).sin() * ramp(x, 0.55, 1.40);
    V(edge(x, z), y, z * k)
}
// A longitudinal superellipse keeps roof highlights continuous across the glass.
fn canopy(x: f32, t: f32, k: f32) -> V {
    let h = (1.0 - ((x + 0.22) / 1.34).abs().powf(2.5))
        .max(0.0)
        .powf(1.38);
    let a = t * 1.21;
    let z = 0.82 * a.sin().powf(0.65) * (0.83 + 0.17 * h);
    let y = belt(x) - 0.128 + h * 0.579 * (1.0 - (t * 0.999).powi(5)).max(0.0).sqrt();
    V(x, y, z * k)
}
fn rim(m: &mut Mesh, r0: f32, r1: f32, z0: f32, z1: f32, mat: Mat) {
    m.surface(64, 1, mat, |a, t| {
        let (s, c) = (a * TAU).sin_cos();
        let r = r0 + (r1 - r0) * t;
        V(c * r, s * r, z0 + t * (z1 - z0))
    });
}
pub fn wheel() -> Mesh {
    let mut m = Mesh::default();
    for q in [
        (0.273, 0.312, 0.928, 0.958),
        (0.312, 0.349, 0.958, 0.955),
        (0.349, 0.364, 0.955, 0.938),
        (0.364, 0.368, 0.938, 0.896),
        (0.368, 0.368, 0.896, 0.745),
        (0.368, 0.341, 0.745, 0.712),
        (0.341, 0.0, 0.712, 0.712),
        (0.275, 0.275, 0.940, 0.739),
    ] {
        rim(&mut m, q.0, q.1, q.2, q.3, Tire);
    }
    for r in [0.298, 0.303, 0.332, 0.337] {
        rim(&mut m, r, r + 0.0028, 0.960, 0.960, Black)
    }
    rim(&mut m, 0.077, 0.235, 0.869, 0.869, Brake);
    rim(&mut m, 0.250, 0.281, 0.944, 0.944, Wheel);
    rim(&mut m, 0.272, 0.281, 0.947, 0.947, Metal);
    rim(&mut m, 0.254, 0.254, 0.830, 0.944, Wheel);
    rim(&mut m, 0.0, 0.075, 0.943, 0.943, Wheel);
    rim(&mut m, 0.041, 0.046, 0.947, 0.947, Metal);
    rim(&mut m, 0.008, 0.035, 0.949, 0.949, Black);
    for i in 0..5 {
        let a = i as f32 * TAU / 5.0;
        let axis = V(a.cos(), a.sin(), 0.0);
        let cross = V(-a.sin(), a.cos(), 0.0);
        for sign in [-1.0, 1.0] {
            let u = axis * 0.205 + cross * sign * 0.058;
            let p = axis * 0.057 - cross * 0.013 + Z * 0.910;
            m.solid(p, u, cross * 0.026, Z * 0.028, Wheel);
            m.solid(p + cross * 0.016, u, cross * 0.009, Z * 0.030, Metal);
        }
        m.ball(axis * 0.057 + Z * 0.944, V::splat(0.009), Metal);
    }
    m.finish()
}
pub fn vehicle() -> Mesh {
    let mut m = Mesh::default();
    m.slab(V(-2.14, 0.116, -0.74), V(4.33, 0.12, 1.48), Black);
    m.slab(V(-1.95, 0.19, -0.69), V(3.68, 0.36, 1.38), Black);
    for k in [-1.0, 1.0] {
        // Main body shell and the arches around the tires.
        m.surface(390, 14, Body, |u, t| side(u * 4.6 - 2.3, t, k));
        m.surface(390, 20, Body, |u, t| hood(u * 4.6 - 2.3, t, k));
        m.surface(390, 2, Trim, |u, t| {
            let x = u * 4.6 - 2.3;
            let mut p = side(x, 0.0, k);
            p.2 *= 1.0 - t * 0.26;
            p.1 -= 0.007;
            p
        });
        for a in [-AXLE, AXLE] {
            // Dark inner wheelhouse follows exactly the same arch as the fender.
            m.surface(102, 2, Black, |u, t| {
                let x = a + 0.446 * (u * 2.0 - 1.0);
                V(x, bottom(x) + 0.025 - t * 0.057, (width(x) - 0.123) * k)
            });
            m.slab(
                V(a - 0.224, RADIUS - 0.100, 0.869 * k),
                V(0.065, 0.193, 0.032 * k),
                Caliper,
            );
        }
        // Recessed sill, rising intake and a slim illuminated coach line.
        m.surface(72, 2, Trim, |u, t| {
            let x = -0.974 + 1.928 * u;
            side(x, t * (0.098 + 0.20 * (1.0 - u).powi(4)), k) + Z * (k * 0.004)
        });
        m.surface(42, 2, Black, |u, t| {
            let x = -0.970 + u * 0.49;
            side(x, 0.19 + 0.485 * (1.0 - u.sqrt()) * t, k) + Z * (k * 0.005)
        });
        m.surface(75, 2, Metal, |u, t| {
            side(
                -0.980 + 1.91 * u,
                0.12 + 0.10 * (1.0 - u).powi(3) + 0.012 * t,
                k,
            ) + Z * (k * 0.006)
        });
        for (x, angle) in [(-0.814, 0.124), (0.846, -0.119)] {
            m.surface(2, 12, Trim, |u, t| {
                side(x + angle * t + (u - 0.5) * 0.008, 0.13 + 0.83 * t, k) + Z * (k * 0.003)
            });
        }
        m.surface(8, 1, Trim, |u, t| {
            side(-0.625 + u * 0.188, 0.806 + t * 0.024, k) + Z * (k * 0.004)
        });
        // Composite roof, windscreen and side glass. The A-pillar slopes forward.
        let strips = [
            (-1.56, -1.31, Body),
            (-1.31, -0.70, Glass),
            (-0.70, 0.047, Body),
            (0.047, 1.11, Glass),
        ];
        for (a, b, mat) in strips {
            m.surface(24, 17, mat, |u, t| canopy(a + (b - a) * u, t * 0.576, k));
        }
        m.surface(69, 2, Trim, |u, t| {
            canopy(-1.56 + 2.67 * u, 0.576 + t * 0.026, k)
        });
        for (a, b, mat) in [
            (-1.56, -1.115, Body),
            (-1.115, -0.505, Glass),
            (-0.505, -0.459, Black),
            (-0.459, 0.047, Glass),
            (0.047, 0.113, Body),
            (0.113, 1.11, Glass),
        ] {
            m.surface(18, 17, mat, |u, t| {
                let x = a + (b - a) * u;
                let lean = (1.0 - yfac(x)) * 0.685 * (1.0 - (1.0 - t).powi(2));
                canopy(x + lean, 0.602 + 0.398 * t, k)
            });
        }
        m.surface(80, 1, Trim, |u, t| {
            canopy(-1.23 + u * 2.130, 0.993 + t * 0.005, k) + Z * (k * 0.002)
        });
        m.solid(
            V(0.523, 0.868, 0.710 * k),
            X * 0.075,
            V(-0.048, 0.112, 0.245 * k),
            Y * 0.026,
            Trim,
        );
        m.ball(V(0.548, 0.987, 0.993 * k), V(0.126, 0.055, 0.135), Body);
        m.ball(V(0.502, 0.967, 0.993 * k), V(0.111, 0.046, 0.121), Trim);
        // End caps with integral dark grilles and lights.
        for end in [2.30, -2.30] {
            m.surface(20, 14, Body, |u, t| {
                let top = hood(end, u, k);
                let z = side(end, t, k).2 * u;
                V(edge(end, z), bottom(end) * (1.0 - t) + top.1 * t, z)
            });
            // Splitter follows the curved bumper rather than protruding at corners.
            let lip = |v: f32| (width(end) - 0.020) * k * v;
            for height in [0.118, 0.157] {
                m.surface(22, 2, Trim, |u, t| {
                    let z = lip(u);
                    V(edge(end, z) + end.signum() * (0.041 - 0.320 * t), height, z)
                });
            }
            m.surface(22, 1, Black, |u, t| {
                let z = lip(u);
                V(edge(end, z) + end.signum() * 0.041, 0.118 + 0.039 * t, z)
            });
        }
        for (x0, h, mat) in [(2.30, 0.0, Black), (-2.30, 0.0, Black)] {
            m.surface(16, 2, mat, |u, t| {
                let z = (0.704 - 0.075 * t) * u * k;
                V(
                    edge(x0, z) + x0.signum() * 0.006,
                    0.143 + h + (0.182 - 0.036 * u) * t,
                    z,
                )
            });
            for n in 0..6 {
                let z = (n as f32 + 0.60) * 0.111 * k;
                m.slab(
                    V(edge(x0, z) + x0.signum() * 0.009, 0.157, z),
                    V(0.008, 0.114, k * 0.012),
                    Trim,
                );
            }
        }
        m.surface(16, 2, Lens, |u, t| {
            let z = (0.461 + u * 0.331) * k;
            V(edge(2.3, z) + 0.010, 0.346 + 0.091 * u + 0.067 * t, z)
        });
        for offset in [0.022, 0.055] {
            m.surface(16, 1, Lamp, |u, t| {
                let z = (0.480 + u * 0.30) * k;
                V(
                    edge(2.3, z) + 0.014,
                    0.346 + 0.091 * u + 0.012 * t + offset,
                    z,
                )
            });
        }
        m.surface(30, 4, Lens, |u, t| {
            let x = 1.88 + 0.330 * u;
            hood(x, 0.875 + 0.081 * t, k) + Y * 0.006
        });
        m.surface(27, 1, Lamp, |u, t| {
            hood(1.905 + 0.294 * u, 0.921 + t * 0.022, k) + Y * 0.010
        });
        m.surface(28, 3, Lens, |u, t| {
            let z = u * 0.849 * k;
            V(edge(-2.30, z) - 0.005, 0.507 + u * 0.071 + t * 0.119, z)
        });
        for i in 0..2 {
            m.surface(25, 1, Tail, |u, t| {
                let z = u * 0.839 * k;
                V(
                    edge(-2.30, z) - 0.010,
                    0.541 + u * 0.071 + t * 0.019 + 0.042 * i as f32,
                    z,
                )
            });
        }
        m.surface(24, 4, Trim, |u, t| {
            hood(-2.30 + t * 0.080, u * 0.940, k) + Y * (0.033 * (1.0 - t))
        });
        for j in 0..5 {
            m.slab(
                V(-2.333, 0.079, (0.074 + j as f32 * 0.157) * k),
                V(0.304, 0.109, 0.015 * k),
                Black,
            );
        }
    }
    m.finish()
}
fn yfac(x: f32) -> f32 {
    if x < 0.1 {
        ((0.1 - x) / 0.86).clamp(0.0, 1.0)
    } else {
        ((x - 0.1) / 1.01).clamp(0.0, 1.0)
    }
}
