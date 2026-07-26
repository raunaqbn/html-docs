# Trusted resources

## Core workshop
- [Karpathy · Neural Networks: Zero to Hero](https://www.youtube.com/playlist?list=PLAqhIrjkxbuWI23v9cThsA9GvCAUhRvKZ) — authoritative for the ten-video build sequence, chapter maps, and exercises.
- [nn-zero-to-hero](https://github.com/karpathy/nn-zero-to-hero) — notebooks and lecture summaries.
- [micrograd](https://github.com/karpathy/micrograd) — scalar autodiff reference implementation.
- [minBPE](https://github.com/karpathy/minbpe) — tokenizer reference and exercises.
- [build-nanogpt](https://github.com/karpathy/build-nanogpt) — commit-by-commit GPT-2 reproduction.

## Primary papers and official references
- [PyTorch tensors](https://docs.pytorch.org/tutorials/beginner/basics/tensorqs_tutorial.html) and [autograd](https://docs.pytorch.org/tutorials/beginner/basics/autogradqs_tutorial.html) — framework semantics.
- [Bengio et al. 2003](https://www.jmlr.org/papers/volume3/bengio03a/bengio03a.pdf) — embedding + MLP language-model lineage.
- [Kaiming initialization](https://arxiv.org/abs/1502.01852) and [Batch Normalization](https://arxiv.org/abs/1502.03167) — training scale and normalization.
- [WaveNet](https://arxiv.org/abs/1609.03499) — causal hierarchical receptive fields.
- [Attention Is All You Need](https://arxiv.org/abs/1706.03762) — Transformer architecture.

## Continuations
- [nanoGPT](https://github.com/karpathy/nanoGPT) — compact training and fine-tuning code.
- [nanochat](https://github.com/karpathy/nanochat) — optional end-to-end base-model-to-chat continuation.
- [Stanford CS336](https://stanford-cs336.github.io/spring2025/) — advanced systems assignments after the course gates.

## Evidence gaps and cautions
- Cloud prices, hardware throughput, and repository defaults change; verify them at run time.
- GPT-2 training data is not reproduced exactly by common open corpora, so loss comparisons have domain gaps.
- A base-model reproduction does not reproduce ChatGPT’s data, scale, safety systems, or post-training.
