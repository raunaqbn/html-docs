# Locked narration

## 1. Name the useful win

This lesson is Learn representations with an M L P. Replace literal token identities with embeddings, concatenate context, and learn nonlinear features without corrupting evaluation. Your finish line is concrete: Explain an embedding lookup as learned row selection. We will build toward that result instead of memorizing a diagram.

## 2. Trace the invariant chain

Keep one pipeline in view: token ids, then embedding vectors, then flattened context, then tanh hidden state, then vocabulary logits. Each stage leaves an invariant you can test. When the output is wrong, inspect the first broken invariant instead of guessing at the whole model.

## 3. Explain the causal mechanism

Embeddings make similarity learnable. A token id has no geometry. An embedding table maps each id to a vector whose coordinates are changed by gradient descent. Tokens useful in similar contexts can acquire nearby representations. Context is a tensor transformation. For context length three and embedding width C, lookup produces [B, 3, C], flattening produces [B, 3C], and the output layer returns [B, vocab]. Losing track of one axis usually produces a model that runs but means something else.

## 4. Connect mechanism to code

Evaluation is a decision protocol. Train data fits parameters. Validation data chooses hyperparameters and architecture. Test data estimates the final selected system once. Repeatedly consulting test loss turns it into another validation set. Type the small version yourself. Print every important tensor shape, compare one result with a simpler reference, and refuse to scale a model that cannot pass a tiny controlled test.

## 5. Build, test, and debug

Build in this order. First, Compute every tensor shape on paper before running the notebook. Next, Overfit one mini-batch, then restore the real data loader. Then, Sweep embedding width, hidden width, and learning rate using validation loss. Stop and debug if you see A starting loss far above -log(1 / vocab), or A training loss that improves while validation degrades. You pass this lesson when you can explain an embedding lookup as learned row selection, and explain why it works.
