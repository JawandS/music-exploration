# Approved work

## R11 · Stop false crash alerts during Railway rollouts · Music Dev Agent

Proceed alongside normal releases. The two most recent crash emails identify the outgoing deployment during SIGTERM, while the replacement became healthy. Brief timeouts occur during the volume handoff. Investigate normal process shutdown, npm signal handling and Railway termination settings. Prefer a small verified fix that exits cleanly on intentional stop and keeps failure detection for genuine crashes. Do not mute alerts or risk the library. Verify graceful exit locally, check both domains and outgoing status on the next routine rollout. Report remaining gaps for the orchestrator to compare against notifications. No hold on R10.

## R13 · Integrate the planning hold into developer handoffs · Music Dev Agent

Once scripts/plan.py and the planning-queue skill are on staging, route the developer's release instructions to that shared orchestration skill. Use hold before final release checks and resume in cleanup after sync or abandonment. Preserve the queue on failure and report conflicts directly. Use the existing planning tests to verify behavior. No standalone application deployment for this documentation change.

## R14 · Fix false refinement rejections for ordinary imagery · Music Dev Agent

The previous release returned 422 before Music. The validator requires a named reference after any inspiration phrase. Existing tests enforce rejection for a missing name but lack the complementary descriptive case. Distinguish mood, natural scenes and comparisons from actual named works without keyword exceptions. Retain protection against echoed names and lost original lyrics. Preserve warning fallback.

Test paired positive and negative examples including ordinary imagery, vague comparisons, named works and mixed requests. Check the complete Generate path, verifying successful refinement rather than just playback through fallback. Use the private owner example in a real refinement-only check locally and live. No repeat music submission for the failed request. Report outcome and any uncertainty.

## R15 · Continuously changing song artwork · Music Dev Agent

The unlocked player currently shows a fixed canvas except for the active track. Three real covers were accessible during diagnosis. Make the cover area a prominent, slowly evolving part of Listen on phone and desktop. Use the live site directly.

- Start with actual library art on unlock, including idle and generating states. Cycle distinct covers without immediate repeats, using a gentle crossfade and subtle movement or color derived from the artwork. Keep the vinyl edge and stable controls. Aim for a new image about every 12–18 seconds and an unhurried transition.
- Prioritize the active track at playback changes. As covers finish, show them promptly without a manual refresh, even if audio already ended. Recover missed updates after reconnect or returning to a tab. Never mistake another cover for the current track: preserve a clear now-playing identity, correct library thumbnails, votes, playback and visibility. Offer an unobtrusive pause or pin and respect reduced motion.
- Preload and reuse a bounded set of decoded images within the authenticated session. No generation triggered by the carousel. Avoid blank frames, broken image loops, unnecessary downloads or background work in hidden tabs. Handle empty, one-cover and delayed or failed image states. Never leak private art onto the lock screen or public links, including after lock or back navigation. No persistent private asset caches.
- Test several cycles on phone and desktop, a new cover arriving late, lock during transition, pause, reduced motion, and uninterrupted playback. Review the rendered result, release and verify using available private songs without extra paid submissions for rotation.

## R16 · Stable controls, lean copy and background playback · Music Dev Agent

Coordinate with R15 on the same UI. Iterate live, no mockup gate.

- Keep the visibility switch and surrounding player and library rows fixed between Private, Public, saving, failed, Copy link, Copied and manual copy fallback states. Prevent wrapping, scroll jumps and lost focus. Check actual control coordinates, following rows and scroll at 320, 390 and desktop widths. Keep visibility obvious without an extra confirmation.
- Remove the public links disclosure paragraph in song details and trim redundant copy, disclaimers, duplicate labels and self-explanatory instructions across the station. Preserve useful cost information, accessible labels and concise contextual errors or fallback warnings.
- Keep real audio playing through app switching, screen lock and return wherever supported. Use native browser Media Session for current song title, artwork, play/pause, seek and next when supported. Keep queue advancement working, suspend decorative animation only, avoid reloads or duplicate generation on visibility changes. Station Lock and logout still clear sensitive media and stop playback. Keep private URLs authenticated.
- Support listening with the browser fully closed via a compact owner-only way to open or save an existing recording in a device player. No public sharing required. Avoid a new native stack for this web batch. Document device limitations, never imply a discarded browser can keep running.
- Test real existing recordings across background/foreground, media actions, next track and lock cleanup. Check the owner-only audio handoff and privacy. Report separately what needs physical Android verification. No new paid generations for these UI and playback changes. Independent review and standard preview release.
