# Transcript

Plain text of every ready chapter: each step's caption, the text drawn on the stage once it has settled, and the prose under the stage.
Read it to check wording and numbers across chapters without opening the components. It is generated — edit the source, then run
`node scripts/transcript.mjs` against a running dev server (`ONLY=13` for one chapter).

| # | chapter | steps |
|---|---|---|
| 01 | [Bare-minimum inference](01-inference.md) | 12 |
| 02 | [Attention, per decode step](02-attention.md) | 14 |
| 03 | [KV cache](03-kv-cache.md) | 10 |
| 04 | [Prefill vs decode](04-prefill-decode.md) | 10 |
| 05 | [Batching & continuous batching](05-batching.md) | 9 |
| 06 | [The scheduler](06-scheduler.md) | 9 |
| 07 | [KV memory](07-kv-memory.md) | 7 |
| 08 | [Prefix caching](08-prefix-caching.md) | 8 |
| 09 | [One request, end to end](09-one-request.md) | 9 |
| 10 | [Scheduler deep dive](10-engine.md) | 11 |
| 11 | [CUDA graphs](11-cuda-graphs.md) | 14 |
| 12 | [Piecewise CUDA graphs](12-piecewise-cuda-graph.md) | 12 |
| 13 | [torch.compile](13-torch-compile.md) | 11 |
| 14 | [Attention backends](14-attention-backends.md) | 13 |
| 15 | [Speculative decoding](15-speculative-decoding.md) | 8 |
| 16 | [Omni models](16-omni-models.md) | 5 |
| 17 | [Stages and schedulers](17-stages-and-schedulers.md) | 12 |
| 18 | [Between stages](18-between-stages.md) | 11 |
| 19 | [Sharing GPUs](19-sharing-gpus.md) | 6 |
| 20 | [Streaming audio decode](20-streaming-audio.md) | 6 |
| 21 | [Full duplex](21-full-duplex.md) | 8 |
| 22 | [The streaming cascade](22-streaming-cascade.md) | 8 |
| 23 | [Interruption](23-interruption.md) | 10 |
