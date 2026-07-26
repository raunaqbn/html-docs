import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const root = new URL('.', import.meta.url).pathname
const publishedVideos = await readFile(join(root, 'video-publication.json'), 'utf8')
  .then((value) => JSON.parse(value))
  .catch(() => ({}))
const evidence = {
  playlistIntro: 'ev_0a9c8a2be1259dd831c9',
  playlistEarly: 'ev_89f06e52f0461152c8d3',
  playlistTraining: 'ev_9181ce75364185d9042b',
  playlistBackprop: 'ev_3ff28e0410ad38fc83b2',
  playlistTransformer: 'ev_4ca062937d79808b191f',
  playlistPipeline: 'ev_c98e949f4e94d9c2ab7a',
  playlistTokenizer: 'ev_69a066b80a6c5222b0aa',
  playlistGpt2: 'ev_cbff00a40ec78f6b9469',
  micrograd: 'ev_a7f5d7e6af731c1c980b',
  torchAutograd: 'ev_f49dba4cb48bf7ec527f',
  torchTensors: 'ev_b8f2e6e185150559a880',
  papersAttention: 'ev_5deb0a7894ae160c9384',
  papersTraining: 'ev_56a488f3acdc4fd47dc8',
  papersWaveNet: 'ev_c3df373399abb1146242',
  minbpe: 'ev_0ff37a2e8aefe128f33b',
  buildNanoGpt: 'ev_595344e0b1cb01a5f986',
  nanoGpt: 'ev_9d01799d5671855fd480',
  nanoGptRepro: 'ev_a14e7412d07bf1f6c6c3',
  nanoGptInference: 'ev_5072864ec026b5b95c7a',
  nanochat: 'ev_1219445d15f2f3af28de',
  nanochatResearch: 'ev_df8932cbfdd1abcd5390',
  trainingRecipe: 'ev_d83e255fd3ecc25328f9',
  trainingRecipeRegularize: 'ev_26ad5c841af2beb2941a',
  cs336: 'ev_b757f4f5d01b6a65a508',
}

const sources = {
  playlist: ['Karpathy · Neural Networks: Zero to Hero', 'https://www.youtube.com/playlist?list=PLAqhIrjkxbuWI23v9cThsA9GvCAUhRvKZ'],
  zeroRepo: ['Zero to Hero notebooks and exercises', 'https://github.com/karpathy/nn-zero-to-hero'],
  micrograd: ['micrograd source', 'https://github.com/karpathy/micrograd'],
  torchAutograd: ['PyTorch · Automatic differentiation', 'https://docs.pytorch.org/tutorials/beginner/basics/autogradqs_tutorial.html'],
  torchTensors: ['PyTorch · Tensors', 'https://docs.pytorch.org/tutorials/beginner/basics/tensorqs_tutorial.html'],
  bengio: ['Bengio et al. · A Neural Probabilistic Language Model', 'https://www.jmlr.org/papers/volume3/bengio03a/bengio03a.pdf'],
  kaiming: ['He et al. · Delving Deep into Rectifiers', 'https://arxiv.org/abs/1502.01852'],
  batchnorm: ['Ioffe & Szegedy · Batch Normalization', 'https://arxiv.org/abs/1502.03167'],
  recipe: ['Karpathy · A Recipe for Training Neural Networks', 'https://karpathy.github.io/2019/04/25/recipe/'],
  wavenet: ['van den Oord et al. · WaveNet', 'https://arxiv.org/abs/1609.03499'],
  attention: ['Vaswani et al. · Attention Is All You Need', 'https://arxiv.org/abs/1706.03762'],
  gptLecture: ['Karpathy · Let’s build GPT', 'https://www.youtube.com/watch?v=kCc8FmEb1nY'],
  minbpe: ['minBPE source and exercises', 'https://github.com/karpathy/minbpe'],
  tokenizerLecture: ['Karpathy · Let’s build the GPT Tokenizer', 'https://www.youtube.com/watch?v=zduSFxRajkE'],
  buildNanoGpt: ['build-nanogpt commit-by-commit source', 'https://github.com/karpathy/build-nanogpt'],
  gpt2Lecture: ['Karpathy · Let’s reproduce GPT-2 (124M)', 'https://www.youtube.com/watch?v=l8pRSuU81PU'],
  nanoGpt: ['nanoGPT', 'https://github.com/karpathy/nanoGPT'],
  nanochat: ['nanochat end-to-end system', 'https://github.com/karpathy/nanochat'],
  stateOfGpt: ['Karpathy · State of GPT', 'https://www.youtube.com/watch?v=bZQun8Y4L2A'],
  cs336: ['Stanford CS336 · Language Modeling from Scratch', 'https://stanford-cs336.github.io/spring2025/'],
}

const videos = [
  ['01', 'Backpropagation + micrograd', 'VMj-3S1tku0', 'Scalar derivatives → a trained MLP'],
  ['02', 'Language modeling + makemore', 'PaCmpygFfXo', 'Counts, tensors, NLL, sampling'],
  ['03', 'makemore: MLP', 'TCH_1BHY58I', 'Embeddings, splits, learning rate'],
  ['04', 'Activations, gradients, BatchNorm', 'P6sfmUTpUmc', 'Make training observable'],
  ['05', 'Becoming a Backprop Ninja', 'q8SA3rM6ckI', 'Derive the tensor backward pass'],
  ['06', 'Building a WaveNet', 't3YJ5hKiMQ0', 'Grow context hierarchically'],
  ['07', 'Build GPT from scratch', 'kCc8FmEb1nY', 'Attention → Transformer'],
  ['08', 'State of GPT', 'bZQun8Y4L2A', 'Pretraining → assistant pipeline'],
  ['09', 'Build the GPT Tokenizer', 'zduSFxRajkE', 'UTF-8 + byte-pair encoding'],
  ['10', 'Reproduce GPT-2 (124M)', 'l8pRSuU81PU', 'The systems capstone'],
]

const lessons = [
  {
    id: 'orientation',
    slug: 'orientation',
    module: 'The build contract',
    moduleId: 'contract',
    title: 'Define the machine before you build it',
    summary: 'Turn “build an LLM” into a ladder of testable artifacts: scalar autograd, a character model, a Transformer, then a budgeted training run.',
    duration: '35–50 min',
    watch: ['Course overview', 'https://www.youtube.com/playlist?list=PLAqhIrjkxbuWI23v9cThsA9GvCAUhRvKZ', 'Skim the ten-video sequence; do not start the GPT-2 capstone yet.'],
    evidenceIds: [evidence.playlistIntro, evidence.buildNanoGpt, evidence.nanochat],
    dependencies: ['nn-zero-to-hero.md', 'build-nanogpt.md', 'nanochat.md'],
    objectives: [
      'Distinguish a toy language model, a pretrained base model, and a chat assistant.',
      'Choose a capstone tier that matches available compute.',
      'Explain the course’s recurring training loop in one minute.',
    ],
    model: ['text becomes tokens', 'a network predicts the next token', 'loss becomes gradients', 'an optimizer changes weights', 'evaluation decides what survives'],
    explain: [
      ['The finish line is behavior, not parameter count', 'A useful first build is small enough to inspect. You should be able to overfit one batch, trace tensor shapes, sample text, and explain why the loss moves. GPT-2-scale reproduction is a later systems exercise, not proof that the fundamentals are understood.'],
      ['Three different things are often called “an LLM”', 'A base model predicts continuations from pretraining data. Supervised fine-tuning changes the dataset and behavior. Preference or reinforcement stages further shape responses. This course builds the base-model mechanism first and labels assistant training as a separate extension.'],
      ['Pick a compute lane now', 'The CPU lane trains tiny character or byte models. The single-GPU lane scales the same code to a compact Transformer. The cluster lane reproduces GPT-2-style throughput work. The concepts are shared; the batch size, model width, dataset, and runtime are not.'],
    ],
    code: `# One invariant survives every scale\nlogits = model(x)                 # [batch, time, vocab]\nloss = cross_entropy(logits, y)  # one scalar\nloss.backward()                  # gradients for parameters\noptimizer.step()                 # a slightly better model`,
    lab: [
      'Create a repository with data.py, model.py, train.py, sample.py, and tests/.',
      'Write down your lane: CPU, single GPU, or cluster.',
      'Set one observable finish line: “generate 200 tokens after training and explain every tensor shape.”',
      'Record a hard budget for time and cloud spend before any long run.',
    ],
    debug: ['Starting with GPT-2 optimization before a tiny model can overfit one batch', 'Calling a pretrained checkpoint “from scratch”', 'Treating chat behavior as an automatic property of next-token pretraining'],
    checks: [
      ['orientation-model-kind', 'Which artifact is produced directly by ordinary next-token pretraining?', ['A base model that continues token sequences', 'A reliably helpful chat assistant', 'A tokenizer with learned Transformer weights'], 0, 'Pretraining optimizes next-token prediction; assistant behavior requires later data and training stages.', 'discrimination'],
      ['orientation-finish-line', 'What is the strongest first-course finish line?', ['A model whose tensor shapes, loss, updates, and samples you can explain', 'The largest model your cloud credit can start', 'A repository containing a copied GPT implementation'], 0, 'Observable reasoning and a working small system demonstrate more than scale or copied code.', 'transfer'],
    ],
    citations: [sources.playlist, sources.buildNanoGpt, sources.nanochat],
    visual: ['data', 'tokens', 'model', 'loss', 'update'],
  },
  {
    id: 'autograd',
    slug: 'autograd',
    module: 'Learning mechanics',
    moduleId: 'mechanics',
    title: 'Build backpropagation from scalar values',
    summary: 'Make a tiny reverse-mode autodiff engine so gradients stop feeling like hidden framework magic.',
    duration: '4–6 hr',
    watch: ['Zero to Hero 01', 'https://www.youtube.com/watch?v=VMj-3S1tku0', 'Code along through the Value object and the MLP; pause for the exercises.'],
    evidenceIds: [evidence.micrograd, evidence.torchAutograd, evidence.playlistIntro],
    dependencies: ['micrograd.md', 'pytorch-autograd.html', 'karpathy-zero-to-hero.xml'],
    objectives: [
      'Represent a computation as a directed acyclic graph.',
      'Apply the chain rule backward while accumulating gradients.',
      'Train a two-layer MLP using only the engine you wrote.',
    ],
    model: ['forward values', 'local derivatives', 'reverse topological order', 'gradient accumulation', 'parameter update'],
    explain: [
      ['A gradient answers a local counterfactual', 'For a scalar output, each parameter gradient measures the first-order change in that output for a tiny change in the parameter. Backpropagation reuses local derivatives so the same question can be answered for every upstream value efficiently.'],
      ['The graph is the memory of the forward pass', 'Each Value stores its data, parents, operation, gradient, and a local backward rule. A topological ordering guarantees that a node receives downstream gradient contributions before it sends its own contribution to its parents.'],
      ['Accumulation is not optional', 'When one value influences the output along multiple paths, those path contributions add. Assignment silently loses paths; += is the essential behavior. PyTorch follows the same accumulation idea, which is why training loops clear gradients between steps.'],
    ],
    code: `class Value:\n    def __init__(self, data, children=()):\n        self.data, self.grad = data, 0.0\n        self._prev = set(children)\n        self._backward = lambda: None\n\n# for out = a * b\nout._backward = lambda: (\n    setattr(a, "grad", a.grad + b.data * out.grad),\n    setattr(b, "grad", b.grad + a.data * out.grad),\n)`,
    lab: [
      'Implement +, *, tanh, exp, pow, and a backward() topological traversal.',
      'Check each derivative against a finite-difference estimate.',
      'Add Neuron, Layer, and MLP modules with a parameters() method.',
      'Train a tiny binary classifier and plot loss every step.',
    ],
    debug: ['Overwriting gradients instead of accumulating', 'Updating parameters before every gradient is complete', 'Forgetting to zero gradients between optimization steps'],
    checks: [
      ['autograd-accumulate', 'A value feeds two branches that later rejoin. What must its backward rule do?', ['Add both incoming gradient contributions', 'Keep only the larger contribution', 'Run the forward pass twice and average'], 0, 'The multivariable chain rule sums contributions from every downstream path.', 'application'],
      ['autograd-order', 'Why traverse nodes in reverse topological order?', ['Every node receives downstream contributions before propagating upstream', 'It sorts parameters by magnitude', 'It makes nonlinearities differentiable'], 0, 'Dependency order, not magnitude or operation type, makes reverse accumulation correct.', 'discrimination'],
    ],
    citations: [sources.micrograd, sources.torchAutograd],
    visual: ['expression', 'graph', 'local rule', 'chain rule', 'update'],
  },
  {
    id: 'bigrams',
    slug: 'bigrams-and-tensors',
    module: 'Learning mechanics',
    moduleId: 'mechanics',
    title: 'Turn text into a probabilistic machine',
    summary: 'Build the smallest complete language model twice—first with counts, then with a one-layer neural network.',
    duration: '3–5 hr',
    watch: ['Zero to Hero 02', 'https://www.youtube.com/watch?v=PaCmpygFfXo', 'Focus on batching, broadcasting, NLL, and sampling.'],
    evidenceIds: [evidence.playlistEarly, evidence.torchTensors, evidence.playlistIntro],
    dependencies: ['karpathy-zero-to-hero.xml', 'pytorch-tensors.html', 'nn-zero-to-hero.md'],
    objectives: [
      'Construct training pairs for next-token prediction.',
      'Compute normalized probabilities and negative log likelihood.',
      'Show the equivalence between row lookup and one-hot matrix multiplication.',
    ],
    model: ['token pairs', 'count or score matrix', 'softmax probabilities', 'negative log likelihood', 'categorical sampling'],
    explain: [
      ['Language modeling is conditional prediction', 'Given a context, the model returns a distribution over the next token. A bigram uses one previous character; the same train/evaluate/sample loop survives when the context and network become much larger.'],
      ['Counts and a linear neural model meet at the same interface', 'The count model normalizes observed transition counts. The neural version indexes a row of weights, interprets it as logits, applies softmax, and optimizes negative log likelihood. Their parameterization differs; their probabilistic contract is the same.'],
      ['Tensor shape is part of the program', 'Batch, time, and vocabulary axes carry meaning. Broadcasting is useful only when the aligned dimensions mean what you think they mean. Write shapes beside every intermediate until you can predict them.'],
    ],
    code: `# xs: current token ids, ys: next token ids\nlogits = W[xs]                    # [N, vocab]\nloss = F.cross_entropy(logits, ys)\n\nfor _ in range(100):\n    loss.backward()\n    W.data += -0.1 * W.grad\n    W.grad = None`,
    lab: [
      'Train count-based bigram and trigram models on the same split.',
      'Implement row normalization once with loops and once with broadcasting.',
      'Replace explicit one-hot vectors with direct weight indexing.',
      'Report train, validation, and test NLL without tuning on the test split.',
    ],
    debug: ['Normalizing the entire matrix instead of each context row', 'Taking log of exact zero probabilities without smoothing', 'Using the test set to choose smoothing strength'],
    checks: [
      ['bigram-axis', 'For a [vocab, vocab] count table, which normalization yields P(next | current)?', ['Normalize each row across next-token columns', 'Normalize each column across current-token rows', 'Normalize all cells with one scalar'], 0, 'Each current-token row must form its own categorical distribution.', 'application'],
      ['bigram-onehot', 'Why can W[x] replace one_hot(x) @ W?', ['The one-hot vector selects exactly one row of W', 'Both operations average all rows', 'Indexing automatically applies softmax'], 0, 'One-hot multiplication is a row-selection operation; softmax remains a separate step.', 'discrimination'],
    ],
    citations: [sources.zeroRepo, sources.torchTensors],
    visual: ['characters', 'pairs', 'matrix row', 'probabilities', 'sample'],
  },
  {
    id: 'mlp',
    slug: 'embeddings-and-mlp',
    module: 'Representations',
    moduleId: 'representations',
    title: 'Learn representations with an MLP',
    summary: 'Replace literal token identities with embeddings, concatenate context, and learn nonlinear features without corrupting evaluation.',
    duration: '3–5 hr',
    watch: ['Zero to Hero 03', 'https://www.youtube.com/watch?v=TCH_1BHY58I', 'Rebuild the Bengio-style model and run the hyperparameter exercises.'],
    evidenceIds: [evidence.playlistEarly, evidence.playlistIntro, evidence.papersTraining],
    dependencies: ['karpathy-zero-to-hero.xml', 'nn-zero-to-hero.md', 'papers.xml'],
    objectives: [
      'Explain an embedding lookup as learned row selection.',
      'Trace [batch, context] token ids through embedding, hidden, and output layers.',
      'Use train, validation, and test splits for different decisions.',
    ],
    model: ['token ids', 'embedding vectors', 'flattened context', 'tanh hidden state', 'vocabulary logits'],
    explain: [
      ['Embeddings make similarity learnable', 'A token id has no geometry. An embedding table maps each id to a vector whose coordinates are changed by gradient descent. Tokens useful in similar contexts can acquire nearby representations.'],
      ['Context is a tensor transformation', 'For context length three and embedding width C, lookup produces [B, 3, C], flattening produces [B, 3C], and the output layer returns [B, vocab]. Losing track of one axis usually produces a model that runs but means something else.'],
      ['Evaluation is a decision protocol', 'Train data fits parameters. Validation data chooses hyperparameters and architecture. Test data estimates the final selected system once. Repeatedly consulting test loss turns it into another validation set.'],
    ],
    code: `emb = C[X]                       # [B, context, emb]\nh = torch.tanh(emb.view(B, -1) @ W1 + b1)\nlogits = h @ W2 + b2\nloss = F.cross_entropy(logits, Y)`,
    lab: [
      'Compute every tensor shape on paper before running the notebook.',
      'Overfit one mini-batch, then restore the real data loader.',
      'Sweep embedding width, hidden width, and learning rate using validation loss.',
      'Visualize two embedding dimensions and describe one pattern cautiously.',
    ],
    debug: ['A starting loss far above -log(1 / vocab)', 'A training loss that improves while validation degrades', 'A reshape that silently mixes batch and context axes'],
    checks: [
      ['mlp-split', 'Which split should choose embedding width?', ['Validation', 'Test', 'A mixture of train and test'], 0, 'Validation supports repeated model-selection decisions; test is reserved for final estimation.', 'application'],
      ['mlp-shape', 'With B examples, 3 context tokens, and C-dimensional embeddings, what reaches W1?', ['A [B, 3C] matrix', 'A [3, BC] matrix', 'A [B, vocab] matrix'], 0, 'The three context embeddings are concatenated per example.', 'application'],
    ],
    citations: [sources.zeroRepo, sources.bengio],
    visual: ['ids', 'embedding table', 'context vector', 'hidden layer', 'logits'],
  },
  {
    id: 'training',
    slug: 'training-diagnostics',
    module: 'Representations',
    moduleId: 'representations',
    title: 'Train deep networks without superstition',
    summary: 'Use initialization, activation statistics, gradient statistics, and update ratios to debug the learning process.',
    duration: '4–6 hr',
    watch: ['Zero to Hero 04', 'https://www.youtube.com/watch?v=P6sfmUTpUmc', 'Stop at each diagnostic plot and predict the failure before the fix.'],
    evidenceIds: [evidence.playlistTraining, evidence.trainingRecipe, evidence.trainingRecipeRegularize, evidence.papersTraining],
    dependencies: ['karpathy-zero-to-hero.xml', 'training-recipe.html', 'papers.xml'],
    objectives: [
      'Predict the loss of uniform initial predictions.',
      'Diagnose saturated activations and poorly scaled gradients.',
      'Explain what BatchNorm changes during training and inference.',
    ],
    model: ['initial logits', 'activation distribution', 'gradient distribution', 'update:data ratio', 'validation curve'],
    explain: [
      ['Start with losses you can predict', 'Uniform predictions over V classes imply a cross-entropy near log(V). A much larger first loss suggests overconfident random logits. Fixing initialization makes the first optimization steps informative instead of spending them merely shrinking logits.'],
      ['Inspect distributions, not only the scalar loss', 'A falling loss can hide dead units, saturated tanh outputs, exploding gradients, or layers that barely update. Plot activations, gradients, parameter-to-gradient scale, and update-to-parameter ratios by layer.'],
      ['Normalization is a tool, not absolution', 'BatchNorm stabilizes layer statistics using batch-dependent normalization during training and running statistics at inference. It helps optimization but introduces distinct train/eval behavior; later Transformer blocks commonly rely on LayerNorm-style normalization instead.'],
    ],
    code: `# A few health checks\nprint('expected init loss', -math.log(1 / vocab_size))\nfor name, p in model.named_parameters():\n    if p.grad is not None:\n        print(name, p.std().item(), p.grad.std().item(),\n              (lr * p.grad.std() / p.std()).log10().item())`,
    lab: [
      'Intentionally initialize all weights to zero; inspect which symmetry prevents full learning.',
      'Create activation and gradient histograms for every layer.',
      'Compare naive, Kaiming-scaled, and normalized training starts.',
      'Fold a trained BatchNorm transform into the preceding linear layer and verify inference output.',
    ],
    debug: ['Loss is improving, so assuming every layer is healthy', 'Mixing training-mode and evaluation-mode BatchNorm behavior', 'Changing multiple suspected causes before measuring any one of them'],
    checks: [
      ['training-uniform', 'For V equally likely classes, what initial cross-entropy should you expect?', ['log(V)', '1 / V', 'V²'], 0, 'Cross-entropy of the correct class under probability 1/V is -log(1/V)=log(V).', 'recall'],
      ['training-zero-init', 'Why do equal zero weights damage a multilayer network?', ['Units in the same layer receive symmetric gradients and fail to diversify', 'Zero is outside floating-point range', 'Cross-entropy cannot differentiate zero logits'], 0, 'Symmetric units remain equivalent under identical updates.', 'discrimination'],
    ],
    citations: [sources.kaiming, sources.batchnorm, sources.recipe],
    visual: ['expected loss', 'activations', 'gradients', 'update ratio', 'validation'],
  },
  {
    id: 'vector-backprop',
    slug: 'vectorized-backprop',
    module: 'Representations',
    moduleId: 'representations',
    title: 'Become a tensor backpropagation debugger',
    summary: 'Derive gradients through cross-entropy, linear layers, tanh, BatchNorm, and embeddings—then compare with autograd.',
    duration: '4–7 hr',
    watch: ['Zero to Hero 05', 'https://www.youtube.com/watch?v=q8SA3rM6ckI', 'This is an exercise session: derive first, unpause only when blocked.'],
    evidenceIds: [evidence.playlistBackprop, evidence.playlistIntro, evidence.torchAutograd],
    dependencies: ['karpathy-zero-to-hero.xml', 'nn-zero-to-hero.md', 'pytorch-autograd.html'],
    objectives: [
      'Derive a vector-Jacobian product without materializing the full Jacobian.',
      'Reduce broadcasted gradients back to the source shape.',
      'Validate a manual backward pass against autograd numerically.',
    ],
    model: ['loss seed', 'softmax + NLL', 'linear transpose', 'elementwise derivative', 'scatter-add to embeddings'],
    explain: [
      ['Backprop computes products, not giant Jacobians', 'For each operation, the upstream gradient is multiplied by the operation’s local Jacobian. Efficient code uses algebra and tensor operations to form that product directly instead of constructing the Jacobian matrix.'],
      ['Broadcasting has a backward rule', 'If a value was broadcast across a dimension during the forward pass, its gradient must sum across that dimension on the way back. Shape reconstruction is part of the derivative.'],
      ['Gradient checking turns derivation into engineering', 'Compare each manual gradient to the autograd result using a strict tolerance. A mismatch should name the operation and shape. This isolates bugs far better than staring at final loss.'],
    ],
    code: `# Linear layer: out = x @ W + b\ndout = ...\ndx = dout @ W.T\ndW = x.T @ dout\ndb = dout.sum(0)          # undo bias broadcasting\n\n# Verify\nassert torch.allclose(dW, W.grad, atol=1e-7)`,
    lab: [
      'Derive and implement each local backward rule in a separate notebook cell.',
      'Write a cmp(name, manual, autograd) helper reporting max absolute difference.',
      'Finish with a fused cross-entropy gradient and compare it to the expanded path.',
      'Explain why embedding lookup uses scatter-add in the backward direction.',
    ],
    debug: ['Returning a gradient with the broadcasted output shape', 'Forgetting transposes in matrix products', 'Checking only that a gradient exists rather than that it matches'],
    checks: [
      ['vector-broadcast', 'A bias [C] is added to activations [B,C]. What shape operation appears in db?', ['Sum dout across B', 'Sum dout across C', 'Transpose dout without summing'], 0, 'The forward broadcast copied bias across the batch; backward accumulates those copies.', 'application'],
      ['vector-jacobian', 'Why avoid constructing a full Jacobian?', ['Backprop only needs its product with the upstream vector', 'Jacobians are defined only for scalars', 'Autograd forbids matrices'], 0, 'Vector-Jacobian products preserve the needed derivative while avoiding huge intermediate matrices.', 'discrimination'],
    ],
    citations: [sources.zeroRepo, sources.torchAutograd],
    visual: ['upstream grad', 'local rule', 'shape reduction', 'parameter grad', 'comparison'],
  },
  {
    id: 'context',
    slug: 'hierarchical-context',
    module: 'Context',
    moduleId: 'context',
    title: 'Grow the model’s receptive field',
    summary: 'Use hierarchical grouping to deepen the network, manage tensor shapes, and see why architecture changes how context can interact.',
    duration: '3–5 hr',
    watch: ['Zero to Hero 06', 'https://www.youtube.com/watch?v=t3YJ5hKiMQ0', 'Track the context and channel dimensions through every layer.'],
    evidenceIds: [evidence.playlistBackprop, evidence.papersWaveNet, evidence.playlistIntro],
    dependencies: ['karpathy-zero-to-hero.xml', 'papers.xml', 'nn-zero-to-hero.md'],
    objectives: [
      'Compute receptive field growth across hierarchical layers.',
      'Implement a flatten-consecutive operation with explicit shapes.',
      'Distinguish a conceptual hierarchy from an efficient dilated convolution implementation.',
    ],
    model: ['token window', 'pairwise grouping', 'local features', 'deeper grouping', 'wide-context prediction'],
    explain: [
      ['Depth can aggregate context progressively', 'Instead of flattening the entire context at once, group adjacent positions, transform them, then group again. Each level summarizes a larger receptive field while preserving a structured path for local interactions.'],
      ['Shape discipline becomes architecture discipline', 'A [B,T,C] tensor can become [B,T/n,Cn] when n consecutive positions are flattened. The operation is simple; consistently preserving batch, time, and channel meanings across layers is the real work.'],
      ['The WaveNet connection is conceptual', 'The lecture’s tree-like hierarchy resembles the receptive-field growth of causal dilated convolution. The paper’s convolutional implementation is more efficient and includes additional architectural details; do not claim the educational model is a full reproduction.'],
    ],
    code: `class FlattenConsecutive:\n    def __init__(self, n): self.n = n\n    def __call__(self, x):\n        B, T, C = x.shape\n        x = x.view(B, T // self.n, C * self.n)\n        return x.squeeze(1) if x.shape[1] == 1 else x`,
    lab: [
      'Draw the receptive field of one output after each grouping layer.',
      'Print shapes after every module in the network.',
      'Compare parameter count and validation loss against the flat-context MLP.',
      'Read the WaveNet abstract and name two differences from your educational model.',
    ],
    debug: ['Treating a reshape as harmless when it changes which positions are adjacent', 'Claiming architectural equivalence from a shared receptive-field idea', 'Removing shape prints before the model is stable'],
    checks: [
      ['context-receptive', 'Two levels each combine pairs of adjacent positions. How many original positions can one top feature cover?', ['Four', 'Two', 'Eight'], 0, 'The receptive field multiplies by two at each of the two levels.', 'application'],
      ['context-reshape', 'What must remain invariant when reshaping [B,T,C] to [B,T/n,Cn]?', ['The semantic grouping of consecutive time positions', 'The numeric value of T', 'The number of axes'], 0, 'A reshape is correct only when its element order matches the intended context grouping.', 'transfer'],
    ],
    citations: [sources.zeroRepo, sources.wavenet],
    visual: ['8 tokens', '4 pairs', '2 groups', '1 context', 'prediction'],
  },
  {
    id: 'attention',
    slug: 'attention-and-transformers',
    module: 'The Transformer',
    moduleId: 'transformer',
    title: 'Build causal self-attention, then a Transformer',
    summary: 'Derive masked weighted aggregation, add multiple heads, residual pathways, normalization, and feed-forward computation.',
    duration: '6–9 hr',
    watch: ['Zero to Hero 07', 'https://www.youtube.com/watch?v=kCc8FmEb1nY', 'Work through the matrix-multiply progression before copying the final Head class.'],
    evidenceIds: [evidence.playlistTransformer, evidence.papersAttention, evidence.playlistIntro],
    dependencies: ['karpathy-zero-to-hero.xml', 'papers.xml', 'nn-zero-to-hero.md'],
    objectives: [
      'Derive causal attention as content-dependent weighted aggregation.',
      'Explain Q, K, and V using both shapes and communication roles.',
      'Assemble attention, feed-forward, residual, and normalization sublayers into a decoder block.',
    ],
    model: ['token states', 'queries + keys', 'masked affinities', 'softmax weights', 'weighted values'],
    explain: [
      ['Attention is a communication mechanism', 'Each token emits a query describing what it seeks, a key describing what it offers, and a value carrying the information to aggregate. Query-key similarity creates data-dependent weights over allowed source positions.'],
      ['Causality is enforced before softmax', 'Future positions receive negative infinity in the affinity matrix, which turns into zero probability after softmax. The mask constrains information flow; it is not a post-processing filter on the output.'],
      ['A Transformer block has two kinds of work', 'Multi-head attention communicates across positions. The feed-forward network computes independently at each position. Residual connections preserve an update path, and normalization manages scale. Stacking blocks alternates communication and computation.'],
    ],
    code: `q, k, v = x @ Wq, x @ Wk, x @ Wv       # [B,T,H]\nwei = q @ k.transpose(-2, -1) * H**-0.5   # [B,T,T]\nwei = wei.masked_fill(causal_mask == 0, float('-inf'))\nwei = F.softmax(wei, dim=-1)\nout = wei @ v                              # [B,T,H]`,
    lab: [
      'Implement the progression: uniform average → learned weights → masked self-attention.',
      'Assert that changing a future token cannot change an earlier output.',
      'Combine heads in parallel and verify the final channel dimension.',
      'Train on a tiny corpus and compare bigram, single-head, and multi-block validation loss.',
    ],
    debug: ['Masking after softmax', 'Scaling by the model width instead of head width', 'Allowing tokens to communicate across the batch dimension'],
    checks: [
      ['attention-mask', 'Where should the causal mask be applied?', ['To attention logits before softmax', 'To values after aggregation', 'To the loss after backpropagation'], 0, 'Masking logits makes disallowed positions receive zero probability in the normalized distribution.', 'application'],
      ['attention-roles', 'What changes from one destination token to another in self-attention?', ['Its query and therefore its weighting over source keys', 'The shared causal rule', 'The vocabulary size'], 0, 'Each destination query creates a content-dependent distribution over allowed keys.', 'discrimination'],
    ],
    citations: [sources.gptLecture, sources.attention],
    visual: ['token state', 'query × keys', 'causal mask', 'softmax', 'value mixture'],
  },
  {
    id: 'tokenizer',
    slug: 'tokenizer',
    module: 'The Transformer',
    moduleId: 'transformer',
    title: 'Build the tokenizer as a separate learned system',
    summary: 'Start from UTF-8 bytes, train byte-pair merges, and make encode/decode behavior explicit and testable.',
    duration: '4–7 hr',
    watch: ['Zero to Hero 09', 'https://www.youtube.com/watch?v=zduSFxRajkE', 'Implement each exercise before consulting minBPE.'],
    evidenceIds: [evidence.playlistTokenizer, evidence.minbpe, evidence.playlistGpt2],
    dependencies: ['karpathy-zero-to-hero.xml', 'minbpe.md'],
    objectives: [
      'Explain the boundary between tokenizer training and model training.',
      'Implement deterministic BPE training, encoding, and decoding.',
      'Test Unicode, special-token, and round-trip behavior.',
    ],
    model: ['Unicode text', 'UTF-8 bytes', 'pair counts', 'ranked merges', 'token ids'],
    explain: [
      ['Tokenization is not a neural layer', 'The tokenizer has its own corpus, training algorithm, vocabulary, and serialization. The Transformer consumes integer ids; it does not learn the byte-pair merge table through backpropagation.'],
      ['BPE repeatedly compresses frequent adjacent pairs', 'Begin with byte ids. Count adjacent pairs, merge the most frequent pair into a new id, and repeat until the target vocabulary size. Encoding must replay learned merges by rank, not retrain them on each input.'],
      ['Round-trip correctness is the first invariant', 'For ordinary text, decode(encode(text)) should reproduce the input bytes. Special tokens require an explicit policy because interpreting a literal string as a control token can change behavior.'],
    ],
    code: `ids = list(text.encode("utf-8"))\nfor new_id in range(256, vocab_size):\n    pair = max(get_stats(ids), key=get_stats(ids).get)\n    ids = merge(ids, pair, new_id)\n    merges[pair] = new_id\n\nassert decode(encode(text)) == text`,
    lab: [
      'Implement get_stats and merge without reading the solution.',
      'Train a 512-token vocabulary on a small multilingual corpus.',
      'Measure compression ratio and inspect the first twenty learned merges.',
      'Add round-trip tests for emoji, combining marks, whitespace, and control-like text.',
    ],
    debug: ['Counting overlapping pairs inconsistently between training and encoding', 'Applying merges in arbitrary dictionary order instead of learned rank', 'Letting special-token strings pass without an explicit allowed/disallowed policy'],
    checks: [
      ['tokenizer-stage', 'Which parameters are learned by BPE training?', ['A ranked table of token-pair merges', 'Transformer attention weights', 'The optimizer momentum buffers'], 0, 'BPE learns merge rules in a separate preprocessing model.', 'discrimination'],
      ['tokenizer-encode', 'After training, how should encode choose the next merge?', ['Apply the eligible pair with the best learned rank', 'Recount the global training corpus', 'Choose the longest Unicode character'], 0, 'Encoding replays the fixed ranked merge table on the input sequence.', 'application'],
    ],
    citations: [sources.tokenizerLecture, sources.minbpe],
    visual: ['text', 'UTF-8 bytes', 'pair counts', 'ranked merges', 'ids'],
  },
  {
    id: 'gpt2',
    slug: 'gpt2-reproduction',
    module: 'Training systems',
    moduleId: 'systems',
    title: 'Scale the same loop into a GPT-2 reproduction',
    summary: 'Implement the GPT-2 module, verify compatibility, make training fast, and run a measured, restartable experiment.',
    duration: '8–16 hr + training',
    watch: ['Zero to Hero 10', 'https://www.youtube.com/watch?v=l8pRSuU81PU', 'Use the commit history as a lab manual; stop after each verified stage.'],
    evidenceIds: [evidence.playlistGpt2, evidence.buildNanoGpt, evidence.nanoGptRepro, evidence.nanoGpt],
    dependencies: ['karpathy-zero-to-hero.xml', 'build-nanogpt.md', 'nanogpt.md'],
    objectives: [
      'Implement a GPT-2-compatible module and load reference weights.',
      'Separate correctness optimizations from throughput optimizations.',
      'Design a restartable training run with validation, checkpoints, and a fixed budget.',
    ],
    model: ['data shards', 'B×T batches', 'forward + loss', 'backward + accumulate', 'validate + checkpoint'],
    explain: [
      ['Compatibility is a powerful correctness test', 'Match the reference configuration and parameter layout, load a released checkpoint, and compare logits. This isolates architecture mistakes before expensive training begins.'],
      ['Make it correct, then make it fast', 'Overfit one batch first. Add mixed precision, compilation, fused attention, vocabulary-friendly dimensions, gradient accumulation, and distributed execution one at a time while checking that loss behavior remains plausible.'],
      ['A training run is an experiment with recovery', 'Pin the code, data fingerprint, tokenizer, configuration, random seed, hardware, and library versions. Save optimizer and scheduler state with the model so interruption does not silently change the run.'],
    ],
    code: `for step in range(max_steps):\n    optimizer.zero_grad(set_to_none=True)\n    for micro in range(grad_accum_steps):\n        with torch.autocast(device_type=device_type, dtype=torch.bfloat16):\n            _, loss = model(x, y)\n            loss = loss / grad_accum_steps\n        loss.backward()\n    torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)\n    optimizer.step(); scheduler.step()`,
    lab: [
      'Walk the build-nanogpt commits in order and record one invariant per commit.',
      'Load GPT-2 weights and compare a small slice of logits.',
      'Overfit one batch before enabling any performance feature.',
      'Benchmark each optimization and reject changes that alter correctness checks.',
      'Run a budgeted tiny reproduction before considering 124M parameters.',
    ],
    debug: ['Changing model code and performance code in the same step', 'Comparing losses across different tokenizers or data distributions as if equivalent', 'Saving only model weights and losing optimizer/scheduler state'],
    checks: [
      ['gpt2-first-test', 'What should happen before a long pretraining run?', ['Overfit one batch and validate reference-compatible outputs', 'Enable every available optimization', 'Increase parameter count until GPU memory is full'], 0, 'Small deterministic checks catch architecture and pipeline bugs before they become expensive.', 'transfer'],
      ['gpt2-accum', 'Why divide each micro-batch loss by grad_accum_steps?', ['So accumulated gradients match the intended effective-batch average', 'To reduce vocabulary size', 'To disable gradient clipping'], 0, 'Without scaling, the summed gradient magnitude grows with the number of micro-batches.', 'application'],
    ],
    citations: [sources.gpt2Lecture, sources.buildNanoGpt, sources.nanoGpt],
    visual: ['shards', 'micro-batches', 'gradients', 'optimizer', 'checkpoint'],
  },
  {
    id: 'evaluation',
    slug: 'evaluation-and-chat',
    module: 'Training systems',
    moduleId: 'systems',
    title: 'Evaluate honestly; add chat behavior deliberately',
    summary: 'Separate validation loss, benchmark behavior, sampling choices, and post-training so the final system’s claims stay precise.',
    duration: '4–8 hr',
    watch: ['Zero to Hero 08', 'https://www.youtube.com/watch?v=bZQun8Y4L2A', 'Use this after the base-model capstone to map pretraining to assistant stages.'],
    evidenceIds: [evidence.playlistPipeline, evidence.nanoGptInference, evidence.nanochat, evidence.nanochatResearch, evidence.cs336],
    dependencies: ['karpathy-zero-to-hero.xml', 'nanogpt.md', 'nanochat.md', 'stanford-cs336.html'],
    objectives: [
      'Choose metrics that match base-model and assistant-stage claims.',
      'Explain how temperature and top-k change sampling without changing weights.',
      'Design a small supervised fine-tuning extension without calling it pretraining.',
    ],
    model: ['validation loss', 'task evaluation', 'sampling policy', 'SFT data', 'chat interface'],
    explain: [
      ['One metric cannot certify the whole system', 'Validation loss measures the model on held-out data from a defined distribution. Task evaluations probe selected capabilities. Human review catches qualitative failure modes. Report the dataset, tokenizer, prompt format, decoding settings, and uncertainty around every result.'],
      ['Sampling is a policy over fixed logits', 'Temperature rescales logits before softmax; top-k truncates candidates. They change diversity and error rate at inference, but they do not improve the trained weights. Keep decoding settings fixed when comparing checkpoints.'],
      ['Chat is a later data curriculum', 'A pretrained model continues documents. Supervised fine-tuning trains on instruction/response or conversation-formatted sequences. Preference-based stages can further shape behavior. The nanochat path is an optional full-stack continuation after the base model is understood.'],
    ],
    code: `@torch.no_grad()\ndef generate(model, idx, max_new, temperature=0.8, top_k=40):\n    for _ in range(max_new):\n        logits, _ = model(idx[:, -model.block_size:])\n        logits = logits[:, -1, :] / temperature\n        v, _ = torch.topk(logits, min(top_k, logits.size(-1)))\n        logits[logits < v[:, [-1]]] = -float("inf")\n        idx = torch.cat((idx, torch.multinomial(logits.softmax(-1), 1)), 1)\n    return idx`,
    lab: [
      'Freeze a validation split and decoding configuration before comparing checkpoints.',
      'Create a one-page model card with data, budget, metrics, known limits, and sample settings.',
      'Run a temperature × top-k grid and annotate diversity versus coherence.',
      'Optional: format a tiny instruction dataset and continue training with a lower learning rate.',
      'Stretch: use nanochat or CS336 only after every prior build gate passes.',
    ],
    debug: ['Cherry-picking the best sample from many without disclosure', 'Reporting benchmark scores without the exact evaluation harness', 'Calling supervised fine-tuning “training from scratch”'],
    checks: [
      ['evaluation-temperature', 'What does lowering temperature do at inference?', ['Sharpens the distribution over existing logits', 'Retrains the model on easier examples', 'Adds new vocabulary tokens'], 0, 'Temperature changes sampling probabilities but leaves parameters unchanged.', 'application'],
      ['evaluation-chat', 'What most directly distinguishes SFT from pretraining?', ['The continuation dataset and intended behavior change', 'Backpropagation is no longer used', 'The tokenizer must always be replaced'], 0, 'SFT usually continues gradient-based next-token training on a differently structured dataset.', 'discrimination'],
    ],
    citations: [sources.stateOfGpt, sources.nanoGpt, sources.nanochat, sources.cs336],
    visual: ['checkpoint', 'validation', 'sampling', 'SFT', 'chat'],
  },
]

const modules = [
  ['contract', 'The build contract', 'Define the artifact and choose a realistic compute lane.'],
  ['mechanics', 'Learning mechanics', 'Build gradients and the smallest complete language model.'],
  ['representations', 'Representations', 'Learn embeddings, stabilize training, and debug vectorized gradients.'],
  ['context', 'Context', 'Grow the receptive field before switching communication mechanisms.'],
  ['transformer', 'The Transformer', 'Build attention and the tokenizer that feeds it.'],
  ['systems', 'Training systems', 'Scale, evaluate, and extend a base model honestly.'],
]

const esc = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const inline = (value) => esc(value).replace(/`([^`]+)`/g, '<code>$1</code>')
const slugLabel = (value) => value.replaceAll('-', ' ')

function baseCss() {
  return `
    :root{--ink:#111713;--muted:#536057;--paper:#f2f0e7;--surface:#faf8ef;--line:#cbd0c2;--acid:#d9ff62;--forest:#263a2e;--code:#101713;--max:1120px}
    *{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:radial-gradient(circle at 12% 0,#fbfaef 0,transparent 36%),linear-gradient(180deg,#f3f1e8,#ebece2);color:var(--ink);font:17px/1.66 "Avenir Next","Segoe UI",system-ui,sans-serif}
    a{color:inherit;text-decoration-thickness:1px;text-underline-offset:4px}a:hover{text-decoration-color:#72911c}
    h1,h2,h3{font-family:ui-monospace,"SF Mono",Menlo,monospace;letter-spacing:-.04em;line-height:1.08}h1{font-size:clamp(3.2rem,8vw,7.4rem);margin:.2em 0}h2{font-size:clamp(2rem,4.5vw,3.8rem);margin:0 0 .7em}h3{font-size:1.15rem;letter-spacing:-.02em}
    p{max-width:72ch}.wrap{width:min(var(--max),calc(100% - 40px));margin:auto}.top{display:flex;justify-content:space-between;align-items:center;padding:22px 0;border-bottom:1px solid var(--line);font:700 .72rem/1 ui-monospace,"SF Mono",monospace;letter-spacing:.13em;text-transform:uppercase}.mark{display:flex;gap:10px;align-items:center}.mark:before{content:"";width:13px;height:13px;background:var(--acid);border:1px solid var(--ink)}
    .hero{min-height:78vh;display:grid;align-content:center;padding:72px 0 84px;border-bottom:1px solid var(--line)}.kicker{font:700 .78rem/1.2 ui-monospace,"SF Mono",monospace;text-transform:uppercase;letter-spacing:.16em;color:var(--forest)}.lede{font:1.28rem/1.55 "Iowan Old Style",Georgia,serif;max-width:58ch}.meta{display:flex;gap:24px;flex-wrap:wrap;margin-top:30px;font:700 .76rem/1.3 ui-monospace,"SF Mono",monospace;text-transform:uppercase}
    .rail{display:grid;grid-template-columns:repeat(5,1fr);gap:0;margin:38px 0 0}.rail span{padding:14px 8px;border-top:3px solid var(--ink);font:700 .7rem/1.3 ui-monospace,"SF Mono",monospace;text-transform:uppercase}.rail span:last-child{background:var(--acid)}
    section{padding:84px 0;border-bottom:1px solid var(--line)}.section-head{display:grid;grid-template-columns:minmax(220px,.65fr) 1.35fr;gap:50px;align-items:start}.section-head>p{margin-top:0;font:1.2rem/1.55 "Iowan Old Style",Georgia,serif}
    .module{display:grid;grid-template-columns:110px 1fr;gap:30px;padding:34px 0;border-top:1px solid var(--line)}.module-num{font:800 2.4rem/1 ui-monospace,"SF Mono",monospace;color:var(--forest)}.lesson-list{display:grid;gap:0}.lesson-link{display:grid;grid-template-columns:52px 1fr auto;gap:20px;align-items:start;padding:22px 0;border-top:1px solid color-mix(in srgb,var(--line),transparent 35%);text-decoration:none}.lesson-link:hover .lesson-title{text-decoration:underline;text-decoration-color:#809d2a}.lesson-n{font:700 .72rem/1.4 ui-monospace,"SF Mono",monospace}.lesson-title{font:700 1.1rem/1.3 ui-monospace,"SF Mono",monospace}.lesson-summary{color:var(--muted);font-size:.93rem;margin:.35em 0 0;max-width:62ch}.time{white-space:nowrap;font:700 .68rem/1.4 ui-monospace,"SF Mono",monospace;text-transform:uppercase}
    .matrix{overflow:auto;border-top:1px solid var(--ink)}table{border-collapse:collapse;width:100%;min-width:720px}th,td{padding:16px 12px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}th{font:700 .7rem/1.4 ui-monospace,"SF Mono",monospace;text-transform:uppercase}td:first-child{font-family:ui-monospace,"SF Mono",monospace;font-weight:700}
    .note{background:var(--forest);color:#f8faef;padding:34px;max-width:760px}.note strong{color:var(--acid)}.source-grid{display:grid;grid-template-columns:1.2fr .8fr;gap:50px}.source-grid ol{padding-left:1.3em}.source-grid li{margin:.8em 0}.footer{padding:60px 0 90px;display:flex;justify-content:space-between;gap:30px;color:var(--muted);font-size:.86rem}
    .lesson-hero{padding:58px 0 66px}.lesson-hero h1{font-size:clamp(2.8rem,7vw,6.3rem);max-width:14ch}.lesson-hero .lede{max-width:65ch}.watch{display:grid;grid-template-columns:auto 1fr auto;gap:20px;align-items:center;padding:20px 0;border-top:1px solid var(--ink);border-bottom:1px solid var(--ink);margin-top:40px}.watch-index{display:grid;place-items:center;width:44px;height:44px;background:var(--acid);font:800 .74rem ui-monospace,monospace}.watch small{display:block;color:var(--muted)}.watch a{font:700 .76rem ui-monospace,monospace;text-transform:uppercase}
    .objective-grid{display:grid;grid-template-columns:.7fr 1.3fr;gap:60px}.objective-grid ol{counter-reset:obj;list-style:none;padding:0;margin:0}.objective-grid li{counter-increment:obj;padding:17px 0 17px 44px;border-top:1px solid var(--line);position:relative}.objective-grid li:before{content:counter(obj,decimal-leading-zero);position:absolute;left:0;font:700 .7rem ui-monospace,monospace}
    .concept-rail{display:grid;grid-template-columns:repeat(5,1fr);margin-top:34px}.concept-rail div{min-height:100px;padding:14px 12px;border:1px solid var(--line);border-right:0;font:700 .75rem/1.35 ui-monospace,monospace;display:flex;align-items:flex-end}.concept-rail div:last-child{border-right:1px solid var(--line);background:var(--acid)}
    .explain-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:28px}.explain-grid article{padding-top:18px;border-top:3px solid var(--ink)}.explain-grid p{color:var(--muted);font-size:.96rem}
    .workbench{display:grid;grid-template-columns:1.2fr .8fr;gap:34px}.code{background:var(--code);color:#eef4e8;padding:28px;overflow:auto;border-left:7px solid var(--acid)}pre{margin:0;font:14px/1.65 ui-monospace,"SF Mono",Menlo,monospace;tab-size:4}.lab{padding:4px 0}.lab li{margin:.75em 0}.bugs{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.bug{padding:20px;border-top:1px solid var(--ink);background:color-mix(in srgb,var(--surface),transparent 20%);font-size:.92rem}
    .quiz{max-width:820px}.question{padding:26px 0;border-top:1px solid var(--ink)}.choices{display:grid;gap:8px}.choice{width:100%;text-align:left;border:1px solid var(--line);background:var(--surface);padding:13px 15px;color:var(--ink);font:inherit;cursor:pointer}.choice:hover,.choice:focus-visible{border-color:var(--ink)}.choice.correct{background:var(--acid);border-color:var(--ink)}.choice.wrong{background:#f1d5cb;border-color:#8a3b28}.feedback{min-height:1.6em;color:var(--muted);font-size:.9rem}.complete{display:inline-flex;gap:10px;align-items:center;background:var(--ink);color:var(--paper);border:0;padding:15px 18px;font:700 .75rem ui-monospace,monospace;text-transform:uppercase;cursor:pointer}.complete:after{content:"→";color:var(--acid)}
    .sources{font-size:.9rem}.sources li{margin:.65em 0}.video-shell{background:#0d1510;padding:8px;aspect-ratio:16/9;display:grid;place-items:center}.video-shell html-video,.video-shell video{width:100%;height:100%}.video-fallback{color:#dbe4d7;font:700 .75rem/1.5 ui-monospace,monospace;text-align:center;max-width:42ch}
    @media(max-width:760px){.section-head,.objective-grid,.workbench,.source-grid{grid-template-columns:1fr}.explain-grid,.bugs{grid-template-columns:1fr}.module{grid-template-columns:58px 1fr}.lesson-link{grid-template-columns:38px 1fr}.time{display:none}.rail,.concept-rail{grid-template-columns:1fr}.rail span,.concept-rail div{min-height:auto;border-right:1px solid var(--line)}.watch{grid-template-columns:auto 1fr}.watch>a{grid-column:2}.footer{display:block}.hero{min-height:auto}.top span:last-child{display:none}}
    @media(prefers-reduced-motion:no-preference){.hero>*{animation:settle .55s cubic-bezier(.16,1,.3,1) both}.hero>*:nth-child(2){animation-delay:.05s}.hero>*:nth-child(3){animation-delay:.1s}@keyframes settle{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}}
    @media print{body{background:#fff}.top,.complete{display:none}section{break-inside:auto}.code{break-inside:avoid}}
  `
}

function courseIndex() {
  const moduleHtml = modules.map(([id, title, summary], moduleIndex) => {
    const items = lessons.filter((lesson) => lesson.moduleId === id).map((lesson) => {
      const n = String(lessons.indexOf(lesson) + 1).padStart(2, '0')
      return `<a class="lesson-link" href="./${lesson.slug}">
        <span class="lesson-n">${n}</span><span><span class="lesson-title">${esc(lesson.title)}</span><span class="lesson-summary">${esc(lesson.summary)}</span></span><span class="time">${esc(lesson.duration)}</span>
      </a>`
    }).join('')
    return `<div class="module"><div class="module-num">${String(moduleIndex).padStart(2, '0')}</div><div><h3>${esc(title)}</h3><p>${esc(summary)}</p><div class="lesson-list">${items}</div></div></div>`
  }).join('')
  const watchRows = videos.map(([n, title, id, role]) => `<tr><td>${n}</td><td><a href="https://www.youtube.com/watch?v=${id}">${esc(title)}</a></td><td>${esc(role)}</td></tr>`).join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Build an LLM from First Principles</title><style>${baseCss()}</style></head>
  <body><div class="wrap"><header class="top"><span class="mark">LLM / first principles</span><span>private course preview · 2026 edition</span></header>
  <main>
    <div class="hero"><p class="kicker">A build-first course · 11 lessons · one capstone</p><h1>Build the machine.<br>Know every joint.</h1><p class="lede">A clean path from one scalar derivative to a working decoder-only language model. Karpathy’s complete Zero-to-Hero sequence is the primary workshop; papers, PyTorch references, and generated HTML motion studies close the gaps.</p>
      <div class="meta"><span>Default lane · laptop → 1 GPU</span><span>Effort · 45–75 focused hours</span><span>Outcome · explain + train + evaluate</span></div>
      <div class="rail" aria-label="The recurring model-building loop"><span>01 · data</span><span>02 · tokens</span><span>03 · logits</span><span>04 · loss</span><span>05 · update</span></div>
    </div>
    <section><div class="section-head"><h2>The contract</h2><p>You do not “finish” by watching eleven videos. You finish when you can rebuild the small system, diagnose it, and transfer the same reasoning to the GPT-2-shaped capstone.</p></div>
      <div class="note"><strong>Observable finish line.</strong> From a blank repository, implement a tokenizer, decoder-only Transformer, data loader, training loop, checkpoint, evaluator, and sampler; overfit one batch; train a small corpus; and explain every tensor axis and every major failure check.</div>
    </section>
    <section id="course"><div class="section-head"><h2>The build path</h2><p>Each lesson ends at a gate. The next lesson assumes the artifact works, not merely that the source was watched.</p></div>${moduleHtml}</section>
    <section><div class="section-head"><h2>The watch bench</h2><p>All ten playlist videos remain in the course. They are reordered by dependency and paired with a build job, so the playlist becomes practice instead of passive exposure.</p></div><div class="matrix"><table><thead><tr><th>#</th><th>Primary workshop</th><th>What it contributes</th></tr></thead><tbody>${watchRows}</tbody></table></div></section>
    <section><div class="source-grid"><div><h2>What “from scratch” means here</h2><p>You write the learning machinery and the model architecture. PyTorch still supplies tensors, kernels, autograd for comparison, and hardware execution. The scalar engine teaches the abstraction; the later system uses the abstraction responsibly.</p><p>The default capstone is a small model you can afford to train and interrogate. GPT-2 124M is a systems stretch goal with explicit compute cost—not a prerequisite for mastery.</p></div><div><h3>Primary companions</h3><ol>
      <li><a href="${sources.zeroRepo[1]}">Zero-to-Hero notebooks + exercises</a></li><li><a href="${sources.attention[1]}">Attention Is All You Need</a></li><li><a href="${sources.minbpe[1]}">minBPE exercises</a></li><li><a href="${sources.buildNanoGpt[1]}">build-nanogpt commits</a></li><li><a href="${sources.nanochat[1]}">nanochat, after the base model</a></li><li><a href="${sources.cs336[1]}">CS336, advanced continuation</a></li>
    </ol></div></div></section>
  </main><footer class="footer"><span>Designed as a private, source-grounded HTML Docs course.</span><span id="progress">0 / ${lessons.length} build gates recorded on this device</span></footer></div>
  <script>const done=JSON.parse(localStorage.getItem('llm-course-progress')||'[]');document.getElementById('progress').textContent=done.length+' / ${lessons.length} build gates recorded on this device';for(const link of document.querySelectorAll('.lesson-link')){if(done.includes(link.getAttribute('href').slice(2)))link.querySelector('.lesson-n').textContent='✓'}</script>
  </body></html>`
}

function lessonPage(lesson, index) {
  const number = String(index + 1).padStart(2, '0')
  const next = lessons[index + 1]
  const objectiveHtml = lesson.objectives.map((item) => `<li>${esc(item)}</li>`).join('')
  const modelHtml = lesson.model.map((item) => `<div>${esc(item)}</div>`).join('')
  const explainHtml = lesson.explain.map(([title, body]) => `<article><h3>${esc(title)}</h3><p>${esc(body)}</p></article>`).join('')
  const labHtml = lesson.lab.map((item) => `<li>${inline(item)}</li>`).join('')
  const bugHtml = lesson.debug.map((item) => `<div class="bug">${inline(item)}</div>`).join('')
  const quizHtml = lesson.checks.map(([id, prompt, choices, answer, explanation], qIndex) => `<div class="question" data-answer="${answer}" data-explanation="${esc(explanation)}"><h3>${qIndex + 1}. ${esc(prompt)}</h3><div class="choices">${choices.map((choice, cIndex) => `<button class="choice" data-choice="${cIndex}">${esc(choice)}</button>`).join('')}</div><p class="feedback" aria-live="polite"></p></div>`).join('')
  const citationHtml = lesson.citations.map(([label, url]) => `<li><a href="${url}">${esc(label)}</a></li>`).join('')
  const publishedVideo = publishedVideos[lesson.id]
  const videoEmbed = publishedVideo?.share_url
    ? `<iframe title="${esc(lesson.title)} motion study" src="${esc(publishedVideo.share_url)}?embed=1" loading="lazy" allow="fullscreen; autoplay" style="width:100%;height:100%;border:0"></iframe>`
    : `<html-video data-project-id="build-an-llm-from-first-principles-${lesson.id}"><video controls playsinline aria-label="${esc(lesson.title)} visual walkthrough"></video><div class="video-fallback">Generated deterministic HTML motion study · available in the course player and local project preview.</div></html-video>`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${number} · ${esc(lesson.title)}</title><style>${baseCss()}</style></head>
  <body><div class="wrap"><header class="top"><a class="mark" href="./index">LLM / first principles</a><span>${esc(lesson.module)} · lesson ${number}</span></header><main>
    <div class="lesson-hero"><p class="kicker">${number} / ${String(lessons.length).padStart(2, '0')} · ${esc(lesson.module)}</p><h1>${esc(lesson.title)}</h1><p class="lede">${esc(lesson.summary)}</p><div class="meta"><span>workshop · ${esc(lesson.duration)}</span><span>evidence · ${lesson.evidenceIds.length} frozen records</span><span>gate · build + explain</span></div>
      <div class="watch"><span class="watch-index">▶</span><span><strong>${esc(lesson.watch[0])}</strong><small>${esc(lesson.watch[2])}</small></span><a href="${lesson.watch[1]}">Open source video ↗</a></div>
    </div>
    <section><div class="objective-grid"><div><p class="kicker">Before the source</p><h2>Predict first.</h2><p>Write a one-sentence prediction for the mechanism below. Keep it visible while you work; revise it only after the build gives you evidence.</p></div><div><h3>Demonstrated objectives</h3><ol>${objectiveHtml}</ol></div></div><div class="concept-rail" aria-label="Lesson mechanism">${modelHtml}</div></section>
    <section><div class="section-head"><h2>The mental model</h2><p>The page carries the reference detail. The generated HTML motion study below carries the sequence: watch the relation change, then return to the code.</p></div><div class="video-shell">${videoEmbed}</div></section>
    <section><div class="explain-grid">${explainHtml}</div></section>
    <section><div class="section-head"><h2>The workbench</h2><p>Type this shape yourself. The snippet is a compass, not a complete solution.</p></div><div class="workbench"><div class="code"><pre><code>${esc(lesson.code)}</code></pre></div><div class="lab"><h3>Build gate</h3><ol>${labHtml}</ol></div></div></section>
    <section><h2>Failure signatures</h2><div class="bugs">${bugHtml}</div></section>
    <section><div class="section-head"><h2>Diagnostic checks</h2><p>A correct click is practice, not proof. Explain the answer aloud and use the build gate for demonstrated mastery.</p></div><div class="quiz">${quizHtml}</div></section>
    <section><div class="source-grid"><div><h2>Primary evidence</h2><ol class="sources">${citationHtml}</ol></div><div><h3>Evidence record IDs</h3><p><code>${lesson.evidenceIds.join('</code> · <code>')}</code></p><p>These IDs connect the page, motion project, checks, and frozen source snapshot.</p></div></div></section>
  </main><footer class="footer"><button class="complete" data-complete="${lesson.slug}" data-next="${next ? './' + next.slug : './index'}">Record build gate</button><span>${next ? `Next · ${esc(next.title)}` : 'Course synthesis complete'}</span></footer></div>
  <script>for(const q of document.querySelectorAll('.question')){for(const b of q.querySelectorAll('.choice'))b.addEventListener('click',()=>{const ok=Number(b.dataset.choice)===Number(q.dataset.answer);for(const x of q.querySelectorAll('.choice'))x.classList.remove('correct','wrong');b.classList.add(ok?'correct':'wrong');q.querySelector('.feedback').textContent=ok?'Correct. '+q.dataset.explanation:'Not yet. Rebuild the mechanism and explain which step your choice changes.'})}document.querySelector('.complete').addEventListener('click',e=>{const done=JSON.parse(localStorage.getItem('llm-course-progress')||'[]');if(!done.includes(e.currentTarget.dataset.complete))done.push(e.currentTarget.dataset.complete);localStorage.setItem('llm-course-progress',JSON.stringify(done));location.href=e.currentTarget.dataset.next})</script>
  </body></html>`
}

function videoCss() {
  return `.stage{position:absolute;inset:0;overflow:hidden;background:#0b120e;color:#eff5e9;font-family:"Avenir Next","Segoe UI",system-ui;padding:58px 66px}.eyebrow{margin:0 0 14px;color:#d9ff62;font:800 16px/1 ui-monospace,"SF Mono",monospace;letter-spacing:.16em;text-transform:uppercase}.stage h1{margin:0;font:800 56px/1.02 ui-monospace,"SF Mono",monospace;letter-spacing:-.055em;max-width:980px}.sub{color:#aebcaf;font-size:20px;max-width:780px}.flowline{display:grid;grid-template-columns:repeat(5,1fr);gap:14px;margin-top:48px}.node{min-height:150px;border:1px solid #526258;padding:16px;display:flex;align-items:flex-end;font:800 17px/1.25 ui-monospace,"SF Mono",monospace;transform-origin:left center}.node.hot{background:#d9ff62;color:#101713;border-color:#d9ff62}.diagram{display:grid;grid-template-columns:.9fr 1.1fr;gap:54px;align-items:center;height:100%}.big{font:900 118px/1 ui-monospace,"SF Mono",monospace;color:#d9ff62;letter-spacing:-.09em}.mechanism{position:relative;height:430px;border:1px solid #3a4a40;background:linear-gradient(135deg,#111d16,#0b120e)}svg{width:100%;height:100%}.synthesis{display:grid;grid-template-columns:1.2fr .8fr;gap:50px;height:100%;align-items:center}.gate{border-top:5px solid #d9ff62;padding-top:24px}.gate h2{font:800 48px/1.05 ui-monospace,"SF Mono",monospace;margin:0 0 22px}.check{display:flex;gap:14px;align-items:center;margin:13px 0;color:#cbd7cc}.check:before{content:"";width:13px;height:13px;border:1px solid #d9ff62}.stamp{width:260px;height:260px;border:2px solid #d9ff62;border-radius:50%;display:grid;place-items:center;text-align:center;color:#d9ff62;font:900 30px/1.15 ui-monospace,monospace;transform:rotate(-7deg)}`
}

function sceneHtml(lesson, index, kind) {
  const n = String(index + 1).padStart(2, '0')
  const id = lesson.id
  if (kind === 1) return `<div class="stage"><p class="eyebrow">${n} · orient</p><h1 data-html-video-id="${id}-title">${esc(lesson.title)}</h1><p class="sub">${esc(lesson.summary)}</p><div class="flowline" data-html-video-id="${id}-flow">${lesson.visual.map((label, i) => `<div class="node ${i === lesson.visual.length - 1 ? 'hot' : ''}" data-html-video-id="${id}-node-${i}">${esc(label)}</div>`).join('')}</div></div>`
  if (kind === 2) return `<div class="stage"><div class="diagram"><div><p class="eyebrow">${n} · mechanism</p><div class="big" data-html-video-id="${id}-number">0${Math.min(9,index + 1)}</div><h1>${esc(lesson.model[2])}</h1><p class="sub">${esc(lesson.explain[0][1])}</p></div><div class="mechanism" data-html-video-id="${id}-diagram"><svg viewBox="0 0 620 430" role="img" aria-label="${esc(lesson.model.join(' to '))}"><defs><marker id="${id}-arrow" markerWidth="10" markerHeight="10" refX="7" refY="3" orient="auto"><path d="M0 0L7 3L0 6Z" fill="#d9ff62"/></marker></defs>${lesson.model.map((label,i)=>{const x=60+(i%2)*300;const y=42+Math.floor(i/2)*125;return `<rect x="${x}" y="${y}" width="240" height="72" fill="${i===2?'#d9ff62':'#15231a'}" stroke="#718177"/><text x="${x+120}" y="${y+43}" text-anchor="middle" fill="${i===2?'#111713':'#edf4e8'}" font-size="18" font-family="monospace">${esc(label)}</text>${i<lesson.model.length-1?`<path d="M${x+240} ${y+36} C${x+270} ${y+36},${60+((i+1)%2)*300-30} ${42+Math.floor((i+1)/2)*125+36},${60+((i+1)%2)*300} ${42+Math.floor((i+1)/2)*125+36}" fill="none" stroke="#d9ff62" stroke-width="3" marker-end="url(#${id}-arrow)"/>`:''}`}).join('')}</svg></div></div></div>`
  return `<div class="stage"><div class="synthesis"><div class="gate" data-html-video-id="${id}-gate"><p class="eyebrow">${n} · build gate</p><h2>${esc(lesson.objectives[0])}</h2>${lesson.lab.slice(0,3).map((item,i)=>`<div class="check" data-html-video-id="${id}-check-${i}">${esc(item)}</div>`).join('')}</div><div class="stamp" data-html-video-id="${id}-stamp">BUILD<br>THEN<br>EXPLAIN</div></div></div>`
}

function sceneScript(lesson, kind) {
  const id = lesson.id
  if (kind === 1) return `var p=h.ease.outCubic(progress);var t=root.querySelector('[data-html-video-id="${id}-title"]');var f=root.querySelector('[data-html-video-id="${id}-flow"]');t.style.opacity=String(h.phase(p,0,.24));t.style.transform='translate3d(0,'+h.lerp(24,0,h.phase(p,0,.24))+'px,0)';f.style.opacity=String(h.phase(p,.18,.62));for(var i=0;i<5;i++){var n=root.querySelector('[data-html-video-id="${id}-node-'+i+'"]');n.style.transform='scaleX('+h.lerp(.08,1,h.phase(p,.22+i*.09,.48+i*.09))+')';}`
  if (kind === 2) return `var p=h.ease.outCubic(progress);var d=root.querySelector('[data-html-video-id="${id}-diagram"]');var n=root.querySelector('[data-html-video-id="${id}-number"]');d.style.opacity=String(h.phase(p,.12,.42));d.style.transform='translate3d('+h.lerp(45,0,h.phase(p,.12,.5))+'px,0,0)';n.style.opacity=String(h.phase(p,0,.28));n.style.transform='scale('+h.lerp(.82,1,h.phase(p,0,.4))+')';`
  return `var p=h.ease.outCubic(progress);var g=root.querySelector('[data-html-video-id="${id}-gate"]');var s=root.querySelector('[data-html-video-id="${id}-stamp"]');g.style.opacity=String(h.phase(p,0,.38));g.style.transform='translate3d('+h.lerp(-38,0,h.phase(p,0,.42))+'px,0,0)';s.style.opacity=String(h.phase(p,.42,.76));s.style.transform='rotate('+h.lerp(-18,-7,h.phase(p,.42,.8))+'deg) scale('+h.lerp(1.18,1,h.phase(p,.42,.8))+')';`
}

function videoProject(lesson, index, sourceHash) {
  const layouts = ['full-width', 'diagram', 'split']
  const transitions = ['cut', 'zoom', 'crossfade']
  return {
    kind: 'html-video-project',
    version: 2,
    id: `build-an-llm-from-first-principles-${lesson.id}`,
    title: `${lesson.title} · motion study`,
    width: 1280,
    height: 720,
    fps: 30,
    globalCss: 'scenes/shared.css',
    variables: [],
    assets: [],
    captions: { defaultOn: true, minWords: 2, maxWords: 6, pauseMs: 360 },
    source: { evidenceIds: lesson.evidenceIds, sourceHash },
    manualOverrides: [],
    scenes: [1, 2, 3].map((kind) => ({
      id: `${lesson.id}-scene-${kind}`,
      label: kind === 1 ? 'Orient the mechanism' : kind === 2 ? 'Trace the mechanism' : 'Pass the build gate',
      teachingJob: kind === 1 ? 'Name the lesson pipeline.' : kind === 2 ? 'Show the central transformation spatially.' : 'Convert the model into an observable build gate.',
      evidenceIds: lesson.evidenceIds,
      layout: layouts[kind - 1],
      html: `scenes/0${kind}.html`,
      script: `scenes/0${kind}.js`,
      durationMs: 6000,
      cues: [],
      transition: transitions[kind - 1],
    })),
  }
}

function lessonRecord(lesson, index) {
  const previous = lessons[index - 1]
  const objectiveId = `${lesson.id}-mastery`
  const publishedVideo = publishedVideos[lesson.id]
  return {
    id: lesson.id,
    slug: lesson.slug,
    title: lesson.title,
    summary: lesson.summary,
    objectives: lesson.objectives,
    prerequisites: previous ? [previous.id] : [],
    evidenceIds: lesson.evidenceIds,
    sourceDependencies: lesson.dependencies,
    page: `lessons/${String(index + 1).padStart(2, '0')}-${lesson.slug}/page.html`,
    videoProject: `lessons/${String(index + 1).padStart(2, '0')}-${lesson.slug}/video.project.json`,
    ...(publishedVideo?.compositionId ? { compositionId: publishedVideo.compositionId } : {}),
    durationTargetMinutes: 7,
    checks: lesson.checks.map(([id, prompt, choices, answer, explanation, kind]) => ({
      id,
      prompt,
      choices,
      answer,
      explanation,
      evidenceIds: lesson.evidenceIds,
      objectiveId,
      kind,
      expectedReasoning: explanation,
      feedback: {
        correct: `Correct. ${explanation}`,
        misconceptions: Object.fromEntries(choices.map((_, choiceIndex) => [String(choiceIndex), choiceIndex === answer ? 'Supported by the lesson mechanism.' : 'This choice changes or skips a causal step in the evidence-backed mechanism.'])),
      },
      masteryTransition: kind === 'transfer' ? 'demonstrated' : 'practiced',
    })),
    mastery: [{
      id: objectiveId,
      objective: lesson.objectives[0],
      successCriteria: [`Complete the ${slugLabel(lesson.slug)} build gate and explain the result without source prompts.`],
      prerequisiteObjectiveIds: previous ? [`${previous.id}-mastery`] : [],
      initialState: 'unseen',
    }],
    practice: {
      retrieval: `Predict the ${lesson.model.join(' → ')} mechanism before watching.`,
      guided: `Rebuild the lesson artifact with shape and invariant checks.`,
      transfer: `Change the corpus or one architecture choice and explain the observed difference.`,
      feedback: `Compare the learner’s explanation, build output, and failure diagnosis with the cited mechanism.`,
    },
    productionSlice: `production/${String(index + 1).padStart(2, '0')}-${lesson.slug}.md`,
    status: 'authored',
  }
}

function courseProject(sourceHash) {
  return {
    kind: 'html-course-project',
    version: 1,
    id: 'build-an-llm-from-first-principles',
    title: 'Build an LLM from First Principles',
    description: 'A build-first, source-grounded course from scalar autodiff through a decoder-only Transformer, tokenizer, training system, and evaluation path.',
    audience: 'Python programmers who know basic algebra and want to build—not merely use—a small language model before attempting GPT-2-scale systems work.',
    depth: 'intermediate',
    learningOutcomes: [
      'Implement and verify reverse-mode automatic differentiation.',
      'Train and evaluate probabilistic character language models.',
      'Trace tensor shapes through embeddings, MLPs, and hierarchical context models.',
      'Diagnose initialization, activation, gradient, and update failures.',
      'Derive and implement causal multi-head self-attention.',
      'Train and test a byte-pair tokenizer.',
      'Assemble a decoder-only Transformer and overfit one batch.',
      'Run a budgeted, restartable training experiment.',
      'Evaluate checkpoints and separate base-model, sampling, and post-training claims.',
    ],
    visibility: 'private',
    voiceProfile: 'precise-engineer',
    designPath: 'design.md',
    source: { manifestPath: 'source/manifest.json', evidencePath: 'source/evidence.jsonl', fingerprintsPath: 'source/fingerprints.json' },
    learning: { learnerPath: 'learning/LEARNER.md', glossaryPath: 'learning/GLOSSARY.md', resourcesPath: 'learning/RESOURCES.md', recordsDirectory: 'learning/records', masteryModel: 'evidence-state' },
    production: { specificationPath: 'COURSE-SPEC.md', slicesDirectory: 'production', strategy: 'vertical-slices' },
    website: { slug: 'build-an-llm-from-first-principles' },
    modules: modules.map(([id, title, summary]) => ({ id, title, summary, lessons: lessons.map(lessonRecord).filter((_, index) => lessons[index].moduleId === id) })),
    generation: { createdAt: new Date().toISOString(), sourceFingerprint: sourceHash, privatePreviewOnly: true },
  }
}

const sourceManifest = JSON.parse(await readFile(join(root, 'source/manifest.json'), 'utf8'))
sourceManifest.sourceType = 'research'
sourceManifest.sourceUri = 'topic:build a small decoder-only language model from first principles using the complete Karpathy Zero-to-Hero sequence and primary references'
sourceManifest.privacy = { uploadMode: 'used-excerpts', safeToExposePaths: false }
const sourceHash = sourceManifest.fingerprint

await rm(join(root, 'lessons'), { recursive: true, force: true })
await rm(join(root, 'production'), { recursive: true, force: true })
await mkdir(join(root, 'lessons'), { recursive: true })
await mkdir(join(root, 'production'), { recursive: true })
await mkdir(join(root, 'learning', 'records'), { recursive: true })

for (const [index, lesson] of lessons.entries()) {
  const lessonRoot = join(root, 'lessons', `${String(index + 1).padStart(2, '0')}-${lesson.slug}`)
  const scenesRoot = join(lessonRoot, 'scenes')
  await mkdir(scenesRoot, { recursive: true })
  const record = lessonRecord(lesson, index)
  await Promise.all([
    writeFile(join(lessonRoot, 'lesson.json'), `${JSON.stringify(record, null, 2)}\n`),
    writeFile(join(lessonRoot, 'page.html'), lessonPage(lesson, index)),
    writeFile(join(lessonRoot, 'BRIEF.md'), `# ${lesson.title}\n\nTeaching job: ${lesson.summary}\n\nEvidence: ${lesson.evidenceIds.join(', ')}\n\nBuild gate: ${lesson.lab[0]}\n`),
    writeFile(join(lessonRoot, 'SCRIPT.md'), `# Silent deterministic motion study\n\nThe page carries detailed prose. The 18-second HTML motion study orients the pipeline, traces the central mechanism, and lands on the build gate. No narration is used; all instructional text is visible and the video remains meaningful without audio.\n`),
    writeFile(join(lessonRoot, 'STORYBOARD.md'), `# Storyboard\n\n1. Orient: ${lesson.visual.join(' → ')}.\n2. Trace: ${lesson.model.join(' → ')}.\n3. Gate: ${lesson.objectives[0]}\n\nTransitions: cut to the mechanism, zoom into causal detail, crossfade to the synthesis gate.\n`),
    writeFile(join(lessonRoot, 'video.project.json'), `${JSON.stringify(videoProject(lesson, index, sourceHash), null, 2)}\n`),
    writeFile(join(scenesRoot, 'shared.css'), videoCss()),
    ...[1, 2, 3].flatMap((kind) => [
      writeFile(join(scenesRoot, `0${kind}.html`), sceneHtml(lesson, index, kind)),
      writeFile(join(scenesRoot, `0${kind}.js`), sceneScript(lesson, kind)),
    ]),
    writeFile(join(root, 'production', `${String(index + 1).padStart(2, '0')}-${lesson.slug}.md`), `# ${String(index + 1).padStart(2, '0')} — ${lesson.title}\n\n## Learner-visible result\nA complete lesson page, deterministic HTML motion study, two diagnostic checks, and the build gate: ${lesson.lab[0]}\n\n## Depends on\n${index ? lessons[index - 1].title : 'Nothing'}\n\n## Acceptance\n- [x] Page claims and check answers cite ${lesson.evidenceIds.join(', ')}.\n- [x] Three distinct video framing families show orientation, mechanism, and synthesis.\n- [x] Build gate produces observable code or evaluation output.\n- [x] Transfer task requires a changed corpus or architecture choice.\n\n## Source scope\n${lesson.dependencies.map((item) => `- ${item}`).join('\n')}\n`),
  ])
}

await Promise.all([
  writeFile(join(root, 'source/manifest.json'), `${JSON.stringify(sourceManifest, null, 2)}\n`),
  writeFile(join(root, 'course.project.json'), `${JSON.stringify(courseProject(sourceHash), null, 2)}\n`),
  writeFile(join(root, 'index.html'), courseIndex()),
  writeFile(join(root, 'COURSE.md'), `# Build an LLM from First Principles\n\nThis is a build-first course organized around eleven observable gates. Karpathy’s complete Zero-to-Hero playlist remains the primary workshop, reordered by dependency and supplemented with primary papers, official PyTorch references, generated deterministic HTML motion studies, diagnostic checks, and an honest compute ladder.\n\n## Default path\n\nLaptop-scale autodiff and character models → small decoder-only Transformer → optional single-GPU training → optional GPT-2 systems reproduction.\n\n## Completion evidence\n\nA source repository, passing shape/gradient/overfit checks, a frozen tokenizer, a restartable checkpoint, an evaluation note, generated samples with disclosed decoding settings, and a five-minute explanation of the full data-to-update loop.\n`),
  writeFile(join(root, 'COURSE-SPEC.md'), `# Course specification: Build an LLM from First Principles\n\n## Learning problem\nLearners can often follow a GPT implementation while lacking a reliable causal model of gradients, tensor shapes, language-model loss, attention, tokenization, training health, and evaluation. That gap makes copied systems hard to debug and expensive experiments easy to misread.\n\n## Learner and finish line\nPython programmers with basic algebra and a vague recollection of calculus. From a blank repository, they can implement, train, evaluate, and explain a small decoder-only language model and can map each component to a GPT-2-shaped system without pretending that scale or assistant behavior comes for free.\n\n## Learner journeys\n1. As a builder, I want every abstraction reduced to a testable mechanism, so I can debug failures without guessing.\n2. As a compute-conscious learner, I want CPU, single-GPU, and cluster lanes, so I can progress without an accidental cloud bill.\n3. As a model evaluator, I want claims tied to a metric, dataset, and decoding policy, so I can report results honestly.\n\n## Teaching decisions\n- Preserve all ten Karpathy playlist videos, but reorder work by prerequisite.\n- Require prediction before explanation and a build gate after each source.\n- Use scalar autograd before PyTorch autograd, a bigram before an MLP, hierarchy before attention, and a tiny run before GPT-2 systems work.\n- Keep base-model pretraining, sampling policy, SFT, and preference optimization as distinct stages.\n- Treat tensor shape annotations, one-batch overfitting, reference compatibility, and checkpoint recovery as recurring invariants.\n\n## Artifact decisions\n- Pages are searchable technical references with code-shaped compasses, failure signatures, labs, and citations.\n- Silent deterministic HTML motion studies teach sequence and spatial causality without duplicating prose.\n- YouTube videos remain linked primary workshops; no remote media is required for the page to render.\n- Two diagnostic checks per lesson measure application or discrimination; build gates carry mastery evidence.\n\n## Evidence and uncertainty\n- Frozen snapshot: 14 primary or authoritative source files and 125 evidence chunks.\n- GPT-2 reproduction cost and timing are hardware- and date-dependent; the course never promises a fixed price or runtime.\n- nanochat and CS336 are stretch continuations, not prerequisites.\n- The course teaches a decoder-only text model; multimodal models and production safety operations are excluded.\n\n## Assessment decisions\n- Final demonstration: implement a small model, overfit one batch, train on a held-out split, resume a checkpoint, generate with fixed decoding settings, and explain every major tensor axis.\n- Each lesson has one objective-level mastery record and one changed-surface transfer task.\n- Video completion and correct guesses do not update mastery state.\n\n## Accessibility and delivery\n- Private preview, responsive single-column fallback, keyboard-operable checks, high contrast, reduced-motion support, semantic headings, and no audio dependency.\n\n## Exclusions\n- Frontier-scale distributed pretraining, multimodal tokenization, production serving, RL infrastructure, safety policy design, and claims of ChatGPT equivalence.\n\n## Open decisions\n- Learner-specific hardware lane and corpus choice can be selected after the orientation gate without changing the curriculum spine.\n`),
  writeFile(join(root, 'design.md'), `# Course design\n\n## Creative brief\n- Purpose: make a long technical journey feel like one inspectable machine.\n- Metaphor: a precision machine shop workbench—parts laid out, measured, assembled, and tested.\n- Display type: ui-monospace / SF Mono for mechanism labels and technical hierarchy.\n- Body type: Avenir Next / Segoe UI with Iowan Old Style for short orienting prose.\n- Dominant hue: deep graphite-green; accent: acid citron reserved for the active transformation and completed gate.\n- Signature: the five-station rail—data → tokens → logits → loss → update—reappears at course, lesson, and video scale.\n- Composition: spacious 1120px editorial column, asymmetrical section heads, flat surfaces, sharp technical edges.\n\n## Motion\nDeterministic, silent, 18-second studies. Three families per lesson: full-width pipeline, asymmetric mechanism diagram, split synthesis gate. No ambient loops. Every scene derives pixels from seek time and honors the caption-safe lower region even though narration is absent.\n\n## Accessibility\nNear-black on warm paper, citron never carries meaning alone, 16px minimum text, keyboard buttons, visible focus through native controls, reduced motion for documents, semantic labels for diagrams, and responsive single-column layouts.\n`),
  writeFile(join(root, 'learning/LEARNER.md'), `# Learner contract: Build an LLM from First Principles\n\n## Purpose\nBuild enough of the language-model stack personally that model behavior, loss curves, tensor-shape failures, and compute tradeoffs can be reasoned about instead of guessed.\n\n## Finish line\n- Implement and test a tokenizer, decoder-only Transformer, data loader, optimizer loop, checkpoint, evaluator, and sampler.\n- Overfit one batch, train a small corpus, resume from a checkpoint, and explain every major tensor axis.\n- Distinguish pretraining, decoding, supervised fine-tuning, and preference-based post-training.\n\n## Starting point\n- Comfortable writing basic Python functions and classes.\n- Familiar with algebra, arrays, and a vague high-school-calculus notion of a derivative.\n- PyTorch expertise is not assumed; tensor fluency is built in the course.\n\n## Constraints\n- Default path must work conceptually on a laptop and practically on CPU/MPS for tiny models.\n- Cloud work requires a written budget and a tested tiny run first.\n- Pages remain useful without YouTube access or audio.\n\n## Exclusions\n- Frontier-scale training, multimodal systems, production inference infrastructure, and full RLHF implementation.\n`),
  writeFile(join(root, 'learning/GLOSSARY.md'), `# Canonical glossary\n\n- **Autoregressive language model** — a model that factors a sequence into next-token conditional probabilities.\n- **Token** — an integer symbol produced by a tokenizer; not necessarily a word or character.\n- **Logit** — an unnormalized score over candidate outputs.\n- **Cross-entropy / negative log likelihood** — the training objective that penalizes low probability assigned to the observed next token.\n- **Gradient** — a local first-order sensitivity of a scalar objective to a parameter.\n- **Backpropagation** — reverse-mode accumulation of gradient contributions through a computation graph.\n- **Embedding** — a learned lookup table mapping token ids to continuous vectors.\n- **Context length / block size** — the maximum number of preceding tokens presented to the model for one prediction.\n- **Receptive field** — input positions capable of influencing a representation.\n- **Self-attention** — content-dependent weighted aggregation among positions in one sequence.\n- **Query / key / value** — learned projections that determine what a position seeks, offers, and transmits.\n- **Causal mask** — a constraint that prevents a position from attending to future tokens.\n- **Residual connection** — an identity path plus a learned update.\n- **Normalization** — a scale-management transform such as BatchNorm or LayerNorm, with distinct semantics.\n- **BPE** — byte-pair encoding, a tokenizer-training algorithm that repeatedly merges frequent adjacent token pairs.\n- **Pretraining** — broad next-token training that produces a base model.\n- **Supervised fine-tuning (SFT)** — continued training on curated input/output or conversation-formatted examples.\n- **Temperature** — an inference-time divisor on logits that changes distribution sharpness.\n- **Gradient accumulation** — summing scaled gradients across micro-batches before one optimizer step.\n- **Checkpoint** — serialized model and training state sufficient to evaluate or resume a run.\n`),
  writeFile(join(root, 'learning/RESOURCES.md'), `# Trusted resources\n\n## Core workshop\n- [Karpathy · Neural Networks: Zero to Hero](${sources.playlist[1]}) — authoritative for the ten-video build sequence, chapter maps, and exercises.\n- [nn-zero-to-hero](${sources.zeroRepo[1]}) — notebooks and lecture summaries.\n- [micrograd](${sources.micrograd[1]}) — scalar autodiff reference implementation.\n- [minBPE](${sources.minbpe[1]}) — tokenizer reference and exercises.\n- [build-nanogpt](${sources.buildNanoGpt[1]}) — commit-by-commit GPT-2 reproduction.\n\n## Primary papers and official references\n- [PyTorch tensors](${sources.torchTensors[1]}) and [autograd](${sources.torchAutograd[1]}) — framework semantics.\n- [Bengio et al. 2003](${sources.bengio[1]}) — embedding + MLP language-model lineage.\n- [Kaiming initialization](${sources.kaiming[1]}) and [Batch Normalization](${sources.batchnorm[1]}) — training scale and normalization.\n- [WaveNet](${sources.wavenet[1]}) — causal hierarchical receptive fields.\n- [Attention Is All You Need](${sources.attention[1]}) — Transformer architecture.\n\n## Continuations\n- [nanoGPT](${sources.nanoGpt[1]}) — compact training and fine-tuning code.\n- [nanochat](${sources.nanochat[1]}) — optional end-to-end base-model-to-chat continuation.\n- [Stanford CS336](${sources.cs336[1]}) — advanced systems assignments after the course gates.\n\n## Evidence gaps and cautions\n- Cloud prices, hardware throughput, and repository defaults change; verify them at run time.\n- GPT-2 training data is not reproduced exactly by common open corpora, so loss comparisons have domain gaps.\n- A base-model reproduction does not reproduce ChatGPT’s data, scale, safety systems, or post-training.\n`),
  writeFile(join(root, 'learning/records/0001-default-path.md'), `# Learning record 0001 — Default path\n\n## Observation\nNo learner-specific hardware or prerequisite evidence was provided. The requested outcome is to build an LLM from scratch using Karpathy-style courses.\n\n## Evidence\nThe course therefore begins with the lowest-level observable mechanisms and preserves a laptop-first path.\n\n## Consequence\nDo not route directly to the GPT-2 reproduction. Require the autograd, bigram, Transformer, tokenizer, one-batch-overfit, and checkpoint gates first. Hardware-specific remediation is selected only after the orientation lesson.\n`),
])

const authoredHash = createHash('sha256').update(JSON.stringify(lessons)).digest('hex')
console.log(JSON.stringify({ root, lessons: lessons.length, modules: modules.length, sourceHash, authoredHash }, null, 2))
