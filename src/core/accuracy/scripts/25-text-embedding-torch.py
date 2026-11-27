"""Short-text classification with an nn.EmbeddingBag model in PyTorch.

Reads a CSV file (default: texts.csv) with columns `text` and `label`,
builds a vocabulary of unigrams (and optionally bigrams), trains an
EmbeddingBag + linear classifier, and reports validation accuracy.

Usage:
    python main.py [--csv texts.csv] [--epochs 20] [--embed-dim 64] ...
"""

import argparse
import csv
import random
import re
import sys
from collections import Counter

import torch
import torch.nn as nn
import torch.nn.functional as F

PAD_UNK = "<unk>"
TOKEN_RE = re.compile(r"[a-z0-9']+")


# --------------------------------------------------------------------------- #
# Data loading and preprocessing
# --------------------------------------------------------------------------- #
def load_csv(path):
    """Return a list of (text, label) pairs from a CSV with text,label columns."""
    try:
        f = open(path, newline="", encoding="utf-8")
    except FileNotFoundError:
        sys.exit(f"Error: file not found: {path}")

    with f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None:
            sys.exit(f"Error: {path} is empty.")
        # Match column names case-insensitively and ignore surrounding whitespace.
        cols = {name.strip().lower(): name for name in reader.fieldnames if name}
        if "text" not in cols or "label" not in cols:
            sys.exit(
                f"Error: {path} must have 'text' and 'label' columns "
                f"(found: {reader.fieldnames})."
            )
        text_col, label_col = cols["text"], cols["label"]

        rows = []
        for row in reader:
            text = (row.get(text_col) or "").strip()
            label = (row.get(label_col) or "").strip()
            if label == "":
                continue  # skip rows with no label
            rows.append((text, label))

    if not rows:
        sys.exit(f"Error: no labelled rows found in {path}.")
    return rows


def tokenize(text, use_bigrams):
    tokens = TOKEN_RE.findall(text.lower())
    if use_bigrams and len(tokens) > 1:
        tokens = tokens + [f"{a} {b}" for a, b in zip(tokens, tokens[1:])]
    return tokens


class Vocab:
    def __init__(self, token_lists, min_freq=1):
        counts = Counter(tok for toks in token_lists for tok in toks)
        self.itos = [PAD_UNK] + sorted(
            tok for tok, c in counts.items() if c >= min_freq
        )
        self.stoi = {tok: i for i, tok in enumerate(self.itos)}

    def __len__(self):
        return len(self.itos)

    def encode(self, tokens):
        ids = [self.stoi.get(tok, 0) for tok in tokens]
        return ids if ids else [0]  # never return an empty bag


def stratified_split(rows, val_frac, seed):
    """Split rows so each label is represented in train (and in val when possible)."""
    rng = random.Random(seed)
    by_label = {}
    for r in rows:
        by_label.setdefault(r[1], []).append(r)

    train, val = [], []
    for items in by_label.values():
        rng.shuffle(items)
        n_val = int(round(len(items) * val_frac))
        if len(items) < 2:
            n_val = 0  # keep singleton classes in training
        n_val = min(n_val, len(items) - 1)
        val.extend(items[:n_val])
        train.extend(items[n_val:])
    rng.shuffle(train)
    rng.shuffle(val)
    return train, val


def make_batches(encoded, batch_size, shuffle, rng=None):
    """Yield (flat_ids, offsets, labels) tensors suitable for nn.EmbeddingBag."""
    idx = list(range(len(encoded)))
    if shuffle:
        (rng or random).shuffle(idx)
    for start in range(0, len(idx), batch_size):
        chunk = [encoded[i] for i in idx[start:start + batch_size]]
        flat, offsets, labels = [], [], []
        for ids, y in chunk:
            offsets.append(len(flat))
            flat.extend(ids)
            labels.append(y)
        yield (
            torch.tensor(flat, dtype=torch.long),
            torch.tensor(offsets, dtype=torch.long),
            torch.tensor(labels, dtype=torch.long),
        )


# --------------------------------------------------------------------------- #
# Model
# --------------------------------------------------------------------------- #
class EmbeddingBagClassifier(nn.Module):
    def __init__(self, vocab_size, embed_dim, num_classes, dropout=0.2):
        super().__init__()
        self.embedding = nn.EmbeddingBag(vocab_size, embed_dim, mode="mean")
        self.dropout = nn.Dropout(dropout)
        self.fc = nn.Linear(embed_dim, num_classes)
        self.reset_parameters()

    def reset_parameters(self):
        nn.init.uniform_(self.embedding.weight, -0.5, 0.5)
        nn.init.xavier_uniform_(self.fc.weight)
        nn.init.zeros_(self.fc.bias)

    def forward(self, ids, offsets):
        x = self.embedding(ids, offsets)
        return self.fc(self.dropout(x))


# --------------------------------------------------------------------------- #
# Training / evaluation
# --------------------------------------------------------------------------- #
def run_epoch(model, data, batch_size, device, optimizer=None, rng=None):
    training = optimizer is not None
    model.train(training)
    total_loss, correct, count = 0.0, 0, 0
    with torch.set_grad_enabled(training):
        for ids, offsets, labels in make_batches(data, batch_size, training, rng):
            ids, offsets, labels = ids.to(device), offsets.to(device), labels.to(device)
            logits = model(ids, offsets)
            loss = F.cross_entropy(logits, labels)
            if training:
                optimizer.zero_grad()
                loss.backward()
                nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                optimizer.step()
            total_loss += loss.item() * labels.size(0)
            correct += (logits.argmax(1) == labels).sum().item()
            count += labels.size(0)
    if count == 0:
        return float("nan"), float("nan")
    return total_loss / count, correct / count


def predict(model, vocab, labels, texts, use_bigrams, device):
    model.eval()
    encoded = [(vocab.encode(tokenize(t, use_bigrams)), 0) for t in texts]
    ids, offsets, _ = next(make_batches(encoded, len(encoded), shuffle=False))
    with torch.no_grad():
        probs = F.softmax(model(ids.to(device), offsets.to(device)), dim=1)
    conf, pred = probs.max(1)
    return [(labels[p], c) for p, c in zip(pred.tolist(), conf.tolist())]


def parse_args():
    p = argparse.ArgumentParser(description="EmbeddingBag short-text classifier")
    p.add_argument("--csv", default="texts.csv", help="CSV with text,label columns")
    p.add_argument("--epochs", type=int, default=20)
    p.add_argument("--batch-size", type=int, default=32)
    p.add_argument("--embed-dim", type=int, default=64)
    p.add_argument("--lr", type=float, default=0.01)
    p.add_argument("--weight-decay", type=float, default=1e-5)
    p.add_argument("--dropout", type=float, default=0.2)
    p.add_argument("--val-frac", type=float, default=0.2)
    p.add_argument("--min-freq", type=int, default=1)
    p.add_argument("--no-bigrams", action="store_true", help="use unigrams only")
    p.add_argument("--seed", type=int, default=42)
    return p.parse_args()


def main():
    args = parse_args()
    if not 0.0 <= args.val_frac < 1.0:
        sys.exit("Error: --val-frac must be in [0, 1).")
    use_bigrams = not args.no_bigrams

    random.seed(args.seed)
    torch.manual_seed(args.seed)
    rng = random.Random(args.seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    rows = load_csv(args.csv)
    labels = sorted({label for _, label in rows})
    if len(labels) < 2:
        sys.exit(f"Error: need at least 2 distinct labels, found {labels}.")
    label_to_idx = {label: i for i, label in enumerate(labels)}

    train_rows, val_rows = stratified_split(rows, args.val_frac, args.seed)

    # Vocabulary is built from training data only to avoid leakage.
    train_tokens = [tokenize(t, use_bigrams) for t, _ in train_rows]
    vocab = Vocab(train_tokens, min_freq=args.min_freq)

    train_data = [(vocab.encode(toks), label_to_idx[y])
                  for toks, (_, y) in zip(train_tokens, train_rows)]
    val_data = [(vocab.encode(tokenize(t, use_bigrams)), label_to_idx[y])
                for t, y in val_rows]

    print(f"Loaded {len(rows)} rows | train {len(train_data)} | val {len(val_data)}")
    print(f"Classes ({len(labels)}): {labels}")
    print(f"Vocab size: {len(vocab)} | device: {device}")

    model = EmbeddingBagClassifier(len(vocab), args.embed_dim, len(labels),
                                   args.dropout).to(device)
    optimizer = torch.optim.Adam(model.parameters(), lr=args.lr,
                                 weight_decay=args.weight_decay)

    best_acc, best_state = -1.0, None
    for epoch in range(1, args.epochs + 1):
        tr_loss, tr_acc = run_epoch(model, train_data, args.batch_size, device,
                                    optimizer, rng)
        msg = f"Epoch {epoch:3d} | train loss {tr_loss:.4f} acc {tr_acc:.3f}"
        if val_data:
            va_loss, va_acc = run_epoch(model, val_data, args.batch_size, device)
            msg += f" | val loss {va_loss:.4f} acc {va_acc:.3f}"
            if va_acc > best_acc:
                best_acc = va_acc
                best_state = {k: v.detach().clone() for k, v in model.state_dict().items()}
        print(msg)

    if best_state is not None:
        model.load_state_dict(best_state)
        print(f"\nBest validation accuracy: {best_acc:.3f}")

        # Per-class accuracy on the validation set.
        preds = predict(model, vocab, labels, [t for t, _ in val_rows],
                        use_bigrams, device)
        per_class = {label: [0, 0] for label in labels}
        for (_, true), (pred, _) in zip(val_rows, preds):
            per_class[true][1] += 1
            per_class[true][0] += int(pred == true)
        print("Per-class validation accuracy:")
        for label, (c, n) in per_class.items():
            if n:
                print(f"  {label}: {c}/{n} = {c / n:.3f}")
    else:
        print("\nNo validation set (dataset too small or --val-frac 0); "
              "reporting training metrics only.")

    # Show a few example predictions.
    sample = (val_rows or train_rows)[:5]
    if sample:
        print("\nSample predictions:")
        for (text, true), (pred, conf) in zip(
                sample, predict(model, vocab, labels, [t for t, _ in sample],
                                use_bigrams, device)):
            short = text if len(text) <= 60 else text[:57] + "..."
            print(f"  [{pred} ({conf:.2f}) | true: {true}] {short}")


if __name__ == "__main__":
    main()
