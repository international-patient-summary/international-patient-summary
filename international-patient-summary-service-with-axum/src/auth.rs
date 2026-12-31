//! Who may call the `/fhir` routes (spec §6.1): the owner, holding the one access key.
//!
//! A key is an Axa API token, `ips_<id>_<secret>`. Only the SHA-256 hash of the secret
//! is stored, so a copy of the database lets no one in. Every request is checked against
//! the stored row, so a replaced or revoked key stops working at once.

use std::{net::IpAddr, time::SystemTime};

use axa::{
    Error, Result,
    api_tokens::{Prefix, Record, parse_bearer},
    context::Db,
    error::ErrorDetail,
};
use axum::{
    Router,
    extract::{Request, State},
    http::{
        HeaderValue, StatusCode,
        header::{AUTHORIZATION, WWW_AUTHENTICATE},
    },
    middleware::{Next, from_fn_with_state},
    response::{IntoResponse, Response},
};

use crate::store;

/// The first part of every access key, so a secret scanner can recognise a leaked one.
pub const PREFIX: &str = "ips";

/// The paths that need no key: the health probes.
const PUBLIC: &str = "/_health/";

/// The owner, as the access log records them: by the id of the key used, never a name.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Caller {
    /// The id part of the access key, which is not a secret.
    pub key_id: String,
}

/// The prefix of this service's keys.
///
/// # Panics
///
/// Never: [`PREFIX`] is checked by this crate's tests.
#[must_use]
#[expect(
    clippy::expect_used,
    reason = "PREFIX is a constant, checked by this crate's tests"
)]
pub fn prefix() -> Prefix {
    Prefix::new(PREFIX).expect("PREFIX is a valid token prefix")
}

/// Make a new access key, which replaces any earlier one. The key is returned once, to
/// show its owner; only its hash is kept.
///
/// # Errors
///
/// A database error.
pub async fn new_key(pool: &Db) -> Result<String> {
    let issued = axa::api_tokens::issue(&prefix());
    store::replace_key(pool, issued.id(), issued.hash()).await?;
    Ok(issued.token().to_owned())
}

/// Remove the access key, so that nothing is let in until another is made.
///
/// # Errors
///
/// A database error.
pub async fn revoke_key(pool: &Db) -> Result<()> {
    Ok(store::delete_key(pool).await?)
}

/// Put the key check on `router`.
pub fn layer(router: Router, pool: Db) -> Router {
    router.layer(from_fn_with_state(pool, require_key))
}

/// Refuse an address that other machines could reach (S-SAFE-1): only `localhost` and
/// loopback addresses pass.
///
/// # Errors
///
/// Any other address, naming it.
pub fn require_loopback(binding: &str) -> Result<()> {
    let bare = binding.trim_start_matches('[').trim_end_matches(']');
    let loopback = bare.eq_ignore_ascii_case("localhost")
        || bare.parse::<IpAddr>().is_ok_and(|ip| ip.is_loopback());
    if loopback {
        return Ok(());
    }
    Err(Error::string(&format!(
        "this service holds personal records and listens only on this computer: \
         BINDING {binding:?} is not a loopback address (spec S-SAFE-1)"
    )))
}

/// Refuse a CORS origin of `*` (S-WEB-1): it would let any web page call the service, and
/// it turns off Axa's refusal of cross-site writes.
///
/// # Errors
///
/// When `*` is one of `origins`.
pub fn require_listed_origins(origins: &[String]) -> Result<()> {
    if origins.iter().any(|origin| origin == "*") {
        return Err(Error::string(
            "CORS_ALLOWED_ORIGINS must list the viewer's origins, not * (spec S-WEB-1)",
        ));
    }
    Ok(())
}

/// Let a request through to a non-health path only with the owner's key, and tell the
/// handlers who called.
async fn require_key(State(pool): State<Db>, mut request: Request, next: Next) -> Response {
    if request.uri().path().starts_with(PUBLIC) {
        return next.run(request).await;
    }
    let presented = request
        .headers()
        .get(AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| parse_bearer(value, &prefix()));
    let Some(presented) = presented else {
        return unauthorized("no access key");
    };
    let record = match store::find_key(&pool, presented.id()).await {
        Ok(Some(hash)) => Record {
            id: presented.id().to_owned(),
            hash,
            scopes: Vec::new(),
            expires_at: None,
            revoked: false,
            last_used_at: None,
        },
        Ok(None) => return unauthorized("unknown access key"),
        Err(error) => return Error::from(error).into_response(),
    };
    if record.verify(&presented, SystemTime::now()).is_err() {
        return unauthorized("the access key does not match");
    }
    request
        .extensions_mut()
        .insert(Caller { key_id: record.id });
    next.run(request).await
}

/// A `401` that says no more than that. `reason` goes to the log; the key never does.
fn unauthorized(reason: &'static str) -> Response {
    tracing::warn!(reason, "auth_refused");
    let mut response = Error::CustomError(
        StatusCode::UNAUTHORIZED,
        ErrorDetail::new("unauthorized", "invalid token"),
    )
    .into_response();
    response
        .headers_mut()
        .insert(WWW_AUTHENTICATE, HeaderValue::from_static("Bearer"));
    response
}

#[cfg(test)]
mod tests {
    use super::{PREFIX, prefix, require_listed_origins, require_loopback};

    #[test]
    fn a_wildcard_origin_is_refused_among_others_too() {
        let origins = |list: &[&str]| list.iter().map(|&o| o.to_owned()).collect::<Vec<_>>();
        assert!(require_listed_origins(&origins(&[])).is_ok());
        assert!(require_listed_origins(&origins(&["http://localhost:5173"])).is_ok());
        for list in [&["*"][..], &["http://localhost:5173", "*"]] {
            assert!(require_listed_origins(&origins(list)).is_err(), "{list:?}");
        }
    }

    #[test]
    fn the_prefix_is_valid() {
        assert_eq!(prefix().as_str(), PREFIX);
    }

    #[test]
    fn only_this_computer_may_be_listened_on() {
        for binding in [
            "localhost",
            "LocalHost",
            "127.0.0.1",
            "127.1.2.3",
            "::1",
            "[::1]",
        ] {
            assert!(require_loopback(binding).is_ok(), "{binding}");
        }
        for binding in [
            "0.0.0.0",
            "::",
            "192.168.1.10",
            "10.0.0.1",
            "example.com",
            "",
        ] {
            assert!(require_loopback(binding).is_err(), "{binding}");
        }
    }
}
