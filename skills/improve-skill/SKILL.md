---
name: improve-skill
description: Refine guidance after durable owner feedback, verified failure or demonstrated improvement.
---
The discovering agent owns the correction. Identify the decision that would have changed. Replace the weakest relevant instruction at its source, consolidate duplicates and remove obsolete rules. Put specific product decisions in PRODUCT.md. Skip isolated preferences.

For repeat failures, find which decision let the earlier review pass. Change the handoff or check at that decision, add a failing regression for measurable behavior and use rendered evidence for judgment. Replay the original situation and a neighboring case where the rule should stay inactive. Run scripts/check.py and report the difference in expected behavior.
