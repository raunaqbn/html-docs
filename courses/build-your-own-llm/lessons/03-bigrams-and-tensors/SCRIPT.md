# Locked narration

## 1. Name the useful win

This lesson is Turn text into a probabilistic machine. Build the smallest complete language model twice—first with counts, then with a one-layer neural network. Your finish line is concrete: Construct training pairs for next-token prediction. We will build toward that result instead of memorizing a diagram.

## 2. Trace the invariant chain

Keep one pipeline in view: token pairs, then count or score matrix, then softmax probabilities, then negative log likelihood, then categorical sampling. Each stage leaves an invariant you can test. When the output is wrong, inspect the first broken invariant instead of guessing at the whole model.

## 3. Explain the causal mechanism

Language modeling is conditional prediction. Given a context, the model returns a distribution over the next token. A bigram uses one previous character; the same train/evaluate/sample loop survives when the context and network become much larger. Counts and a linear neural model meet at the same interface. The count model normalizes observed transition counts. The neural version indexes a row of weights, interprets it as logits, applies softmax, and optimizes negative log likelihood. Their parameterization differs; their probabilistic contract is the same.

## 4. Connect mechanism to code

Tensor shape is part of the program. Batch, time, and vocabulary axes carry meaning. Broadcasting is useful only when the aligned dimensions mean what you think they mean. Write shapes beside every intermediate until you can predict them. Type the small version yourself. Print every important tensor shape, compare one result with a simpler reference, and refuse to scale a model that cannot pass a tiny controlled test.

## 5. Build, test, and debug

Build in this order. First, Train count-based bigram and trigram models on the same split. Next, Implement row normalization once with loops and once with broadcasting. Then, Replace explicit one-hot vectors with direct weight indexing. Stop and debug if you see Normalizing the entire matrix instead of each context row, or Taking log of exact zero probabilities without smoothing. You pass this lesson when you can construct training pairs for next-token prediction, and explain why it works.
