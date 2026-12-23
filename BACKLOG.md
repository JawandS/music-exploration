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
