//! What the request tests share: a client for the full router, with no port opened, and
//! a Postgres database of its own for each test.
//!
//! These are here, rather than from `axa-test`, because that crate brings `axum-test`,
//! `expect-json` and so `chrono` (RUSTSEC-2026-0543), which nothing here uses.

use std::{net::SocketAddr, pin::Pin, sync::mpsc::channel, time::Duration};

use axum::{
    Router,
    body::{Body, Bytes, to_bytes},
    extract::ConnectInfo,
    http::{
        HeaderMap, HeaderValue, Method, Request, StatusCode,
        header::{AUTHORIZATION, CONTENT_TYPE},
    },
};
use serde::{Serialize, de::DeserializeOwned};
use sqlx::{
    AssertSqlSafe, Connection, PgConnection, PgPool,
    migrate::Migrator,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use tower::ServiceExt;

/// Sends requests to a router, middleware and all.
pub struct TestServer(Router);

impl TestServer {
    pub fn new(router: Router) -> Self {
        Self(router)
    }

    pub fn get(&self, path: &str) -> TestRequest {
        self.request(Method::GET, path)
    }

    pub fn post(&self, path: &str) -> TestRequest {
        self.request(Method::POST, path)
    }

    pub fn delete(&self, path: &str) -> TestRequest {
        self.request(Method::DELETE, path)
    }

    fn request(&self, method: Method, path: &str) -> TestRequest {
        let mut request = Request::new(Body::empty());
        *request.method_mut() = method;
        *request.uri_mut() = path.parse().expect("a path");
        // As `into_make_service_with_connect_info` tells the service who is connected.
        let caller = SocketAddr::from(([127, 0, 0, 1], 0));
        request.extensions_mut().insert(ConnectInfo(caller));
        TestRequest {
            router: self.0.clone(),
            request,
            fails: false,
        }
    }
}

/// A request, sent when awaited.
pub struct TestRequest {
    router: Router,
    request: Request<Body>,
    fails: bool,
}

impl TestRequest {
    pub fn json(self, body: &impl Serialize) -> Self {
        let bytes = serde_json::to_vec(body).expect("JSON");
        self.bytes(bytes.into()).content_type("application/json")
    }

    pub fn text(self, body: &'static str) -> Self {
        self.bytes(body.into()).content_type("text/plain")
    }

    pub fn bytes(mut self, body: Bytes) -> Self {
        *self.request.body_mut() = body.into();
        self
    }

    pub fn content_type(mut self, value: &'static str) -> Self {
        let value = HeaderValue::from_static(value);
        self.request.headers_mut().insert(CONTENT_TYPE, value);
        self
    }

    pub fn authorization(mut self, value: impl AsRef<str>) -> Self {
        let value = value.as_ref().parse().expect("a header value");
        self.request.headers_mut().insert(AUTHORIZATION, value);
        self
    }

    /// Panic if the answer is a success.
    pub fn expect_failure(mut self) -> Self {
        self.fails = true;
        self
    }
}

impl IntoFuture for TestRequest {
    type Output = TestResponse;
    type IntoFuture = Pin<Box<dyn Future<Output = TestResponse> + Send>>;

    fn into_future(self) -> Self::IntoFuture {
        Box::pin(async move {
            let answer = self.router.oneshot(self.request).await;
            let (parts, body) = answer.expect("a router always answers").into_parts();
            let body = to_bytes(body, usize::MAX).await.expect("the whole body");
            assert!(
                !(self.fails && parts.status.is_success()),
                "expected a failure, got {}",
                parts.status
            );
            TestResponse {
                status: parts.status,
                headers: parts.headers,
                body,
            }
        })
    }
}

/// An answer, read to its end.
pub struct TestResponse {
    status: StatusCode,
    headers: HeaderMap,
    body: Bytes,
}

impl TestResponse {
    pub fn status_code(&self) -> StatusCode {
        self.status
    }

    pub fn header(&self, name: &str) -> &HeaderValue {
        self.headers.get(name).expect("the header")
    }

    pub fn text(&self) -> String {
        String::from_utf8(self.body.to_vec()).expect("UTF-8")
    }

    pub fn json<T: DeserializeOwned>(&self) -> T {
        serde_json::from_slice(&self.body).expect("JSON")
    }
}

/// How long a test that did not reach `close` waits for its database to be dropped.
const DROP_WAIT: Duration = Duration::from_secs(10);

/// A migrated database of a test's own, dropped when this is.
pub struct TestDatabase {
    pub pool: PgPool,
    name: String,
    server: PgConnectOptions,
}

impl TestDatabase {
    /// Create and migrate a database on the server `AXA_TEST_DB_URL` names, with a role
    /// that may create databases.
    pub async fn new(migrator: &Migrator) -> Result<Self, sqlx::Error> {
        let server: PgConnectOptions = std::env::var("AXA_TEST_DB_URL")
            .expect("AXA_TEST_DB_URL names a Postgres role that may create databases")
            .parse()?;
        let name = format!("ips_test_{}", uuid::Uuid::new_v4().simple());
        run(&server, format!("CREATE DATABASE {name}")).await?;
        let pool = PgPoolOptions::new()
            .max_connections(5)
            .connect_lazy_with(server.clone().database(&name));
        // Made before migrating, so that a failure drops the database too.
        let database = Self { pool, name, server };
        migrator.run(&database.pool).await?;
        Ok(database)
    }

    pub fn name(&self) -> &str {
        &self.name
    }

    /// Close the pool and drop the database, and wait for both.
    pub async fn close(mut self) {
        let name = std::mem::take(&mut self.name);
        self.pool.close().await;
        drop_database(&self.server, &name).await;
    }
}

impl Drop for TestDatabase {
    fn drop(&mut self) {
        if self.name.is_empty() {
            return;
        }
        // Another thread, with a runtime of its own: this one's is busy with the test.
        // Calling `close` marks the pool closed at once, so it opens no more connections.
        drop(self.pool.close());
        let (server, name) = (self.server.clone(), std::mem::take(&mut self.name));
        let (done, dropped) = channel();
        std::thread::spawn(move || {
            if let Ok(runtime) = tokio::runtime::Runtime::new() {
                runtime.block_on(drop_database(&server, &name));
            }
            let _ = done.send(());
        });
        let _ = dropped.recv_timeout(DROP_WAIT);
    }
}

/// Drop the database `name`, ending its sessions. A failure is printed, as there is
/// nothing a test could do about it.
async fn drop_database(server: &PgConnectOptions, name: &str) {
    let sql = format!("DROP DATABASE IF EXISTS {name} WITH (FORCE)");
    if let Err(error) = run(server, sql).await {
        eprintln!("could not drop the test database {name}: {error}");
    }
}

/// Run one statement on `server`. Its only names are the ones made above.
async fn run(server: &PgConnectOptions, sql: String) -> Result<(), sqlx::Error> {
    let mut connection = PgConnection::connect_with(server).await?;
    sqlx::query(AssertSqlSafe(sql))
        .execute(&mut connection)
        .await?;
    connection.close().await
}
