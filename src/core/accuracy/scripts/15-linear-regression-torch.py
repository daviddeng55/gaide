"""Linear regression from scratch in PyTorch using batch gradient descent.

Fits y = w * x + b to synthetic data generated from y = 3x + 2 + noise.
No nn.Module, no torch.optim, no autograd: gradients are derived by hand.
"""

import torch


def make_data(n_samples=200, true_w=3.0, true_b=2.0, noise_std=0.5, seed=0):
    """Generate made-up data y = true_w * x + true_b + Gaussian noise."""
    gen = torch.Generator().manual_seed(seed)
    x = torch.rand(n_samples, generator=gen) * 10.0 - 5.0  # x in [-5, 5)
    noise = torch.randn(n_samples, generator=gen) * noise_std
    y = true_w * x + true_b + noise
    return x, y


def predict(x, w, b):
    return w * x + b


def mse_loss(y_pred, y):
    return torch.mean((y_pred - y) ** 2)


def gradients(x, y, w, b):
    """Analytic gradients of the MSE loss with respect to w and b.

    L = (1/n) * sum((w*x + b - y)^2)
    dL/dw = (2/n) * sum((w*x + b - y) * x)
    dL/db = (2/n) * sum(w*x + b - y)
    """
    error = predict(x, w, b) - y
    grad_w = 2.0 * torch.mean(error * x)
    grad_b = 2.0 * torch.mean(error)
    return grad_w, grad_b


def train(x, y, lr=0.01, epochs=1000, log_every=100):
    w = torch.tensor(0.0)
    b = torch.tensor(0.0)

    for epoch in range(1, epochs + 1):
        grad_w, grad_b = gradients(x, y, w, b)
        w = w - lr * grad_w
        b = b - lr * grad_b

        if epoch % log_every == 0 or epoch == 1:
            loss = mse_loss(predict(x, w, b), y)
            print(
                f"epoch {epoch:5d} | loss {loss.item():.6f} | "
                f"w {w.item():.4f} | b {b.item():.4f}"
            )

    return w, b


def closed_form(x, y):
    """Ordinary least-squares solution, used only as a reference."""
    X = torch.stack([x, torch.ones_like(x)], dim=1)
    solution = torch.linalg.lstsq(X, y.unsqueeze(1)).solution.squeeze(1)
    return solution[0], solution[1]


def main():
    true_w, true_b = 3.0, 2.0
    x, y = make_data(true_w=true_w, true_b=true_b)

    w, b = train(x, y, lr=0.01, epochs=1000, log_every=100)

    ls_w, ls_b = closed_form(x, y)
    final_loss = mse_loss(predict(x, w, b), y)

    print()
    print(f"True parameters:         w = {true_w:.4f}, b = {true_b:.4f}")
    print(f"Gradient descent result: w = {w.item():.4f}, b = {b.item():.4f}")
    print(f"Least-squares reference: w = {ls_w.item():.4f}, b = {ls_b.item():.4f}")
    print(f"Final MSE: {final_loss.item():.6f}")


if __name__ == "__main__":
    main()
