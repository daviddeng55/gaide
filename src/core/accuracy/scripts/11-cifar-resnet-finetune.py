"""Fine-tune an ImageNet-pretrained ResNet18 (torchvision) on CIFAR-10 for 2 epochs."""

import argparse
import time

import torch
import torch.nn as nn
from torch.utils.data import DataLoader
from torchvision import datasets, transforms
from torchvision.models import ResNet18_Weights, resnet18


def get_device():
    if torch.cuda.is_available():
        return torch.device("cuda")
    if getattr(torch.backends, "mps", None) is not None and torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def build_loaders(data_dir, batch_size, num_workers, pin_memory):
    # ImageNet normalization stats, since the backbone was pretrained on ImageNet.
    mean, std = (0.485, 0.456, 0.406), (0.229, 0.224, 0.225)
    # Upsample 32x32 CIFAR images to 224x224 to match the pretrained resolution.
    train_tf = transforms.Compose([
        transforms.RandomCrop(32, padding=4),
        transforms.RandomHorizontalFlip(),
        transforms.Resize(224),
        transforms.ToTensor(),
        transforms.Normalize(mean, std),
    ])
    test_tf = transforms.Compose([
        transforms.Resize(224),
        transforms.ToTensor(),
        transforms.Normalize(mean, std),
    ])

    train_set = datasets.CIFAR10(data_dir, train=True, download=True, transform=train_tf)
    test_set = datasets.CIFAR10(data_dir, train=False, download=True, transform=test_tf)

    train_loader = DataLoader(
        train_set, batch_size=batch_size, shuffle=True,
        num_workers=num_workers, pin_memory=pin_memory, drop_last=True,
        persistent_workers=num_workers > 0,
    )
    test_loader = DataLoader(
        test_set, batch_size=batch_size * 2, shuffle=False,
        num_workers=num_workers, pin_memory=pin_memory,
        persistent_workers=num_workers > 0,
    )
    return train_loader, test_loader


def build_model(num_classes=10):
    model = resnet18(weights=ResNet18_Weights.IMAGENET1K_V1)
    model.fc = nn.Linear(model.fc.in_features, num_classes)
    return model


def train_one_epoch(model, loader, criterion, optimizer, scheduler, scaler, device, epoch, use_amp):
    model.train()
    total_loss, correct, seen = 0.0, 0, 0
    start = time.time()
    for step, (images, targets) in enumerate(loader, 1):
        images = images.to(device, non_blocking=True)
        targets = targets.to(device, non_blocking=True)

        optimizer.zero_grad(set_to_none=True)
        with torch.autocast(device_type=device.type, enabled=use_amp):
            outputs = model(images)
            loss = criterion(outputs, targets)
        scaler.scale(loss).backward()
        scaler.step(optimizer)
        scaler.update()
        scheduler.step()

        bs = targets.size(0)
        total_loss += loss.item() * bs
        correct += (outputs.argmax(1) == targets).sum().item()
        seen += bs

        if step % 50 == 0 or step == len(loader):
            print(f"epoch {epoch} [{step}/{len(loader)}] "
                  f"loss {total_loss / seen:.4f} acc {100 * correct / seen:.2f}% "
                  f"lr {scheduler.get_last_lr()[0]:.5f} ({time.time() - start:.0f}s)")
    return total_loss / seen, correct / seen


@torch.no_grad()
def evaluate(model, loader, criterion, device, use_amp):
    model.eval()
    total_loss, correct, seen = 0.0, 0, 0
    for images, targets in loader:
        images = images.to(device, non_blocking=True)
        targets = targets.to(device, non_blocking=True)
        with torch.autocast(device_type=device.type, enabled=use_amp):
            outputs = model(images)
            loss = criterion(outputs, targets)
        bs = targets.size(0)
        total_loss += loss.item() * bs
        correct += (outputs.argmax(1) == targets).sum().item()
        seen += bs
    return total_loss / seen, correct / seen


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", default="./data")
    parser.add_argument("--epochs", type=int, default=2)
    parser.add_argument("--batch-size", type=int, default=128)
    parser.add_argument("--lr", type=float, default=0.01)
    parser.add_argument("--weight-decay", type=float, default=5e-4)
    parser.add_argument("--num-workers", type=int, default=4)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--save-path", default="resnet18_cifar10.pt")
    args = parser.parse_args()

    torch.manual_seed(args.seed)
    device = get_device()
    use_amp = device.type == "cuda"
    if device.type == "cuda":
        torch.backends.cudnn.benchmark = True
    print(f"Using device: {device}")

    train_loader, test_loader = build_loaders(
        args.data_dir, args.batch_size, args.num_workers, pin_memory=device.type == "cuda"
    )

    model = build_model().to(device)
    criterion = nn.CrossEntropyLoss(label_smoothing=0.1)
    optimizer = torch.optim.SGD(
        model.parameters(), lr=args.lr, momentum=0.9,
        weight_decay=args.weight_decay, nesterov=True,
    )
    scheduler = torch.optim.lr_scheduler.OneCycleLR(
        optimizer, max_lr=args.lr, epochs=args.epochs,
        steps_per_epoch=len(train_loader), pct_start=0.2,
    )
    scaler = torch.cuda.amp.GradScaler(enabled=use_amp)

    for epoch in range(1, args.epochs + 1):
        train_loss, train_acc = train_one_epoch(
            model, train_loader, criterion, optimizer, scheduler, scaler, device, epoch, use_amp
        )
        test_loss, test_acc = evaluate(model, test_loader, criterion, device, use_amp)
        print(f"==> epoch {epoch}: train loss {train_loss:.4f} acc {100 * train_acc:.2f}% | "
              f"test loss {test_loss:.4f} acc {100 * test_acc:.2f}%")

    torch.save(model.state_dict(), args.save_path)
    print(f"Saved fine-tuned weights to {args.save_path}")


if __name__ == "__main__":
    main()
