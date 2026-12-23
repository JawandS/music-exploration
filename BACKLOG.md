# Approved work

## R18 · Find and queue a saved song on a phone · Music Dev Agent

Redesign the unlocked library in Paper and Ink. A listener who remembers a genre, mood or phrase should be able to find and queue a recording without opening each song. Iterate on the live preview.

- Replace the library Refresh text with a circular arrow icon. Use consistent icons for familiar actions, retaining text for ambiguous choices. Carry this preference into skills/design-ui. Verify accessible names, keyboard focus, generous phone hit areas and stable loading feedback.

- Lead with a clearable search field and newest first by default. Match words case-insensitively across title, original request, refined description and private tags. Combine words across fields. Search locally as the owner types, including existing and untagged recordings.
- Offer compact, tappable genre and mood filters drawn from this library. A song can match several. Derive conservative tags from explicit terms in saved descriptions, with no provider calls. Allow private tag edits in details that survive reload and override inferred tags. Avoid mandatory classification, long chip lists or empty categories.
- Make results easy to scan by cover, title, duration and a short sound description or tags. Keep Play, Queue and visibility within easy reach. Retain ratings, costs and details. Preserve R16 stability, query, keyboard focus and scroll through updates and queue additions. Searching must leave playback and Up next alone. Distinguish an empty library from no matches and offer a quick reset.
- Keep prompts, tags and queries out of public responses, links and logs. Clear private state on lock. Test mixed genres, edits, no matches, clearing, concurrent updates and queueing from filtered results. Review rendered touch layout at 390 and 320 first, then desktop and keyboard. Verify on live with existing recordings without generating music or changing owner metadata.
