# Locked narration

## 1. Name the useful win

This lesson is Become a tensor backpropagation debugger. Derive gradients through cross-entropy, linear layers, tanh, BatchNorm, and embeddings—then compare with autograd. Your finish line is concrete: Derive a vector-Jacobian product without materializing the full Jacobian. We will build toward that result instead of memorizing a diagram.

## 2. Trace the invariant chain

Keep one pipeline in view: loss seed, then softmax + negative log likelihood, then linear transpose, then elementwise derivative, then scatter-add to embeddings. Each stage leaves an invariant you can test. When the output is wrong, inspect the first broken invariant instead of guessing at the whole model.

## 3. Explain the causal mechanism

Backprop computes products, not giant Jacobians. For each operation, the upstream gradient is multiplied by the operation’s local Jacobian. Efficient code uses algebra and tensor operations to form that product directly instead of constructing the Jacobian matrix. Broadcasting has a backward rule. If a value was broadcast across a dimension during the forward pass, its gradient must sum across that dimension on the way back. Shape reconstruction is part of the derivative.

## 4. Connect mechanism to code

Gradient checking turns derivation into engineering. Compare each manual gradient to the autograd result using a strict tolerance. A mismatch should name the operation and shape. This isolates bugs far better than staring at final loss. Type the small version yourself. Print every important tensor shape, compare one result with a simpler reference, and refuse to scale a model that cannot pass a tiny controlled test.

## 5. Build, test, and debug

Build in this order. First, Derive and implement each local backward rule in a separate notebook cell. Next, Write a cmp(name, manual, autograd) helper reporting max absolute difference. Then, Finish with a fused cross-entropy gradient and compare it to the expanded path. Stop and debug if you see Returning a gradient with the broadcasted output shape, or Forgetting transposes in matrix products. You pass this lesson when you can derive a vector-jacobian product without materializing the full jacobian, and explain why it works.
