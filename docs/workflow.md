# Fast preview workflow

Use Node 24 and install dependencies with `npm ci`. Run `npm test` without keys, then `npm start` and open http://localhost:3000 (check PORT). The station requires a password of at least 16 characters and an ElevenLabs key. Without these it shows setup guidance. Authorized public links can still play saved songs. Only `npm start` loads an optional local `.env`. Existing environment variables take precedence. Keep credentials out of Git. Tests use mock providers. One Railway preview instance serves the UI and proxies music generation. The playback order belongs to the tab. One server worker owns durable generation on the existing volume. Keep one replica and one writer.

## Common commands

Run from the linked checkout with dependencies installed. Pass `PLAYWRIGHT_MODULE` as the path to Playwright Core when installed separately.

| Task | Command |
| --- | --- |
| App, workflow and docs checks with local HTTP tests enabled | `python3 scripts/dev.py verify` |
| Same checks plus selected Chromium journeys | `python3 scripts/dev.py verify journey recovery lyrics` |
| List journey names | `python3 scripts/dev.py verify --help` |
| Fetch refs and check clean candidate, version and UI approval | `python3 scripts/dev.py gate` |
| Repeat with exact staging identity before merge | `python3 scripts/dev.py gate --published` |
| Observe both hosts during rollout | `node scripts/preview.mjs watch PREVIOUS_SHA` |
| Verify exact merged SHA, storage, locked views, installation and offline recovery | `node scripts/preview.mjs smoke MERGE_SHA` |
| Also check owner and guest playback with existing tracks | `node --env-file=/path/to/private/.env scripts/preview.mjs smoke MERGE_SHA --owner` |

Use full SHAs. Watch reports transitions and requires six matching samples after a change. Smoke verifies the expected revision separately. For browser installation use a temporary regular profile. Incognito can report installation blocked. The optional owner run opens a session and signs out, blocks learning and other writes, and reports missing samples. It never submits generation or toggles visibility. Media time confirms progress only. Keep full test logs and screenshots in their private temporary directories. Share only relevant failures and synthetic evidence.

If Git authentication fails after the gate, run `python3 scripts/dev.py connector` for a clean single commit. Review the paths. Use the GitHub connector to create a tree from the base tree and committed file contents, with null SHA for deletions. Compare the returned tree to `tree` before creating a commit parented at `expected_sha`. Update staging without force using that expected head. If it moved, resync and retest. Fetch, compare `git diff --exit-code HEAD origin/staging`, and switch the linked worktree to the published SHA for the final gate. The connector can assign a different commit ID to identical files.

## Handoff

Use the existing **Music Orchestrator** and **Music Dev Agent** sessions. Locate the exact title with `list_threads` and verify the project root with `read_thread` before messaging. Keep thread IDs out of Git. Do not spawn a replacement if a session is missing.

Use one message per decision or handoff. Keep logs and screenshots in private files. Include paths and only the result needed to act. Use the existing return thread and `send_message_to_thread`. Never send a separate acknowledgment or mirror internal coordination to the owner.

- **START** · Orchestrator publishes approved work on staging, then sends the compact `plan.py dispatch` output once if the developer is idle. Active developers reread staging at sync. Interrupt immediately for a pause, changed active scope or conflict. Combine related changes and avoid repeating the backlog.
- **REVIEW** · Developer sends batch IDs, candidate SHA, paths to the [phone evidence](ui-review.md), verdict and gaps. Orchestrator inspects and replies once with the recorded approval or consolidated corrections for that SHA. For revisions, send only changes and new evidence.
- **BLOCKED** · Name the blocked step, evidence and exact decision needed. Orchestrator resolves it or answers with the next action. If a decision needs the owner, ask once. A pending review alone is not a new blocker.
- **DONE** · Developer rereads staging before stopping and sends one closeout per verified batch with IDs, live or staging status, revision, version and URL if deployed, outcome, limitations, spend and owner action if any. Combine a cleanup blocker with this report. Orchestrator verifies and closes the backlog. Closure is the receipt. Reply only for unresolved work.

Deduplicate by batch, message type and revision. Handle new evidence, changed scope and urgent stops even on the same revision. Do not chase a pending decision or send a second dispatch after a closeout. Continue independent work while waiting.

Keep the shared staging checkout clean. Fast-forward only when clean. Develop in a separate worktree and reconcile remote advances before integration. Neither session resets the other's work, force pushes or stages unrelated paths.

If delivery fails, record the handoff in docs/handoff.md and report the failure once. Files cannot wake a session. No scheduled polling.

## Publish and recover

- GitHub staging is canonical for preview. Confirm remote head before work. In a synced checkout use `git fetch origin staging` and `git worktree add -b batch/ID ../music-ID origin/staging`. Remove only a clean merged worktree. If local Git is unavailable, read the remote tree and publish only scoped files through the GitHub connector with a non-forced update. Never overwrite an advanced head. Reconcile and retest.
- Run focused tests during edits. Before publishing run npm test, python3 scripts/check.py and independent review for meaningful changes. Prepare and verify the release version as described below. Use [planning-queue](../skills/planning-queue/SKILL.md) from shared staging. Run `python3 scripts/plan.py hold` before the final fetch and verification. Keep it active through retries and sync. In cleanup, even after abandonment, run `python3 scripts/plan.py resume`, then reread staging. If replay fails, preserve the queue and report conflicts directly to Music Orchestrator. Recheck if the candidate changed.
- Check Railway radio preview source. If tracking main, merge staging through a PR. If tracking staging, deploy directly from staging. Set RADIO_PASSWORD and ELEVENLABS_API_KEY only in service variables. Use a restricted key with a credit cap. No real calls from CI. Check the intended SHA at /health and GET / on both public domains during rollout and again after traffic switches. If any fail, record the window and request IDs, check the new replica and confirm sustained recovery before reporting success. Exercise the locked screen and guest privacy on both domains. For authorized paid verification, set `"public": false` for one short private request per environment, check playback, artwork and usage, and record only sanitized results in the handoff. Never replay an uncertain submission.
- If broken, pause publishing, redeploy the last verified Railway deployment or revert the offending change on staging. Check revision and journey again. Disable generation by removing the key if spending is at risk. Rotate exposed secrets.
- No production target today. Before opening production, protect main, require passing CI and PRs from staging, isolate data, secrets and analytics and establish deployment authorization. Then release approved batches automatically through those gates. Recheck merged revision, mobile and desktop journeys and rollback readiness. Revert via PR if needed.

## Release version

Use **breaking.major.minor**. Choose the largest impact in the batch, increment that position once and reset every position to its right to zero.

| Level | Use for | From 0.1.8 |
| --- | --- | --- |
| breaking | Incompatible changes | 1.0.0 |
| major | Substantial compatible features | 0.2.0 |
| minor | Fixes and smaller improvements | 0.1.9 |

1. Fetch `origin/main` and run `npm run release:prepare -- --level major` in the linked candidate with runtime edits present, replacing `major` with the chosen level. Omitting the flag defaults to `minor` for a new batch. Preparation updates the package and both lockfile versions together. Planning and workflow edits alone and identical redeployments keep the released version. Repeat after sync under the hold. A retry keeps the prepared version. If the level changes, reconcile all three version fields with main before preparing again. Commit both manifests with the candidate before requesting UI review.
2. Run `python3 scripts/test_release.py` to exercise the release history fixtures. From the clean candidate after fetching main and staging run `npm run release:check` before pushing and again before merging. This local gate compares the committed version against released main and runs the UI review check. Confirm the PR head still matches the checked commit. A retry or additional fix in the same batch keeps its number. Reconcile changed bases or inconsistent manifests before continuing.
3. Compare the numeric label against the released package on both hosts. Redeploying an older artifact for rollback restores its original label. To ship a code revert as a new release, retain the current main manifests and prepare a new version at the appropriate level.

## Browser access

Settings shows only the numeric package version served with the document, including in local previews. An open PWA keeps its label until reload. Check the full deployed revision separately at `/health`.

The unlock form defaults to 90 days on one browser profile and hostname. Uncheck Remember on shared devices for a session cookie. Remembered cookies and their signatures expire 90 days after unlock. Session cookies keep their 30-day signed maximum. Already signed cookies keep their original expiry. Browser session restore may retain session cookies. Confirm Sign out before leaving. Cancel, Escape or Back dismisses the dialog without stopping playback. Existing session cookies have a bounded migration window and keep their original browser lifetime. A fresh unlock enables persistence. The signed HttpOnly cookie is Secure except on local loopback HTTP. Changing either credential invalidates access.

The station retries read-only access checks before offering Retry. A tab can recover its in-memory draft and queue after a network interruption if the same session returns. Reload clears the queue. Explicit lock clears the cookie and stops queued work across tabs. The volume stores revocations through expiry in .locks.json. A song already submitted may incur charges. Login rate limits remain in memory.

Railway runs Node directly with a five-second drain window. SIGTERM closes the listener, aborts upstream calls and lets pending local writes finish. Wait for active songs and covers before deploying. The single volume may briefly interrupt traffic during handoff. Check the outgoing deployment for the shutdown log and verify the replacement separately.

## Private recordings

Railway uses the single service volume mounted at `/data`. Local recordings use the ignored `private/radio` directory or `RADIO_DATA_DIR`. Tests use disposable directories. Keep one replica. The library writes the MP3 before publishing its metadata, then adds the cover separately. Prompts, votes, credit information and the library listing require an owner session. New recordings from the app and chat become public by link when saved. Existing tracks retain their visibility. For a private recording send the JSON boolean `"public": false` to `/song` and to `/refine` when previewing. Visibility must match the preview. Pending streams remain owner-only. Uploaded photos stay private. Public links allow anyone with the URL to play that recording and see its generated title and artwork. Making it private blocks new requests, including byte ranges. It cannot recall media already received.

Each submission reserves its request ID before provider calls. A duplicate cannot submit again after a restart. The browser polls for long jobs. A deploy can interrupt a job, so check Up next → Add to queue → Recent and the credit balance before submitting again. The station permits one composition at a time and up to 12 attempts per rolling hour. Longer songs can cost more. The station uses the request cost header when available. It never assigns a change in the overall account balance to a song. Use a capped key. A key without subscription read access may show no balance.

Ordinary creation requires `OPENAI_API_KEY`. One enhancement and at most one repair precede the music request. Artwork starts only after saving. Suggestions are requested explicitly, at most 12 per rolling hour, and use up to six prompts and their ratings. Never repeat music or artwork automatically. Restarting clears the in-memory suggestion limit. Run `CI=1 npm test` to include loopback tests for private assets, persistence and polling.


## Delayed music credits

When a song has no request cost, the owner library checks ElevenLabs workspace usage after one minute. Two consecutive checks at least a minute apart must find the same isolated API music charge matching the model, duration and timing of one recording. The library labels this an estimate. Older songs use the 15 seconds before the save time when submission time is missing. Timing alone cannot prove which request incurred the charge.

If the report is missing, inaccessible or ambiguous, the cost stays pending for up to three more checks spaced at least 1, 3 and 15 minutes apart. After that it shows as unavailable. Checks run on authenticated library reads, one recording at a time, and the attempt count persists across restarts. The station sends only a time window and grouping parameters. It stores no workspace usage rows.

## Refinement and rejection

Send a whole number of seconds (3–600) or the literal string `dynamic`. The composer starts in Dynamic. A single OpenAI response chooses 90–240 seconds for Dynamic unless the request already specifies an in-range duration and writes the arrangement, any original lyrics and two candidate public titles. The server uses 180 seconds with a warning for missing or invalid Dynamic timing. Manual timing always takes priority. Require a distinct, public-safe title before dispatch. When both generated names fail, use the remaining attempt to name the validated brief without revising its words, duration or sound choices. Legacy songs keep their stored title. Create and enhanced requests accept 8,000 UTF-16 code units. Longer drafts remain editable and cannot be submitted. The [4,100-character prompt limit](https://elevenlabs.io/docs/api-reference/music/stream) applies to direct briefs. Only direct briefs use prompt and music_length_ms for full songs.

The station requires successful enhancement for ordinary requests. The original stays in the private library on success. Mark original lyrics with a trailing Lyrics: block to preserve line breaks. On failure keep the editable draft in the original tab and stop before music and artwork. OpenAI work may have incurred charges. Only known provider codes select specific guidance. An unknown 400 does not establish why a request was declined.

For agent submissions require `explicitTitle: true` on the authenticated session. Supply a separate `title` with a safe, unique name of 1–72 characters. Outer whitespace is trimmed. Recording numbers are reserved. Send the same title on `/refine` and `/song` when using a preview. Omitting it on both preserves automatic browser naming. A duplicate title returns 409. Check job status before deciding how to resolve a conflict.

For a finished text brief, also require `directBrief: true` from authenticated `GET /session`. Stop if the flag is missing. Send `POST /song` once with `enhance: false`, a required title, a fresh request UUID, 1–4100 characters and an integer duration from 3 to 600 seconds. Set `public: false` for private recordings. An optional local slot and boolean `progressive` are supported. Omit choices, photo, preview and resolvedSeconds entirely. This path trims only outer whitespace and preserves internal line breaks. It skips refinement and personalization, keeps the title outside the music prompt and can still commission cover art separately. A missing refinement is intentional. Omit `enhance` or use `true` for ordinary requests and previews. After a lost response check `/jobs/UUID` with the original ID. Never submit again.

For a manual check before spending music credits, an unlocked owner can POST the prompt and seconds to /refine with the same session header as /song. This uses up to four OpenAI requests and shares the suggestions limit. Review the returned title, resolved seconds and brief privately. Submit the same prompt and original seconds setting with the returned token in the preview field of /song. The latest preview is single-use, tied to that session and valid for five minutes. Check the original job ID after an uncertain submission. Never automatically resubmit.

Follow the [OpenAI error guidance](https://developers.openai.com/api/docs/guides/error-codes). One repair budget covers the proposal, its review and the title. Retry recoverable validation failures once. Back off with jitter for transient failures and honor Retry-After up to five seconds. Stop if the requested delay is longer, credentials or quota fail, access is revoked, or a response refuses the request. Never repeat an ambiguous refinement after restart. Record only category, stage and elapsed milliseconds. Use `python3 scripts/dev.py verify enhance late-art` for phone recovery, Reset sound, valid progression and the synthetic provider suite.

## Artwork and background audio

The sleeve shows the selected song. Media controls use its artwork or the station icon for photo songs. Switching tracks or clearing playback removes its art. A separate offline decoder estimates energy in 40 ms windows from an authenticated audio read of up to 12 MB. The full Listen background follows measured energy, low frequencies and transients at native playback time. The background uses only the selected track’s sleeve and palette. Pausing retains a still frame. The 2D canvas draws waves only when analysis detects sound. Artwork remains visible during silence or unavailable analysis. Missing or delayed covers use a stable locally drawn landscape per recording. The server checks orphaned generated JPEGs on read and distinguishes pending, failed, absent and ready art. No automatic paid retries. Pause, reduced motion, hidden tabs and secondary pages suspend drawing. Previous uses the last 50 started tracks in memory in this unlocked tab. Going back moves the displaced song to the front of Up next. Lock or loss of session clears this history. Playback does not depend on analysis.

Open Up next → Add to queue to browse all saved songs. Recommended prioritizes likely matches. Recent includes disliked and previously played recordings. Search runs locally and combines with Favorites only, Genre and Mood in Filters. Genres and moods come from explicit terms in descriptions. Tap a cover to play or the plus to queue a song. The first add starts an idle player. Tapping the checkmark undoes an add while a song is waiting.

Tap the title for ratings, sharing, arrangement reuse and Details. Details shows creation time, cost and prompts. Song info on the player shows the same device-local creation time above the prompts when available. Back returns to the filtered list. Refresh retrieves the latest recordings. Lock clears search and loaded songs from the page.

Leave the tab open and start playback before switching apps. Browser and device policies can interrupt audio or restrict lock-screen controls. Closing or discarding a tab stops playback. Station Lock stops audio and clears the queue, metadata and private artwork. Verify lock-screen controls, audio focus and battery-saving behavior on the intended Android device.

Pending requests remain in Up next until the first item is playable. Reordering changes playback order. Removing a suggestion leaves every earlier row in place. Removing an accepted request before music dispatch cancels it. After dispatch it only leaves playback and credits may apply. Find saved recordings in Add to queue → Recent. Automatic recovery checks the original IDs. Check status is reserved for repeated network failures.

## Phone review

Inspect both themes at 390×844, 320×640, 430×932 and a desktop width. Use disposable fixture recordings. Compare the tapped queue button coordinates across repeated adds, visibility changes and refresh. Play from Add to queue, open a song by its title, and return to the filtered results with Back. Verify scroll, focus and draft restoration. Drag Up next by the handle or focus it and use the arrow keys. Check sheet dismissal by swipe, Escape and Back. Simulate slow jobs and a lost response with the keyboard open. Confirm one submission and status checks against the original job. Keep screenshots outside Git.

## Single-song creation and playback

Create song has a private draft with optional sound choices. Generate submits it once. The station validates bass, pace, energy, voice, style, instruments and mood before refinement, binds them to the preview and puts their direction first in the submitted prompt. A Dynamic request can use a concise 90–150 second arrangement. Fixed timing remains available.

Only Generate submits music. The old planner and its song grants return 410. The sleeve plays a favorite or resumes the current song. Auto queue stores an opt-out locally and fills up to two slots from available saved songs after playback begins. Explicit requests have priority. Advancing never commissions new music. Only the current ID and substantive sound cues invalidate stale automatic suggestions. Dismissing a suggestion must preserve every preceding row. Check the same synthetic catalog with `node scripts/repeat.mjs` and run `node scripts/journey.mjs` to verify stable queue order.

Repeat one uses native looping and preserves the existing selection, history, question and queue. For a progressive request, do not rewind until the recording is saved. Verify two wraps on each player, turning off, manual track changes, error and lock. The exposed vinyl uses the existing analysis for one turn per four beats, falling back to 72 BPM. Check rotation, steady sleeve bounds, pause and reduced motion with `node scripts/vinyl.mjs`. Synthetic timing tests do not establish tempo accuracy for every recording.

The server setting `MUSIC_PREFERENCES` is optional. Set or remove it and restart to change private defaults. It guides creative text requests only. Never log its value. Explicit choices, descriptions and lyrics take priority.

Idle requests can begin from the authenticated Music 2.5 MP3 stream at 48 kHz and 192 kbps. The same job owns one bounded buffer and one listener. A 48 KB head start permits playback before completion. A partial response never appears among saved songs. After complete frame and duration checks, normal file access supports ranges and replay. The player keeps its existing source through save. On unlock, return or reconnect the client discovers outstanding jobs and recent unseen results via authenticated GET /jobs. Tab storage holds a fallback identifier for a lost initial reply. No draft, photo, audio or cookie goes there. A check cannot submit. Once resolved or locked, clear the pending key. Verify first sound independently of play events. For an explicit benchmark only, send `X-Measure-Music: 1` with a progressive submission for request timing headers.

Create song can attach a photo for Generate. The browser resizes it to JPEG and the server checks dimensions and re-encodes it. OpenAI translates it into musical direction. If interpretation fails, no music is submitted. Dictation sends a short WebM clip for transcription and inserts editable text at the cursor. Dismissing the field or locking cancels capture. New photo songs keep the sanitized JPEG as their private cover. Sharing the song exposes only the audio and a neutral station icon, also used for OS artwork. Earlier uploads are unavailable. Dictation audio is discarded. Run `node scripts/sparkle.mjs` with Playwright Core and Chromium available for the two-request regression. Set PLAYWRIGHT_MODULE to its module path when installed separately.

## Installing Jinx

Open https://radio.jawand.dev/ in Android Chrome and choose Install app or Add to Home screen from the browser menu. When Chrome offers installation, station Settings also shows Install Jinx. Launch opens the station root. Installation on another hostname uses separate browser storage. The worker only supplies Retry when a station navigation fails to reach the network. It does not store a shell, songs or requests. Normal launches fetch the current release without reloading a playing tab.

To compare screen-off audio privately, play a saved recording for 30 seconds with the screen locked. Repeat at the same point and volume on the same device and output route from https://radio.jawand.dev/?audio-check. In that tab, open Add to queue and tap a cover to open the same recording directly in the browser player. This leaves the station and its temporary queue. Use the normal root URL to return. Do not share the media URL. Report sound, return position and any interruptions for each player separately.

For a device interruption, enable Settings → Playback log before testing. The most recent 80 transitions stay in memory until Stop and clear, sign-out or reload. Compare the same route after external dictation resumes automatically, then after a deliberate pause and play. Test each for 30 seconds with the display off. The log records taps, media state and position, with no song information or transmission. Check sound separately.

### Rendered release checks

With Node 24, Playwright Core and its Chromium installed, run the following from the candidate worktree. If Playwright is installed elsewhere, set `PLAYWRIGHT_MODULE` to its absolute module path. These scripts use synthetic recordings on loopback and require no credentials.

```sh
node scripts/journey.mjs
node scripts/browse.mjs
node scripts/recovery.mjs
node scripts/sparkle.mjs
node scripts/ideas.mjs
node scripts/visibility.mjs
node scripts/late-art.mjs
```

The journey prints a private temporary directory containing viewport PNGs. Compare both themes, especially 320 and 390 pixels, against the prior release. Verify the radio transport, direct Create song sheet, aligned Settings rows, Add to queue, navigation focus, keyboard and ready queue action. The recovery test interrupts startup, playback and submitted jobs. Check that status reads use the same ID and do not submit music again. A simulated visibility change cannot establish whether a physical speaker remains audible.

Follow [phone review](ui-review.md) for the independent walkthrough and reviewer record. Commit the candidate and send its SHA, fixture frames, verdict and device gaps to the orchestrator. Under the planning hold after the final fetch run `npm run release:check` from the clean candidate before merging its PR. Recheck any changed candidate. Verify both deployed hosts with existing recordings and check the served revision.

The optional playback log keeps the last 80 transitions in memory until cleared or locked. Use start source, play result, system actions, volume, mute and queue state to distinguish interruptions from an empty queue. Media time and accepted play calls cannot establish audible output. Compare an output measurement and physical Android listening before attributing silence to an app or OS action.

Start the playback log before Generate to measure elapsed milliseconds from the tap. Server durations cover refinement, SDK setup, music request to first byte and accumulation of the first 48 KB. Compare interrupted waits, stream readiness, loaded data and playing events against these stages. A response can report several earlier stages together. The log contains no prompt or song ID. The late artwork journey uses loopback fixtures for a failed first read, a corrupt image, paused playback and a visibility change. It never buys a recording.

Use `node scripts/preferences.mjs` with the same Playwright environment for listening preferences and the blank composer. It uses local audio and controlled played ranges for the listening threshold. Check the first question after 15 seconds of played audio, return from a hidden page or dialog, and spacing across reloads for direct selections. Manual and Auto queue transitions can each ask a question. Two dismissals suppress the next two opportunities. Answers update bounded local-period and fallback weights. Undo restores the original slot even after a clock change. Verify the question leaves the player and queue in place, answers and Undo do not vote, and selecting and editing starting points produces one request only at Generate. Never count a scripted run as real listening feedback. Intercept `/taste` in live read-only verification.

Private listening summaries live in `taste.json` beside the recording directories. Each song has capped, weekly decaying scores and a coarse local period. A replay requires an intentional selection after meaningful listening. Early skips use less than a quarter of the recording, late skips at least four fifths. Use early skips divided by starts alongside replay, sustained deliberate selections and discovery likes. Passive playback supplies no positive weight. Reset clears summaries and trait answers, preserving ratings, recordings and switches.


Use synthetic tracks for sharing tests. The visibility journey checks delayed and lost replies in the player and saved song details. A failed confirmation must leave Copy disabled until a fresh read resolves the state. Never toggle a live song for verification.

The ideas journey checks one structured suggestion, editable sound controls, rerolls, Undo and interrupted requests. Run Sparkle alongside it to check the final mock music payload. Check Chopped with full lyrics and with explicit wordless instructions separately. Text refinement can verify written structure only.

## Sound match and playback checks

Settings → Music → Sound match opens the latest private set. Starting a set explicitly commissions four 15-second music requests, one at a time. The displayed estimate uses 825 credits per minute. Only returned provider costs are confirmed. Stop prevents the next submission. The first complete pair can play while later clips finish. Check set reads state without repeating the request. A restart cannot retry an uncertain charge. A new set replaces the previous set in the private `.match` directory. Quiz audio stays separate from saved songs, sharing routes and ordinary listening history. Undo and reset affect learned signals. Reset keeps recordings and the current set.

Up next → Add to queue opens saved songs. Recommended uses local ranking, Recent uses creation date. An added song stays checked until undone or played. The first manual add starts that song on an empty idle player. The picker stays open. A failed start offers Retry in the same row. Further adds promote automatic suggestions to manual positions and preserve paused playback. Shared song pages use the same offline audio analysis and native playback as the main player, with only the public artwork.

Run the following with the same Playwright environment and synthetic data. Never commission a set or cast live votes to verify a release.

```sh
node scripts/sound-match.mjs
node scripts/queued.mjs
node scripts/shared.mjs
node scripts/picker.mjs
node scripts/first-add.mjs
```

## Timed lyrics

Full songs use [Music 2.5 detailed streaming](https://elevenlabs.io/docs/api-reference/music/compose-detailed-stream) with `with_timestamps: true` and 48 kHz, 192 kbps MP3. Sound match keeps its binary stream. The [provider schema](https://api.elevenlabs.io/openapi.json) names `audio_chunk`, `words_timestamps`, and integer `start_ms` and `end_ms` fields. SDK 2.86.0 serializes the flag but its string iterator parses individual lines as JSON. Read SSE at the intercepted fetch boundary instead. The exact audio payload envelope and live timing remain unverified. Use the next authorized recording to check them without logging content or resubmitting a paid job.

Lyrics uses validated performance words or an eligible screened draft. It replaces the cover in place and leaves transport controls available. Song info uses the private sheet only on the signed-in player. The guest reader checks sharing again at `/s/:id/lyrics` on open and return. Revocation blocks new reads. It cannot recall words already received.

Run `node --test test/performance.test.js` to compare the same 48 KB playback threshold under simulated delivery. Run `node scripts/lyrics.mjs` with the Playwright environment above for both players. Use `--before /path/to/previous/checkout` for comparison frames. The late artwork test checks streaming through save. These checks use no paid requests.

## Reusing a recording's arrangement

Open Add to queue, tap a supported song’s title and expand Reuse arrangement. Playing or queuing a saved song remains free. Generate requests one new recording, public by link by default. The same seed can still produce a different performance.

For ordinary songs, compile the structured refinement into Music 2.5 chunks. The [provider schema](https://api.elevenlabs.io/openapi.json) pairs a numeric seed with composition_plan and excludes prompt. Keep direct briefs and Sound match on their existing paths. Validate and persist the exact payload in private recipe.json before dispatch. Verify SDK serialization against it. An interrupted reservation never authorizes another submission. Never print recipe files. The separate provider-id file holds the optional song-id header.

A reuse request supplies a new requestId and reuse with id, fresh and tweak. Only a nonempty sound change invokes a single style edit. Exact and seed-only variations skip creative requests and use local sleeves. Check with `python3 scripts/dev.py verify reuse lyrics`. Fixtures prove serialization, persistence and browser behavior. Provider reproducibility requires separately authorized evidence.

### Interrupted generation

Check the recording failure stage before attributing a charge. Only a failure before dispatch establishes that nothing was submitted. The private provider ID is saved at headers when available. A stream or frame failure after dispatch can still be billed. Never submit again to investigate. Terminal SSE metadata cannot replace frame validation. A complete final event and bounded encoder padding are accepted, but shortened or malformed recordings must stay out of the library.

Run `python3 scripts/dev.py verify recovery journey` for interrupted Create, explicit retry, background completion, deliberate pause, removal, reload and blocked playback. The initiating tab can try playing once when idle. A restored job waits for Play. Simulated visibility tests verify app intent only.

### Lyrics and motion follow-up

The player and shared reader prefer valid performance timestamps. Small overlaps end at the next onset. Clock resets, large overlaps and sparse timings disable highlighting. Only a screened, dedicated generated block can supply a labeled draft. Derive it on read, never from the original request or a direct brief. Revalidate public access on each lyrics fetch. Timing counts can distinguish absence from rejection for future calls. No provider guarantee prevents a style cue being sung.

Use `python3 scripts/dev.py verify shared lyrics` to compare the same audio on both players. The server maps unambiguous genre cues to a fixed shape. The existing audio analysis drives peaks, arcs and pulses without touching native playback.

### Private listening preferences

Questions use about 12 seconds of distinct played ranges. A hidden player defers exposure. Test with `python3 scripts/dev.py verify preferences queued`. Compare a light morning and a heavy evening at the same tempo. The stored summaries are separate from the original requests. Only fixed musical traits can enter creative guidance. Settings explains the basis for each suggestion. Ratings and tags represent preferences and requested attributes, never acoustic measurements.

The owner can preview structured corrections using a private JSON file outside Git. Supply a fresh UUID in `event` and one to 32 `entries`. Each uses a trait and value from `public/profile.js`. Optional fields include `slot` (morning, afternoon, evening or night), `genre` (as shown in Filters), and true flags for `avoid`, `tentative`, `temporary` (one hour) or `forget`. Use one entry per trait and context. Keep the same event ID for the same update. Never import raw conversation. Keep all output private.

```sh
node --env-file=.env scripts/preferences-client.mjs preview "$PRIVATE_FILE"
node --env-file=.env scripts/preferences-client.mjs apply "$PRIVATE_FILE" "$PREVIEW_REVISION"
node --env-file=.env scripts/preferences-client.mjs read
```

Only apply approved statements. Preview uses the current revision without a write. A changed revision requires a new preview. Apply checks readback and locks its own session. After interrupted delivery, check readback before any other action. Reset clears the structured profile, suppresses old environment defaults and keeps saved ratings. Prefer explicit requests over temporary steering, scoped answers, ordinary preferences and weaker listening evidence.

### Player regression checks

Run `python3 scripts/dev.py verify lyrics shared late-art preferences queued` after changing the listening surface. Check all six action targets in one row at 320px. Follow Lyrics → Song info → Back while playback continues. Opening a sheet must preserve the lyric toggle. A track change or lock clears the prior recording’s text. Verify guests have no song information action or prompt fields.

Intensity feedback is directional. The server records the displayed question, song, period and any clear descriptive intensity cue. A cue is an inference from the request, never an audio measurement. Unknown or extreme cues cannot establish a new absolute setting. Keep deliberate choices intact. Confirm that a retry uses the original exposure and Undo restores the earlier signal. Use synthetic songs and votes only.


### Durable generation

A queue-aware client sends one UUID and queue=true per explicit Generate. The station reserves the ID and disk budget and atomically replaces the private .requests.json journal before acceptance. Four requests can be outstanding. The rolling 12 per hour limit includes Sound match and survives restarts. Older clients keep their single-job busy response. Restored jobs wait for Play. Terminal rows retain status for one day, pruned on writes, with permanent per-ID reservations preventing duplicate spend. Never delete a reservation to retry.

Run `node --env-file=/path/to/private/.env scripts/preview.mjs idle` immediately before merging releases once the durable queue is deployed. Defer when busy or uncertain. Coordinate a quiet rollout window because new submissions can still arrive during a build. SIGTERM closes admission and worker advancement and allows up to 3.5 seconds for in-flight work before abort within Railway's five-second drain. Use `python3 scripts/dev.py verify rediscover recovery browse journey` to exercise restart and browser recovery locally.

On restart queued inputs and prepared plans resume subject to lock, credential and expiry checks. Ambiguous refinement or music dispatch is terminal. Check provider usage before considering another explicit request. The [provider schema](https://api.elevenlabs.io/openapi.json) documents song-id on detailed streaming. Treat it as diagnostic metadata only. A completed recording must match the saved digest before publication. If metadata publication failed, repair storage and restart to finalize the existing bytes. No provider call is needed. Never expose incomplete files or copy the journal, photos, requests or credentials into logs.

### Sound conflicts and generation settings

Run `python3 scripts/dev.py verify conflicts generation enhance ideas preferences sparkle lyrics browse` with synthetic fixtures. Compare both orders of selection, explicit exclusions, mixed performances and local instrumental breaks. Keep the original wording private. Use the same conflict parser at edit and admission. An unresolved conflict must stop before any provider call. Check the resolved direction, words and exclusions in the serialized SDK body.

Open Generation settings from Song info or a saved song. On the owner-only generation route, compare the copied query and body with the intercepted music call. Check the private generation.json written before dispatch survives interrupted publication. Never attach it to library metadata or a public link. For older songs show only saved fields and frozen arrangements. Missing origins stay unknown. Do not copy live settings into test output.

### Arrangement checks

The version 2 recipe uses the [ordered Music 2.5 chunks](https://elevenlabs.io/docs/eleven-api/guides/how-to/music/composition-plans). One response includes a display summary, shared styles and exclusions, and sections with local instructions, timing and performance words. Compute cumulative boundaries from explicit bars, BPM and meter. The final span includes an explicit tail. The independent reviewer checks merged styles for contradictions. The owner preview returns the frozen music query and body. Title repair and preview acceptance keep the seed and chunks. Existing version 1 recipes remain usable without converting their prose.

Run `npm run test:plans` for the offline corpus, intercepted SDK bytes, rejection and recovery cases and simulated startup. Run `python3 scripts/dev.py verify long-brief conflicts enhance reuse recovery lyrics late-art` for browser and persistence checks. The long brief journey uses a real clipboard on loopback. Keep all examples synthetic. Compare the request against independent expectations including the last section, both switches, exclusions and section-specific words. A valid request cannot establish the sound of the recording.

For offline inspection use three private paths outside the repository. Supply a plain UTF-8 description, a saved structured model answer matching the schema in creative.js and score.js, and an unused output filename. An optional fourth argument supplies manual seconds. This command uses no credentials or network. It writes only the intercepted request with owner-only file permissions. It does not estimate model adherence.

```sh
node scripts/inspect-plan.mjs "$DESCRIPTION" "$ANSWER_JSON" "$NEW_PRIVATE_OUTPUT"
```

An authenticated POST to /refine is a separate, potentially billable text preview. It never submits music. Inspect music.body and music.query privately and discard the token if no recording is authorized. Never use real requests as test cases.

The source checks recognize named sections, bar spans, duration and clock ranges. They cannot judge arbitrary prose, poetic meaning, language pronunciation or audible performance. Ambiguous scope can require clearer labels. For unusual arrangements specify each section on its own line and give the total duration, meter and tempo. Overlapping or infeasible explicit timing must stop before music.

### Independent review

Before a new enhanced song or preview, send the effective request, controls, duration and compiled chunks to a fresh Responses call. Use [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs/) with storage disabled. No tools, prior messages, history or private defaults accompany the request. The reviewer decides musical fit. The compiler checks structure, duration arithmetic, explicit choices, supplied text and privacy. An approval must contain zero issues. A material defect can use one remaining correction, then requires a new approval. A refusal, unavailable service, invalid verdict or unresolved defect stops before music. Replaying status, a validated preview or an exact recipe never requests another review. Direct mode skips enhancement.

Review has a 20-second deadline per attempt. Compare elapsedMs on the owner-only generation attempts for refinement and review separately. Do not infer live latency from offline fixtures. Keep issue details out of storage and logs.

### Offline Create replay

Run `python3 scripts/dev.py verify create-replay` with Playwright available. For one private, saved structured answer, run `node scripts/create-replay.mjs "$REQUEST_FILE" "$ANSWER_FILE"` in the candidate. Optionally append a new private output path outside Git for the intercepted SDK request. This launches Chromium against a disposable loopback station, uses the actual Create form, drops the accepted POST response, and checks GET recovery, decoded fixture playback and saved owner settings. The producer, reviewer and music transport are intercepted. The reviewer returns a simulated approval. The default case also selects a manual control. No live endpoint, tokens, profile or credentials are needed. A fixture confirms application behavior only.

For planning failures use the bounded stage, rule and one-based section in the server warning. Source errors stop before refinement. A rejected generated plan can use the shared single repair attempt before music dispatch. Never put the rejected answer or input into logs or CI.

### Import an existing recording

Use the station owner's password with a complete Jinx recording directory. Import never submits a creative request or opens an SSH session. Set `DIR` to the existing UUID directory. Keep the files and credentials outside Git.

```sh
node scripts/import-song.mjs check "$DIR"
node --env-file=.env scripts/import-song.mjs upload "$DIR"
```

The first command runs offline. The second uploads to radio.jawand.dev and verifies the saved audio against the original. Import is private by default even when the source was public. Append `--public` to **upload** only when sharing the recording by link is intended. A public song exposes its title, recording, eligible cover and lyrics. Photo covers stay owner-only. Use the existing visibility control to change sharing later.

Only import a trusted, completed Jinx bundle. Wait for artwork to settle. Keep song.json, generation.json, audio.mp3, recipe.json for reusable recordings, and any matching cover.jpg or photo.jpg and provider-id. Do not include logs, keys, unrelated files or symlinks. Local and server checks reject malformed or inconsistent records and unsupported embedded media tags. Checksums detect changes in transit. They cannot establish recording ownership or verify what was sung.

If the reply is lost, retry the identical directory. A matching receipt returns current visibility without changing anything. A different recording at the same ID, another song with that title, an existing reservation, or an active generation blocks the import. Never delete an existing recording to resolve a conflict. Test with `CI=1 node --test test/import.test.js` on loopback.

### Public song stats

Guest visits and playback on `/s/:id` are stored as bounded per-song aggregates in `public-stats.json` on the station data volume (`/data/public-stats.json` on Railway, `RADIO_DATA_DIR/public-stats.json` locally). No visitor identifiers, IP addresses, or raw event timelines are stored.

Each public page visit sends same-origin updates to `POST /s/:id/listen` on page load (after prerendering), play start (at least 0.25s played), 15-second checkpoints, pause, end, hide, and leave. Because updates are same-origin, any browser holding a valid signed-in owner cookie is automatically excluded from counts (even when opening a link from an external app), and link-preview bots that do not execute page JavaScript are not counted. Making a song private blocks new updates while retaining historical stats for owner inspection.

Query stats with the owner password (the CLI unlocks a temporary session, reads JSON, and locks before exiting):

```sh
node --env-file=.env scripts/stats.mjs
node --env-file=.env scripts/stats.mjs "$SONG_UUID"
```

Owner-authenticated `GET /stats` (all public songs plus any song with recorded public stats, with totals) and `GET /songs/:id/stats` return `views`, `starts`, `playedSeconds`, `maxPlayedSeconds`, `averagePlayedSeconds`, `startRate`, `completionRate`, `reached25`, `reached50`, `reached80`, `completed`, `firstViewedAt`, `lastViewedAt`, `lastStartedAt`, and `lastPlayedAt`. The owner can also inspect the same data in the app via Settings → Music → Public stats (a modal sheet with totals, per-song rows, expandable milestones, Refresh, Retry on error, and full DOM cleanup on sign-out). Live smoke checks in `scripts/preview.mjs` abort `/s/:id/listen` so verification never pollutes counts. Test offline with `CI=1 node --test test/stats.test.js`.
