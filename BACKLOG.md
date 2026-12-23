# Approved work

## R15 · Continuously changing song artwork · Music Dev Agent

The unlocked player currently shows a fixed canvas except for the active track. Three real covers were accessible during diagnosis. Make the cover area a prominent, slowly evolving part of Listen on phone and desktop. Use the live site directly.

- Start with actual library art on unlock, including idle and generating states. Cycle distinct covers without immediate repeats, using a gentle crossfade and subtle movement or color derived from the artwork. Keep the vinyl edge and stable controls. Aim for a new image about every 12–18 seconds and an unhurried transition.
- Prioritize the active track at playback changes. As covers finish, show them promptly without a manual refresh, even if audio already ended. Recover missed updates after reconnect or returning to a tab. Never mistake another cover for the current track: preserve a clear now-playing identity, correct library thumbnails, votes, playback and visibility. Offer an unobtrusive pause or pin and respect reduced motion.
- Preload and reuse a bounded set of decoded images within the authenticated session. No generation triggered by the carousel. Avoid blank frames, broken image loops, unnecessary downloads or background work in hidden tabs. Handle empty, one-cover and delayed or failed image states. Never leak private art onto the lock screen or public links, including after lock or back navigation. No persistent private asset caches.
- Test several cycles on phone and desktop, a new cover arriving late, lock during transition, pause, reduced motion, and uninterrupted playback. Review the rendered result, release and verify using available private songs without extra paid submissions for rotation.

## R16 · Stable controls, lean copy and background playback · Music Dev Agent

Coordinate with R15 on the same UI. Iterate live, no mockup gate.

- Keep the visibility switch and surrounding player and library rows fixed between Private, Public, saving, failed, Copy link, Copied and manual copy fallback states. Prevent wrapping, scroll jumps and lost focus. Check actual control coordinates, following rows and scroll at 320, 390 and desktop widths. Keep visibility obvious without an extra confirmation.
- Generalize layout stability across the station. Queueing a song from the library should keep the tapped row under the finger even as Up next grows above it. Test first and repeated additions, reorder, remove, playback changes, new artwork and status updates. Avoid moving taps or stealing focus. Verify viewport-relative coordinates of the relevant controls, allowing intentional movement of reordered content.
- Remove the floating bottom status button (#jobJump). Show success, progress and recovery inline by the related player, request or queue action. Avoid persistent overlays, unexpected scrolling and layout shifts. Retain visible accessible failure feedback on small screens.
- Remove the public links disclosure paragraph in song details and trim redundant copy, disclaimers, duplicate labels and self-explanatory instructions across the station. Preserve useful cost information, accessible labels and concise contextual errors or fallback warnings.
- Keep real audio playing through app switching, screen lock and return wherever supported. Use native browser Media Session for current song title, artwork, play/pause, seek and next when supported. Keep queue advancement working, suspend decorative animation only, avoid reloads or duplicate generation on visibility changes. Station Lock and logout still clear sensitive media and stop playback. Keep private URLs authenticated.
- Owner clarified background means another app in front while the radio tab remains open. No download, external player handoff or closed-browser work.
- Test real existing recordings across background/foreground, media actions, next track and lock cleanup. Check privacy and return to the same track position without resetting audio. Report separately what needs physical Android verification. No new paid generations for these UI and playback changes. Independent review and standard preview release.

## R17 · Keep pending songs in Up next · Music Dev Agent

Owner sees the request disappear during generation. An idle player calls advance() immediately after enqueue, shifting unfinished work out of the rendered list. Also check when the previous track finishes or is skipped mid-generation.

- Show one stable row in Up next with the request, duration and status from submission through waiting, composing, reconnect and readiness. Include it in the count. Keep the current track playing. An unfinished track must stay visible even when the player is idle. Promote it once playable at the front of the queue, without duplicating it or requiring a new paid request. If autoplay is blocked make the Play action obvious.
- Keep reorder, removal, explicit Play and automatic advance consistent. Do not resurrect removed songs on late completion. On failure keep clear inline recovery with the draft preserved. Maintain queue focus and stable layout.
- Test the actual submit path with delayed responses across multiple status checks, an empty player, previous track ending or skipped, mixed library items, reorder/remove during generation, reconnect, and late success. Assert row visibility and count throughout, one POST and one playback transition. Use fixtures for delays and existing audio. Combine with R16 where practical. Review, release and report.

## R18 · Find and queue a saved song on a phone · Music Dev Agent

Redesign the unlocked library in Paper and Ink. A listener who remembers a genre, mood or phrase should be able to find and queue a recording without opening each song. Iterate on the live preview.

- Replace the library Refresh text with a circular arrow icon. Use consistent icons for familiar actions, retaining text for ambiguous choices. Carry this preference into skills/design-ui. Verify accessible names, keyboard focus, generous phone hit areas and stable loading feedback.

- Lead with a clearable search field and newest first by default. Match words case-insensitively across title, original request, refined description and private tags. Combine words across fields. Search locally as the owner types, including existing and untagged recordings.
- Offer compact, tappable genre and mood filters drawn from this library. A song can match several. Derive conservative tags from explicit terms in saved descriptions, with no provider calls. Allow private tag edits in details that survive reload and override inferred tags. Avoid mandatory classification, long chip lists or empty categories.
- Make results easy to scan by cover, title, duration and a short sound description or tags. Keep Play, Queue and visibility within easy reach. Retain ratings, costs and details. Preserve R16 stability, query, keyboard focus and scroll through updates and queue additions. Searching must leave playback and Up next alone. Distinguish an empty library from no matches and offer a quick reset.
- Keep prompts, tags and queries out of public responses, links and logs. Clear private state on lock. Test mixed genres, edits, no matches, clearing, concurrent updates and queueing from filtered results. Review rendered touch layout at 390 and 320 first, then desktop and keyboard. Verify on live with existing recordings without generating music or changing owner metadata.
