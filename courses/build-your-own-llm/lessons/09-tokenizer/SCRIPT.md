# Locked narration

## 1. Name the useful win

This lesson is Build the tokenizer as a separate learned system. Start from UTF-8 bytes, train byte-pair merges, and make encode/decode behavior explicit and testable. Your finish line is concrete: Explain the boundary between tokenizer training and model training. We will build toward that result instead of memorizing a diagram.

## 2. Trace the invariant chain

Keep one pipeline in view: Unicode text, then UTF-8 bytes, then pair counts, then ranked merges, then token ids. Each stage leaves an invariant you can test. When the output is wrong, inspect the first broken invariant instead of guessing at the whole model.

## 3. Explain the causal mechanism

Tokenization is not a neural layer. The tokenizer has its own corpus, training algorithm, vocabulary, and serialization. The Transformer consumes integer ids; it does not learn the byte-pair merge table through backpropagation. byte pair encoding repeatedly compresses frequent adjacent pairs. Begin with byte ids. Count adjacent pairs, merge the most frequent pair into a new id, and repeat until the target vocabulary size. Encoding must replay learned merges by rank, not retrain them on each input.

## 4. Connect mechanism to code

Round-trip correctness is the first invariant. For ordinary text, decode(encode(text)) should reproduce the input bytes. Special tokens require an explicit policy because interpreting a literal string as a control token can change behavior. Type the small version yourself. Print every important tensor shape, compare one result with a simpler reference, and refuse to scale a model that cannot pass a tiny controlled test.

## 5. Build, test, and debug

Build in this order. First, Implement get_stats and merge without reading the solution. Next, Train a 512-token vocabulary on a small multilingual corpus. Then, Measure compression ratio and inspect the first twenty learned merges. Stop and debug if you see Counting overlapping pairs inconsistently between training and encoding, or Applying merges in arbitrary dictionary order instead of learned rank. You pass this lesson when you can explain the boundary between tokenizer training and model training, and explain why it works.
