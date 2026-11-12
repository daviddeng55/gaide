# CLAUDE.md

**Gaide**: an on-screen project guide for beginners (Mac app, Electron + TypeScript). Spec: [PRD.md](PRD.md). Build log: [PLAN.md](PLAN.md). Repo: `daviddeng55/gaide` (private).

## Rules

- **Work on branches.** Make a feature branch for each change (`feat/...`, `fix/...`, `chore/...`). Don't commit straight to `main`.
- **Commit after every step** of work, with typecheck and tests passing.
- **Never push to `main` without asking David first.** Pushing feature branches is fine. Merging or pushing to `main` needs an explicit yes, every time.
- **No `Co-Authored-By` lines in commit messages.** No AI attribution trailers of any kind.
- **Never read, print, cat, grep, log or commit `.env`.** It stays in `.gitignore`. Use `.env.example` with placeholder values only.
- **The Gemini API key lives in the macOS Keychain** (like Gloss, `src/core/keychain.ts`), entered by David in the app. Never read it from the Keychain yourself, print it, log it, or send it to a window.
