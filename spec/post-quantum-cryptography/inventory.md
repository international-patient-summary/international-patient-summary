# Cryptography inventory

What this repository uses, for [index.md](index.md) ("Inventory", rule 11).
Written 2026-12-04; updated 2026-12-06 for Axa 0.25.0, 2026-12-20 for Axa 0.27.0, 2026-12-25 for Axa 0.31.0, 2027-01-02 for Axa 0.33.0, and 2026-12-05 when the service became a single-owner store
on loopback (Keycloak, PASETO and OIDC sign-in removed).
Not reviewed by a cryptographer or security officer. It says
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
| Browser to viewer, viewer URL import | viewer `fetch` | Browser TLS | Key exchange | Browser; the host asked | Browser defaults; no setting in code |
| Viewer to service | the person's own computer | Plain HTTP over loopback | No: it never leaves the computer | The person | The service refuses to listen elsewhere (service S-SAFE-1) |
| Service to Postgres | service, `sqlx` | `rustls` with `aws-lc-rs` | Key exchange | The person's Postgres | Offers `X25519MLKEM768` first, `X25519` kept (`tests/main/crypto.rs`). Negotiated group not measured |
| Git push and `bin/publish` | developers | SSH | Key exchange | GitHub, GitLab, CodeFloe | OpenSSH 10.6 negotiated `mlkem768x25519-sha256` with the first two and `sntrup761x25519-sha512` with CodeFloe |
| HTTPS to `github.com` | CI, developers | TLS | Key exchange | GitHub | Refused `X25519MLKEM768` alone; negotiated X25519 |
| Service access key | service (`axa-api-tokens`) | `sha2` SHA-256 of a random secret; only the hash is stored | No | | |
| Summaries at rest on iOS | `EncryptedStore.swift`, `KeychainKeys.swift` | CryptoKit AES-256-GCM, key in the Keychain | No | | Symmetric; no key is wrapped with RSA or elliptic curves by the app |
| Summaries at rest on Android | `EncryptedStore.kt`, `KeystoreKeys.kt` | `javax.crypto` AES-256-GCM, key in the Keystore | No | | The same |
| Documents at rest in the service | Postgres | Disk and backup encryption are the deployer's | If keys are wrapped with RSA or elliptic curves | Deployer | Not known |
| App signing and distribution | Apple, Google | Theirs | Later | Apple, Google | |
| Container images and packages | `compose.yml` (Postgres), registries | Theirs | Theirs | Registries | |

## Cryptographic dependencies

Service (`Cargo.lock`; some are build, test or unused optional entries):
`aws-lc-rs`, `aws-lc-sys`, `ring`, `rustls`, `rustls-pki-types`, `rustls-webpki`,
`webpki-roots`, `sha1`, `sha2`, `md-5`, `hmac`, `hkdf`, `digest`, `crypto-common`,
`chacha20` (random numbers), `subtle`, `zeroize`, `axa-api-tokens`, `stringprep`
(Postgres password sign-in).

Web projects (`pnpm-lock.yaml`): `@noble/ciphers` and `@noble/hashes` come with
`pdfmake`'s PDF writer; the viewer does not encrypt PDFs.

Mobile apps: the platforms' own libraries; no cryptographic package.

## Who uses `ring`

`ring` has no post-quantum algorithm. Since Axa 0.25.0 nothing builds it. The
lockfile still lists it as an optional dependency of `rustls-webpki` that no feature
turns on (`cargo tree -i ring --target all -e all` prints nothing).

<!-- ring-dependents: rustls-webpki -->

## How long data must stay secret

Health data: a lifetime. That is why key exchange on the hops carrying summaries
comes first.
