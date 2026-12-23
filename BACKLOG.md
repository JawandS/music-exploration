# Approved work

## R6 · Fix invisible generation failures · Music Dev Agent

Live incident on 1f203ef. Owner tapped Generate and saw nothing. POST /song accepted once, /jobs returned 502 mapped from ElevenLabs HTTP 400. Current generic artist-name diagnosis is unsupported. No real spend or retry in tests. Prioritize recovery and prevent silent failures.

- Verify request contract, model and duration with current official Music docs, identify any defect. Preserve safe provider error codes from bounded responses, actionable specific messages when known, honest unknown fallback. No provider raw text, prompts or credentials in logs or public docs.
- Immediately acknowledge submission beside Generate on phone. Show pending/queued status and visible success or failure including when keyboard/scroll hides player. Preserve prompt and options on failure. No automatic retry, prevent duplicate taps. Ensure an interrupted poll can recover status safely.
- Reproduce with simulated 400 after accepted request. Check delays, retries, keyboard and locked/guest views, independent review, release and report both domains. Do not call paid providers.
