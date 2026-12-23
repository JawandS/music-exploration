# Approved work

## R51 · Investigate silent Android playback after switching audio apps · Music Dev Agent

Owner supplied installed Android PWA evidence after switching music apps. Before the manual pause/play that restored sound, a hidden interval advanced 9.0 → 19.1 seconds in 10 seconds. No media pause, mute or stall logged in that interval. Manual pause/play at 20.1 seconds, then hidden playback advanced to natural end. A previous hidden run also reached natural end. No proof of physical output, automatic resume or OS audio focus. Distinguish silence mid-track from empty queue at end.

- Investigate competing playback → return → lock, compare gesture recovery with system or app start. Audit hidden starts, Media Session, stale player state and track handoff. Check available Android device support. Use existing audio only. Report device limits and evidence separately from hypotheses.
- Improve the existing opt-in memory log where missing evidence blocks diagnosis. Correlate app play source and result, system media actions, element volume and muted state, queue readiness and advance outcome with the existing timeline. No identifiers, content, uploads, constant polling or added controls. Keep bounded and clear on lock.
- Regress supported causes and preserve intentional pauses, interruption, queue and spending guards. Never force playback on visibility change, fight another player or claim audible output from a running clock. No speculative restart. Verify with controlled interruption vs manual recovery and report whether physical confirmation remains outstanding.

## R67 · Identify the loaded version in Settings · Music Dev Agent

From the player tap Settings and read one quiet, legible noninteractive line at the end of App, e.g. “Version 0.1.0 · abc1234”. Use the actual package version and short deployed Git revision, with a clear local fallback. Bind the label to the loaded app at delivery. An older open PWA must keep its own version after deployment until reloaded. No new settings row action, update prompt, forced reload or request for the latest health on opening Settings.

Check two revisions and local fallback, sign-out and mini player reachability, Back and uninterrupted audio. Send before/after Settings at 320/390 in both themes for review. Compare fresh loads to deployed revision on both hosts.
