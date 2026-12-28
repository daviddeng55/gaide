# Gaide

**A tutor that lives on your Mac's screen and takes you from zero to real machine learning projects, one checked line of code at a time.**

![A step in Gaide: a guess question, then the command to run, then Done, then the answer to the guess](docs/images/step.gif)

*Here you are teaching a computer to predict how much fuel a car uses, from data on 398 real cars. First you guess what is
wrong with the data. Then you run your script, Gaide sees that it worked, and the next card tells you if you guessed right.
(Only Gaide's own cards are recorded, not the apps behind them, and some moments are held longer so you can read them.)*

Most tutorials let you copy, paste and nod. Gaide sits on top of your real VS Code and your real terminal, asks what you
think will happen, and then lets the data tell you if you were right. It comes with 12 projects to build, step by step:
a spam filter, a Premier League predictor, a small AI that writes Netflix plots, and more.

> **Honest label:** this is a **working prototype**. I built it with [Claude Code](https://claude.com/claude-code). It was
> tested with automated runs, not with users.

## Quick, guess

Gaide makes you guess before you run things. Your turn. These are real questions from the projects:

<details>
<summary><b>You climb Everest in spring. With bottled oxygen, the model gives you an 81% chance of the top. And without it?</b></summary>
<br>
11%. The air up there has a third of the oxygen you get at sea level.
</details>

<details>
<summary><b>A model that sorts fast food by its nutrition makes one tiny group, all by itself. What is in it?</b></summary>
<br>
Giant sharing meals, like 40 McNuggets. Seven items, 1,577 calories on average. Nobody told it what a sharing meal is.
</details>

<details>
<summary><b>You predict Premier League results from each team's form. Who wins, you or the bookmakers?</b></summary>
<br>
The bookmakers: 58.6% right, against your 48.5%. Sorry. You do find out why.
</details>

<details>
<summary><b>You train a small AI to write Netflix plots, then tell it to always play it safe. What does it write?</b></summary>
<br>
"the couple and the couple and the world". It gets stuck in a loop, and you learn what "temperature" does.
</details>

## Why I built it

When you start with machine learning, the first boss fight is not the maths. It is Python, packages and an editor. If you
win that, the next trap is easier to miss: you copy code from a video or an AI, it runs, and you have no idea why.

I wanted one place that takes you through a real project from start to finish, in the real tools, and explains the lines on
the way.

## How it works

![Gaide shows a step, watches your files, checks them with plain code, then shows the next step](docs/images/how-it-works.svg)

**1. Pick something you care about.** Spam, Pokémon, Taylor Swift eras, satellite pictures, who wins the match: 12 guided
projects (the app calls them courses), all on real, public data. You can also make a project about your own thing (this one needs a Gemini API key).

![The start page, with the courses as cards](docs/images/pick.png)

**2. Follow the card.** It points at the spot, says what to type and why, and explains the hard lines right under the code.

![In VS Code: the arrow points at the line to write, and the card explains the code](docs/images/in-vscode.jpg)

**3. Guess, then run it.** Being wrong is the good part: the next card shows your guess next to the real result.

![In VS Code's terminal: the card has the command to run](docs/images/in-terminal.jpg)

**4. Learn to find things yourself.** Real projects start on real websites, so the card goes there with you: to find a
dataset, or to read the docs.

| Finding a dataset | Reading the docs |
| :---: | :---: |
| ![On the UCI Machine Learning Repository: the arrow points at the search box](docs/images/in-browser.jpg) | ![On scikit-learn.org: the arrow points at the search button](docs/images/in-docs.jpg) |

**5. Stop when you like.** Gaide keeps your place, so you can close it in the middle and come back later.

![A project page with its progress](docs/images/progress.png)

<sub>In steps 2 to 4, the cards and arrows are recorded from the app and the web pages are real. The windows around them are
drawn, and the card was placed for the picture.</sub>

**No AI marks your work.** Plain code does: is the line in the file, did the script run, did it make its result? So the
courses work with no AI key. With a key, Gaide can also give hints, and **⌥G** (Option-G) answers questions about what is on
your screen.

## Two looks

The one at the top is **Glow**. This one is **Terminal**, for people who think everything should be green on black. Pick one
in Settings, and the app, the card and the notch all change.

![The same step in the Terminal look](docs/images/terminal.gif)

## Run it

You need a Mac with Apple silicon, Node 26, and Apple's command line tools (`xcode-select --install`).

```sh
git clone https://github.com/daviddeng55/gaide.git
cd gaide
npm install
npm run build:helper   # the small Swift program that finds buttons on the screen
npm run dev
```

macOS asks for **Accessibility**. Gaide uses it to point at buttons and to read the text of the app in front. When you run it
from a terminal, macOS gives the permission to that terminal app. Without it there is no arrow, but the steps and the
checks still work.

A course installs Python, pandas, scikit-learn and PyTorch into its own project folder, so keep about 3 GB free. For hints,
⌥G and your own projects, add a Gemini API key in Settings. It is saved in the macOS Keychain.

## Known limits

- **Mac only**, and only tried on Apple silicon.
- **No real user tests yet.** A few friends tried early versions. This version is tested by automated runs. They play every course from the first step to the last: they write the code,
  run it, and compare each number a course promises with the real output. They write straight to the files, so they
  don't show how it feels to use, and they don't open the web pages in the "find it yourself" steps.
- **The arrow can miss.** It depends on what each app tells macOS about its buttons.
- **AI-made projects are less reliable** than the 12 courses. Their plans are checked with plain code, but nobody has done
  each one.
- **Text goes to Google** when you use the AI parts: your question, the text in the window in front, and some of your code.
  Gaide removes things that look like keys and passwords first, but it can miss one. Don't use ⌥G on private windows.
- **Open security items**: no critical or high ones that I know of, but five medium and four low ones. They are listed in
  [the security review](docs/SECURITY_REVIEW.md). Read it before you give Gaide permissions.

## More

- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): commands, automated runs, and a map of the code
- [PRD.md](PRD.md): what Gaide should do, and for whom
- [docs/](docs/README.md): everything else, with the build log and the design drafts

MIT license. See [LICENSE](LICENSE).
