"""Predict customer churn from churn.csv with gradient boosting.

Text (categorical) columns are one-hot encoded; numeric columns are passed
through. The target column is "Churn".
"""

import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

DATA_PATH = Path(__file__).resolve().parent / "churn.csv"
TARGET = "Churn"
RANDOM_STATE = 42


def encode_target(y: pd.Series) -> pd.Series:
    """Map the target to 0/1, accepting Yes/No, True/False, or 0/1."""
    if pd.api.types.is_numeric_dtype(y) or pd.api.types.is_bool_dtype(y):
        return y.astype(int)
    mapping = {"yes": 1, "true": 1, "1": 1, "y": 1, "churn": 1, "churned": 1,
               "no": 0, "false": 0, "0": 0, "n": 0, "stay": 0, "retained": 0}
    mapped = y.astype(str).str.strip().str.lower().map(mapping)
    if mapped.isna().any():
        bad = sorted(y[mapped.isna()].astype(str).unique())[:10]
        sys.exit(f"Unrecognised values in '{TARGET}': {bad}")
    return mapped.astype(int)


def clean_features(X: pd.DataFrame) -> pd.DataFrame:
    """Fix numeric columns stored as text and drop ID-like columns."""
    X = X.copy()
    for col in X.select_dtypes(include=["object", "string"]).columns:
        stripped = X[col].astype("string").str.strip().replace("", pd.NA)
        converted = pd.to_numeric(stripped, errors="coerce")
        # Treat as numeric if almost every non-missing value parses as a number
        # (e.g. TotalCharges with a few blank strings).
        non_missing = stripped.notna().sum()
        if non_missing and converted.notna().sum() / non_missing >= 0.95:
            X[col] = converted
        else:
            X[col] = stripped.astype(object).where(stripped.notna(), np.nan)

    # Drop identifier columns: text columns where every value is unique.
    id_cols = [
        c for c in X.select_dtypes(include="object").columns
        if X[c].nunique(dropna=True) == len(X)
        or c.lower().replace("_", "") in {"customerid", "id"}
    ]
    if id_cols:
        print(f"Dropping identifier columns: {id_cols}")
        X = X.drop(columns=id_cols)
    return X


def main() -> None:
    if not DATA_PATH.exists():
        sys.exit(f"Could not find {DATA_PATH}")

    df = pd.read_csv(DATA_PATH)
    if TARGET not in df.columns:
        sys.exit(f"Target column '{TARGET}' not found. Columns: {list(df.columns)}")

    df = df.dropna(subset=[TARGET])
    y = encode_target(df[TARGET])
    X = clean_features(df.drop(columns=[TARGET]))

    cat_cols = X.select_dtypes(include="object").columns.tolist()
    num_cols = X.select_dtypes(include=["number", "bool"]).columns.tolist()
    print(f"Rows: {len(X)} | numeric: {len(num_cols)} | text (one-hot): {len(cat_cols)}")
    print(f"Churn rate: {y.mean():.3f}")

    preprocess = ColumnTransformer(
        transformers=[
            ("num", SimpleImputer(strategy="median"), num_cols),
            (
                "cat",
                Pipeline([
                    ("impute", SimpleImputer(strategy="most_frequent")),
                    ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
                ]),
                cat_cols,
            ),
        ]
    )

    model = Pipeline([
        ("prep", preprocess),
        ("gb", GradientBoostingClassifier(
            n_estimators=300,
            learning_rate=0.05,
            max_depth=3,
            subsample=0.8,
            random_state=RANDOM_STATE,
        )),
    ])

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=RANDOM_STATE
    )
    model.fit(X_train, y_train)

    proba = model.predict_proba(X_test)[:, 1]
    pred = (proba >= 0.5).astype(int)

    print("\n=== Test-set results ===")
    print(f"Accuracy: {accuracy_score(y_test, pred):.4f}")
    print(f"ROC AUC:  {roc_auc_score(y_test, proba):.4f}")
    print("\nConfusion matrix [rows=actual 0/1, cols=predicted 0/1]:")
    print(confusion_matrix(y_test, pred))
    print("\nClassification report:")
    print(classification_report(y_test, pred, target_names=["No churn", "Churn"]))

    feature_names = model.named_steps["prep"].get_feature_names_out()
    importances = pd.Series(
        model.named_steps["gb"].feature_importances_, index=feature_names
    ).sort_values(ascending=False)
    print("Top 15 features:")
    print(importances.head(15).to_string())


if __name__ == "__main__":
    main()
