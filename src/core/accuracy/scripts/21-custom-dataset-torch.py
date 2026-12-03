"""
Train a feed-forward regression network on a CSV file with PyTorch.

Expected input: data.csv with a header row, one or more feature columns and a
target column. By default the target is the column named "target"; if there is
no such column, the last column is used. Override with --target.

Usage:
    python main.py                       # uses data.csv, auto-detects target
    python main.py --csv other.csv --target price --epochs 300
"""

import argparse
import copy
import math

import numpy as np
import pandas as pd
import torch
from torch import nn
from torch.utils.data import DataLoader, Dataset


# --------------------------------------------------------------------------- #
# Data
# --------------------------------------------------------------------------- #
def load_frame(csv_path, target=None):
    """Read the CSV and split it into a feature DataFrame and a target Series."""
    df = pd.read_csv(csv_path)
    if df.shape[1] < 2:
        raise ValueError(f"{csv_path} needs at least one feature column and one target column.")

    if target is None:
        target = "target" if "target" in df.columns else df.columns[-1]
    if target not in df.columns:
        raise ValueError(f"Target column '{target}' not found. Columns: {list(df.columns)}")

    y = pd.to_numeric(df[target], errors="coerce")
    X = df.drop(columns=[target])

    # Drop rows whose target is missing / non-numeric.
    keep = y.notna()
    if not keep.all():
        print(f"Dropping {int((~keep).sum())} rows with missing or non-numeric target.")
    X, y = X[keep].reset_index(drop=True), y[keep].reset_index(drop=True)

    # One-hot encode non-numeric feature columns; keep numeric ones as-is.
    X = pd.get_dummies(X, dummy_na=False, dtype=float)
    X = X.apply(pd.to_numeric, errors="coerce").astype(float)
    return X, y.astype(float), target


class CSVRegressionDataset(Dataset):
    """
    PyTorch Dataset over tabular regression data.

    Features and target are standardized with statistics that are supplied by
    the caller (computed on the training split only, to avoid leakage).
    Missing feature values are filled with the training-set mean, i.e. 0 after
    standardization.
    """

    def __init__(self, X, y, x_mean, x_std, y_mean, y_std):
        X = np.asarray(X, dtype=np.float32)
        y = np.asarray(y, dtype=np.float32).reshape(-1, 1)

        X = (X - x_mean) / x_std
        X = np.nan_to_num(X, nan=0.0)
        y = (y - y_mean) / y_std

        self.X = torch.from_numpy(X.astype(np.float32))
        self.y = torch.from_numpy(y.astype(np.float32))

    def __len__(self):
        return len(self.X)

    def __getitem__(self, idx):
        return self.X[idx], self.y[idx]


def make_datasets(csv_path, target, val_frac, seed):
    X_df, y_s, target = load_frame(csv_path, target)
    n = len(X_df)
    if n < 2:
        raise ValueError("Need at least 2 rows of data.")

    rng = np.random.default_rng(seed)
    perm = rng.permutation(n)
    n_val = max(1, int(round(n * val_frac))) if n >= 5 else 0
    val_idx, train_idx = perm[:n_val], perm[n_val:]

    X = X_df.to_numpy(dtype=np.float64)
    y = y_s.to_numpy(dtype=np.float64)

    # Statistics from the training split only.
    x_mean = np.nanmean(X[train_idx], axis=0)
    x_mean = np.nan_to_num(x_mean, nan=0.0)
    x_std = np.nanstd(X[train_idx], axis=0)
    x_std = np.where(np.isnan(x_std) | (x_std < 1e-8), 1.0, x_std)
    y_mean = float(y[train_idx].mean())
    y_std = float(y[train_idx].std())
    y_std = y_std if y_std > 1e-8 else 1.0

    stats = dict(x_mean=x_mean, x_std=x_std, y_mean=y_mean, y_std=y_std)
    train_ds = CSVRegressionDataset(X[train_idx], y[train_idx], **stats)
    val_ds = CSVRegressionDataset(X[val_idx], y[val_idx], **stats) if n_val else None
    return train_ds, val_ds, stats, list(X_df.columns), target


# --------------------------------------------------------------------------- #
# Model
# --------------------------------------------------------------------------- #
class RegressionNet(nn.Module):
    def __init__(self, in_features, hidden=(128, 64), dropout=0.1):
        super().__init__()
        layers, prev = [], in_features
        for h in hidden:
            layers += [nn.Linear(prev, h), nn.ReLU(), nn.Dropout(dropout)]
            prev = h
        layers.append(nn.Linear(prev, 1))
        self.net = nn.Sequential(*layers)

    def forward(self, x):
        return self.net(x)


# --------------------------------------------------------------------------- #
# Training / evaluation
# --------------------------------------------------------------------------- #
def run_epoch(model, loader, loss_fn, device, optimizer=None):
    training = optimizer is not None
    model.train(training)
    total, count = 0.0, 0
    with torch.set_grad_enabled(training):
        for xb, yb in loader:
            xb, yb = xb.to(device), yb.to(device)
            pred = model(xb)
            loss = loss_fn(pred, yb)
            if training:
                optimizer.zero_grad()
                loss.backward()
                optimizer.step()
            total += loss.item() * len(xb)
            count += len(xb)
    return total / max(count, 1)


@torch.no_grad()
def evaluate_original_scale(model, ds, stats, device):
    """Return (MSE, RMSE, MAE, R^2) in the target's original units."""
    model.eval()
    pred = model(ds.X.to(device)).cpu().numpy().ravel()
    true = ds.y.numpy().ravel()
    pred = pred * stats["y_std"] + stats["y_mean"]
    true = true * stats["y_std"] + stats["y_mean"]
    err = pred - true
    mse = float(np.mean(err ** 2))
    mae = float(np.mean(np.abs(err)))
    ss_tot = float(np.sum((true - true.mean()) ** 2))
    r2 = 1.0 - float(np.sum(err ** 2)) / ss_tot if ss_tot > 0 else float("nan")
    return mse, math.sqrt(mse), mae, r2


def main():
    p = argparse.ArgumentParser(description="Train a regression net on a CSV file.")
    p.add_argument("--csv", default="data.csv")
    p.add_argument("--target", default=None, help="target column (default: 'target' or last column)")
    p.add_argument("--epochs", type=int, default=200)
    p.add_argument("--batch-size", type=int, default=64)
    p.add_argument("--lr", type=float, default=1e-3)
    p.add_argument("--weight-decay", type=float, default=1e-4)
    p.add_argument("--val-frac", type=float, default=0.2)
    p.add_argument("--patience", type=int, default=20, help="early-stopping patience (epochs)")
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--out", default="model.pt", help="where to save the trained model")
    args = p.parse_args()

    torch.manual_seed(args.seed)
    np.random.seed(args.seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    train_ds, val_ds, stats, feature_names, target = make_datasets(
        args.csv, args.target, args.val_frac, args.seed
    )
    print(f"Target: '{target}' | features: {len(feature_names)} | "
          f"train: {len(train_ds)} | val: {len(val_ds) if val_ds else 0} | device: {device}")

    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=args.batch_size) if val_ds else None

    model = RegressionNet(len(feature_names)).to(device)
    loss_fn = nn.MSELoss()
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=args.weight_decay)
    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(optimizer, factor=0.5, patience=args.patience // 4 or 1)

    best_loss, best_state, bad_epochs = float("inf"), copy.deepcopy(model.state_dict()), 0
    for epoch in range(1, args.epochs + 1):
        train_loss = run_epoch(model, train_loader, loss_fn, device, optimizer)
        val_loss = run_epoch(model, val_loader, loss_fn, device) if val_loader else train_loss
        scheduler.step(val_loss)

        if val_loss < best_loss - 1e-6:
            best_loss, best_state, bad_epochs = val_loss, copy.deepcopy(model.state_dict()), 0
        else:
            bad_epochs += 1

        if epoch == 1 or epoch % 10 == 0:
            print(f"epoch {epoch:4d} | train MSE (std) {train_loss:.4f} | val MSE (std) {val_loss:.4f}")
        if bad_epochs >= args.patience:
            print(f"Early stopping at epoch {epoch}.")
            break

    model.load_state_dict(best_state)

    for name, ds in (("train", train_ds), ("val", val_ds)):
        if ds is None or len(ds) == 0:
            continue
        mse, rmse, mae, r2 = evaluate_original_scale(model, ds, stats, device)
        print(f"{name:5s} | MSE {mse:.4f} | RMSE {rmse:.4f} | MAE {mae:.4f} | R^2 {r2:.4f}")

    torch.save(
        {
            "model_state": model.state_dict(),
            "feature_names": feature_names,
            "target": target,
            "x_mean": stats["x_mean"].tolist(),
            "x_std": stats["x_std"].tolist(),
            "y_mean": stats["y_mean"],
            "y_std": stats["y_std"],
        },
        args.out,
    )
    print(f"Saved model to {args.out}")


if __name__ == "__main__":
    main()
