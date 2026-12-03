"""Recognise handwritten digits (sklearn's digits dataset) with k-nearest neighbours.

Several values of k are compared using 5-fold cross-validation on the training
set only. The best k is then refit on the full training set and evaluated once
on a held-out test set, so the reported test accuracy is not biased by the
choice of k.
"""

from sklearn.datasets import load_digits
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.neighbors import KNeighborsClassifier

RANDOM_STATE = 42
K_VALUES = [1, 3, 5, 7, 9, 11, 15, 21]


def main():
    digits = load_digits()
    X, y = digits.data, digits.target  # 1797 samples, 64 features (8x8 pixels, values 0-16)
    print(f"Dataset: {X.shape[0]} images, {X.shape[1]} features, {len(set(y))} classes")

    # Hold out a test set that is never used while choosing k.
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.25, stratify=y, random_state=RANDOM_STATE
    )
    print(f"Train: {len(X_train)}  Test: {len(X_test)}\n")

    # All pixels share the same 0-16 scale, so no feature scaling is needed.
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=RANDOM_STATE)

    print("5-fold cross-validation accuracy on the training set:")
    print(f"{'k':>4}  {'mean':>7}  {'std':>7}")
    results = {}
    for k in K_VALUES:
        model = KNeighborsClassifier(n_neighbors=k)
        scores = cross_val_score(model, X_train, y_train, cv=cv, scoring="accuracy")
        results[k] = scores.mean()
        print(f"{k:>4}  {scores.mean():7.4f}  {scores.std():7.4f}")

    # Highest mean CV accuracy; ties go to the smaller k (first in the list).
    best_k = max(K_VALUES, key=lambda k: results[k])
    print(f"\nBest k by cross-validation: {best_k} (CV accuracy {results[best_k]:.4f})")

    # Refit on the whole training set and evaluate once on the test set.
    final_model = KNeighborsClassifier(n_neighbors=best_k)
    final_model.fit(X_train, y_train)
    y_pred = final_model.predict(X_test)

    print(f"\nTest accuracy with k={best_k}: {accuracy_score(y_test, y_pred):.4f}\n")
    print("Classification report:")
    print(classification_report(y_test, y_pred, digits=4))
    print("Confusion matrix (rows = true digit, columns = predicted digit):")
    print(confusion_matrix(y_test, y_pred))


if __name__ == "__main__":
    main()
