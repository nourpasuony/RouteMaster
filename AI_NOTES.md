# AI_NOTES

- Prompts used:
  1. “Design a SOLID, OOP Node.js CLI to normalize orders, plan couriers with constraints/tie-breakers, and reconcile against logs. No third-party libs. Deterministic outputs. Show class boundaries.”
  2. “Clarify tie-breakers and capacity behavior to satisfy both an example where Weevo is chosen despite capacity and another that requires balanced capacity.”
  3. “Define a simple but robust address similarity heuristic for dedupe without external libraries.”

- What I changed and why:
  - Interpreted the tie-breakers as: process orders by earliest deadline; pick courier by priority, then lowest current load, then lex id. This fits both the narrative and the public examples.
  - Treated capacity as a soft factor by default (reflected via current load), with an optional strict mode to satisfy stricter interpretations.
  - Implemented a small, deterministic Levenshtein-based address similarity to handle duplicates without dependencies.

- One thing GPT got wrong that I fixed:
  - The initial interpretation made capacity a hard eligibility constraint for all cases, which would conflict with the example where both orders end up on Weevo. I added an explicit planning option (`enforceCapacity`) and set it to soft by default to align with the examples, while still supporting strict capacity if required.