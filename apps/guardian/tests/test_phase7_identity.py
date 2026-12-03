"""Phase 7: identity-bound Guardian auth (mTLS + scoped bearer token).

Certificates are generated locally with `cryptography` into a temp directory.
No live provider calls and no external network access are used.
"""

from __future__ import annotations

import http.client
import ipaddress
import json
import ssl
import sys
import tempfile
import threading
import unittest
import uuid
from dataclasses import dataclass, replace
from datetime import datetime, timedelta, timezone
from http.server import ThreadingHTTPServer
from functools import lru_cache
from pathlib import Path
from typing import Any

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

ROOT = Path(__file__).resolve().parents[3]
for part in (
    "packages/intent-schema/python",
    "packages/trust-protocol/python",
    "apps/guardian",
):
    sys.path.insert(0, str(ROOT / part))

from guardian.config import (  # noqa: E402
    ALL_SCOPES,
    AUTH_MODE_DEV,
    AUTH_MODE_IDENTITY,
    IDENTITY_SOURCE_MTLS,
    SCOPE_APPROVAL,
    SCOPE_EXECUTION,
    SCOPE_INTENT,
    SCOPE_PROVIDER_AUTH,
    SCOPE_READ,
    SCOPE_REVOCATION,
    SCOPE_VERIFY_READ,
    Config,
)
from guardian.service import (  # noqa: E402
    GuardianApp,
    ServiceError,
    make_handler,
)
from server import _tls_context  # noqa: E402

MASTER = bytes.fromhex("61" * 32)
_TOKENS = {
    "brain": "phase7-brain-token",
    "approver": "phase7-approver-token",
    "executor": "phase7-executor-token",
}
_IDENTITIES = {
    "brain": "spiffe://aegisclaw/brain",
    "approver": "spiffe://aegisclaw/approver",
    "executor": "spiffe://aegisclaw/executor",
}
_SCOPES = {
    "brain": frozenset(
        {
            SCOPE_READ,
            SCOPE_INTENT,
            SCOPE_EXECUTION,
            SCOPE_PROVIDER_AUTH,
            SCOPE_REVOCATION,
            SCOPE_VERIFY_READ,
        }
    ),
    "approver": frozenset({SCOPE_READ, SCOPE_APPROVAL, SCOPE_VERIFY_READ}),
    "executor": frozenset({SCOPE_READ, SCOPE_EXECUTION, SCOPE_VERIFY_READ}),
}
_LEGACY_TOKEN = "phase7-legacy-token"


# -- local certificate fixture ---------------------------------------------- #


@dataclass(frozen=True)
class _CertFixture:
    temp: Any  # keeps TemporaryDirectory alive for the test process
    ca: Path
    server_cert: Path
    server_key: Path
    clients: dict[str, Path]
    client_keys: dict[str, Path]


def _pem_cert(path: Path, cert: x509.Certificate) -> None:
    path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))


def _pem_key(path: Path, key: rsa.RSAPrivateKey) -> None:
    path.write_bytes(
        key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.TraditionalOpenSSL,
            serialization.NoEncryption(),
        )
    )


def _issue(
    common_name: str,
    issuer_cert: x509.Certificate,
    issuer_key: rsa.RSAPrivateKey,
    *,
    sans: list[x509.GeneralName] | None = None,
    ca: bool = False,
    eku: list[x509.ObjectIdentifier] | None = None,
) -> tuple[rsa.RSAPrivateKey, x509.Certificate]:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, common_name)])
    now = datetime.now(timezone.utc)
    builder = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(issuer_cert.subject if issuer_cert is not None else name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(days=1))
        .not_valid_after(now + timedelta(days=30))
        .add_extension(x509.BasicConstraints(ca=ca, path_length=None), critical=True)
    )
    if ca:
        builder = builder.add_extension(
            x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False
        ).add_extension(
            x509.KeyUsage(
                digital_signature=False,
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
    else:
        builder = builder.add_extension(
            x509.AuthorityKeyIdentifier.from_issuer_public_key(issuer_key.public_key()),
            critical=False,
        ).add_extension(
            x509.KeyUsage(
                digital_signature=True,
                content_commitment=False,
                key_encipherment=True,
                data_encipherment=False,
                key_agreement=False,
                key_cert_sign=False,
                crl_sign=False,
                encipher_only=False,
                decipher_only=False,
            ),
            critical=True,
        )
    if sans:
        builder = builder.add_extension(x509.SubjectAlternativeName(sans), critical=False)
    if eku:
        builder = builder.add_extension(x509.ExtendedKeyUsage(eku), critical=False)
    signer = issuer_key if issuer_key is not None else key
    return key, builder.sign(signer, hashes.SHA256())


@lru_cache(maxsize=1)
def _cert_fixture() -> _CertFixture:
    temp = tempfile.TemporaryDirectory(prefix="aegis-phase7-certs-")
    root = Path(temp.name)
    ca_key, ca_cert = _issue("Aegis Phase7 Test CA", None, None, ca=True)
    ca_path, ca_key_path = root / "ca.pem", root / "ca.key"
    _pem_cert(ca_path, ca_cert)
    _pem_key(ca_key_path, ca_key)

    server_key, server_cert = _issue(
        "localhost",
        ca_cert,
        ca_key,
        sans=[
            x509.DNSName("localhost"),
            x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
        ],
        eku=[ExtendedKeyUsageOID.SERVER_AUTH],
    )
    server_cert_path, server_key_path = root / "server.pem", root / "server.key"
    _pem_cert(server_cert_path, server_cert)
    _pem_key(server_key_path, server_key)

    specs: dict[str, list[x509.GeneralName]] = {
        role: [x509.UniformResourceIdentifier(identity)]
        for role, identity in _IDENTITIES.items()
    }
    specs["dns"] = [x509.DNSName("brain.local.test")]
    specs["mixed"] = [
        x509.UniformResourceIdentifier(_IDENTITIES["brain"]),
        x509.DNSName("not-the-principal.test"),
    ]

    clients: dict[str, Path] = {}
    client_keys: dict[str, Path] = {}
    for name, sans in specs.items():
        key, cert = _issue(
            f"aegis-{name}",
            ca_cert,
            ca_key,
            sans=sans,
            eku=[ExtendedKeyUsageOID.CLIENT_AUTH],
        )
        clients[name] = root / f"{name}.pem"
        client_keys[name] = root / f"{name}.key"
        _pem_cert(clients[name], cert)
        _pem_key(client_keys[name], key)

    return _CertFixture(
        temp=temp,
        ca=ca_path,
        server_cert=server_cert_path,
        server_key=server_key_path,
        clients=clients,
        client_keys=client_keys,
    )


def _peer_cert(sans: list[tuple[str, str]] | None) -> dict[str, Any] | None:
    if sans is None:
        return None
    return {"subjectAltName": tuple((kind, value) for kind, value in sans)}


def _role_sans(role: str) -> list[tuple[str, str]]:
    return [("URI", _IDENTITIES[role])]


# -- config helpers ---------------------------------------------------------- #


def _identity_config(root: Path, fixture: _CertFixture, **overrides: Any) -> Config:
    values: dict[str, Any] = dict(
        db_path=root / "guardian.db",
        master=MASTER,
        api_token=None,
        host="127.0.0.1",
        port=0,
        tokens={token: _SCOPES[role] for role, token in _TOKENS.items()},
        auth_mode=AUTH_MODE_IDENTITY,
        identity_source=IDENTITY_SOURCE_MTLS,
        token_identities={token: _IDENTITIES[role] for role, token in _TOKENS.items()},
        tls_cert=str(fixture.server_cert),
        tls_key=str(fixture.server_key),
        tls_ca=str(fixture.ca),
        # These tests exercise the identity-mode gate with deterministic local
        # tools on purpose. Production identity mode defaults them off; the
        # fixture opts in explicitly so the full compile/approve path is
        # testable without external provider credentials.
        allow_local_tools=True,
    )
    values.update(overrides)
    return Config(**values)


def _dev_config(root: Path, *, legacy: bool = False) -> Config:
    tokens = {token: _SCOPES[role] for role, token in _TOKENS.items()}
    api_token = None
    if legacy:
        api_token = _LEGACY_TOKEN
        tokens[api_token] = ALL_SCOPES
    return Config(
        db_path=root / "guardian.db",
        master=MASTER,
        api_token=api_token,
        host="127.0.0.1",
        port=0,
        tokens=tokens,
    )


# -- handler-level checks (no socket needed) -------------------------------- #


class _FakeConnection:
    def __init__(self, cert: dict[str, Any] | None):
        self._cert = cert

    def getpeercert(self) -> dict[str, Any] | None:
        return self._cert


def _auth_check(
    config: Config,
    authorization: str | None,
    cert: dict[str, Any] | None = None,
    scope: str = SCOPE_READ,
) -> tuple[int, str]:
    """Exercise the real handler auth path, returning (status, error code)."""
    handler = object.__new__(make_handler(object(), config))
    handler.headers = {"Authorization": authorization} if authorization is not None else {}
    handler.connection = _FakeConnection(cert)
    try:
        peer_identity = handler._extract_peer_identity()
        handler._check_auth(scope, peer_identity)
    except ServiceError as exc:
        return exc.status, exc.code
    return 200, "ok"


class Phase7DevAndAuthTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory(prefix="aegis-phase7-unit-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def test_dev_mode_keeps_legacy_behavior(self) -> None:
        dev = _dev_config(self.root, legacy=True)
        # Tolerant prefix parsing: a raw token still works in dev mode.
        self.assertEqual(
            _auth_check(dev, _TOKENS["brain"], scope=SCOPE_INTENT), (200, "ok")
        )
        # Role separation is unchanged.
        self.assertEqual(
            _auth_check(dev, f"Bearer {_TOKENS['brain']}", scope=SCOPE_APPROVAL),
            (403, "insufficient_scope"),
        )
        # The legacy all-scopes token still works in dev mode.
        self.assertEqual(
            _auth_check(dev, f"Bearer {_LEGACY_TOKEN}", scope=SCOPE_APPROVAL),
            (200, "ok"),
        )
        # No tokens configured still means no auth (dev only).
        open_config = Config(
            db_path=self.root / "open.db",
            master=MASTER,
            api_token=None,
            host="127.0.0.1",
            port=0,
        )
        self.assertEqual(
            _auth_check(open_config, "Bearer anything", scope=SCOPE_APPROVAL),
            (200, "ok"),
        )

    def test_identity_requires_client_certificate(self) -> None:
        config = _identity_config(self.root, _cert_fixture())
        self.assertEqual(
            _auth_check(config, f"Bearer {_TOKENS['brain']}", cert=None),
            (401, "identity_required"),
        )

    def test_identity_mismatch_and_san_selection(self) -> None:
        fixture = _cert_fixture()
        config = _identity_config(self.root, fixture)
        # Valid brain token, but an approver client certificate.
        self.assertEqual(
            _auth_check(
                config, f"Bearer {_TOKENS['brain']}", cert=_peer_cert(_role_sans("approver"))
            ),
            (403, "identity_mismatch"),
        )
        # URI SAN wins when a certificate carries both URI and DNS SANs.
        self.assertEqual(
            _auth_check(
                config,
                f"Bearer {_TOKENS['brain']}",
                cert=_peer_cert([("DNS", "not-the-principal.test"), ("URI", _IDENTITIES["brain"])]),
            ),
            (200, "ok"),
        )
        # DNS SAN fallback works when that is the configured principal.
        dns_config = _identity_config(
            self.root,
            fixture,
            token_identities={
                _TOKENS["brain"]: "brain.local.test",
                _TOKENS["approver"]: _IDENTITIES["approver"],
                _TOKENS["executor"]: _IDENTITIES["executor"],
            },
        )
        self.assertEqual(
            _auth_check(
                dns_config,
                f"Bearer {_TOKENS['brain']}",
                cert=_peer_cert([("DNS", "brain.local.test")]),
            ),
            (200, "ok"),
        )

    def test_identity_mode_keeps_scope_enforcement(self) -> None:
        config = _identity_config(self.root, _cert_fixture())
        self.assertEqual(
            _auth_check(
                config,
                f"Bearer {_TOKENS['brain']}",
                cert=_peer_cert(_role_sans("brain")),
                scope=SCOPE_APPROVAL,
            ),
            (403, "insufficient_scope"),
        )
        self.assertEqual(
            _auth_check(
                config,
                f"Bearer {_TOKENS['executor']}",
                cert=_peer_cert(_role_sans("executor")),
                scope=SCOPE_INTENT,
            ),
            (403, "insufficient_scope"),
        )
        self.assertEqual(
            _auth_check(
                config,
                f"Bearer {_TOKENS['approver']}",
                cert=_peer_cert(_role_sans("approver")),
                scope=SCOPE_APPROVAL,
            ),
            (200, "ok"),
        )

    def test_identity_mode_requires_strict_bearer(self) -> None:
        config = _identity_config(self.root, _cert_fixture())
        cert = _peer_cert(_role_sans("brain"))
        for header in (
            _TOKENS["brain"],
            "Bearer ",
            "bearer " + _TOKENS["brain"],
            "Bearer " + _TOKENS["brain"] + " extra",
        ):
            with self.subTest(header_prefix=header[:12]):
                self.assertEqual(
                    _auth_check(config, header, cert=cert), (401, "unauthorized")
                )

    def test_startup_validation_fails_closed(self) -> None:
        fixture = _cert_fixture()
        valid = _identity_config(self.root, fixture)
        valid.validate_identity_config()

        bad_configs = {
            "legacy_token": replace(valid, api_token=_LEGACY_TOKEN),
            "all_scope_token": replace(
                valid, tokens={**valid.tokens, _LEGACY_TOKEN: ALL_SCOPES}
            ),
            "missing_role_identity": replace(
                valid,
                token_identities={
                    token: identity
                    for token, identity in valid.token_identities.items()
                    if token != _TOKENS["approver"]
                },
            ),
            "missing_tls": replace(valid, tls_key=None),
            "unsupported_source": replace(valid, identity_source="oidc"),
            "no_tokens": replace(valid, tokens={}, token_identities={}),
            "unknown_mode": replace(valid, auth_mode="other"),
        }
        for name, config in bad_configs.items():
            with self.subTest(case=name):
                with self.assertRaises(RuntimeError) as caught:
                    config.validate_identity_config()
                message = str(caught.exception)
                for secret in (*_TOKENS.values(), *_IDENTITIES.values()):
                    self.assertNotIn(secret, message)

        dev = replace(
            valid,
            auth_mode=AUTH_MODE_DEV,
            identity_source=None,
            api_token=_LEGACY_TOKEN,
            token_identities={},
            tls_cert=None,
            tls_key=None,
            tls_ca=None,
        )
        dev.validate_identity_config()  # dev mode is unchanged


# -- real mTLS HTTPS server -------------------------------------------------- #


class Phase7IdentityE2ETest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.fixture = _cert_fixture()
        cls.temp = tempfile.TemporaryDirectory(prefix="aegis-phase7-e2e-")
        cls.root = Path(cls.temp.name)
        cls.config = _identity_config(cls.root, cls.fixture)
        cls.config.validate_identity_config()
        cls.app = GuardianApp(cls.config)
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(cls.app, cls.config))
        cls.server.socket = _tls_context(cls.config).wrap_socket(
            cls.server.socket, server_side=True
        )
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.port = cls.server.server_address[1]

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)
        cls.temp.cleanup()

    def _context(self, role: str | None = None) -> ssl.SSLContext:
        context = ssl.create_default_context(cafile=str(self.fixture.ca))
        if role is not None:
            context.load_cert_chain(
                certfile=str(self.fixture.clients[role]),
                keyfile=str(self.fixture.client_keys[role]),
            )
        return context

    def _request(
        self,
        method: str,
        path: str,
        token: str,
        role: str | None,
        body: dict[str, Any] | None = None,
    ) -> tuple[int, dict[str, Any]]:
        connection = http.client.HTTPSConnection(
            "127.0.0.1", self.port, context=self._context(role), timeout=10
        )
        headers = {"Authorization": f"Bearer {token}"}
        payload = json.dumps(body).encode("utf-8") if body is not None else None
        if payload is not None:
            headers["Content-Type"] = "application/json"
        try:
            connection.request(method, path, body=payload, headers=headers)
            response = connection.getresponse()
            raw = response.read()
            return response.status, json.loads(raw) if raw else {}
        finally:
            connection.close()

    def test_correct_client_cert_reaches_scoped_route(self) -> None:
        status, payload = self._request("GET", "/healthz", _TOKENS["brain"], "brain")
        self.assertEqual(status, 200, payload)
        self.assertTrue(payload["ok"])
        self.assertEqual(payload["service"], "guardian")

    def test_mission_control_shell_loads_with_cert_without_bearer(self) -> None:
        """The static shell loads from a certificated browser; data still needs a token."""
        connection = http.client.HTTPSConnection(
            "127.0.0.1", self.port, context=self._context("approver"), timeout=10
        )
        try:
            connection.request("GET", "/ui")
            response = connection.getresponse()
            raw = response.read()
            self.assertEqual(response.status, 200)
            self.assertIn(b"AEGIS \xc2\xb7 MISSION CONTROL", raw)

            connection.request("GET", "/mission-control/state")
            response = connection.getresponse()
            response.read()
            self.assertEqual(response.status, 401)
        finally:
            connection.close()

    def test_no_client_cert_fails_tls_handshake(self) -> None:
        connection = http.client.HTTPSConnection(
            "127.0.0.1", self.port, context=self._context(), timeout=10
        )
        try:
            with self.assertRaises((ssl.SSLError, OSError)):
                connection.request(
                    "GET",
                    "/healthz",
                    headers={"Authorization": f"Bearer {_TOKENS['brain']}"},
                )
                connection.getresponse()
        finally:
            connection.close()

    def test_wrong_client_cert_is_denied(self) -> None:
        status, payload = self._request("GET", "/healthz", _TOKENS["brain"], "approver")
        self.assertEqual(status, 403, payload)
        self.assertEqual(payload["error"], "identity_mismatch")

    def test_scoped_routes_still_enforced_over_https(self) -> None:
        status, payload = self._request(
            "POST", "/approvals", _TOKENS["brain"], "brain", body={}
        )
        self.assertEqual(status, 403, payload)
        self.assertEqual(payload["reason"], "insufficient_scope")

        status, payload = self._request(
            "POST", "/intents/compile", _TOKENS["executor"], "executor", body={}
        )
        self.assertEqual(status, 403, payload)
        self.assertEqual(payload["reason"], "insufficient_scope")

    def test_ledger_verification_after_identity_requests(self) -> None:
        proposal = {
            "run_id": f"run-phase7-{uuid.uuid4().hex}",
            "agent_id": "user-1",
            "tool": "news.get_latest",
            "action_class": "read",
            "args": {},
            "target": "news:latest",
        }
        status, compiled = self._request(
            "POST", "/intents/compile", _TOKENS["brain"], "brain", body=proposal
        )
        self.assertEqual(status, 201, compiled)
        status, verification = self._request(
            "GET", "/ledger/verify", _TOKENS["brain"], "brain"
        )
        self.assertEqual(status, 200, verification)
        self.assertTrue(verification["ok"])


if __name__ == "__main__":
    unittest.main()
