"""Train a tiny PyTorch network to learn XOR, printing the loss as it trains."""

import torch
import torch.nn as nn


def main():
    torch.manual_seed(0)

    # XOR truth table
    inputs = torch.tensor([[0.0, 0.0], [0.0, 1.0], [1.0, 0.0], [1.0, 1.0]])
    targets = torch.tensor([[0.0], [1.0], [1.0], [0.0]])

    # 2 -> 8 -> 1 network; the hidden layer lets it solve the non-linear XOR problem
    model = nn.Sequential(
        nn.Linear(2, 8),
        nn.Tanh(),
        nn.Linear(8, 1),
    )

    loss_fn = nn.BCEWithLogitsLoss()
    optimizer = torch.optim.Adam(model.parameters(), lr=0.05)

    epochs = 2000
    for epoch in range(1, epochs + 1):
        optimizer.zero_grad()
        logits = model(inputs)
        loss = loss_fn(logits, targets)
        loss.backward()
        optimizer.step()

        if epoch == 1 or epoch % 100 == 0:
            print(f"Epoch {epoch:4d}/{epochs}  loss: {loss.item():.6f}")

    # Show what the trained network predicts
    model.eval()
    with torch.no_grad():
        probs = torch.sigmoid(model(inputs))
    print("\nResults:")
    for x, p, t in zip(inputs, probs, targets):
        a, b = int(x[0].item()), int(x[1].item())
        pred = int(p.item() > 0.5)
        print(f"  {a} XOR {b} -> prob {p.item():.4f}  predicted {pred}  expected {int(t.item())}")


if __name__ == "__main__":
    main()
