"""Linear regression trained with batch gradient descent (NumPy only),
with a plot of the training loss (MSE) per iteration.

NumPy does all of the math. Matplotlib is used only to draw the loss curve.
"""

import numpy as np
import matplotlib.pyplot as plt


def make_data(n_samples=200, n_features=3, noise=0.5, seed=0):
    """Generate synthetic data: y = X @ w_true + b_true + noise."""
    rng = np.random.default_rng(seed)
    X = rng.normal(size=(n_samples, n_features))
    w_true = rng.uniform(-3, 3, size=n_features)
    b_true = rng.uniform(-2, 2)
    y = X @ w_true + b_true + noise * rng.normal(size=n_samples)
    return X, y, w_true, b_true


def standardize(X):
    """Scale features to zero mean / unit variance so gradient descent converges well."""
    mean = X.mean(axis=0)
    std = X.std(axis=0)
    std[std == 0] = 1.0
    return (X - mean) / std, mean, std


class LinearRegressionGD:
    def __init__(self, lr=0.05, n_iters=500, tol=1e-10):
        self.lr = lr
        self.n_iters = n_iters
        self.tol = tol
        self.w = None
        self.b = 0.0
        self.losses = []

    @staticmethod
    def mse(y_true, y_pred):
        return np.mean((y_pred - y_true) ** 2)

    def predict(self, X):
        return X @ self.w + self.b

    def fit(self, X, y):
        n_samples, n_features = X.shape
        self.w = np.zeros(n_features)
        self.b = 0.0
        self.losses = []

        for _ in range(self.n_iters):
            y_pred = self.predict(X)
            error = y_pred - y
            self.losses.append(self.mse(y, y_pred))

            # Gradients of MSE = (1/n) * sum((Xw + b - y)^2)
            grad_w = (2.0 / n_samples) * (X.T @ error)
            grad_b = (2.0 / n_samples) * np.sum(error)

            self.w -= self.lr * grad_w
            self.b -= self.lr * grad_b

            # Stop early once the loss stops improving meaningfully.
            if len(self.losses) > 1 and abs(self.losses[-2] - self.losses[-1]) < self.tol:
                break

        return self


def plot_loss(losses):
    fig, ax = plt.subplots(figsize=(8, 4.5))
    ax.plot(np.arange(1, len(losses) + 1), losses, color="#2F6FDB", linewidth=2)

    ax.set_title("Training loss (MSE) per gradient descent iteration", loc="left")
    ax.set_xlabel("Iteration")
    ax.set_ylabel("Mean squared error")
    ax.set_yscale("log")

    # Recessive grid and axes so the curve carries the attention.
    ax.grid(True, which="major", color="#E3E5E8", linewidth=0.8)
    ax.set_axisbelow(True)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color("#B8BCC2")
    ax.tick_params(colors="#5A5F66")

    # Label only the final value rather than every point.
    ax.annotate(
        f"final: {losses[-1]:.4f}",
        xy=(len(losses), losses[-1]),
        xytext=(-10, 12),
        textcoords="offset points",
        ha="right",
        color="#2B2F33",
    )

    fig.tight_layout()
    plt.show()


def main():
    X, y, w_true, b_true = make_data()
    X_scaled, mean, std = standardize(X)

    model = LinearRegressionGD(lr=0.05, n_iters=1000).fit(X_scaled, y)

    # Convert learned parameters back to the original feature scale.
    w_orig = model.w / std
    b_orig = model.b - np.sum(model.w * mean / std)

    y_pred = model.predict(X_scaled)
    ss_res = np.sum((y - y_pred) ** 2)
    ss_tot = np.sum((y - y.mean()) ** 2)
    r2 = 1 - ss_res / ss_tot

    np.set_printoptions(precision=4, suppress=True)
    print(f"Iterations run : {len(model.losses)}")
    print(f"True weights   : {w_true}   bias: {b_true:.4f}")
    print(f"Learned weights: {w_orig}   bias: {b_orig:.4f}")
    print(f"Final MSE      : {model.losses[-1]:.4f}")
    print(f"R^2            : {r2:.4f}")

    plot_loss(model.losses)


if __name__ == "__main__":
    main()
