//! Integration tests, folded into one test binary.

#[path = "main/api.rs"]
mod api;
#[path = "main/auth.rs"]
mod auth;
#[path = "main/binary.rs"]
mod binary;
#[path = "main/crypto.rs"]
mod crypto;
#[path = "main/support.rs"]
mod support;
#[path = "main/units.rs"]
mod units;
