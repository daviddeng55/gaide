"""Cluster the Iris dataset with k-means and plot the clusters.

Requires: scikit-learn, matplotlib, numpy, pandas
Usage:    python main.py
"""

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.datasets import load_iris
from sklearn.decomposition import PCA
from sklearn.metrics import adjusted_rand_score, silhouette_score
from sklearn.preprocessing import StandardScaler

N_CLUSTERS = 3
RANDOM_STATE = 42

# Fixed categorical order (validated palette slots 1-3); marker shape is a
# secondary encoding so cluster identity never relies on color alone.
CLUSTER_COLORS = ["#257de0", "#f47230", "#00b894"]
CLUSTER_MARKERS = ["o", "s", "^"]
SURFACE = "#ffffff"
INK_PRIMARY = "#191919"
INK_SECONDARY = "#666666"
GRID = "#e6e6e6"


def style_axes(ax):
    ax.set_facecolor(SURFACE)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color(GRID)
    ax.tick_params(colors=INK_SECONDARY, labelsize=9)
    ax.xaxis.label.set_color(INK_SECONDARY)
    ax.yaxis.label.set_color(INK_SECONDARY)
    ax.grid(True, color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)


def plot_clusters(ax, points, labels, centers, xlabel, ylabel, title):
    for k in range(N_CLUSTERS):
        mask = labels == k
        ax.scatter(
            points[mask, 0],
            points[mask, 1],
            s=40,
            c=CLUSTER_COLORS[k],
            marker=CLUSTER_MARKERS[k],
            edgecolors=SURFACE,  # 2px-ish surface ring on overlapping marks
            linewidths=1.0,
            alpha=0.9,
            label=f"Cluster {k + 1} (n={mask.sum()})",
        )
    ax.scatter(
        centers[:, 0],
        centers[:, 1],
        s=180,
        c=INK_PRIMARY,
        marker="X",
        edgecolors=SURFACE,
        linewidths=1.5,
        label="Centroid",
        zorder=3,
    )
    style_axes(ax)
    ax.set_xlabel(xlabel)
    ax.set_ylabel(ylabel)
    ax.set_title(title, color=INK_PRIMARY, fontsize=11, loc="left")


def main():
    iris = load_iris()
    X = iris.data
    feature_names = iris.feature_names
    species = iris.target_names[iris.target]

    # Standardize so every feature contributes equally to distances.
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)

    kmeans = KMeans(n_clusters=N_CLUSTERS, n_init=10, random_state=RANDOM_STATE)
    labels = kmeans.fit_predict(X_scaled)

    # Report clustering quality and how clusters line up with true species.
    print(f"Inertia:            {kmeans.inertia_:.2f}")
    print(f"Silhouette score:   {silhouette_score(X_scaled, labels):.3f}")
    print(f"Adjusted Rand index vs. species: {adjusted_rand_score(iris.target, labels):.3f}")
    print("\nCluster vs. species:")
    print(pd.crosstab(
        pd.Series(labels + 1, name="Cluster"),
        pd.Series(species, name="Species"),
    ))

    centers_original = scaler.inverse_transform(kmeans.cluster_centers_)
    print("\nCluster centers (original units, cm):")
    print(pd.DataFrame(
        centers_original,
        columns=feature_names,
        index=[f"Cluster {k + 1}" for k in range(N_CLUSTERS)],
    ).round(2))

    # 2-D views: PCA of all four features, and the raw petal measurements.
    pca = PCA(n_components=2, random_state=RANDOM_STATE)
    X_pca = pca.fit_transform(X_scaled)
    centers_pca = pca.transform(kmeans.cluster_centers_)
    var = pca.explained_variance_ratio_ * 100

    petal_idx = [2, 3]  # petal length, petal width
    X_petal = X[:, petal_idx]
    centers_petal = centers_original[:, petal_idx]

    fig, axes = plt.subplots(1, 2, figsize=(13, 5.5), facecolor=SURFACE)
    plot_clusters(
        axes[0], X_pca, labels, centers_pca,
        f"PC1 ({var[0]:.1f}% of variance)",
        f"PC2 ({var[1]:.1f}% of variance)",
        "PCA projection of all four features",
    )
    plot_clusters(
        axes[1], X_petal, labels, centers_petal,
        "Petal length (cm)", "Petal width (cm)",
        "Petal length vs. petal width",
    )

    handles, legend_labels = axes[0].get_legend_handles_labels()
    legend = fig.legend(
        handles, legend_labels,
        loc="upper center", ncol=N_CLUSTERS + 1, frameon=False,
        bbox_to_anchor=(0.5, 0.93), fontsize=9,
    )
    for text in legend.get_texts():
        text.set_color(INK_SECONDARY)

    fig.suptitle(
        f"K-means clustering of the Iris dataset (k={N_CLUSTERS})",
        color=INK_PRIMARY, fontsize=14, x=0.01, ha="left",
    )
    fig.tight_layout(rect=(0, 0, 1, 0.88))
    fig.savefig("iris_kmeans_clusters.png", dpi=150, facecolor=SURFACE)
    print("\nSaved plot to iris_kmeans_clusters.png")
    plt.show()


if __name__ == "__main__":
    main()
