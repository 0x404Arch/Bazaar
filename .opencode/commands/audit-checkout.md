---
description: Audit checkout, order and stock code for race conditions (no edits)
agent: orchestrator
---

Have reviewer audit the checkout, order and stock code in `server/` against the `checkout-concurrency` skill. Focus: $ARGUMENTS

Check for: one transaction around the whole checkout, row locking, consistent lock order, a database constraint on stock, no external calls while locks are held, and a test that buys the last item twice.

Report findings with file paths. Do not edit anything.
