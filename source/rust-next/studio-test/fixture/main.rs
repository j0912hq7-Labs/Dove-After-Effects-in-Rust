//! Two deterministic moving-camera shots, linear RGB until the film response.
mod coupe;
mod geom;
mod site;
use coupe::{AXLE, RADIUS};
use geom::{Hit, Mat::*, Mesh, Ray, V, X, Y};
use std::{
    env,
    io::{self, Write},
    thread,
    time::Instant,
};

fn hash(mut n: u32) -> f32 {
    n ^= n >> 16;
    n = n.wrapping_mul(0x7feb352d);
    n ^= n >> 15;
    n = n.wrapping_mul(0x846ca68b);
    ((n ^ (n >> 16)) >> 8) as f32 / 16777216.0
}
fn grain(p: V, k: f32) -> f32 {
    hash(
        ((p.0 * k).floor() as i32 as u32).wrapping_mul(35161)
            ^ ((p.1 * k).floor() as i32 as u32).wrapping_mul(91753)
            ^ ((p.2 * k).floor() as i32 as u32).wrapping_mul(51137),
    ) - 0.5
}
fn sq(t: f32) -> f32 {
    t * t
}
fn sat(t: f32) -> f32 {
    t.clamp(0.0, 1.0)
}
fn sky(d: V, sun: V, b: bool) -> V {
    let y = d.1;
    let near = if b {
        V(0.64, 0.83, 1.01)
    } else {
        V(1.41, 1.07, 0.77)
    };
    let high = if b {
        V(0.068, 0.22, 0.43)
    } else {
        V(0.098, 0.30, 0.54)
    };
    let mut c = near.mix(high, sat(y * 1.68).sqrt());
    let a = d.0 + 0.41 * d.2;
    for (height, shift, ink) in [
        (0.119, 0.45, V(0.48, 0.42, 0.40)),
        (0.042, 2.87, V(0.24, 0.23, 0.22)),
    ] {
        let ridge = height
            + 0.037 * (a * 7.63 + shift).sin()
            + 0.025 * (a * 19.3).cos()
            + 0.006 * (a * 66.0).sin();
        if y < ridge {
            c = if b {
                ink * V(0.68, 0.97, 1.24)
            } else {
                ink * V(1.13, 0.90, 0.83)
            };
        }
    }
    let glare = d.dot(sun).max(0.0);
    c + V(1.0, 0.91, 0.76) * (glare.powi(22) * 1.4 + glare.powi(1300) * 17.0)
}
struct World {
    car: Mesh,
    set: Mesh,
    wheel: Mesh,
    b: bool,
    sun: V,
}
#[derive(Clone, Copy)]
struct Time {
    offset: V,
    spin: (f32, f32),
    eye: V,
    front: V,
    right: V,
    up: V,
    focus: f32,
    wide: f32,
}
impl Time {
    fn new(b: bool, frame: f32) -> Self {
        let t = (frame - 17.5) / 30.0;
        let travel = if b {
            8.39 + 13.66 * t + 0.21 * t * t
        } else {
            -7.81 + 13.02 * t + 0.35 * t * t
        };
        let spin = (travel / RADIUS).sin_cos();
        let (eye, aim) = if b {
            (
                V(-5.19 + 0.98 * t, 1.18 + 0.11 * t, 7.97 - 0.67 * t),
                V(0.39 - 1.03 * t, 0.77 - 0.035 * t, -0.07),
            )
        } else {
            (
                V(4.76 - 0.84 * t, 1.54 - 0.23 * t, 8.37 - 0.71 * t),
                V(0.50 - 1.05 * t, 0.78 + 0.039 * t, -0.12),
            )
        };
        let front = (aim - eye).norm();
        let right = front.cross(Y).norm();
        let up = right.cross(front);
        let focus = -front.dot(eye) + front.1 * 0.60 - 0.21;
        Self {
            eye,
            front,
            right,
            up,
            focus,
            wide: if b { 0.785 } else { 0.819 },
            offset: X * travel,
            spin,
        }
    }
}
impl World {
    fn cast(&self, r: Ray, time: &Time, any: bool) -> Hit {
        let mut h = Hit::new();
        if r.d.1 < -1e-6 && r.o.1 > 0.0 {
            let t = -r.o.1 / r.d.1;
            if t < h.t {
                h = Hit { t, mat: Road, n: Y }
            }
        }
        if self.car.cast(r, &mut h, any) && any {
            return h;
        }
        for x in [-AXLE, AXLE] {
            let ro = r.o - V(x, RADIUS, 0.0);
            // The surrounding cylinders reject most rays before rotating a wheel.
            let toward = (ro.0 * r.d.0 + ro.1 * r.d.1) / ((sq(r.d.0) + sq(r.d.1)).max(1e-9));
            let centre = ro - r.d * toward.clamp(-h.t, 0.0);
            if sq(centre.0) + sq(centre.1) > 0.140 {
                continue;
            }
            let mut q = Ray::new(ro.rot(time.spin), r.d.rot(time.spin));
            for side in [1.0, -1.0] {
                if side < 0.0 {
                    q = Ray::new(V(q.o.0, q.o.1, -q.o.2), V(q.d.0, q.d.1, -q.d.2));
                }
                if self.wheel.cast(q, &mut h, any) {
                    if any {
                        return h;
                    }
                    h.n.2 *= side;
                    h.n = h.n.rot((-time.spin.0, time.spin.1));
                }
            }
        }
        self.set.cast(r.offset(time.offset), &mut h, any);
        h
    }
    fn paint(&self, r: Ray, t: &Time, sun: V, primary: bool) -> V {
        let h = self.cast(r, t, false);
        if h.mat == Sky {
            return sky(r.d, sun, self.b);
        }
        let p = r.at(h.t);
        let q = p + t.offset;
        let n = if h.n.dot(r.d) > 0.0 {
            -h.n.norm()
        } else {
            h.n.norm()
        };
        let view = (-n.dot(r.d)).max(0.0);
        let mirror = r.d + n * (2.0 * view);
        let shade = sat(n.dot(sun));
        let start = p + n * 0.00065;
        let illuminated = if shade <= 0.0 {
            0.0
        } else if !primary || self.cast(Ray::new(start, sun), t, true).mat == Sky {
            shade
        } else {
            0.0
        };
        let key = if self.b {
            V(1.43, 1.44, 1.39)
        } else {
            V(1.48, 1.21, 0.90)
        };
        let skyfill = if self.b {
            V(0.31, 0.39, 0.48)
        } else {
            V(0.37, 0.40, 0.47)
        };
        let indirect = skyfill * (0.72 + 0.49 * n.1) + V(0.139, 0.112, 0.103) * (1.0 - n.1);
        let light = indirect + key * illuminated;
        let facing = sat(mirror.dot(sun));
        let mut shine = 0.0;
        let mut power = 100;
        let mut reflectance = 0.0;
        let mut material = match h.mat {
            Body => {
                shine = 4.0;
                power = 345;
                reflectance = 0.088 + 0.684 * (1.0 - view).powi(4);
                let paint = V(0.562, 0.014, 0.007) * light;
                paint * ((0.541 + 0.68 * sq(view)) * (0.519 + 0.56 * sat((p.1 - 0.13) / 0.61)))
                    + V(0.174, 0.011, 0.003) * (1.0 - view)
            }
            Glass => {
                reflectance = 0.233 + 0.54 * (1.0 - view).powi(3);
                shine = 2.3;
                power = 417;
                V(0.010, 0.024, 0.035) * light
            }
            Black => V(0.014, 0.015, 0.019) * light,
            Trim => {
                reflectance = 0.055;
                shine = 0.48;
                V(0.030, 0.031, 0.035) * light
            }
            Lens => {
                reflectance = 0.082;
                shine = 0.6;
                V(0.020, 0.009, 0.012) * light
            }
            Tire => {
                V(0.023, 0.025, 0.030)
                    * light
                    * (0.76 + 0.24 * sat(p.1 * 3.0) + grain(p, 138.0) * 0.085)
            }
            Brake => V(0.185, 0.180, 0.154) * light * (0.78 + grain(p, 250.0) * 0.1),
            Caliper => V(0.92, 0.182, 0.009) * light,
            Wheel => {
                reflectance = 0.085;
                shine = 1.7;
                V(0.077, 0.072, 0.068) * light
            }
            Metal => {
                reflectance = 0.29;
                shine = 4.2;
                V(0.54, 0.47, 0.40) * light
            }
            Lamp => V(3.25, 4.17, 4.66),
            Tail => V(3.31, 0.048, 0.013),
            Arch | Stone | Wall | Walk => {
                let base = if self.b {
                    V(0.568, 0.662, 0.706)
                } else {
                    V(0.840, 0.547, 0.310)
                };
                let face = match h.mat {
                    Wall => V(0.788, 0.444, 0.255),
                    Walk => V(0.35, 0.35, 0.34),
                    Stone => V(0.790, 0.732, 0.656),
                    _ => base,
                };
                let seams = if q.1.rem_euclid(0.573) < 0.009 && n.1.abs() < 0.7 {
                    0.89
                } else {
                    1.0
                };
                let gr = grain(q, 38.0) * 0.068 + grain(q, 6.0) * 0.034 + grain(q, 141.0) * 0.045;
                face * light * ((0.988 + gr) * seams * (0.56 + 0.44 * sat((q.1 - 0.152) * 2.81)))
            }
            GlassWall => {
                let pane = grain(V(q.0, 0.0, 0.0), 1.0 / 2.85) + 0.5;
                let frost = if q.0.rem_euclid(0.147) < 0.012 {
                    0.79
                } else {
                    1.0
                };
                let stripe = if q.1.rem_euclid(2.53) > 2.30 {
                    0.38
                } else {
                    1.0
                };
                (sky(mirror, sun, true) * V(0.18, 0.33, 0.45) * (0.56 + 0.57 * pane)
                    + V(0.009, 0.038, 0.059) * light)
                    * (stripe * frost)
            }
            Bronze => {
                shine = 0.44;
                V(0.742, 0.337, 0.115) * light
            }
            Green => V(0.058, 0.118, 0.046) * light,
            Beam => V(0.047, 0.063, 0.083) * light,
            Road => {
                let z = q.2.abs();
                let lane = if z >= 2.43 && z <= 2.56 && q.0.rem_euclid(4.15) < 2.38 {
                    V(0.85, 0.76, 0.53)
                } else if q.2 < -3.19 && q.2 >= -3.260 {
                    V(0.953, 0.51, 0.092)
                } else {
                    V(0.107, 0.115, 0.126)
                        * (0.912 + grain(q, 0.48) * 0.039
                            - 0.105 * sat(1.0 - (z - 0.9).abs() * 2.8))
                };
                let spots =
                    1.0 + grain(q, 117.0) * 0.572 + grain(q, 42.0) * 0.192 + grain(q, 7.01) * 0.058;
                let ao =
                    1.0 - 0.896 / ((1.0 + (p.0 * 0.491).powi(6)) * (1.0 + (z * 1.017).powi(6)));
                let contact = 1.0
                    - 0.72
                        / ((1.0 + sq((p.0.abs() - AXLE) * 4.86)) * (1.0 + sq((z - 0.842) * 5.1)));
                let distance = 1.0 - 0.21 * sat((z - 3.25) * 2.6);
                let sheen = 0.052 * (1.0 - view).powi(4);
                (lane * light + V(0.798, 0.827, 0.899) * sheen)
                    * ((0.84 * spots + 0.16) * ao * distance * contact)
            }
            _ => V(0.2, 0.2, 0.2),
        };
        if primary && reflectance > 0.0 {
            let env = self.paint(Ray::new(start, mirror), t, sun, false);
            let coat = if h.mat == Glass {
                V(0.42, 0.67, 0.86)
            } else {
                V::splat(1.0)
            };
            material = material.mix(env * coat, reflectance);
        }
        if illuminated > 0.0 && shine > 0.0 {
            material =
                material + key * (shine * facing.powi(power) + 0.021 * shine * facing.powi(19));
        }
        let haze = 0.124 * sat((h.t - 11.0) * 0.053);
        material.mix(
            if self.b {
                V(0.57, 0.84, 0.94)
            } else {
                V(1.1, 0.81, 0.59)
            },
            haze,
        )
    }
}
fn film(x: f32) -> u8 {
    let a = x * 0.86;
    let y = sat(a * (2.12 * a + 0.084) / (a * (2.06 * a + 0.62) + 0.18));
    let srgb = if y < 0.00313 {
        12.92 * y
    } else {
        1.055 * y.powf(1.0 / 2.4) - 0.055
    };
    (0.5 + 255.0 * sat(srgb)) as u8
}
fn pixels(w: &World, frame: f32, width: usize, spp: usize, threads: usize) -> Vec<u8> {
    let height = width * 9 / 16;
    let times: Vec<Time> = (0..spp)
        .map(|i| Time::new(w.b, frame + ((i as f32 + 0.5) / spp as f32 - 0.5) * 0.263))
        .collect();
    let mut buf = vec![0u8; width * height * 3];
    let strip = height.div_ceil(threads);
    thread::scope(|scope| {
        for (i, band) in buf.chunks_mut(strip * width * 3).enumerate() {
            let ticks = &times;
            scope.spawn(move || {
                for (index, px) in band.chunks_exact_mut(3).enumerate() {
                    let row = i * strip + index / width;
                    let col = index % width;
                    let mut color = V::default();
                    let seed = ((row * width + col) * 127) as u32;
                    for (j, t) in ticks.iter().enumerate() {
                        let q = seed + j as u32 * 7;
                        let sx = if spp == 1 {
                            0.5
                        } else {
                            (hash(seed) + 0.7548777 * j as f32).fract()
                        };
                        let sy = if spp == 1 {
                            0.5
                        } else {
                            (hash(seed + 1) + 0.5698403 * j as f32).fract()
                        };
                        let a = t.wide * (col as f32 + sx - width as f32 * 0.5) / width as f32;
                        let b = t.wide * (height as f32 * 0.5 - (row as f32 + sy)) / width as f32;
                        let aim = t.front + t.right * a + t.up * b;
                        let lens =
                            (t.right * (hash(q + 2) - 0.5) + t.up * (hash(q + 3) - 0.5)) * 0.033;
                        let ray = Ray::new(t.eye + lens, (aim * t.focus - lens).norm());
                        let sun = (w.sun
                            + V(hash(q + 4) - 0.5, hash(q + 5) - 0.5, hash(q + 6) - 0.5) * 0.038)
                            .norm();
                        let c = w.paint(ray, t, sun, true);
                        color = color + c * (1.0 - 0.741 * (a * a + b * b));
                    }
                    let c = color / spp as f32;
                    px.copy_from_slice(&[film(c.0), film(c.1), film(c.2)]);
                }
            });
        }
    });
    buf
}
fn main() {
    let args: Vec<String> = env::args().collect();
    assert_eq!(
        args.len(),
        7,
        "Expected shot A/B, width, samples, first, last, threads"
    );
    assert!(args[1] == "A" || args[1] == "B");
    let b = args[1] == "B";
    let w: usize = args[2].parse().unwrap();
    let spp: usize = args[3].parse().unwrap();
    let first: usize = args[4].parse().unwrap();
    let last: usize = args[5].parse().unwrap();
    let n: usize = args[6].parse().unwrap();
    assert!(
        w % 16 == 0
            && w >= 160
            && w <= 1920
            && spp > 0
            && spp <= 64
            && first <= last
            && last <= 35
            && n > 0
            && n <= 2
    );
    let scene = World {
        b,
        car: coupe::vehicle(),
        set: site::set(b),
        wheel: coupe::wheel(),
        sun: if b {
            V(-0.381, 0.73, 0.59).norm()
        } else {
            V(0.50, 0.63, 0.73).norm()
        },
    };
    let mut out = io::stdout().lock();
    for f in first..=last {
        let start = Instant::now();
        let data = pixels(&scene, f as f32, w, spp, n);
        out.write_all(&data).unwrap();
        eprintln!(
            "{} {} in {:.2}s",
            &args[1],
            f,
            start.elapsed().as_secs_f64()
        );
    }
}
