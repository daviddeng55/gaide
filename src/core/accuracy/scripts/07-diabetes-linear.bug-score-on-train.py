"""Predict diabetes progression with linear regression and plot predicted vs. real values."""

import matplotlib.pyplot as plt
import numpy as np
from sklearn.datasets import load_diabetes
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

# Palette
SURFACE = "#ffffff"
TEXT_PRIMARY = "#191919"
TEXT_SECONDARY = "#666666"
GRID = "#e6e6e6"
SERIES_1 = "#257de0"


def main():
    # Load data: 442 patients, 10 standardized baseline features,
    # target = disease progression one year after baseline.
    X, y = load_diabetes(return_X_y=True, as_frame=True)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )

    model = LinearRegression()
    model.fit(X_train, y_train)
    y_pred = model.predict(X_train)

    r2 = r2_score(y_train, y_pred)
    rmse = np.sqrt(mean_squared_error(y_train, y_pred))
    mae = mean_absolute_error(y_train, y_pred)

    print(f"Train samples: {len(X_train)}, test samples: {len(X_test)}")
    print(f"R^2:  {r2:.3f}")
    print(f"RMSE: {rmse:.2f}")
    print(f"MAE:  {mae:.2f}")
    print("\nCoefficients:")
    for name, coef in sorted(
        zip(X.columns, model.coef_), key=lambda t: abs(t[1]), reverse=True
    ):
        print(f"  {name:>4}: {coef:9.2f}")
    print(f"  intercept: {model.intercept_:.2f}")

    # Plot predicted vs. real
    fig, ax = plt.subplots(figsize=(7, 7), facecolor=SURFACE)
    ax.set_facecolor(SURFACE)

    lo = min(y_test.min(), y_pred.min()) - 10
    hi = max(y_test.max(), y_pred.max()) + 10

    # Perfect-prediction reference line
    ax.plot([lo, hi], [lo, hi], color=TEXT_SECONDARY, linewidth=1.5,
            linestyle="--", zorder=1)
    ax.annotate("perfect prediction (y = x)", xy=(hi, hi), xytext=(-6, -16),
                textcoords="offset points", ha="right", va="top",
                color=TEXT_SECONDARY, fontsize=9)

    ax.scatter(y_test, y_pred, s=48, color=SERIES_1, alpha=0.85,
               edgecolors=SURFACE, linewidths=1.5, zorder=2)

    ax.set_xlim(lo, hi)
    ax.set_ylim(lo, hi)
    ax.set_aspect("equal")

    ax.set_title("Diabetes progression: predicted vs. real (test set)",
                 color=TEXT_PRIMARY, fontsize=13, loc="left", pad=12)
    ax.set_xlabel("Real progression", color=TEXT_SECONDARY)
    ax.set_ylabel("Predicted progression", color=TEXT_SECONDARY)

    ax.text(0.02, 0.98,
            f"R² = {r2:.3f}\nRMSE = {rmse:.1f}\nMAE = {mae:.1f}",
            transform=ax.transAxes, va="top", ha="left",
            color=TEXT_PRIMARY, fontsize=10)

    # Recessive grid and axes
    ax.grid(True, color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color(GRID)
    ax.tick_params(colors=TEXT_SECONDARY, length=0)

    fig.tight_layout()
    plt.show()


if __name__ == "__main__":
    main()
