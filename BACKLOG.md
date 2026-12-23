# Approved work

## R51 · Investigate silent Android playback after switching audio apps · Music Dev Agent

Owner supplied installed Android PWA evidence after switching music apps. Before the manual pause/play that restored sound, a hidden interval advanced 9.0 → 19.1 seconds in 10 seconds. No media pause, mute or stall logged in that interval. Manual pause/play at 20.1 seconds, then hidden playback advanced to natural end. A previous hidden run also reached natural end. No proof of physical output, automatic resume or OS audio focus. Distinguish silence mid-track from empty queue at end.

- Investigate competing playback → return → lock, compare gesture recovery with system or app start. Audit hidden starts, Media Session, stale player state and track handoff. Check available Android device support. Use existing audio only. Report device limits and evidence separately from hypotheses.
- Improve the existing opt-in memory log where missing evidence blocks diagnosis. Correlate app play source and result, system media actions, element volume and muted state, queue readiness and advance outcome with the existing timeline. No identifiers, content, uploads, constant polling or added controls. Keep bounded and clear on lock.
- Regress supported causes and preserve intentional pauses, interruption, queue and spending guards. Never force playback on visibility change, fight another player or claim audible output from a running clock. No speculative restart. Verify with controlled interruption vs manual recovery and report whether physical confirmation remains outstanding.

## R67 · Identify the loaded version in Settings · Music Dev Agent

From the player tap Settings and read one quiet, legible noninteractive line at the end of App, e.g. “Version 0.1.0 · abc1234”. Use the actual package version and short deployed Git revision, with a clear local fallback. Bind the label to the loaded app at delivery. An older open PWA must keep its own version after deployment until reloaded. No new settings row action, update prompt, forced reload or request for the latest health on opening Settings.

Check two revisions and local fallback, sign-out and mini player reachability, Back and uninterrupted audio. Send before/after Settings at 320/390 in both themes for review. Compare fresh loads to deployed revision on both hosts.

## R68 · Diagnose and reduce unwanted refinement fallbacks · Music Dev Agent

High priority. On 00d81ab a Dynamic request with free text and all four bass, pace, energy and voice controls saved at 180 seconds with refineFailed and no refined brief. Railway accepted the song. No evidence of a specific provider outage, validation cause or timeout. Preserve this recording. Do not replay the owner's request or purchase music. Use synthetic equivalents.

- Trace failures from provider through parsing, constraints, privacy and title selection. Add safe bounded stage/reason codes and elapsed timing for failures without text, profile, lyrics, photo, identifiers or raw errors. Distinguish timeout, transport, provider, incomplete, invalid and local guard failures. Avoid discarding valid briefs because of optional title metadata. Reproduce and fix demonstrated failures without weakening explicit choices, privacy, negatives, duration or lyric protections.
- Preserve approved fallback with a concise accurate warning, original text, selected traits and manual duration. Distinguish actual provider failure from a rejected brief. Never submit twice or replay music. Keep successful path fast. Verify exact submitted payload with fixtures, including 240-character mixed text and controls, validation, no-key, provider error, unavailable duration, photo, streaming and reload. Compare real refinement only on synthetic requests with profile enabled. Report observed vs inferred cause, and phone evidence for changed messages. No owner data changes.

## R69 · Replace pending covers automatically during playback · Music Dev Agent

On 00d81ab the recent fallback song had no cover immediately after save, then the owner endpoint served a decodable 1024px cover. No evidence yet of the device's displayed state. Verify streamed playback → save → late artwork on the same open player without taps or reload, including refinement fallback. Keep audio first. Swap decoded art in place on the correct song across sleeve, 2D background, queue, Library, mini player and eligible Media Session art. Preserve photo privacy, focus, position and playback.

Reproduce delayed availability beyond billing checks, first image or library fetch failure, pause and hidden → visible. Check for a lost pending flag or decode retry that depends on unrelated renders. Ensure prompt bounded recovery for transient errors, no polling after terminal failure, no stale art after skip or lock, no additional generation. Use fixtures, a regression and read-only existing live audio. Report actual behavior and time to update. Follow phone review for rendered changes.
