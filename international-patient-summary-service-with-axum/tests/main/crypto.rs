//! What the built service really offers on the wire (spec §6.3): each test stands in for
//! a server, reads the TLS `ClientHello` the binary sends, and lists its key exchange
//! groups. No database and no certificate is needed.

use std::{
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    process::{Child, Command, Stdio},
    time::{Duration, Instant},
};

use rustls::{NamedGroup, server::Acceptor};

const BIN: &str = env!("CARGO_BIN_EXE_international-patient-summary-service-with-axum");

/// The binary, killed when the test ends.
struct Service(Child);

impl Drop for Service {
    fn drop(&mut self) {
        self.0.kill().ok();
        self.0.wait().ok();
    }
}

fn spawn(args: &[&str], env: &[(&str, &str)]) -> Service {
    Service(
        Command::new(BIN)
            .args(args)
            .env_remove("IPS_KEYCLOAK_URL")
            .env_remove("IPS_PASETO_KEYS_FILE")
            .envs(env.iter().copied())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("the binary runs"),
    )
}

fn listen() -> (TcpListener, u16) {
    let listener = TcpListener::bind("127.0.0.1:0").expect("a free port");
    let port = listener.local_addr().expect("an address").port();
    (listener, port)
}

fn accept(listener: &TcpListener) -> TcpStream {
    listener.set_nonblocking(true).expect("nonblocking");
    let started = Instant::now();
    loop {
        if let Ok((stream, _)) = listener.accept() {
            stream.set_nonblocking(false).expect("blocking");
            stream
                .set_read_timeout(Some(Duration::from_secs(30)))
                .expect("a timeout");
            return stream;
        }
        assert!(
            started.elapsed() < Duration::from_secs(30),
            "the service never connected"
        );
        std::thread::sleep(Duration::from_millis(20));
    }
}

/// The key exchange groups of the `ClientHello` that arrives on `stream`.
fn offered_groups(stream: &mut TcpStream) -> Vec<NamedGroup> {
    let mut acceptor = Acceptor::default();
    loop {
        let read = acceptor.read_tls(stream).expect("TLS bytes");
        assert!(read > 0, "closed before a ClientHello");
        if let Some(accepted) = acceptor
            .accept()
            .map_err(|(e, _)| e)
            .expect("a ClientHello")
        {
            return accepted
                .client_hello()
                .named_groups()
                .expect("named groups")
                .to_vec();
        }
    }
}

#[test]
fn the_keycloak_connection_offers_the_hybrid_first_and_keeps_x25519() {
    // S-PQC-1, S-PQC-2. The database accepts and says nothing, so `start` waits there
    // while the realm's keys are fetched in the background.
    let (database, database_port) = listen();
    let (keycloak, keycloak_port) = listen();
    let db_url = format!("postgres://ips:ips@127.0.0.1:{database_port}/ips?sslmode=disable");
    let keycloak_url = format!("https://127.0.0.1:{keycloak_port}");
    let _service = spawn(
        &["start"],
        &[
            ("APP_ENV", "test"),
            ("DB_URL", &db_url),
            ("IPS_KEYCLOAK_URL", &keycloak_url),
            ("IPS_KEYCLOAK_REALM", "ips"),
            ("IPS_KEYCLOAK_AUDIENCES", "ips-service"),
        ],
    );
    let groups = offered_groups(&mut accept(&keycloak));
    assert_eq!(
        groups.first(),
        Some(&NamedGroup::X25519MLKEM768),
        "{groups:?}"
    );
    assert!(groups.contains(&NamedGroup::X25519), "{groups:?}");
    drop(database);
}

#[test]
fn the_postgres_connection_does_not_offer_the_hybrid_yet() {
    // S-PQC-3: a known gap, pinned so that closing it is noticed. When this fails because
    // the hybrid is offered, update the spec, the inventory and the README.
    let (database, port) = listen();
    let db_url = format!("postgres://ips:ips@127.0.0.1:{port}/ips?sslmode=require");
    let _service = spawn(
        &["db", "status"],
        &[("APP_ENV", "test"), ("DB_URL", &db_url)],
    );
    let mut stream = accept(&database);
    // Postgres's SSLRequest, and the one-byte "yes".
    let mut request = [0_u8; 8];
    stream.read_exact(&mut request).expect("an SSLRequest");
    assert_eq!(request, [0, 0, 0, 8, 4, 210, 22, 47]);
    stream.write_all(b"S").expect("an answer");
    let groups = offered_groups(&mut stream);
    assert!(!groups.contains(&NamedGroup::X25519MLKEM768), "{groups:?}");
}
