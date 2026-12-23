# Approved work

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
