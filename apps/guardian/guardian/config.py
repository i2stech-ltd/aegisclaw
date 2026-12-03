"""Guardian configuration. All secrets are process-local; never log them."""

from __future__ import annotations

import os
import secrets
import sys
from dataclasses import dataclass, field
from pathlib import Path

from .anchoring import AnchorConfig
from .notifications import WebhookConfig

SCOPE_READ = "read"
SCOPE_INTENT = "intent:write"
SCOPE_APPROVAL = "approval:write"
SCOPE_EXECUTION = "execution:write"
SCOPE_PROVIDER_AUTH = "provider:auth"
SCOPE_REVOCATION = "revocation:write"
SCOPE_VERIFY_READ = "verify:read"
ALL_SCOPES = frozenset(
    {
        SCOPE_READ,
        SCOPE_INTENT,
        SCOPE_APPROVAL,
        SCOPE_EXECUTION,
        SCOPE_PROVIDER_AUTH,
        SCOPE_REVOCATION,
        SCOPE_VERIFY_READ,
    }
)

SERVICE_VERSION = "1.0.0-rc.1"

AUTH_MODE_DEV = "dev"
AUTH_MODE_IDENTITY = "identity"
IDENTITY_SOURCE_MTLS = "mtls"


@dataclass(frozen=True)
class Config:
    db_path: Path
    master: bytes
    api_token: str | None
    host: str
    port: int
    default_ttl: int = 300
    max_ttl: int = 900
    tokens: dict[str, frozenset[str]] = field(default_factory=dict)
    providers_config: Path | None = None
    policy_config: Path | None = None
    autonomy_config: Path | None = None
    anchor: AnchorConfig | None = None
    approval_webhook: WebhookConfig | None = None
    # Opt-in identity-bound mode. Defaults preserve all legacy dev behavior.
    auth_mode: str = AUTH_MODE_DEV
    identity_source: str | None = None
    token_identities: dict[str, str] = field(default_factory=dict)
    tls_cert: str | None = None
    tls_key: str | None = None
    tls_ca: str | None = None
    # Exact browser-extension origins allowed to use the verify-only CORS path.
    companion_origins: frozenset[str] = frozenset()
    # Deterministic local tools exist so the gate can be exercised offline.
    # They must never be present in a production (identity-mode) registry
    # unless an operator explicitly opts in for a controlled migration.
    # None means "derive from auth_mode" and is resolved in __post_init__.
    allow_local_tools: bool | None = None

    def __post_init__(self) -> None:
        if self.allow_local_tools is None:
            # Dev mode retains offline tools; identity mode is production and
            # fails closed with real adapters only.
            object.__setattr__(
                self, "allow_local_tools", self.auth_mode != AUTH_MODE_IDENTITY
            )

    def scopes_for(self, token: str | None) -> frozenset[str] | None:
        """None means no auth configured; empty frozenset means invalid token."""
        effective = self.tokens
        if not effective and self.api_token:
            effective = {self.api_token: ALL_SCOPES}  # direct Config construction
        if not effective:
            return None
        if token is None:
            return frozenset()
        return effective.get(token, frozenset())

    def validate_identity_config(self) -> None:
        """Fail closed before binding when identity-bound auth is requested.

        Never includes token, certificate or identity values in error messages.
        """
        if self.auth_mode not in (AUTH_MODE_DEV, AUTH_MODE_IDENTITY):
            raise RuntimeError("AEGIS_AUTH_MODE must be 'dev' or 'identity'")
        if self.auth_mode != AUTH_MODE_IDENTITY:
            return
        if self.identity_source != IDENTITY_SOURCE_MTLS:
            raise RuntimeError("AEGIS_IDENTITY_SOURCE must be 'mtls' in identity mode")
        if not (self.tls_cert and self.tls_key and self.tls_ca):
            raise RuntimeError(
                "identity mode requires AEGIS_TLS_CERT, AEGIS_TLS_KEY and AEGIS_TLS_CA"
            )
        if self.api_token:
            raise RuntimeError("AEGIS_API_TOKEN is not allowed in identity mode")
        if not self.tokens:
            raise RuntimeError("identity mode requires at least one scoped role token")
        if any(scopes == ALL_SCOPES for scopes in self.tokens.values()):
            raise RuntimeError("identity mode rejects all-scope tokens")
        if any(not self.token_identities.get(token) for token in self.tokens):
            raise RuntimeError(
                "identity mode requires a non-empty expected identity for every "
                "configured role token (AEGIS_BRAIN_IDENTITY, "
                "AEGIS_APPROVER_IDENTITY, AEGIS_EXECUTOR_IDENTITY, "
                "AEGIS_COMPANION_IDENTITY)"
            )


def validate_identity_config(config: Config) -> None:
    """Module-level form of :meth:`Config.validate_identity_config`."""
    config.validate_identity_config()


def _env_path(name: str) -> Path | None:
    raw = os.environ.get(name)
    if not raw:
        return None
    path = Path(raw).expanduser()
    return path if path.is_absolute() else Path.cwd() / path


def load_config() -> Config:
    raw = os.environ.get("AEGIS_MASTER_KEY_HEX")
    if raw:
        try:
            master = bytes.fromhex(raw)
        except ValueError as exc:
            raise RuntimeError("AEGIS_MASTER_KEY_HEX must be hexadecimal") from exc
        if len(master) < 32:
            raise RuntimeError("AEGIS_MASTER_KEY_HEX must be at least 32 bytes")
    else:
        master = secrets.token_bytes(32)
        print(
            "WARNING: AEGIS_MASTER_KEY_HEX not set — using an ephemeral key. "
            "Capabilities will not survive a restart.",
            file=sys.stderr,
        )

    db_path = Path(os.environ.get("AEGIS_DB_PATH", "guardian.db")).expanduser()
    if not db_path.is_absolute():
        db_path = Path.cwd() / db_path
    db_path.parent.mkdir(parents=True, exist_ok=True)

    # Role-scoped tokens. A Brain token must NEVER carry approval:write.
    tokens: dict[str, frozenset[str]] = {}
    legacy = os.environ.get("AEGIS_API_TOKEN") or None
    if legacy:
        tokens[legacy] = ALL_SCOPES  # backward-compatible master token
    brain = os.environ.get("AEGIS_BRAIN_TOKEN")
    approver = os.environ.get("AEGIS_APPROVER_TOKEN")
    executor = os.environ.get("AEGIS_EXECUTOR_TOKEN")
    if brain:
        # The Brain compiles intents, requests provider Connect Links, asks the
        # Guardian to execute them and requests revocations, but must NEVER mint
        # its own approval. Revocation authority stays with this one Brain token;
        # approver/executor tokens are deliberately not granted it.
        tokens[brain] = frozenset(
            {
                SCOPE_READ,
                SCOPE_INTENT,
                SCOPE_EXECUTION,
                SCOPE_PROVIDER_AUTH,
                SCOPE_REVOCATION,
                SCOPE_VERIFY_READ,
            }
        )
    if approver:
        tokens[approver] = frozenset({SCOPE_READ, SCOPE_APPROVAL, SCOPE_VERIFY_READ})
    if executor:
        tokens[executor] = frozenset({SCOPE_READ, SCOPE_EXECUTION, SCOPE_VERIFY_READ})

    companion = os.environ.get("AEGIS_COMPANION_TOKEN")
    if companion:
        # A companion token is verify-only. A collision with another role would
        # either widen it or silently narrow that role, so fail closed.
        if companion in tokens:
            raise RuntimeError(
                "AEGIS_COMPANION_TOKEN must be distinct from other role tokens"
            )
        tokens[companion] = frozenset({SCOPE_VERIFY_READ})

    # Exact extension origins; never a wildcard, prefix or suffix comparison.
    companion_origins = frozenset(
        origin.strip()
        for origin in (os.environ.get("AEGIS_COMPANION_ORIGINS") or "").split(",")
        if origin.strip()
    )

    # Expected mTLS principals, keyed by the same role token values. Empty
    # values are kept for configured tokens so validation can reject them.
    token_identities: dict[str, str] = {}
    for token, env_name in (
        (brain, "AEGIS_BRAIN_IDENTITY"),
        (approver, "AEGIS_APPROVER_IDENTITY"),
        (executor, "AEGIS_EXECUTOR_IDENTITY"),
        (companion, "AEGIS_COMPANION_IDENTITY"),
    ):
        if token:
            token_identities[token] = os.environ.get(env_name) or ""

    auth_mode = os.environ.get("AEGIS_AUTH_MODE", AUTH_MODE_DEV) or AUTH_MODE_DEV

    # Dev mode keeps the deterministic local tools by default so the complete
    # compile -> approve -> execute path runs without external credentials.
    # Identity mode is the production contract: fail closed with real provider
    # adapters only. An explicit opt-in is available for controlled migration.
    allow_local_tools_raw = os.environ.get("AEGIS_ALLOW_LOCAL_TOOLS")
    if allow_local_tools_raw is None:
        allow_local_tools = auth_mode != AUTH_MODE_IDENTITY
    else:
        allow_local_tools = allow_local_tools_raw.strip().lower() in {
            "1", "true", "yes", "on"
        }

    return Config(
        db_path=db_path,
        master=master,
        api_token=legacy,
        host=os.environ.get("AEGIS_HOST", "127.0.0.1"),
        port=int(os.environ.get("AEGIS_PORT", "8787")),
        default_ttl=int(os.environ.get("AEGIS_DEFAULT_TTL", "300")),
        max_ttl=int(os.environ.get("AEGIS_MAX_TTL", "900")),
        tokens=tokens,
        providers_config=_env_path("AEGIS_PROVIDERS_JSON"),
        policy_config=_env_path("AEGIS_POLICY_JSON"),
        autonomy_config=_env_path("AEGIS_AUTONOMY_JSON"),
        anchor=AnchorConfig.from_env(),
        approval_webhook=WebhookConfig.from_env(),
        auth_mode=auth_mode,
        identity_source=os.environ.get("AEGIS_IDENTITY_SOURCE") or None,
        token_identities=token_identities,
        tls_cert=_env_path("AEGIS_TLS_CERT"),
        tls_key=_env_path("AEGIS_TLS_KEY"),
        tls_ca=_env_path("AEGIS_TLS_CA"),
        companion_origins=companion_origins,
        allow_local_tools=allow_local_tools,
    )
