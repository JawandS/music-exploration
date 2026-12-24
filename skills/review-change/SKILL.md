---
name: review-change
description: Independently evaluate a meaningful batch against listener outcomes and safety.
---
Use one reviewer outside implementation. For UI work use the independent prompt and blocking criteria in the [phone review](../../docs/ui-review.md). Try the running experience before reading the implementation. Then inspect the actual diff. For paid actions, test delayed failure with the player offscreen and phone keyboard open. Check visible progress at the tapped control, preserved drafts and recovery without duplicate spend. Trace a second request during playback. Review cost, authorization or migration risks separately when relevant.

For external dependencies use the [provider check](../provider-check/SKILL.md). Challenge assumptions by inspecting the source and the actual client boundary.

Report concrete failures with location, impact and reproduction, then gaps in coverage. Distinguish observed failures from possible risks. Verify fixes on the revised candidate before signoff.
