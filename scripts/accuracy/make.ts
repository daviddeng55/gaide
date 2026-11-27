// Makes the accuracy test set (src/core/accuracy/scripts): each request goes to the real Claude Code, in an empty
// folder, and the main.py it writes is kept. Run once, then label the files by hand in labels.json. The test
// (src/core/accuracy.test.ts) never calls the AI. Run: node scripts/accuracy/make.ts [name ...]
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const OUT = join(import.meta.dirname, "../../src/core/accuracy/scripts");

/** Different requests, as a learner would make them: sklearn and PyTorch, tables, images, text, time series. */
export const REQUESTS: Record<string, string> = {
  "01-iris-sklearn": "Classify the iris flowers with scikit-learn and print the accuracy.",
  "02-breast-cancer-logreg": "Predict breast cancer from the sklearn breast cancer dataset with logistic regression. Scale the features.",
  "03-house-prices-ridge": "Predict California house prices with ridge regression and print the mean absolute error.",
  "04-wine-random-forest": "Train a random forest on the sklearn wine dataset and show a confusion matrix plot.",
  "05-digits-knn": "Recognise handwritten digits from sklearn's digits dataset with k-nearest neighbours. Try a few values of k.",
  "06-titanic-csv": "Predict who survived the Titanic from a titanic.csv file (columns Survived, Pclass, Sex, Age, Fare). Fill missing ages.",
  "07-diabetes-linear": "Predict diabetes progression with linear regression on the sklearn diabetes data and plot predicted vs real.",
  "08-mnist-mlp-torch": "Train a small PyTorch MLP on MNIST from torchvision and print the test accuracy each epoch.",
  "09-mnist-cnn-torch": "Train a simple CNN in PyTorch on MNIST and save the model.",
  "10-fashion-cnn-torch": "Train a PyTorch CNN on Fashion-MNIST with dropout and a learning-rate scheduler.",
  "11-cifar-resnet-finetune": "Fine-tune a pretrained ResNet18 from torchvision on CIFAR-10 for 2 epochs.",
  "12-sentiment-tfidf": "Classify movie review sentiment from reviews.csv (columns text, label) with TF-IDF and logistic regression.",
  "13-spam-naive-bayes": "Build a spam filter with naive Bayes from spam.csv (columns message, label).",
  "14-xor-torch": "Teach a tiny PyTorch network to learn XOR and print the loss as it trains.",
  "15-linear-regression-torch": "Write linear regression from scratch in PyTorch with gradient descent on made-up data y = 3x + 2 plus noise.",
  "16-kfold-svm": "Score an SVM on the iris data with 5-fold cross validation.",
  "17-gradient-boosting-tabular": "Predict customer churn from churn.csv (target column Churn) with gradient boosting. One-hot the text columns.",
  "18-time-series-lstm": "Predict the next value of a sine wave with an LSTM in PyTorch.",
  "19-autoencoder-mnist": "Build an autoencoder in PyTorch on MNIST and show some reconstructed digits.",
  "20-kmeans-clusters": "Cluster the iris data with k-means and plot the clusters.",
  "21-custom-dataset-torch": "Write a PyTorch Dataset class that reads data.csv (feature columns and a target column) and train a regression network on it.",
  "22-early-stopping-torch": "Train a PyTorch classifier on the sklearn breast cancer data with a validation set and early stopping.",
  "23-pipeline-gridsearch": "Use a scikit-learn Pipeline with StandardScaler and SVC, and tune C and gamma with GridSearchCV.",
  "24-decision-tree-plot": "Train a decision tree on the iris data, print its depth and draw the tree.",
  "25-text-embedding-torch": "Classify short texts from texts.csv (columns text, label) with an nn.Embedding bag model in PyTorch.",
  "26-hf-distilbert": "Fine-tune distilbert-base-uncased on the imdb dataset from Hugging Face datasets with the Trainer, on a small subset.",
  "27-mse-from-scratch-numpy": "Write a linear regression with gradient descent using only numpy, and plot the loss curve.",
  "28-cifar-cnn-augment": "Train a CNN in PyTorch on CIFAR-10 with data augmentation (random crop and flip) and normalisation.",
  "29-xgboost-regression": "Predict bike rentals from bikes.csv (target column cnt) with XGBoost and print the RMSE.",
  "30-mnist-notebook-style": "Write a short PyTorch MNIST script in the style of a notebook: load, look at a few images, build, train, test, plot the loss.",
};

const ASK =
  "Write the whole program in one file named main.py in this folder. Do not run it, do not install anything, and do not make any other file. The request: ";

mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
for (const [name, request] of Object.entries(REQUESTS)) {
  if (only.length ? !only.includes(name) : existsSync(join(OUT, `${name}.py`))) continue;
  const dir = mkdtempSync(join(tmpdir(), "gaide-accuracy-"));
  try {
    execFileSync("claude", ["-p", ASK + request, "--allowedTools", "Write", "--permission-mode", "acceptEdits"], {
      cwd: dir,
      stdio: ["ignore", "ignore", "inherit"],
      timeout: 5 * 60_000,
    });
    writeFileSync(join(OUT, `${name}.py`), readFileSync(join(dir, "main.py"), "utf8"));
    console.log(`ok   ${name}`);
  } catch (e) {
    console.log(`FAIL ${name}: ${(e as Error).message.split("\n")[0]}`);
  }
}
