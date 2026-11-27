"""Predict bike rentals (target: cnt) from bikes.csv with XGBoost and print the RMSE."""
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import mean_squared_error
from sklearn.model_selection import train_test_split
from xgboost import XGBRegressor

DATA_PATH = Path(__file__).resolve().parent / "bikes.csv"
TARGET = "cnt"
# casual + registered == cnt in the standard bike-sharing data, so they would leak the
# answer; instant is just a row index.
LEAKY_OR_ID = {"casual", "registered", "instant"}
SEED = 42


def prepare_features(df: pd.DataFrame) -> pd.DataFrame:
    X = df.drop(columns=[TARGET] + [c for c in df.columns if c.lower() in LEAKY_OR_ID])

    # Expand date-like columns (e.g. dteday) into numeric parts.
    for col in list(X.columns):
        if X[col].dtype == object:
            parsed = pd.to_datetime(X[col], errors="coerce")
            if parsed.notna().mean() > 0.9:
                X[f"{col}_year"] = parsed.dt.year
                X[f"{col}_month"] = parsed.dt.month
                X[f"{col}_day"] = parsed.dt.day
                X[f"{col}_dayofweek"] = parsed.dt.dayofweek
                X[f"{col}_dayofyear"] = parsed.dt.dayofyear
                X = X.drop(columns=col)

    # Remaining text columns become categorical codes.
    for col in X.select_dtypes(include=["object", "category", "bool"]).columns:
        X[col] = X[col].astype("category").cat.codes

    return X.astype(float)


def main() -> None:
    df = pd.read_csv(DATA_PATH)
    if TARGET not in df.columns:
        raise SystemExit(f"Target column '{TARGET}' not found in {DATA_PATH.name}")
    df = df.dropna(subset=[TARGET])

    X = prepare_features(df)
    y = df[TARGET].astype(float)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=SEED
    )

    model = XGBRegressor(
        n_estimators=1000,
        learning_rate=0.05,
        max_depth=6,
        subsample=0.8,
        colsample_bytree=0.8,
        objective="reg:squarederror",
        random_state=SEED,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)

    preds = model.predict(X_test)
    rmse = np.sqrt(mean_squared_error(y_test, preds))
    print(f"RMSE: {rmse:.4f}")


if __name__ == "__main__":
    main()
