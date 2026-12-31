//! The built binary, run as a person or an image would run it (`src/main.rs`): the
//! commands that touch no database, the refusals before any connection, and, with
//! Postgres, `db` and `start` with `health`.
//!
//! Tests marked `#[ignore]` need Postgres, as in `tests/main/api.rs`.

use std::{
    io::{BufRead, BufReader, Read, Write},
    net::{SocketAddr, TcpListener, TcpStream, ToSocketAddrs},
    process::{Child, Command, Output, Stdio},
    time::{Duration, Instant},
};

use ips_service::MIGRATOR;
use sqlx::{ConnectOptions, postgres::PgConnectOptions};

use crate::support::TestDatabase;

const BIN: &str = env!("CARGO_BIN_EXE_international-patient-summary-service-with-axum");

fn run(args: &[&str], env: &[(&str, &str)]) -> Output {
    Command::new(BIN)
        .args(args)
        // Nothing from the developer's shell decides what these tests see.
        .env_remove("BINDING")
        .envs(env.iter().copied())
        .output()
        .expect("the binary runs")
}

fn stdout(output: &Output) -> String {
    String::from_utf8_lossy(&output.stdout).into_owned()
}

fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}

#[test]
fn check_prints_the_settings_without_secrets_and_touches_nothing() {
    let output = run(
        &["check"],
        &[("DB_URL", "postgres://role:hunter2@localhost:1/none")],
    );
    assert!(output.status.success());
    let text = stdout(&output);
    assert!(text.contains("PORT="));
    assert!(!text.contains("hunter2"), "secrets are redacted");
}

#[test]
fn the_tasks_are_listed_without_a_database_and_there_is_no_worker() {
    let task = run(&["task"], &[]);
    assert!(task.status.success(), "{}", stderr(&task));
    assert!(stdout(&task).contains("key-new"));
    assert!(stdout(&task).contains("key-revoke"));

    let unknown = run(&["task", "key-list"], &[]);
    assert!(!unknown.status.success());
    assert!(stderr(&unknown).contains("no task named"));

    let worker = run(&["start", "--worker"], &[]);
    assert!(!worker.status.success());
    assert!(stderr(&worker).contains("no job worker"));
}

#[test]
fn the_service_refuses_to_listen_beyond_this_computer() {
    // The refusal comes before any connection, from `start` and from `check`.
    let db = ("DB_URL", "postgres://role:secret@localhost:1/none");
    for args in [
        &["start"][..],
        &["check"],
        &["--environment", "production", "check"],
    ] {
        let output = run(args, &[db, ("BINDING", "0.0.0.0")]);
        assert!(!output.status.success(), "{args:?}");
        assert!(
            stderr(&output).contains("only on this computer"),
            "{args:?}"
        );
    }
    let flag = run(&["start", "--binding", "192.168.1.10"], &[db]);
    assert!(!flag.status.success());
    assert!(stderr(&flag).contains("only on this computer"));
    // With no BINDING at all, production too stays on this computer.
    let unset = run(&["--environment", "production", "check"], &[db]);
    assert!(unset.status.success(), "{}", stderr(&unset));
    assert!(
        stdout(&unset)
            .lines()
            .any(|line| line == "BINDING=localhost")
    );
    assert!(!stdout(&unset).contains("secret"));
    let explicit = run(&["check"], &[db, ("BINDING", "127.0.0.1")]);
    assert!(
        stdout(&explicit)
            .lines()
            .any(|line| line == "BINDING=127.0.0.1")
    );
}

#[test]
fn health_fails_when_no_server_is_listening() {
    let output = run(&["health", "--port", "1"], &[]);
    assert!(!output.status.success());
}

/// S-SAFE-1, S-HEALTH-1: `health` asks where `start` listens. With no `BINDING` that is
/// `localhost`, in production too, where Axa alone would ask `127.0.0.1`.
#[test]
fn health_asks_where_start_listens_in_production_too() {
    // `localhost` may be `::1` as well as `127.0.0.1`: the listener takes the one that
    // tells them apart, where this machine has it.
    let addresses: Vec<SocketAddr> = ("localhost", 0)
        .to_socket_addrs()
        .expect("localhost resolves")
        .collect();
    let address = addresses
        .iter()
        .find(|address| address.is_ipv6())
        .or_else(|| addresses.first())
        .expect("an address for localhost");
    let listener = TcpListener::bind(address).expect("a free port");
    let port = listener.local_addr().expect("an address").port();
    std::thread::spawn(move || {
        for mut stream in listener.incoming().map_while(Result::ok) {
            let mut request = [0_u8; 1024];
            let _ = stream.read(&mut request);
            let _ = stream
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        }
    });
    let output = run(
        &[
            "--environment",
            "production",
            "health",
            "--ready",
            "--port",
            &port.to_string(),
        ],
        &[("DB_URL", "postgres://role:secret@localhost:1/none")],
    );
    assert!(output.status.success(), "{}", stderr(&output));
}

/// S-WEB-1: any origin would let any web page read and write, so it is refused.
#[test]
fn a_wildcard_cors_origin_is_refused_at_boot() {
    let db = ("DB_URL", "postgres://role:secret@localhost:1/none");
    for origins in ["*", "http://localhost:5173, *"] {
        for args in [
            &["start"][..],
            &["check"],
            &["--environment", "development", "check"],
            &["db", "status"],
        ] {
            let output = run(args, &[db, ("CORS_ALLOWED_ORIGINS", origins)]);
            assert!(!output.status.success(), "{args:?} {origins}");
            assert!(
                stderr(&output).contains("CORS_ALLOWED_ORIGINS"),
                "{args:?} {origins}: {}",
                stderr(&output)
            );
        }
    }
    let listed = run(
        &["check"],
        &[db, ("CORS_ALLOWED_ORIGINS", "http://localhost:5173")],
    );
    assert!(listed.status.success(), "{}", stderr(&listed));
}

/// Spec §7.1: a setting that is set and cannot be read stops the service, in every
/// environment, rather than reading as its default.
#[test]
fn a_malformed_setting_is_refused_and_never_replaced_by_its_default() {
    let db = ("DB_URL", "postgres://role:secret@localhost:1/none");
    for setting in [
        ("PORT", "twelve"),
        ("REQUEST_TIMEOUT_SECONDS", "soon"),
        ("HTTP_REQUEST_BODY_LIMIT_BYTE_COUNT", "10MB"),
        ("MAX_CONNECTIONS", "0"),
        ("DB_AUTO_MIGRATE", "flase"),
    ] {
        for args in [&["start"][..], &["check"], &["db", "status"]] {
            let output = run(args, &[db, ("APP_ENV", "development"), setting]);
            assert!(!output.status.success(), "{args:?} {setting:?}");
            assert!(
                stderr(&output).contains("error: invalid settings")
                    && stderr(&output).contains(setting.0),
                "{args:?} {setting:?}: {}",
                stderr(&output)
            );
        }
    }
}

/// A name Axa no longer reads is not a value that cannot be read: `DATABASE_URL` is often
/// set for other tools, so outside production it stays the warning it was.
#[test]
fn a_name_another_tool_sets_warns_and_does_not_stop_development() {
    let output = run(
        &["check"],
        &[
            ("APP_ENV", "development"),
            ("DB_URL", "postgres://role:secret@localhost:1/none"),
            ("DATABASE_URL", "postgres://other:secret@localhost:1/other"),
        ],
    );
    assert!(output.status.success(), "{}", stderr(&output));
    assert!(stdout(&output).contains("warning: DATABASE_URL"));
    assert!(!stdout(&output).contains("secret"));
}

/// S-AUTH-2: a task takes no arguments, so `key-new scope:readonly` must not make a key
/// that does everything.
#[test]
fn a_task_with_an_argument_is_refused() {
    let db = ("DB_URL", "postgres://role:secret@localhost:1/none");
    for args in [
        &["task", "key-new", "scope:readonly"][..],
        &["task", "key-new", "readonly"],
        &["task", "key-revoke", "id:1"],
    ] {
        let output = run(args, &[db]);
        assert!(!output.status.success(), "{args:?}");
        assert!(
            stderr(&output).contains("takes no arguments"),
            "{args:?}: {}",
            stderr(&output)
        );
        assert!(stdout(&output).is_empty(), "{args:?} printed a key");
    }
}

/// The test database's address: `AXA_TEST_DB_URL` with this database's name.
fn url_of(db: &TestDatabase) -> String {
    let base = std::env::var("AXA_TEST_DB_URL").expect("AXA_TEST_DB_URL");
    database_url(&base, db.name())
}

// A socket path can contain slashes in the query. A dbname parameter
// overrides the path in sqlx, so remove it before running destructive tests.
fn database_url(base: &str, name: &str) -> String {
    let mut url = base.parse().expect("a test database URL");
    PgConnectOptions::from_url(&url).expect("Postgres connection options");
    url.set_path(name);
    if url.query_pairs().any(|(key, _)| key == "dbname") {
        let options: Vec<_> = url
            .query_pairs()
            .into_owned()
            .filter(|(key, _)| key != "dbname")
            .collect();
        url.set_query(None);
        if !options.is_empty() {
            url.query_pairs_mut().extend_pairs(options);
        }
    }
    let target = url
        .as_str()
        .parse::<PgConnectOptions>()
        .expect("test database options");
    assert!(
        target.get_database() == Some(name),
        "expected the isolated test database"
    );
    url.into()
}

#[test]
fn binary_database_url_preserves_the_server_and_overrides_the_database() {
    let name = "ips_test_example";
    for base in [
        "postgres://localhost/postgres?host=/tmp/ips/socket&port=5433",
        "postgres://localhost/old?dbname=old&host=%2Ftmp%2Fips%2Fsocket&port=5433&dbname=other",
    ] {
        let target: PgConnectOptions = database_url(base, name).parse().expect("test URL");
        assert_eq!(target.get_database(), Some(name));
        assert_eq!(
            target.get_socket().expect("socket").to_str(),
            Some("/tmp/ips/socket")
        );
        assert_eq!(target.get_port(), 5433);
    }
    for base in [
        "postgres://localhost",
        "postgres://localhost/postgres?dbname=old",
    ] {
        assert_eq!(
            database_url(base, name),
            "postgres://localhost/ips_test_example"
        );
    }
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn db_commands_migrate_report_and_truncate() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let url = url_of(&db);
    let env = [
        ("DB_URL", url.as_str()),
        ("APP_ENV", "test"),
        ("AXA_DESTROY_DATA", "true"),
    ];
    for command in [&["migrate"][..], &["status"], &["truncate"], &["down", "1"]] {
        let args = [&["db"][..], command].concat();
        let output = run(&args, &env);
        assert!(
            output.status.success(),
            "db {command:?}: {}",
            stderr(&output)
        );
    }
    assert!(stdout(&run(&["db", "status"], &env)).contains("pending"));
    let reset = run(&["db", "reset"], &env);
    assert!(reset.status.success(), "db reset: {}", stderr(&reset));
    assert!(stdout(&run(&["db", "status"], &env)).contains("applied"));
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn key_new_prints_only_the_key_and_stores_no_secret() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let url = url_of(&db);
    let env = [("DB_URL", url.as_str()), ("APP_ENV", "test")];
    let made = run(&["task", "key-new"], &env);
    assert!(made.status.success(), "{}", stderr(&made));
    let key = stdout(&made).trim().to_owned();
    assert!(
        key.starts_with("ips_") && !key.contains(char::is_whitespace),
        "{key:?}"
    );
    let stored: String = sqlx::query_scalar("SELECT hash FROM ips_access_key")
        .fetch_one(&db.pool)
        .await
        .expect("a stored hash");
    assert!(!key.contains(&stored));
    assert!(run(&["task", "key-revoke"], &env).status.success());
    let rows: i64 = sqlx::query_scalar("SELECT count(*) FROM ips_access_key")
        .fetch_one(&db.pool)
        .await
        .expect("a count");
    assert_eq!(rows, 0);
    db.close().await;
}

struct Server(Child);

impl Drop for Server {
    fn drop(&mut self) {
        #[cfg(unix)]
        {
            let pid = self.0.id().to_string();
            let _ = Command::new("kill").args(["-TERM", &pid]).status();
            let started = Instant::now();
            while started.elapsed() < Duration::from_secs(5) {
                if matches!(self.0.try_wait(), Ok(Some(_))) {
                    return;
                }
                std::thread::sleep(Duration::from_millis(25));
            }
        }
        self.0.kill().ok();
        self.0.wait().ok();
    }
}

/// As `deployment.md` runs it: production, `BINDING` unset, then `health --ready`.
#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn start_and_health_agree_in_production_with_no_binding() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let url = url_of(&db);
    let port = std::net::TcpListener::bind("127.0.0.1:0")
        .and_then(|listener| listener.local_addr())
        .expect("a free port")
        .port()
        .to_string();
    let env = [
        ("DB_URL", url.as_str()),
        ("APP_ENV", "production"),
        ("LOG_ENABLE", "false"),
        ("PORT", port.as_str()),
    ];
    let child = Command::new(BIN)
        .arg("start")
        .env_remove("BINDING")
        .envs(env)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("the server starts");
    let server = Server(child);
    let deadline = Instant::now() + Duration::from_secs(60);
    loop {
        let ready = run(&["health", "--ready"], &env);
        if ready.status.success() {
            break;
        }
        assert!(
            Instant::now() < deadline,
            "never became ready: {}",
            stderr(&ready)
        );
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    drop(server);
    db.close().await;
}

#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn start_serves_and_health_answers_live_and_ready() {
    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let url = url_of(&db);
    let port = std::net::TcpListener::bind("127.0.0.1:0")
        .and_then(|listener| listener.local_addr())
        .expect("a free port")
        .port()
        .to_string();
    let env = [
        ("DB_URL", url.as_str()),
        ("APP_ENV", "test"),
        ("LOG_ENABLE", "true"),
        ("LOG_LEVEL", "warn"),
        ("LOG_FILTER", "ips_service=warn"),
        ("DB_AUTO_MIGRATE", "true"),
        ("PORT", port.as_str()),
        ("BINDING", "127.0.0.1"),
    ];
    for auto_migrate in ["true", "false"] {
        let mut run_env = env;
        run_env[5] = ("DB_AUTO_MIGRATE", auto_migrate);
        let child = Command::new(BIN)
            .arg("start")
            .envs(run_env)
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .expect("the server starts");
        let mut server = Server(child);
        // Wait for the first log line: the server is up when it has said so.
        let lines = BufReader::new(server.0.stdout.take().expect("piped stdout"));
        std::thread::spawn(move || lines.lines().for_each(drop));
        let deadline = Instant::now() + Duration::from_secs(60);
        loop {
            let live = run(&["health", "--port", &port], &run_env);
            if live.status.success() {
                break;
            }
            assert!(
                Instant::now() < deadline,
                "never became live: {}",
                stderr(&live)
            );
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
        let ready = run(&["health", "--ready", "--port", &port], &run_env);
        assert!(ready.status.success(), "{}", stderr(&ready));
    }
}

/// One HTTP/1.1 exchange with the server, returning its status and whole response.
fn exchange(
    port: &str,
    key: &str,
    method: &str,
    path: &str,
    content_type: &str,
    body: &str,
) -> (u16, String) {
    let mut stream = TcpStream::connect(format!("127.0.0.1:{port}")).expect("connects");
    let length = body.len();
    write!(
        stream,
        "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {key}\r\nContent-Type: {content_type}\r\n\
         Content-Length: {length}\r\nConnection: close\r\n\r\n{body}"
    )
    .expect("sends");
    let mut response = String::new();
    stream.read_to_string(&mut response).expect("answers");
    let status = response
        .split_whitespace()
        .nth(1)
        .and_then(|code| code.parse().ok())
        .expect("a status line");
    (status, response)
}

/// A line-by-line copy of one of the server's streams, so it never blocks on a full pipe.
fn collect(stream: impl Read + Send + 'static) -> std::thread::JoinHandle<String> {
    std::thread::spawn(move || {
        BufReader::new(stream)
            .lines()
            .map_while(std::result::Result::ok)
            .fold(String::new(), |all, line| all + &line + "\n")
    })
}

/// `bundle-minimal` with the patient's family name, given name, identifier and
/// narrative replaced by `markers`.
fn marked_document([family, given, identifier, narrative]: [&str; 4]) -> String {
    let path = format!(
        "{}/tests/fixtures/bundle-minimal.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let mut bundle: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(path).expect("fixture")).expect("JSON");
    let patient = bundle["entry"]
        .as_array_mut()
        .expect("entries")
        .iter_mut()
        .map(|entry| &mut entry["resource"])
        .find(|resource| resource["resourceType"] == "Patient")
        .expect("a patient");
    patient["name"] = serde_json::json!([{ "family": family, "given": [given] }]);
    patient["identifier"] = serde_json::json!([{ "value": identifier }]);
    patient["text"] = serde_json::json!({ "status": "generated", "div": narrative });
    bundle.to_string()
}

/// S-SAFE-2: at the most verbose level, nothing a client sends as document content
/// reaches the logs, whether the request succeeds, is refused, or fails in the database.
#[tokio::test]
#[ignore = "needs AXA_TEST_DB_URL"]
async fn the_logs_carry_no_document_content() {
    // Fictional values that could only come from the request bodies.
    const FAMILY: &str = "Zzfamilymarker";
    const GIVEN: &str = "Zzgivenmarker";
    const IDENTIFIER: &str = "ZZ-IDENTIFIER-MARKER-1";
    const NARRATIVE: &str = "Zznarrativemarker";

    let db = TestDatabase::new(&MIGRATOR).await.expect("test database");
    let url = url_of(&db);
    let port = std::net::TcpListener::bind("127.0.0.1:0")
        .and_then(|listener| listener.local_addr())
        .expect("a free port")
        .port()
        .to_string();
    let env = [
        ("DB_URL", url.as_str()),
        ("APP_ENV", "test"),
        ("LOG_ENABLE", "true"),
        ("RUST_LOG", "trace"),
        ("PORT", port.as_str()),
        ("BINDING", "127.0.0.1"),
    ];
    let mut child = Command::new(BIN)
        .arg("start")
        .envs(env)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("the server starts");
    let stdout_log = collect(child.stdout.take().expect("piped stdout"));
    let stderr_log = collect(child.stderr.take().expect("piped stderr"));
    let server = Server(child);
    let deadline = Instant::now() + Duration::from_secs(60);
    while !run(&["health", "--port", &port], &env).status.success() {
        assert!(Instant::now() < deadline, "never became live");
        tokio::time::sleep(Duration::from_millis(200)).await;
    }

    let key = ips_service::auth::new_key(&db.pool).await.expect("a key");
    let document = marked_document([FAMILY, GIVEN, IDENTIFIER, NARRATIVE]);
    let fhir = "application/fhir+json";
    let submit = |content_type: &str, body: &str| {
        exchange(&port, &key, "POST", "/fhir/Bundle", content_type, body)
    };

    let (status, created) = submit(fhir, &document);
    assert_eq!(status, 201, "{created}");
    let id = created
        .lines()
        .find_map(|line| line.strip_prefix("location: /fhir/Bundle/"))
        .expect("a location")
        .trim()
        .to_string();
    let item = format!("/fhir/Bundle/{id}");
    assert_eq!(
        exchange(&port, &key, "GET", "/fhir/Bundle", fhir, "").0,
        200
    );
    assert_eq!(exchange(&port, &key, "GET", &item, fhir, "").0, 200);
    // A name in a query string, which this service does not search by.
    exchange(
        &port,
        &key,
        "GET",
        &format!("/fhir/Bundle?name={FAMILY}"),
        fhir,
        "",
    );

    // Refusals: broken JSON, not an IPS, the wrong JSON type, the wrong media
    // type, and a character the database cannot hold.
    assert_eq!(submit(fhir, &format!("{document} {FAMILY}")).0, 400);
    let collection = document.replacen("\"document\"", "\"collection\"", 1);
    assert_eq!(submit(fhir, &collection).0, 422);
    assert_eq!(submit(fhir, &format!("\"{FAMILY}\"")).0, 422);
    assert_eq!(submit("text/plain", &document).0, 415);
    let nul = document.replacen(GIVEN, &format!("{GIVEN}\\u0000"), 1);
    assert_eq!(submit(fhir, &nul).0, 400);

    // A database refusal whose own detail quotes the failing row.
    sqlx::query("ALTER TABLE ips_documents ADD CONSTRAINT refuse CHECK (false) NOT VALID")
        .execute(&db.pool)
        .await
        .expect("a constraint that refuses every new row");
    let (status, refused) = submit(fhir, &document);
    assert_eq!(status, 422, "{refused}");
    assert!(!refused.contains(FAMILY), "{refused}");

    assert_eq!(exchange(&port, &key, "DELETE", &item, fhir, "").0, 204);
    assert_eq!(exchange(&port, &key, "GET", &item, fhir, "").0, 404);

    // A database failure the service cannot answer for.
    sqlx::query("ALTER TABLE ips_documents RENAME TO moved_away")
        .execute(&db.pool)
        .await
        .expect("the table moves");
    assert_eq!(submit(fhir, &document).0, 500);

    // A key that is refused, whose secret must not be logged either.
    let mut wrong = key.clone();
    let last = wrong.pop().expect("a digit");
    wrong.push(if last == '0' { '1' } else { '0' });
    assert_eq!(exchange(&port, &wrong, "GET", &item, fhir, "").0, 401);

    drop(server);
    let logs = stdout_log.join().expect("stdout") + &stderr_log.join().expect("stderr");
    // The logging was on, and the failure was recorded.
    assert!(logs.contains("stored an IPS document"), "{logs}");
    assert!(logs.contains(&id), "{logs}");
    assert!(logs.contains("does not exist"), "{logs}");
    assert!(logs.contains("auth_refused"), "{logs}");
    let secret = key.rsplit('_').next().expect("a secret");
    let almost = secret.get(..40).expect("a long secret");
    for marker in [FAMILY, GIVEN, IDENTIFIER, NARRATIVE, almost] {
        let leaked: Vec<&str> = logs.lines().filter(|line| line.contains(marker)).collect();
        assert!(leaked.is_empty(), "{marker} was logged: {leaked:#?}");
    }
}
