"""Predict California house prices with ridge regression and print the MAE."""

from sklearn.datasets import fetch_california_housing
from sklearn.linear_model import RidgeCV
from sklearn.metrics import mean_absolute_error
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


def main():
    X, y = fetch_california_housing(return_X_y=True)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )

    model = make_pipeline(
        StandardScaler(),
        RidgeCV(alphas=[0.01, 0.1, 1.0, 10.0, 100.0]),
    )
    model.fit(X_train, y_train)

    predictions = model.predict(X_test)
    mae = mean_absolute_error(y_test, predictions)

    alpha = model.named_steps["ridgecv"].alpha_
    print(f"Chosen alpha: {alpha}")
    print(f"Mean absolute error: {mae:.4f} (in $100,000s, about ${mae * 100000:,.0f})")


if __name__ == "__main__":
    main()
