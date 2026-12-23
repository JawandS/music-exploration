# Approved work

## R4 · Song library, credits and duration · Music Dev Agent

Ship a mobile-first personal station in the WhatMatches.me Paper and Ink design language. Read its theme.css, style.css and design-ui skill as read-only references. Adapt layout for music with art, now playing, prompt, duration, queue and library, touch targets, responsive dark/light palette, visible focus. Retain session lock and private queue.

- Owner sees remaining ElevenLabs credits, refresh after generation, per-song cost in the library. Use provider request cost when available, clearly label balance deltas as estimates, show unavailable if unknown. Avoid false precision, keep financial data private.
- Choose duration per queued song across supported range including 30s and multi-minute, adjust timeouts and byte caps. Prevent duplicate spend and preserve mobile playback.
- Store new generated songs, prompts, cost and metadata in persistent /data on Railway (orchestrator provisions volume). Local/test isolated. Browsable, replayable library after reload. Default private. Owner can make each song public, copy link and reverse to private. Guests can play only explicitly public songs. Check authorization on every asset request, avoid shared caches and never publish private prompts, history or account data. Provide sensible title, storage failure handling and audio seeking.
- Test with fakes, check responsive UI, cost limits, private to public to private including direct links, persistence, playback and auth. Investigate rollout 502s before release. No paid calls in tests. Report evidence.

## R5 · OpenAI creative tools · Music Dev Agent

Continue automatically after R4. Use server-only OPENAI_API_KEY. On new owner requests refine the original prompt before ElevenLabs by default when configured. Preserve intent, lyrics and duration. Show both versions privately. Allow original as fallback or opt-out. Generate one matching cover with OpenAI image API for new songs and persist it, with graceful fallback to station art. Keep playback independent of image latency. Add optional on-demand personalized next-song prompt suggestions grounded in a small sample of created songs, editable before submission. No automatic song generation. Handle cold start, missing key and failures honestly. Make OpenAI usage clear. Bound spend, no retries, no provider calls from guests or tests. Verify with mocks, review rendered phone and desktop UI and release. Combine R4 and R5 into one deployment if faster.

Show diverse editable starter ideas before any history. Persist owner-only likes, dislikes and clearing a vote. Check ratings survive reloads, shape recommendation inputs and stay out of public views. Keep useful ideas available without a provider. No automatic paid requests on load. Use GPT-6.3 Astra and GPT-Image-2.6 Sunburst for quality.
