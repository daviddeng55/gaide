"""Train a decision tree on the iris dataset, print its depth, and draw the tree."""

import matplotlib.pyplot as plt
from sklearn.datasets import load_iris
from sklearn.tree import DecisionTreeClassifier, plot_tree


def main():
    iris = load_iris()

    clf = DecisionTreeClassifier(random_state=42)
    clf.fit(iris.data, iris.target)

    print(f"Tree depth: {clf.get_depth()}")
    print(f"Number of leaves: {clf.get_n_leaves()}")

    fig, ax = plt.subplots(figsize=(16, 10))
    plot_tree(
        clf,
        feature_names=iris.feature_names,
        class_names=list(iris.target_names),
        filled=True,
        rounded=True,
        fontsize=9,
        ax=ax,
    )
    ax.set_title(f"Decision tree trained on iris (depth = {clf.get_depth()})")
    plt.tight_layout()
    plt.show()


if __name__ == "__main__":
    main()
