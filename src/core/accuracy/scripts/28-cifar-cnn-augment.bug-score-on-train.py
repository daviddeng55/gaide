"""Train a CNN on CIFAR-10 with random-crop/flip augmentation and normalisation."""

import argparse
import time

import torch
import torch.nn as nn
import torch.nn.functional as F
import torchvision
import torchvision.transforms as T
from torch.utils.data import DataLoader

CIFAR10_MEAN = (0.4914, 0.4822, 0.4465)
CIFAR10_STD = (0.2470, 0.2435, 0.2616)
CLASSES = ("plane", "car", "bird", "cat", "deer",
           "dog", "frog", "horse", "ship", "truck")


def conv_bn(in_ch, out_ch):
    return nn.Sequential(
        nn.Conv2d(in_ch, out_ch, kernel_size=3, padding=1, bias=False),
        nn.BatchNorm2d(out_ch),
        nn.ReLU(inplace=True),
    )


class CNN(nn.Module):
    """VGG-style CNN: three blocks of two conv layers, then a classifier."""

    def __init__(self, num_classes=10):
        super().__init__()
        self.features = nn.Sequential(
            conv_bn(3, 64), conv_bn(64, 64), nn.MaxPool2d(2), nn.Dropout(0.1),      # 16x16
            conv_bn(64, 128), conv_bn(128, 128), nn.MaxPool2d(2), nn.Dropout(0.2),  # 8x8
            conv_bn(128, 256), conv_bn(256, 256), nn.MaxPool2d(2), nn.Dropout(0.3), # 4x4
        )
        self.classifier = nn.Sequential(
            nn.Flatten(),
            nn.Linear(256 * 4 * 4, 512),
            nn.ReLU(inplace=True),
            nn.Dropout(0.5),
            nn.Linear(512, num_classes),
        )

    def forward(self, x):
        return self.classifier(self.features(x))


def get_loaders(data_dir, batch_size, num_workers):
    train_tf = T.Compose([
        T.RandomCrop(32, padding=4, padding_mode="reflect"),
        T.RandomHorizontalFlip(),
        T.ToTensor(),
        T.Normalize(CIFAR10_MEAN, CIFAR10_STD),
    ])
    test_tf = T.Compose([
        T.ToTensor(),
        T.Normalize(CIFAR10_MEAN, CIFAR10_STD),
    ])
    train_set = torchvision.datasets.CIFAR10(data_dir, train=True, download=True, transform=train_tf)
    test_set = torchvision.datasets.CIFAR10(data_dir, train=False, download=True, transform=test_tf)

    pin = torch.cuda.is_available()
    train_loader = DataLoader(train_set, batch_size=batch_size, shuffle=True,
                              num_workers=num_workers, pin_memory=pin,
                              persistent_workers=num_workers > 0)
    test_loader = DataLoader(test_set, batch_size=batch_size * 2, shuffle=False,
                             num_workers=num_workers, pin_memory=pin,
                             persistent_workers=num_workers > 0)
    return train_loader, test_loader


def get_device():
    if torch.cuda.is_available():
        return torch.device("cuda")
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def train_one_epoch(model, loader, optimizer, scheduler, device):
    model.train()
    total_loss, correct, total = 0.0, 0, 0
    for images, labels in loader:
        images, labels = images.to(device, non_blocking=True), labels.to(device, non_blocking=True)
        optimizer.zero_grad(set_to_none=True)
        outputs = model(images)
        loss = F.cross_entropy(outputs, labels, label_smoothing=0.1)
        loss.backward()
        optimizer.step()
        scheduler.step()

        total_loss += loss.item() * labels.size(0)
        correct += (outputs.argmax(1) == labels).sum().item()
        total += labels.size(0)
    return total_loss / total, correct / total


@torch.no_grad()
def evaluate(model, loader, device):
    model.eval()
    total_loss, correct, total = 0.0, 0, 0
    class_correct = [0] * len(CLASSES)
    class_total = [0] * len(CLASSES)
    for images, labels in loader:
        images, labels = images.to(device, non_blocking=True), labels.to(device, non_blocking=True)
        outputs = model(images)
        total_loss += F.cross_entropy(outputs, labels, reduction="sum").item()
        preds = outputs.argmax(1)
        matches = preds == labels
        correct += matches.sum().item()
        total += labels.size(0)
        for label, match in zip(labels.tolist(), matches.tolist()):
            class_total[label] += 1
            class_correct[label] += int(match)
    per_class = [c / t if t else 0.0 for c, t in zip(class_correct, class_total)]
    return total_loss / total, correct / total, per_class


def main():
    parser = argparse.ArgumentParser(description="Train a CNN on CIFAR-10")
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--batch-size", type=int, default=128)
    parser.add_argument("--lr", type=float, default=0.1, help="peak learning rate (OneCycle)")
    parser.add_argument("--weight-decay", type=float, default=5e-4)
    parser.add_argument("--data-dir", default="./data")
    parser.add_argument("--num-workers", type=int, default=2)
    parser.add_argument("--save-path", default="cifar10_cnn.pt")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    torch.manual_seed(args.seed)
    device = get_device()
    print(f"Using device: {device}")

    train_loader, test_loader = get_loaders(args.data_dir, args.batch_size, args.num_workers)

    model = CNN(num_classes=len(CLASSES)).to(device)
    n_params = sum(p.numel() for p in model.parameters())
    print(f"Model parameters: {n_params:,}")

    optimizer = torch.optim.SGD(model.parameters(), lr=args.lr, momentum=0.9,
                                weight_decay=args.weight_decay, nesterov=True)
    scheduler = torch.optim.lr_scheduler.OneCycleLR(
        optimizer, max_lr=args.lr, epochs=args.epochs, steps_per_epoch=len(train_loader))

    best_acc = 0.0
    for epoch in range(1, args.epochs + 1):
        start = time.time()
        train_loss, train_acc = train_one_epoch(model, train_loader, optimizer, scheduler, device)
        test_loss, test_acc, _ = evaluate(model, train_loader, device)
        print(f"Epoch {epoch:3d}/{args.epochs} | "
              f"train loss {train_loss:.4f} acc {train_acc * 100:5.2f}% | "
              f"test loss {test_loss:.4f} acc {test_acc * 100:5.2f}% | "
              f"lr {scheduler.get_last_lr()[0]:.4f} | {time.time() - start:.1f}s")
        if test_acc > best_acc:
            best_acc = test_acc
            torch.save(model.state_dict(), args.save_path)

    print(f"\nBest test accuracy: {best_acc * 100:.2f}% (saved to {args.save_path})")

    model.load_state_dict(torch.load(args.save_path, map_location=device))
    _, final_acc, per_class = evaluate(model, test_loader, device)
    print(f"Reloaded best model test accuracy: {final_acc * 100:.2f}%")
    print("Per-class accuracy:")
    for name, acc in zip(CLASSES, per_class):
        print(f"  {name:>6s}: {acc * 100:5.2f}%")


if __name__ == "__main__":
    main()
