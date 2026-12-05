# Cryptography inventory

What this repository uses, for [index.md](index.md) ("Inventory", rule 11).
Written 2026-12-04. Not reviewed by a cryptographer or security officer. It says
what was found and measured; it makes no claim that any project is safe against a
quantum computer.

`tools/check_crypto_inventory.py` fails when a cryptographic dependency appears in
a lockfile or version catalog without being named here in backticks, when the set
of crates that use `ring` changes, and when source pins key exchange groups.

"At risk" means at risk from a quantum computer only. The deploying organisation
owns every hop it configures; this repository owns its code.

## Uses

| Use | Where | Library and algorithm | At risk | Other end owned by | State on 2026-12-04 |
| --- | --- | --- | --- | --- | --- |
| Browser to website | GitHub Pages | Browser and GitHub TLS | Key exchange | GitHub | Negotiated `X25519MLKEM768` with `openssl s_client` |
| Browser to viewer, viewer to service, viewer URL import | viewer `fetch` | Browser TLS | Key exchange | Browser; deployer's host and proxy | Browser defaults; no setting in code. Deployed hops not measured |
| Client to service | a proxy in front of the service (the service listens in plain HTTP) | The proxy's TLS | Key exchange | Deployer | Not measured |
| Service to Keycloak (realm keys) | service | `rustls` with `aws-lc-rs`, through `hyper-rustls` and `reqwest` | Key exchange | Deployer (Keycloak's Java) | Offers `X25519MLKEM768` first, `X25519` kept (`tests/main/crypto.rs`). Negotiated group in a deployment not measured |
| Service to Postgres | service, `sqlx` | `rustls` with `ring` | **Key exchange** | Deployer | **No hybrid offered.** Axa builds sqlx with `tls-rustls-ring-webpki`, and sqlx then names `ring` itself (`tests/main/crypto.rs`) |
| Git push and `bin/publish` | developers | SSH | Key exchange | GitHub, GitLab, Codeberg, CodeFloe | OpenSSH 10.6 negotiated `mlkem768x25519-sha256` with the first three and `sntrup761x25519-sha512` with CodeFloe |
| HTTPS to `github.com` | CI, developers | TLS | Key exchange | GitHub | Refused `X25519MLKEM768` alone; negotiated X25519 |
| PASETO tokens | service verifies | `axa-paseto-auth`, `rusty_paseto`, `ed25519-dalek`, `curve25519-dalek`: Ed25519 | Later (forgery) | Issuer | No post-quantum PASETO version exists |
| Keycloak tokens | service verifies | `jsonwebtoken` (on `ring`): RSA or ECDSA, by the realm | Later (forgery) | Keycloak operator | Wait for the library and issuer |
| OIDC sign-in with PKCE | viewer `oidc.ts` | Web Crypto SHA-256, `getRandomValues` | No | | |
| Summaries at rest on iOS | `EncryptedStore.swift`, `KeychainKeys.swift` | CryptoKit AES-256-GCM, key in the Keychain | No | | Symmetric; no key is wrapped with RSA or elliptic curves by the app |
| Summaries at rest on Android | `EncryptedStore.kt`, `KeystoreKeys.kt` | `javax.crypto` AES-256-GCM, key in the Keystore | No | | The same |
| Documents at rest in the service | Postgres | Disk and backup encryption are the deployer's | If keys are wrapped with RSA or elliptic curves | Deployer | Not known |
| App signing and distribution | Apple, Google | Theirs | Later | Apple, Google | |
| Container base images and packages | Containerfile, registries | Theirs | Theirs | Registries | |

## Cryptographic dependencies

Service (`Cargo.lock`; some are build, test or unused optional entries):
`aws-lc-rs`, `aws-lc-sys`, `ring`, `rustls`, `rustls-pki-types`, `rustls-webpki`,
`tokio-rustls`, `hyper-rustls`, `webpki-roots`, `axa-paseto-auth`, `rusty_paseto`,
`jsonwebtoken`, `ed25519`, `ed25519-dalek`, `curve25519-dalek`,
`curve25519-dalek-derive`, `fiat-crypto`, `signature`, `pkcs8`, `spki`, `der`,
`pem`, `sha1`, `sha2`, `md-5`, `hmac`, `hkdf`, `digest`, `crypto-common`,
`chacha20` (random numbers), `subtle`, `zeroize`, `zeroize_derive`, `stringprep`
(Postgres password sign-in).

Web projects (`pnpm-lock.yaml`): `@noble/ciphers` and `@noble/hashes` come with
`pdfmake`'s PDF writer; the viewer does not encrypt PDFs.

Mobile apps: the platforms' own libraries; no cryptographic package.

## Who uses `ring`

`ring` has no post-quantum algorithm. These crates depend on it:
`jsonwebtoken` (token signatures), `rusty_paseto` (token signatures),
`rustls` (the provider that sqlx uses for key exchange: the gap above; the
process's own provider is `aws-lc-rs`), `rustls-webpki` (certificate signatures),
`quinn-proto` (in the lockfile only: no QUIC is built).

<!-- ring-dependents: jsonwebtoken quinn-proto rustls rustls-webpki rusty_paseto -->

## How long data must stay secret

Health data: a lifetime. That is why key exchange on the hops carrying summaries
comes first.
