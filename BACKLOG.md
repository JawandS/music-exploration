# Approved work

## R51 · Investigate silent Android playback after switching audio apps · Music Dev Agent

Owner supplied installed Android PWA evidence after switching music apps. Before the manual pause/play that restored sound, a hidden interval advanced 9.0 → 19.1 seconds in 10 seconds. No media pause, mute or stall logged in that interval. Manual pause/play at 20.1 seconds, then hidden playback advanced to natural end. A previous hidden run also reached natural end. No proof of physical output, automatic resume or OS audio focus. Distinguish silence mid-track from empty queue at end.

- Investigate competing playback → return → lock, compare gesture recovery with system or app start. Audit hidden starts, Media Session, stale player state and track handoff. Check available Android device support. Use existing audio only. Report device limits and evidence separately from hypotheses.
- Improve the existing opt-in memory log where missing evidence blocks diagnosis. Correlate app play source and result, system media actions, element volume and muted state, queue readiness and advance outcome with the existing timeline. No identifiers, content, uploads, constant polling or added controls. Keep bounded and clear on lock.
- Regress supported causes and preserve intentional pauses, interruption, queue and spending guards. Never force playback on visibility change, fight another player or claim audible output from a running clock. No speculative restart. Verify with controlled interruption vs manual recovery and report whether physical confirmation remains outstanding.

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

## R75 · Guide song creation from a blank draft · Music Dev Agent

Owner prefers concept B (private mockups/create74/B390.png). Keep the current sheet and single Generate action. The goal is help deciding what to make. From an empty composer, choose a direction → optionally change one detail → Generate without typing. Preserve a fast path for free text, dictation and photos.

- Offer up to three short, musically distinct starting points with concrete names describing how each sounds. Use the private taste defaults and R71–73 learning to make one familiar, one variation and one stretch. Provide useful cold starts. Keep the palette varied, no history dump, named tracks or raw profile. Reuse the suggestion action for fresh ideas. No visual carousel, extra wizard, automatic paid suggestions or added startup wait.
- Bring B's tappable sound choices out of the hidden Sound section. A starting point fills editable choices. Make it easy to steer the groove (e.g. bouncy vs driving), bass weight and vocal delivery including chopped voices. Keep energy independent of speed and retain deeper controls for mood, style, instruments and texture including distortion. Avoid showing every choice at once. Allow deselect, reset and undo. Preserve existing words, explicit edits, lyrics and duration when switching suggestions. Explicit choices beat inferred defaults.
- Confirm selections reach the final provider brief in coherent musical terms, including slow yet intense, bouncing rhythms, processed vocal chops without unnecessary verses, and an instrumental override. Prefer specific contrast among options over three variations on the same sound. Never generate on selection. Verify fixture payloads and draft recovery. No new paid music.
- Follow docs/ui-review.md with before/after at 320/390 both themes. Show blank → choose → adjust → Generate, free text and keyboard, reset, late suggestion, photo and Back. Compare one-handed effort and confirm no loss of existing capabilities.
