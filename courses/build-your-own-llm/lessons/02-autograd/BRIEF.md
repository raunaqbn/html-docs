# Build backpropagation from scalar values

Teaching job: Make a tiny reverse-mode autodiff engine so gradients stop feeling like hidden framework magic.

Evidence: ev_a7f5d7e6af731c1c980b, ev_f49dba4cb48bf7ec527f, ev_0a9c8a2be1259dd831c9

Build gate: Implement +, *, tanh, exp, pow, and a backward() topological traversal.
