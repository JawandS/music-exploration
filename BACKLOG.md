# Approved work

## R104 · Durable song requests and automatic reconnection

Generate once, leave or refresh, then reopen Jinx. Replace manual Check status on normal return with authenticated server discovery and automatic reconciliation, including a fresh tab or PWA without sessionStorage. Recover accepted requests, recent unseen completions and interruptions by ID, never resubmit. Keep a clear pending → ready row in Up next, easy Play on return, no duplicates across tabs, no surprise playback on restore. Preserve ongoing playback, deliberate pauses, manual order and removal. Keep progressive startup fast. Distinguish a request still sending from one durably accepted.

Use the existing persistent volume and a single bounded FIFO worker. Accept separate deliberate requests while busy, one recording per explicit Generate. Protect rapid taps, enforce capacity, storage and rate limits across restarts. Persist validated inputs and private job state atomically before acceptance. Preserve visibility, photo privacy, choices, approved previews and reuse. Owner-only status. Allow cancellation before dispatch, explain removal after dispatch without promising cancellation. Respect lock and revocation. Bound retained payloads and clean up safely without losing deduplication.

Recover queued and provably unsent work on restart. Persist dispatch boundaries and identifiers before/at provider I/O. Never silently retry uncertain paid steps. Preserve complete validated recordings through finalization faults, never publish partial files. Drain gracefully within platform limits, guard routine deployments during active jobs and document recovery. If interrupted after possible spend with no recoverable result, show that uncertainty clearly. No provider resume assumption. See https://api.elevenlabs.io/openapi.json for detailed stream and song-id.

Exercise process restart against the same disk before dispatch, during stream, after complete audio and at save. Simulate lost responses, duplicate IDs, cross-tab and offline return, revoked access, full disk, failed head followed by success, compatibility with existing clients, chat and Sound match. Prove no duplicate provider submissions. Independent review of spend and privacy boundaries. Phone review at 320/390 both themes, restore and error states, guest denials and release verification without paid calls or live mutations.

## R105 · Give evolving arrangements audible variation

Carry the global evolving preference into New idea and refinement across genres. Replace vague “variety evolving” with concrete musical direction. Preserve an identifiable hook or pulse while varying the rhythm, backing, texture or vocal phrasing on returns. Avoid a long unchanged loop. Do not require a constant build, new lyrics or a different genre. Keep instructions out of singable text.

Use existing scoped preferences and respect explicit requests, supplied lyrics, instrumentals, direct briefs, exact reuse and corrections or reset. Verify synthetic prompt and composition payloads across genres and contrasting settings without new provider calls. Distinguish intended variation from audible results. No additional UI or votes.

## R106 · Creation time in Song info

Tap the player’s info icon and see a single quiet “Created” line above long prompts. Format the saved createdAt as a readable date and local time to the minute in the listener’s locale. Move the existing date from the footer, avoid duplicate metadata and keep prompts immediately accessible. Use the same format in Library details. Omit unavailable or invalid timestamps and never infer them. Verify long prompts at 320/390, a timezone date boundary, missing data and that guest privacy remains unchanged. Bundle with the next related release.

## R107 · Browse all saved songs from Up next

Retire Settings → Library, its separate screen and duplicate list state. From Up next → Add to queue keep Recommended / Recent and search. Bring the existing Favorites only, Genre and Mood filters behind a single sliders icon beside search. Indicate active filters and offer Clear. Combine filters with text and sort, including no matches and reset. Preserve refresh/retry and full catalog access, including disliked or played songs in Recent. Keep result rows compact with useful tags and generous title space.

Cover plays immediately with a visible play affordance. Plus adds or undoes without closing the list, idle first add starts, existing playback or pause is respected. Title opens the existing song sheet for all remaining actions including ratings, public/private, copy, details, date and reuse. Keep actions discoverable and accessible. Avoid stacked dialogs. Back returns to the same filtered results, sort, scroll and focus. Reconcile changes without duplicates, lost queue positions or playback interruption.

Update Library references and recovery paths including saved generation results, diagnostics, arrangement reuse, planning R106 and docs. Preserve the underlying recordings and authenticated catalog API. Test 320/390 both themes, keyboard, desktop, loading/errors, live arrivals, sign-out and guest isolation. Inspect before/after journeys with independent review. No paid calls or live edits.

## R108 · Keep Auto queue close to the current song

When playback starts or the listener switches tracks, make the next two automatic picks fit what is playing. Replace the dominant favorite bonus and unrelated fourth discovery with current-song similarity first. Compare reliable available genre and mood, pace, groove, energy, bass and vocal traits. Ignore absent facts, lyrics and excluded styles. Treat requested traits as clues, not audio measurements. Use favorites, feedback, local time and history to rank compatible matches. Allow nearby discoveries and relax gracefully when the catalog is sparse. Keep idle selection personalized.

Reevaluate stale automatic rows on track changes, including a newly streamed song receiving metadata. Never move or replace manual, reordered or pending rows. Keep suggestions stable through routine renders, pause, seeking, and late artwork. Preserve Auto off, dismissals and similarity penalty, dislikes, prior plays and duplicate protection. No extra controls, paid calls or playback delay.

Reproduce current failure with a fixed synthetic catalog: while dark intense phonk plays, liked soft acoustic folk ranks ahead of matching phonk. Verify closer picks win even on discovery turns, a deliberate switch changes the next suggestions, and nearby cross-genre options work when exact matches run out. Check sparse tags, repeated renders, removals, mixed manual queue and new generation transitions. Compare before and after with the same candidates. Follow the normal review path.

## R109 · Repeat one song

While listening, tap a repeat-one icon to loop the current recording until switched off or another song is selected. Default off. Keep Play centered, use free space beside transport, avoid an extra row or crowding the action strip. Clear active styling with a 1, accessible name and pressed state, keyboard and 44px touch target. Offer the same toggle on shared playback without replacing native controls.

Repeat without advancing or reshuffling Up next, duplicating history, counting automatic cycles as intentional replay votes, repeating feedback prompts or triggering generation. Keep lyrics and motion in sync across loops. Turning off lets the current pass finish normally. Preserve pause, seek, background playback and screen navigation. Manual Next, Previous and selecting a different song still work and exit repeat. Clear on lock, clear and errors. Cover progressive-to-saved handoff safely without replaying incomplete audio.

Verify two full wraps then normal advance with Auto queue on and off, manual and pending entries, single track, media controls, guest playback and failed media. Check phone layout in both themes at 320/390 and desktop, no paid calls or live votes.

## R110 · Spin the exposed vinyl with the beat

During playback rotate only the visible vinyl behind the stationary cover clockwise, targeting one revolution per four beats. Preserve size and position. The current grooves are circular, so add subtle asymmetric sheen or texture that makes rotation visible in the narrow slice without flashing. No new controls or text.

Estimate tempo from the existing audio analysis when reliable. Use a conservative steady fallback when unknown or still streaming and transition smoothly as confidence improves. Follow the playback clock, freeze on pause or stall and handle seek, repeat, next and returning from lyrics without drift or stale tempo. Respect reduced motion, idle, lock and hidden states. No extra audio requests, rerouting native playback, external calls or startup delay.

Verify motion on phones in both themes with synthetic timing data at two known tempos, same-position cover bounds, actual changing vinyl pixels, paused stability and fallback. Review a short motion sample, including the repeat and lyrics transitions.
