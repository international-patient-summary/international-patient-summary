//! The one place this service chooses its TLS cryptography (spec §6.3).
//!
//! rustls takes one provider per process. Axa installs `ring` when it connects, unless
//! another is installed already, and `ring` has no post-quantum key exchange. So
//! [`install_provider`] runs first, in `main`, and installs aws-lc-rs, whose first key
//! exchange group is the hybrid `X25519MLKEM768`. The classical groups stay on offer
//! for peers without it.
//!
//! This does not reach the Postgres connection: sqlx, as Axa builds it, names `ring`
//! itself (spec S-PQC-3).

use rustls::{NamedGroup, crypto::CryptoProvider};

/// The key exchange group the process's provider must prefer (S-PQC-1).
pub const PREFERRED_GROUP: NamedGroup = NamedGroup::X25519MLKEM768;

/// Install aws-lc-rs as the process's rustls provider, with its default groups.
/// Safe to call more than once. Call it before anything of Axa's.
///
/// # Errors
///
/// When the process already has a provider that does not prefer [`PREFERRED_GROUP`]:
/// a fallback must be seen, not served (S-PQC-1).
pub fn install_provider() -> axa::Result<()> {
    // An error means a provider is installed already; the check below judges it.
    let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();
    if prefers_hybrid(CryptoProvider::get_default().map(AsRef::as_ref)) {
        Ok(())
    } else {
        Err(axa::Error::string(
            "TLS: the installed crypto provider does not prefer X25519MLKEM768",
        ))
    }
}

/// Whether `provider`'s first key exchange group is [`PREFERRED_GROUP`].
fn prefers_hybrid(provider: Option<&CryptoProvider>) -> bool {
    provider
        .and_then(|provider| provider.kx_groups.first())
        .is_some_and(|group| group.name() == PREFERRED_GROUP)
}

#[cfg(test)]
mod tests {
    use super::prefers_hybrid;

    #[test]
    fn only_a_provider_that_prefers_the_hybrid_is_accepted() {
        let aws_lc = rustls::crypto::aws_lc_rs::default_provider();
        assert!(prefers_hybrid(Some(&aws_lc)));
        assert!(!prefers_hybrid(Some(
            &rustls::crypto::ring::default_provider()
        )));
        assert!(!prefers_hybrid(None));
    }
}
