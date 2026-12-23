---
name: release
description: Publish approved preview batches or verify an explicitly authorized production release.
---
Follow docs/workflow.md. Confirm target, base and tested candidate. Batch related changes. Check no secrets or private media are included. Publish only after checks pass, then compare the served revision and test the affected journey. Record evidence or report blocked. A green build alone cannot close the batch.

On failure stop promotion, follow rollback instructions and recheck. Drain pending planning edits after the release window even if verification fails.
