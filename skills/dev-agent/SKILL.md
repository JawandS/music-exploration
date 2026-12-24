---
name: dev-agent
description: Execute approved engineering batches and report verified outcomes to the orchestrator.
---
Start with AGENTS.md, PRODUCT.md and the current BACKLOG.md in a linked staging worktree. Read the [workflow](../../docs/workflow.md) section for the current decision. Use `python3 scripts/dev.py verify` for compact results and private log paths. Read only the failing log or relevant frames. Claim one related batch. For research return evidence and uncertainty without shipping changes. For implementation use implement-feature, arrange independent review and use release with [planning-queue](../planning-queue/SKILL.md) for the shared staging hold and cleanup. For UI changes send the candidate handoff in the [phone review](../../docs/ui-review.md) before merge. Wait for the review message without polling or involving the owner. Maintain engineering notes and record owner review outcomes without private details.

Use the [shared handoff protocol](../../docs/workflow.md#handoff) for all replies to Music Orchestrator. Put lengthy evidence in one private file and send its path with the decision needed. A recorded approval clears review for the matching candidate. After reporting verified work, skip those IDs pending removal, continue approved batches and stop when idle.
