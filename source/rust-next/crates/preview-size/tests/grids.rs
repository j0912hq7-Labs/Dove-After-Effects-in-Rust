use dove_preview_size::{AE407, Grid, Refusal, Request, choose};

fn fixture() -> Request {
    Request {
        source: [2160, 3840],
        minimum: [120, 214],
        bytes_per_pixel: 4,
        budget: 129_600,
    }
}

#[test]
fn portrait_avoids_rounding() {
    let g = Grid {
        factor: 16,
        size: [135, 240],
        bytes: 129_600,
    };
    assert_eq!(choose(fixture(), &AE407), Ok(g));
    let mut input = AE407;
    input.reverse();
    assert_eq!(choose(fixture(), &input), Ok(g));
}

#[test]
fn landscape_transposes() {
    let req = Request {
        source: [3840, 2160],
        minimum: [214, 120],
        ..fixture()
    };
    assert_eq!(choose(req, &AE407).map(|g| g.size), Ok([240, 135]));
}

#[test]
fn no_budget_no_allocation() {
    let r = Request {
        budget: 129_599,
        ..fixture()
    };
    assert_eq!(
        choose(r, &AE407),
        Err(Refusal::NoExactFit {
            minimum_bytes: 129_600
        })
    );
    let f = Request {
        bytes_per_pixel: 16,
        ..r
    };
    assert_eq!(
        choose(f, &AE407),
        Err(Refusal::NoExactFit {
            minimum_bytes: 518_400
        })
    );
}

#[test]
fn odd_coprimes_do_not_force_full_frame() {
    let req = Request {
        source: [2161, 3840],
        ..fixture()
    };
    assert_eq!(
        choose(req, &AE407),
        Err(Refusal::NoExactFit {
            minimum_bytes: 33_192_960
        })
    );
}

#[test]
fn oversize_panel_stops_at_native() {
    let r = Request {
        minimum: [3500, 6200],
        budget: u64::MAX,
        ..fixture()
    };
    assert_eq!(choose(r, &AE407).map(|g| g.factor), Ok(1));
}

#[test]
fn invalid_and_extreme() {
    assert_eq!(choose(fixture(), &[]), Err(Refusal::InvalidInput));
    assert_eq!(choose(fixture(), &[1, 0]), Err(Refusal::InvalidInput));
    assert_eq!(choose(fixture(), &[16]), Err(Refusal::InvalidInput));
    for r in [
        Request {
            source: [0, 1],
            ..fixture()
        },
        Request {
            minimum: [120, 0],
            ..fixture()
        },
        Request {
            bytes_per_pixel: 0,
            ..fixture()
        },
    ] {
        assert_eq!(choose(r, &AE407), Err(Refusal::InvalidInput));
    }
    let r = Request {
        source: [u32::MAX, u32::MAX],
        minimum: [1, 1],
        bytes_per_pixel: u32::MAX,
        budget: u64::MAX,
    };
    assert_eq!(
        choose(r, &[1]),
        Err(Refusal::NoExactFit {
            minimum_bytes: u128::from(u32::MAX).pow(3)
        })
    );
}

#[test]
fn exhaust_small_grids_against_reference() {
    for w in 1..=80u32 {
        for h in 1..=80u32 {
            for minimum in [[1, 1], [5, 8], [15, 7], [81, 32], [32, 81]] {
                let r = Request {
                    source: [w, h],
                    minimum,
                    budget: u64::MAX,
                    ..fixture()
                };
                let expected = AE407
                    .iter()
                    .copied()
                    .filter(|f| {
                        let [x, y] = [w / f, h / f];
                        x * f == w && y * f == h && x >= minimum[0].min(w) && y >= minimum[1].min(h)
                    })
                    .min_by_key(|f| (w / f) * (h / f));
                assert_eq!(choose(r, &AE407).ok().map(|g| g.factor), expected);
            }
        }
    }
}
