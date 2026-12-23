# Approved work

## R51 · Investigate silent Android playback after switching audio apps · Music Dev Agent

Owner supplied installed Android PWA evidence after switching music apps. Before the manual pause/play that restored sound, a hidden interval advanced 9.0 → 19.1 seconds in 10 seconds. No media pause, mute or stall logged in that interval. Manual pause/play at 20.1 seconds, then hidden playback advanced to natural end. A previous hidden run also reached natural end. No proof of physical output, automatic resume or OS audio focus. Distinguish silence mid-track from empty queue at end.

- Investigate competing playback → return → lock, compare gesture recovery with system or app start. Audit hidden starts, Media Session, stale player state and track handoff. Check available Android device support. Use existing audio only. Report device limits and evidence separately from hypotheses.
- Improve the existing opt-in memory log where missing evidence blocks diagnosis. Correlate app play source and result, system media actions, element volume and muted state, queue readiness and advance outcome with the existing timeline. No identifiers, content, uploads, constant polling or added controls. Keep bounded and clear on lock.
- Regress supported causes and preserve intentional pauses, interruption, queue and spending guards. Never force playback on visibility change, fight another player or claim audible output from a running clock. No speculative restart. Verify with controlled interruption vs manual recovery and report whether physical confirmation remains outstanding.

## R68 · Diagnose and reduce unwanted refinement fallbacks · Music Dev Agent

High priority. On 00d81ab a Dynamic request with free text and all four bass, pace, energy and voice controls saved at 180 seconds with refineFailed and no refined brief. Railway accepted the song. No evidence of a specific provider outage, validation cause or timeout. Preserve this recording. Do not replay the owner's request or purchase music. Use synthetic equivalents.

- Trace failures from provider through parsing, constraints, privacy and title selection. Add safe bounded stage/reason codes and elapsed timing for failures without text, profile, lyrics, photo, identifiers or raw errors. Distinguish timeout, transport, provider, incomplete, invalid and local guard failures. Avoid discarding valid briefs because of optional title metadata. Reproduce and fix demonstrated failures without weakening explicit choices, privacy, negatives, duration or lyric protections.
- Preserve approved fallback with a concise accurate warning, original text, selected traits and manual duration. Distinguish actual provider failure from a rejected brief. Never submit twice or replay music. Keep successful path fast. Verify exact submitted payload with fixtures, including 240-character mixed text and controls, validation, no-key, provider error, unavailable duration, photo, streaming and reload. Compare real refinement only on synthetic requests with profile enabled. Report observed vs inferred cause, and phone evidence for changed messages. No owner data changes.

## R69 · Replace pending covers automatically during playback · Music Dev Agent

On 00d81ab the recent fallback song had no cover immediately after save, then the owner endpoint served a decodable 1024px cover. No evidence yet of the device's displayed state. Verify streamed playback → save → late artwork on the same open player without taps or reload, including refinement fallback. Keep audio first. Swap decoded art in place on the correct song across sleeve, 2D background, queue, Library, mini player and eligible Media Session art. Preserve photo privacy, focus, position and playback.

Reproduce delayed availability beyond billing checks, first image or library fetch failure, pause and hidden → visible. Check for a lost pending flag or decode retry that depends on unrelated renders. Ensure prompt bounded recovery for transient errors, no polling after terminal failure, no stale art after skip or lock, no additional generation. Use fixtures, a regression and read-only existing live audio. Report actual behavior and time to update. Follow phone review for rendered changes.

## R70 · Reduce real wait time for full songs · Music Dev Agent

Prioritize with R68. Recent live 180s fallback and 120s lyrical jobs took roughly 29s and 32s from server receipt to the browser fetching audio, inferred from Railway completion timestamps minus durations. The 8.6s short sample understated these cases. One long poll disconnected on the latter. No evidence of exact device output or the cause of that gap.

- Separate refinement, provider startup, interrupted status waits, browser buffer and first output. Inspect actual timed stages for representative 2–3 minute Dynamic and lyrical requests with all sound choices, also a short vocal texture request and failed refinement. Use private opt-in playback log relative timings without content or identifiers. Distinguish playing from audible signal. Exercise hidden/visible, aborted poll and reconnect, no duplicate spend. Keep the app responsive with accurate progress where the existing job status appears.
- Optimize measured delays while preserving model, profile, lyrics, requested duration, fidelity and first-play continuity. Check whether texture-only vocals unnecessarily produce full lyrics. Never cut requested lyrics for speed. Benchmark paired normal-length fixtures and reuse R68 synthetic refinement checks. No owner replay or new paid music. Report before/after by stage with variability, limitations and genuine live vs simulated evidence. No extrapolating short samples to ordinary use. Follow phone review for visible changes.

## R71 · Broaden vocal delivery and explore beyond favorites · Music Dev Agent

After active playback fixes, address repetitive regional vocal cues first. Audit suggestion and refinement anchoring from recent examples and profile. Avoid defaulting to British delivery or another fixed accent. Vary timbre, register, cadence, vocal processing, instrumentation and groove. Keep explicit references, language, lyrics, instrumental intent, exclusions and chosen traits authoritative. Treat prompt descriptors as intentions, never as measured audio or inferred singer identity.

Keep a familiar anchor while regularly trying a different sound in ideas, underspecified songs and saved Auto queue picks. Start with roughly one in four eligible opportunities, adjustable with evidence. Use existing local scoring and existing model calls. No extra generation or latency, duplicate tracks, disliked filler, displaced manual picks or sudden queue reshuffles. Preserve one explicit Generate per song. Compare varied seeded fixtures against current favorite-heavy baseline, cold start, small pool and repeated suggestions. Check actual final briefs with a small synthetic refinement sample, no paid music. Report prompt variety separately from audible results.

## R72 · Learn from intentional listening and local time · Music Dev Agent

Carry taste across sessions into idle picks, saved Auto queue, ideas and creation defaults. Keep explicit ratings and R73 answers reversible and stronger than inferred signals. Deliberate replay after meaningful listening is positive. Deliberate Next is negative, strongest early and weaker near the end. Cap repeats, decay old evidence and count each action once. Track listened intervals rather than seek position. Exclude errors, lost focus, lock, reload, pause/resume, seeking, queue edits and passive looping. Do not label an entire genre or vocal style from one skip.

Use coarse device-local morning, afternoon, evening and night as weak context only after multiple consistent observations. Back off to global taste when sparse. Store bounded private owner aggregates across restarts. No raw play trail, exact timestamps, location, guest data, external analytics or new model calls. Keep history private in model inputs, shared links, outputs and logs. Provide pause and reset of learned preferences in Settings without deleting explicit ratings or songs. Avoid blocking playback on writes. Measure voluntary replay, intentional early skip rate, positive feedback on unfamiliar picks and sustained listening separately from unattended playback.

Test competing signals, time boundaries, sparse history, reversals, duplicate events, persistence, authorization, reset, network failures and changed rankings/briefs with deterministic scenarios. Compare recommendations before/after learning. Preserve quick startup, playback and manual queue priority.

## R73 · Occasional one-tap listening questions · Music Dev Agent

Keep thumbs for overall votes. While a track plays and a trait is uncertain, occasionally offer one short optional question in a stable inline player space. Examples “Bass” with Less / Right / More or “Vocals” with Like / Dislike. Ask about future taste without implying a live remix. Only ask about applicable traits after enough listening. Start at most once per three distinct songs. Skipping the question is neutral. Allow dismiss, undo and turning questions off. Never interrupt audio, open a popup, cover transport, shift controls, add a persistent survey panel or ask about vocals on known instrumentals. Avoid crowding the 320px player. Use the existing rating area or another measured stable space. Answers steer that trait through R72 without flipping the whole-song rating or triggering generation.

Review together with R72. Show playing before/during/after feedback, ignored, undo, next track, Settings and queue at 320/390 both themes per docs/ui-review.md. Verify accessibility, no movement, no stale answers on track change and uninterrupted listening. Use fixtures for mutations. Live verification with existing audio only.

## R74 · Learn from removing an Auto queue suggestion · Music Dev Agent

Include with R71–72. On explicit removal of an automatic suggestion, immediately avoid that recording and downweight similar saved picks for the next few selections. Prefer a distinct replacement when available. Adjust untouched recommendations in place without interrupting audio, shuffling manual picks or displacing pending recordings. Treat this as weaker than a deliberate skip or thumbs down. Repeated consistent removals may gently influence private taste over time. No permanent ban or change to votes. Manual or pending removals only manage the queue.

Separate user preference from playbackFailure (currently shares mix.remove), reordering, disabling Auto queue, errors, lock and cleanup. Suppress repeated event counts and let later positive choices override. Verify a seed with two similar tracks and one distinct alternative, a sparse catalog, manual priority and no additional provider calls. No new feedback prompt on removal.
