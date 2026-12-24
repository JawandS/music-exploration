---
name: release
description: Publish approved preview batches or verify an explicitly authorized production release.
---
Use the [command guide](../../docs/workflow.md) for exact flags. Verify the target and approved scope.

The owner gave standing authorization on 2026-12-24 to publish approved changes to GitHub `JawandS/music-exploration` and deploy current and future approved releases to the existing Railway `radio` service in `preview`. This includes uploading reviewed source, tests and workflow documentation through the GitHub connector. Proceed without routine reconfirmation. Keep secrets, private preferences and recordings out of Git. Honor later pauses and scope changes. Preserve the staging, PR, review and verification requirements below.

1. From shared staging run `python3 scripts/plan.py hold` before the final fetch. Keep the [planning queue](../planning-queue/SKILL.md) held through retries, merge and verification.
2. In the linked candidate sync staging and fetch main. Choose the largest impact once. Use breaking for incompatibility, major for substantial compatible features, minor for fixes or small improvements. Run `npm run release:prepare -- --level LEVEL`, then `python3 scripts/dev.py verify` with relevant journeys. Reuse the version on retries. Review the scoped diff for private material and commit. For rendered changes get [phone approval](../../docs/ui-review.md).
3. Run `python3 scripts/dev.py gate` before pushing. For credential failure, `dev.py connector` supplies the expected staging head and tested tree. Compare both before updating staging. Run `python3 scripts/dev.py gate --published` against the exact published commit before PR merge. Both gates include `npm run release:check`. Stop on any mismatch. Workflow-only changes stop at verified staging.
4. For a preview start `node scripts/preview.mjs watch PREVIOUS_SHA` before merge. After the switch run `node scripts/preview.mjs smoke MERGE_SHA` and exercise the changed behavior. Record failures and verify sustained recovery. Report the actual Settings label, evidence and device or provider gaps.
5. On failure stop promotion and follow rollback guidance. In cleanup run `python3 scripts/plan.py resume` from shared staging and reread staging. Preserve a failed queue and report directly to Music Orchestrator.
