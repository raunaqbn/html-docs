# Learner contract: Build an LLM from First Principles

## Purpose
Build enough of the language-model stack personally that model behavior, loss curves, tensor-shape failures, and compute tradeoffs can be reasoned about instead of guessed.

## Finish line
- Implement and test a tokenizer, decoder-only Transformer, data loader, optimizer loop, checkpoint, evaluator, and sampler.
- Overfit one batch, train a small corpus, resume from a checkpoint, and explain every major tensor axis.
- Distinguish pretraining, decoding, supervised fine-tuning, and preference-based post-training.

## Starting point
- Comfortable writing basic Python functions and classes.
- Familiar with algebra, arrays, and a vague high-school-calculus notion of a derivative.
- PyTorch expertise is not assumed; tensor fluency is built in the course.

## Constraints
- Default path must work conceptually on a laptop and practically on CPU/MPS for tiny models.
- Cloud work requires a written budget and a tested tiny run first.
- Pages remain useful without YouTube access or audio.

## Exclusions
- Frontier-scale training, multimodal systems, production inference infrastructure, and full RLHF implementation.
