# Evaluate honestly; add chat behavior deliberately

Teaching job: Separate validation loss, benchmark behavior, sampling choices, and post-training so the final system’s claims stay precise.

Evidence: ev_c98e949f4e94d9c2ab7a, ev_5072864ec026b5b95c7a, ev_1219445d15f2f3af28de, ev_df8932cbfdd1abcd5390, ev_b757f4f5d01b6a65a508

Build gate: Freeze a validation split and decoding configuration before comparing checkpoints.
