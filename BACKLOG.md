# Approved work

## R12 · Remember this browser · Priority fix · Music Dev Agent

Owner still has to unlock repeatedly on the same hostname on mobile. The existing cookie has no persistence lifetime and an initial session lookup timeout shows the password screen. Do not assume either is the only cause.

- Remember this browser by default for 30 days with visible wording at unlock and a session-only option for shared devices. Preserve valid existing sessions where practical. Use a secure, host-only HttpOnly cookie with server-enforced expiry. Preserve origin checks, revoke on explicit lock across tabs and restarts, expire on credential rotation. Keep secrets out of client storage. Separate profiles and private browsing must remain isolated.
- Avoid false lockouts during deploy/network errors. Retry read-only session checks with a bounded timeout and a visible retry action. Distinguish access unknown from confirmed locked. No paid activity until authenticated.
- Reproduce with a persistent mobile browser profile, close and reopen the entire browser, revisit from external link, test reload, tabs, session lookup outage, service restart, explicit lock, expiry and fresh profile. Verify live on radio.jawand.dev without spending credits. Prioritize alongside R10/R11 and report results.

## R10 · Cover-led station, queue and sharing · Music Dev Agent

Owner approved direct live iteration. Use the top of the private Afterglow A · Listen concept (local reference under ignored mockups/radio-D0I6xhBS/dist in the shared checkout, version f2585ba). Do not ship prototype assets, test content or review controls. Keep WhatMatches.me Paper and Ink. No more concept gate.

- Lead with real cover art and the vinyl edge, centered title, scrubber, ratings and prominent play/pause. Keep skip. Show usable idle and missing-art states. Keep the request box, duration, credits and job feedback easy to reach on phones. Remove the preset song ideas and any unsolicited suggested track or prefill. Keep personalized suggestions only on deliberate invocation via a discreet secondary action.
- Always attempt OpenAI refinement before a new paid song. Remove the toggle and ignore legacy bypass flags. If refinement is unavailable or unsuccessful, use the original with a visible, persistent warning near generation and on the saved song. Do not silently retry provider rejection or an uncertain paid request. Preserve R9 reference handling, privacy, explicit lyrics and original draft.
- Bring Private/Public directly onto the current saved song and library rows. A clearly labelled, accessible toggle changes visibility and reflects server state everywhere. Private by default. Public links are easy to copy. On failure revert UI and explain. Verify switching back blocks new guest requests to the page, audio and cover. Use test fixtures for public sharing.
- Make Up next visible and editable. Add a distinct Queue action alongside Play on library songs. Append saved recordings without interruption, regeneration or provider spend. Support mixed generated requests and saved songs, move up/down and remove with touch and keyboard. Keep order through asynchronous completion. Clearly mark generating items. Removing an in-flight song cannot cancel a submitted charge. Skip and automatic advance use the revised order. Handle empty and repeated songs.
- Verify on phone and desktop with both themes. Check locks, paid submission deduplication, fallback warning, stale responses, privacy and queue playback. Use existing songs for playback and short authorized generations for changed provider paths. Review independently, release through preview PR, verify both domains and report directly. No new mockup review.

## R11 · Stop false crash alerts during Railway rollouts · Music Dev Agent

Proceed alongside normal releases. The two most recent crash emails identify the outgoing deployment during SIGTERM, while the replacement became healthy. Brief timeouts occur during the volume handoff. Investigate normal process shutdown, npm signal handling and Railway termination settings. Prefer a small verified fix that exits cleanly on intentional stop and keeps failure detection for genuine crashes. Do not mute alerts or risk the library. Verify graceful exit locally, check both domains and outgoing status on the next routine rollout. Report remaining gaps for the orchestrator to compare against notifications. No hold on R10.
