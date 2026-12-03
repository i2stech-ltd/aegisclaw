"""Contract tests for canonical intent serialization (Python / Guardian side)."""

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / "packages" / "intent-schema" / "python"))
sys.path.insert(0, str(ROOT / "packages" / "trust-protocol" / "python"))

from intent_schema import (  # noqa: E402
    SCHEMA_VERSION,
    ContractError,
    canonicalize,
    intent_hash,
    validate_intent,
)

VECTORS = json.loads(
    (ROOT / "packages" / "trust-protocol" / "test-vectors.json").read_text(encoding="utf-8")
)


class CanonicalizationTests(unittest.TestCase):
    def test_keys_are_sorted_by_code_point(self):
        self.assertEqual(canonicalize({"b": 1, "a": 2, "é": 3}), '{"a":2,"b":1,"é":3}')

    def test_no_insignificant_whitespace(self):
        self.assertEqual(canonicalize({"a": [1, 2, {"b": True}]}), '{"a":[1,2,{"b":true}]}')

    def test_floats_are_rejected(self):
        with self.assertRaises(ContractError):
            canonicalize({"amount": 1.5})

    def test_lone_surrogates_are_rejected(self):
        with self.assertRaises(ContractError):
            canonicalize("\ud800")

    def test_non_string_keys_are_rejected(self):
        with self.assertRaises(ContractError):
            canonicalize({1: "x"})


class ValidationTests(unittest.TestCase):
    def setUp(self):
        self.intent = dict(VECTORS["intent"])

    def test_valid_intent_passes(self):
        self.assertEqual(validate_intent(self.intent)["schema_version"], SCHEMA_VERSION)

    def test_unknown_field_rejected(self):
        self.intent["extra"] = "nope"
        with self.assertRaises(ContractError):
            validate_intent(self.intent)

    def test_missing_field_rejected(self):
        del self.intent["nonce"]
        with self.assertRaises(ContractError):
            validate_intent(self.intent)

    def test_bad_nonce_rejected(self):
        self.intent["nonce"] = "XYZ"
        with self.assertRaises(ContractError):
            validate_intent(self.intent)

    def test_bad_risk_rejected(self):
        self.intent["risk"] = "probably-fine"
        with self.assertRaises(ContractError):
            validate_intent(self.intent)

    def test_expiry_before_issued_at_rejected(self):
        self.intent["expiry"] = self.intent["issued_at"] - 1
        with self.assertRaises(ContractError):
            validate_intent(self.intent)

    def test_float_timestamp_rejected(self):
        self.intent["issued_at"] = 1_700_000_000.5
        with self.assertRaises(ContractError):
            validate_intent(self.intent)


class VectorTests(unittest.TestCase):
    def test_frozen_canonical_form(self):
        self.assertEqual(canonicalize(VECTORS["intent"]), VECTORS["canonical"])

    def test_frozen_intent_hash(self):
        self.assertEqual(intent_hash(VECTORS["intent"]), VECTORS["intent_hash"])


if __name__ == "__main__":
    unittest.main()
