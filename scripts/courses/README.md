# Course builders

Each tested course from 2026-11-26 on is written by a small Python script here, so its JSON stays exact: the code of each
step is written once, the ___ blanks are made from it, and each write step's "N lines in colour" is counted from its code.

    python3 scripts/courses/<id>.py src/core/courses/<id>.json scripts/courses/<id>.expects.json

`<id>.expects.json` holds each run step's "what you'll see" and each guess's explanation, written from a real run's
output. After any change: `GAIDE_PYTHON=<a Gaide project's .venv/bin/python> npm run check:courses <id>` (every number
must be in a real run's output), then `npm test`, then the learner check in the app (`GAIDE_SMOKE_COURSE=<id>`).
