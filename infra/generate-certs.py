"""Generate the production mTLS certificate set for a single-VPS deployment.

Usage: python infra/generate-certs.py infra/certs [--force]

Requires the `cryptography` package (already used by the local identity-mode
generator). Private keys are written with 0600 permissions where supported.
This script never prints key or certificate contents.
"""

from __future__ import annotations

import argparse
import ipaddress
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

try:
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID
except ImportError:
    raise SystemExit("generate-certs.py requires the Python 'cryptography' package") from None

VALID_DAYS = 825
IDENTITY_NAMES = (
    ("brain", "spiffe://aegisclaw/brain"),
    ("approver", "spiffe://aegisclaw/approver"),
    ("executor", "spiffe://aegisclaw/executor"),
    ("companion-gateway", "spiffe://aegisclaw/companion-gateway"),
)


def write_bytes(path: Path, data: bytes) -> None:
    path.write_bytes(data)
    try:
        path.chmod(0o600)
    except OSError:
        pass


def write_cert(path: Path, cert: x509.Certificate) -> None:
    write_bytes(path, cert.public_bytes(serialization.Encoding.PEM))


def write_key(path: Path, key: rsa.RSAPrivateKey) -> None:
    write_bytes(
        path,
        key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.TraditionalOpenSSL,
            encryption_algorithm=serialization.NoEncryption(),
        ),
    )


def build_ca(root: Path) -> tuple[rsa.RSAPrivateKey, x509.Certificate]:
    key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "AEGISCLAW production CA")])
    now = datetime.now(timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(days=VALID_DAYS))
        .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
        .add_extension(
            x509.KeyUsage(
                digital_signature=True,
                content_commitment=False,
                key_encipherment=False,
                data_encipherment=False,
                key_agreement=False,
                key_cert_sign=True,
                crl_sign=True,
                encipher_only=False,
                decipher_only=False,
            ),
            critical=True,
        )
        .sign(key, hashes.SHA256())
    )
    write_key(root / "ca.key", key)
    write_cert(root / "ca.pem", cert)
    return key, cert


def issue(
    root: Path,
    stem: str,
    ca_key: rsa.RSAPrivateKey,
    ca_cert: x509.Certificate,
    *,
    server: bool,
    identity: str | None = None,
) -> None:
    key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
    now = datetime.now(timezone.utc)
    common_name = identity if identity is not None else "guardian"
    subject = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, common_name)])
    builder = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(ca_cert.subject)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(days=VALID_DAYS))
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
    )
    if server:
        sans: list[x509.GeneralName] = [
            x509.DNSName("guardian"),
            x509.DNSName("localhost"),
            x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
        ]
        eku = ExtendedKeyUsageOID.SERVER_AUTH
    else:
        if identity is None:
            raise ValueError("client certificates require an identity SAN")
        sans = [x509.UniformResourceIdentifier(identity)]
        eku = ExtendedKeyUsageOID.CLIENT_AUTH
    builder = builder.add_extension(
        x509.SubjectAlternativeName(sans), critical=False
    ).add_extension(x509.ExtendedKeyUsage([eku]), critical=False)
    cert = builder.sign(ca_key, hashes.SHA256())
    write_key(root / f"{stem}.key", key)
    write_cert(root / f"{stem}.pem", cert)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output_dir", type=Path)
    parser.add_argument("--force", action="store_true", help="overwrite an existing CA")
    args = parser.parse_args()

    root = args.output_dir
    root.mkdir(parents=True, exist_ok=True)
    if (root / "ca.key").exists() and not args.force:
        print(f"refusing to overwrite existing CA in {root}; use --force to rotate")
        return 1

    ca_key, ca_cert = build_ca(root)
    issue(root, "server", ca_key, ca_cert, server=True)
    for stem, identity in IDENTITY_NAMES:
        issue(root, stem, ca_key, ca_cert, server=False, identity=identity)

    print(f"generated CA, server cert and {len(IDENTITY_NAMES)} client certs in {root}")
    print("keep this directory out of version control; distribute client keys only to the owning service")
    return 0


if __name__ == "__main__":
    sys.exit(main())
