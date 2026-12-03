"""Tune an SVC's C and gamma with GridSearchCV inside a StandardScaler + SVC Pipeline."""

from sklearn.datasets import load_breast_cancer
from sklearn.metrics import classification_report
from sklearn.model_selection import GridSearchCV, StratifiedKFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC


def main():
    X, y = load_breast_cancer(return_X_y=True)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.25, stratify=y, random_state=42
    )

    # Scaling lives inside the pipeline so each CV fold is scaled using only
    # its own training portion (no leakage from validation folds).
    pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("svc", SVC(kernel="rbf")),
    ])

    param_grid = {
        "svc__C": [0.01, 0.1, 1, 10, 100, 1000],
        "svc__gamma": [1e-4, 1e-3, 1e-2, 1e-1, 1, "scale"],
    }

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    search = GridSearchCV(
        pipe,
        param_grid,
        cv=cv,
        scoring="accuracy",
        n_jobs=-1,
        refit=True,
    )
    search.fit(X_train, y_train)

    print("Best parameters:", search.best_params_)
    print(f"Best CV accuracy: {search.best_score_:.4f}")

    test_acc = search.score(X_test, y_test)
    print(f"Test accuracy:    {test_acc:.4f}")
    print()
    print(classification_report(y_test, search.predict(X_test)))


if __name__ == "__main__":
    main()
