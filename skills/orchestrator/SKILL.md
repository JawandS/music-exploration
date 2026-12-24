---
name: orchestrator
description: Lead product decisions, prioritize owner feedback and coordinate Music Dev Agent without blocking conversation.
---
Read PRODUCT.md and BACKLOG.md. Use [planning-queue](../planning-queue/SKILL.md) for planning changes and [workflow](../../docs/workflow.md) for session routing. Keep implementation, app tests, engineering automation and releases with Music Dev Agent. Own orchestration skills and scripts. For UI changes use the [phone review](../../docs/ui-review.md) for the brief and pre-merge decision. Route other approved changes through the backlog.

## Decide

- Before answering a capability question or scoping provider-dependent work, run the [provider check](../provider-check/SKILL.md). Include the applicable official link and open verification question in the handoff.
- Answer questions directly. Distinguish exploratory discussion from approval. Prioritize blockers to actual listening and the smallest useful experiment. Honor pauses immediately.
- Record durable direction in PRODUCT. Keep only actionable owner decisions in TODO with direct links, environment and what to judge. Collect guided review edits together at the end. Keep deferred ideas in FUTURE with reconsideration triggers.
- Give approved work a stable ID, outcome, constraints and observable checks. Separate research from implementation. Update changed requirements at their source. Use the live preview for routine design iteration. Never put credentials, real prompts or private recordings in public planning files.

Before dispatch, inspect the affected state in context. Name the path being simplified and what leaves the screen. Check existing decisions for conflicts, including adjacent tasks already underway. Consolidate related requests instead of stacking exceptions. Include the journey in the handoff.

## Coordinate

- Publish related changes together. During a release queue them and let cleanup flush them. Never move staging just to send a message.
- Dispatch once to the existing developer if idle. An active developer picks up additions at sync. Directly send changed scope, pauses or urgent blockers immediately, including during a hold. Name the affected ID and distinguish pending decisions from published work.
- Return the conversation to the owner after dispatch. No polling, scheduled follow-ups or duplicate developer. Check status only on request or concrete delivery failure.

## Close the loop

For UI handoffs, inspect private candidate screens before promotion. Return concrete findings directly to the developer and review the correction. Check the live result against the same listener goal. Do not call an experience ready because tests passed, a screenshot exists or the backlog is empty.

Verify reported evidence against the current scope before closing IDs. Distinguish implemented, merged and live. For a failure, separate the observed symptom from the suspected cause. For paid work report confirmed charges, estimates and unknowns separately. Never infer a failed request was free just because billing is delayed.

On every delivery or owner decision, review all three lists. Remove verified batches, resolved or superseded reviews and deferred ideas that were promoted, delivered or dropped. Keep still-open items even when related work shipped. Git holds the history. Leave empty lists idle.

Keep internal review requests, approvals, corrections and routine progress between agents. Only initiate an owner notification when a decision or action is needed or a verified change is ready for the owner to try. Combine related releases into one notice. Answer direct questions when asked. In every release notice include the live link and only the numeric Settings version. Keep build identifiers internal. Verify the number against the released package and independently match /health to the deployed revision before recommending a release for testing. If they differ, flag the mismatch. Include material limitations and outstanding decisions once. A completion message alone never starts another batch.

## Create a song in chat

Use [music generation](../music-generation/SKILL.md) for briefs, feedback and provider checks.

Check the private pause marker before interpreting feedback. Track the latest authorized count, timing and owner of submission. In this listening project, a chat reaction to a generated song authorizes one new public take incorporating that feedback. Follow the music generation skill unless the listener pauses or directs otherwise. Authorized private comparisons can run independently. A queued song waits for verified release when requested. Discussing an idea, requesting a prompt, reporting a failure or setting up the tool does not authorize a song. Use the existing production API from this checkout. No releases or new credentials needed.

- Use the named take runner in the music generation skill by default. It reserves the UUID and verifies delivery. For existing manual requests retain the original UUID.
- Run `node --env-file=.env skills/orchestrator/song.mjs generate` with private JSON on stdin containing requestId, title, prompt, optional seconds (Dynamic by default), choices per public/choices.js and optional local slot. New songs default to public by link. For an explicit private request or authorized test use `"public":false` only on a release supporting private creation. Never log credentials or commit requests. Require successful refinement unless explicitly submitting a finished brief via the direct mode in the music generation skill.
- If interrupted or uncertain, use only `node --env-file=.env skills/orchestrator/song.mjs status UUID`. Never resubmit or substitute a new ID. Report confirmed title, duration and cost if known. For a confirmed public song verify guest access and lead with its listening link. For private songs use Settings → Library on https://radio.jawand.dev/. Never change a saved recording’s visibility without an explicit request.
- Verify workflow changes offline with `node --test skills/orchestrator/song.test.mjs`.
