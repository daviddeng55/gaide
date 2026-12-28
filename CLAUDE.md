# CLAUDE.md

**Gaide**: an on-screen project guide for beginners (Mac app, Electron + TypeScript). Spec: [PRD.md](PRD.md). Build log: [PLAN.md](docs/log/PLAN.md). Repo: `daviddeng55/gaide` (public).

## Rules

- **Work on branches.** Make a feature branch for each change (`feat/...`, `fix/...`, `chore/...`). Don't commit straight to `main`.
- **Commit after every step** of work, with typecheck and tests passing.
- **Never push to `main` without asking David first.** Pushing feature branches is fine. Merging or pushing to `main` needs an explicit yes, every time.
- **No `Co-Authored-By` lines in commit messages.** No AI attribution trailers of any kind.
- **Never read, print, cat, grep, log or commit `.env`.** It stays in `.gitignore`. Use `.env.example` with placeholder values only.
- **The Gemini API key lives in the macOS Keychain** (like Gloss, `src/core/keychain.ts`), entered by David in the app. Never read it from the Keychain yourself, print it, log it, or send it to a window.

## How I work with you

- **Plain words:** Simplified Technical English (ASD-STE100): short sentences, simple words, one idea per sentence.
- **"Explain":** a small ASCII diagram, then at most 3 bullets.
- **Short prompts:** if the goal or the files are unclear, ask ONE question. Do not scan the repo to guess.
- **Read less:** open only the files the task needs.
- **No sub-agents** unless I ask for one.
- **Plain code before AI:** in app code, filter and check data with plain code (regex, rules) before any AI model call.
- **After each task:**
  1. One line: what changed and in which files, so I can read the diff.
  2. Remind me to run `/clear`.
