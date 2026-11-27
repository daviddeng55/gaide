// Plants one known bug in a copy of some accuracy programs (src/core/accuracy/scripts): NN-name.bug-<kind>.py.
// Each edit must match exactly once, so a remade program that no longer fits stops here. Run after make.ts:
// node scripts/accuracy/plant.ts
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = join(import.meta.dirname, "../../src/core/accuracy/scripts");

type Plant = { from: string; bug: string; edits: [string, string][] };

const PLANTS: Plant[] = [
  {
    from: "22-early-stopping-torch",
    bug: "scale-before-split",
    edits: [
      ["    X_trainval, X_test,", "    X = StandardScaler().fit_transform(X)\n    X_trainval, X_test,"],
      ["    scaler = StandardScaler().fit(X_train)\n    X_train = scaler.transform(X_train)\n    X_val = scaler.transform(X_val)\n    X_test = scaler.transform(X_test)\n", ""],
    ],
  },
  { from: "04-wine-random-forest", bug: "train-on-test", edits: [["model.fit(X_train, y_train)", "model.fit(X_test, y_test)"]] },
  {
    from: "07-diabetes-linear",
    bug: "score-on-train",
    edits: [
      ["model.predict(X_test)", "model.predict(X_train)"],
      ["r2_score(y_test, y_pred)", "r2_score(y_train, y_pred)"],
      ["mean_squared_error(y_test, y_pred)", "mean_squared_error(y_train, y_pred)"],
      ["mean_absolute_error(y_test, y_pred)", "mean_absolute_error(y_train, y_pred)"],
    ],
  },
  { from: "08-mnist-mlp-torch", bug: "no-eval", edits: [["@torch.no_grad()\ndef evaluate", "def evaluate"], ["    model.eval()\n", ""]] },
  { from: "09-mnist-cnn-torch", bug: "no-seed", edits: [["    torch.manual_seed(args.seed)\n", ""]] },
  { from: "14-xor-torch", bug: "no-optimizer-step", edits: [["        optimizer.step()\n", ""]] },
  { from: "19-autoencoder-mnist", bug: "no-zero-grad", edits: [["        optimizer.zero_grad()\n", ""]] },
  {
    from: "06-titanic-csv",
    bug: "fill-before-split",
    edits: [["    X, y = df[FEATURES], df[TARGET]", '    df["Age"] = df["Age"].fillna(df["Age"].median())\n    X, y = df[FEATURES], df[TARGET]']],
  },
  { from: "28-cifar-cnn-augment", bug: "score-on-train", edits: [["evaluate(model, test_loader, device)\n        print", "evaluate(model, train_loader, device)\n        print"]] },
  { from: "29-xgboost-regression", bug: "target-leak", edits: [['LEAKY_OR_ID = {"casual", "registered", "instant"}', 'LEAKY_OR_ID = {"instant"}']] },
  { from: "05-digits-knn", bug: "select-on-test", edits: [["cross_val_score(model, X_train, y_train", "cross_val_score(model, X_test, y_test"]] },
  { from: "17-gradient-boosting-tabular", bug: "target-leak", edits: [["clean_features(df.drop(columns=[TARGET]))", "clean_features(df)"]] },
  { from: "30-mnist-notebook-style", bug: "train-on-test", edits: [["enumerate(train_loader, 1)", "enumerate(test_loader, 1)"]] },
];

for (const p of PLANTS) {
  let text = readFileSync(join(DIR, `${p.from}.py`), "utf8");
  for (const [a, b] of p.edits) {
    const n = text.split(a).length - 1;
    if (n !== 1) throw new Error(`${p.from}: "${a.trim()}" is found ${n} times, not once`);
    text = text.replace(a, b);
  }
  writeFileSync(join(DIR, `${p.from}.bug-${p.bug}.py`), text);
  console.log(`ok   ${p.from}.bug-${p.bug}`);
}
