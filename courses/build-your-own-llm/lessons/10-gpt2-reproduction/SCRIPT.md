# Locked narration

## 1. Name the useful win

This lesson is Scale the same loop into a G P T two reproduction. Implement the G P T two module, verify compatibility, make training fast, and run a measured, restartable experiment. Your finish line is concrete: Implement a G P T two-compatible module and load reference weights. We will build toward that result instead of memorizing a diagram.

## 2. Trace the invariant chain

Keep one pipeline in view: data shards, then B×T batches, then forward + loss, then backward + accumulate, then validate + checkpoint. Each stage leaves an invariant you can test. When the output is wrong, inspect the first broken invariant instead of guessing at the whole model.

## 3. Explain the causal mechanism

Compatibility is a powerful correctness test. Match the reference configuration and parameter layout, load a released checkpoint, and compare logits. This isolates architecture mistakes before expensive training begins. Make it correct, then make it fast. Overfit one batch first. Add mixed precision, compilation, fused attention, vocabulary-friendly dimensions, gradient accumulation, and distributed execution one at a time while checking that loss behavior remains plausible.

## 4. Connect mechanism to code

A training run is an experiment with recovery. Pin the code, data fingerprint, tokenizer, configuration, random seed, hardware, and library versions. Save optimizer and scheduler state with the model so interruption does not silently change the run. Type the small version yourself. Print every important tensor shape, compare one result with a simpler reference, and refuse to scale a model that cannot pass a tiny controlled test.

## 5. Build, test, and debug

Build in this order. First, Walk the build-nanogpt commits in order and record one invariant per commit. Next, Load G P T two weights and compare a small slice of logits. Then, Overfit one batch before enabling any performance feature. Stop and debug if you see Changing model code and performance code in the same step, or Comparing losses across different tokenizers or data distributions as if equivalent. You pass this lesson when you can implement a gpt-2-compatible module and load reference weights, and explain why it works.
