# Approved work

## R92 · Release numbering · Music Dev Agent

Workflow only. Use the owner’s breaking.major.minor numeric convention from the next runtime release. Change the first number for incompatible changes, the middle for substantial compatible features, the last for fixes and smaller improvements. Use the largest applicable change in a batch, increment once, zero lower places. Preserve 0.1.8 now. No app edits or deployment.

Update release preparation and checks, tests and docs/workflow.md. Support npm run release:prepare -- --level breaking|major|minor, default minor. The ordinary check must accept only a valid single bump from the fetched production base and reject inconsistent versions. Preserve repeat preparation, dirty tree and stale base controls, rollback and no-op behavior. Test all levels, carry resets and erroneous numbers. Orchestrator owns skills/release. Publish staging only, report verification. No paid calls.
