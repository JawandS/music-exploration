---
name: implement-feature
description: Implement a bounded approved change and choose tests by failure risk.
---
Confirm scope, base revision and file ownership. Reproduce bugs first where possible. Label preventive tests separately. Start with the smallest relevant checks. Use fixtures for failure, authorization and retry paths. For external integrations follow the [provider check](../provider-check/SKILL.md) before coding. For generation changes follow [music generation](../music-generation/SKILL.md). Verify the complete handoff with fixtures. Use standing experiment authorization for real listening checks when fixtures cannot answer the question. Test migration and persistence boundaries when touched.

For UI changes exercise phone and desktop, keyboard, contrast, motion preferences, playback interruptions and browser autoplay refusal. Use the [phone review](../../docs/ui-review.md) to compare with the current live journey. Reuse existing patterns and turn recurring user-visible failures into fixture tests that fail on the previous version. Remove dead paths and unused dependencies. Give review-change the diff, acceptance criteria and a reproducible preview. Recheck corrections.

For background audio reports, measure output on a known audible recording across foreground, sustained background and return. Compare native playback on the same route. Media time and lock-screen progress alone cannot establish audible output. Report browser measurements and physical device confirmation separately. Ordinary queue and metadata tests can use playback events.
