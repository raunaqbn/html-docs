# Locked narration

## 1. Name the useful win

This lesson is Evaluate honestly; add chat behavior deliberately. Separate validation loss, benchmark behavior, sampling choices, and post-training so the final system’s claims stay precise. Your finish line is concrete: Choose metrics that match base-model and assistant-stage claims. We will build toward that result instead of memorizing a diagram.

## 2. Trace the invariant chain

Keep one pipeline in view: validation loss, then task evaluation, then sampling policy, then supervised fine tuning data, then chat interface. Each stage leaves an invariant you can test. When the output is wrong, inspect the first broken invariant instead of guessing at the whole model.

## 3. Explain the causal mechanism

One metric cannot certify the whole system. Validation loss measures the model on held-out data from a defined distribution. Task evaluations probe selected capabilities. Human review catches qualitative failure modes. Report the dataset, tokenizer, prompt format, decoding settings, and uncertainty around every result. Sampling is a policy over fixed logits. Temperature rescales logits before softmax; K best truncates candidates. They change diversity and error rate at inference, but they do not improve the trained weights. Keep decoding settings fixed when comparing checkpoints.

## 4. Connect mechanism to code

Chat is a later data curriculum. A pretrained model continues documents. Supervised fine-tuning trains on instruction/response or conversation-formatted sequences. Preference-based stages can further shape behavior. The nanochat path is an optional full-stack continuation after the base model is understood. Type the small version yourself. Print every important tensor shape, compare one result with a simpler reference, and refuse to scale a model that cannot pass a tiny controlled test.

## 5. Build, test, and debug

Build in this order. First, Freeze a validation split and decoding configuration before comparing checkpoints. Next, Create a one-page model card with data, budget, metrics, known limits, and sample settings. Then, Run a temperature × K best grid and annotate diversity versus coherence. Stop and debug if you see Cherry-picking the best sample from many without disclosure, or Reporting benchmark scores without the exact evaluation harness. You pass this lesson when you can choose metrics that match base-model and assistant-stage claims, and explain why it works.
