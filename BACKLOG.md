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
