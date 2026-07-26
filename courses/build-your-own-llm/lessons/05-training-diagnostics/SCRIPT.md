# Locked narration

## 1. Name the useful win

This lesson is Train deep networks without superstition. Use initialization, activation statistics, gradient statistics, and update ratios to debug the learning process. Your finish line is concrete: Predict the loss of uniform initial predictions. We will build toward that result instead of memorizing a diagram.

## 2. Trace the invariant chain

Keep one pipeline in view: initial logits, then activation distribution, then gradient distribution, then update:data ratio, then validation curve. Each stage leaves an invariant you can test. When the output is wrong, inspect the first broken invariant instead of guessing at the whole model.

## 3. Explain the causal mechanism

Start with losses you can predict. Uniform predictions over V classes imply a cross-entropy near log(V). A much larger first loss suggests overconfident random logits. Fixing initialization makes the first optimization steps informative instead of spending them merely shrinking logits. Inspect distributions, not only the scalar loss. A falling loss can hide dead units, saturated tanh outputs, exploding gradients, or layers that barely update. Plot activations, gradients, parameter-to-gradient scale, and update-to-parameter ratios by layer.

## 4. Connect mechanism to code

Normalization is a tool, not absolution. BatchNorm stabilizes layer statistics using batch-dependent normalization during training and running statistics at inference. It helps optimization but introduces distinct train/eval behavior; later Transformer blocks commonly rely on LayerNorm-style normalization instead. Type the small version yourself. Print every important tensor shape, compare one result with a simpler reference, and refuse to scale a model that cannot pass a tiny controlled test.

## 5. Build, test, and debug

Build in this order. First, Intentionally initialize all weights to zero; inspect which symmetry prevents full learning. Next, Create activation and gradient histograms for every layer. Then, Compare naive, Kaiming-scaled, and normalized training starts. Stop and debug if you see Loss is improving, so assuming every layer is healthy, or Mixing training-mode and evaluation-mode BatchNorm behavior. You pass this lesson when you can predict the loss of uniform initial predictions, and explain why it works.
