# Approved work

## R51 · Investigate silent Android playback after switching audio apps · Music Dev Agent

Owner supplied installed Android PWA evidence after switching music apps. Before the manual pause/play that restored sound, a hidden interval advanced 9.0 → 19.1 seconds in 10 seconds. No media pause, mute or stall logged in that interval. Manual pause/play at 20.1 seconds, then hidden playback advanced to natural end. A previous hidden run also reached natural end. No proof of physical output, automatic resume or OS audio focus. Distinguish silence mid-track from empty queue at end.

- Investigate competing playback → return → lock, compare gesture recovery with system or app start. Audit hidden starts, Media Session, stale player state and track handoff. Check available Android device support. Use existing audio only. Report device limits and evidence separately from hypotheses.
- Improve the existing opt-in memory log where missing evidence blocks diagnosis. Correlate app play source and result, system media actions, element volume and muted state, queue readiness and advance outcome with the existing timeline. No identifiers, content, uploads, constant polling or added controls. Keep bounded and clear on lock.
- Regress supported causes and preserve intentional pauses, interruption, queue and spending guards. Never force playback on visibility change, fight another player or claim audible output from a running clock. No speculative restart. Verify with controlled interruption vs manual recovery and report whether physical confirmation remains outstanding.

## R76 · Numeric release versions only · Music Dev Agent

Settings → App should show only “Version 0.1.1” for this release. Remove build identifiers and suffixes from listener-facing version labels including local previews. Preserve the loaded document version through navigation and server changes until reload. Keep full revision verification internally via /health.

Automate one numeric patch increment per new release relative to released main, keeping package and lockfile consistent. Make release preparation idempotent through retries, multiple commits, planning edits and redeploying the same release. Catch missing bumps before merge. Keep rollback labels truthful. Update docs/workflow.md and superseded tests. Verify consecutive releases, retry, and both phone widths/themes with a concise premerge Settings review. Confirm exact version on both live hosts. No provider spend.

## R77 · Keep chopped vocals and give full songs lyrical variety · Music Dev Agent

Owner likes the sound but hears too much repetition. Confirmed Chopped forces no verses in the choice prefix, refinement instructions and validation. Keep the groove and processed voice while allowing a complete vocal performance. Apply after R76. No UI expansion, changes to saved recordings or owner replay.

- Treat Chopped as rhythmic processing. For vocal songs including chopped, sung and rap, write enough original lyrics for the duration. Favor catchy phonetics, cadence and changing vocal patterns. For a two-minute example develop distinct verses, a hook worth repeating and a variation in delivery or arrangement on its return. Avoid a single phrase loop, padding or forcing a long narrative. Scale down for clips. Preserve requested minimalist repetition, explicit wordless chops, backing textures, instrumental intent, supplied words, language and user-specified structure.
- Align suggestion defaults, private preferences, starter edits, choice labels and readback, server validation, negative checks, prompt and fallback paths. Do not strip Chopped when lyrics supplied. Distinguish lyrical indifference from an instruction to omit lyrics. Keep the existing model, duration and audio format. No extra provider calls per generation.
- Replace superseded wordless-only tests. Exercise actual mocked compose payload for full-length Chopped, vocal chops alongside sung verses, no words, no vocals, supplied lyrics, lyric-indifferent descriptions, short clips and intentional loops. Inspect synthetic real refinement for varied sections, repeated hook, fit and timing. No new music or image spend. Report actual text evidence separately from audible results. Follow phone review if rendered changes.

## R78 · Make listening questions visible during ordinary use · Music Dev Agent

Owner has seen no questions despite learning and questions enabled, no answers. Current select needs two different prior qualifying tracks in the same tab, tick counts only after up to 25s while visible on player with no dialog, and answered traits permanently stop. Reproduce short sessions and hidden listening. Include with R77.

- First unanswered prompt should appear on the first eligible song after about 15s actually heard, including generated and saved music. Count valid played time across background listening and stream completion. Surface on return to visible player while relevant, never over another page or during a dialog. Recover if preference state arrives after selection. For sparse metadata offer an answerable directional question, avoid assumptions about vocals.
- After first exposure keep questions occasional (at most once per three distinct songs). Retain bounded cadence across reloads, no repeat nags. Allow revisiting a trait after varied listening without deleting past answers first. Respect pause, disable, dismiss, reset, undo, lock and track changes. Stable controls, no extra permanent UI. Prove first session, background return, disabled state, repeated songs, previously answered and sparse cases in phone journeys. No live preference edits or paid generation. Send before/after phone evidence per docs/ui-review.md.

## R79 · Show when a visibility change is still saving · Music Dev Agent

Observed during a rollout: one /share waited 15 seconds and returned gateway 502, followed by a successful 16ms request. The lock/globe stays unchanged while pending and repeat taps silently return. In Player and Library song sheet give immediate in-place progress within the same 44px target. Keep the last confirmed state clear, disable repeated actions and Copy until resolved. No layout shift, modal or added standing copy. Make streaming unavailability distinguishable.

On a lost reply or timeout reconcile against fresh owner state without replaying a visibility write. Never assert private while uncertain. Provide concise retry/recheck feedback if still unknown. Preserve focus and keep player, Library and copy synchronized across both directions, stale replies, rating in flight and track switch. Verify with synthetic private→public→private delayed, failed and committed-but-lost responses, duplicate taps, guest restrictions and phone evidence per docs/ui-review.md. No live sharing changes or owner mutations.
