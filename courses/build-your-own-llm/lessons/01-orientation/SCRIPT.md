# Locked narration

## 1. Name the useful win

This lesson is Define the machine before you build it. Turn “build an LLM” into a ladder of testable artifacts: scalar autograd, a character model, a Transformer, then a budgeted training run. Your finish line is concrete: Distinguish a toy language model, a pretrained base model, and a chat assistant. We will build toward that result instead of memorizing a diagram.

## 2. Trace the invariant chain

Keep one pipeline in view: text becomes tokens, then a network predicts the next token, then loss becomes gradients, then an optimizer changes weights, then evaluation decides what survives. Each stage leaves an invariant you can test. When the output is wrong, inspect the first broken invariant instead of guessing at the whole model.

## 3. Explain the causal mechanism

The finish line is behavior, not parameter count. A useful first build is small enough to inspect. You should be able to overfit one batch, trace tensor shapes, sample text, and explain why the loss moves. G P T two-scale reproduction is a later systems exercise, not proof that the fundamentals are understood. Three different things are often called “an LLM”. A base model predicts continuations from pretraining data. Supervised fine-tuning changes the dataset and behavior. Preference or reinforcement stages further shape responses. This course builds the base-model mechanism first and labels assistant training as a separate extension.

## 4. Connect mechanism to code

Pick a compute lane now. The CPU lane trains tiny character or byte models. The single-GPU lane scales the same code to a compact Transformer. The cluster lane reproduces G P T two-style throughput work. The concepts are shared; the batch size, model width, dataset, and runtime are not. Type the small version yourself. Print every important tensor shape, compare one result with a simpler reference, and refuse to scale a model that cannot pass a tiny controlled test.

## 5. Build, test, and debug

Build in this order. First, Create a repository with data.py, model.py, train.py, sample.py, and tests/. Next, Write down your lane: CPU, single GPU, or cluster. Then, Set one observable finish line: “generate 200 tokens after training and explain every tensor shape.” Stop and debug if you see Starting with G P T two optimization before a tiny model can overfit one batch, or Calling a pretrained checkpoint “from scratch”. You pass this lesson when you can distinguish a toy language model, a pretrained base model, and a chat assistant, and explain why it works.
