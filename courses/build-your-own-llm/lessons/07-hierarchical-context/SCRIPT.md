# Locked narration

## 1. Name the useful win

This lesson is Grow the model’s receptive field. Use hierarchical grouping to deepen the network, manage tensor shapes, and see why architecture changes how context can interact. Your finish line is concrete: Compute receptive field growth across hierarchical layers. We will build toward that result instead of memorizing a diagram.

## 2. Trace the invariant chain

Keep one pipeline in view: token window, then pairwise grouping, then local features, then deeper grouping, then wide-context prediction. Each stage leaves an invariant you can test. When the output is wrong, inspect the first broken invariant instead of guessing at the whole model.

## 3. Explain the causal mechanism

Depth can aggregate context progressively. Instead of flattening the entire context at once, group adjacent positions, transform them, then group again. Each level summarizes a larger receptive field while preserving a structured path for local interactions. Shape discipline becomes architecture discipline. A [B,T,C] tensor can become [B,T/n,Cn] when n consecutive positions are flattened. The operation is simple; consistently preserving batch, time, and channel meanings across layers is the real work.

## 4. Connect mechanism to code

The WaveNet connection is conceptual. The lecture’s tree-like hierarchy resembles the receptive-field growth of causal dilated convolution. The paper’s convolutional implementation is more efficient and includes additional architectural details; do not claim the educational model is a full reproduction. Type the small version yourself. Print every important tensor shape, compare one result with a simpler reference, and refuse to scale a model that cannot pass a tiny controlled test.

## 5. Build, test, and debug

Build in this order. First, Draw the receptive field of one output after each grouping layer. Next, Print shapes after every module in the network. Then, Compare parameter count and validation loss against the flat-context M L P. Stop and debug if you see Treating a reshape as harmless when it changes which positions are adjacent, or Claiming architectural equivalence from a shared receptive-field idea. You pass this lesson when you can compute receptive field growth across hierarchical layers, and explain why it works.
