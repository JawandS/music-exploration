# Approved work

## R51 · Investigate silent Android playback after switching audio apps · Music Dev Agent

Owner supplied installed Android PWA evidence after switching music apps. Before the manual pause/play that restored sound, a hidden interval advanced 9.0 → 19.1 seconds in 10 seconds. No media pause, mute or stall logged in that interval. Manual pause/play at 20.1 seconds, then hidden playback advanced to natural end. A previous hidden run also reached natural end. No proof of physical output, automatic resume or OS audio focus. Distinguish silence mid-track from empty queue at end.

- Investigate competing playback → return → lock, compare gesture recovery with system or app start. Audit hidden starts, Media Session, stale player state and track handoff. Check available Android device support. Use existing audio only. Report device limits and evidence separately from hypotheses.
- Improve the existing opt-in memory log where missing evidence blocks diagnosis. Correlate app play source and result, system media actions, element volume and muted state, queue readiness and advance outcome with the existing timeline. No identifiers, content, uploads, constant polling or added controls. Keep bounded and clear on lock.
- Regress supported causes and preserve intentional pauses, interruption, queue and spending guards. Never force playback on visibility change, fight another player or claim audible output from a running clock. No speculative restart. Verify with controlled interruption vs manual recovery and report whether physical confirmation remains outstanding.

## R76 · Numeric release versions only · Music Dev Agent

Settings → App should show only “Version 0.1.1” for this release. Remove build identifiers and suffixes from listener-facing version labels including local previews. Preserve the loaded document version through navigation and server changes until reload. Keep full revision verification internally via /health.

Automate one numeric patch increment per new release relative to released main, keeping package and lockfile consistent. Make release preparation idempotent through retries, multiple commits, planning edits and redeploying the same release. Catch missing bumps before merge. Keep rollback labels truthful. Update docs/workflow.md and superseded tests. Verify consecutive releases, retry, and both phone widths/themes with a concise premerge Settings review. Confirm exact version on both live hosts. No provider spend.
