---
name: design-ui
description: Design or change a listener journey, including small additions to an existing screen.
---
Start from PRODUCT.md and inspect the current phone screen. Name the listener's intent, the next tap and what can be removed. Before adding a control, check every place the same operation appears. A request for a capability does not automatically require a permanent button.

## Make the decision clear

- Give each state one obvious next step. Keep current playback separate from instructions about future music. Use distinct verbs for distinct outcomes. Show the consequence of a paid action before submission.
- Use consistent placement and behavior for like actions. Pages are destinations, sheets complete one bounded task, disclosures reveal secondary information and confirmations protect consequential actions. Keep a predictable way back.
- Align shared edges, type, icon weight and controls across complete screens. Give status less emphasis than action. Use accessible icons for familiar operations and labels where guessing would be costly. Preserve keyboard focus, scroll and at least 44px touch targets.
- Make motion serve the music. Keep content readable against changing art, respect reduced motion and preserve native audio. Make progress, empty states, errors and recovery understandable without tutorial copy.

Follow [the phone review](../../docs/ui-review.md) before release. If the owner asks for alternatives, compare distinct private interactive versions with the same content. Retire obsolete review paths without removing operational safeguards.
