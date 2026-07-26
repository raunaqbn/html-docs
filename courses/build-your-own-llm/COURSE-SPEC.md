# Course specification: Build an LLM from First Principles

## Learning problem
Learners can often follow a GPT implementation while lacking a reliable causal model of gradients, tensor shapes, language-model loss, attention, tokenization, training health, and evaluation. That gap makes copied systems hard to debug and expensive experiments easy to misread.

## Learner and finish line
Python programmers with basic algebra and a vague recollection of calculus. From a blank repository, they can implement, train, evaluate, and explain a small decoder-only language model and can map each component to a GPT-2-shaped system without pretending that scale or assistant behavior comes for free.

## Learner journeys
1. As a builder, I want every abstraction reduced to a testable mechanism, so I can debug failures without guessing.
2. As a compute-conscious learner, I want CPU, single-GPU, and cluster lanes, so I can progress without an accidental cloud bill.
3. As a model evaluator, I want claims tied to a metric, dataset, and decoding policy, so I can report results honestly.

## Teaching decisions
- Preserve all ten Karpathy playlist videos, but reorder work by prerequisite.
- Require prediction before explanation and a build gate after each source.
- Use scalar autograd before PyTorch autograd, a bigram before an MLP, hierarchy before attention, and a tiny run before GPT-2 systems work.
- Keep base-model pretraining, sampling policy, SFT, and preference optimization as distinct stages.
- Treat tensor shape annotations, one-batch overfitting, reference compatibility, and checkpoint recovery as recurring invariants.

## Artifact decisions
- Pages are searchable technical references with code-shaped compasses, failure signatures, labs, and citations.
- Silent deterministic HTML motion studies teach sequence and spatial causality without duplicating prose.
- YouTube videos remain linked primary workshops; no remote media is required for the page to render.
- Two diagnostic checks per lesson measure application or discrimination; build gates carry mastery evidence.

## Evidence and uncertainty
- Frozen snapshot: 14 primary or authoritative source files and 125 evidence chunks.
- GPT-2 reproduction cost and timing are hardware- and date-dependent; the course never promises a fixed price or runtime.
- nanochat and CS336 are stretch continuations, not prerequisites.
- The course teaches a decoder-only text model; multimodal models and production safety operations are excluded.

## Assessment decisions
- Final demonstration: implement a small model, overfit one batch, train on a held-out split, resume a checkpoint, generate with fixed decoding settings, and explain every major tensor axis.
- Each lesson has one objective-level mastery record and one changed-surface transfer task.
- Video completion and correct guesses do not update mastery state.

## Accessibility and delivery
- Private preview, responsive single-column fallback, keyboard-operable checks, high contrast, reduced-motion support, semantic headings, and no audio dependency.

## Exclusions
- Frontier-scale distributed pretraining, multimodal tokenization, production serving, RL infrastructure, safety policy design, and claims of ChatGPT equivalence.

## Open decisions
- Learner-specific hardware lane and corpus choice can be selected after the orientation gate without changing the curriculum spine.
