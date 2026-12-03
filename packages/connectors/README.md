# `packages/connectors` — Phase 1

One registry, two sources of tools:

1. **Composio broker** — 1000+ OAuth tools. The Brain sees schemas; the Guardian holds the
   Composio key and brokered sessions and executes only through verified capabilities.
2. **Local adapters** — local integrations behind the same
   `execute(intent, capability)` interface.

Do not reintroduce stub provider endpoints. Every action must flow through the
Guardian's `/execute` path so it is hash-verified and ledgered.
