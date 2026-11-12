# CLAUDE.md

On-screen project guide for beginners (Mac, Electron + TypeScript). Spec: [PRD.md](PRD.md).

## Rules

- **Work on branches.** Make a feature branch for each change (`feat/...`, `fix/...`, `chore/...`). Don't commit straight to `main`.
- **Never push to `main` without asking David first.** Pushing feature branches is fine. Merging or pushing to `main` needs an explicit yes, every time.
- **No `Co-Authored-By` lines in commit messages.** No AI attribution trailers of any kind.
- **API keys live in `.env`. Never read, print, cat, grep, log or commit `.env`.** Code loads keys at runtime (e.g. `dotenv`). To show which keys are needed, use `.env.example` with placeholder values only. `.env` is in `.gitignore`; keep it there.
