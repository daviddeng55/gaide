#!/usr/bin/env python3
"""
Spam filter using a multinomial naive Bayes classifier, written from scratch
with only the Python standard library.

Input: spam.csv with columns "message" and "label".
Labels may be text ("spam"/"ham", "spam"/"not spam") or numeric (1/0).

Usage:
    python main.py                       # train, evaluate on a held-out split
    python main.py --csv path/to/file.csv
    python main.py "Win a FREE prize now!" "See you at lunch?"   # also classify these
    python main.py --interactive         # type messages to classify after training
"""

import argparse
import csv
import math
import random
import re
import sys
from collections import Counter, defaultdict

SPAM = "spam"
HAM = "ham"

SPAM_LABELS = {"spam", "1", "true", "yes", "junk"}
HAM_LABELS = {"ham", "0", "false", "no", "not spam", "notspam", "legit", "legitimate"}

TOKEN_RE = re.compile(r"[a-z0-9$£€]+(?:'[a-z]+)?")

STOPWORDS = {
    "a", "an", "the", "and", "or", "but", "if", "of", "at", "by", "for", "with",
    "to", "from", "in", "on", "is", "are", "was", "were", "be", "been", "it",
    "this", "that", "these", "those", "i", "me", "my", "we", "our", "you'll",
    "he", "she", "they", "them", "his", "her", "its", "as", "so", "do", "did",
}


# --------------------------------------------------------------------------- #
# Data loading
# --------------------------------------------------------------------------- #
def normalize_label(raw):
    value = str(raw).strip().lower()
    if value in SPAM_LABELS:
        return SPAM
    if value in HAM_LABELS:
        return HAM
    return None


def read_rows(path):
    """Read the CSV, trying UTF-8 first and falling back to Latin-1."""
    for encoding in ("utf-8-sig", "latin-1"):
        try:
            with open(path, newline="", encoding=encoding) as f:
                return list(csv.DictReader(f))
        except UnicodeDecodeError:
            continue
    raise RuntimeError(f"Could not decode {path}")


def load_dataset(path):
    try:
        rows = read_rows(path)
    except FileNotFoundError:
        sys.exit(f"Error: file not found: {path}")

    if not rows:
        sys.exit(f"Error: {path} contains no data rows.")

    # Match column names case-insensitively and ignore surrounding whitespace.
    columns = {name.strip().lower(): name for name in rows[0].keys() if name}
    if "message" not in columns or "label" not in columns:
        sys.exit(
            f"Error: expected columns 'message' and 'label', found: {list(rows[0].keys())}"
        )
    msg_col, label_col = columns["message"], columns["label"]

    messages, labels = [], []
    skipped = 0
    for row in rows:
        text = row.get(msg_col)
        label = normalize_label(row.get(label_col, ""))
        if text is None or not text.strip() or label is None:
            skipped += 1
            continue
        messages.append(text)
        labels.append(label)

    if skipped:
        print(f"Note: skipped {skipped} row(s) with empty message or unrecognized label.")
    if len(set(labels)) < 2:
        sys.exit("Error: the dataset must contain both spam and ham examples.")
    return messages, labels


# --------------------------------------------------------------------------- #
# Text processing
# --------------------------------------------------------------------------- #
def tokenize(text):
    text = text.lower()
    # Collapse common patterns into placeholder tokens; these are strong signals.
    text = re.sub(r"(https?://\S+|www\.\S+)", " urltoken ", text)
    text = re.sub(r"\S+@\S+\.\S+", " emailtoken ", text)
    text = re.sub(r"[$£€]\s?\d+(?:[.,]\d+)?", " moneytoken ", text)
    text = re.sub(r"\b\d{5,}\b", " longnumtoken ", text)
    tokens = [t for t in TOKEN_RE.findall(text) if t not in STOPWORDS and len(t) > 1]
    # Add bigrams for a bit of context ("free entry", "call now", ...).
    bigrams = [f"{a}_{b}" for a, b in zip(tokens, tokens[1:])]
    return tokens + bigrams


# --------------------------------------------------------------------------- #
# Model
# --------------------------------------------------------------------------- #
class NaiveBayesSpamFilter:
    """Multinomial naive Bayes with Laplace (additive) smoothing."""

    def __init__(self, alpha=1.0):
        self.alpha = alpha
        self.classes = []
        self.log_priors = {}
        self.word_counts = {}
        self.total_words = {}
        self.vocab = set()

    def fit(self, messages, labels):
        doc_counts = Counter(labels)
        self.classes = sorted(doc_counts)
        self.word_counts = {c: Counter() for c in self.classes}
        self.vocab = set()

        for text, label in zip(messages, labels):
            tokens = tokenize(text)
            self.word_counts[label].update(tokens)
            self.vocab.update(tokens)

        n_docs = len(labels)
        self.log_priors = {c: math.log(doc_counts[c] / n_docs) for c in self.classes}
        self.total_words = {c: sum(self.word_counts[c].values()) for c in self.classes}
        return self

    def _log_likelihood(self, token, cls):
        vocab_size = len(self.vocab)
        count = self.word_counts[cls].get(token, 0)
        return math.log((count + self.alpha) / (self.total_words[cls] + self.alpha * vocab_size))

    def log_scores(self, text):
        tokens = [t for t in tokenize(text) if t in self.vocab]  # ignore unseen words
        scores = {}
        for c in self.classes:
            scores[c] = self.log_priors[c] + sum(self._log_likelihood(t, c) for t in tokens)
        return scores

    def predict_proba(self, text):
        """Return P(spam | text) using the log-sum-exp trick for stability."""
        scores = self.log_scores(text)
        m = max(scores.values())
        exp = {c: math.exp(s - m) for c, s in scores.items()}
        total = sum(exp.values())
        return exp.get(SPAM, 0.0) / total

    def predict(self, text, threshold=0.5):
        return SPAM if self.predict_proba(text) >= threshold else HAM

    def top_spam_indicators(self, n=15, min_count=3):
        """Tokens with the largest log ratio P(token|spam) / P(token|ham)."""
        ratios = []
        for token in self.vocab:
            if self.word_counts[SPAM][token] + self.word_counts[HAM][token] < min_count:
                continue
            ratio = self._log_likelihood(token, SPAM) - self._log_likelihood(token, HAM)
            ratios.append((ratio, token))
        ratios.sort(reverse=True)
        return ratios[:n]


# --------------------------------------------------------------------------- #
# Evaluation helpers
# --------------------------------------------------------------------------- #
def stratified_split(messages, labels, test_size=0.2, seed=42):
    rng = random.Random(seed)
    by_class = defaultdict(list)
    for i, label in enumerate(labels):
        by_class[label].append(i)

    train_idx, test_idx = [], []
    for indices in by_class.values():
        rng.shuffle(indices)
        cut = max(1, int(round(len(indices) * test_size)))
        if cut >= len(indices):
            cut = len(indices) - 1
        test_idx.extend(indices[:cut])
        train_idx.extend(indices[cut:])

    rng.shuffle(train_idx)
    rng.shuffle(test_idx)
    pick = lambda idx: ([messages[i] for i in idx], [labels[i] for i in idx])
    return pick(train_idx), pick(test_idx)


def evaluate(model, messages, labels):
    tp = fp = tn = fn = 0
    for text, truth in zip(messages, labels):
        pred = model.predict(text)
        if pred == SPAM and truth == SPAM:
            tp += 1
        elif pred == SPAM and truth == HAM:
            fp += 1
        elif pred == HAM and truth == HAM:
            tn += 1
        else:
            fn += 1

    total = tp + fp + tn + fn
    accuracy = (tp + tn) / total if total else 0.0
    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0

    print("\n=== Evaluation on held-out test set ===")
    print(f"Test messages : {total}")
    print(f"Accuracy      : {accuracy:.4f}")
    print(f"Precision     : {precision:.4f}  (of messages flagged spam, how many were spam)")
    print(f"Recall        : {recall:.4f}  (of actual spam, how much was caught)")
    print(f"F1 score      : {f1:.4f}")
    print("\nConfusion matrix:")
    print(f"{'':>14}{'pred ham':>10}{'pred spam':>11}")
    print(f"{'actual ham':>14}{tn:>10}{fp:>11}")
    print(f"{'actual spam':>14}{fn:>10}{tp:>11}")


def classify_and_print(model, text):
    p = model.predict_proba(text)
    label = SPAM if p >= 0.5 else HAM
    print(f"[{label.upper():>4}] P(spam)={p:.4f}  {text!r}")


# --------------------------------------------------------------------------- #
# Main
# --------------------------------------------------------------------------- #
def main():
    parser = argparse.ArgumentParser(description="Naive Bayes spam filter")
    parser.add_argument("messages", nargs="*", help="Messages to classify after training")
    parser.add_argument("--csv", default="spam.csv", help="Path to CSV (default: spam.csv)")
    parser.add_argument("--test-size", type=float, default=0.2, help="Test fraction (default 0.2)")
    parser.add_argument("--alpha", type=float, default=1.0, help="Laplace smoothing (default 1.0)")
    parser.add_argument("--seed", type=int, default=42, help="Random seed for the split")
    parser.add_argument("--interactive", action="store_true", help="Classify typed messages")
    args = parser.parse_args()

    messages, labels = load_dataset(args.csv)
    counts = Counter(labels)
    print(f"Loaded {len(messages)} messages: {counts[SPAM]} spam, {counts[HAM]} ham.")

    (train_x, train_y), (test_x, test_y) = stratified_split(
        messages, labels, test_size=args.test_size, seed=args.seed
    )
    print(f"Training on {len(train_x)} messages, testing on {len(test_x)}.")

    model = NaiveBayesSpamFilter(alpha=args.alpha).fit(train_x, train_y)
    print(f"Vocabulary size: {len(model.vocab)} tokens (unigrams + bigrams).")
    evaluate(model, test_x, test_y)

    print("\nTop spam indicators:")
    for ratio, token in model.top_spam_indicators():
        print(f"  {token:<25} log-ratio {ratio:+.2f}")

    # Retrain on all data for the final model used to classify new messages.
    final_model = NaiveBayesSpamFilter(alpha=args.alpha).fit(messages, labels)

    if args.messages:
        print("\n=== Classifying provided messages ===")
        for text in args.messages:
            classify_and_print(final_model, text)

    if args.interactive:
        print("\nEnter a message to classify (empty line or Ctrl-D to quit):")
        while True:
            try:
                text = input("> ").strip()
            except (EOFError, KeyboardInterrupt):
                print()
                break
            if not text:
                break
            classify_and_print(final_model, text)


if __name__ == "__main__":
    main()
