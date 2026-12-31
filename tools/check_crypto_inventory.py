#!/usr/bin/env python3
"""Fail when the cryptography inventory has gone stale.

spec/post-quantum-cryptography/index.md, rules 4 and 11. Checks, against
spec/post-quantum-cryptography/inventory.md:

1. every cryptographic dependency in a lockfile, version catalog, Gradle script or
   Swift project is named there, in backticks;
2. the crates that depend on `ring` are exactly the ones listed there;
3. no source file pins TLS key exchange groups.

Needs Python 3.11 or later and no package. Run from anywhere.
"""

import pathlib
import re
import sys
import tomllib

ROOT = pathlib.Path(__file__).resolve().parent.parent
INVENTORY = ROOT / "spec/post-quantum-cryptography/inventory.md"
SERVICE = ROOT / "international-patient-summary-service-with-axum"
WEB = ("international-patient-summary-ui-with-svelte", "international-patient-summary.github.io")
CATALOG = ROOT / "international-patient-summary-app-with-kotlin/gradle/libs.versions.toml"
SWIFT = (
    "international-patient-summary-app-with-swift/IPSKit/Package.swift",
    "international-patient-summary-app-with-swift/IPSApp.xcodeproj/project.pbxproj",
)

# Names that mean cryptography. Widen this when a library is missed.
CRYPTO = re.compile(
    r"crypto|cipher|paseto|jsonwebtoken|jose|jwt|rustls|webpki|openssl|boring|native-tls"
    r"|aws-lc|sodium|nacl|noble|forge|tink|conscrypt|bouncy|dalek|ed25519|x25519"
    r"|curve448|poly1305|salsa20|ripemd|blowfish|twofish|secp[0-9]+"
    r"|(^|[-_/])(ring|rsa|ecdsa|p224|p256|p384|p521|k256|ed448|x448|sha[0-9]*|blake[0-9]*[a-z]?|md-?5|hmac|hkdf|pbkdf2|aes|chacha[0-9]*"
    r"|ghash|polyval"
    r"|bcrypt|scrypt|argon2|ml-?kem|ml-?dsa|kyber|dilithium|pqc?|der|pem|pkcs[0-9]+|spki"
    r"|signature|signatures|digest|subtle|zeroize|stringprep|elliptic|pgp|age)([-_.]|$)",
    re.IGNORECASE,
)
PINNED = re.compile(
    r"ecdhCurve|set_ecdh_curve|with_kx_groups|kx_groups\s*([:=]|\.(retain|push|insert|remove|truncate|clear|extend|drain))"
    r"|namedGroups|setNamedGroups|CurvePreferences"
)
# A dependency written in a Gradle script rather than in the version catalog.
GRADLE = (
    re.compile(r"""["']([a-z][\w-]*(?:\.[\w-]+)+:[\w.-]+)(?::[^"']*)?["']"""),
    re.compile(r"""group\s*=\s*["']([\w.-]+)["']\s*,\s*name\s*=\s*["']([\w.-]+)["']"""),
)
SOURCES = {".rs", ".ts", ".js", ".mjs", ".svelte", ".swift", ".kt", ".kts", ".py"}
SKIP = {"node_modules", "target", "build", ".build", ".svelte-kit", ".gradle", "DerivedData", "lily"}


def cargo_packages():
    with (SERVICE / "Cargo.lock").open("rb") as lock:
        return tomllib.load(lock)["package"]


def dependency_names():
    """Yield (where, name) for every dependency this check reads."""
    for package in cargo_packages():
        yield "Cargo.lock", package["name"]
    for project in WEB:
        text = (ROOT / project / "pnpm-lock.yaml").read_text(encoding="utf-8")
        for name in re.findall(r"^  '?((?:@[^/@\s']+/)?[^@\s':]+)@", text, re.MULTILINE):
            yield f"{project}/pnpm-lock.yaml", name
    with CATALOG.open("rb") as catalog:
        for library in tomllib.load(catalog)["libraries"].values():
            module = library.get("module") or f"{library['group']}:{library['name']}"
            yield "libs.versions.toml", module
    for path in SWIFT:
        text = (ROOT / path).read_text(encoding="utf-8")
        for name in re.findall(r"(?:productName = |\.product\(name: \")\"?([A-Za-z0-9_-]+)", text):
            yield path, name
    for path in files({".gradle", ".kts"}):
        text = path.read_text(encoding="utf-8", errors="replace")
        where = path.relative_to(ROOT).as_posix()
        for pattern in GRADLE:
            for found in pattern.finditer(text):
                yield where, ":".join(found.groups())


def files(suffixes):
    """The repository's own files of these kinds: not built or downloaded ones."""
    for path in ROOT.rglob("*"):
        parts = path.relative_to(ROOT).parts
        if path.suffix in suffixes and not SKIP.intersection(parts) and path.is_file():
            yield path


def sources():
    return (path for path in files(SOURCES) if path != pathlib.Path(__file__).resolve())


def main():
    inventory = INVENTORY.read_text(encoding="utf-8")
    named = set(re.findall(r"`([^`\n]+)`", inventory))
    problems = sorted(
        {
            f"{where}: `{name}` is not named in the inventory"
            for where, name in dependency_names()
            if CRYPTO.search(name) and name not in named
        }
    )

    listed = re.search(r"<!-- ring-dependents:([^>]*?)-->", inventory)
    expected = set(listed.group(1).split()) if listed else set()
    actual = {
        package["name"]
        for package in cargo_packages()
        if any(d.split()[0] == "ring" for d in package.get("dependencies", []))
    }
    if actual != expected:
        problems.append(f"crates using ring are {sorted(actual)}; the inventory lists {sorted(expected)}")

    for path in sources():
        for number, line in enumerate(path.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
            if PINNED.search(line):
                problems.append(f"{path.relative_to(ROOT)}:{number}: pins key exchange groups")

    for problem in problems:
        print(problem, file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
