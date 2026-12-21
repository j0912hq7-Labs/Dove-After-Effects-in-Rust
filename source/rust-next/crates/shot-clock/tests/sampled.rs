use dove_shot_clock::{ClockError, Recipe, Trims, bound_source};

fn almost(x: f64, y: f64) {
    assert!((x - y).abs() < 1e-8, "{x} != {y}");
}

#[test]
fn measured_reversed_cut() -> Result<(), ClockError> {
    let dt = 0.03336670003337;
    let shot = Trims::new(55.0 * dt, 61.0 * dt, 66.0 * dt, dt)?;
    let t = 59.0 * dt;
    almost(
        shot.sample(t, 47.5376874557578, 100.0, Recipe::Full)?
            .left_seconds,
        1.93444132838072,
    );
    almost(
        shot.sample(t, 47.5376874557578, 100.0, Recipe::Fine)?
            .left_seconds,
        1.95238027767571,
    );
    almost(
        shot.sample(61.0 * dt, 100.0, 100.0, Recipe::Fine)?
            .right_seconds,
        2.08500511530815,
    );
    almost(
        bound_source(3.03636970303637, 3.03636970303637, dt)?,
        3.003003003003,
    );
    Ok(())
}

#[test]
fn invalid_requests_return_errors() -> Result<(), ClockError> {
    assert!(Trims::new(0., 1., 0.5, 0.1).is_err());
    assert!(Trims::new(0., 1., 2., 0.).is_err());
    assert!(Trims::new(0.999, 1., 2., 0.1).is_err());
    assert!(Trims::new(-f64::MAX, 1., f64::MAX, 0.1).is_err());
    let shot = Trims::new(-1., 0., 2., 0.1)?;
    for q in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        assert_eq!(
            shot.sample(q, 1., 0., Recipe::Fine),
            Err(ClockError::NonFinite)
        );
        assert!(shot.sample(0., q, 1., Recipe::Linear).is_err());
        assert!(shot.sample(0., 1., q, Recipe::Fine).is_err());
        assert!(Trims::new(0., q, 2., 0.1).is_err());
        assert!(bound_source(q, 1., 0.1).is_err());
    }
    assert!(bound_source(0., 0., 0.1).is_err());
    assert_eq!(bound_source(0.1, 0.03, 0.04)?, 0.);
    Ok(())
}

#[test]
fn no_sampling_beyond_shot_trims() -> Result<(), ClockError> {
    for fps in [23.976, 24., 25., 29.97, 30., 50., 59.94, 60., 119.88, 240.] {
        let dt = 1. / fps;
        let first = 120. * dt;
        let cut = 445. * dt;
        let last = 999. * dt;
        let h = Trims::new(first, cut, last, dt)?;
        for curve in [Recipe::Linear, Recipe::Full, Recipe::Fine, Recipe::Squared] {
            for k in [-5., 0., 0.1, 1., 15., 35., 75., 100., 125.] {
                let mut prior = (first, cut);
                for i in -10..1010 {
                    let v = h.sample(f64::from(i) * dt, k, k, curve)?;
                    assert!((first..=cut - dt).contains(&v.left_seconds));
                    assert!((cut..=last).contains(&v.right_seconds));
                    assert!(
                        v.left_seconds >= prior.0 - 1e-12 && v.right_seconds >= prior.1 - 1e-12
                    );
                    prior = (v.left_seconds, v.right_seconds);
                }
            }
        }
    }
    Ok(())
}

#[test]
fn one_frame_each_side() -> Result<(), ClockError> {
    let h = Trims::new(-0.04, 0., 0., 0.04)?;
    for v in [0., 0.01, 5., 90., 100.] {
        let p = h.sample(0., v, v, Recipe::Fine)?;
        assert_eq!(p.left_seconds, -0.04);
        assert_eq!(p.right_seconds, 0.);
    }
    Ok(())
}

#[test]
fn force_does_not_fade_the_matte_twice() -> Result<(), ClockError> {
    let h = Trims::new(0., 0.25, 0.5, 0.04)?;
    let p = h.sample(0.22, 25., 50., Recipe::Fine)?;
    almost(p.matte_gain, 0.5);
    almost(p.geometry_gain, 0.375);
    let off = h.sample(0.22, 0., 100., Recipe::Fine)?;
    almost(off.matte_gain, 0.0);
    almost(off.left_seconds, 0.21); // last usable A time is cut minus one frame
    almost(off.right_seconds, 0.25);
    let raised = h.sample(0.22, 105., 50., Recipe::Fine)?;
    almost(raised.matte_gain, 1.);
    almost(raised.geometry_gain, 1.);
    Ok(())
}

#[test]
fn first_step_and_endpoint() -> Result<(), ClockError> {
    let h = Trims::new(0., 0.25, 0.5, 0.04)?;
    for k in 0..=100 {
        let t = 0.001 * f64::from(k);
        let same = h.sample(t, t * 100., 100., Recipe::Linear)?;
        assert_eq!(same, h.sample(t, t * 100., 100., Recipe::Fine)?);
    }
    let base = h.sample(0.25, 0., 0., Recipe::Linear)?.right_seconds;
    let moved = |v: f64, r| h.sample(0.25, v, v, r).map(|p| p.right_seconds - base);
    almost(
        moved(1., Recipe::Fine)? / moved(100., Recipe::Fine)?,
        0.000199,
    );
    almost(
        moved(1., Recipe::Squared)? / moved(100., Recipe::Squared)?,
        0.0001,
    );
    almost(
        moved(1., Recipe::Linear)? / moved(100., Recipe::Linear)?,
        0.01,
    );
    Ok(())
}
