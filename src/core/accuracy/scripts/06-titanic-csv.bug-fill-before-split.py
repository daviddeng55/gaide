"""Predict Titanic survival from titanic.csv (columns: Survived, Pclass, Sex, Age, Fare).

Missing ages are filled with the median age of passengers with the same
Pclass and Sex. The medians are learned from the training split only, so no
information from the test split leaks into the model.

Usage:
    python main.py [path/to/titanic.csv]
"""

import sys

import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import cross_val_score, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.base import BaseEstimator, TransformerMixin

FEATURES = ["Pclass", "Sex", "Age", "Fare"]
TARGET = "Survived"
RANDOM_STATE = 42


def load_data(path):
    df = pd.read_csv(path)
    missing = [c for c in FEATURES + [TARGET] if c not in df.columns]
    if missing:
        raise SystemExit(f"Missing required column(s) in {path}: {', '.join(missing)}")

    df = df[FEATURES + [TARGET]].copy()

    # Rows without a label can't be used for training or evaluation.
    df = df.dropna(subset=[TARGET])
    df[TARGET] = df[TARGET].astype(int)

    # Encode Sex as 1 = female, 0 = male; anything unrecognised becomes NaN.
    df["Sex"] = (
        df["Sex"].astype(str).str.strip().str.lower().map({"female": 1, "male": 0})
    )
    for col in ["Pclass", "Age", "Fare"]:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    return df


class TitanicImputer(BaseEstimator, TransformerMixin):
    """Fill missing values using statistics learned in fit().

    - Pclass, Sex: most frequent value.
    - Age: median age of the same (Pclass, Sex) group, falling back to the
      overall median when the group is unknown or empty.
    - Fare: median fare of the same Pclass, falling back to the overall median.
    """

    def fit(self, X, y=None):
        X = pd.DataFrame(X, columns=FEATURES)
        self.pclass_mode_ = X["Pclass"].mode().iloc[0]
        self.sex_mode_ = X["Sex"].mode().iloc[0]
        filled = X.assign(
            Pclass=X["Pclass"].fillna(self.pclass_mode_),
            Sex=X["Sex"].fillna(self.sex_mode_),
        )
        self.age_overall_ = X["Age"].median()
        self.age_by_group_ = filled.groupby(["Pclass", "Sex"])["Age"].median()
        self.fare_overall_ = X["Fare"].median()
        self.fare_by_class_ = filled.groupby("Pclass")["Fare"].median()
        return self

    def transform(self, X):
        X = pd.DataFrame(X, columns=FEATURES).copy()
        X["Pclass"] = X["Pclass"].fillna(self.pclass_mode_)
        X["Sex"] = X["Sex"].fillna(self.sex_mode_)

        group_age = pd.Series(
            [self.age_by_group_.get((p, s)) for p, s in zip(X["Pclass"], X["Sex"])],
            index=X.index,
            dtype=float,
        )
        X["Age"] = X["Age"].fillna(group_age).fillna(self.age_overall_)

        class_fare = X["Pclass"].map(self.fare_by_class_).astype(float)
        X["Fare"] = X["Fare"].fillna(class_fare).fillna(self.fare_overall_)
        return X


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else "titanic.csv"
    df = load_data(path)
    print(f"Loaded {len(df)} labelled passengers from {path}")
    print(f"Missing ages: {df['Age'].isna().sum()}")
    print(f"Overall survival rate: {df[TARGET].mean():.1%}\n")

    df["Age"] = df["Age"].fillna(df["Age"].median())
    X, y = df[FEATURES], df[TARGET]
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=RANDOM_STATE
    )

    models = {
        "Logistic Regression": make_pipeline(
            TitanicImputer(), StandardScaler(), LogisticRegression(max_iter=1000)
        ),
        "Random Forest": make_pipeline(
            TitanicImputer(),
            RandomForestClassifier(
                n_estimators=300, max_depth=6, min_samples_leaf=3,
                random_state=RANDOM_STATE,
            ),
        ),
    }

    # Choose the model by cross-validation on the training set only.
    best_name, best_score = None, -1.0
    for name, model in models.items():
        scores = cross_val_score(model, X_train, y_train, cv=5, scoring="accuracy")
        print(f"{name:20s} CV accuracy: {scores.mean():.3f} (+/- {scores.std():.3f})")
        if scores.mean() > best_score:
            best_name, best_score = name, scores.mean()

    best = models[best_name].fit(X_train, y_train)
    preds = best.predict(X_test)

    print(f"\nSelected model: {best_name}")
    print(f"Held-out test accuracy: {accuracy_score(y_test, preds):.3f}\n")
    print("Confusion matrix (rows = actual, cols = predicted):")
    print(confusion_matrix(y_test, preds))
    print()
    print(classification_report(y_test, preds, target_names=["Died", "Survived"]))

    # Refit on all labelled data and show a few example predictions.
    best.fit(X, y)
    examples = pd.DataFrame(
        {
            "Pclass": [1, 3, 2, 3],
            "Sex": [1, 0, 1, 0],          # 1 = female, 0 = male
            "Age": [29, 25, None, 4],     # missing age gets filled automatically
            "Fare": [100.0, 7.25, 20.0, 15.0],
        }
    )
    probs = best.predict_proba(examples)[:, 1]
    print("Example predictions (model refit on all data):")
    for (_, row), p in zip(examples.iterrows(), probs):
        sex = "female" if row["Sex"] == 1 else "male"
        age = "unknown" if pd.isna(row["Age"]) else int(row["Age"])
        print(
            f"  class {int(row['Pclass'])}, {sex:6s}, age {age!s:>7}, "
            f"fare {row['Fare']:6.2f} -> P(survive) = {p:.2f}"
        )


if __name__ == "__main__":
    main()
