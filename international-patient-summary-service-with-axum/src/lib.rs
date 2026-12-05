//! International Patient Summary service: stores and serves HL7 FHIR International
//! Patient Summary (IPS) document Bundles for the `international-patient-summary-ui-with-svelte`
//! viewer. Built on Axum with Axa and sqlx over Postgres.
//!
//! [`main`](../src/main.rs) is ordinary Axa: configuration, logging, the pool, the
//! routes of [`app_routes`], and the server. The specification is `spec/index.md`.

pub mod auth;
pub mod crypto;
pub mod ips;
pub mod routes;
pub mod store;

use axa::{
    AppContext, Environment, Result,
    config::{Config, Defaults},
    context::Db,
    routes::AppRoutes,
};
use axum::Router;

use crate::auth::Auth;

/// The migrations in `migrations/`, compiled in.
pub static MIGRATOR: sqlx::migrate::Migrator = sqlx::migrate!();

/// The database name stem: `_development` and `_test` are added outside production.
pub const DATABASE: &str = "international_patient_summary_service";

/// The largest request body (10 MiB), matching the viewer and mobile apps' input limit (spec §4.1).
pub const BODY_LIMIT: usize = 10 * 1024 * 1024;

/// This service's defaults, which the environment overrides.
#[must_use]
pub fn defaults() -> Defaults {
    Defaults {
        database: DATABASE,
        body_limit: BODY_LIMIT,
        // S-WEB-1: send no CORS headers in any environment until CORS_ALLOWED_ORIGINS lists an origin.
        cors_origins: Some(&[]),
        request_timeout_seconds: Some(60),
        ..Defaults::default()
    }
}

/// Every route: Axa's health routes and the Bundle API.
#[must_use]
pub fn app_routes() -> AppRoutes {
    AppRoutes::with_default_routes().add_route(routes::bundles())
}

/// The context handlers receive, with readiness waiting on pending migrations and, with
/// Keycloak, on the realm's keys.
#[must_use]
pub fn context(environment: Environment, pool: Db, config: Config, auth: &Auth) -> AppContext {
    let mut ctx = AppContext::new(environment, pool.clone(), config);
    ctx.health_checks = ctx.health_checks.migrations(move || {
        let pool = pool.clone();
        async move { axa::postgres_sqlx::pending(&pool, &MIGRATOR).await }
    });
    if let Some(verifier) = auth.keycloak() {
        ctx.health_checks = ctx.health_checks.add("keycloak", move || {
            let verifier = verifier.clone();
            async move { verifier.ready() }
        });
    }
    ctx
}

/// The whole application: [`app_routes`] behind the guard of `auth`, inside Axa's
/// standard middleware, so a refusal carries the request's id and is logged in its span.
///
/// # Errors
///
/// When Axa's middleware cannot be built from the configuration.
pub fn app(ctx: AppContext, auth: &Auth) -> Result<Router> {
    let http = ctx.config.http.clone();
    axa::middleware::apply(auth.layer(app_routes().into_router(ctx)), &http)
}

#[cfg(test)]
mod tests {
    use super::{BODY_LIMIT, defaults};

    #[test]
    fn defaults_match_cross_project_limits_and_cors_policy() {
        let d = defaults();
        assert_eq!(BODY_LIMIT, 10_485_760);
        assert_eq!(d.body_limit, 10_485_760);
        assert_eq!(d.cors_origins, Some(&[][..]));
        assert_eq!(d.request_timeout_seconds, Some(60));
    }
}
