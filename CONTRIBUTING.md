# Contributing to International Patient Summary

Thanks for helping improve this project.

## Ways to contribute

- **Report a problem:** open an issue describing what is wrong, unclear, or missing.
- **Fix or improve something:** open a pull request. Small fixes can go straight to a pull request; for larger changes, please open an issue first so we can agree on the approach.
- **Add content or examples:** follow the structure and style of the existing files.

## Development

This repository holds several projects, each with its own `AGENTS.md` and `spec/`; read the root
[AGENTS.md](AGENTS.md) and the project's own before changing it. The "Verify" section of the root
`AGENTS.md` lists the exact lint and test commands per project (viewer, service, website, iOS, Android).
Root `make` targets, for the Rust service: `make ci-minimum-supported-rust-version` (check and test on
Rust N-2 and N-1), `make test-benchmarks` (criterion) and `make test-coverage` (cargo-llvm-cov; needs
`AXA_TEST_DB_URL`). Each runs the script of the same name in `bin/`.

New dependency versions must be at least two days old, which limits the harm of a compromised release. pnpm enforces
this from `pnpm-workspace.yaml`. For Cargo the repository cannot, so check the publish date on crates.io before you change
`Cargo.lock`, or set a minimum publish age in your own Cargo configuration.

## Code of conduct

Participation is governed by our [Code of Conduct](CODE_OF_CONDUCT.md).

## License

By contributing, you agree that your contribution is offered under the terms in [LICENSE.md](LICENSE.md).
