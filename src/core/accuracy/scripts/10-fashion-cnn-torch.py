"""Train a CNN on Fashion-MNIST with dropout and a learning-rate scheduler.

Usage:
    python main.py [--epochs 15] [--batch-size 128] [--lr 1e-3] [--data-dir ./data]
"""

import argparse
import random
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import DataLoader, random_split
from torchvision import datasets, transforms

CLASSES = (
    "T-shirt/top", "Trouser", "Pullover", "Dress", "Coat",
    "Sandal", "Shirt", "Sneaker", "Bag", "Ankle boot",
)

# Fashion-MNIST training-set statistics
MEAN, STD = 0.2860, 0.3530


class FashionCNN(nn.Module):
    def __init__(self, num_classes: int = 10, conv_dropout: float = 0.25, fc_dropout: float = 0.5):
        super().__init__()
        self.block1 = nn.Sequential(
            nn.Conv2d(1, 32, 3, padding=1), nn.BatchNorm2d(32), nn.ReLU(inplace=True),
            nn.Conv2d(32, 32, 3, padding=1), nn.BatchNorm2d(32), nn.ReLU(inplace=True),
            nn.MaxPool2d(2),            # 28 -> 14
            nn.Dropout2d(conv_dropout),
        )
        self.block2 = nn.Sequential(
            nn.Conv2d(32, 64, 3, padding=1), nn.BatchNorm2d(64), nn.ReLU(inplace=True),
            nn.Conv2d(64, 64, 3, padding=1), nn.BatchNorm2d(64), nn.ReLU(inplace=True),
            nn.MaxPool2d(2),            # 14 -> 7
            nn.Dropout2d(conv_dropout),
        )
        self.classifier = nn.Sequential(
            nn.Flatten(),
            nn.Linear(64 * 7 * 7, 256),
            nn.ReLU(inplace=True),
            nn.Dropout(fc_dropout),
            nn.Linear(256, num_classes),
        )

    def forward(self, x):
        return self.classifier(self.block2(self.block1(x)))


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)


def get_device() -> torch.device:
    if torch.cuda.is_available():
        return torch.device("cuda")
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def get_loaders(data_dir: str, batch_size: int, val_size: int, seed: int, num_workers: int):
    train_tf = transforms.Compose([
        transforms.RandomHorizontalFlip(),
        transforms.RandomCrop(28, padding=2),
        transforms.ToTensor(),
        transforms.Normalize((MEAN,), (STD,)),
    ])
    eval_tf = transforms.Compose([
        transforms.ToTensor(),
        transforms.Normalize((MEAN,), (STD,)),
    ])

    # Two views of the same training data so the validation split uses no augmentation.
    full_train_aug = datasets.FashionMNIST(data_dir, train=True, download=True, transform=train_tf)
    full_train_eval = datasets.FashionMNIST(data_dir, train=True, download=True, transform=eval_tf)
    test_set = datasets.FashionMNIST(data_dir, train=False, download=True, transform=eval_tf)

    gen = torch.Generator().manual_seed(seed)
    train_idx, val_idx = random_split(
        range(len(full_train_aug)), [len(full_train_aug) - val_size, val_size], generator=gen
    )
    train_set = torch.utils.data.Subset(full_train_aug, list(train_idx))
    val_set = torch.utils.data.Subset(full_train_eval, list(val_idx))

    pin = torch.cuda.is_available()
    train_loader = DataLoader(train_set, batch_size=batch_size, shuffle=True,
                              num_workers=num_workers, pin_memory=pin)
    val_loader = DataLoader(val_set, batch_size=batch_size * 2, shuffle=False,
                            num_workers=num_workers, pin_memory=pin)
    test_loader = DataLoader(test_set, batch_size=batch_size * 2, shuffle=False,
                             num_workers=num_workers, pin_memory=pin)
    return train_loader, val_loader, test_loader


def train_one_epoch(model, loader, optimizer, scheduler, device):
    model.train()
    total_loss, correct, seen = 0.0, 0, 0
    for images, labels in loader:
        images, labels = images.to(device), labels.to(device)
        optimizer.zero_grad(set_to_none=True)
        logits = model(images)
        loss = F.cross_entropy(logits, labels, label_smoothing=0.1)
        loss.backward()
        optimizer.step()
        scheduler.step()  # OneCycleLR steps once per batch

        total_loss += loss.item() * labels.size(0)
        correct += (logits.argmax(1) == labels).sum().item()
        seen += labels.size(0)
    return total_loss / seen, correct / seen


@torch.no_grad()
def evaluate(model, loader, device, num_classes: int = 10):
    model.eval()
    total_loss, correct, seen = 0.0, 0, 0
    class_correct = torch.zeros(num_classes, dtype=torch.long)
    class_total = torch.zeros(num_classes, dtype=torch.long)
    for images, labels in loader:
        images, labels = images.to(device), labels.to(device)
        logits = model(images)
        total_loss += F.cross_entropy(logits, labels, reduction="sum").item()
        preds = logits.argmax(1)
        hits = preds == labels
        correct += hits.sum().item()
        seen += labels.size(0)
        labels_cpu, hits_cpu = labels.cpu(), hits.cpu()
        class_total += torch.bincount(labels_cpu, minlength=num_classes)
        class_correct += torch.bincount(labels_cpu[hits_cpu], minlength=num_classes)
    return total_loss / seen, correct / seen, class_correct, class_total


def main():
    parser = argparse.ArgumentParser(description="Fashion-MNIST CNN with dropout + LR scheduler")
    parser.add_argument("--epochs", type=int, default=15)
    parser.add_argument("--batch-size", type=int, default=128)
    parser.add_argument("--lr", type=float, default=1e-3, help="peak learning rate for OneCycleLR")
    parser.add_argument("--weight-decay", type=float, default=5e-4)
    parser.add_argument("--val-size", type=int, default=5000)
    parser.add_argument("--data-dir", type=str, default="./data")
    parser.add_argument("--num-workers", type=int, default=2)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--save-path", type=str, default="fashion_cnn_best.pt")
    args = parser.parse_args()

    set_seed(args.seed)
    device = get_device()
    print(f"Using device: {device}")

    train_loader, val_loader, test_loader = get_loaders(
        args.data_dir, args.batch_size, args.val_size, args.seed, args.num_workers
    )

    model = FashionCNN().to(device)
    n_params = sum(p.numel() for p in model.parameters() if p.requires_grad)
    print(f"Model parameters: {n_params:,}")

    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=args.weight_decay)
    scheduler = torch.optim.lr_scheduler.OneCycleLR(
        optimizer,
        max_lr=args.lr,
        epochs=args.epochs,
        steps_per_epoch=len(train_loader),
        pct_start=0.25,
        anneal_strategy="cos",
    )

    best_val_acc = 0.0
    for epoch in range(1, args.epochs + 1):
        start = time.time()
        train_loss, train_acc = train_one_epoch(model, train_loader, optimizer, scheduler, device)
        val_loss, val_acc, _, _ = evaluate(model, val_loader, device)
        lr_now = optimizer.param_groups[0]["lr"]
        print(
            f"Epoch {epoch:2d}/{args.epochs} | "
            f"train loss {train_loss:.4f} acc {train_acc:.4f} | "
            f"val loss {val_loss:.4f} acc {val_acc:.4f} | "
            f"lr {lr_now:.2e} | {time.time() - start:.1f}s"
        )
        if val_acc > best_val_acc:
            best_val_acc = val_acc
            torch.save(model.state_dict(), args.save_path)
            print(f"  -> new best val acc {val_acc:.4f}, saved to {args.save_path}")

    # Evaluate the best checkpoint on the held-out test set.
    model.load_state_dict(torch.load(args.save_path, map_location=device))
    test_loss, test_acc, class_correct, class_total = evaluate(model, test_loader, device)
    print(f"\nBest val acc: {best_val_acc:.4f}")
    print(f"Test loss {test_loss:.4f} | Test acc {test_acc:.4f}\n")
    print("Per-class test accuracy:")
    for i, name in enumerate(CLASSES):
        acc = class_correct[i].item() / max(class_total[i].item(), 1)
        print(f"  {name:<12s} {acc:.4f}  ({class_correct[i].item()}/{class_total[i].item()})")


if __name__ == "__main__":
    main()
