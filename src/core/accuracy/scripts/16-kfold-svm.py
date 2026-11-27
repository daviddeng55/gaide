"""Score an SVM classifier on the iris dataset using 5-fold cross-validation."""

from sklearn.datasets import load_iris
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC


def main():
    X, y = load_iris(return_X_y=True)

    # Scaling inside the pipeline so it is fit only on each training fold.
    model = make_pipeline(StandardScaler(), SVC(kernel="rbf", C=1.0, gamma="scale"))

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    scores = cross_val_score(model, X, y, cv=cv, scoring="accuracy")

    for i, score in enumerate(scores, start=1):
        print(f"Fold {i}: accuracy = {score:.4f}")
    print(f"Mean accuracy: {scores.mean():.4f} (+/- {scores.std():.4f})")


if __name__ == "__main__":
    main()
