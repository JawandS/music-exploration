# Review the whole listening experience

Apply to any change to a rendered screen or interaction. The owner reviews the finished release. The developer and orchestrator handle corrections before that point.

## Before editing

The orchestrator writes the task in listener terms. Include the starting state, first tap, expected result, how to recover and which existing control or step disappears. Identify affected neighboring screens. If adding a second way to do something, justify the difference or use the existing path. Reconcile conflicting open requests and PRODUCT.md before dispatch.

Use this handoff prompt, filling in the brackets.

> From [state], the listener wants [outcome]. Today [observed friction]. Reuse [pattern], retire [redundancy] and preserve [behavior]. Show [journey and adjacent state] before and after on a phone. Run the independent review below before merging.

The developer captures the previous version with synthetic data. Start at 390px, then test 320px. Record the shortest clear path and identify the primary action for each state. Make the smallest coherent change across every surface that shares the pattern. Never make a paid call to obtain design evidence.

## Independent review prompt

Give one reviewer the running candidate, a resettable fixture and a listener goal. Withhold the intended tap sequence until after the first pass.

> Begin on the actual first screen. Before tapping, say what is playing, what the main action will do, whether it spends credits and how to get back. Complete the task, interrupt it, recover and try again while audio plays. Describe where you hesitated. Compare with the previous version and one neighboring task. Then inspect the brief and diff. Identify the first wrong choice a listener might make. Return a verdict, concrete defects, evidence and remaining uncertainty.

Block promotion for any of these findings.

- Two visible actions compete for the same intent, a label misstates the effect, or the listener cannot tell which action will spend credits. A transport control and a clearly distinct mood adjustment are valid together.
- The same kind of action changes presentation or navigation without a reason. Check full screens side by side for shared edges, type, spacing, hierarchy and back behavior. A switch changes a setting immediately. A navigation row opens a destination. A value is never styled like a button.
- Interrupted work leaves a dead end, repeats a charge, loses a draft or makes the listener hunt for playback. Exercise pending, failed, paused and ready states.
- Controls overlap, clip, shift under a finger, disappear behind the keyboard or lose legibility during motion. Check the actual output on the smallest phone.

For small changes run the affected path and its neighbor. For shared changes also walk radio → creation → playback and settings → library → queue → return, in both themes, with realistic long content, empty data, keyboard, back and desktop checks. Review animation in motion. Compare against the first release that showed the problem. An intentional behavior change needs a new expectation in the same batch. Keep an executable regression for recurring failures.

## Before merge

1. Developer runs the browser journey and fixes findings. Commit the reviewed candidate. Send its SHA, private before/after viewport PNG paths at 320 and 390 CSS pixels (device scale 1), test evidence and independent verdict. Name any missing device evidence. Share fixtures only. Continue unrelated verification while awaiting a message.
2. The orchestrator inspects the candidate phone screens together, checks the next tap and recovery against the actual brief, and sends corrections or records acceptance. For isolated cosmetic changes the independent reviewer can record acceptance. Authors cannot sign off their own changes. Never use the owner as the first reviewer.
3. From a linked checkout the reviewer runs the following with real values. The finding describes what the listener could accomplish and which competing action disappeared. Include the frames actually inspected.

```sh
python3 scripts/review_ui.py approve CANDIDATE_SHA --finding "Observed outcome and recovery" /private/320.png /private/390.png
```

4. Developer verifies the actual candidate after the final fetch under the release hold. From a clean candidate checkout run `python3 scripts/review_ui.py check origin/main HEAD`. Stop before merging on failure. Confirm the PR head is still the checked revision. Recheck changed code and affected journeys after fixes. No approval is needed for planning-only edits.
5. On the deployed revision repeat the affected task and check the neighboring screen. Report the observed outcome, remaining limitations, private evidence paths and spend. Only then close the IDs. A report of passing tests or a screenshot count alone is incomplete.

The check compares public assets and the shared-page module. A review is bound to the runtime tree, so a new planning commit preserves it. The record in the common Git directory contains content fingerprints and a short finding. No images enter Git. It is a local workflow check, not a hosted branch rule. It cannot judge visual quality, authenticate a reviewer or verify that a frame came from a running build. For a different clone, inspect the candidate and record the review there. For server-only changes that affect the interface, still exercise the affected journey.
