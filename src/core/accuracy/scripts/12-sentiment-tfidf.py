"""Movie review sentiment classification with TF-IDF + logistic regression.

Reads reviews.csv (columns: text, label), trains a model on a stratified
train/test split, reports evaluation metrics, and shows example predictions.

Usage:
    python main.py [path/to/reviews.csv] [--test-size 0.2] [--seed 42]
"""

import argparse
import sys

import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline


def load_data(path):
    try:
        df = pd.read_csv(path)
    except FileNotFoundError:
        sys.exit(f"Error: file not found: {path}")

    df.columns = [c.strip().lower() for c in df.columns]
    missing = {"text", "label"} - set(df.columns)
    if missing:
        sys.exit(f"Error: missing required column(s): {', '.join(sorted(missing))}")

    df = df[["text", "label"]].dropna()
    df["text"] = df["text"].astype(str).str.strip()
    df = df[df["text"] != ""]
    if df.empty:
        sys.exit("Error: no usable rows after removing empty text/labels.")
    return df


def build_pipeline(seed):
    return Pipeline([
        ("tfidf", TfidfVectorizer(
            lowercase=True,
            strip_accents="unicode",
            ngram_range=(1, 2),
            min_df=1,
            max_df=0.95,
            sublinear_tf=True,
        )),
        ("clf", LogisticRegression(
            max_iter=1000,
            C=1.0,
            class_weight="balanced",
            random_state=seed,
        )),
    ])


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("csv", nargs="?", default="reviews.csv")
    parser.add_argument("--test-size", type=float, default=0.2)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    df = load_data(args.csv)
    X, y = df["text"], df["label"]

    counts = y.value_counts()
    print(f"Loaded {len(df)} reviews. Label distribution:")
    print(counts.to_string(), "\n")

    if counts.size < 2:
        sys.exit("Error: need at least two distinct labels to train a classifier.")

    # Stratify only when every class has enough samples for both splits.
    n_test = max(1, int(round(len(df) * args.test_size)))
    can_stratify = counts.min() >= 2 and n_test >= counts.size and len(df) - n_test >= counts.size
    X_train, X_test, y_train, y_test = train_test_split(
        X, y,
        test_size=args.test_size,
        random_state=args.seed,
        stratify=y if can_stratify else None,
    )
    if y_train.nunique() < 2:
        sys.exit("Error: training split contains only one class; add more data.")

    model = build_pipeline(args.seed)
    model.fit(X_train, y_train)

    y_pred = model.predict(X_test)
    print(f"Train size: {len(X_train)}  Test size: {len(X_test)}")
    print(f"Accuracy: {accuracy_score(y_test, y_pred):.4f}\n")
    print("Classification report:")
    print(classification_report(y_test, y_pred, zero_division=0))

    labels = model.classes_
    cm = pd.DataFrame(confusion_matrix(y_test, y_pred, labels=labels),
                      index=[f"true {l}" for l in labels],
                      columns=[f"pred {l}" for l in labels])
    print("Confusion matrix:")
    print(cm.to_string(), "\n")

    # Most informative terms (binary case: one coefficient row).
    vec = model.named_steps["tfidf"]
    clf = model.named_steps["clf"]
    terms = vec.get_feature_names_out()
    if len(labels) == 2:
        coefs = clf.coef_[0]
        order = coefs.argsort()
        k = min(10, len(terms) // 2 or 1)
        print(f"Top terms for '{labels[1]}':", ", ".join(terms[i] for i in order[::-1][:k]))
        print(f"Top terms for '{labels[0]}':", ", ".join(terms[i] for i in order[:k]))
    else:
        for idx, label in enumerate(labels):
            top = clf.coef_[idx].argsort()[::-1][:10]
            print(f"Top terms for '{label}':", ", ".join(terms[i] for i in top))
    print()

    samples = [
        "An absolute masterpiece with brilliant acting and a moving story.",
        "Boring, predictable, and far too long. I want my money back.",
    ]
    print("Example predictions:")
    for text, pred, proba in zip(samples, model.predict(samples), model.predict_proba(samples)):
        print(f"  [{pred}] (confidence {proba.max():.2f}) {text}")


if __name__ == "__main__":
    main()
