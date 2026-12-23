---
name: release
description: Publish approved preview batches or verify an explicitly authorized production release.
---
Follow docs/workflow.md and [planning-queue](../planning-queue/SKILL.md). Run `python3 scripts/plan.py hold` from shared staging before the final fetch and verification. Keep the hold through retries, publication and sync. Confirm target, base and tested candidate. Batch related changes. Run `npm run release:prepare` against fresh origin/main and commit the numeric version with the candidate. Retries reuse the same number. Check no secrets or private media are included. For UI changes follow the [phone review](../../docs/ui-review.md). Before pushing and again before merging run `npm run release:check` on the clean candidate to verify the committed version and UI approval. Missing or stale approval blocks promotion. Publish only after checks pass, then compare the served revision and test the affected journey. Include the exact live Settings version label in the verification handoff or report what blocked verification. A green build alone cannot close the batch.

On failure stop promotion, follow rollback instructions and recheck. In cleanup after sync or abandonment, run `python3 scripts/plan.py resume` from shared staging and reread staging. On failure preserve the queue and report the conflict directly to Music Orchestrator.
