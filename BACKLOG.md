# Approved work

## R26 · Immersive audio animation on Listen · Music Dev Agent

The seven thin contours are mostly hidden behind the sleeve and clipped to the player. Replace them with a visibly intense, edge-to-edge animated background across the entire Listen viewport during playback. No extra tap, fullscreen API, setup or new text.

- Anchor the visual layer to the viewport outside the clipped player. Fill the height as well as the width, including behind the queue as it scrolls. Keep hit testing, layout, artwork and controls steady. Keep Library, login and shared pages calm and unchanged.
- Compose luminous, broad, overlapping ribbons of color with finer waveform contours travelling across them. Use two or three contrasting tones from the current sleeve with a theme-aware fallback. Make the outer edges and lower half feel alive. Keep local contrast behind text and controls in both themes without obscuring the effect. Avoid flashes or whole-screen brightness pulses.
- Drive travel, expansion and fine motion from actual playback time and measured sound. Broad swells should respond to low frequencies and sharper accents to attacks. Preserve dynamics on loud mastered tracks. Reuse bounded offline analysis and native playback. No extra audio downloads beyond existing analysis, microphone, provider calls or synthetic beats. Settle on silence, pause or stall. Sync on seek and switch, clear on end or lock, honor reduced motion, stop hidden or off-view work and resume at the right position. Preserve audio if analysis fails.
- Cap canvas resolution and frame work on phones. Inspect moving footage, not just stills. Compare a quiet passage, sustained music and strong beats using existing audio. Check 320/390, desktop, both themes, keyboard and scroll, contrast, seek, next, Library return, lock and background playback. Verify smooth interaction and no audio interruption. Independent visual review, release and verify live. Send private short motion captures or sequential frames showing the difference for orchestrator review. No new spend.

## R27 · Center playback and separate ratings · Music Dev Agent

R23 grouped the thumbs but having both left of Play makes transport lopsided. Redesign Listen alongside R26. Use the live preview directly.

- Dedicated symmetrical row below seek with Previous, prominent Play/Pause centered exactly on the player, and Next. Mirror previous and next icons at equal distances with 44px or larger targets. Always render Previous whenever transport is shown, disabled and visibly muted without history. Keep idle default sleeve and hidden idle transport. Preserve existing skip behavior.
- Move thumbs down/up together out of transport, beside the track title as a quieter action pair. Keep visibility and public copy in their stable slots. At narrow widths give the title its own line if needed and group the thumbs left, sharing right beneath it. Keep the same layout across public/private and voting, avoid excessive title truncation. Preserve one-tap voting, undo and details.
- Previous plays the previous actual recording from the beginning. Use a bounded in-memory stack for this unlocked tab only, no storage or analytics. Record started songs on skip, natural advance and Library play. Back puts the displaced song first in Up next so Next returns to it. Avoid pushing the outgoing track to history on Back, duplicating queue entries or disturbing pending jobs. Preserve intentional repeats. Clear history on station lock/session loss. Wire Media Session previoustrack when available. Preserve background audio, artwork, metadata and ratings for the correct song.
- Verify disabled first song, several advances, repeated back/forward, mixed pending queue, manual Play, pause/resume, lock and missing audio. Review rendered alignment in both themes at 320, 390 and desktop with long titles, sharing and R26 motion. Check no shifts, focus and accessible labels. Verify live with existing audio only, no votes or sharing. Send mobile renders. Combine with R26 if practical.

## R28 · Dynamic song length by default · Music Dev Agent

- Select Dynamic by default on a fresh composer. Show the 2:30–4:00 range compactly before spending credits, including accessible naming. Keep all fixed choices and custom 3–600 seconds exact. Respect manual selections through edits and preserve the selected mode on failed drafts.
- Have OpenAI choose 150–240 whole seconds inclusive in the same structured refinement call using tempo, genre, arrangement, lyrics and requested arc. Honor an in-range requested time when possible. Scale the brief to the chosen duration. Server validates before composing. If duration is absent or invalid use 180 seconds with a concise warning. If refinement fails entirely keep existing original-prompt fallback and warning, using 180 seconds only for Dynamic.
- Use an explicit dynamic mode and keep numeric API clients compatible. Reserve storage safely before spend using the maximum for Dynamic. Bind preview approvals to mode and resolved duration. Do not choose twice or resubmit paid jobs. Show Dynamic while deciding, then actual chosen time in job status, queue, playback, saved metadata and credit calculations. Preserve real cost vs estimate distinctions.
- Cover endpoints, missing/malformed and out-of-range output, manual overrides, fallback, preview reuse, recovery and duplicate prevention. Verify mobile layout and real OpenAI duration selection with a private original brief via refinement only, using fixtures for full-length composition. Avoid generating an extra paid full song for verification. Review, release and report separately what was verified. Coordinate with R26/27 without delaying their release.

## R29 · Twinkle while suggesting ideas · Music Dev Agent

The shared busy rule spins every SVG. Scope rotation to Library refresh. While Suggest ideas is awaiting a response, keep the sparkle upright and gently brighten and expand the main star, then twinkle the small star a fraction later. Ease back and repeat without flashing, disappearing, shifting the target or adding copy. Stop immediately on success, failure or lock. Preserve busy semantics, disabled state and reduced motion with a static cue. Check delayed success and failure in motion with fixtures, both themes, reduced motion and unchanged refresh. Bundle with the current composer changes.

## R30 · Copy a public link directly from Library · Music Dev Agent

Expose a one-tap copy icon on each public Library row beside the globe without opening details. Reuse the existing public /s/ link and accessible copy action. Show a brief in-place check on success, then restore the icon. If clipboard access fails, offer the selected read-only link for manual copy via the existing details sheet. Keep Listen and details copy working.

- Copy must never change visibility, queue or play a song. Hide copy for private songs, show only after confirmed publication and clear on revocation or lock. Keep globe, lock and queue targets fixed across changes. Preserve row height, search, focus, 44px targets and scroll.
- Verify correct links for distinct filtered rows, delayed updates, clipboard failure, revocation and private state with fixtures. Review at 320, 390 and desktop. No live sharing changes or spend. Batch with current work if practical.
