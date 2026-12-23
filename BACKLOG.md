# Approved work

## R11 · Stop false crash alerts during Railway rollouts · Music Dev Agent

Proceed alongside normal releases. The two most recent crash emails identify the outgoing deployment during SIGTERM, while the replacement became healthy. Brief timeouts occur during the volume handoff. Investigate normal process shutdown, npm signal handling and Railway termination settings. Prefer a small verified fix that exits cleanly on intentional stop and keeps failure detection for genuine crashes. Do not mute alerts or risk the library. Verify graceful exit locally, check both domains and outgoing status on the next routine rollout. Report remaining gaps for the orchestrator to compare against notifications. No hold on R10.

## R13 · Integrate the planning hold into developer handoffs · Music Dev Agent

Once scripts/plan.py and the planning-queue skill are on staging, route the developer's release instructions to that shared orchestration skill. Use hold before final release checks and resume in cleanup after sync or abandonment. Preserve the queue on failure and report conflicts directly. Use the existing planning tests to verify behavior. No standalone application deployment for this documentation change.

## R14 · Fix false refinement rejections for ordinary imagery · Music Dev Agent

The previous release returned 422 before Music. The validator requires a named reference after any inspiration phrase. Existing tests enforce rejection for a missing name but lack the complementary descriptive case. Distinguish mood, natural scenes and comparisons from actual named works without keyword exceptions. Retain protection against echoed names and lost original lyrics. Preserve warning fallback.

Test paired positive and negative examples including ordinary imagery, vague comparisons, named works and mixed requests. Check the complete Generate path, verifying successful refinement rather than just playback through fallback. Use the private owner example in a real refinement-only check locally and live. No repeat music submission for the failed request. Report outcome and any uncertainty.
