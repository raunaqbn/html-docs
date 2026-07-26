# Locked narration

## 1. Name the useful win

This lesson is Build causal self-attention, then a Transformer. Derive masked weighted aggregation, add multiple heads, residual pathways, normalization, and feed-forward computation. Your finish line is concrete: Derive causal attention as content-dependent weighted aggregation. We will build toward that result instead of memorizing a diagram.

## 2. Trace the invariant chain

Keep one pipeline in view: token states, then queries + keys, then masked affinities, then softmax weights, then weighted values. Each stage leaves an invariant you can test. When the output is wrong, inspect the first broken invariant instead of guessing at the whole model.

## 3. Explain the causal mechanism

Attention is a communication mechanism. Each token emits a query describing what it seeks, a key describing what it offers, and a value carrying the information to aggregate. Query-key similarity creates data-dependent weights over allowed source positions. Causality is enforced before softmax. Future positions receive negative infinity in the affinity matrix, which turns into zero probability after softmax. The mask constrains information flow; it is not a post-processing filter on the output.

## 4. Connect mechanism to code

A Transformer block has two kinds of work. Multi-head attention communicates across positions. The feed-forward network computes independently at each position. Residual connections preserve an update path, and normalization manages scale. Stacking blocks alternates communication and computation. Type the small version yourself. Print every important tensor shape, compare one result with a simpler reference, and refuse to scale a model that cannot pass a tiny controlled test.

## 5. Build, test, and debug

Build in this order. First, Implement the progression: uniform average then learned weights then masked self-attention. Next, Assert that changing a future token cannot change an earlier output. Then, Combine heads in parallel and verify the final channel dimension. Stop and debug if you see Masking after softmax, or Scaling by the model width instead of head width. You pass this lesson when you can derive causal attention as content-dependent weighted aggregation, and explain why it works.
