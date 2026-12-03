// Decide's words, the same on the card and in Gaide's window: the question for each setting, and what each level asks.
export const SETTING_QUESTION: Record<string, string> = {
  lr: "How big a step (the learning rate)?",
  epochs: "How many epochs?",
  batch_size: "How many examples at once (batch size)?",
  test_size: "How much test data to keep back?",
  dropout: "How much dropout?",
};

export const DECIDE_ASK = {
  choices: "Pick each setting. Gaide puts your picks in the request.",
  gaps: "Fill the gaps in Gaide's request. The list says what it still needs.",
  write: "Write the request yourself: what to build, and what the next steps need.",
} as const;
