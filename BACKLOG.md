# Approved work

## R36 · Shorter Dynamic songs · Music Dev Agent

Change the Dynamic range to 90–240 whole seconds in the composer, accessible label, OpenAI schema and instructions, validation, preview and docs. Favor concise 90–150 second arrangements when appropriate, scaling sections and lyrics to fit. Honor in-range requests and retain manual durations, existing warned fallback and maximum storage reservation. Verify 89/90/240/241, manual overrides and the actual duration sent to compose. Coordinate with R38.

## R37 · Always-visible Up next and optional Auto Queue · Music Dev Agent

- Keep Up next beneath the composer on Listen even with zero songs. Use the header and a single compact Auto Queue action. No redundant empty message, floating overlay or intrusive prompt. An empty library should offer a useful request action instead of a dead control.
- Auto Queue opens a small sheet offering “Like this song” when playing and “My taste” from prior likes, ratings and library tags. Give first-time listeners a varied library mix if there is no taste signal. Never silently enable. Once started, show an obvious active state and easy stop. Use existing saved tracks only. No automated generation, paid calls or durable listening log.
- Keep up to three suggested tracks ahead, refilling on playback transitions. Use current genre/mood overlap for song mode, favorite affinities for taste mode, then adapt to actual listening, skips and votes this session. Favor variety, avoid disliked, current, removed, queued and recently played tracks. Relax recency only for a small pool, never loop one track. Handle exhausted libraries gracefully.
- Preserve active playback and existing manual order. Newly requested, queued or deliberately reordered songs take priority over automatic picks. Never replace pending jobs, replay removed suggestions immediately or reorder the list on every refresh. Indicate automatic tracks subtly. Stop clears only untouched automatic entries. Preserve Previous, Next, background advance and manual reorder/remove. Clear on lock.
- Test deterministic ranking and changing seeds, cold start, tiny collections, dislikes, repeated removals, disabling, pending generations and stable focus/scroll. Verify existing audio across several live transitions without owner edits.

## R38 · Build a song without production jargon · Music Dev Agent

- Add one compact “Build” entry to the Listen composer, distinct from Suggest and Generate. Reuse the Paper and Ink bottom sheet. No permanent control wall, onboarding, decorative cards or jargon. Start with a short optional description and a few easy choices. Use plain words, short joined controls and generous tap targets. Keep existing free typing, suggestion and duration paths.
- Separate bass (Light, Balanced, Heavy), pace (Slow, Medium, Fast), energy (Calm, Steady, Intense) and voice (Instrumental, Sung, Rap). Offer optional style and mood with a few familiar examples and free text. Unset means open to interpretation. No forced answers. Tap again to unset. Show a concise live readback of chosen traits, not a second competing editor. Apply returns to the composer with a compact edit affordance. Cancel preserves the previous draft, Reset clears choices only. Allow a builder-only request. Only Generate submits.
- Keep typed text, verbatim lyrics and structured selections separate through draft recovery, edits, suggestion, retries and preview binding. Validate allowed fields server-side. Explicit selections govern matching dimensions. Surface direct conflicts like supplied lyrics with Instrumental before spending. Never silently overwrite a draft or clip choices to fit the text limit.
- Provide OpenAI the selected attributes as structured musical direction in the existing refinement call. Map each to concrete musical language, e.g. heavy bass means prominent low end, not higher tempo. Keep an authoritative compact direction section in the actual ElevenLabs submission derived from the same choices, separate from lyrics. Preserve the selected traits on refinement fallback with warning. Reserve room within provider limits, reject conflicting output or use a faithful fallback, no duplicate charges. Show the actual submitted direction in private song details. Keep preferences and prompts off public pages. No changes to ordinary requests without selections.
- Trace real request bodies through both provider boundaries with fixture assertions, including slow + intense + heavy bass, light bass + fast, instrumental, supplied lyrics, dynamic/manual timing, edits, failures and restore. Verify real OpenAI output and one short private end-to-end song using the existing authorized path. Report submitted traits, measured duration and spend separately from subjective audio quality.
- Across R36–38 do independent rendered review at 320/390 first, both themes, keyboard open, sheet dismissal and desktop. Inspect actual screens for clutter, layout stability and uninterrupted playback. Correct findings, standard release and verify exact live revision. Send representative private phone renders. Split into coherent releases as useful.

## R39 · Vertical Library menu icon · Music Dev Agent

Use three vertical dots (⋮) for Library song actions. Preserve the touch target, accessible name, layout and modal behavior. Verify on phone, including the return from the queue confirmation checkmark. Bundle with the current UI work.

## R40 · Simplify the Library song sheet · Music Dev Agent

Pair with R39. Opening the vertical dots or title should show a compact action sheet, not an editing form.

- Lead with cover, title, duration and one quiet metadata line of suggested genre and mood tags. Limit to one genre and up to two useful tags. Omit unknowns. No manual tag fields, tag buttons, suggested/manual choice, instructions or empty placeholders. Replace the underlined Add to queue link with a compact filled button using the existing list-plus icon and “Queue”. Keep the accessible name “Add to queue”, 44px minimum target and current one-tap behavior. Verify the button reads clearly in both themes. Keep ratings grouped and Copy link beside visibility. Disable Copy when private.
- Use one collapsed Details disclosure for date, cost, prompts and lyrics. Verify one tap reveals Original prompt and Expanded prompt together, in that order, with no nested toggle. Omit the expanded section when unavailable. One tap collapses both. Keep failures actionable. No second modal. Preserve dismiss, focus, filtering, queue feedback and scroll.
- Use automatic tags consistently for library rows, sheet, filters and Auto Queue. Preserve old manual values on disk without overriding suggestions. Remove obsolete editing paths. No paid backfill or public tags. This does not remove song builder choices.
- Check small phones at 320 and 390 with long and missing metadata, previously tagged songs, both themes, guest privacy and stable actions. Review private renders and verify live with no owner edits.

## R41 · Name the station Unheard · Music Dev Agent

Replace Afterglow branding with Unheard in the header, browser titles, public song pages and Media Session metadata. Keep the waveform mark, Paper and Ink styles and existing URLs. No tagline. Preserve historical song titles, title checks, sessions, storage, links, repository and service names. Verify the rendered login, Listen, Library, shared page and media metadata. Batch with UI changes and report live revision.

## R42 · Give positive ratings a distinct green state · Music Dev Agent

The generic pressed style turns both ratings rust. Scope a filled green selected thumbs-up to ratings on Listen and the Library song sheet. Use a deep green on Paper and lighter mint on Ink. Keep selected thumbs-down rust, unselected ratings neutral outlines, and preserve pressed semantics and undo. Check contrast against moving artwork and both sheet themes, including saved favorites and switching votes. Do not recolor unrelated toggles. Use fixture votes only. Bundle with R40.

## R43 · One mood-driven radio screen · Music Dev Agent

New direction supersedes R37's separate mode choice as the primary flow. Preserve R36–42 capabilities, merge their usable parts and avoid shipping competing home screens. Treat as a reversible live experiment with R44.

- Replace Listen/Library tab bar with the radio. One field “What are you in the mood for?” and one Play action. Start from a typed mood or use existing taste when blank without mandatory choices. After start, reuse the field for “A little faster”, “Less bass”, “Something different” or a new direction. Give concise active mood feedback, no chat transcript, setup wizard, mode picker or automatic suggestion cards.
- Keep the current cover, full-screen wave, centered transport and paired ratings. Keep Up next visible and compact even empty. No requirement to curate it. Gear opens a short sheet with Library, preferences, balance, saved-only playback and sign-out. Preserve access to search, favorites, song actions, private sharing and return without interrupting playback. Keep Build and explicit creation with duration one optional disclosure away. Avoid duplicated controls.
- Show a compact credit cue that radio can generate paid songs before starting, with no per-song confirmations. Provide easy pause and stop. Distinguish tuning, composing and unavailable states inline. No hidden paid behavior from browsing or saved-only mode.

## R44 · Choose replay or new music automatically · Music Dev Agent

Owner approved liberal paid creation during an active radio experiment. Integrate with R43. No one-song cap or routine approvals. Optimize for hearing relevant music quickly, not maximal creation.

- Start only on explicit radio Play. Use the current mood plus builder traits, session feedback, recent plays and explicit taste. Shortlist eligible saved songs locally using R37. Immediately start a confident match from the user gesture when possible. Use OpenAI for intent, fit and replay vs original planning from bounded, minimized musical descriptors and opaque candidate IDs. Validate picks against the owner's catalog. Exclude disliked/removed items and avoid repeats. Never wait for a model when a clear local match can play. Do not play unrelated filler. Respect hard exclusions such as no vocals. Blank cold start can create an original. Handle mobile playback refusal with one obvious Play recovery.
- Keep a short rolling queue, reuse strong matches, create for gaps, variety or explicit novelty. Compose at most one ahead at a time with the existing private pipeline, durations, lyrics, titles and artwork. Do not wait for the last track to end to plan. Prompt changes affect future auto selections, preserving explicit queue entries. Carry prior traits through relative feedback, reset on a new mood. Retire stale plans, never interrupt a playing song for a late result and save superseded finished songs privately. Thumbs remain durable, skip is a weak session signal. No new permanent history.
- Tie automatic spend to one active owner playback session with deduplication across tabs and reconnects. Allow initial composition for an empty station, then require real advancing playback for further automatic work. Suspend new paid calls on pause, stop, stall, lock, abandonment or expiry. Hidden tabs may continue only during actual background listening. No unattended server loop, timer-only spending, blind retries or new calls on reload. Guard against overlapping manual work, exhausted credits, storage, failed jobs and disconnected clients. Preserve real status and costs. Continue matching locally when providers fail.
- Verify mood fit against a simple baseline, confident replay without generation, mixed and empty catalogs, new song arriving mid-track, negative constraints, relative feedback, abrupt change, manual priority, pause/stop/lock, multiple tabs and interrupted paid responses with deterministic fixtures. Inspect actual phone screens and correct clutter. Verify live replay and a bounded real radio generation with playback, report time to sound, gaps, selection evidence and spend. Reuse paid checks with R38 where possible. Independent review of spend lifecycle and UI. Report physical-device limits and private renders.

## R45 · Fix stale Up next title after Sparkle · Music Dev Agent

Owner observed a previous title in Up next during a new Sparkle-generated song. Cause unconfirmed. Prioritize alongside the current composer and queue work. Reproduce on the shipped flow before correcting, then verify the revised radio flow too.

- Trace two distinct consecutive requests through Sparkle, Generate, submitted draft, server refinement, title assignment, polling and rendered queue. Check submitting while a new suggestion is pending, earlier track still playing or composing, and multiple queued songs. Keep legitimate previous tracks and Now Playing intact.
- Each new row must immediately reflect its own submitted idea, with a concise pending label if needed. Replace with its own generated title as soon as known. Keep title, accessible labels, audio and saved recording consistent. Guard stale suggestion, progress, completion and refresh responses by request identity. No duplicate submissions, late overwrites or restoring cleared drafts.
- Add browser regression coverage with controlled response delays through actual taps, a refresh of the library, reorder and reconnect. Assert the second row never displays the first title and gets the correct title before playback. Use distinct fixtures and existing authorized generation checks without replaying owner jobs. Report observed cause vs preventive coverage, release and verify.

## R47 · High priority · Install Unheard as a progressive web app · Music Dev Agent

Prioritize before remaining feature work, coordinating with R41 and R43. Ship independently if quicker. Primary install origin https://radio.jawand.dev/ on Android Chrome.

- Serve and link a same-origin manifest with stable root id, start URL and scope, Unheard name and short name, standalone display, theme and background colors. Supply crisp 192 and 512 PNG icons, separate maskable artwork with safe margins and Apple touch icon using the waveform mark. Verify correct MIME types, CSP and direct launch to the station, never a private track.
- Add a discreet Install Unheard action to Settings when the browser offers installation. No popups or player clutter. Handle dismissal and hide when installed. Browser menu installation must work independently of Settings. Respect theme, safe areas, Android Back, keyboard and remembered login. Keep shared links working for guests.
- Network first. Show a minimal private-data-free offline fallback with Retry for unavailable station navigation. Restrict service worker handling to that purpose. No caching or replay of owner content, session responses, media/range requests, API calls, POSTs or shared pages. No offline generation, downloads or push. Preserve real HTTP failures. New releases should appear on next online launch without forced reload, lost playback, duplicate jobs or stale shell.
- Review and verify Chromium manifest and installability diagnostics, actual icon rendering, standalone layout at 320/390, offline/reconnect, update behavior, playback and lock/privacy including guest links. Verify exact revision and assets on both hosts, no paid calls. Report Android installation steps and separate physical-device gaps from browser evidence.

## R48 · Generate a song from a photo · Music Dev Agent

After the priority PWA work, add a compact optional photo action inside Build. Choose a photo or take one on supported phones, preview, replace or remove it. Allow photo alone or with text and musical choices. One explicit Generate creates a new private song in Up next. Selecting a photo alone never submits or spends credits.

- Use OpenAI vision to translate the scene, mood, light and movement into original musical direction. Preserve explicit preferences, lyrics and duration over visual inference. Carry the direction through the existing refinement and ElevenLabs flow. Treat visible text as untrusted content. Send only musical instructions and lyrics to ElevenLabs.
- Keep the image transient. Strip metadata, resize and validate supported image types and size before processing. No original photo in logs, saved tracks, artwork, public links or caches. Indicate OpenAI processing when attaching. Keep generated covers separate. On invalid image, offline or failed interpretation preserve the draft and offer recovery without silently generating an unrelated track.
- Check phone and standalone picker, orientation, cancellation, removal, photo-only, combined inputs, duplicate protection, private boundaries and the submitted musical direction. Use nonpersonal test imagery. Review and verify through the usual release flow.

## R49 · Dictate a mood, adjustment or song description · Music Dev Agent

Keep R47 first. Add an accessible microphone button inside the radio text field and Build description. Use one shared interaction on Android Chrome and installed PWA. Keep typing available and avoid extra permanent copy.

- Tap to start, tap to stop, with obvious active recording, cancel and transcribing states. Ask for microphone access only on explicit tap. Insert editable text at the intended cursor position with sensible spacing. Never auto-submit, generate, change the station or overwrite newer edits. Preserve existing drafts, attached photo and musical choices. Handle length limits without silent loss.
- Use a short bounded recording and authenticated server-side OpenAI transcription for consistent behavior. Indicate processing at first use. Send only the intended clip, validate type and size, avoid logging or storing raw audio and exclude it from service worker caches. Release mic on stop, cancel, background, dismissal and lock. Drop stale responses. Prevent pickup of station audio by briefly pausing during capture and resuming only if previously playing and still appropriate. No automatic generation on resume.
- Verify permission denial, unsupported browser, silence, interrupted capture, network failure, cancellation, repeated dictation and simultaneous typing. Preserve the draft and allow retry. Test phone layouts, keyboard, playback restoration, installed mode and a nonpersonal spoken sample through transcription. Report actual device gaps. No music generation needed for dictation tests.

## R50 · Urgent Android screen-off audio loss · Music Dev Agent

Reopens the symptom from withdrawn R46 with new evidence. On Android Chrome, start a known audible track mid-song and turn the display off directly. After a couple seconds sound goes quiet despite apparently advancing playback. Switching to ChatGPT is not a required step. Root cause unknown. Investigate alongside R47. Do not presume installing the PWA resolves this.

- Compare shipped 7b14abc and candidate, regular browser and standalone, same recording in station and native controls. Check actual output through at least 30 seconds of screen-off and wake, media controls, app focus, route and stalls. Distinguish true position from an extrapolated lock-screen clock. Check page lifecycle, media events and streaming. Prior visibility simulation missed the reported symptom.
- Verify Android if available. If not, measure background output in available browsers and provide a low-friction private device comparison or local diagnostic path that distinguishes player and OS behavior without public links, personal data, microphone access or saved audio. Report device gap. Never equate progress with audible sound.
- Fix demonstrated app causes, preserve intentional pause and audio focus, no forced unmute, silent keepalives, volume changes or blind restarts. Recheck real playback, wake, skip, lock and guest privacy. No paid calls. Keep unresolved until device evidence. Report blockers promptly.
