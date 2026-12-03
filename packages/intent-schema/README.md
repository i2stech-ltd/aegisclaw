# `@aegis/intent-schema`

The canonical intent contract shared by the Brain (TypeScript) and the Guardian (Python).

An **intent** is the only thing the AI is allowed to propose. It is not a tool call — it is a
description of a proposed action that can be hashed, reviewed by a human, and bound to a capability.

## Canonicalization rules

Both implementations must produce identical bytes:

1. Object keys sorted by **Unicode code point**.
2. No insignificant whitespace.
3. Strings emitted as raw UTF-8 (`ensure_ascii=False` in Python).
4. **Integers only** — floats are rejected to avoid cross-language formatting drift.
5. No lone surrogates, no NaN/Infinity.

## Required fields

`schema_version`, `run_id`, `agent_id`, `tool`, `action_class`, `args`, `target`,
`risk`, `policy_version`, `nonce`, `issued_at`, `expiry`.

Unknown fields are rejected: they would create hash ambiguity.

`risk` ∈ `low | medium | high | critical`. `nonce` is 32 lowercase hex chars.
`expiry` must be greater than `issued_at`.

## Usage

```python
from intent_schema import canonicalize, intent_hash, validate_intent

intent = validate_intent(raw)
digest = intent_hash(intent)
```

```js
import { validateIntent, intentHash } from "@aegis/intent-schema";

const intent = validateIntent(raw);
const digest = intentHash(intent);
```

The frozen expected bytes/hash live in `../trust-protocol/test-vectors.json`.
