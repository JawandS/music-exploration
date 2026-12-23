# Approved work

## R28 · Dynamic song length by default · Music Dev Agent

- Select Dynamic by default on a fresh composer. Show the 2:30–4:00 range compactly before spending credits, including accessible naming. Keep all fixed choices and custom 3–600 seconds exact. Respect manual selections through edits and preserve the selected mode on failed drafts.
- Have OpenAI choose 150–240 whole seconds inclusive in the same structured refinement call using tempo, genre, arrangement, lyrics and requested arc. Honor an in-range requested time when possible. Scale the brief to the chosen duration. Server validates before composing. If duration is absent or invalid use 180 seconds with a concise warning. If refinement fails entirely keep existing original-prompt fallback and warning, using 180 seconds only for Dynamic.
- Use an explicit dynamic mode and keep numeric API clients compatible. Reserve storage safely before spend using the maximum for Dynamic. Bind preview approvals to mode and resolved duration. Do not choose twice or resubmit paid jobs. Show Dynamic while deciding, then actual chosen time in job status, queue, playback, saved metadata and credit calculations. Preserve real cost vs estimate distinctions.
- Cover endpoints, missing/malformed and out-of-range output, manual overrides, fallback, preview reuse, recovery and duplicate prevention. Verify mobile layout and real OpenAI duration selection with a private original brief via refinement only, using fixtures for full-length composition. Avoid generating an extra paid full song for verification. Review, release and report separately what was verified. Coordinate with R26/27 without delaying their release.

## R29 · Twinkle while suggesting ideas · Music Dev Agent

The shared busy rule spins every SVG. Scope rotation to Library refresh. While Suggest ideas is awaiting a response, keep the sparkle upright and gently brighten and expand the main star, then twinkle the small star a fraction later. Ease back and repeat without flashing, disappearing, shifting the target or adding copy. Stop immediately on success, failure or lock. Preserve busy semantics, disabled state and reduced motion with a static cue. Check delayed success and failure in motion with fixtures, both themes, reduced motion and unchanged refresh. Bundle with the current composer changes.

## R30 · Copy public links within R34 · Music Dev Agent

Keep Copy beside visibility on Listen and in the Library song sheet. Disable it for private or pending states. Copy the correct public /s/ URL with brief check feedback or selected read-only fallback. Clear stale links on revocation and lock. Verify delayed changes and filtered results with fixtures. Never change playback, queue or visibility on copy.

## R31 · Favorites without extra song controls · Music Dev Agent

Use existing thumbs-up on Listen and song details as the one-tap favorite toggle. All previously liked songs qualify immediately. A second tap clears the like, and dislike replaces it. Preserve recommendation behavior. Update accessible names and tooltips to explain liking and favoriting. Retain pressed feedback and adjacent thumbs. No new player or row controls, persistent copy, storage or API.

- Add Favorites only inside the existing Library filter sheet. When active show a removable Favorites chip using the current pattern. Combine with search, genre and mood. Clear through existing reset and lock paths. Keep ratings private even for public recordings.
- Verify old and new likes, undo, dislike, persistence on reload, filters in combination, empty state and recovery. Update results on rating changes without losing sheet focus or moving unrelated controls. Restore sensible focus if the selected row disappears. Check failed saves, phone layout and guest privacy with fixtures. Verify live read-only without changing owner ratings or spending credits. Batch with Library work where practical.

## R32 · Write original lyrics in the music brief when appropriate · Music Dev Agent

- During the existing OpenAI refinement, distinguish original lyrics, supplied lyrics and no lyrics. Include singable original words for sung or rapped songs and requests clearly calling for lyrical storytelling. Match subject, perspective, requested language, meter and resolved duration. Keep instrumental, wordless and texture-only requests lyric-free. Avoid forcing vocals into ambiguous sound descriptions. Preserve supplied text and line breaks exactly. Only add around supplied lines if explicitly requested.
- Update the structured prompt and validation together. Keep named references out of generated words and retain protections against copied works. Honor existing manual and Dynamic timing. Send actual lyrics with musical direction to ElevenLabs. Verify supported payload limits and composition options before choosing the format. Scale from a short hook to structured verses and chorus as appropriate. Keep owner input bounds separate from provider output limits. Avoid silent truncation, accidental duplicate charges and unnecessary fallback. Preserve review binding, original fallback warning and private song details. No additional controls or public lyrics.
- Cover original vocal request, instrumental, wordless, vague mood, supplied lyrics, other languages, named references, length limits, Dynamic and manual duration. Verify actual provider payload and private details. Use real OpenAI and a short original private vocal sample per existing paid verification guidance, with no automatic resubmissions. Distinguish successful submission from verified audible lyrics. Review and report spend, limitations and verified deployment.

## R33 · Give new songs distinctive titles · Music Dev Agent

Replace ID-based gem/color plus scenery naming for new songs. Integrate with R32 in the same structured OpenAI refinement. Use an original hook, vivid scene, narrative twist or musical gesture. Vary phrasing and length, usually 1–6 words, in the intended language. Respect a deliberately supplied original title. Avoid stock poetic pairs, genre labels, artist/work references, repeated openings and visible ID suffixes. Review a varied set including adjacent similar requests.

- Treat titles as public metadata. Never dump the request, private details, instructions or contact information into titles. Validate as bounded single-line plain text, escape dynamic HTML in shared pages and use safe DOM rendering. Keep preview titles bound to their brief. If missing, unsafe, invalid or an accidental duplicate, use an alternate from the same response or a neutral numbered recording label. A title problem alone must not lose a valid brief, block music or cause a second paid call.
- Persist once and show consistently on Listen, queue, Library/search, details, mini player, Media Session and shared pages. Preserve legacy titles and lookup, IDs, media and public URLs. No bulk retitling or extra controls.
- Test variety, near-identical requests, instrumentals and lyrics, multilingual punctuation, private inputs, markup escaping, fallback, old titles and reload. Check phone layouts. Use real refinement examples alongside R32 and fixtures for repeated cases. No extra music spend for naming. Report sample titles from synthetic prompts and verified release.

## R34 · Give Library titles room with a three-dot song menu · Music Dev Agent

Supersedes R30 inline Library actions. Keep the copy behavior inside the Library modal. Coordinate with R31 favorites and R33 descriptive titles.

- Show only a one-tap playable cover, flexible title and metadata area, and a trailing horizontal ellipsis with a 44px target labeled More actions for the specific song. Remove inline queue, visibility and copy and reclaim their space. Allow titles two lines before ellipsis, keep short rows compact, and preserve genre/mood and duration. Handle long unbroken words without pushing controls offscreen.
- Both title and ellipsis open the same existing modal bottom sheet. Lead with full wrapping title and cover. Put Add to queue, the adjacent ratings, visibility and Copy link within immediate reach above secondary details. Keep Copy visible but disabled for private songs. Preserve confirmation, manual copy fallback, undo, credits, prompts and tag editing. No nested modal. Keep Listen unchanged.
- Queue once per tap, acknowledge inline and return to the same row for rapid browsing. Keep sheet open for visibility, rating and copy. Preserve query, filters, scroll, focus and audio. Close via swipe, close button, Back or Escape. Handle a row filtered out after unliking. No accidental playback or visibility changes on open.
- Compare narrow phone renders with long titles at 320 and 390, both themes and desktop. Verify correct song actions in filtered lists, public/private and clipboard failure, stable queue additions, keyboard navigation and lock cleanup. Use fixtures for mutations, verify live read-only. Report screenshots and revision.

## R35 · Confirm sign-out and remember the browser for 90 days · Music Dev Agent

- Before any user-initiated station lock side effects, ask “Sign out?” with Cancel and Sign out in a compact accessible dialog. Default focus Cancel. Dismissal, Escape or Back returns to the current view with audio, queue, draft and session untouched. Confirm once, prevent double submissions and keep existing cross-tab cleanup and failed-lock retry. Never prompt on expiry, remote sign-out or session loss.
- Default checked “Remember me for 90 days”. Set remembered cookie Max-Age and signed server expiry to 90 days from unlock. Keep unchecked session cookies nonpersistent with existing maximum. Respect already issued expiries, legacy cutoff and revocation. No forced logout. Update docs and expiry tests.
- Test cancel and confirm during playback and pending generation, retry, keyboard, phone layout and cross-tab lock. Verify remembered expiry before and after day 90, existing sessions and unchecked mode. Release and check both hosts with isolated browser sessions, no paid calls.
