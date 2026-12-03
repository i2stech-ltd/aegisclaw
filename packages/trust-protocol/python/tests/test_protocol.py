"""Enforcement tests: capabilities, attenuation and the tamper-evident ledger."""

import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / "packages" / "intent-schema" / "python"))
sys.path.insert(0, str(ROOT / "packages" / "trust-protocol" / "python"))

from trust_protocol import (  # noqa: E402
    GENESIS_ROOT,
    append_entry,
    attenuate_capability,
    issue_capability,
    verify_capability,
    verify_ledger,
)

VECTORS = json.loads(
    (ROOT / "packages" / "trust-protocol" / "test-vectors.json").read_text(encoding="utf-8")
)
MASTER = bytes.fromhex(VECTORS["master_hex"])
INTENT = VECTORS["intent"]
NOW = VECTORS["verify"]["now"]


class CapabilityTests(unittest.TestCase):
    def test_frozen_capability_and_verification(self):
        capability = issue_capability(MASTER, INTENT)
        self.assertEqual(capability, VECTORS["capability"])
        self.assertEqual(
            verify_capability(MASTER, capability, INTENT, now=NOW),
            {"ok": True, "reason": "ok"},
        )

    def test_expired_capability_denied(self):
        self.assertEqual(
            verify_capability(MASTER, VECTORS["capability"], INTENT, now=INTENT["expiry"] + 1),
            VECTORS["expired_verify"],
        )

    def test_payload_swap_denied(self):
        """Prompt injection swapping an argument must fail the hash binding."""
        swapped = copy.deepcopy(INTENT)
        swapped["args"]["to"] = "attacker@evil.test"
        result = verify_capability(MASTER, VECTORS["capability"], swapped, now=NOW)
        self.assertFalse(result["ok"])
        self.assertEqual(result["reason"], "identifier_mismatch")

    def test_caveat_tampering_denied(self):
        tampered = copy.deepcopy(VECTORS["capability"])
        for caveat in tampered["caveats"]:
            if caveat["k"] == "target":
                caveat["v"] = "gmail:attacker@evil.test"
        result = verify_capability(MASTER, tampered, INTENT, now=NOW)
        self.assertFalse(result["ok"])
        self.assertEqual(result["reason"], "bad_signature")

    def test_wrong_master_secret_denied(self):
        result = verify_capability(b"b" * 32, VECTORS["capability"], INTENT, now=NOW)
        self.assertFalse(result["ok"])
        self.assertEqual(result["reason"], "bad_signature")

    def test_attenuation_adds_restriction_without_secret(self):
        narrowed = attenuate_capability(
            VECTORS["capability"], {"k": "target_domain", "v": "example.com"}
        )
        self.assertNotEqual(narrowed["signature"], VECTORS["capability"]["signature"])
        self.assertTrue(verify_capability(MASTER, narrowed, INTENT, now=NOW)["ok"])

    def test_cannot_loosen_base_caveat_by_attenuation(self):
        with self.assertRaises(ValueError):
            attenuate_capability(VECTORS["capability"], {"k": "expiry", "v": 9_999_999_999})

    def test_attenuation_cannot_disable_single_use(self):
        with self.assertRaises(ValueError):
            attenuate_capability(VECTORS["capability"], {"k": "single_use", "v": False})

    def test_duplicate_caveat_denied(self):
        duplicated = copy.deepcopy(VECTORS["capability"])
        duplicated["caveats"].append({"k": "nonce", "v": INTENT["nonce"]})
        result = verify_capability(MASTER, duplicated, INTENT, now=NOW)
        self.assertFalse(result["ok"])
        self.assertEqual(result["reason"], "duplicate_or_unknown_caveat")


class LedgerTests(unittest.TestCase):
    def test_frozen_ledger(self):
        entries = []
        for payload in VECTORS["ledger_payloads"]:
            entries = append_entry(entries, payload)
        self.assertEqual(entries, VECTORS["ledger"])
        self.assertTrue(verify_ledger(entries)["ok"])
        self.assertEqual(verify_ledger(entries)["head"], VECTORS["ledger"][-1]["root"])
        self.assertEqual(VECTORS["ledger"][0]["prev_root"], GENESIS_ROOT)

    def test_empty_ledger_is_valid(self):
        self.assertTrue(verify_ledger([])["ok"])

    def test_payload_tampering_detected(self):
        entries = copy.deepcopy(VECTORS["ledger"])
        entries[0]["payload"]["decision"] = "approved"
        self.assertFalse(verify_ledger(entries)["ok"])

    def test_removed_entry_detected(self):
        self.assertFalse(verify_ledger(VECTORS["ledger"][1:])["ok"])

    def test_reordering_detected(self):
        self.assertFalse(verify_ledger(list(reversed(VECTORS["ledger"])))["ok"])


if __name__ == "__main__":
    unittest.main()
