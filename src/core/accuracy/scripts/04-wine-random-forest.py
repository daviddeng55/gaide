"""Train a random forest on the sklearn wine dataset and plot its confusion matrix."""

import matplotlib.pyplot as plt
from sklearn.datasets import load_wine
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    ConfusionMatrixDisplay,
    accuracy_score,
    classification_report,
    confusion_matrix,
)
from sklearn.model_selection import train_test_split

RANDOM_STATE = 42


def main():
    # Load data
    wine = load_wine()
    X, y = wine.data, wine.target
    class_names = list(wine.target_names)

    # Stratified split keeps class proportions equal in train and test sets
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.25, stratify=y, random_state=RANDOM_STATE
    )

    # Train the model
    model = RandomForestClassifier(n_estimators=200, random_state=RANDOM_STATE)
    model.fit(X_train, y_train)

    # Evaluate
    y_pred = model.predict(X_test)
    acc = accuracy_score(y_test, y_pred)
    print(f"Test accuracy: {acc:.3f}\n")
    print(classification_report(y_test, y_pred, target_names=class_names))

    # Confusion matrix plot: one sequential hue, light (few) to dark (many)
    cm = confusion_matrix(y_test, y_pred)
    fig, ax = plt.subplots(figsize=(6, 5))
    disp = ConfusionMatrixDisplay(confusion_matrix=cm, display_labels=class_names)
    disp.plot(ax=ax, cmap="Blues", colorbar=True, values_format="d")

    ax.set_title(f"Random forest on wine dataset — confusion matrix (accuracy {acc:.1%})")
    ax.set_xlabel("Predicted class")
    ax.set_ylabel("True class")
    # White gaps between cells, no grid lines over the heatmap
    ax.set_xticks([x - 0.5 for x in range(1, len(class_names))], minor=True)
    ax.set_yticks([y - 0.5 for y in range(1, len(class_names))], minor=True)
    ax.grid(which="minor", color="white", linewidth=2)
    ax.tick_params(which="minor", length=0)
    for spine in ax.spines.values():
        spine.set_visible(False)

    fig.tight_layout()
    plt.show()


if __name__ == "__main__":
    main()
