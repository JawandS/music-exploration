# Music exploration

Read PRODUCT.md and BACKLOG.md first. Load only relevant skills by path under `skills/<name>/SKILL.md` (the sandbox reserves .agents).

- Music Orchestrator owns product, planning, design and workflow tooling. Load orchestrator.
- Music Dev Agent owns application, tests, engineering docs and releases. Load dev-agent, then implement-feature or release as needed.
- For UI work use [phone review](docs/ui-review.md) from planning through release. Use design-ui for design decisions, review-change for independent assessment and improve-skill for recurring lessons.
- Prioritize rapid, reversible phone experiments. Pause immediately on request. Real API credits are authorized for focused local and live radio verification. Never invent approvals, publish private material or push directly to production.
- See docs/workflow.md for handoffs and preview safety. Keep reports brief and say what was actually verified.
- Public song stats (guest page views, play starts, played seconds and completion milestones; signed-in owner sessions excluded) are stored on the data volume in `public-stats.json` (`/data/public-stats.json` on Railway, `RADIO_DATA_DIR/public-stats.json` locally). Agents can read them via `node --env-file=.env scripts/stats.mjs [SONG_UUID]` or owner-authenticated `GET /stats` and `GET /songs/:id/stats` (see [Public song stats](docs/workflow.md#public-song-stats)).
