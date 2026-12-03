"""Predict the next value of a sine wave with an LSTM in PyTorch.

The model sees a window of `SEQ_LEN` consecutive samples of sin(t) and
learns to predict the sample that comes right after the window.

Usage:
    python main.py
"""

import math

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
SEED = 42
SEQ_LEN = 50          # number of past samples the model sees
STEP = 0.1            # time step between samples
N_SAMPLES = 2000      # total length of the generated series
TRAIN_FRAC = 0.8      # first 80% of the series for training, rest for testing
NOISE_STD = 0.0       # set > 0 to add Gaussian noise to the training signal

HIDDEN_SIZE = 64
NUM_LAYERS = 2
BATCH_SIZE = 64
EPOCHS = 30
LR = 1e-3

ROLLOUT_STEPS = 100   # steps for the autoregressive (multi-step) demo


def set_seed(seed: int) -> None:
    np.random.seed(seed)
    torch.manual_seed(seed)


def get_device() -> torch.device:
    if torch.cuda.is_available():
        return torch.device("cuda")
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


# ---------------------------------------------------------------------------
# Data
# ---------------------------------------------------------------------------
def make_sine_series(n: int, step: float, noise_std: float = 0.0) -> np.ndarray:
    t = np.arange(n, dtype=np.float32) * step
    y = np.sin(t).astype(np.float32)
    if noise_std > 0:
        y += np.random.normal(0.0, noise_std, size=n).astype(np.float32)
    return y


def make_windows(series: np.ndarray, seq_len: int):
    """Turn a 1-D series into (input window, next value) pairs.

    Returns:
        X: (num_windows, seq_len, 1)
        y: (num_windows, 1)
    """
    xs, ys = [], []
    for i in range(len(series) - seq_len):
        xs.append(series[i : i + seq_len])
        ys.append(series[i + seq_len])
    X = np.stack(xs)[:, :, None]
    y = np.array(ys, dtype=np.float32)[:, None]
    return torch.from_numpy(X), torch.from_numpy(y)


# ---------------------------------------------------------------------------
# Model
# ---------------------------------------------------------------------------
class SineLSTM(nn.Module):
    def __init__(self, input_size: int = 1, hidden_size: int = 64, num_layers: int = 2):
        super().__init__()
        self.lstm = nn.LSTM(
            input_size=input_size,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
        )
        self.head = nn.Linear(hidden_size, 1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        # x: (batch, seq_len, 1)
        out, _ = self.lstm(x)
        last = out[:, -1, :]          # hidden state at the final time step
        return self.head(last)        # (batch, 1)


# ---------------------------------------------------------------------------
# Training / evaluation
# ---------------------------------------------------------------------------
def train_one_epoch(model, loader, loss_fn, optimizer, device) -> float:
    model.train()
    total, count = 0.0, 0
    for xb, yb in loader:
        xb, yb = xb.to(device), yb.to(device)
        optimizer.zero_grad()
        loss = loss_fn(model(xb), yb)
        loss.backward()
        nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
        optimizer.step()
        total += loss.item() * xb.size(0)
        count += xb.size(0)
    return total / count


@torch.no_grad()
def evaluate(model, loader, loss_fn, device) -> float:
    model.eval()
    total, count = 0.0, 0
    for xb, yb in loader:
        xb, yb = xb.to(device), yb.to(device)
        total += loss_fn(model(xb), yb).item() * xb.size(0)
        count += xb.size(0)
    return total / count


@torch.no_grad()
def predict_next(model, window: np.ndarray, device) -> float:
    """Predict the single next value after a 1-D window of samples."""
    model.eval()
    x = torch.tensor(window, dtype=torch.float32, device=device).view(1, -1, 1)
    return model(x).item()


@torch.no_grad()
def rollout(model, seed_window: np.ndarray, steps: int, device) -> np.ndarray:
    """Autoregressively predict `steps` values, feeding predictions back in."""
    model.eval()
    window = list(seed_window)
    preds = []
    for _ in range(steps):
        nxt = predict_next(model, np.array(window[-SEQ_LEN:], dtype=np.float32), device)
        preds.append(nxt)
        window.append(nxt)
    return np.array(preds, dtype=np.float32)


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main() -> None:
    set_seed(SEED)
    device = get_device()
    print(f"Using device: {device}")

    series = make_sine_series(N_SAMPLES, STEP, NOISE_STD)
    clean_series = make_sine_series(N_SAMPLES, STEP, 0.0)

    # Chronological split: the test set is a later, unseen stretch of the wave.
    split = int(len(series) * TRAIN_FRAC)
    train_series = series[:split]
    test_series = clean_series[split - SEQ_LEN :]  # overlap so first test window is complete

    X_train, y_train = make_windows(train_series, SEQ_LEN)
    X_test, y_test = make_windows(test_series, SEQ_LEN)
    print(f"Train windows: {len(X_train)}  |  Test windows: {len(X_test)}")

    train_loader = DataLoader(TensorDataset(X_train, y_train), batch_size=BATCH_SIZE, shuffle=True)
    test_loader = DataLoader(TensorDataset(X_test, y_test), batch_size=BATCH_SIZE, shuffle=False)

    model = SineLSTM(hidden_size=HIDDEN_SIZE, num_layers=NUM_LAYERS).to(device)
    loss_fn = nn.MSELoss()
    optimizer = torch.optim.Adam(model.parameters(), lr=LR)

    for epoch in range(1, EPOCHS + 1):
        train_loss = train_one_epoch(model, train_loader, loss_fn, optimizer, device)
        if epoch == 1 or epoch % 5 == 0 or epoch == EPOCHS:
            test_loss = evaluate(model, test_loader, loss_fn, device)
            print(f"Epoch {epoch:3d}/{EPOCHS}  train MSE: {train_loss:.6f}  test MSE: {test_loss:.6f}")

    # --- One-step-ahead predictions on a few test windows -------------------
    print("\nOne-step-ahead predictions (test set):")
    print(f"{'idx':>5} {'predicted':>12} {'actual':>12} {'abs error':>12}")
    for i in np.linspace(0, len(X_test) - 1, 8, dtype=int):
        pred = predict_next(model, X_test[i, :, 0].numpy(), device)
        actual = y_test[i, 0].item()
        print(f"{i:5d} {pred:12.6f} {actual:12.6f} {abs(pred - actual):12.6f}")

    # --- Predict the value right after the end of the known series ----------
    last_window = clean_series[-SEQ_LEN:]
    next_val = predict_next(model, last_window, device)
    true_next = math.sin(N_SAMPLES * STEP)
    print(f"\nNext value after the series: predicted {next_val:.6f}, true {true_next:.6f}")

    # --- Multi-step autoregressive forecast --------------------------------
    preds = rollout(model, last_window, ROLLOUT_STEPS, device)
    t_future = (np.arange(N_SAMPLES, N_SAMPLES + ROLLOUT_STEPS) * STEP).astype(np.float32)
    truth = np.sin(t_future)
    rollout_mse = float(np.mean((preds - truth) ** 2))
    print(f"Autoregressive {ROLLOUT_STEPS}-step forecast MSE: {rollout_mse:.6f}")
    print("First 10 forecast values vs truth:")
    for p, a in zip(preds[:10], truth[:10]):
        print(f"  {p:9.5f}  {a:9.5f}")


if __name__ == "__main__":
    main()
