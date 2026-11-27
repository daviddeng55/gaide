"""Train a PyTorch classifier on the sklearn breast cancer dataset
with a held-out validation set and early stopping.

Splits: 60% train / 20% validation / 20% test (stratified).
The scaler is fit on the training split only to avoid leakage.
Early stopping monitors validation loss and restores the best weights.
"""

import copy
import random

import numpy as np
import torch
import torch.nn as nn
from sklearn.datasets import load_breast_cancer
from sklearn.metrics import accuracy_score, classification_report, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from torch.utils.data import DataLoader, TensorDataset

SEED = 42
BATCH_SIZE = 32
LR = 1e-3
WEIGHT_DECAY = 1e-4
MAX_EPOCHS = 500
PATIENCE = 20
MIN_DELTA = 1e-4


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


class MLP(nn.Module):
    def __init__(self, in_features: int):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(in_features, 64),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(64, 32),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(32, 1),  # raw logit; sigmoid applied in loss / at inference
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x).squeeze(-1)


class EarlyStopping:
    """Stops training when validation loss hasn't improved for `patience` epochs."""

    def __init__(self, patience: int = 10, min_delta: float = 0.0):
        self.patience = patience
        self.min_delta = min_delta
        self.best_loss = float("inf")
        self.best_state = None
        self.best_epoch = -1
        self.counter = 0

    def step(self, val_loss: float, model: nn.Module, epoch: int) -> bool:
        """Returns True if training should stop."""
        if val_loss < self.best_loss - self.min_delta:
            self.best_loss = val_loss
            self.best_state = copy.deepcopy(model.state_dict())
            self.best_epoch = epoch
            self.counter = 0
        else:
            self.counter += 1
        return self.counter >= self.patience


def to_tensor_dataset(X: np.ndarray, y: np.ndarray) -> TensorDataset:
    return TensorDataset(
        torch.tensor(X, dtype=torch.float32),
        torch.tensor(y, dtype=torch.float32),
    )


def train_one_epoch(model, loader, criterion, optimizer, device) -> float:
    model.train()
    total_loss, n = 0.0, 0
    for xb, yb in loader:
        xb, yb = xb.to(device), yb.to(device)
        optimizer.zero_grad()
        loss = criterion(model(xb), yb)
        loss.backward()
        optimizer.step()
        total_loss += loss.item() * xb.size(0)
        n += xb.size(0)
    return total_loss / n


@torch.no_grad()
def evaluate(model, loader, criterion, device):
    model.eval()
    total_loss, n = 0.0, 0
    probs, labels = [], []
    for xb, yb in loader:
        xb, yb = xb.to(device), yb.to(device)
        logits = model(xb)
        total_loss += criterion(logits, yb).item() * xb.size(0)
        n += xb.size(0)
        probs.append(torch.sigmoid(logits).cpu())
        labels.append(yb.cpu())
    probs = torch.cat(probs).numpy()
    labels = torch.cat(labels).numpy().astype(int)
    preds = (probs >= 0.5).astype(int)
    return total_loss / n, accuracy_score(labels, preds), probs, preds, labels


def main() -> None:
    set_seed(SEED)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    # ----- Data -----
    data = load_breast_cancer()
    X, y = data.data, data.target  # target: 0 = malignant, 1 = benign

    X_trainval, X_test, y_trainval, y_test = train_test_split(
        X, y, test_size=0.20, stratify=y, random_state=SEED
    )
    X_train, X_val, y_train, y_val = train_test_split(
        X_trainval, y_trainval, test_size=0.25, stratify=y_trainval, random_state=SEED
    )  # 0.25 of 80% = 20% of total

    scaler = StandardScaler().fit(X_train)
    X_train = scaler.transform(X_train)
    X_val = scaler.transform(X_val)
    X_test = scaler.transform(X_test)

    g = torch.Generator().manual_seed(SEED)
    train_loader = DataLoader(
        to_tensor_dataset(X_train, y_train), batch_size=BATCH_SIZE, shuffle=True, generator=g
    )
    val_loader = DataLoader(to_tensor_dataset(X_val, y_val), batch_size=256)
    test_loader = DataLoader(to_tensor_dataset(X_test, y_test), batch_size=256)

    print(f"Train: {len(y_train)}  Val: {len(y_val)}  Test: {len(y_test)}  Device: {device}")

    # ----- Model -----
    model = MLP(X_train.shape[1]).to(device)
    criterion = nn.BCEWithLogitsLoss()
    optimizer = torch.optim.Adam(model.parameters(), lr=LR, weight_decay=WEIGHT_DECAY)
    stopper = EarlyStopping(patience=PATIENCE, min_delta=MIN_DELTA)

    # ----- Training loop -----
    for epoch in range(1, MAX_EPOCHS + 1):
        train_loss = train_one_epoch(model, train_loader, criterion, optimizer, device)
        val_loss, val_acc, *_ = evaluate(model, val_loader, criterion, device)

        if epoch == 1 or epoch % 10 == 0:
            print(
                f"Epoch {epoch:3d} | train_loss {train_loss:.4f} | "
                f"val_loss {val_loss:.4f} | val_acc {val_acc:.4f}"
            )

        if stopper.step(val_loss, model, epoch):
            print(
                f"Early stopping at epoch {epoch} "
                f"(no improvement for {PATIENCE} epochs)."
            )
            break
    else:
        print(f"Reached max epochs ({MAX_EPOCHS}) without triggering early stopping.")

    # ----- Restore best weights -----
    if stopper.best_state is not None:
        model.load_state_dict(stopper.best_state)
    print(f"Best epoch: {stopper.best_epoch}  best val_loss: {stopper.best_loss:.4f}")

    # ----- Final evaluation -----
    val_loss, val_acc, *_ = evaluate(model, val_loader, criterion, device)
    test_loss, test_acc, test_probs, test_preds, test_labels = evaluate(
        model, test_loader, criterion, device
    )
    print(f"\nValidation  | loss {val_loss:.4f} | acc {val_acc:.4f}")
    print(f"Test        | loss {test_loss:.4f} | acc {test_acc:.4f} | "
          f"ROC-AUC {roc_auc_score(test_labels, test_probs):.4f}")
    print("\nTest classification report:")
    print(classification_report(test_labels, test_preds, target_names=data.target_names))


if __name__ == "__main__":
    main()
