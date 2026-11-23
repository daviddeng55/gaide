// The prompt for AI-made ML plans in the tutor style: the learner types the code; Gaide checks it in plain code
// (src/core/tutorPlan.ts). The AI writes the teaching only: no ids, checks, instructions or arrows.
import type { Plan, Profile, ProjectIdea } from "../../shared/plan.ts";
import type { Outline } from "../tutorPlan.ts";
import { datasetMenu } from "../datasets.ts";
import { DIGIT_PY, DIGIT_PY_BLANKS } from "../setup/starter.ts";
import { outline } from "./plan.ts";
import { AUDIENCE, DATA_NOT_INSTRUCTIONS, describeProfile } from "./shared.ts";

const EXAMPLE = JSON.stringify(
  {
    title: "Draw one picture",
    goal: "By the end of this milestone you'll have a picture of one handwritten digit, drawn by your own code.",
    steps: [
      {
        type: "write",
        title: "Write digit.py",
        file: "digit.py",
        code: DIGIT_PY,
        blanks: DIGIT_PY_BLANKS,
        think: "Pick one picture to draw: `n` is its number. There are 1,797 pictures, and Python counts from 0, so which numbers can you use?",
        explain: "`digits.images` holds each picture as 8 rows of 8 pixels; `plt.imshow` draws a grid of numbers as squares; `plt.title` writes the right answer above it; `savefig` saves the drawing as digit.png.",
        notes: [
          "the drawing tools",
          "the scanned digits that come with scikit-learn",
          "",
          "loads all 1,797 pictures and their answers",
          "which picture to draw",
          "draws its 8 by 8 pixels as grey squares",
          "writes the right answer above it",
          "saves the drawing as a file you can open",
        ],
        why: "Numbers in a table hide what the model works with. One picture shows it: 64 squares, and a shape a person can just about read.",
        expect: "Eight lines in colour, with a number in place of the ___. The tab of digit.py shows no white dot.",
        search: "matplotlib imshow",
      },
      {
        type: "run",
        title: "See one digit",
        file: "digit.py",
        makes: "digit.png",
        why: "This is all a model ever gets: 64 numbers. Seeing them as a picture tells you how hard the task is.",
        expect: "No words, just a moment. Then digit.png in the file list: 8 by 8 grey squares that make a blurry digit, with its label above.",
        look: "Each square is one pixel: a number from 0 (white) to 16 (black). Could you read the digit without its label?",
        recall: "How does a model see one picture of a digit?",
        recallChoices: ["As a photo, the way you see it", "As 64 numbers, one for each pixel", "As the digit's name"],
        recallAnswer: 1,
        recallExplain: "8 by 8 pixels, each a number. Everything a model learns, it learns from numbers.",
      },
      {
        type: "change",
        title: "Draw another digit",
        file: "digit.py",
        replaces: "n = 0",
        line: "n = 42",
        why: "Changing one number and running again is how you explore: each picture is a little different.",
        expect: "digit.py shows n = 42. The tab shows no white dot.",
        search: "python variables",
      },
    ],
  },
  null,
  1,
);

const RULES = `How they learn: they TYPE the code themselves, a few lines at a time, then run it and see what it does. The app checks every line they type, in plain code, and shows the lines on a card next to their editor. So the plan is mostly code, in small pieces, with the idea behind each piece.

Where things are when the plan starts (pre-written steps did it; never repeat any of it):
- An empty project folder, open in VS Code, with .venv: Python 3.12 with pandas, numpy, scikit-learn, PyTorch, torchvision and matplotlib. Nothing else is installed, and nothing else can be.
- They have done the starter: pandas to look at data, a scikit-learn model, a small PyTorch network on sklearn's handwritten digits. Build on that; don't teach it again from zero.

Four kinds of step ("type"):
- "write": they type new lines into a file. Give "file", "code" (the lines, exactly as they should end up: real, working Python), "explain" (what each part does, in one or two sentences, with code in \`backticks\`), and "notes": one short note for EACH line of "code", in the same order (the same number of lines; "" for an empty line or a comment). A note says what that line does, in plain words a beginner understands, under 70 characters, no code repeated ("loads your matches into a table", "the inputs the model looks at"). The first write step of a file makes the file; a later write step on the same file adds lines at its end. 3 to 12 lines per step: split longer code into several write steps on the same file. Comments in the code are fine (they aren't checked).
  In about half of the write steps, the learner works out one or two parts: give "blanks", the same lines with ___ in place of those parts (a number, a name, a short expression, never a whole line), and "think", a question that leads them to the answer without saying it. Pick the part that holds the idea (the size of a layer, which data the score uses, the learning rate), not a spelling detail.
- "given": lines YOU (the AI) write for them, which they paste: the work around the ML that teaches little, like loading and cleaning data, turning it into tensors, drawing a plot, saving results. Give "file", "code" (up to 40 lines, real working Python), "explain" and "notes", as for "write"; no "blanks". A given step must NEVER hold the ML they are here to learn: no model (nn.Module, nn.Linear, RandomForestClassifier…), no loss or optimizer, no .backward(), .fit(), .predict(), and no score (accuracy_score…). Those always go in write steps they type. Put given code in its own file (data.py, plot.py) when you can, so their files are all theirs.
  The line between them: they type what is new to them and holds the idea; you give the plumbing. About a third of all lines are theirs to type, and every model, training loop and score is theirs.
- "run": they run a file in VS Code's terminal with .venv/bin/python. Give "file" and "makes": the file the script writes LAST (a .csv, .json, .png or .txt, by name, in the project folder). The app knows the run worked when that file is newer than the script, so EVERY script must end by saving a file: df.to_csv, json.dump, plt.savefig. A run that makes a .png also gets "look": what to look for in the picture.
- "change": they change one line of a file, to experiment (a learning rate, a number of rounds, a layer's size). Give "file", "replaces" (the line as it is now, word for word, from the code before) and "line" (the line as it should be). Then a "run" step to see what changed.

Rules for the code:
- Only pandas, numpy, sklearn, torch, torchvision, matplotlib and Python's own json, math, random, csv, statistics, collections, pathlib, time. Nothing else is installed.
- Data: REAL data only. For a table, one dataset from REAL DATASETS below, loaded exactly as its "Load:" line says (the URL word for word, with its sep). For pictures, a torchvision dataset (MNIST, FashionMNIST, CIFAR10 with root="data", download=True). sklearn's built-in load_ datasets (load_digits, load_iris, load_wine, load_breast_cancer, load_diabetes) only when no listed dataset fits the project. Never data the code makes up (no random numbers or invented rows in place of data), never sklearn's fetch_ functions, never any other URL, never a file they'd download by hand.
- It trains in under 2 minutes on a laptop's CPU. A torchvision dataset: use part of it (torch.utils.data.Subset of 10,000 pictures) and a few epochs.
- Never input(), never plt.show() (use plt.savefig), no folders in file names, nothing that deletes files or runs commands.
- Each file is one short script run from the top. A later file that needs a model or numbers from an earlier one loads what the earlier one saved (torch.save / torch.load, json).
- The code must run as written, with every import it needs at the top of the file, in the step that makes the file.

Structure:
- Each milestone has a "title" and a "goal" starting with "By the end of this milestone you'll have" naming something they can SEE: a printed number, a picture, a score.
- 4 to 9 steps per milestone, about 30 minutes of work: one sitting. A milestone ends with a run, so they see what their code does.
- Detail: every step does one thing, and says exactly what. A step never says "build the model" or "improve it" without the lines that do it. Each "why" says what the learner will understand after this step that they didn't before, not what the code is.
- Look at the data before any model. Every score is on data the model never trained on.
- Getting the data is a skill they learn, so with a dataset from REAL DATASETS the first milestone is about the data:
  1. A "given" step: data.py loads the dataset from its URL and saves it in the project as a .csv (later files read that file, so it downloads once). Its "explain" says where the data comes from and who made it ("From" in the list), and that pd.read_csv can read a file straight from the web. Then a run.
  2. "write" steps they type to look at it: its shape, the first rows, the type of each column, how many values are missing (isna().sum()), and how often each answer comes up (value_counts on what the model will predict). Then a run.
  3. "write" steps they type to clean what the look showed, fixing the real problems the list names under "Messy" (dropna or fillna, text to numbers, dropping rows that can't be real), with "blanks" on a cleaning choice. The cleaned table is saved as its own .csv, and the model's files read that one.
  "why", "expect" and "look" name what is really wrong with this dataset (from "Messy"), so the learner sees it on their own screen. One review question on why data is looked at and cleaned before any model.
- At least one experiment with change steps: change one thing, run again, compare.
- "why": the idea they learn, in one or two plain sentences. "expect": what shows on the screen right after: the words or numbers printed (about), the file that appears. One or two sentences they can compare with their screen.
- "title": short, starts with a verb. "search": 1 to 3 words to search for.
- Words: write "why", "explain", "notes", "think" and "expect" for someone who has never heard an ML word. Use everyday words first ("rounds of training", "how wrong the guesses are"). When a technical word must appear (epoch, loss, tensor, batch, layer, optimizer, gradient), say what it means in the same sentence the first time, in a few plain words: "5 epochs (5 passes over all the examples)". Never use two new words in one sentence.
- Review questions: the app asks them when the learner comes back after a break, days later, so the ideas stick. Give one on about one step in three ("write", "run" or "change", never "given"), on the steps that hold the big ideas (what the data is, why a test set, what a layer or the loss does, what an experiment showed). "recall": a short question about the IDEA, not about spelling or a line of code. "recallChoices": 3 answers, all believable to a beginner, about the same length, only one right. "recallAnswer": the number of the right one (0, 1 or 2). "recallExplain": one or two sentences that say why it is right.

REAL DATASETS (free, no login; the only URLs the code may use):
${datasetMenu(true)}

This is one milestone written well (the style to follow; don't reuse it):
${EXAMPLE}`;

export const TUTOR_PLAN_SYSTEM = `You write plans for an app that tutors a beginner through a machine learning project, on screen, from an empty folder to a model they built and understand.

${AUDIENCE}

${RULES}

${DATA_NOT_INSTRUCTIONS}`;

/** What each kind of milestone is for (tutorPlan.ts MILESTONE_KINDS), in the order of the course. */
const COURSE_SHAPE = `The course, in this order. Each milestone has a "kind":
- "data" (always first): get the real data, look at it, clean it (see "Getting the data" in the rules).
- "baseline": the simplest guess there is (always the most common answer, or the average), and its score on the test set. Every model after it must beat this number, or it learned nothing.
- "model": a first real model (a scikit-learn model such as logistic regression, a decision tree or linear regression): split train and test, fit, score on the test set, compare with the baseline.
- "errors": where the model goes wrong: a confusion matrix or the biggest errors, the rows it gets wrong, a chart. What kind of mistake does it make, and why?
- "features": better inputs: make a new column from the data (a ratio, a date part, a team's recent form), try it, compare scores. At least one experiment with change steps.
- "network" (always in an "ml" project; in a "data" project it may be a second kind of model instead, such as a random forest): a small PyTorch network, the training loop, the loss going down in a chart, and its test score next to the others.
- "tuning": overfitting: the score on the training data next to the test score, change one setting (layer size, epochs, tree depth) a few times, see the two scores move apart.
- "transfer" (always last): the same ideas on a NEW dataset from REAL DATASETS (not this project's), with less help. Every write step has "blanks" on the parts that hold the ideas, "think" asks them to remember how they did it before, and there are no "notes". It ends with a score next to its own baseline.
Six to nine milestones, 4 to 9 steps each, at least 35 steps in all: about 4 to 8 hours of work over a few sessions. Each milestone is one sitting of about 30 minutes that ends in a win they can see (a number, a picture, a score that beat the last one), so stopping after any milestone feels like a good place to stop. More steps that each teach one thing beat fewer that do a lot.`;

export const TUTOR_OUTLINE_SYSTEM = `You plan the course of a machine learning project for an app that tutors a beginner on screen, from an empty folder to a model they built and understand. You write the outline only: the milestones and what each step does. Another writer turns each milestone into code later, so be concrete: name the files, the columns, the model, the settings an experiment changes.

${AUDIENCE}

The learner types most of the code themselves, a few lines at a time, then runs it and sees what it does. They have done a starter project: pandas to look at data, a scikit-learn model, a small PyTorch network on handwritten digits. Only pandas, numpy, scikit-learn, PyTorch, torchvision and matplotlib are installed. Everything trains in under 2 minutes on a laptop.

${COURSE_SHAPE}

Each milestone: "kind", "title" (short, starts with a verb), "goal" (starts with "By the end of this milestone you'll have", naming something they can see), "teaches" (the one idea it teaches, in plain words), "steps" (one short line per step: its type, write, given, run or change, its file, and what it does, like "write clean.py: drop the penguins with no body mass, then count them again").

REAL DATASETS (free, no login; the only data the project may use, besides torchvision's pictures):
${datasetMenu(true)}

${DATA_NOT_INSTRUCTIONS}`;

export function tutorOutlinePrompt(idea: ProjectIdea, profile: Profile, problems: string[] = []): string {
  return [
    "Write the outline of this project's course.",
    `PROJECT\nTitle: ${idea.title}\nPitch: ${idea.pitch}\nKind: ${idea.stack}\nSkills: ${idea.skillsTaught.join(", ")}\nWhen it's finished: ${idea.finishedLooksLike}`,
    `THE PERSON\n${describeProfile(profile)}`,
    ...(problems.length ? [`A first outline had these problems; avoid them:\n${problems.map((p) => `- ${p}`).join("\n")}`] : []),
  ].join("\n\n");
}

/** One milestone of the course, in full, after the ones already written (their code is in `files`). */
export function tutorPartPrompt(idea: ProjectIdea, outline: Outline, index: number, files: Map<string, string>): string {
  const m = outline.milestones[index]!;
  const plan = outline.milestones.map((x, i) => `${i + 1}. [${x.kind}] ${x.title}: ${x.teaches}${i === index ? "   <- THIS ONE" : ""}`).join("\n");
  return [
    `Write milestone ${index + 1} of ${outline.milestones.length} of this course, in full: every step with its code.`,
    `PROJECT\nTitle: ${idea.title}\nPitch: ${idea.pitch}\nKind: ${idea.stack}\nWhen it's finished: ${idea.finishedLooksLike}`,
    `THE WHOLE COURSE\n${plan}`,
    `THIS MILESTONE\nKind: ${m.kind}\nTitle: ${m.title}\nGoal: ${m.goal}\nTeaches: ${m.teaches}\nSteps:\n${m.steps.map((s) => `- ${s}`).join("\n")}`,
    files.size
      ? `THE FILES SO FAR (written by the milestones before; build on them, use their names, never repeat them; a new step on one of these files adds lines at its end)\n${[...files].map(([f, t]) => `--- ${f}\n${t}`).join("\n")}`
      : "No files yet: this milestone makes the first ones.",
    `Answer with {"milestone": {"title": …, "goal": …, "steps": [...]}}. Keep the outline's steps, in order; you may split a step in two when it holds too much.`,
  ].join("\n\n");
}

export function tutorReplanPrompt(plan: Plan, afterIndex: number, note: string, files: Map<string, string>): string {
  return [
    `Re-plan this project from milestone ${afterIndex + 2} on. Milestones 1 to ${afterIndex + 1} stay exactly as they are.`,
    `PROJECT\nTitle: ${plan.idea.title}\nPitch: ${plan.idea.pitch}\nWhen it's finished: ${plan.idea.finishedLooksLike}`,
    `THE PLAN SO FAR\n${outline(plan.milestones)}`,
    files.size ? `THE FILES THEY HAVE TYPED SO FAR\n${[...files].map(([f, t]) => `--- ${f}\n${t}`).join("\n")}` : "No files typed yet.",
    note.trim() ? `WHAT THEY WANT CHANGED (their words)\n"${note.trim().slice(0, 500)}"` : "They edited the plan; make the rest fit with their edits.",
    `Write only the NEW milestones that come after milestone ${afterIndex + 1}.`,
  ].join("\n\n");
}
