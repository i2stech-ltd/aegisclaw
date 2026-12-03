"""Guardian entry point. Binds loopback by default; serves the Mission Control UI at /ui."""

from __future__ import annotations

import ssl
import sys
from http.server import ThreadingHTTPServer
from pathlib import Path

_ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(_ROOT / "packages" / "intent-schema" / "python"))
sys.path.insert(0, str(_ROOT / "packages" / "trust-protocol" / "python"))

from guardian.config import (  # noqa: E402
    AUTH_MODE_IDENTITY,
    Config,
    load_config,
    validate_identity_config,
)
from guardian.service import GuardianApp, make_handler  # noqa: E402


def _tls_context(config: Config) -> ssl.SSLContext:
    """Build a client-certificate-verifying context; never logs cert material."""
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.verify_mode = ssl.CERT_REQUIRED
    context.load_verify_locations(cafile=config.tls_ca)
    context.load_cert_chain(certfile=config.tls_cert, keyfile=config.tls_key)
    return context


def main() -> None:
    config = load_config()
    validate_identity_config(config)
    app = GuardianApp(config)
    if config.host not in ("127.0.0.1", "localhost", "::1") and not config.tokens:
        raise SystemExit("refusing non-loopback bind without a configured bearer token")
    server = ThreadingHTTPServer((config.host, config.port), make_handler(app, config))
    if config.auth_mode == AUTH_MODE_IDENTITY:
        server.socket = _tls_context(config).wrap_socket(server.socket, server_side=True)
    print(f"guardian listening on {config.host}:{config.port} (db={config.db_path})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
