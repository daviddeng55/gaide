// Your skills: what a learner can do now, found in plain code from the steps they finished (their code and its
// titles), across every project. Each skill names where it was first learned, so they can go back to it.
import type { Plan } from "../shared/plan.ts";

export type SkillId =
  | "load"
  | "look"
  | "clean"
  | "chart"
  | "split"
  | "baseline"
  | "model"
  | "score"
  | "errors"
  | "scale"
  | "network"
  | "loop"
  | "filters"
  | "text"
  | "groups"
  | "time"
  | "alike"
  | "write"
  | "tune"
  | "transfer";

/** In the order a learner meets them. `re`: in a done step's code; `title`: in its title (for what code can't show). */
export const ML_SKILLS: { id: SkillId; label: string; means: string; re?: RegExp; title?: RegExp }[] = [
  { id: "load", label: "Load real data", means: "Download real data and read it in: a table with pandas, or pictures with torchvision.", re: /\bpd\.read_csv\s*\(|\bdatasets\.[A-Z]\w*\s*\(/ },
  { id: "look", label: "Look at data", means: "See its rows, columns and missing values before you trust it.", re: /\.(?:head|info|describe|value_counts|isna|isnull)\s*\(/ },
  { id: "clean", label: "Clean data", means: "Drop or fill missing values, and turn words into numbers.", re: /\.(?:dropna|fillna|get_dummies|map|astype)\s*\(|\bpd\.get_dummies\s*\(/ },
  { id: "chart", label: "Draw a chart", means: "Show data or results as a picture with matplotlib.", re: /\b(?:plt|ax)\.(?:savefig|plot|scatter|hist|bar|imshow)\s*\(/ },
  { id: "split", label: "Keep data back for the test", means: "Score a model on data it never saw, the only honest score.", re: /\btrain_test_split\s*\(|\.sample\s*\(\s*frac\b|\btrain\s*=\s*False\b/ },
  { id: "baseline", label: "Make a baseline", means: "The simplest guess to beat, so a score means something.", re: /\bDummy(?:Classifier|Regressor)\b/, title: /\b(?:baseline|guess the (?:average|most common))\b/i },
  { id: "model", label: "Train a model", means: "Fit a model from scikit-learn to the training data.", re: /\b(?:LinearRegression|LogisticRegression|RandomForest\w*|DecisionTree\w*|KNeighbors\w*|GradientBoosting\w*)\s*\(/ },
  { id: "score", label: "Score a model", means: "Put one number on how good it is: accuracy or average error.", re: /\b(?:accuracy_score|mean_absolute_error|mean_squared_error|f1_score|r2_score)\s*\(|\.score\s*\(|\.abs\(\)\.mean\(\)/ },
  { id: "errors", label: "Read a model's mistakes", means: "See which cases it gets wrong, and why.", re: /\bconfusion_matrix\s*\(/, title: /\b(?:mistakes?|wrong|worst|errors? by)\b/i },
  { id: "scale", label: "Scale the inputs", means: "Put every input on the same scale, so none drowns out the rest.", re: /\bStandardScaler\s*\(|\.std\s*\(\)/ },
  { id: "network", label: "Build a neural network", means: "Stack layers in PyTorch: nn.Linear and ReLU.", re: /\bnn\.(?:Sequential|Module)\b/ },
  { id: "loop", label: "Write a training loop", means: "Forward, loss, backward, step: the loop that trains every network.", re: /\.backward\s*\(\s*\)/ },
  { id: "filters", label: "Use filters on pictures", means: "A convolution network that finds edges and shapes by itself.", re: /\bnn\.Conv2d\s*\(/ },
  { id: "text", label: "Turn text into numbers", means: "Count the words (or pieces of words) in each message, so a model can read text.", re: /\b(?:CountVectorizer|TfidfVectorizer)\s*\(/ },
  { id: "groups", label: "Find groups with no labels", means: "Let k-means sort the data into groups by itself, then name what it found.", re: /\bKMeans\s*\(/ },
  { id: "time", label: "Work with time", means: "Real dates, yesterday and tomorrow with shift, and a split by date: no peeking at the future.", re: /\.shift\s*\(\s*-?1\s*\)|\bpd\.to_datetime\s*\(/ },
  { id: "alike", label: "Recommend the most alike", means: "Measure how alike two things are, and find the nearest ones: how recommenders work.", re: /\b(?:cosine_similarity|NearestNeighbors)\s*\(/ },
  { id: "write", label: "Write with a model", means: "Predict the next character again and again, and pick each one with the model's chances: how text generators work.", re: /\btorch\.multinomial\s*\(/ },
  { id: "tune", label: "Tune a model", means: "Change one setting, run again, and compare: the experiment loop.", title: /\b(?:learning rate|epochs?|depth|bigger|smaller|tiny|more pictures|early stop\w*|stop near)\b/i },
  { id: "transfer", label: "Use it on new data", means: "Do it again on data you have never seen, with less help.", title: /\b(?:wine|penguins?|new data|digits?)\b/i },
];

export type SkillPlace = { projectId: string; project: string; step: string; at: string };
/** `first`: where it was first done (null: not yet). `times`: how many done steps practised it. */
export type SkillView = { id: SkillId; label: string; means: string; first: SkillPlace | null; times: number };

/** A done step's code: what the learner wrote (the full answer of a step with blanks, else what was shown). */
const codeOf = (s: Plan["milestones"][number]["steps"][number]) => [s.solution, s.copyText].filter(Boolean).join("\n");

/**
 * Every skill, with where it was first done and how often since, from the done steps of every project (setup steps
 * don't count). The transfer skill counts only in a project's last part, where the new data is.
 */
export function skillsFrom(plans: Plan[]): SkillView[] {
  type Hit = SkillPlace & { t: number };
  const hits = new Map<SkillId, Hit[]>();
  for (const p of plans) {
    const build = p.milestones.filter((m) => m.kind === "build");
    build.forEach((m, mi) => {
      for (const s of m.steps) {
        if (s.status !== "done") continue;
        const code = codeOf(s);
        for (const k of ML_SKILLS) {
          if (k.id === "transfer" && mi !== build.length - 1) continue;
          // The last part of a course is "Do it again on new data: …" (or "Transfer …"): every step in it counts.
          const again = k.id === "transfer" && /\b(?:do it again|transfer)\b/i.test(m.title);
          if (!(again || k.re?.test(code) || k.title?.test(s.title))) continue;
          const at = s.completedAt ?? "";
          const list = hits.get(k.id) ?? [];
          list.push({ projectId: p.id, project: p.idea.title, step: s.title, at, t: Date.parse(at) || 0 });
          hits.set(k.id, list);
        }
      }
    });
  }
  return ML_SKILLS.map((k) => {
    const list = (hits.get(k.id) ?? []).sort((a, b) => a.t - b.t);
    const f = list[0];
    return { id: k.id, label: k.label, means: k.means, first: f ? { projectId: f.projectId, project: f.project, step: f.step, at: f.at } : null, times: list.length };
  });
}
