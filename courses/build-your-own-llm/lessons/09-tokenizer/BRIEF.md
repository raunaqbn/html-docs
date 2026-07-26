# Build the tokenizer as a separate learned system

Teaching job: Start from UTF-8 bytes, train byte-pair merges, and make encode/decode behavior explicit and testable.

Evidence: ev_69a066b80a6c5222b0aa, ev_0ff37a2e8aefe128f33b, ev_cbff00a40ec78f6b9469

Build gate: Implement get_stats and merge without reading the solution.
