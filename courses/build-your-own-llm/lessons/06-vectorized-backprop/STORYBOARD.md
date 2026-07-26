# Storyboard

1. Orient: upstream grad → local rule → shape reduction → parameter grad → comparison.
2. Trace: loss seed → softmax + NLL → linear transpose → elementwise derivative → scatter-add to embeddings.
3. Gate: Derive a vector-Jacobian product without materializing the full Jacobian.

Transitions: cut to the mechanism, zoom into causal detail, crossfade to the synthesis gate.
