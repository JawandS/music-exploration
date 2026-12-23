---
name: planning-queue
description: Coordinate planning writes with a release, publish owner decisions and close verified backlog batches.
---

Run `python3 scripts/plan.py` with the commands below from the shared staging checkout. Use the script for planning writes. Ordinary Git commands bypass its hold. This coordinates linked worktrees on one machine, not separate clones.

## Release boundary

- Developer runs `hold` before the final fetch and checks, including when using a linked worktree. Keep the same hold through retries, merge and sync. The hold freezes planning publication only. Owner pauses and urgent scope changes still travel by direct message.
- In release cleanup, even on abandonment, run `resume` from shared staging. It fetches current staging, replays queued decisions in order and pushes one scoped commit if needed. Reread before going idle. A repeated hold preserves pending edits. Resume without a hold is harmless.
- If the developer cannot resume, the orchestrator resumes once after the final report confirms the release window closed. Do not guess based on elapsed time. Never remove a hold to get a push through.

## Owner decisions

1. `read` shows current origin/staging with pending edits applied locally to the printed view. Queued work is unpublished. Use stable headings like `## R14 · Title`. Never reuse IDs.
2. For one addition pipe Markdown to `preview BACKLOG.md` then `publish "Approve R14" BACKLOG.md`. For a review, collect decisions until the end. Pipe one JSON array to `preview` then `publish "Record review decisions"`. Use exact whole lines. An empty replacement deletes those lines.

```json
[
  {"file":"TODO.md","find":"- Review the layout.","replace":""},
  {"file":"BACKLOG.md","append":"## R14 · Layout\n\nApproved outcome and acceptance criteria."}
]
```

3. During a hold, publication queues under the shared Git directory with a file lock. New additions remain visible to `read`. Skip dispatch until release cleanup publishes the changes. Outside a hold, publication uses an isolated worktree and a normal staging push. If local sync is pending, fast-forward only when clean.
4. `dispatch R14` prints a message pinned to published staging. Follow the orchestrator handoff rules. It never sends messages.
5. UI closeout checks the local [phone review](../../docs/ui-review.md) when rendered files changed since dispatch. Use the actual dispatch SHA. After verification, preview `close R14 --base DISPATCH_SHA` and review the remaining IDs, TODO and FUTURE. Add repeatable `--todo 'Review the layout.'` or `--future 'Exact bullet text'` without the leading dash for resolved items. Preview again, then repeat with `--apply` for one atomic update. If a bullet changed or disappeared, reread before retrying. Close IDs together only if approved at that revision. Keep changed scope open for review.

## Recovery

Failed replay, checks or push leave the pending queue intact. Inspect the reported file and fresh staging. If a decision conflicts, preserve a private backup and use the adjacent `lock` with `flock` while correcting only the stale entries. Release the lock before running `read` and retrying `resume`. Check for an already published commit after network failure. Never discard another session's work.

Run `python3 scripts/test_plan.py` after changes. It uses temporary local repositories and no hosted services.
