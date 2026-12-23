# Approved work

## R58 · Bring back 2D waves over the artwork · Music Dev Agent

After R57. Listen → play → next → pause → clear. Remove the 3D ribbons and unused renderer. Use the earlier 2D audio response as reference, preserve the current background artwork and slow radio dissolves to real ready queue art. Keep artwork recognizable through the waves. Let color and motion follow the music, keep the foreground sleeve faithful to the playing song and controls readable in Paper and Ink. No new controls. Preserve playback independence, photo privacy, reduced motion and suspension offscreen. Clear stale imagery on skip, empty and lock. Update workflow docs.

## R59 · Restore covers for songs stuck on the default sleeve · Music Dev Agent

Live read-only check confirmed missing nonpending covers alongside working images. Trace generation, persistence and late display in Listen and Library. Server currently swallows illustration failures. Distinguish absent, pending, failed and delayed decode. Recover existing valid files safely. For genuinely missing generated art give the track a distinct stable 2D sleeve derived locally, consistent across views until real art arrives. Never substitute another track's cover. Keep idle default. Protect photos and guest boundaries. No bulk paid retries, private input logging or owner data edits.

Verify both together with slow, failed and late artwork across track switches, reload, pause and lock. Include real audio response, silence, reduced motion and uninterrupted playback. Send committed candidate with 320/390 phone frames in both themes, missing and real art, plus motion samples per docs/ui-review.md before merge. Verify both hosts read-only.

## R60 · Preserve the listener’s intent from request to music · Music Dev Agent

With R62 and R63, trace Create song through refinement to the exact ElevenLabs payload. Preserve instruments and roles, exclusions, genre, themes, language, voice, lyrics, independent pace, bass and energy. Translate references into original musical features. Fill only gaps with compatible groove, arrangement and texture. Reuse Sound for optional guidance, including instruments. No production jargon or mandatory review.

Test fragments, scenes, named inspiration, supplied lyrics, slow intense instrumental with cello and no guitar, late exclusions, choices alone, combined and fallback paths. Check final payload constraints, not exact creative wording. Combine real refinement checks with R62. Keep CI offline.

## R51 · Investigate silent Android playback after switching audio apps · Music Dev Agent

Owner supplied installed Android PWA evidence after switching music apps. Before the manual pause/play that restored sound, a hidden interval advanced 9.0 → 19.1 seconds in 10 seconds. No media pause, mute or stall logged in that interval. Manual pause/play at 20.1 seconds, then hidden playback advanced to natural end. A previous hidden run also reached natural end. No proof of physical output, automatic resume or OS audio focus. Distinguish silence mid-track from empty queue at end.

- Investigate competing playback → return → lock, compare gesture recovery with system or app start. Audit hidden starts, Media Session, stale player state and track handoff. Check available Android device support. Use existing audio only. Report device limits and evidence separately from hypotheses.
- Improve the existing opt-in memory log where missing evidence blocks diagnosis. Correlate app play source and result, system media actions, element volume and muted state, queue readiness and advance outcome with the existing timeline. No identifiers, content, uploads, constant polling or added controls. Keep bounded and clear on lock.
- Regress supported causes and preserve intentional pauses, interruption, queue and spending guards. Never force playback on visibility change, fight another player or claim audible output from a running clock. No speculative restart. Verify with controlled interruption vs manual recovery and report whether physical confirmation remains outstanding.

## R62 · Personalize the sound for one song at a time · Music Dev Agent

Integrate with R60 and R63. Use the owner-approved private profile supplied separately. Configure it locally and on the existing Railway service for the intended release. Keep it replaceable and removable without code changes, server-side only. Never commit the profile or source tracks. Keep it out of logs, browser responses, public metadata, titles and lyric text. Use fictional contrasting profiles in tests. No added UI, quiz, providers or additional calls per turn.

- Guide ideas and final Create song refinement. Carry the intended sound to the actual music brief. Preserve current requests, exclusions, lyrics, explicit choices and duration above defaults. Treat pace and intensity independently. Allow rhythmic vocal textures without inventing full verses. Leave instrumental requests vocal-free. Vary musical details across songs. Respect existing privacy, cancellation and fallback guarantees. No unrelated ranking changes.
- Compare neutral vs configured output with identical sparse requests and direct counterexamples. Check slow, energetic, explicit quiet instrumental, vocal texture, supplied lyrics, editing and reset. Confirm profile removal restores baseline. Check the final mocked music payload and guest privacy. Combine with R60 real refinement checks, include a private live refinement smoke check after rollout and report differences without exposing profile or submitting paid music. Verify configuration survives restart and both hosts serve the expected revision.

## R63 · One explicit song at a time · Music Dev Agent

Priority scope change. Disable dynamic Radio now with R60/62. On the player replace mood input, mic, Start/Update, station statuses and duplicate creation entry with one prominent Create song opening the existing sheet. Keep dictation, ideas, photo, Sound, duration including Dynamic, cost notice, manual queue, library, rating and playback. Remove obsolete radio-only settings. Do not change listening or spend on open, draft edit, suggestion, pause, end, background, reconnect or reload. Only Generate submits a new music job. One in flight, safe retries by ID, recover an already submitted job. Advance only through manually queued tracks, stop when empty.

Disable server planning and automatic submissions including stale clients. Verify no automatic work and one explicit submission under double taps, interruption and status recovery. Update docs and replace obsolete radio journey expectations. Follow docs/ui-review.md before merge with 320/390 both themes, idle → create → pending → ready → play → rate → empty and Library → queue, preserving drafts and focus. Verify both hosts, no new music purchases.

## R64 · Hear the requested song while it is still arriving · Music Dev Agent

Approved benchmark and implementation for R63 single-song creation. No automatic radio. Start with a small private benchmark. Current music.js buffers compose to completion. Compare the first usable audio against completion for Music 2.5 via /v1/music/stream and the buffered path. Keep the same model, format, duration and comparable synthetic prompts. Separate refinement time, first bytes, decodable audio, actual first sound, stalls and completion. Use real credits only for this focused experiment and live confirmation, one submission per explicit sample, no automatic retries. Report spend and limitations. Keep routine tests offline. If streaming gives no practical head start or stalls, retain reliable completed-file playback and report measurements.

- If beneficial, implement and release. From idle → Create song → Generate, start the intended audio once safely buffered. Respect autoplay refusal with the existing inline play action. Preserve current playback, explicit pause, manual ordering, removal and lock. Keep one player and job through completion. Retain one complete private recording with correct cost, duration, seek and replay. No second start or duplicate charge on reconnect, refresh or stream failure. Never publish partial files. Bound storage and memory, enforce owner access and clean up interruptions. Preserve the same job for fallback and recovery.
- Never wait for art, waveform analysis or billing. Show the private input photo when available or a stable per-song sleeve. Update the current cover and backdrop in place when ready. No stale art on skip, duplicate artwork calls or layout shifts. No new mode switch or extra steps.
- Exercise slow chunks, buffering, truncated responses, disconnection, failed art, stale requests, private access, seek and playback through the handoff. Compare phone journeys with the existing path including blocked autoplay and a busy queue. Follow docs/ui-review.md before merging. Verify actual time to sound through Railway and continued playback through save on the live revision. Check both hosts without duplicating paid work. Distinguish Chromium evidence from physical Android.
