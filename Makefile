.PHONY: ci-minimum-supported-rust-version test-minimum-supported-rust-version test-benchmarks test-coverage

# Check and test every Rust package on Rust N-2 (the MSRV) and N-1.
ci-minimum-supported-rust-version:
	bin/make-ci-minimum-supported-rust-version

# The earlier name of the target above.
test-minimum-supported-rust-version: ci-minimum-supported-rust-version

# The service's criterion benchmarks (no database needed).
test-benchmarks:
	bin/test-benchmarks

# The service's line coverage with cargo-llvm-cov; needs AXA_TEST_DB_URL.
test-coverage:
	bin/test-coverage
