"""Generate the frozen cross-language contract vectors.

Run: python scripts/generate-vectors.py
Then verify with: node scripts/check-vectors.mjs
Do not edit test-vectors.json by hand — regenerate and re-verify instead.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "packages" / "intent-schema" / "python"))
sys.path.insert(0, str(ROOT / "packages" / "trust-protocol" / "python"))

from intent_schema import canonicalize, intent_hash  # noqa: E402
from trust_protocol import (  # noqa: E402
    GENESIS_ROOT,
    append_entry,
    attenuate_capability,
    issue_capability,
    verify_capability,
)

MASTER_HEX = "61" * 32

INTENT = {
    "schema_version": "aegis.intent/v1",
    "run_id": "run_01J9ZQ3M5K7P",
    "agent_id": "user_42",
    "tool": "composio.gmail_send_email",
    "action_class": "external_write",
    "args": {
        "to": "operator@example.com",
        "subject": "Q3 report — café",
        "attachments": ["a.pdf", "b.pdf"],
    },
    "target": "gmail:operator@example.com",
    "risk": "high",
    "policy_version": "policy-v1",
    "nonce": "0f1e2d3c4b5a69788796a5b4c3d2e1f0",
    "issued_at": 1_700_000_000,
    "expiry": 1_700_000_300,
}

NOW = 1_700_000_100

TAMPERED_INTENT = {**INTENT, "args": {**INTENT["args"], "to": "attacker@evil.test"}}

PAYMENT_INTENT = {
    **INTENT,
    "run_id": "run_payment_01",
    "tool": "composio.payment_send",
    "action_class": "critical",
    "args": {"to": "vendor@example.com", "amount": 500},
    "target": "bank:vendor@example.com",
    "risk": "critical",
    "nonce": "a1b2c3d4e5f60718293a4b5c6d7e8f90",
}

LEDGER_PAYLOADS = [
    {"kind": "intent", "intent_hash": intent_hash(INTENT)},
    {"kind": "approval", "decision": "approved", "approver": "user_42"},
]


def main() -> None:
    master = bytes.fromhex(MASTER_HEX)
    capability = issue_capability(master, INTENT)
    ledger = []
    for payload in LEDGER_PAYLOADS:
        ledger = append_entry(ledger, payload)

    tampered_capability = {
        **capability,
        "caveats": [
            {**caveat, "v": "gmail:attacker@evil.test"} if caveat["k"] == "target" else caveat
            for caveat in capability["caveats"]
        ],
    }

    payment_capability = issue_capability(master, PAYMENT_INTENT)
    amount_ok = attenuate_capability(payment_capability, {"k": "max_amount", "v": 500})
    amount_too_low = attenuate_capability(payment_capability, {"k": "max_amount", "v": 100})
    domain_ok = attenuate_capability(payment_capability, {"k": "target_domain", "v": "example.com"})
    domain_bad = attenuate_capability(payment_capability, {"k": "target_domain", "v": "evil.test"})

    vectors = {
        "meta": {
            "name": "trustclaw-aegis-cross-language-contract",
            "version": 1,
            "note": "Both language implementations must reproduce every field exactly.",
        },
        "master_hex": MASTER_HEX,
        "genesis_root": GENESIS_ROOT,
        "intent": INTENT,
        "canonical": canonicalize(INTENT),
        "intent_hash": intent_hash(INTENT),
        "capability": capability,
        "verify": {"now": NOW, **verify_capability(master, capability, INTENT, now=NOW)},
        "expired_verify": verify_capability(
            master, capability, INTENT, now=INTENT["expiry"] + 1
        ),
        "tampered_intent_verify": verify_capability(
            master, capability, TAMPERED_INTENT, now=NOW
        ),
        "tampered_capability_verify": verify_capability(
            master, tampered_capability, INTENT, now=NOW
        ),
        "payment_intent": PAYMENT_INTENT,
        "payment_capability": payment_capability,
        "attenuated": {
            "amount_ok_capability": amount_ok,
            "amount_ok_verify": verify_capability(master, amount_ok, PAYMENT_INTENT, now=NOW),
            "amount_too_low_verify": verify_capability(
                master, amount_too_low, PAYMENT_INTENT, now=NOW
            ),
            "domain_ok_verify": verify_capability(master, domain_ok, PAYMENT_INTENT, now=NOW),
            "domain_bad_verify": verify_capability(master, domain_bad, PAYMENT_INTENT, now=NOW),
        },
        "ledger_payloads": LEDGER_PAYLOADS,
        "ledger": ledger,
    }

    out = ROOT / "packages" / "trust-protocol" / "test-vectors.json"
    out.write_text(json.dumps(vectors, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
