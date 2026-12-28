# Gaide security review (2026-12-03, branch fix/security)

Scope: API key storage, Electron settings and IPC, the Accessibility helper, every shell/exec call, and what goes to Gemini.
`.env` was not read. Ranked most severe first. No critical findings.

**Checked again on 2026-12-27** (branch polish/public), each item against the code: the three High items are fixed. M1 to M5
and L1 to L4 are still open. L5 is done. Open items are known limits of a prototype: read them before you give Gaide
Accessibility or a key you care about.

| # | Severity | Finding | Status |
|---|----------|---------|--------|
| H1 | High | AI-written command checks could run programs or write files through git options | **Fixed** (b3002b4) |
| H2 | High | API keys and tokens in the learner's code, terminal or Claude's changes went to Gemini | **Fixed** (379a5e4) |
| H3 | High | Packaged app could be started as plain Node and borrow Gaide's Accessibility permission | **Fixed** (7b44181) |
| M1 | Medium | Self-signed build has no hardened runtime: dylib injection still possible | Open |
| M2 | Medium | ⌥G reads the focused browser field on any site (mail, bank) | Open |
| M3 | Medium | Keychain item is readable by any process that runs `security` | Open |
| M4 | Medium | Main-window IPC handlers don't check the sender; `plan:edit` takes an unchecked object | Open (H1 guard limits it) |
| M5 | Medium | AI-written Python can still write files (`open`, `pathlib`) or load code (`torch.hub`) | Open |
| L1 | Low | AI `page` pattern becomes a regex run on every window check (slow-regex risk) | Open |
| L2 | Low | `will-navigate` allows any `file:` URL | Open |
| L3 | Low | Keychain save error text is shown in Settings unfiltered | Open |
| L4 | Low | `GrantFileProtocolExtraPrivileges` fuse still on | Open |
| L5 | Low | Gemini free tier lets Google use prompts | **Done**: Settings says so, above the key box |

## High (fixed)

**H1. AI-written checks could run commands.** `aiArgvProblem` let `git` run any "look" subcommand with any option. Some git options run a program or write a file. Confirmed in a throwaway folder: `git ls-remote --upload-pack='touch PWNED' .` ran the command, and `git log --output=WROTE` wrote a file. Checks run by themselves, with no click, so a model mistake or a prompt injection could run code. Also `npm test --node-options=…`, `pytest -p …`, `gh auth status --show-token` and paths outside the project passed.
Fix: each program may only pass options that change what it prints (a git allowlist, because git accepts abbreviations like `--outp`). Words may not name `/…`, `~`, `{home}`, `..` or `ext::`. The same rule now runs in `run.ts` for every check, so an older saved plan or a `plan:edit` from a window can't get past it. All pre-written checks pass it (existing tests).

**H2. Secrets went to Gemini.** `redact()` caught card numbers and "password" lines only. Step files, ⌥G screen text, VS Code terminal output and Claude-change diffs all go to Gemini. A `.env` not in `.gitignore` was quoted in the diff.
Fix: `redact()` hides Google, OpenAI/Anthropic, Hugging Face, GitHub, AWS, Slack, Stripe keys, JWTs, `Bearer` tokens, credentials in URLs, private-key blocks, and key-looking values given to names like `*_KEY`, `token`, `secret`. ML code is left alone (tested on all prompts, courses and sample scripts). Secret files (`.env*`, `kaggle.json`, SSH keys, `*.pem`…) are named in diffs but never quoted. A window whose title names one gives no text.
Limit: a bare token with no known prefix and no name (`wandb login <hex>`) still gets through.

**H3. Electron fuses were on.** `/Applications/Gaide.app` runs any code when started with `ELECTRON_RUN_AS_NODE=1` (verified, harmless `console.log`). Gaide holds Accessibility, so any local program could use that permission to read and control every app.
Fix: `scripts/package.ts` turns off RunAsNode, NODE_OPTIONS and `--inspect`, turns on asar integrity and OnlyLoadAppFromAsar, and fails the build if the result differs. Tested: the new build starts normally and ignores `ELECTRON_RUN_AS_NODE`. **Rebuild and reinstall for testers.**

## Medium (open)

- **M1.** The self-signed build has no hardened runtime (`flags=0x0`), so `DYLD_INSERT_LIBRARIES` can still load code into Gaide. Fix: Developer ID + hardened runtime + notarization (already supported in `package.ts`).
- **M2.** `READABLE_APPS` includes browsers, so ⌥G sends the focused field's text from any site. Suggest: read browser text only on localhost, GitHub, docs and dataset sites, or ask first.
- **M3.** The key is saved with `/usr/bin/security`, which becomes a trusted app on the item. Any process of this user can run `security find-generic-password -s "Gaide Gemini API key" -w` with no prompt. Suggest: Electron `safeStorage` (key tied to Gaide's signature), or `-T ""` (prompts each read).
- **M4.** Only the overlay handlers check `e.sender`. `plan:edit` passes an unchecked object to the DB (zod re-checks it). Low risk while the renderer CSP is strict and nothing renders untrusted HTML outside the sandboxed preview. Suggest: check the sender is the main window, and validate `PlanEdit` with zod.
- **M5.** AI code rules block `subprocess`, `eval`, web fetches and non-listed imports, but not `open(...,'w')` on outside paths, `pathlib` writes, `__import__` or `torch.hub.load`. A manipulated plan could make the learner run code that edits `~/.zshrc`.

## Low (L1 to L4 open)

- **L1.** An AI-written `page` pattern is compiled with `new RegExp` and tested often; a slow pattern could freeze the main process. Suggest a length/shape limit or escaping.
- **L2.** `will-navigate` allows any `file:` URL; restrict to the app's own `index.html`.
- **L3.** `saveApiKey` puts `security`'s stderr in the Settings note; strip the key from it to be safe.
- **L4.** `GrantFileProtocolExtraPrivileges` is still on; turning it off needs a custom `app://` protocol first.
- **L5 (done).** The free Gemini tier lets Google use what it's sent. Settings says so (`src/renderer/src/pages/Settings.tsx`).

## Checked and fine

- Key: Keychain only; written through `security -i` stdin (not argv), regex blocks injection; in memory only; sent in the `x-goog-api-key` header, never the URL; stripped from error text; never sent to a window. Dev runs never touch the Keychain.
- Windows: `sandbox: true`, `contextIsolation: true`, no `nodeIntegration`; preload exposes only `window.api`; strict CSP; external links only for http(s); the AI preview is cleaned and shown in `sandbox=""` with its own CSP.
- AX helper: read-only (no synthetic clicks or keys), listen-only left-click tap, talks over a private pipe, checks `AXIsProcessTrusted` per command.
- Exec: every call uses `execFile`/`spawn` with argv (no shell), except fixed lines in `coach.ts`, which only run pre-written setup steps after a click. Claude hook paths are shell-quoted. No screenshots go to Gemini.

## Not done

No live exploit of H3 against TCC (shown with Node only). No review of `node_modules` or the guide's 3D assets.
