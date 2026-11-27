"""Breast cancer classification with logistic regression on scaled features."""

from sklearn.datasets import load_breast_cancer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, roc_auc_score
from sklearn.model_selection import cross_val_score, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

RANDOM_STATE = 42


def main():
    data = load_breast_cancer()
    X, y = data.data, data.target  # target: 0 = malignant, 1 = benign

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=RANDOM_STATE
    )

    # The scaler sits inside the pipeline so it is fit on training data only,
    # which keeps test-set statistics out of training (including during CV).
    model = make_pipeline(
        StandardScaler(),
        LogisticRegression(max_iter=1000, random_state=RANDOM_STATE),
    )

    cv_scores = cross_val_score(model, X_train, y_train, cv=5, scoring="accuracy")
    print(f"5-fold CV accuracy (train): {cv_scores.mean():.4f} +/- {cv_scores.std():.4f}")

    model.fit(X_train, y_train)
    y_pred = model.predict(X_test)
    y_proba = model.predict_proba(X_test)[:, 1]

    print(f"Test accuracy: {accuracy_score(y_test, y_pred):.4f}")
    print(f"Test ROC AUC:  {roc_auc_score(y_test, y_proba):.4f}")
    print("\nConfusion matrix (rows = true, cols = predicted; order: malignant, benign):")
    print(confusion_matrix(y_test, y_pred))
    print("\nClassification report:")
    print(classification_report(y_test, y_pred, target_names=data.target_names))

    # Example: predict the first test sample.
    sample = X_test[:1]
    pred = model.predict(sample)[0]
    prob = model.predict_proba(sample)[0, pred]
    print(f"Example prediction: {data.target_names[pred]} (probability {prob:.3f}), "
          f"actual: {data.target_names[y_test[0]]}")


if __name__ == "__main__":
    main()
