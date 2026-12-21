use dove_shot_clock::{ClockError, Recipe, Trims};

const DT: [f64; 10] = [
    1.0 / 24.0,
    1.0 / 25.0,
    1.0 / 30.0,
    1.0 / 50.0,
    1.0 / 60.0,
    1001.0 / 24_000.0,
    1001.0 / 30_000.0,
    1001.0 / 60_000.0,
    1.0 / 29.97,
    0.03336670003337, // frameDuration returned by the Windows fixture
];

#[test]
fn a_single_left_frame_is_legal_at_sixty_fps() -> Result<(), ClockError> {
    let dt = 1.0 / 60.0;
    let cut = 61.0 * dt;
    let trim = Trims::new(1.0, cut, cut, dt)?;
    let choice = trim.sample(cut, 1.0, 1.0, Recipe::Squared)?;
    assert_eq!(choice.left_seconds, 1.0);
    assert_eq!(choice.right_seconds, cut);
    Ok(())
}

#[test]
fn one_frame_per_side_over_thirty_thousand_boundaries() {
    let mut rejected = 0;
    let mut wandered = 0;
    let mut total = 0;
    for dt in DT {
        for base in [-108_000, 0, 108_000] {
            for k in 1..=1000 {
                let n = f64::from(k + base);
                let cut = n * dt;
                let start = (n - 1.0) * dt;
                let last = (n + 1.0) * dt - dt;
                total += 1;
                let Ok(span) = Trims::new(start, cut, last, dt) else {
                    rejected += 1;
                    continue;
                };
                let mut wrong = false;
                for value in [0., 1., 50., 100.] {
                    let t = span.sample(cut, value, value, Recipe::Squared).unwrap();
                    wrong |= t.left_seconds != start || t.right_seconds != cut;
                }
                wandered += i32::from(wrong);
            }
        }
    }
    println!("grid: {total} rejected: {rejected} noncanonical: {wandered}");
    assert_eq!((total, rejected, wandered), (30_000, 0, 0));
}

#[test]
fn missing_source_time_is_never_filled_by_roundoff_handling() {
    for dt in DT {
        for value in [-107_999., 0., 61., 108_000.] {
            let cut = value * dt;
            for short in [1e-6, 0.01, 0.5, 1.] {
                let failed_a = Trims::new(cut - dt + short * dt, cut, cut + 4. * dt, dt);
                let failed_b = Trims::new(cut - 3. * dt, cut, cut - short * dt, dt);
                assert!(matches!(failed_a, Err(ClockError::InvalidTrims)));
                assert!(matches!(failed_b, Err(ClockError::InvalidTrims)));
            }
        }
    }
}

#[test]
fn preserve_fractional_handles_and_stronger_hand_placed_keys() -> Result<(), ClockError> {
    for dt in DT {
        for n in [-108_000., 61., 108_000.] {
            let cut = n * dt;
            let a = cut - dt * 1.00001;
            let b = cut + dt * 0.00001;
            let trim = Trims::new(a, cut, b, dt)?;
            let here = trim.sample(cut - dt, 0., 100., Recipe::Squared)?;
            assert_eq!(here.left_seconds, cut - dt);
            assert!(here.left_seconds > a);
            let last = trim.sample(b, 0., 100., Recipe::Squared)?;
            assert_eq!(last.right_seconds, b);
            assert!(last.right_seconds > cut);
            let local = trim.sample(cut, 80., 60., Recipe::Squared)?;
            assert!((local.geometry_gain - 0.64).abs() <= 1e-12);
            assert_eq!(local.matte_gain, 0.8);
        }
    }
    Ok(())
}
