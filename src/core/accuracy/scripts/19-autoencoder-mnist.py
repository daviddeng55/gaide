"""Convolutional autoencoder on MNIST (PyTorch).

Trains a small conv autoencoder, reports test reconstruction loss, and
displays original vs. reconstructed test digits side by side.

Requirements: torch, torchvision, matplotlib
Usage: python main.py [--epochs N] [--batch-size B] [--lr LR] [--latent-dim D]
"""

import argparse

import matplotlib.pyplot as plt
import torch
import torch.nn as nn
from torch.utils.data import DataLoader
from torchvision import datasets, transforms


class Autoencoder(nn.Module):
    def __init__(self, latent_dim: int = 32):
        super().__init__()
        # Encoder: 1x28x28 -> 32x14x14 -> 64x7x7 -> latent
        self.encoder = nn.Sequential(
            nn.Conv2d(1, 32, kernel_size=3, stride=2, padding=1),
            nn.ReLU(inplace=True),
            nn.Conv2d(32, 64, kernel_size=3, stride=2, padding=1),
            nn.ReLU(inplace=True),
            nn.Flatten(),
            nn.Linear(64 * 7 * 7, latent_dim),
        )
        # Decoder: latent -> 64x7x7 -> 32x14x14 -> 1x28x28
        self.decoder = nn.Sequential(
            nn.Linear(latent_dim, 64 * 7 * 7),
            nn.ReLU(inplace=True),
            nn.Unflatten(1, (64, 7, 7)),
            nn.ConvTranspose2d(64, 32, kernel_size=3, stride=2, padding=1, output_padding=1),
            nn.ReLU(inplace=True),
            nn.ConvTranspose2d(32, 1, kernel_size=3, stride=2, padding=1, output_padding=1),
            nn.Sigmoid(),  # pixel values in [0, 1]
        )

    def forward(self, x):
        return self.decoder(self.encoder(x))


def get_loaders(batch_size: int, data_dir: str = "./data"):
    transform = transforms.ToTensor()  # scales pixels to [0, 1]
    train_set = datasets.MNIST(data_dir, train=True, download=True, transform=transform)
    test_set = datasets.MNIST(data_dir, train=False, download=True, transform=transform)
    train_loader = DataLoader(train_set, batch_size=batch_size, shuffle=True, num_workers=2)
    test_loader = DataLoader(test_set, batch_size=batch_size, shuffle=False, num_workers=2)
    return train_loader, test_loader


def train_one_epoch(model, loader, optimizer, criterion, device):
    model.train()
    total = 0.0
    for images, _ in loader:
        images = images.to(device)
        optimizer.zero_grad()
        loss = criterion(model(images), images)
        loss.backward()
        optimizer.step()
        total += loss.item() * images.size(0)
    return total / len(loader.dataset)


@torch.no_grad()
def evaluate(model, loader, criterion, device):
    model.eval()
    total = 0.0
    for images, _ in loader:
        images = images.to(device)
        total += criterion(model(images), images).item() * images.size(0)
    return total / len(loader.dataset)


@torch.no_grad()
def show_reconstructions(model, loader, device, n: int = 10):
    model.eval()
    images, labels = next(iter(loader))
    images = images[:n].to(device)
    recons = model(images).cpu()
    images = images.cpu()

    fig, axes = plt.subplots(2, n, figsize=(n * 1.2, 2.8))
    for i in range(n):
        axes[0, i].imshow(images[i].squeeze(), cmap="gray")
        axes[0, i].set_title(str(labels[i].item()), fontsize=9)
        axes[1, i].imshow(recons[i].squeeze(), cmap="gray")
        axes[0, i].axis("off")
        axes[1, i].axis("off")
    axes[0, 0].text(-8, 14, "Original", rotation=90, va="center", ha="center", fontsize=9)
    axes[1, 0].text(-8, 14, "Recon", rotation=90, va="center", ha="center", fontsize=9)
    fig.suptitle("MNIST autoencoder: original (top) vs. reconstructed (bottom)")
    plt.tight_layout()
    plt.show()


def main():
    parser = argparse.ArgumentParser(description="Conv autoencoder on MNIST")
    parser.add_argument("--epochs", type=int, default=10)
    parser.add_argument("--batch-size", type=int, default=128)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--latent-dim", type=int, default=32)
    parser.add_argument("--num-show", type=int, default=10)
    args = parser.parse_args()

    torch.manual_seed(0)
    if torch.cuda.is_available():
        device = torch.device("cuda")
    elif getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        device = torch.device("mps")
    else:
        device = torch.device("cpu")
    print(f"Using device: {device}")

    train_loader, test_loader = get_loaders(args.batch_size)
    model = Autoencoder(args.latent_dim).to(device)
    optimizer = torch.optim.Adam(model.parameters(), lr=args.lr)
    criterion = nn.BCELoss()

    for epoch in range(1, args.epochs + 1):
        train_loss = train_one_epoch(model, train_loader, optimizer, criterion, device)
        test_loss = evaluate(model, test_loader, criterion, device)
        print(f"Epoch {epoch:2d}/{args.epochs}  train loss: {train_loss:.4f}  test loss: {test_loss:.4f}")

    show_reconstructions(model, test_loader, device, n=args.num_show)


if __name__ == "__main__":
    main()
