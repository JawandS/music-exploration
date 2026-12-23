# R1 verification · 2026-12-23

Music Dev Agent verified [the live preview](https://radio-preview.up.railway.app/) at main 1f254ffa683d182bb3f49e51527da47b1b0ef4c1. Four server tests passed. Chromium queue controls passed at 320, 390 and 1280 pixels. Mock audio covered automatic advance, service failure recovery and blocked autoplay. Real listening awaits owner configuration. [PR 2](https://github.com/JawandS/music-exploration/pull/2) corrected status contrast. Live revision bcd566eb16e1b511ff87a18eb791a9ddbceb2b08 passed queue checks at all three widths with minimum measured contrast 5.87:1. R1 is complete.

## R2 · ElevenLabs SDK

[PR 3](https://github.com/JawandS/music-exploration/pull/3) shipped at acd6b99. Both domains recovered after transient connection refusals on the incoming replica. Railway reported success before public requests were reliable. Root cause unconfirmed. SDK and startup tests passed with fixtures. First paid listening test remains with the owner.

## R4 and R5 · Private songs and creative tools

[PR 5](https://github.com/JawandS/music-exploration/pull/5) shipped at 1f203ef. Both public domains served this revision with mounted storage. Owner-only credit and library endpoints verified live, including guest denial. Independent review, 23 tests and browser checks covered mocked generation, sharing withdrawal, feedback and responsive controls. Paid output quality remains for owner listening. Some requests timed out during the traffic switch.

## R6 · Visible generation feedback

[PR 6](https://github.com/JawandS/music-exploration/pull/6) shipped at caae879 on both domains. The earlier provider 400 lost its specific reason. The new UI acknowledges a paid action beside Generate, shows a bounded explanation and recovers through status checks. Mocked delayed rejection, draft preservation and interrupted polling passed. No automatic resubmission. Live paid success remains unverified.

## R7 · Real audio

[PR 7](https://github.com/JawandS/music-exploration/pull/7) deployed at 7b7ec10. The developer verified real local and live generation, recommendations, refinement, covers, audio decoding and playback progress. Both domains passed locked-screen checks. Provider billing lagged completion. No silent demo remains.

## R8 · Delayed billing

[PR 8](https://github.com/JawandS/music-exploration/pull/8) deployed at 56ff7a6. Read-only reconciliation of the existing live recording survived reload and a fresh session. Without a provider recording ID, matched usage remains labeled as estimated. No new generation was needed.
