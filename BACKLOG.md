# Approved work

## R58 · Bring back 2D waves over the artwork · Music Dev Agent

After R57. Listen → play → next → pause → clear. Remove the 3D ribbons and unused renderer. Use the earlier 2D audio response as reference, preserve the current background artwork and slow radio dissolves to real ready queue art. Keep artwork recognizable through the waves. Let color and motion follow the music, keep the foreground sleeve faithful to the playing song and controls readable in Paper and Ink. No new controls. Preserve playback independence, photo privacy, reduced motion and suspension offscreen. Clear stale imagery on skip, empty and lock. Update workflow docs.

## R59 · Restore covers for songs stuck on the default sleeve · Music Dev Agent

Live read-only check confirmed missing nonpending covers alongside working images. Trace generation, persistence and late display in Listen and Library. Server currently swallows illustration failures. Distinguish absent, pending, failed and delayed decode. Recover existing valid files safely. For genuinely missing generated art give the track a distinct stable 2D sleeve derived locally, consistent across views until real art arrives. Never substitute another track's cover. Keep idle default. Protect photos and guest boundaries. No bulk paid retries, private input logging or owner data edits.

Verify both together with slow, failed and late artwork across track switches, reload, pause and lock. Include real audio response, silence, reduced motion and uninterrupted playback. Send committed candidate with 320/390 phone frames in both themes, missing and real art, plus motion samples per docs/ui-review.md before merge. Verify both hosts read-only.

## R60 · Preserve the listener’s intent from request to music · Music Dev Agent

Together with R61 after R57–59. Trace Radio saved matching, planning, steering and Create song through refinement to the exact ElevenLabs payload. Existing refinement covers much of this. Identify omissions with examples before changing prompts. Keep the listener's words distinct from inferred detail and planner variations. Honor instruments and their roles, exclusions, genre, themes, language, voice, lyrics and independent pace, bass and energy. Turn song references into original musical features. Fill gaps with a few compatible decisions about groove, arrangement and texture. Avoid generic flourishes, unnecessary questions and automatic extra model calls.

- Current explicit choices govern their fields. Later steering replaces only the affected traits. Keep unrelated constraints across radio turns, drop stale choices on reset. Never let taste, inferred details, a weak saved match or prompt length silently override a request. Preserve existing privacy, cancellation, duration, lyric and fallback safeguards. No new ranking system.
- Add repeatable cases for fragments and typos, an ambiguous scene, named inspiration plus specific instrumentation, a sung theme, slow yet intense instrumental with cello and no guitar, late exclusions near the length limit and multi-turn changes. Verify actual outgoing payload, saved match eligibility, structured-only, combined and fallback paths. Test constraints, not exact creative wording. Separately compare a small set of synthetic real OpenAI refinements across repeated runs for coherence, omissions, contradictions and variety. Report examples and gaps. Keep CI offline and stop before paid music or artwork.

## R61 · Optional guidance for starting and steering Radio · Music Dev Agent

From idle or playing Radio the listener can type or dictate as today, or tap a single sliders control labeled accessibly as Tune radio. At 390px the mood field already shares its row with mic and Start radio. Reuse space in the secondary row beside Create song, replace the permanent credit sentence with concise cost context at the paid action. Keep the primary row uncluttered. No separate wizard, competing start action or permanent bank of chips.

- Reuse Create song's everyday choices in one compact sheet. Offer tappable starting points for mood or style, then optional energy, pace, bass, vocals and instruments. Allow any subset, clear and change. Leave unspecified traits open. Keep typed words and choices together, with a concise editable summary in place of duplicate mood text. Back cancels edits. Applying only updates the draft. Existing Start or Update is the sole submission. No changes to current playback. Preserve Saved songs only.
- Wire choices through the existing radio.start path (currently undefined) and R60. Verify no typing required, free text alone unchanged, combined input, mid-song changes, clearing, cancel, interrupted recovery and independent Create song drafts. No spend on editing. Follow docs/ui-review.md with before/after idle → tune → start → steer and adjacent Create song at 320/390 both themes, keyboard, independent review and committed candidate before merge. Verify both hosts.

## R51 · Investigate silent Android playback after switching audio apps · Music Dev Agent

Owner supplied installed Android PWA evidence after switching music apps. Before the manual pause/play that restored sound, a hidden interval advanced 9.0 → 19.1 seconds in 10 seconds. No media pause, mute or stall logged in that interval. Manual pause/play at 20.1 seconds, then hidden playback advanced to natural end. A previous hidden run also reached natural end. No proof of physical output, automatic resume or OS audio focus. Distinguish silence mid-track from empty queue at end.

- Investigate competing playback → return → lock, compare gesture recovery with system or app start. Audit hidden starts, Media Session, stale player state and track handoff. Check available Android device support. Use existing audio only. Report device limits and evidence separately from hypotheses.
- Improve the existing opt-in memory log where missing evidence blocks diagnosis. Correlate app play source and result, system media actions, element volume and muted state, queue readiness and advance outcome with the existing timeline. No identifiers, content, uploads, constant polling or added controls. Keep bounded and clear on lock.
- Regress supported causes and preserve intentional pauses, interruption, queue and spending guards. Never force playback on visibility change, fight another player or claim audible output from a running clock. No speculative restart. Verify with controlled interruption vs manual recovery and report whether physical confirmation remains outstanding.
