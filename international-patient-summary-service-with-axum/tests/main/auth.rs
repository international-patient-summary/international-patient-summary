//! The access key and the access log (spec §6.1), through the full router.
//!
//! Tests marked `#[ignore]` need Postgres, as in `tests/api.rs`.

use std::time::Duration;

use axa::{Environment, config::Config, context::Db};
use ips_service::{MIGRATOR, app, auth, context, defaults};
use serde_json::{Value, json};
use sqlx::postgres::PgPoolOptions;

use crate::support::{TestDatabase, TestServer};

const ID: &str = "/fhir/Bundle/2b39610e-a2d8-4548-9e5f-eaa9ecd0fc08";

fn no_database() -> Db {
    PgPoolOptions::new()
        .acquire_timeout(Duration::from_millis(50))
        .connect_lazy("postgres://none:none@127.0.0.1:1/none")
        .expect("a well-formed address")
}

fn server(pool: Db) -> TestServer {
    let environment = Environment::Test;
    let config = Config::from_lookup(&environment, &defaults(), |_| None).expect("config");
    let router = app(context(environment, pool, config)).expect("router");
    TestServer::new(router)
}

fn example() -> Value {
    let path = format!(
        "{}/tests/fixtures/bundle-minimal.json",
        env!("CARGO_MANIFEST_DIR")
    );
    serde_json::from_str(&std::fs::read_to_string(path).expect("fixture")).expect("JSON")
}

fn bearer(key: &str) -> String {
    format!("Bearer {key}")
}

/// A key of the right shape that no database holds.
fn stranger() -> String {
    axa::api_tokens::issue(&auth::prefix()).token().to_owned()
}

#[tokio::test]
async fn every_fhir_route_needs_a_key_and_health_does_not() {
    let server = server(no_database());
    assert_eq!(server.get("/_health/live").await.status_code(), 200);
    for response in [
        server.get(ID).expect_failure().await,
        server.get("/fhir/Bundle").expect_failure().await,
        server.delete(ID).expect_failure().await,
        server
            .post("/fhir/Bundle")
            .json(&example())
            .expect_failure()
            .await,
    ] {
        assert_eq!(response.status_code(), 401);
        assert_eq!(response.header("www-authenticate"), "Bearer");
        assert_eq!(response.json::<Value>()["code"], "unauthorized");
    }
    // Not a key of this service: refused without asking the database.
    for header in [
        "Basic dXNlcjpwYXNz".to_owned(),
        bearer("v4.public.not-a-key"),
        bearer(&stranger().replacen("ips_", "crm_", 1)),
    ] {
        let response = server.get(ID).authorization(&header).expect_failure().await;
        assert_eq!(response.status_code(), 401, "{header}");
    }
}

#[tokio::test]
async fn a_key_that_cannot_be_checked_lets_nothing_in() {
    let response = server(no_database())
        .get("/fhir/Bundle")
        .authorization(bearer(&stranger()))
        .expect_failure()
        .await;
    // Axa answers 503 when no database connection can be had.
    assert_eq!(response.status_code(), 503);
    assert!(!response.text().contains("resourceType"));
}

/// The access log's rows for `id`: subject, issuer, action, status.
async fn log(pool: &Db, id: &str) -> Vec<(Option<String>, Option<String>, String, i16)> {
    sqlx::query_as(
        "SELECT subject, issuer, action, status FROM ips_access_log WHERE bundle_id = $1::uuid ORDER BY id",
    )
    .bind(id)
    .fetch_all(pool)
    .await
    .expect("access log")
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn the_owner_does_everything_and_every_access_is_logged() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let key = auth::new_key(&db.pool).await.expect("a key");
    let key_id = key.split('_').nth(1).expect("an id").to_owned();
    let server = server(db.pool.clone());
    let owner = bearer(&key);

    let created = server
        .post("/fhir/Bundle")
        .authorization(&owner)
        .json(&example())
        .await;
    assert_eq!(created.status_code(), 201);
    let id = created.json::<Value>()["id"]
        .as_str()
        .expect("id")
        .to_owned();
    let path = format!("/fhir/Bundle/{id}");
    assert_eq!(
        server.get(&path).authorization(&owner).await.status_code(),
        200
    );
    assert_eq!(
        server
            .delete(&path)
            .authorization(&owner)
            .await
            .status_code(),
        204
    );
    assert_eq!(
        server
            .get(&path)
            .authorization(&owner)
            .expect_failure()
            .await
            .status_code(),
        404
    );
    // A delete that finds nothing is logged too: of one deleted, and of one never stored.
    for missing in [path.as_str(), ID] {
        let response = server
            .delete(missing)
            .authorization(&owner)
            .expect_failure()
            .await;
        assert_eq!(response.status_code(), 404, "{missing}");
    }

    let row = |action: &str, status: i16| (Some(key_id.clone()), None, action.to_string(), status);
    assert_eq!(
        log(&db.pool, &id).await,
        vec![
            row("create", 201),
            row("read", 200),
            row("delete", 204),
            row("read", 404),
            row("delete", 404),
        ]
    );
    let never_stored = ID.trim_start_matches("/fhir/Bundle/");
    assert_eq!(log(&db.pool, never_stored).await, vec![row("delete", 404)]);
    db.close().await;
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn only_the_current_key_is_let_in_and_only_its_hash_is_kept() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let server = server(db.pool.clone());
    let status = async |key: &str| {
        let response = server
            .get("/fhir/Bundle")
            .authorization(bearer(key))
            .expect_failure()
            .await;
        response.status_code()
    };
    let first = auth::new_key(&db.pool).await.expect("a key");
    let accepted = server
        .get("/fhir/Bundle")
        .authorization(bearer(&first))
        .await;
    assert_eq!(accepted.status_code(), 200);

    // The same id with another secret is not the key.
    let mut wrong = first.clone();
    let last = wrong.pop().expect("a digit");
    wrong.push(if last == '0' { '1' } else { '0' });
    assert_eq!(status(&wrong).await, 401);
    assert_eq!(status(&stranger()).await, 401);

    let stored: Vec<(String, String)> = sqlx::query_as("SELECT id, hash FROM ips_access_key")
        .fetch_all(&db.pool)
        .await
        .expect("the key table");
    let secret = first.rsplit('_').next().expect("a secret");
    assert_eq!(stored.len(), 1);
    assert!(
        stored
            .iter()
            .all(|(id, hash)| first.contains(id) && hash != secret)
    );

    // A new key replaces the old one at once; revoking leaves none.
    let second = auth::new_key(&db.pool).await.expect("a key");
    assert_eq!(status(&first).await, 401);
    let accepted = server
        .get("/fhir/Bundle")
        .authorization(bearer(&second))
        .await;
    assert_eq!(accepted.status_code(), 200);
    auth::revoke_key(&db.pool).await.expect("revoked");
    assert_eq!(status(&second).await, 401);
    db.close().await;
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn a_read_that_cannot_be_logged_sends_nothing() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let owner = bearer(&auth::new_key(&db.pool).await.expect("a key"));
    let server = server(db.pool.clone());
    let created = server
        .post("/fhir/Bundle")
        .authorization(&owner)
        .json(&example())
        .await;
    let id = created.json::<Value>()["id"]
        .as_str()
        .expect("id")
        .to_owned();
    sqlx::query("DROP TABLE ips_access_log")
        .execute(&db.pool)
        .await
        .expect("drop");
    let response = server
        .get(&format!("/fhir/Bundle/{id}"))
        .authorization(&owner)
        .expect_failure()
        .await;
    assert_eq!(response.status_code(), 500);
    assert!(
        !response.text().contains("\"resourceType\""),
        "no document in the answer"
    );
    // A list that cannot log its reads sends no list either (S-API-9).
    let listed = server
        .get("/fhir/Bundle")
        .authorization(&owner)
        .expect_failure()
        .await;
    assert_eq!(listed.status_code(), 500);
    assert!(!listed.text().contains(&id), "no id in the answer");
    assert_ne!(listed.json::<Value>()["resourceType"], json!("Bundle"));
    db.close().await;
}

/// A document is written or deleted together with its log row, or not at all.
#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn a_change_that_cannot_be_logged_is_undone() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let owner = bearer(&auth::new_key(&db.pool).await.expect("a key"));
    let server = server(db.pool.clone());
    let create = || {
        server
            .post("/fhir/Bundle")
            .authorization(&owner)
            .json(&example())
    };
    let id = create().await.json::<Value>()["id"]
        .as_str()
        .expect("id")
        .to_owned();
    sqlx::query("ALTER TABLE ips_access_log RENAME TO moved_away")
        .execute(&db.pool)
        .await
        .expect("rename");

    let created = create().expect_failure().await;
    assert_eq!(created.status_code(), 500);
    assert!(
        !created.text().contains("\"resourceType\""),
        "no document in the answer"
    );
    let deleted = server
        .delete(&format!("/fhir/Bundle/{id}"))
        .authorization(&owner)
        .expect_failure()
        .await;
    assert_eq!(deleted.status_code(), 500);

    let kept: Vec<String> = sqlx::query_scalar("SELECT id::text FROM ips_documents")
        .fetch_all(&db.pool)
        .await
        .expect("documents");
    assert_eq!(
        kept,
        [id],
        "the new one is not kept, the old one is not gone"
    );
    db.close().await;
}
