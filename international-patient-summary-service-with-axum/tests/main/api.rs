//! Request tests through the full router and Axa's standard middleware, with no port opened.
//!
//! Tests marked `#[ignore]` need Postgres: set `AXA_TEST_DB_URL` to a role that may create
//! databases and run `cargo test -- --include-ignored`. Each gets a database of its own.

use std::time::Duration;

use axa::{Environment, config::Config, context::Db};
use axum::Extension;
use ips_service::{BODY_LIMIT, MIGRATOR, app_routes, auth::Caller, context, defaults, store};
use serde_json::{Value, json};
use sqlx::postgres::PgPoolOptions;

use crate::support::{TestDatabase, TestServer};

fn server(pool: Db) -> TestServer {
    let environment = Environment::Test;
    let config = Config::from_lookup(&environment, &defaults(), |_| None).expect("config");
    // The routes and Axa's middleware without the key check, which tests/auth.rs covers;
    // the handlers are told who is calling, as the check would tell them.
    let http = config.http.clone();
    let caller = Caller {
        key_id: "0".repeat(32),
    };
    let unchecked = app_routes()
        .into_router(context(environment, pool, config))
        .layer(Extension(caller));
    let router = axa::middleware::apply(unchecked, &http).expect("router");
    TestServer::new(router)
}

// S-API-1: the timeout distinguishes a safe read from a possible commit.
#[tokio::test]
async fn timed_out_writes_have_an_uncertain_outcome() {
    let mut settings = defaults();
    settings.request_timeout_seconds = Some(1);
    let config = Config::from_lookup(&Environment::Test, &settings, |_| None).expect("config");
    let slow = axum::Router::new().fallback(std::future::pending::<()>);
    let server = TestServer::new(axa::middleware::apply(slow, &config.http).expect("router"));
    let (read, store, delete) = tokio::join!(
        server.get("/fhir/Bundle").into_future(),
        server.post("/fhir/Bundle").into_future(),
        server.delete("/fhir/Bundle/id").into_future()
    );
    assert_eq!(read.status_code(), 408);
    assert_eq!(store.status_code(), 504);
    assert_eq!(delete.status_code(), 504);
}

/// A pool that never connects, for routes that answer before asking the database.
fn no_database() -> Db {
    PgPoolOptions::new()
        .acquire_timeout(Duration::from_millis(50))
        .connect_lazy("postgres://none:none@127.0.0.1:1/none")
        .expect("a well-formed address")
}

fn fixture(name: &str) -> Value {
    let path = format!("{}/tests/fixtures/{name}", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(path).expect("fixture")).expect("JSON")
}

const FIXTURES: &[&str] = &[
    "bundle-minimal.json",
    "bundle-ips-all-sections.json",
    "bundle-no-info-required-sections.json",
    "IPS-examples-Bundle-01.json",
    "IPS-examples-Bundle-with-immunization.json",
];

#[test]
fn route_census_matches_the_spec() {
    let mut mounted = app_routes().mounted();
    mounted.sort();
    // Exactly these: a route the spec does not list fails here as a missing one does.
    let mut expected: Vec<(String, String)> = [
        ("POST", "/fhir/Bundle"),
        ("GET", "/fhir/Bundle"),
        ("GET", "/fhir/Bundle/{id}"),
        ("DELETE", "/fhir/Bundle/{id}"),
        ("GET", "/_health/live"),
        ("GET", "/_health/ready"),
        ("GET", "/_health/startup"),
    ]
    .iter()
    .map(|&(method, path)| (method.to_owned(), path.to_owned()))
    .collect();
    expected.sort();
    assert_eq!(mounted, expected);
}

#[tokio::test]
async fn liveness_answers_without_a_database() {
    let server = server(no_database());
    assert_eq!(server.get("/_health/live").await.status_code(), 200);
}

#[tokio::test]
async fn a_non_ips_body_is_refused_with_a_pointer() {
    let server = server(no_database());
    let response = server
        .post("/fhir/Bundle")
        .json(&json!({ "resourceType": "Bundle", "type": "collection" }))
        .expect_failure()
        .await;
    assert_eq!(response.status_code(), 422);
    assert_eq!(response.header("content-type"), "application/problem+json");
    let problem: Value = response.json();
    assert_eq!(problem["code"], "not_a_document");
    assert_eq!(problem["errors"][0]["pointer"], "#/type");
}

// A syntactically valid probe reaches the first IPS check. No patient data or database needed.
#[tokio::test]
async fn json_input_matches_the_shared_reader_boundaries() {
    let cases: Value = serde_json::from_str(include_str!("../../../spec/fixtures/readers.json"))
        .expect("shared fixtures");
    let server = server(no_database());
    for case in cases["jsonChecks"].as_array().expect("JSON probes") {
        let body = case["text"].as_str().expect("probe text");
        let response = server
            .post("/fhir/Bundle")
            .bytes(body.to_owned().into())
            .content_type("application/fhir+json")
            .expect_failure()
            .await;
        let name = &case["name"];
        if case["accepted"] == true {
            assert_eq!(response.status_code(), 422, "{name}");
            assert_eq!(response.json::<Value>()["code"], "not_a_bundle", "{name}");
        } else {
            assert_eq!(response.status_code(), 400, "{name}");
        }
    }
}

#[tokio::test]
async fn a_body_that_is_not_json_is_refused() {
    let server = server(no_database());
    let response = server
        .post("/fhir/Bundle")
        .text("resourceType: Bundle")
        .expect_failure()
        .await;
    assert_eq!(response.status_code(), 415);
}

#[tokio::test]
async fn a_body_with_a_nul_character_is_refused() {
    let server = server(no_database());
    let response = server
        .post("/fhir/Bundle")
        .json(&json!({ "resourceType": "Bundle", "text": "bad\u{0000}null" }))
        .expect_failure()
        .await;
    assert_eq!(response.status_code(), 400);
    let problem: Value = response.json();
    assert_eq!(problem["code"], "invalid_json");
}

#[tokio::test]
async fn an_id_this_service_never_issues_is_not_found() {
    let server = server(no_database());
    for id in [
        "not-a-uuid",
        "00000000-0000-0000-0000-000000000000",
        "2b39610ea2d845489e5feaa9ecd0fc08",
        "urn:uuid:2b39610e-a2d8-4548-9e5f-eaa9ecd0fc08",
        "2b39610e-a2d8-4548-7e5f-eaa9ecd0fc08",
    ] {
        let path = format!("/fhir/Bundle/{id}");
        assert_eq!(server.get(&path).expect_failure().await.status_code(), 404);
        assert_eq!(
            server.delete(&path).expect_failure().await.status_code(),
            404
        );
    }
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn a_number_keeps_the_digits_it_was_sent_with() {
    // Viewer spec F-EXP-1: FHIR decimals are significant to their last digit.
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let server = server(db.pool.clone());
    let mut sent = fixture("bundle-minimal.json");
    sent.as_object_mut()
        .expect("an object")
        .insert("total".to_owned(), Value::Null);
    let sent_digits = "[1.2300,0.12345678901234567890,1.20e3,1e-21,1e+21]";
    let stored_digits = "[1.2300,0.12345678901234567890,1.20e+3,1e-21,1e+21]";
    let text = sent
        .to_string()
        .replace("\"total\":null", &format!("\"total\":{sent_digits}"));
    let created = server
        .post("/fhir/Bundle")
        .bytes(text.into_bytes().into())
        .content_type("application/fhir+json")
        .await;
    assert_eq!(created.status_code(), 201);
    let location = created
        .header("location")
        .to_str()
        .expect("ascii")
        .to_owned();
    for answer in [created.text(), server.get(&location).await.text()] {
        assert!(answer.contains(stored_digits), "{answer}");
    }
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn every_example_round_trips() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let server = server(db.pool.clone());
    for name in FIXTURES {
        let sent = fixture(name);
        let created = server
            .post("/fhir/Bundle")
            .bytes(serde_json::to_vec(&sent).expect("bytes").into())
            .content_type("application/fhir+json")
            .await;
        assert_eq!(created.status_code(), 201, "{name}");
        assert_eq!(created.header("content-type"), "application/fhir+json");
        assert_eq!(created.header("cache-control"), "no-store");
        let location = created
            .header("location")
            .to_str()
            .expect("ascii")
            .to_owned();
        let stored: Value = created.json();
        let id = stored["id"].as_str().expect("an id").to_owned();
        assert_eq!(location, format!("/fhir/Bundle/{id}"));

        // Apart from `id`, the document comes back exactly as it was sent.
        let mut expected = sent.clone();
        expected["id"] = json!(id);
        let read = server.get(&location).await;
        assert_eq!(read.status_code(), 200);
        assert_eq!(read.header("cache-control"), "no-store");
        assert_eq!(read.json::<Value>(), expected, "{name}");

        assert_eq!(server.delete(&location).await.status_code(), 204);
        assert_eq!(
            server.get(&location).expect_failure().await.status_code(),
            404
        );
        assert_eq!(
            server
                .delete(&location)
                .expect_failure()
                .await
                .status_code(),
            404
        );
    }
    db.close().await;
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn readiness_answers_once_migrated() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let server = server(db.pool.clone());
    assert_eq!(server.get("/_health/ready").await.status_code(), 200);
    db.close().await;
}

// S-HEALTH-1.
#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn readiness_and_startup_fail_while_a_migration_is_pending() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    axa::postgres_sqlx::revert(&db.pool, &MIGRATOR, 1)
        .await
        .expect("the newest migration reverts");
    let server = server(db.pool.clone());
    for path in ["/_health/ready", "/_health/startup"] {
        let response = server.get(path).expect_failure().await;
        assert_eq!(response.status_code(), 503, "{path}");
        assert!(
            response.text().contains("migrations"),
            "{path}: {}",
            response.text()
        );
    }
    db.close().await;
}

// S-API-7: the list query runs under its own limit, not only the request's timeout,
// which answers the caller but leaves the query running.
#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn the_list_query_runs_under_a_30_second_statement_limit() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let server = server(db.pool.clone());
    let created = server
        .post("/fhir/Bundle")
        .json(&fixture(FIXTURES[0]))
        .await;
    assert_eq!(created.status_code(), 201);
    // A view in the table's place that answers, as each title, the limit it is read under.
    for statement in [
        "ALTER TABLE ips_documents RENAME TO stored_documents",
        "CREATE VIEW ips_documents AS SELECT id, bundle, created_at, \
         jsonb_set(listing, '{entry,0,resource,title}', \
                   to_jsonb(current_setting('statement_timeout'))) AS listing \
         FROM stored_documents",
    ] {
        sqlx::query(statement)
            .execute(&db.pool)
            .await
            .expect(statement);
    }
    let page = server.get("/fhir/Bundle").await.json::<Value>();
    assert_eq!(
        page["entry"][0]["resource"]["entry"][0]["resource"]["title"],
        "30s"
    );
    db.close().await;
}

#[tokio::test]
async fn a_list_refuses_a_count_or_cursor_it_does_not_understand() {
    let server = server(no_database());
    for (query, code, parameter) in [
        ("_count=0", "invalid_count", "_count"),
        ("_count=101", "invalid_count", "_count"),
        ("_count=ten", "invalid_count", "_count"),
        ("_cursor=abc", "invalid_cursor", "_cursor"),
        (
            "_cursor=_2b39610e-a2d8-4548-9e5f-eaa9ecd0fc08",
            "invalid_cursor",
            "_cursor",
        ),
        ("_cursor=12_not-a-uuid", "invalid_cursor", "_cursor"),
        (
            "_cursor=99999999999999999999_2b39610e-a2d8-4548-9e5f-eaa9ecd0fc08",
            "invalid_cursor",
            "_cursor",
        ),
    ] {
        let response = server
            .get(&format!("/fhir/Bundle?{query}"))
            .expect_failure()
            .await;
        assert_eq!(response.status_code(), 400, "{query}");
        let problem: Value = response.json();
        assert_eq!(problem["code"], code, "{query}");
        assert_eq!(problem["errors"][0]["parameter"], parameter, "{query}");
    }
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn a_list_pages_newest_first_and_shows_only_what_a_list_needs() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let server = server(db.pool.clone());
    let empty = server.get("/fhir/Bundle").await;
    assert_eq!(empty.status_code(), 200);
    assert_eq!(empty.header("cache-control"), "no-store");
    assert_eq!(empty.json::<Value>()["entry"], json!([]));

    let mut ids = Vec::new();
    let mut sent = Vec::new();
    for name in FIXTURES.iter().take(3) {
        let bundle = fixture(name);
        let created = server.post("/fhir/Bundle").json(&bundle).await;
        ids.push(
            created.json::<Value>()["id"]
                .as_str()
                .expect("id")
                .to_owned(),
        );
        sent.push(bundle);
    }
    ids.reverse(); // newest first
    sent.reverse();

    let first = server.get("/fhir/Bundle?_count=2").await.json::<Value>();
    assert_eq!(first["resourceType"], "Bundle");
    assert_eq!(first["type"], "searchset");
    let listed = |page: &Value| -> Vec<String> {
        page["entry"]
            .as_array()
            .expect("entries")
            .iter()
            .map(|entry| entry["resource"]["id"].as_str().expect("id").to_owned())
            .collect()
    };
    assert_eq!(listed(&first), ids[..2]);
    assert_eq!(
        first["entry"][0]["fullUrl"],
        format!("/fhir/Bundle/{}", ids[0])
    );
    // Each entry is its document subsetted to what a list shows (S-API-7).
    let entries = first["entry"].as_array().expect("entries");
    for (entry, bundle) in entries.iter().zip(&sent) {
        assert_is_a_listing_of(entry, bundle);
    }
    let next = first["link"]
        .as_array()
        .expect("links")
        .iter()
        .find(|link| link["relation"] == "next")
        .expect("a next link")["url"]
        .as_str()
        .expect("url")
        .to_owned();

    let second = server.get(&next).await.json::<Value>();
    assert_eq!(second["link"][0]["relation"], "self");
    assert_eq!(
        second["link"][0]["url"], next,
        "a page's self link is the URL that asked for it"
    );
    assert_eq!(listed(&second), ids[2..]);
    assert!(
        second["link"]
            .as_array()
            .expect("links")
            .iter()
            .all(|link| link["relation"] != "next")
    );

    // The cursor survives the deletion of the document the page ended on.
    let gone = server.delete(&format!("/fhir/Bundle/{}", ids[1])).await;
    assert_eq!(gone.status_code(), 204);
    assert_eq!(listed(&server.get(&next).await.json::<Value>()), ids[2..]);

    // Each listed document is logged as a read.
    let reads: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM ips_access_log WHERE action = 'read' AND status = 200",
    )
    .fetch_one(&db.pool)
    .await
    .expect("count");
    assert_eq!(reads, 2 + 1 + 1);
    db.close().await;
}

/// `entry` is a list entry of `bundle`: the Composition's title, date and subject, and the
/// subject's name, tagged as a subset, and nothing else (S-API-7).
fn assert_is_a_listing_of(entry: &Value, bundle: &Value) {
    let listed = &entry["resource"];
    assert_eq!(listed["meta"]["tag"][0]["code"], "SUBSETTED");
    let composition = &listed["entry"][0]["resource"];
    let original = &bundle["entry"][0]["resource"];
    assert_eq!(composition["resourceType"], "Composition");
    assert_eq!(composition["title"], original["title"]);
    assert_eq!(composition["date"], original["date"]);
    assert_eq!(
        composition["subject"],
        json!({ "reference": original["subject"]["reference"] })
    );
    let subject = &listed["entry"][1]["resource"];
    assert_eq!(subject["resourceType"], "Patient");
    let keys: Vec<&str> = subject
        .as_object()
        .expect("object")
        .keys()
        .map(String::as_str)
        .collect();
    assert!(
        keys.iter()
            .all(|key| ["resourceType", "id", "name", "meta"].contains(key)),
        "{keys:?}"
    );
    assert!(listed["entry"].as_array().expect("entries").len() <= 2);
    assert!(!entry.to_string().contains("\"section\""), "no sections");
}

/// A document whose Composition, under a URN, refers to `reference`, with a Patient entry
/// for each of `patients`: (server base, family name, version).
fn with_patients(reference: &str, patients: &[(&str, &str, &str)]) -> Value {
    let mut entries = vec![json!({
        "fullUrl": "urn:uuid:2b39610e-a2d8-4548-9e5f-eaa9ecd0fc08",
        "resource": {
            "resourceType": "Composition",
            "type": { "coding": [{ "system": "http://loinc.org", "code": "60591-5" }] },
            "subject": { "reference": reference }
        }
    })];
    entries.extend(patients.iter().map(|(base, family, version)| {
        json!({
            "fullUrl": format!("{base}/Patient/7"),
            "resource": {
                "resourceType": "Patient",
                "id": "7",
                "meta": { "versionId": version },
                "name": [{ "family": family }]
            }
        })
    }));
    json!({ "resourceType": "Bundle", "type": "document", "entry": entries })
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn list_field_limits_count_bytes_and_leave_the_document_intact() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let server = server(db.pool.clone());
    // PostgreSQL measures the rendered jsonb array, including the space after each colon.
    let at_limit = "é".repeat(4088);
    assert_eq!(at_limit.len() + r#"[{"family": ""}]"#.len(), 8192);
    for extra in ["", "x"] {
        let family = format!("{at_limit}{extra}");
        let version = "v".repeat(64) + extra;
        let mut sent = with_patients("Patient/7", &[("https://a.example", &family, &version)]);
        sent["entry"][0]["resource"]["title"] = json!("é".repeat(2048) + extra);
        sent["entry"][0]["resource"]["date"] = json!("d".repeat(64) + extra);
        let created = server
            .post("/fhir/Bundle")
            .json(&sent)
            .await
            .json::<Value>();
        let id = created["id"].as_str().expect("created id");
        let page = server.get("/fhir/Bundle?_count=1").await.json::<Value>();
        let listed = &page["entry"][0]["resource"];
        assert_eq!(listed["id"], id);
        let entries = &listed["entry"];
        assert_eq!(entries[1]["resource"]["id"], "7");
        for (index, field) in [(0, "title"), (0, "date"), (1, "name"), (1, "meta")] {
            let projected = entries[index]["resource"].get(field);
            if extra.is_empty() {
                assert_eq!(projected, Some(&sent["entry"][index]["resource"][field]));
            } else {
                assert!(projected.is_none(), "{field}");
            }
        }
        let path = format!("/fhir/Bundle/{}", id.to_ascii_uppercase());
        let full = server.get(&path).await.json::<Value>();
        assert_eq!(full["entry"], sent["entry"]);
        assert_eq!(server.delete(&path).await.status_code(), 204);
    }
    db.close().await;
}

/// `prefix` and `suffix` around as much filling as makes `bytes` UTF-8 bytes in all.
fn sized(prefix: &str, suffix: &str, bytes: usize) -> String {
    let room = bytes
        .checked_sub(prefix.len())
        .and_then(|room| room.checked_sub(suffix.len()))
        .expect("room for the filling");
    let filling: String = std::iter::repeat_n('é', room)
        .scan(0_usize, |used, letter| {
            *used = used.checked_add(letter.len_utf8())?;
            (*used <= room).then_some(letter)
        })
        .collect();
    let odd = if filling.len() == room { "" } else { "x" };
    let text = format!("{prefix}{filling}{odd}{suffix}");
    assert_eq!(text.len(), bytes);
    text
}

/// A document whose Composition refers to `reference`, with one Patient, "Alpha".
fn with_subject(reference: &str, full_url: &Value, id: &Value) -> Value {
    let mut bundle = with_patients(reference, &[("https://a.example", "Alpha", "1")]);
    bundle["entry"][1]["fullUrl"] = full_url.clone();
    bundle["entry"][1]["resource"]["id"] = id.clone();
    bundle
}

/// Store `sent`, answer what the list shows of it and its size, and delete it again,
/// having read it back whole.
async fn listed_once(server: &TestServer, sent: &Value) -> (Value, usize) {
    let created = server.post("/fhir/Bundle").json(sent).await;
    assert_eq!(created.status_code(), 201);
    let id = created.json::<Value>()["id"]
        .as_str()
        .expect("created id")
        .to_owned();
    let page = server.get("/fhir/Bundle?_count=1").await;
    let entries = page.json::<Value>()["entry"][0]["resource"]["entry"].take();
    let path = format!("/fhir/Bundle/{id}");
    assert_eq!(
        server.get(&path).await.json::<Value>()["entry"],
        sent["entry"]
    );
    assert_eq!(server.delete(&path).await.status_code(), 204);
    (entries, page.text().len())
}

// S-API-7: what finds the patient is limited in bytes as what names them is.
#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn list_reference_url_and_id_limits_count_bytes() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let server = server(db.pool.clone());
    for over in [0_usize, 1] {
        let fits = over == 0;
        let long = 4096_usize.checked_add(over).expect("small");

        // The subject reference: with none listed, there is no patient to list either.
        let reference = sized("urn:x:", "", long);
        let sent = with_subject(&reference, &json!(reference), &json!("p"));
        let (entries, _) = listed_once(&server, &sent).await;
        assert_eq!(
            entries[0]["resource"]["subject"]["reference"].as_str(),
            fits.then_some(reference.as_str())
        );
        assert_eq!(entries[0]["resource"].get("subject").is_some(), fits);
        assert_eq!(
            entries.as_array().expect("entries").len(),
            if fits { 2 } else { 1 }
        );

        // The Patient's `fullUrl`, here found by its id.
        let full_url = sized("https://a.example/", "/Patient/p", long);
        let sent = with_subject("Patient/p", &json!(full_url), &json!("p"));
        let (entries, _) = listed_once(&server, &sent).await;
        assert_eq!(
            entries[1]["fullUrl"].as_str(),
            fits.then_some(full_url.as_str())
        );
        assert_eq!(entries[1]["resource"]["name"][0]["family"], "Alpha");

        // The Patient's id, here found by its `fullUrl`.
        let patient_id = "i".repeat(64_usize.checked_add(over).expect("small"));
        let sent = with_subject("urn:x:1", &json!("urn:x:1"), &json!(patient_id));
        let (entries, _) = listed_once(&server, &sent).await;
        assert_eq!(
            entries[1]["resource"]["id"].as_str(),
            fits.then_some(patient_id.as_str())
        );
        assert_eq!(entries[1]["resource"]["name"][0]["family"], "Alpha");
    }

    // Megabytes stay in the document, not in the list; nor does an id or URL that is no string.
    let huge = sized("urn:x:", "", 1_000_000);
    let many = json!([huge]);
    for sent in [
        with_subject(&huge, &json!(huge), &json!(huge)),
        with_subject("urn:x:1", &json!("urn:x:1"), &many),
        with_subject("Patient/p", &many, &json!("p")),
    ] {
        let (_, size) = listed_once(&server, &sent).await;
        assert!(size < 2_000, "{size}");
    }
    db.close().await;
}

/// A Patient entry: (server base, family name, version).
type Entry = (&'static str, &'static str, &'static str);

/// A subject reference, the Patient entries, and who the list must name, if anyone.
type Case = (
    &'static str,
    [Entry; 2],
    Option<(&'static str, &'static str)>,
);

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn a_number_postgres_cannot_index_is_still_stored_and_listed() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let server = server(db.pool.clone());
    let sent = with_patients("Patient/7", &[("https://a.example/fhir", "Alpha", "1")])
        .to_string()
        .replace(
            "\"family\":\"Alpha\"",
            "\"family\":\"Alpha\",\"extension\":[{\"valueDecimal\":1e+999999}]",
        );
    assert!(sent.contains("1e+999999"));
    let created = server
        .post("/fhir/Bundle")
        .bytes(sent.into_bytes().into())
        .content_type("application/fhir+json")
        .await;
    assert_eq!(created.status_code(), 201);
    let location = created.header("location");
    let location = location.to_str().expect("ascii");
    assert!(server.get(location).await.text().contains("1e+999999"));
    let page = server.get("/fhir/Bundle").await.json::<Value>();
    let subject = &page["entry"][0]["resource"]["entry"][1]["resource"];
    assert_eq!(subject["name"][0]["family"], "Alpha");
    db.close().await;
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn a_document_its_id_makes_too_large_is_refused() {
    // Its readers stop at the same 10 MiB, so it could be stored but never opened.
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let server = server(db.pool.clone());
    let mut sent = with_patients("Patient/7", &[]);
    sent["note"] = json!("");
    let room = BODY_LIMIT - sent.to_string().len();
    for (padding, status) in [(room, 413_u16), (room - 100, 201)] {
        sent["note"] = json!("x".repeat(padding));
        assert!(sent.to_string().len() <= BODY_LIMIT);
        let answer = server.post("/fhir/Bundle").json(&sent).await;
        assert_eq!(answer.status_code(), status);
        if status == 413 {
            assert_eq!(answer.json::<Value>()["code"], "payload_too_large");
        }
    }
    db.close().await;
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn a_list_names_a_patient_only_when_one_entry_is_meant() {
    // S-API-7: neither entry order nor a version may change who is named.
    let a = ("https://a.example/fhir", "Alpha", "1");
    let b = ("https://b.example/fhir", "Beta", "1");
    let v1 = ("https://a.example/fhir", "Before", "1");
    let v2 = ("https://a.example/fhir", "After", "2");
    let cases: [Case; 6] = [
        ("Patient/7", [a, b], None),
        ("Patient/7", [b, a], None),
        (
            "https://b.example/fhir/Patient/7",
            [a, b],
            Some(("Beta", "1")),
        ),
        ("Patient/7/_history/2", [v1, v2], Some(("After", "2"))),
        ("Patient/7/_history/2", [v2, v1], Some(("After", "2"))),
        ("Patient/7/_history/9", [v1, v2], None),
    ];
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let server = server(db.pool.clone());
    for (reference, patients, expected) in cases {
        let created = server
            .post("/fhir/Bundle")
            .json(&with_patients(reference, &patients))
            .await;
        assert_eq!(created.status_code(), 201);
        let page = server.get("/fhir/Bundle?_count=1").await.json::<Value>();
        let subject = &page["entry"][0]["resource"]["entry"][1]["resource"];
        let named = subject["name"][0]["family"]
            .as_str()
            .zip(subject["meta"]["versionId"].as_str());
        assert_eq!(named, expected, "{reference} {patients:?}");
    }
    db.close().await;
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn a_list_stays_quick_for_a_document_of_many_entries() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let mut bundle = fixture(FIXTURES[0]);
    let entries = bundle["entry"].as_array_mut().expect("entries");
    for number in 0..6000_u32 {
        entries.push(json!({
            "fullUrl": format!("urn:uuid:00000000-0000-4000-8000-{number:012}"),
            "resource": { "resourceType": "Observation", "id": format!("o{number}") },
        }));
    }
    let id = uuid::Uuid::new_v4();
    bundle["id"] = json!(id.to_string());
    let mut connection = db.pool.acquire().await.expect("connection");
    store::insert(&mut connection, id, &bundle)
        .await
        .expect("insert");
    let started = std::time::Instant::now();
    let listed = store::list(&db.pool, 20, None).await.expect("list");
    // Comparing every entry with every other took over ten times as long.
    assert!(
        started.elapsed().as_millis() < 1500,
        "{:?}",
        started.elapsed()
    );
    assert!(listed[0].subject.is_some());

    let mut transaction = db.pool.begin().await.expect("begin");
    store::limit_statements(&mut transaction, std::time::Duration::from_millis(50))
        .await
        .expect("limit");
    let slow = sqlx::query("SELECT pg_sleep(5)")
        .execute(&mut *transaction)
        .await;
    assert!(slow.is_err(), "a query past its limit is stopped");
    drop(transaction);
    drop(connection);
    db.close().await;
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn a_list_agrees_with_the_shared_reader_fixtures() {
    // spec/fixtures, at the repository root: the cases every reader must agree on.
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../spec/fixtures/readers.json");
    let file: Value =
        serde_json::from_str(&std::fs::read_to_string(path).expect("fixtures")).expect("JSON");
    let cases = file["cases"].as_array().expect("cases");
    assert!(cases.len() >= 14, "the shared cases were read");
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let server = server(db.pool.clone());
    for case in cases {
        let name = &case["name"];
        let created = server.post("/fhir/Bundle").json(&case["bundle"]).await;
        assert_eq!(created.status_code(), 201, "{name}");
        let page = server.get("/fhir/Bundle?_count=1").await.json::<Value>();
        let listed = page["entry"][0]["resource"]["entry"]
            .as_array()
            .and_then(|entries| entries.get(1))
            .map_or(
                &Value::Null,
                |entry| &entry["resource"]["name"][0]["family"],
            );
        assert_eq!(listed, &case["listed"], "{name}");
    }
    db.close().await;
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn the_table_holds_only_a_document_bundle_with_an_entry_array() {
    // Spec §3: a writer that bypasses the API is held to it too.
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let id = "2b39610e-a2d8-4548-9e5f-eaa9ecd0fc08";
    let bundle = |entry: Option<Value>| {
        let mut bundle = json!({ "resourceType": "Bundle", "type": "document", "id": id });
        if let (Some(entry), Some(object)) = (entry, bundle.as_object_mut()) {
            object.insert("entry".to_owned(), entry);
        }
        bundle
    };
    for (entry, listing, accepted) in [
        (None, Some(json!([])), false),
        (Some(Value::Null), Some(json!([])), false),
        (Some(json!({})), Some(json!([])), false),
        (Some(json!([])), Some(json!({})), false),
        (Some(json!([])), Some(json!([])), true),
    ] {
        let inserted = sqlx::query(
            "INSERT INTO ips_documents (id, bundle, listing) VALUES ($1::uuid, $2, $3)",
        )
        .bind(id)
        .bind(sqlx::types::Json(bundle(entry.clone())))
        .bind(sqlx::types::Json(bundle(listing.clone())))
        .execute(&db.pool)
        .await;
        assert_eq!(
            inserted.is_ok(),
            accepted,
            "{entry:?} / {listing:?}: {inserted:?}"
        );
    }
    db.close().await;
}
