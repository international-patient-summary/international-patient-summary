//! Benchmarks for the service's request-time work that needs no database: reading a
//! posted Bundle with `serde_json` (`arbitrary_precision`, S-API-3) and the IPS check
//! (S-API-2). Run with `make test-benchmarks` from the repository root.

use std::hint::black_box;

use criterion::{Criterion, criterion_group, criterion_main};
use ips_service::ips;
use serde_json::Value;

/// The largest published fictional example the tests already use.
const ALL_SECTIONS: &str = include_str!("../tests/fixtures/bundle-ips-all-sections.json");

fn bench_ips(c: &mut Criterion) {
    let bundle: Value = match serde_json::from_str(ALL_SECTIONS) {
        Ok(bundle) => bundle,
        Err(error) => {
            eprintln!("the fixture is not JSON: {error}");
            std::process::exit(1);
        }
    };
    if ips::check(&bundle).is_err() {
        eprintln!("the fixture is not an IPS document");
        std::process::exit(1);
    }

    c.bench_function("parse an all-sections Bundle", |b| {
        b.iter(|| serde_json::from_str::<Value>(black_box(ALL_SECTIONS)));
    });
    c.bench_function("check an all-sections Bundle", |b| {
        b.iter(|| ips::check(black_box(&bundle)));
    });
    c.bench_function("look for NUL in an all-sections Bundle", |b| {
        b.iter(|| ips::contains_nul(black_box(&bundle)));
    });
}

criterion_group!(benches, bench_ips);
criterion_main!(benches);
