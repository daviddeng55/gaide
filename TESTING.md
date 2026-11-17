# Testing Gaide

Part 1 is for David, before each test. Part 2 is for the tester. Send them part 2 with the zip.

## Part 1: before a test (David)

1. **Gemini billing is on, with a spending limit** (for example $5). On the free tier, Google may use what is sent, and that includes the tester's screen text. A session costs about $0.05.
2. **Build:** `npm run package`. Send `release/Gaide-<version>-arm64.zip`. It runs on Apple silicon Macs only (M1 or later).
3. **On the tester's Mac**, after they install it: Settings → AI → paste the key → Save. Do not send the key in a message.
4. **After the test:** Settings → Testing Gaide → **Save Test Report…**. Then Settings → AI → **Remove** (the key leaves their Keychain). If you think the key was copied, make a new one in Google AI Studio.
5. Read the report: the slowest steps, hints, "Problems" and the questions. Put what you learn in PLAN.md.

## Part 2: for the tester

**What Gaide is:** an arrow and a short message on your screen. It takes you from an idea to a live website. An AI writes the code. Gaide shows you what to do next and explains what changed.

**You need:**
- A Mac with Apple silicon (M1 or later).
- **ChatGPT** (for Codex) or **Claude** (for Claude Code). The plan you already pay for is enough. Gaide helps you sign in.
- A free GitHub account. You can make it during setup.
- 1 to 2 hours. You can stop and continue later: Gaide remembers where you were.

**Install:**
1. Unzip the file. Move **Gaide.app** to **Applications**.
2. Open it. If macOS says it can't check the app: open **System Settings → Privacy & Security**, scroll down, click **Open Anyway**, then open Gaide again.
   (Or in Terminal: `xattr -dr com.apple.quarantine /Applications/Gaide.app`)
3. When Gaide asks, allow **Accessibility**. With it, the arrow finds buttons on your screen.

**While you test:**
- Do what the arrow says. If you get stuck, use the hints in the Gaide window, or press **⌥G** (Option-G) to ask about anything on your screen.
- When a command gives an error, wait a moment: the message changes to say what went wrong and what to do. Tell David if it did not, or if the advice was wrong.
- A few steps Gaide can't check by itself. The message then ends with "click Done in Gaide": do the step, look at **You should see** in the Gaide window, and click **Done**.
- In the **Now** tab, choose the coding AI you have (Codex or Claude Code).
- Think out loud if David is with you. Wrong, slow or confusing parts are the most useful things to find.

**When you stop:** in Gaide, open **Settings → Testing Gaide → Save Test Report…**. Read it, then send it to David.

**What Gaide sends, and where:**
- To **Google Gemini** (the guide's AI): the text in the window you look at, your questions, and the changes the coding AI makes to your project. Passwords and card numbers are blanked out first.
- When a command fails in a terminal, the failed command and the end of what it printed also go to Gemini. Keys, tokens and passwords are taken out first.
- Gaide adds a small helper to **VS Code** (and Cursor), named **Gaide Terminal Helper**. It tells Gaide when a command in VS Code's terminal fails. It records only while Gaide is guiding. To remove it, run `code --uninstall-extension gaide.gaide-terminal` in Terminal.
- To **Codex or Claude Code**: only what you type into them yourself.
- The test report holds step names, times, hints, error messages and your questions. It has no code and no screen text. Nothing goes to David unless you send it.
