# Locked narration

## 1. Name the useful win

This lesson is Build backpropagation from scalar values. Make a tiny reverse-mode autodiff engine so gradients stop feeling like hidden framework magic. Your finish line is concrete: Represent a computation as a directed acyclic graph. We will build toward that result instead of memorizing a diagram.

## 2. Trace the invariant chain

Keep one pipeline in view: forward values, then local derivatives, then reverse topological order, then gradient accumulation, then parameter update. Each stage leaves an invariant you can test. When the output is wrong, inspect the first broken invariant instead of guessing at the whole model.

## 3. Explain the causal mechanism

A gradient answers a local counterfactual. For a scalar output, each parameter gradient measures the first-order change in that output for a tiny change in the parameter. Backpropagation reuses local derivatives so the same question can be answered for every upstream value efficiently. The graph is the memory of the forward pass. Each Value stores its data, parents, operation, gradient, and a local backward rule. A topological ordering guarantees that a node receives downstream gradient contributions before it sends its own contribution to its parents.

## 4. Connect mechanism to code

Accumulation is not optional. When one value influences the output along multiple paths, those path contributions add. Assignment silently loses paths; plus equals is the essential behavior. PyTorch follows the same accumulation idea, which is why training loops clear gradients between steps. Type the small version yourself. Print every important tensor shape, compare one result with a simpler reference, and refuse to scale a model that cannot pass a tiny controlled test.

## 5. Build, test, and debug

Build in this order. First, Implement +, *, tanh, exp, pow, and a backward() topological traversal. Next, Check each derivative against a finite-difference estimate. Then, Add Neuron, Layer, and M L P modules with a parameters() method. Stop and debug if you see Overwriting gradients instead of accumulating, or Updating parameters before every gradient is complete. You pass this lesson when you can represent a computation as a directed acyclic graph, and explain why it works.
