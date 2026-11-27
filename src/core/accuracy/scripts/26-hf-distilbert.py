"""Fine-tune distilbert-base-uncased on a small subset of IMDB using the HF Trainer.

Requirements: transformers, datasets, torch, numpy (accelerate is required by Trainer).
"""

import inspect

import numpy as np
from datasets import load_dataset
from transformers import (
    AutoModelForSequenceClassification,
    AutoTokenizer,
    DataCollatorWithPadding,
    Trainer,
    TrainingArguments,
    set_seed,
)

MODEL_NAME = "distilbert-base-uncased"
TRAIN_SIZE = 2000
EVAL_SIZE = 500
MAX_LENGTH = 256
SEED = 42
OUTPUT_DIR = "./distilbert-imdb-small"


def main():
    set_seed(SEED)

    # IMDB splits are sorted by label, so shuffle before taking a subset.
    raw = load_dataset("imdb")
    train_ds = raw["train"].shuffle(seed=SEED).select(range(TRAIN_SIZE))
    eval_ds = raw["test"].shuffle(seed=SEED).select(range(EVAL_SIZE))

    tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)

    def tokenize(batch):
        return tokenizer(batch["text"], truncation=True, max_length=MAX_LENGTH)

    train_ds = train_ds.map(tokenize, batched=True, remove_columns=["text"])
    eval_ds = eval_ds.map(tokenize, batched=True, remove_columns=["text"])

    id2label = {0: "NEGATIVE", 1: "POSITIVE"}
    label2id = {v: k for k, v in id2label.items()}
    model = AutoModelForSequenceClassification.from_pretrained(
        MODEL_NAME, num_labels=2, id2label=id2label, label2id=label2id
    )

    def compute_metrics(eval_pred):
        logits, labels = eval_pred
        preds = np.argmax(logits, axis=-1)
        return {"accuracy": float((preds == labels).mean())}

    # "evaluation_strategy" was renamed to "eval_strategy" in newer transformers.
    ta_params = inspect.signature(TrainingArguments.__init__).parameters
    strategy_key = "eval_strategy" if "eval_strategy" in ta_params else "evaluation_strategy"

    training_args = TrainingArguments(
        output_dir=OUTPUT_DIR,
        learning_rate=2e-5,
        per_device_train_batch_size=16,
        per_device_eval_batch_size=32,
        num_train_epochs=2,
        weight_decay=0.01,
        warmup_ratio=0.1,
        logging_steps=25,
        save_strategy="epoch",
        save_total_limit=1,
        load_best_model_at_end=True,
        metric_for_best_model="accuracy",
        report_to="none",
        seed=SEED,
        **{strategy_key: "epoch"},
    )

    trainer_kwargs = dict(
        model=model,
        args=training_args,
        train_dataset=train_ds,
        eval_dataset=eval_ds,
        data_collator=DataCollatorWithPadding(tokenizer=tokenizer),
        compute_metrics=compute_metrics,
    )
    # "tokenizer" was replaced by "processing_class" in newer transformers.
    trainer_params = inspect.signature(Trainer.__init__).parameters
    if "processing_class" in trainer_params:
        trainer_kwargs["processing_class"] = tokenizer
    else:
        trainer_kwargs["tokenizer"] = tokenizer

    trainer = Trainer(**trainer_kwargs)

    trainer.train()
    metrics = trainer.evaluate()
    print("Final evaluation:", metrics)

    trainer.save_model(OUTPUT_DIR)
    tokenizer.save_pretrained(OUTPUT_DIR)

    # Quick sanity check on a couple of examples.
    samples = [
        "This movie was absolutely wonderful, I loved every minute of it.",
        "A dull, boring mess. I want my two hours back.",
    ]
    inputs = tokenizer(samples, return_tensors="pt", padding=True, truncation=True).to(
        trainer.model.device
    )
    trainer.model.eval()
    import torch

    with torch.no_grad():
        preds = trainer.model(**inputs).logits.argmax(dim=-1).tolist()
    for text, p in zip(samples, preds):
        print(f"{id2label[p]:>8}: {text}")


if __name__ == "__main__":
    main()
