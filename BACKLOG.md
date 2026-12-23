# Approved work

## R18 · Find and queue a saved song on a phone · Music Dev Agent

Redesign the unlocked library in Paper and Ink. A listener who remembers a genre, mood or phrase should be able to find and queue a recording without opening each song. Iterate on the live preview.

- Replace the library Refresh text with a circular arrow icon. Use consistent icons for familiar actions, retaining text for ambiguous choices. Carry this preference into skills/design-ui. Verify accessible names, keyboard focus, generous phone hit areas and stable loading feedback.

- Lead with a clearable search field and newest first by default. Match words case-insensitively across title, original request, refined description and private tags. Combine words across fields. Search locally as the owner types, including existing and untagged recordings.
- Offer compact, tappable genre and mood filters drawn from this library. A song can match several. Derive conservative tags from explicit terms in saved descriptions, with no provider calls. Allow private tag edits in details that survive reload and override inferred tags. Avoid mandatory classification, long chip lists or empty categories.
- Make results easy to scan by cover, title, duration and a short sound description or tags. Keep Play, Queue and visibility within easy reach. Retain ratings, costs and details. Preserve R16 stability, query, keyboard focus and scroll through updates and queue additions. Searching must leave playback and Up next alone. Distinguish an empty library from no matches and offer a quick reset.
- Keep prompts, tags and queries out of public responses, links and logs. Clear private state on lock. Test mixed genres, edits, no matches, clearing, concurrent updates and queueing from filtered results. Review rendered touch layout at 390 and 320 first, then desktop and keyboard. Verify on live with existing recordings without generating music or changing owner metadata.

## R19 · Current cover and sound-responsive player background · Music Dev Agent

Supersedes R15 rotation. Coordinate with R18 and iterate live, phone first.

- Remove unrelated cover cycling, its controls, timers and unused preloading. Keep the current cover steady while playing or paused. Switch with the track, including skip and auto-advance. Show the default cover whenever there is no current song or its artwork is missing. Verify immediate reset on clear and when the last song ends without a successor. A late image or library refresh must never restore a cleared cover. Accept late art only for the correct track. Preserve library thumbnails and media metadata.
- Behind the player, try a softly drawn waveform in colors sampled from the cover. Let its amplitude follow actual audio energy with smooth attack and decay. Keep artwork, text and controls clear. Avoid flashing, fabricated beats or layout movement. Settle on pause, buffering and silence. Stop drawing while hidden, locked or reduced motion is enabled.
- Preserve native audio, seeking, app switching and lock-screen playback. Prefer a lightweight amplitude envelope synced to playback time if live analysis risks interrupting mobile audio. Use a static background if analysis fails. No microphone, provider calls, additional generation or public exposure of private data. Bound resource use and clean up on track change and lock.
- Test quiet/loud passages, seek, rapid skips, late covers, pause, reduced motion, hidden tab and return, unsupported analysis and lock. Verify actual audio continues with existing recordings. Review contrast and smoothness at 320 and 390 then desktop. Release and report live evidence and any physical device gaps.

## R20 · Trim the request form · Music Dev Agent

Remove “OpenAI refines requests, creates art and personalizes ideas.” and its unused display hooks. Preserve refinement, art, ideas and actionable fallback warnings. Check the unlocked phone form for leftover spacing and startup errors. Bundle with the next UI release, no paid calls.

## R21 · Complete mobile redesign · Music Dev Agent

Approved for autonomous implementation, independent review, correction and release as one coordinated batch. Reconcile R18–20 with this layout. Preserve their functionality. No additional design approval. At 390×844 the earlier live Library started 992px down, one song occupied 203px and the player showed two pause buttons. The first compact draft still repeated six or seven controls per song and clipped cost. Review the whole screen after each pass.

### Design system and skill

- Rewrite skills/design-ui before implementation. Lead with listening, start at 390 then check 320, give each view one purpose, remove before adding, prefer familiar accessible icons, cut repeated copy and provider mechanics, progressively disclose complexity, keep controls and focus stable, let music and artwork provide character, show honest waiting and recovery, preserve listening momentum and judge rendered screens. Ask of every element “What would the listener lose if we removed this?” Keep durable principles separate from product specifics. Keep live iteration and private preview safeguards. Run scripts/check.py.
- Retain warm Paper, deep green Ink, restrained rust and the corresponding dark palette. Serif brand, song and headings, sans controls and metadata. One outline icon family. Space using 4/8/12/16/24/32px, minimum 44px targets. Flat surfaces, restrained dividers, fill only primary actions. Remove nested panels, gratuitous borders, badges and status copy. Support keyboard, focus, contrast, reduced motion, safe areas and desktop.

### Structure and access

- Compact bottom navigation with labeled Listen and Library icons. Default Listen. Preserve draft, query, focus, independent scroll and playback across switches. Reserve space for navigation and a Library-only integrated player above it when a song is active. Show cover, title returning to Listen and play/pause. No floating notices. Keep one audio instance.
- Smaller Afterglow header with theme and lock icons. Center login with password, “Remember me for 30 days” and “Unlock”. Remove eyebrow, greeting, explanatory and shared-link copy. Retain access errors and retry. Shared song page only needs cover, title, playback and discreet branding. Clear private state and media on lock.

### Listen

- Steady square sleeve at 55–60% phone width, subtle vinyl edge and R19 audio wave. Keep paused art, reset immediately on clear or end with no successor. Compact default sleeve when idle, hide inert transport and prioritize request and Library. Remove idle slogans, redundant status, art caption and rotation. Display title once without machine suffix in normal UI. Preserve full title in details and identifiers internally.
- Fixed visibility switch beside title and reserved copy icon slot when public. Compact seek with elapsed and total. Transport order dislike, prominent play/pause, skip, like. No shifting controls through public/private, pending, error, copied or manual link fallback.
- Replace the large form card with an expanding “Describe a song…” composer. Suggestion icon on demand, compact duration including custom, “Generate”, remaining balance once as e.g. “123,456 credits”. Remove redundant heading, private label, explanations and provider copy. Retain automatic refinement, original fallback warning, preserved drafts, actionable errors, check status and duplicate spend protections. Keyboard must leave essential actions reachable.
- Hide empty queue. Otherwise Up next and count, compact cover/title/time rows, generation or recovery status only when relevant, touch drag handles with keyboard reordering and remove icon. Show the request immediately through readiness, playback, removal or explicit failure. Keep it visible through reconnect and skips. Give feedback at submission if row is offscreen. Avoid duplicated progress and preserve the tapped row when adding.

### Library

- Search with clear, refresh and filter icons. Genre and mood in a filter sheet, selected chips only. Remove permanent Reset and default sort explanation. Keep R18 local search, newest first, tags, privacy, empty and no-match recovery.
- Target 72–88px rows, 48–56px cover as one-tap play with visible play cue, single-line title, compact genre/mood and duration, queue-plus icon and fixed lock/globe switch with unmistakable state and accessible action. Show a brief in-place check on successful add, permit repeats. No jump. Target six complete songs at 390×844 with sufficient data and keyboard closed. Keep visibility one tap away in both views.
- Title or metadata opens a bottom sheet with artwork, full title, duration, date if available, full credit amount and estimate/pending status, ratings, visibility and public copy link, editable tags, original prompt and collapsed refined prompt. Remove these secondary controls from resting rows. Support close, swipe, Escape and browser Back, focus containment and restoration with scroll intact. Apply the same dismissal behavior to filters.

### Verification and release

- Reuse current APIs, state, storage, jobs and native audio. No new framework, database, subscription or paid submissions for this redesign. Use realistic private fixtures for destructive and delayed paths. No private screenshots, prompts or credentials in Git or public reports.
- Developer and independent reviewer must both inspect full rendered screens at 320×640, 390×844, 430×932 and 1280×800 in both themes. Cover locked, idle, playing, pending, failed, multiple queued, populated library, search/filter/no matches, public/private, sheets, keyboard, long titles and missing art. Fix clutter, wrapping, clipped credits, overflow, duplicate copy, contrast, focus and unstable touch positions. Recheck corrected screens. Measure row height, visible count, one-tap Library/add/visibility and movement across updates. Test keyboard and touch, private guest boundaries, sessions, background return and continuous playback across navigation. State emulation limits.
- Use standard release hold, staging checks, PR, Railway and exact revision verification. Verify both domains and real existing audio on live without editing owner data. Send representative private mobile screenshots or private paths, evidence, limitations and revision to orchestrator for visual review. Correct review findings autonomously. Reread backlog before stopping.
