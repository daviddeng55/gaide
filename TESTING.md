# Testing Gaide

Part 1 is for David, before each test. Part 2 is for the tester. Send them part 2 with the zip.

## Part 1: before a test (David)

1. **Gemini billing is on, with a spending limit** (for example $5). On the free tier, Google may use what is sent, and that includes the tester's screen text. The free tier also runs out after one or two AI-made courses a day. A session costs about $0.05.
2. **Build:** `GAIDE_SIGN_IDENTITY="Gaide Signing" npm run package` (signed with David's own certificate, so a tester keeps Accessibility after an update). Send `release/Gaide-<version>-arm64.zip`. It runs on Apple silicon Macs only (M1 or later).
3. **On the tester's Mac**, after they install it: New Project → paste the key in the box at the top → Save (or Settings → AI). Do not send the key in a message. (The tested courses start without a key, but the help on the card and ⌥G need it.)
4. **Tell them which course to start** (Gaide opens on **What do you want to build?**, with every tested course as a card; **Home** in the sidebar goes back to it). Car Fuel Use is the shortest path to a neural network. Clothes Pictures has two slow runs (about 1 and 1.5 minutes).
5. **After the test:** Settings → Testing Gaide → **Save Test Report…**. Then Settings → AI → **Remove** (the key leaves their Keychain). If you think the key was copied, make a new one in Google AI Studio.
6. Read the report: the slowest steps, hints, "Problems" and the questions. Put what you learn in PLAN.md.

## Part 2: for the tester

**What Gaide is:** a guide on your screen that teaches machine learning while you build a real project on your own Mac. A small card shows the next step, what to type and why. Gaide checks your code as you type it, and tells you when a line is wrong.

**You need:**
- A Mac with Apple silicon (M1 or later), with about 3 GB of free space.
- No account and no paid AI. Gaide installs what is missing: Apple's command line tools, VS Code, and Python with the ML tools (pandas, scikit-learn, PyTorch).
- About 30 minutes for each part of a course. A course has 8 parts. Stop after any part: Gaide remembers where you were.

**Install:**
1. Unzip the file. Move **Gaide.app** to **Applications**.
2. Open it. If macOS says it can't check the app: open **System Settings → Privacy & Security**, scroll down, click **Open Anyway**, then open Gaide again.
   (Or in Terminal: `xattr -dr com.apple.quarantine /Applications/Gaide.app`)
3. When Gaide asks, allow **Accessibility**. With it, the arrow finds buttons on your screen.

**Updating from an older Gaide:** quit the old Gaide first (menu bar icon → Quit). Replace **Gaide.app** in Applications with the new one, then do step 2 again. In **System Settings → Privacy & Security → Accessibility**, select the old **Gaide** entry, click **−**, then open Gaide and allow it again. Your projects stay; start the course David names as a new project.

**Start:**
1. Gaide opens on **What do you want to build?** Click the course David named. Every step of these was run with real data, so each one works.
2. Read the course's pages and click the button at the bottom of each. On the last page, **Who writes the code?**, pick **By Hand** (you type the code), then click **Start Guiding**.
3. The project opens, and a card shows each step on your screen. If the project page shows **Start Guiding**, click it. The next time you open Gaide, it opens on this project.
4. First, Gaide gets your Mac ready. At the first setup step, click **Always Do Setup for Me**: Gaide then installs VS Code and Python's tools by itself, while Apple's tools install. Then follow the card: type the lines it shows into VS Code and save, or run the command it gives.

**While you test:**
- When a line has **___** in it, you fill in the gap. The card says when your answer is wrong. If you are stuck, the card offers a hint after a while.
- Press **⌥G** (Option-G) to ask about anything on your screen, for example an error.
- Each run has **What you'll see**. Compare it with your own output. Tell David when they differ.
- Skip a step only if you must: a skipped step can break a later one, and the card tells you which.
- Think out loud if David is with you. Wrong, slow or confusing parts are the most useful things to find.

**When you stop:** in Gaide, open **Settings → Testing Gaide → Save Test Report…**. Read it, then send it to David.

**What Gaide sends, and where:**
- To **Google Gemini** (the guide's AI), only when you ask for help or when the card helps you: the text in the window you look at, your question, and the lines of your code that the help is about. Passwords and card numbers are blanked out first.
- When a command fails in a terminal, the failed command and the end of what it printed also go to Gemini. Keys, tokens and passwords are taken out first.
- The data for the courses comes from public websites (GitHub, Hugging Face, the UCI archive, and torchvision's mirrors for the pictures).
- Gaide adds a small helper to **VS Code**, named **Gaide Terminal Helper**. It tells Gaide when a command in VS Code's terminal fails. It records only while Gaide is guiding. To remove it, run `code --uninstall-extension gaide.gaide-terminal` in Terminal.
- The test report holds step names, times, hints, error messages and your questions. It has no code and no screen text. Nothing goes to David unless you send it.
