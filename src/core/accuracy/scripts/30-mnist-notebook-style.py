# %% [markdown]
# # MNIST with PyTorch
# Load -> look -> build -> train -> test -> plot the loss.

# %% Imports & setup
import torch
import torch.nn as nn
import torch.nn.functional as F
import matplotlib.pyplot as plt
from torch.utils.data import DataLoader
from torchvision import datasets, transforms

torch.manual_seed(0)
device = (
    "cuda" if torch.cuda.is_available()
    else "mps" if torch.backends.mps.is_available()
    else "cpu"
)
print("device:", device)

# %% Load the data
transform = transforms.Compose([
    transforms.ToTensor(),
    transforms.Normalize((0.1307,), (0.3081,)),
])
train_ds = datasets.MNIST("data", train=True, download=True, transform=transform)
test_ds = datasets.MNIST("data", train=False, download=True, transform=transform)

train_loader = DataLoader(train_ds, batch_size=64, shuffle=True)
test_loader = DataLoader(test_ds, batch_size=1000)
print(f"train: {len(train_ds)}  test: {len(test_ds)}")

# %% Look at a few images
images, labels = next(iter(train_loader))
fig, axes = plt.subplots(2, 6, figsize=(9, 3.5))
for ax, img, label in zip(axes.flat, images, labels):
    ax.imshow(img.squeeze(), cmap="gray")
    ax.set_title(int(label), fontsize=10)
    ax.axis("off")
fig.suptitle("Sample training images")
plt.tight_layout()
plt.show()

# %% Build the model
class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.conv1 = nn.Conv2d(1, 32, 3, padding=1)
        self.conv2 = nn.Conv2d(32, 64, 3, padding=1)
        self.fc1 = nn.Linear(64 * 7 * 7, 128)
        self.fc2 = nn.Linear(128, 10)

    def forward(self, x):
        x = F.max_pool2d(F.relu(self.conv1(x)), 2)  # 28 -> 14
        x = F.max_pool2d(F.relu(self.conv2(x)), 2)  # 14 -> 7
        x = torch.flatten(x, 1)
        x = F.relu(self.fc1(x))
        return self.fc2(x)

model = Net().to(device)
optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)
print(model)

# %% Train
epochs = 3
losses = []  # per-batch training loss

model.train()
for epoch in range(1, epochs + 1):
    running = 0.0
    for i, (x, y) in enumerate(train_loader, 1):
        x, y = x.to(device), y.to(device)
        optimizer.zero_grad()
        loss = F.cross_entropy(model(x), y)
        loss.backward()
        optimizer.step()

        losses.append(loss.item())
        running += loss.item()
        if i % 200 == 0:
            print(f"epoch {epoch}  batch {i:4d}  loss {running / 200:.4f}")
            running = 0.0

# %% Test
model.eval()
correct, test_loss = 0, 0.0
with torch.no_grad():
    for x, y in test_loader:
        x, y = x.to(device), y.to(device)
        out = model(x)
        test_loss += F.cross_entropy(out, y, reduction="sum").item()
        correct += (out.argmax(1) == y).sum().item()

test_loss /= len(test_ds)
print(f"test loss {test_loss:.4f}  accuracy {correct / len(test_ds):.2%}")

# %% Plot the loss
window = 50
smoothed = torch.tensor(losses).unfold(0, window, 1).mean(1).tolist()
batches_per_epoch = len(train_loader)

fig, ax = plt.subplots(figsize=(8, 4))
ax.plot(losses, color="#2a6fdb", alpha=0.2, linewidth=1)
ax.plot(range(window - 1, len(losses)), smoothed, color="#2a6fdb", linewidth=2)
for e in range(1, epochs):
    ax.axvline(e * batches_per_epoch, color="#999999", linewidth=0.8, linestyle=":")
ax.set_title(f"Training loss per batch ({window}-batch moving average)", loc="left")
ax.set_xlabel("Batch")
ax.set_ylabel("Cross-entropy loss")
ax.grid(axis="y", color="#e5e5e5", linewidth=0.8)
for side in ("top", "right"):
    ax.spines[side].set_visible(False)
plt.tight_layout()
plt.show()
