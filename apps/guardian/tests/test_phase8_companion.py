"""Phase 8: verify-only browser companion credential, CORS and identity.

All requests are local and deterministic; no provider calls and no secrets are
printed. The tokens below are inert test fixtures.
"""

from __future__ import annotations

import http.client
import json
import os
import sys
import tempfile
import threading
import unittest
from dataclasses import replace
from http.server import ThreadingHTTPServer
from pathlib import Path
from typing import Any
from unittest.mock import patch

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
    load_config,
)
from guardian.service import (  # noqa: E402
    GuardianApp,
    ServiceError,
    make_handler,
    required_scope,
)

MASTER = bytes.fromhex("61" * 32)
COMPANION = "phase8-companion-token"
BRAIN = "phase8-brain-token"
APPROVER = "phase8-approver-token"
EXECUTOR = "phase8-executor-token"
LEGACY = "phase8-legacy-token"
ALLOWED_ORIGIN = "chrome-extension://phase8testid"
OTHER_ALLOWED_ORIGIN = "moz-extension://phase8-test-uuid"
UNKNOWN_ORIGIN = "https://evil.example"
ORIGINS = frozenset({ALLOWED_ORIGIN, OTHER_ALLOWED_ORIGIN})
IDENTITIES = {
    "brain": "spiffe://aegisclaw/phase8-brain",
    "approver": "spiffe://aegisclaw/phase8-approver",
    "executor": "spiffe://aegisclaw/phase8-executor",
    "companion": "spiffe://aegisclaw/phase8-companion",
}
VERIFY_PATHS = ("/ledger/verify", "/anchors/verify")


def _dev_config(root: Path) -> Config:
    tokens: dict[str, frozenset[str]] = {
        BRAIN: frozenset(
            {
                SCOPE_READ,
                SCOPE_INTENT,
                SCOPE_EXECUTION,
                SCOPE_PROVIDER_AUTH,
                SCOPE_REVOCATION,
                SCOPE_VERIFY_READ,
            }
        ),
        APPROVER: frozenset({SCOPE_READ, SCOPE_APPROVAL, SCOPE_VERIFY_READ}),
        EXECUTOR: frozenset({SCOPE_READ, SCOPE_EXECUTION, SCOPE_VERIFY_READ}),
        COMPANION: frozenset({SCOPE_VERIFY_READ}),
        LEGACY: ALL_SCOPES,
    }
    return Config(
        db_path=root / "guardian.db",
        master=MASTER,
        api_token=None,
        host="127.0.0.1",
        port=0,
        tokens=tokens,
        companion_origins=ORIGINS,
    )


def _identity_config(root: Path) -> Config:
    config = _dev_config(root)
    tokens = {
        token: scopes for token, scopes in config.tokens.items() if token != LEGACY
    }
    return replace(
        config,
        tokens=tokens,
        auth_mode=AUTH_MODE_IDENTITY,
        identity_source=IDENTITY_SOURCE_MTLS,
        token_identities={
            BRAIN: IDENTITIES["brain"],
            APPROVER: IDENTITIES["approver"],
            EXECUTOR: IDENTITIES["executor"],
            COMPANION: IDENTITIES["companion"],
        },
        tls_cert="server.pem",
        tls_key="server.key",
        tls_ca="ca.pem",
    )


class CompanionHttpTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory(prefix="aegis-phase8-http-")
        self.addCleanup(self.temp.cleanup)
        self.config = _dev_config(Path(self.temp.name))
        self.server = ThreadingHTTPServer(
            ("127.0.0.1", 0), make_handler(GuardianApp(self.config), self.config)
        )
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self._shutdown)
        self.port = self.server.server_address[1]

    def _shutdown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)

    def request(
        self,
        method: str,
        path: str,
        *,
        token: str | None = None,
        origin: str | None = None,
        body: dict[str, Any] | None = None,
    ) -> tuple[int, dict[str, str], dict[str, Any]]:
        headers: dict[str, str] = {}
        if token is not None:
            headers["Authorization"] = f"Bearer {token}"
        if origin is not None:
            headers["Origin"] = origin
        payload = json.dumps(body).encode("utf-8") if body is not None else None
        if payload is not None:
            headers["Content-Type"] = "application/json"
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            connection.request(method, path, body=payload, headers=headers)
            response = connection.getresponse()
            raw = response.read()
            return (
                response.status,
                dict(response.getheaders()),
                json.loads(raw) if raw else {},
            )
        finally:
            connection.close()

    def test_required_scope_constants_and_routing(self) -> None:
        self.assertEqual(SCOPE_VERIFY_READ, "verify:read")
        self.assertIn(SCOPE_VERIFY_READ, ALL_SCOPES)
        for path in VERIFY_PATHS:
            self.assertEqual(
                required_scope("GET", path + "?unused=1"), SCOPE_VERIFY_READ
            )
        self.assertEqual(required_scope("GET", "/ledger"), SCOPE_READ)
        self.assertEqual(required_scope("GET", "/connections"), SCOPE_READ)
        self.assertEqual(required_scope("POST", "/execute"), SCOPE_EXECUTION)
        self.assertEqual(required_scope("POST", "/intents/compile"), SCOPE_INTENT)

    def test_companion_token_succeeds_on_both_verify_routes(self) -> None:
        for path in VERIFY_PATHS:
            with self.subTest(path=path):
                status, _, payload = self.request("GET", path, token=COMPANION)
                self.assertEqual(status, 200, payload)
                self.assertTrue(payload["ok"])

    def test_companion_token_is_denied_on_non_verify_routes(self) -> None:
        cases: tuple[tuple[str, str], ...] = (
            ("GET", "/ledger"),
            ("GET", "/approvals"),
            ("GET", "/connections?agent_id=user-1"),
            ("GET", "/mission-control/state"),
            ("GET", "/runs/run-1"),
            ("GET", "/anchors"),
            ("POST", "/intents/compile"),
            ("POST", "/approvals"),
            ("POST", "/execute"),
            ("POST", "/ledger/anchor"),
        )
        for method, path in cases:
            with self.subTest(method=method, path=path):
                body = {} if method == "POST" else None
                status, _, payload = self.request(
                    method, path, token=COMPANION, body=body
                )
                self.assertEqual(status, 403, payload)
                self.assertEqual(payload["reason"], "insufficient_scope")

    def test_role_tokens_still_verify(self) -> None:
        for token in (BRAIN, APPROVER, EXECUTOR, LEGACY):
            for path in VERIFY_PATHS:
                with self.subTest(token=token, path=path):
                    status, _, payload = self.request("GET", path, token=token)
                    self.assertEqual(status, 200, payload)
                    self.assertTrue(payload["ok"])

    def test_unknown_cors_origin_gets_no_cors_headers(self) -> None:
        for path in VERIFY_PATHS:
            with self.subTest(path=path):
                status, headers, _ = self.request(
                    "GET", path, token=COMPANION, origin=UNKNOWN_ORIGIN
                )
                self.assertEqual(status, 200)
                self.assertNotIn("Access-Control-Allow-Origin", headers)
                self.assertNotIn("Vary", headers)
                self.assertNotIn("Access-Control-Allow-Methods", headers)

        status, headers, _ = self.request("GET", "/ledger/verify", token=COMPANION)
        self.assertEqual(status, 200)
        self.assertNotIn("Access-Control-Allow-Origin", headers)

    def test_allowed_origin_gets_exact_cors_headers_on_verify_only(self) -> None:
        for path in VERIFY_PATHS:
            with self.subTest(path=path):
                status, headers, _ = self.request(
                    "GET", path, token=COMPANION, origin=ALLOWED_ORIGIN
                )
                self.assertEqual(status, 200)
                self.assertEqual(
                    headers.get("Access-Control-Allow-Origin"), ALLOWED_ORIGIN
                )
                self.assertEqual(headers.get("Vary"), "Origin")
                self.assertEqual(
                    headers.get("Access-Control-Allow-Methods"), "GET, OPTIONS"
                )
                self.assertEqual(
                    headers.get("Access-Control-Allow-Headers"), "Authorization"
                )
                self.assertEqual(headers.get("Access-Control-Max-Age"), "600")

        status, headers, payload = self.request(
            "GET", "/ledger", token=COMPANION, origin=ALLOWED_ORIGIN
        )
        self.assertEqual(status, 403, payload)
        self.assertNotIn("Access-Control-Allow-Origin", headers)
        self.assertNotIn("Vary", headers)

    def test_preflight_is_204_only_for_verify_and_allowlisted_origins(self) -> None:
        for path, origin in (
            ("/ledger/verify", ALLOWED_ORIGIN),
            ("/anchors/verify", OTHER_ALLOWED_ORIGIN),
        ):
            with self.subTest(path=path, origin=origin):
                # No valid token: a preflight must not reach _check_auth.
                status, headers, payload = self.request(
                    "OPTIONS", path, token="not-a-real-token", origin=origin
                )
                self.assertEqual(status, 204, payload)
                self.assertEqual(payload, {})
                self.assertEqual(headers.get("Access-Control-Allow-Origin"), origin)
                self.assertEqual(headers.get("Vary"), "Origin")
                self.assertEqual(
                    headers.get("Access-Control-Allow-Methods"), "GET, OPTIONS"
                )
                self.assertEqual(
                    headers.get("Access-Control-Allow-Headers"), "Authorization"
                )
                self.assertEqual(headers.get("Access-Control-Max-Age"), "600")

        rejected: tuple[tuple[str, str | None], ...] = (
            ("/ledger/verify", UNKNOWN_ORIGIN),
            ("/ledger/verify", None),
            ("/ledger", ALLOWED_ORIGIN),
            ("/anchors", ALLOWED_ORIGIN),
        )
        for path, origin in rejected:
            with self.subTest(path=path, origin=origin):
                status, headers, payload = self.request(
                    "OPTIONS", path, origin=origin
                )
                self.assertEqual(status, 403, payload)
                self.assertNotIn("Access-Control-Allow-Origin", headers)
                self.assertNotIn("Access-Control-Allow-Methods", headers)


class _FakeConnection:
    def __init__(self, cert: dict[str, Any] | None):
        self._cert = cert

    def getpeercert(self) -> dict[str, Any] | None:
        return self._cert


def _peer_cert(uri: str) -> dict[str, Any]:
    return {"subjectAltName": (("URI", uri),)}


def _auth_check(
    config: Config, authorization: str, cert: dict[str, Any] | None, scope: str
) -> tuple[int, str]:
    handler = object.__new__(make_handler(object(), config))
    handler.headers = {"Authorization": authorization}
    handler.connection = _FakeConnection(cert)
    try:
        peer = handler._extract_peer_identity()
        handler._check_auth(scope, peer)
    except ServiceError as exc:
        return exc.status, exc.code
    return 200, "ok"


class CompanionConfigAndIdentityTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory(prefix="aegis-phase8-config-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def test_identity_mode_still_requires_companion_client_certificate(self) -> None:
        config = _identity_config(self.root)
        config.validate_identity_config()
        header = f"Bearer {COMPANION}"
        self.assertEqual(
            _auth_check(config, header, None, SCOPE_VERIFY_READ),
            (401, "identity_required"),
        )
        self.assertEqual(
            _auth_check(
                config,
                header,
                _peer_cert(IDENTITIES["brain"]),
                SCOPE_VERIFY_READ,
            ),
            (403, "identity_mismatch"),
        )
        self.assertEqual(
            _auth_check(
                config,
                header,
                _peer_cert(IDENTITIES["companion"]),
                SCOPE_VERIFY_READ,
            ),
            (200, "ok"),
        )
        # The same identity still cannot use the broader read scope.
        self.assertEqual(
            _auth_check(
                config, header, _peer_cert(IDENTITIES["companion"]), SCOPE_READ
            ),
            (403, "insufficient_scope"),
        )

    def test_startup_validation_requires_companion_identity(self) -> None:
        valid = _identity_config(self.root)
        valid.validate_identity_config()
        identities = valid.token_identities
        for name, token_identities in (
            ("missing", {token: value for token, value in identities.items() if token != COMPANION}),
            ("blank", {**identities, COMPANION: ""}),
        ):
            with self.subTest(case=name):
                with self.assertRaises(RuntimeError) as caught:
                    replace(valid, token_identities=token_identities).validate_identity_config()
                message = str(caught.exception)
                self.assertNotIn(COMPANION, message)
                self.assertNotIn(IDENTITIES["companion"], message)
                self.assertIn("AEGIS_COMPANION_IDENTITY", message)

    def test_load_config_maps_companion_env_exactly(self) -> None:
        env = {
            "AEGIS_MASTER_KEY_HEX": MASTER.hex(),
            "AEGIS_DB_PATH": str(self.root / "loaded.db"),
            "AEGIS_BRAIN_TOKEN": BRAIN,
            "AEGIS_APPROVER_TOKEN": APPROVER,
            "AEGIS_EXECUTOR_TOKEN": EXECUTOR,
            "AEGIS_COMPANION_TOKEN": COMPANION,
            "AEGIS_COMPANION_ORIGINS": f"{ALLOWED_ORIGIN}, {OTHER_ALLOWED_ORIGIN}",
            "AEGIS_BRAIN_IDENTITY": IDENTITIES["brain"],
            "AEGIS_APPROVER_IDENTITY": IDENTITIES["approver"],
            "AEGIS_EXECUTOR_IDENTITY": IDENTITIES["executor"],
            "AEGIS_COMPANION_IDENTITY": IDENTITIES["companion"],
            "AEGIS_AUTH_MODE": AUTH_MODE_IDENTITY,
            "AEGIS_IDENTITY_SOURCE": IDENTITY_SOURCE_MTLS,
            "AEGIS_TLS_CERT": "server.pem",
            "AEGIS_TLS_KEY": "server.key",
            "AEGIS_TLS_CA": "ca.pem",
        }
        with patch.dict(os.environ, env, clear=True):
            config = load_config()
        self.assertEqual(config.tokens[COMPANION], frozenset({SCOPE_VERIFY_READ}))
        for token in (BRAIN, APPROVER, EXECUTOR):
            self.assertIn(SCOPE_VERIFY_READ, config.tokens[token])
        self.assertEqual(config.companion_origins, ORIGINS)
        self.assertEqual(config.token_identities[COMPANION], IDENTITIES["companion"])
        config.validate_identity_config()

    def test_companion_token_cannot_reuse_another_role_token(self) -> None:
        env = {
            "AEGIS_MASTER_KEY_HEX": MASTER.hex(),
            "AEGIS_DB_PATH": str(self.root / "collision.db"),
            "AEGIS_BRAIN_TOKEN": BRAIN,
            "AEGIS_COMPANION_TOKEN": BRAIN,
        }
        with patch.dict(os.environ, env, clear=True):
            with self.assertRaises(RuntimeError) as caught:
                load_config()
        self.assertNotIn(BRAIN, str(caught.exception))


if __name__ == "__main__":
    unittest.main()
