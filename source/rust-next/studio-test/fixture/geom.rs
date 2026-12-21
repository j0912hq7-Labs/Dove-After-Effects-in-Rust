//! Minimal triangle ray tracer. All dimensions are in metres.
use std::ops::{Add, Div, Mul, Neg, Sub};

#[derive(Copy, Clone, Debug, Default)]
pub struct V(pub f32, pub f32, pub f32);
impl Add for V {
    type Output = Self;
    fn add(self, b: Self) -> Self {
        V(self.0 + b.0, self.1 + b.1, self.2 + b.2)
    }
}
impl Sub for V {
    type Output = Self;
    fn sub(self, b: Self) -> Self {
        V(self.0 - b.0, self.1 - b.1, self.2 - b.2)
    }
}
impl Mul for V {
    type Output = Self;
    fn mul(self, b: Self) -> Self {
        V(self.0 * b.0, self.1 * b.1, self.2 * b.2)
    }
}
impl Mul<f32> for V {
    type Output = Self;
    fn mul(self, b: f32) -> Self {
        V(self.0 * b, self.1 * b, self.2 * b)
    }
}
impl Div<f32> for V {
    type Output = Self;
    fn div(self, b: f32) -> Self {
        self * (1.0 / b)
    }
}
impl Neg for V {
    type Output = Self;
    fn neg(self) -> Self {
        self * (-1.0)
    }
}
impl V {
    pub fn splat(v: f32) -> Self {
        V(v, v, v)
    }
    pub fn dot(self, b: V) -> f32 {
        self.0 * b.0 + self.1 * b.1 + self.2 * b.2
    }
    pub fn cross(self, b: V) -> V {
        V(
            self.1 * b.2 - self.2 * b.1,
            self.2 * b.0 - self.0 * b.2,
            self.0 * b.1 - self.1 * b.0,
        )
    }
    pub fn norm(self) -> V {
        self / self.dot(self).max(1e-19).sqrt()
    }
    pub fn lo(self, b: V) -> V {
        V(self.0.min(b.0), self.1.min(b.1), self.2.min(b.2))
    }
    pub fn hi(self, b: V) -> V {
        V(self.0.max(b.0), self.1.max(b.1), self.2.max(b.2))
    }
    pub fn axis(self, i: usize) -> f32 {
        if i == 0 {
            self.0
        } else if i == 1 {
            self.1
        } else {
            self.2
        }
    }
    pub fn mix(self, b: V, x: f32) -> V {
        self + (b - self) * x
    }
    pub fn inv(self) -> V {
        V(1.0 / self.0, 1.0 / self.1, 1.0 / self.2)
    }
    pub fn rot(self, a: (f32, f32)) -> V {
        V(
            self.0 * a.1 - self.1 * a.0,
            self.0 * a.0 + self.1 * a.1,
            self.2,
        )
    }
}
pub const X: V = V(1.0, 0.0, 0.0);
pub const Y: V = V(0.0, 1.0, 0.0);
pub const Z: V = V(0.0, 0.0, 1.0);
#[derive(Copy, Clone, Debug, PartialEq)]
pub enum Mat {
    Body,
    Glass,
    Black,
    Trim,
    Wheel,
    Metal,
    Tire,
    Brake,
    Caliper,
    Lamp,
    Tail,
    Lens,
    Arch,
    Stone,
    Wall,
    Walk,
    GlassWall,
    Beam,
    Bronze,
    Green,
    Road,
    Sky,
}
use Mat::*;
#[derive(Clone, Copy)]
pub struct Ray {
    pub o: V,
    pub d: V,
    inv: V,
}
impl Ray {
    pub fn new(o: V, d: V) -> Self {
        Self { o, d, inv: d.inv() }
    }
    pub fn at(self, t: f32) -> V {
        self.o + self.d * t
    }
    pub fn offset(self, v: V) -> Self {
        Self {
            o: self.o + v,
            ..self
        }
    }
}
#[derive(Clone, Copy)]
pub struct Hit {
    pub mat: Mat,
    pub t: f32,
    pub n: V,
}
impl Hit {
    pub fn new() -> Self {
        Self {
            mat: Sky,
            t: 500.0,
            n: Y,
        }
    }
}
#[derive(Clone, Copy)]
struct Face {
    p: V,
    u: V,
    v: V,
    na: V,
    nb: V,
    nc: V,
    m: Mat,
}
impl Face {
    fn centre(&self, i: usize) -> f32 {
        self.p.axis(i) + (self.u.axis(i) + self.v.axis(i)) / 3.0
    }
    fn hit(&self, r: Ray, h: &mut Hit) -> bool {
        let a = r.d.cross(self.v);
        let div = self.u.dot(a);
        if div.abs() < 1e-10 {
            return false;
        }
        let co = r.o - self.p;
        let x = a.dot(co) / div;
        if !(0.0..=1.0).contains(&x) {
            return false;
        }
        let f = co.cross(self.u);
        let y = f.dot(r.d) / div;
        if y < 0.0 || x + y > 1.0 {
            return false;
        }
        let t = f.dot(self.v) / div;
        if t <= 0.00015 || t >= h.t {
            return false;
        }
        h.t = t;
        h.mat = self.m;
        h.n = self.na * (1.0 - x - y) + self.nb * x + self.nc * y;
        true
    }
}
#[derive(Clone, Copy)]
struct Node {
    lo: V,
    hi: V,
    from: usize,
    count: usize,
    right: usize,
}
impl Node {
    fn near(&self, r: Ray) -> f32 {
        let a = (self.lo - r.o) * r.inv;
        let b = (self.hi - r.o) * r.inv;
        let t0 = a.lo(b);
        let t1 = a.hi(b);
        let enter = t0.0.max(t0.1).max(t0.2).max(0.0);
        if enter > t1.0.min(t1.1).min(t1.2) {
            f32::INFINITY
        } else {
            enter
        }
    }
}
#[derive(Default)]
pub struct Mesh {
    faces: Vec<Face>,
    nodes: Vec<Node>,
}
impl Mesh {
    fn tri(&mut self, a: V, b: V, c: V, m: Mat, na: V, nb: V, nc: V) {
        self.faces.push(Face {
            p: a,
            u: b - a,
            v: c - a,
            m,
            na,
            nb,
            nc,
        });
    }
    pub fn quad(&mut self, a: V, b: V, c: V, d: V, m: Mat) {
        let n = (b - a).cross(d - a).norm();
        self.tri(a, b, c, m, n, n, n);
        self.tri(a, c, d, m, n, n, n);
    }
    pub fn solid(&mut self, p: V, x: V, y: V, z: V, m: Mat) {
        let d = p + x + y + z;
        for (a, b) in [(x, y), (x, z), (y, z)] {
            self.quad(p, p + a, p + a + b, p + b, m);
            self.quad(d, d - a, d - a - b, d - b, m);
        }
    }
    pub fn slab(&mut self, p: V, d: V, m: Mat) {
        self.solid(p, X * d.0, Y * d.1, Z * d.2, m);
    }
    pub fn surface<F: Fn(f32, f32) -> V>(&mut self, n: usize, k: usize, m: Mat, f: F) {
        let mut points = Vec::with_capacity((n + 1) * (k + 1));
        for i in 0..=n {
            for j in 0..=k {
                let s = i as f32 / n as f32;
                let t = j as f32 / k as f32;
                let e = 0.001;
                let p = f(s, t);
                let u = f((s + e).min(1.0), t) - f((s - e).max(0.0), t);
                let v = f(s, (t + e).min(1.0)) - f(s, (t - e).max(0.0));
                points.push((p, u.cross(v).norm()));
            }
        }
        for i in 0..n {
            for j in 0..k {
                let a = i * (k + 1) + j;
                let b = a + k + 1;
                let ((p, np), (q, nq), (r, nr), (s, ns)) =
                    (points[a], points[b], points[b + 1], points[a + 1]);
                self.tri(p, q, r, m, np, nq, nr);
                self.tri(p, r, s, m, np, nr, ns);
            }
        }
    }
    pub fn ball(&mut self, p: V, d: V, m: Mat) {
        self.surface(28, 12, m, |x, y| {
            let (s, c) = (x * std::f32::consts::TAU).sin_cos();
            let (t, u) = ((y - 0.5) * std::f32::consts::PI).sin_cos();
            p + V(s * u, t, c * u) * d
        });
    }
    fn node(&mut self, start: usize, end: usize) -> usize {
        let pos = self.nodes.len();
        let mut lo = V::splat(1e5);
        let mut hi = -lo;
        for f in &self.faces[start..end] {
            lo = lo.lo(f.p).lo(f.p + f.u).lo(f.p + f.v);
            hi = hi.hi(f.p).hi(f.p + f.u).hi(f.p + f.v);
        }
        let count = end - start;
        self.nodes.push(Node {
            lo: lo - V::splat(1e-5),
            hi: hi + V::splat(1e-5),
            from: start,
            count,
            right: 0,
        });
        if count <= 6 {
            return pos;
        }
        let span = hi - lo;
        let dim = if span.0 >= span.1 && span.0 >= span.2 {
            0
        } else if span.1 >= span.2 {
            1
        } else {
            2
        };
        self.faces[start..end]
            .select_nth_unstable_by(count / 2, |a, b| a.centre(dim).total_cmp(&b.centre(dim)));
        let mid = start + count / 2;
        self.node(start, mid);
        self.nodes[pos].right = self.node(mid, end);
        pos
    }
    pub fn finish(mut self) -> Self {
        self.node(0, self.faces.len());
        self
    }
    pub fn cast(&self, r: Ray, h: &mut Hit, any: bool) -> bool {
        if self.nodes[0].near(r) >= h.t {
            return false;
        }
        let mut stack = [0usize; 48];
        let mut top = 1;
        let initial = h.t;
        while top > 0 {
            top -= 1;
            let index = stack[top];
            let n = &self.nodes[index];
            if n.right == 0 {
                for face in &self.faces[n.from..n.from + n.count] {
                    if face.hit(r, h) && any {
                        return true;
                    }
                }
            } else {
                let l = index + 1;
                let right = n.right;
                let dl = self.nodes[l].near(r);
                let dr = self.nodes[right].near(r);
                let (near, far) = if dl <= dr {
                    ((l, dl), (right, dr))
                } else {
                    ((right, dr), (l, dl))
                };
                if far.1 < h.t {
                    stack[top] = far.0;
                    top += 1;
                }
                if near.1 < h.t {
                    stack[top] = near.0;
                    top += 1;
                }
            }
        }
        h.t < initial
    }
}
