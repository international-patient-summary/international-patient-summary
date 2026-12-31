"""python3 -m unittest discover -s tools"""

import contextlib
import io
import pathlib
import tempfile
import unittest
from unittest import mock

import check_crypto_inventory as check

LOCK = """
[[package]]
name = "rustls"
version = "1.0.0"
dependencies = ["ring 0.17.0", "log"]

[[package]]
name = "log"
version = "1.0.0"
"""
INVENTORY = "Uses `rustls`.\n<!-- ring-dependents: rustls -->\n"
PNPM = "packages:\n\n  svelte@5.0.0:\n    resolution: {}\n"


class CryptoInventory(unittest.TestCase):
    """The check, run on a small repository of its own."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = pathlib.Path(folder.name).resolve()
        for name in ("INVENTORY", "SERVICE", "CATALOG"):
            path = self.root / getattr(check, name).relative_to(check.ROOT)
            self.patch(name, path)
        self.patch("ROOT", self.root)
        self.write(check.INVENTORY, INVENTORY)
        self.write(check.SERVICE / "Cargo.lock", LOCK)
        self.write(check.CATALOG, '[libraries]\ncore = { module = "androidx.core:core-ktx" }\n')
        for project in check.WEB:
            self.write(self.root / project / "pnpm-lock.yaml", PNPM)
        for path in check.SWIFT:
            self.write(self.root / path, 'products: [.product(name: "LilyUI", package: "lily")]\n')

    def patch(self, name, value):
        patch = mock.patch.object(check, name, value)
        patch.start()
        self.addCleanup(patch.stop)

    def write(self, path, text):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    def problems(self):
        with contextlib.redirect_stderr(io.StringIO()) as err:
            code = check.main()
        lines = err.getvalue().splitlines()
        self.assertEqual(code, 1 if lines else 0)
        return lines

    def test_a_complete_inventory_passes(self):
        self.assertEqual(self.problems(), [])

    def test_a_new_cryptographic_dependency_is_found_in_every_project(self):
        web = check.WEB[0]
        self.write(check.SERVICE / "Cargo.lock", LOCK + '[[package]]\nname = "sha2"\nversion = "1.0.0"\n')
        self.write(self.root / web / "pnpm-lock.yaml", PNPM + "\n  '@noble/hashes@1.0.0':\n    resolution: {}\n")
        self.write(check.CATALOG, '[libraries]\ntink = { group = "com.google.crypto", name = "tink-android" }\n')
        self.write(self.root / check.SWIFT[0], '.product(name: "Crypto", package: "swift-crypto")\n')
        self.assertEqual(
            self.problems(),
            [
                "Cargo.lock: `sha2` is not named in the inventory",
                f"{check.SWIFT[0]}: `Crypto` is not named in the inventory",
                f"{web}/pnpm-lock.yaml: `@noble/hashes` is not named in the inventory",
                "libs.versions.toml: `com.google.crypto:tink-android` is not named in the inventory",
            ],
        )

    def test_the_users_of_ring_are_exactly_those_listed(self):
        self.write(check.INVENTORY, INVENTORY.replace("dependents: rustls", "dependents:"))
        self.assertEqual(self.problems(), ["crates using ring are ['rustls']; the inventory lists []"])
        self.write(check.INVENTORY, "Uses `rustls`.\n")
        self.assertEqual(len(self.problems()), 1)

    def test_a_pinned_key_exchange_group_is_found_but_not_in_built_files(self):
        # In two parts, as the real check reads this file too.
        pinned = "const tls = { ecdh" + "Curve: 'X25519' };\n"
        self.write(self.root / "web/src/server.ts", "// server\n" + pinned)
        self.write(self.root / "web/node_modules/x/index.js", pinned)
        self.assertEqual(self.problems(), ["web/src/server.ts:2: pins key exchange groups"])


    def test_every_way_of_pinning_key_exchange_groups_is_found(self):
        # In two parts, as the real check reads this file too.
        for name, pinned in (
            ("web/src/a.kt", "parameters.setNamed" + "Groups(arrayOf(\"x25519\"))"),
            ("web/src/b.rs", "provider.kx_" + "groups.retain(|g| g.name() == X);"),
            ("web/src/c.rs", "provider.kx_" + "groups = vec![X25519];"),
        ):
            with self.subTest(name):
                self.write(self.root / name, pinned + "\n")
                self.assertEqual(self.problems(), [f"{name}:1: pins key exchange groups"])
                (self.root / name).unlink()

    def test_common_cryptography_crates_are_known(self):
        names = ["blake2", "blake3", "ed448-goldilocks", "k256", "p224", "p521", "poly1305", "ripemd", "secp256k1", "sha256"]
        lock = "".join(f'[[package]]\nname = "{name}"\nversion = "1.0.0"\n' for name in names)
        self.write(check.SERVICE / "Cargo.lock", LOCK + lock)
        self.assertEqual(self.problems(), [f"Cargo.lock: `{name}` is not named in the inventory" for name in names])

    def test_a_gradle_dependency_outside_the_catalog_is_found(self):
        app = check.CATALOG.parent.parent
        self.write(app / "app/build.gradle.kts", 'dependencies {\n    implementation("org.bouncycastle:bcprov-jdk18on:1.80")\n}\n')
        self.write(app / "build.gradle.kts", 'classpath(group = "org.conscrypt", name = "conscrypt-android")\n')
        self.write(app / "app/build/generated/build.gradle.kts", 'implementation("com.google.crypto.tink:tink:1.0")\n')
        where = app.relative_to(self.root)
        self.assertEqual(
            self.problems(),
            [
                f"{where}/app/build.gradle.kts: `org.bouncycastle:bcprov-jdk18on` is not named in the inventory",
                f"{where}/build.gradle.kts: `org.conscrypt:conscrypt-android` is not named in the inventory",
            ],
        )


if __name__ == "__main__":
    unittest.main()
