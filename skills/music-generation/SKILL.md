---
name: music-generation
description: Translate listener feedback into a brief, review an ElevenLabs integration or evaluate an authorized recording.
---
## Feedback loop

Check the shared checkout for `private/generation-paused` first. While paused record feedback only. Remove the marker only when the listener explicitly resumes or requests a new take. A discussion, compliment or critique alone does not lift a pause.

Record feedback before acting. Honor the current experiment scope. For an approved iteration, make one follow-up. A request to adjust an existing mix calls for an edit of the authorized recording. Regenerate only when a fresh performance is wanted. Act on the most useful change while retaining what worked. Combine comments about multiple songs into one take. Respect pauses, spending limits, requests for discussion only and explicit timing. A product bug, app rating or unrelated comment alone never initiates a take.

Use one stable take name per feedback round. On a repeated message, handoff or resumed session, recover the existing request by name before considering a new submission. Lead with the verified listening link and one change to listen for. Let ordinary reactions drive the next iteration without requiring a questionnaire.

## Choose the next experiment

- Before a take, read the latest private listener notes and active profile in the shared checkout under `private/earlab/` when available. Update the notes after feedback with the track, accepted traits, fatigue point and one open question. Distinguish repeat favorites from occasional variety. A saved brief describes intent. Only listening establishes what came through. Never infer a vote, genre ban or permanent preference from one reaction.
- Keep a selected take as an untouched master. For mix changes, save derivatives and compare at matched levels and positions. For a repeat, reuse the saved brief, lyrics and duration verbatim, log unknown settings and include the unedited source as a control. A single pair cannot measure model variability. A favorite voice can inform delivery without importing its beat. Keep personal examples out of Git and public metadata.
- Honor explicit controls and exclusions first. Fill gaps with a coherent pulse, sound palette and hook. Set beat impact independently of vocal force. Specify register, cadence, processing and placement separately. A liked effect can be an accent. Avoid applying it at maximum strength to every lead. Distinguish wordless texture from full verses. For fatigue, name what stays recognizable and which backing part changes by the next return. Preserve intentional loops. Avoid generic adjective stacks, artist names and borrowed lyrics.

For a seeded comparison, check the model-specific schema in the [API specification](https://api.elevenlabs.io/openapi.json) before spending. Music 2.5 uses composition_plan.chunks. The sections format belongs to v1. Store the exact payload and compare an identical repeat before interpreting a one-variable change. Record perceived similarity separately from preference. Check whether the requested change came through and whether the rest stayed recognizable. Timing alone cannot establish vocal identity.

For local experiments follow the private lab README. Never route a local comparison through the public client.

## Check the provider boundary

Use the [provider check](../provider-check/SKILL.md) before advising on capabilities or changing generation. Match the question to the [prompt guide](https://elevenlabs.io/docs/overview/capabilities/music/best-practices), [composition plans](https://elevenlabs.io/docs/eleven-api/guides/how-to/music/composition-plans), [audio stream](https://elevenlabs.io/docs/api-reference/music/stream) or [detailed stream](https://elevenlabs.io/docs/api-reference/music/compose-detailed-stream). For lyrics distinguish requested words from performance timestamps. Verify the timestamp option and actual event framing before promising synchronization. Never infer historical availability from a creation endpoint.

For arrangement changes, compare the complete source, refined plan and intercepted SDK bytes. Verify the last instruction survived, then compare section boundaries, local directions, exclusions and performed words. Separate timing from feel. A valid total can hide misplaced drops, and different labels can hide identical backing.

Test Create through the phone UI and its authenticated queued POST /song. Chat preview and direct briefs use other paths. Replay multiple independent responses to one input, including a fresh holdout after fixes when authorized. Compare the whole input, scope of shared and local cues, section boundaries and saved request. Include paraphrases, omissions, and contradictions. Never tune to one accepted answer. Check one submission through playback and reload. On a lost reply recover by ID. Keep fixtures synthetic, actual responses private and paid calls out of automated tests. Report simulated playback separately from a verified live recording.

## Verify one handoff

Use standing authorization for useful local and live listening experiments without repeated approval. Separate private comparisons from the one recommended song. Keep lyrics, model, length and format fixed where possible. Compare the same time points and actual hook returns. Record changes in voice or groove that complicate attribution. Stop once the question is answered. Explicit spend limits or pauses override this.

- For chat follow the [owner client](../orchestrator/SKILL.md). Where a term must survive refinement, set private input `requiredCues` to groups of acceptable phrases, e.g. `[["double time","rapid verse"],["sub bass","808"]]`. Each group needs a match outside lyrics. This lexical check cannot judge negation, meaning or audio. For a vocal correction, check normalized choices and the enhanced plan before music dispatch. Require the intended delivery, actual words when requested and no global vocal exclusion. A ban on a vocal effect does not ban the voice. Keep the original request ID through preflight corrections. A miss stops before music but refinement can cost money. Do not weaken a failed check just to submit.
- For implementation test dropped cues, exact lyrics, an instrumental, a backing-only exclusion and a lost response with fixtures. Keep automated tests offline.
## Run one take

Use the [take runner](take.mjs) from the shared checkout. Pipe the private JSON described in the owner client skill, omitting requestId, to `node --env-file=.env skills/music-generation/take.mjs generate NAME`. Choose one stable lowercase name per approved take. Separately supply a distinctive public-safe `title` (1–72 characters) for both direct and refined takes. Draw on a concrete image or musical gesture. Keep it out of the provider prompt. Never send a numbered placeholder or proceed without title support. Verify the saved title before sharing. It checks configuration, reserves a private UUID, refines, submits once, follows the job and runs the public recording review. Read the returned samples together. Private recordings skip guest checks.

Choose `"enhance":false` for an agent-authored, ready-to-send prompt with explicit integer `seconds` (3–600). Write the complete direction, including any desired vocal language, arrangement, exclusions and original lyrics. This passes the trimmed prompt (1–4100 characters) directly to ElevenLabs. No profile, expansion, dynamic duration, preview, photo or choice controls. Cue groups check the supplied direction. Visibility, music cost and separate cover generation still apply. If unsupported, stop. Never substitute a different mode without a decision.

For rough ideas, structured choices or Dynamic, omit the flag. The default path requires successful refinement and verifies its preview before music submission.

After any interruption or failure run `node --env-file=.env skills/music-generation/take.mjs status NAME`. It only looks up the original job and repeats the review if public. Never change names to bypass a reservation. Treat unknown spend as unresolved.

## Review a saved take

Run `node skills/music-generation/review.mjs PUBLIC_UUID EXPECTED_SECONDS` from the shared checkout, or substitute a local MP3 path for a private experiment. The [review script](review.mjs) needs ffmpeg and ffprobe. It checks guest page and byte ranges for public IDs, decodes the recording, checks duration and returns format plus sample offsets in an ignored private folder. It never submits or publishes music. Keep the request UUID for separate status and cost reconciliation. A failed review only warrants a read retry.

Before opening a player, listen to the start, middle, intended payoff and ending. Check for unexpected silence and missing midrange across the file. Investigate outliers against a known good take. A working player proves transport only. Label planned cues as intent until verified by ear. Hold failed takes and avoid automatic paid retries. Compare vocal force, groove and fatigue. Report one recommendation, verified link, available costs and one useful listening question. Run `node --test skills/music-generation/*.test.mjs skills/orchestrator/song.test.mjs` after tooling changes.
