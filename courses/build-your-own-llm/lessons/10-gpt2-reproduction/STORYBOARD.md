# Storyboard

1. Orient: shards → micro-batches → gradients → optimizer → checkpoint.
2. Trace: data shards → B×T batches → forward + loss → backward + accumulate → validate + checkpoint.
3. Gate: Implement a GPT-2-compatible module and load reference weights.

Transitions: cut to the mechanism, zoom into causal detail, crossfade to the synthesis gate.
