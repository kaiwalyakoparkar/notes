# Lesson 19: Interview Prep

**Part 5: Going deeper** · about 10-15 hours spread over the job search (question bank in 2-3 sittings, one system design per day until all three are smooth, mock interviews) · [previous lesson](economics.md) · next lesson: none, this is the last lesson

> **Back to:** this lesson uses every lesson in the section. If an answer below feels thin, follow its link: [Latency & Cost Metrics](metrics.md), [KV Cache Math](kv-cache.md), [GPU Basics & the Roofline](gpu-basics.md), [vLLM Deep Dive](vllm.md), [SGLang, llama.cpp & Local](sglang-and-local.md), [Quantization](quantization.md), [Speculative Decoding](speculative-decoding.md), [kernels.md](kernels.md), [The Inference Gateway](gateway.md), [Observability](observability.md), [Multi-GPU & Disaggregation](parallelism.md), [TensorRT-LLM & Distributed Serving](tensorrt-and-distributed.md), [The Six Papers](papers.md), [Agent Inference Economics](economics.md).

## The story

You joined Kettle as its first inference engineer with no GPU background. Since then you measured TTFT on launch day ([Lesson 1](metrics.md)), fitted KV notebooks on a shelf ([Lesson 2](kv-cache.md)), survived the Black Friday rush behind a gateway ([Lesson 11](gateway.md)), shipped the local0 v2 router ([Lesson 14](capstone-router.md)), and priced the MCP tool burn for the CFO ([Lesson 18](economics.md)).

Now you apply for inference roles outside Kettle: at a model lab, a GPU cloud, a voice-AI company and an agent platform. Each company runs a "loop": a set of interviews on one day or over a few days. The rooms are always similar: a recruiter call, a coding round, a system design, a deep dive, and a hiring-manager talk that ends in an offer.

This lesson is that loop. You learn which role tests what, drill the question bank until every answer starts with a number, run three full system designs, memorise one cheat sheet, and map each lesson's project to public proof. At the end you negotiate with a high anchor and an explicit visa question.

![The interview loop](../assets/boards/inference/inf-interview-prep-story.png)

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| Interview loop | the full set of interviews one company runs for one role | five rooms you walk through, one after another |
| System design | an interview where you design a whole service on a whiteboard | drawing the floor plan of a new restaurant |
| Back-of-envelope maths | quick arithmetic with round numbers to get the size of an answer | counting plates and stoves on a napkin |
| Little's law | items in a system = arrival rate × time each item stays | guests seated = guests per minute × minutes per meal |
| SLO | a latency or quality target the service promises (for example p95 TTFT < 1 s) | "every plate reaches the table within 10 minutes" |
| Headroom | extra capacity kept for peaks and failures | spare tables for a busy night |
| Blast radius | how much capacity one failure takes down | how many tables go hungry when one stove breaks |
| Endpointing | deciding that a speaker has stopped talking | the waiter noticing the guest has finished ordering |
| Barge-in | the user starts talking while the agent speaks | a guest who interrupts the waiter |
| Portfolio | public repos, charts and posts that prove your claims | photos of the dishes you have cooked |
| Anchor | the first number said in a salary talk; it pulls the deal toward it | the first price on the table at a market |
| Level / band | the job grade, and the salary range for that grade | the size of the restaurant you will run |
| Sponsorship | the employer supports your work visa | the owner handles your work permit |

## What you will be able to do

- Name the six kinds of inference roles and say what each one tests, so you prepare for the right loop.
- Answer 40+ common questions with a number in the first 30 seconds.
- Run three full system-design interviews (big chat model, voice agent, agent platform) from requirements to cost.
- Do back-of-envelope maths from memory with one cheat sheet.
- Show proof (repos, charts, blogs) for every claim on your CV, tell your gateway/local0/rinne story well, and negotiate with a high anchor and an explicit visa question.

---

## Section 1: target roles and what each one interviews for

**Picture it.** Six doors into the same building. Behind each door, a different panel asks different questions. Pick the doors where your experience already opens the lock.

![Six doors into inference work](../assets/boards/inference/inf-interview-prep-roles.png)

| Role | Typical employers | What the loop tests | What proof impresses them |
|---|---|---|---|
| **Inference engineer** | model labs, large AI product companies | engine internals (scheduler, KV cache, batching), kernels and profiling, roofline arithmetic, one paper in depth, Python + some C++/CUDA | a profiler trace you explained, a kernel you wrote and benchmarked, an upstream PR to vLLM/SGLang |
| **ML platform / serving infra** | labs, big tech, scale-ups | Kubernetes, autoscaling, rollouts, multi-GPU deployment, reliability, cost; less kernel depth | a reproducible deployment (LWS, autoscaling on queue depth), cold-start numbers, a cost dashboard |
| **Agent infrastructure** | labs (agent products), agent startups | prefix caching, tool-call plumbing, sandboxes, evals, token economics, long context | an agent benchmark with cache-hit numbers, an eval harness, a cost-per-task analysis |
| **GPU cloud / serverless inference** | GPU clouds and inference providers | multi-tenant serving, engine comparisons, utilisation, $ per token, fast cold start, many models | an engine-vs-engine benchmark, a cost-per-1M-tokens model, a multi-model router |
| **Realtime voice / video AI** | voice-agent and video companies | latency budgets, streaming everything, tail latency (p95/p99), colocation of ASR/LLM/TTS | a voice-to-voice latency breakdown with p95, measured under load |
| **Agent platform (product)** | SaaS companies that ship agents | gateway, routing, quotas, observability, model mix, cost per task, safety | an inference gateway with budgets and fallbacks, a cost-per-task dashboard |

Almost every loop also contains:

- **Coding:** usually Python. Common shapes: an async client that measures TTFT/ITL under concurrency, a token-bucket rate limiter, an LRU cache, a tiny scheduler simulation, parsing and aggregating benchmark logs.
- **One system design:** see Section 3.
- **"Tell me about something you built and measured":** see Section 6.
- **For lab roles:** a deep dive into one project or paper, where they keep asking "why?" until you reach the hardware.

> 🙋 **Question:** *"I have no ML degree. Which doors are realistic first?"*
>
> Platform, agent-infra, agent-platform and GPU-cloud roles value production skills (gateways, Kubernetes, reliability, cost) as much as ML depth. Your Gravitee and local0 background maps directly to them. Pure inference-engineer roles at labs need the Part 5 depth from Lessons 15-17 (kernels, profiling, papers) plus public proof. Apply to both, but lead with the doors where your background is an advantage.

---

## Section 2: the question bank

**Picture it.** A flashcard deck. Read the question, say your answer out loud with a number in it, then turn the card.

Each answer is the short shape of a strong answer. Say the number first, then the reason. Open the answer only after you have said yours out loud.

### Metrics

**1. Define TTFT, TPOT, ITL and end-to-end latency. How do they relate?**
<details><summary>Model answer</summary>

TTFT (time to first token) is from request sent to first token received: queueing + prefill + network. TPOT (time per output token) is the average time between output tokens after the first. ITL (inter-token latency) is each individual gap; its distribution shows stalls. End-to-end latency ≈ TTFT + TPOT × (output tokens − 1). Example: TTFT 400 ms, TPOT 25 ms, 300 tokens → approx 0.4 + 0.025 × 299 ≈ 7.9 s.
</details>

**2. Why report p95/p99 and not the mean?**
<details><summary>Model answer</summary>

Users feel the tail. In streaming, one 2-second stall in a reply feels broken even if the mean ITL is 25 ms. Queueing makes LLM latency distributions heavy-tailed: under load, p99 TTFT can be 10× p50. SLOs are written on percentiles (for example p95 TTFT < 1 s), and autoscaling should react to them.
</details>

**3. What is goodput and why is it better than throughput?**
<details><summary>Model answer</summary>

Goodput is the rate of requests (often per GPU) that meet all SLOs, for example TTFT < 1 s and TPOT < 50 ms. Throughput counts every token or request, including the ones that missed the SLO. Pushing load higher can raise throughput while goodput falls, because queueing pushes more requests past the SLO. DistServe (OSDI 2024) made the term standard.
</details>

**4. How do you compute cost per 1M output tokens for a self-hosted model?**
<details><summary>Model answer</summary>

cost per 1M = GPU $/h ÷ (output tokens/s × 3,600 × utilisation) × 10^6. Example: 2× H100 at $5/h total, 1,500 output tokens/s measured at the SLO, 50% average utilisation → 5 ÷ (1,500 × 3,600 × 0.5) × 10^6 ≈ $1.85 per 1M. Count input tokens separately or use a blended rate; agent traffic is input-heavy.
</details>

**5. A user says "the model is slow". What do you ask first?**
<details><summary>Model answer</summary>

Slow to start or slow to write? Slow start = TTFT: long prompt (prefill), cache miss, or queueing. Slow writing = TPOT: model size vs bandwidth, large batch, long context (KV reads), prefill interference. Then: prompt length, output length, concurrency at the time, which replica, and the TTFT/ITL percentiles from the dashboard for that window.
</details>

### KV cache maths

**6. Give the KV cache formula and compute it per token for Llama-3.1-8B.**
<details><summary>Model answer</summary>

bytes per token = 2 (K and V) × layers × KV heads × head_dim × bytes per element. Llama-3.1-8B: 2 × 32 × 8 × 128 × 2 = 131,072 bytes = 128 KiB per token in BF16. 64 KiB in FP8.
</details>

**7. How much KV cache does one 128k-token request on Llama-3.1-70B need?**
<details><summary>Model answer</summary>

Per token: 2 × 80 × 8 × 128 × 2 = 327,680 bytes = 320 KiB. × 131,072 tokens = 40 GiB (approx 43 GB) in BF16 for one request. That is half an H100. FP8 KV halves it. Long context is a memory problem before it is a compute problem.
</details>

**8. What do GQA, MQA and MLA change?**
<details><summary>Model answer</summary>

MHA keeps K/V for every attention head. GQA shares one K/V head per group of query heads: Llama-3.1-70B has 64 query heads and 8 KV heads, so 8× less KV cache than MHA. MQA uses one KV head for all query heads (Character.AI and early PaLM used it). MLA (DeepSeek-V2/V3) stores a compressed latent vector per token and reconstructs K/V; the DeepSeek-V2 paper reports a 93.3% KV cache reduction vs DeepSeek 67B. Less KV per token means bigger batches and longer contexts per GPU.
</details>

**9. How many concurrent 8k-token requests fit for Llama-3.1-8B on one H100 80GB?**
<details><summary>Model answer</summary>

Memory budget at `--gpu-memory-utilization 0.9`: approx 72 GB. Weights approx 16 GB, activations and CUDA graphs approx 3-5 GB → approx 52 GB for KV. One request = 8,192 × 128 KiB = 1 GiB. So approx 48 requests in BF16 KV, approx 96 with FP8 KV. Check against the "KV cache size" and "maximum concurrency" lines that vLLM logs at startup.
</details>

### GPU and roofline

**10. Why is decode memory-bound?**
<details><summary>Model answer</summary>

At batch 1, each weight (2 bytes in BF16) is read once and used for 2 FLOPs (one multiply-add), so arithmetic intensity is approx 1 FLOP/byte. The H100 ridge point is approx 989 TFLOPS ÷ 3.35 TB/s ≈ 295 FLOP/byte. Decode is far left of the ridge: the cores wait for HBM. Batching raises intensity because one weight read serves many requests.
</details>

**11. What is the maximum single-stream decode speed for Llama-3.1-8B BF16 on an H100?**
<details><summary>Model answer</summary>

Approx 3.35 TB/s ÷ 16 GB ≈ 209 tokens/s as a ceiling (approx 4.8 ms per token). Real engines reach approx 70-85% of bandwidth, so approx 150-180 tokens/s. FP8 weights roughly double the ceiling. Long contexts lower it, because the KV cache is read too.
</details>

**12. At what batch size does decode become compute-bound?**
<details><summary>Model answer</summary>

In theory when batch × 1 FLOP/byte reaches the ridge, approx batch 300 on H100 for BF16 weights. In practice decode stays memory-bound longer, because each request's KV cache read grows with context and does not get shared across the batch. So bigger batches keep improving throughput until KV memory or the TPOT SLO stops you.
</details>

**13. H100, A100 or L4 for an 8B chat model?**
<details><summary>Model answer</summary>

Decode speed scales with bandwidth: H100 approx 3.35 TB/s, A100 80GB approx 2.0 TB/s, L4 approx 0.3 TB/s. A single L4 gives approx 300 ÷ 16 ≈ 19 tokens/s ceiling at batch 1 in BF16 (better with FP8/INT4). L4 is cheap (approx $0.4-0.8/h) and fine for low-volume or quantized models; H100 wins on cost per token at high volume because it batches much more. Compute cost per 1M tokens at your SLO on each, then decide.
</details>

### vLLM and SGLang internals

**14. Explain PagedAttention in 60 seconds.**
<details><summary>Model answer</summary>

KV cache is split into fixed blocks (16 tokens by default). Each request has a block table that maps its logical blocks to physical blocks anywhere in memory. Blocks are allocated on demand, so waste is only in the last block, and blocks can be shared (prefix caching, parallel sampling) with copy-on-write. The paper measured that older systems used only 20.4-38.2% of KV memory for real tokens; vLLM gets 2-4× throughput from bigger batches.
</details>

**15. What are continuous batching and chunked prefill, and what does `--max-num-batched-tokens` control?**
<details><summary>Model answer</summary>

Continuous batching re-forms the batch every iteration: finished requests leave, waiting ones join (Orca). Chunked prefill splits a long prompt into chunks that are mixed with running decodes, so a big prompt does not stall everyone's next token. `--max-num-batched-tokens` caps the tokens processed per iteration (prefill chunks + decode tokens). Smaller → smoother ITL, slower TTFT for long prompts; larger → faster prefill, more ITL spikes.
</details>

**16. What does `--gpu-memory-utilization` do? What goes wrong if you set it badly?**
<details><summary>Model answer</summary>

It is the share of total GPU memory vLLM may use (weights + activations + KV cache); the KV cache gets what is left after a profiling run. Too high: OOM if another process (a second engine, a CUDA context, a monitoring agent) uses the GPU. Too low: fewer KV blocks, lower max concurrency, more preemption and queueing. Default 0.9; raise to 0.95 on a dedicated GPU after you check headroom.
</details>

**17. What is preemption in vLLM and how do you see it?**
<details><summary>Model answer</summary>

When running requests need new KV blocks and none are free, the scheduler pauses some requests and frees their blocks. They resume later and recompute their KV (older versions could also swap it to CPU). Symptoms: ITL and E2E latency spikes under load, and wasted compute. See it in the preemption counter on `/metrics` (`vllm:num_preemptions_total` in recent versions; check your version) and in log warnings. Fix: more KV memory (FP8 KV, higher utilisation, more GPUs), lower `--max-num-seqs`, or admission control.
</details>

**18. RadixAttention vs vLLM's Automatic Prefix Caching?**
<details><summary>Model answer</summary>

Same goal: reuse KV cache of shared prefixes across requests. SGLang keeps a radix tree of token sequences, matches the longest prefix, evicts LRU leaves, and schedules requests with long cached prefixes first. vLLM hashes each full KV block together with its prefix and looks blocks up in a hash table, evicting unreferenced blocks LRU. Both give large TTFT and cost wins on agent workloads; SGLang's cache-aware scheduling can raise hit rates further under load.
</details>

**19. When does prefix caching not help?**
<details><summary>Model answer</summary>

Four common causes. The requests share no prefix (one-shot unique prompts). Something unique sits at the start (a timestamp, request ID or user name before the system prompt). Traffic spreads across replicas without cache-aware routing. Cache memory is too small, so entries are evicted before reuse. Measure the hit rate; do not assume it.
</details>

### Quantization

**20. FP8 W8A8 vs INT4 weight-only (AWQ/GPTQ): when do you pick each?**
<details><summary>Model answer</summary>

FP8 W8A8 on Ada, Hopper or Blackwell (L4, H100, B200): it halves weight bytes and uses FP8 Tensor Cores. So it helps both memory-bound decode and compute-bound prefill, with very small quality loss on most models. INT4 weight-only quarters weight bytes. That is a big win for memory-bound decode at small batch, and for fitting big models on small GPUs (L4, 4090, Mac). The kernel converts weights to FP16, so at large batch (compute-bound) the gain shrinks. Always eval quality on your tasks.
</details>

**21. What does FP8 KV cache buy, and what is the risk?**
<details><summary>Model answer</summary>

Half the KV bytes: approx 2× more tokens in memory (more concurrency, longer context) and less KV read per decode step (lower TPOT at long context). Risk: small accuracy loss, larger on some models and long contexts; scaling factors matter. Enable with `--kv-cache-dtype fp8` and run your long-context eval before and after.
</details>

**22. How do you prove a quantized model is good enough?**
<details><summary>Model answer</summary>

Three numbers on the same holdout set: perplexity (sanity), task evals that match production (exact match, pass@1, judge scores on real prompts), and latency/throughput/memory at the target concurrency. Compare against the BF16 baseline with confidence intervals; gate the rollout on "no significant drop on the holdout" (a rinne-style harness). Watch long-context and tool-calling tasks, which degrade first.
</details>

### Speculative decoding

**23. How does speculative decoding work, and why is the output unchanged?**
<details><summary>Model answer</summary>

A cheap draft proposes γ tokens. The target scores all of them in one forward pass. Each draft token is accepted with probability min(1, p/q). On the first rejection, a token is sampled from the normalised max(0, p − q). So the output distribution equals the target's exactly (Leviathan et al.; Chen et al., 2023). With greedy decoding, the tokens are identical.
</details>

**24. What is the acceptance rate and when does speculation hurt?**
<details><summary>Model answer</summary>

α = chance a draft token is accepted. Expected tokens per target pass = (1 − α^(γ+1)) / (1 − α). Speed-up ≈ that ÷ (γ × c + 1), where c is draft cost / target cost. It hurts when α is low (creative, high-temperature text), when the draft is expensive, or at large batch where the GPU has no spare compute. Example: α = 0.5, γ = 8, c = 0.2 → 0.77×, slower.
</details>

**25. Which draft method for a code-editing assistant?**
<details><summary>Model answer</summary>

N-gram / prompt-lookup first: edits copy large spans from the file in the prompt, so α is high and the draft is free. EAGLE-style heads next for general text. A separate small draft model only if the family has one with a matching tokenizer. Measure α and TPOT at your real concurrency.
</details>

### Kernels

**26. Why is FlashAttention faster although it does more FLOPs?**
<details><summary>Model answer</summary>

Standard attention writes and reads the N × N score and probability matrices in HBM, so it is memory-bound. FlashAttention tiles Q, K, V into SRAM and uses online softmax (running max and sum), so the N × N matrix never goes to HBM. HBM traffic drops sharply; recomputation adds FLOPs, but FLOPs were not the bottleneck.
</details>

**27. What are CUDA graphs and why do serving engines use them?**
<details><summary>Model answer</summary>

A CUDA graph records a sequence of kernel launches once and replays it with one launch. Decode at small batch launches hundreds of small kernels per step. CPU launch overhead (approx 5-10 µs each in eager PyTorch) can be as large as the GPU work. Graphs remove the gaps. Limitation: shapes must be fixed. So vLLM captures graphs for a set of batch sizes and pads to the nearest one. Capture adds startup time and memory.
</details>

**28. What does `torch.compile` do for inference?**
<details><summary>Model answer</summary>

It traces the model into a graph (TorchDynamo), then the Inductor backend fuses elementwise and reduction ops and generates Triton kernels, cutting HBM round trips and launches. It can also be combined with CUDA graphs ("reduce-overhead" mode). Costs: compile time at startup (cache it), and recompiles when shapes change. vLLM uses it for its model code.
</details>

### Parallelism

**29. TP, PP, DP, EP: one sentence each and when to use them.**
<details><summary>Model answer</summary>

Tensor parallel splits each layer's matrices across GPUs (2 all-reduces per layer) to cut per-GPU memory and TPOT; use inside an NVLink domain. Pipeline parallel puts different layers on different GPUs and passes activations between stages; use across nodes when the model does not fit one node. Data parallel runs independent replicas; use for throughput. Expert parallel spreads MoE experts across GPUs with all-to-all token routing; use for large MoE models.
</details>

**30. Why keep TP inside one node?**
<details><summary>Model answer</summary>

Llama-3.1-70B decode at batch 64, TP=8: 160 all-reduces per step of approx 1 MiB. Over NVLink (approx 450 GB/s one direction, approx 10 µs latency) this is approx 2.3 ms per step. Over a 400 Gb/s network (approx 50 GB/s) it is approx 10 ms per step. That is twice the approx 5.3 ms weight-read time. TP across nodes destroys TPOT; use PP or EP across nodes.
</details>

**31. When do you disaggregate prefill and decode?**
<details><summary>Model answer</summary>

Use it when prompts are long, TPOT SLOs are strict and scale is high. Then prefill-decode interference costs real goodput. The interconnect must also move KV fast enough (a 2k-token prompt on 70B is approx 655 MB of BF16 KV). For small fleets or short prompts, chunked prefill on colocated GPUs is simpler and often enough.
</details>

**32. How would you serve Llama-3.1-405B?**
<details><summary>Model answer</summary>

Fit first: 810 GB in BF16, 405 GB in FP8. Option 1: FP8 on one 8× H100 node (640 GB, TP=8), the simplest. Option 2: BF16 on one 8× H200 node (1,128 GB). Option 3: BF16 on 2× H100 nodes, TP=8 inside each node and PP=2 across (LeaderWorkerSet on Kubernetes). Then check the KV budget and cold start (810 GB to load: stream weights, cache on NVMe). Also check the failure blast radius (16 GPUs per replica).
</details>

### Gateway and routing

**33. How do you rate-limit LLM traffic?**
<details><summary>Model answer</summary>

By tokens, not requests: one request can be 100 tokens or 200k. Use a token bucket per key/tenant charged with estimated tokens at admission (prompt tokens counted or estimated, plus `max_tokens`), then reconcile with actual usage from the response. Keep separate limits for input and output tokens and a concurrency limit. Return 429 with `Retry-After`. This is a gateway policy, the same pattern as API rate limiting.
</details>

**34. What is cache-aware routing and what is its trade-off?**
<details><summary>Model answer</summary>

Route requests with the same prefix (hash of the first N tokens, or session ID) to the replica that already holds that prefix's KV cache, for example with consistent hashing with bounded load. It raises the prefix-hit rate, so TTFT and cost drop. Trade-off: hot prefixes can overload one replica, so you need a load bound and spill-over to the next replica; and replica changes move keys.
</details>

**35. How do you do admission control and load shedding?**
<details><summary>Model answer</summary>

Admit a request only if the target replica (or pool) can still meet the SLO: watch waiting-queue length, KV cache usage and recent TTFT p95. When over the threshold, reject early with 429/503 and `Retry-After`, downgrade to a smaller model, or route to a fallback (a cloud API, local0's HTTP 424 pattern). Priority tiers decide who is shed first. Rejecting fast is better than accepting a request that will time out.
</details>

**36. Which signals drive autoscaling for LLM replicas?**
<details><summary>Model answer</summary>

Not CPU. Use requests waiting in the engine queue, KV cache usage, TTFT p95 and in-flight requests per replica. Scale on a leading signal (queue depth) and validate on the SLO (TTFT p95). Because cold start for big models takes minutes, keep a warm buffer and scale early; scale down slowly.
</details>

### Observability

**37. What is on your LLM serving dashboard?**
<details><summary>Model answer</summary>

Per model and replica, track latency: TTFT p50/p95/p99, ITL/TPOT p50/p95 and E2E latency. Track load: request rate, queue length (running vs waiting), KV cache usage %, preemptions and prefix cache hit rate. Track output: prompt and generation tokens/s, and error rate by type. Track hardware: GPU utilisation, memory and power (DCGM). Track cost per request and per 1M tokens per tenant. Plus goodput against the SLO.
</details>

**38. TTFT p95 doubled, GPU utilisation looks normal. Debug it.**
<details><summary>Model answer</summary>

Check queue time vs prefill time first. If waiting requests grew, it is a capacity or routing problem: a hot replica, broken cache-aware routing, or a replica down. If prefill time grew, look for longer prompts (a client change, more tools). Or the prefix-cache hit rate fell, because something unique now sits at the start of prompts. Also check preemptions (KV pressure) and long prompts that block short ones (chunked prefill settings). "GPU utilisation" from `nvidia-smi` only says a kernel was running, not that it was useful.
</details>

**39. How do you trace one LLM request end to end?**
<details><summary>Model answer</summary>

OpenTelemetry spans from the client through the gateway, the router and the engine, with the trace ID propagated in headers. Record model, prompt tokens, cached tokens, output tokens, TTFT, queue time and replica as span attributes (the OpenTelemetry GenAI semantic conventions define `gen_ai.*` attribute names). Join traces with engine metrics by replica and time.
</details>

### Economics

**40. Why are agents input-heavy, and what does that do to cost?**
<details><summary>Model answer</summary>

Each turn re-sends the whole context and gets a short tool call back. Total input over T turns ≈ T × base + growth × T²/2, so it grows with the square of turns; input:output ratios of 50:1 to 200:1 are normal. A 40-turn coding session can send approx 3.6M input tokens for 24k output. Prompt caching cuts the cost approx 80-90%; compaction limits the T² term.
</details>

**41. Why is a cache read so much cheaper than normal input on APIs?**
<details><summary>Model answer</summary>

The provider skips prefill compute for the cached prefix and only reads KV it already stores. Writes cost more than normal input (for example 1.25× for a 5-minute cache) because the KV must be kept in memory. On Claude's current models a hit costs 0.025-0.1× of the input price, depending on the model (Dec 2026 pricing page).
</details>

**42. Estimate the GPU cost of MCP tool schemas.**
<details><summary>Model answer</summary>

20 servers × 6 tools × 350 tokens = 42k tokens per turn. Prefill on a 70B model ≈ 2 × 70e9 × 42k ≈ 5.9e15 FLOPs. Add approx 40% for attention: ≈ 8.2e15 FLOPs. That is approx 8 H100-seconds per uncached turn in FP8 at 50% of peak. At 1M turns/day, approx 96 H100s are busy all day. Caching removes the compute, but not the KV memory (approx 13.8 GB BF16) or the extra decode reads. Fix it with tool search, scoping and stable ordering.
</details>

### System design quick probes

**43. How do you serve 200 fine-tuned variants of one base model?**
<details><summary>Model answer</summary>

Multi-LoRA serving: one copy of base weights, many small LoRA adapters loaded on demand (vLLM `--enable-lora`, with limits on adapters per batch and max rank). Requests with different adapters batch together using special kernels (the S-LoRA / Punica line of work). Route by adapter to replicas that already have it loaded; evict cold adapters LRU. Full fine-tunes would need 200 copies of the weights.
</details>

**44. How do you roll out a new (for example quantized) model version safely?**
<details><summary>Model answer</summary>

Offline gate first: run the holdout eval (quality) and the load benchmark (TTFT/TPOT/throughput at target concurrency) against the current version. Then shadow traffic (mirror requests, compare outputs and latency), then a canary at 1-5% by the gateway with automatic rollback on SLO or quality-signal regression, then ramp. Keep the old version warm until the new one has run through a peak.
</details>

---

## Section 3: three full system-design walkthroughs

**Picture it.** A pilot runs the same checklist before every flight, short or long. The seven steps are your checklist: you never skip one, even when the design looks easy.

![Seven steps for every system-design interview](../assets/boards/inference/inf-interview-prep-seven-steps.png)

Use the same seven steps every time. Interviewers grade the process as much as the answer.

```text
1. Clarify      users, traffic shape, prompt/output lengths, SLOs, quality bar, budget, regions
2. Estimate     tokens/s in and out, live sequences (Little's law), memory per replica, GPUs
3. Choose       model + precision, engine, GPU type, parallelism, replica size
4. Draw         gateway -> router -> replicas (+ pools, caches, fallbacks)
5. SLO path     walk one request through the TTFT and TPOT budgets
6. Operate      autoscaling, failures, rollouts, observability
7. Cost         $/h, $/month, $ per 1M tokens or per task; name the biggest lever
```

### Design 1: serve a 70B chat model to 10,000 users at p95 TTFT < 1 s

![Design: 70B chat](../assets/boards/inference/inf-interview-prep-design-70b.png)

**1. Clarify.** Ask, then state assumptions out loud:

- 10,000 **concurrent** users in the peak hour; a user sends a message approx every 60 s (reading and typing time).
- Prompt approx 1,500 tokens (system prompt + history), of which approx 70% is a cached prefix from the same conversation; approx 450 new tokens per request. Output approx 300 tokens.
- SLOs: p95 TTFT < 1 s; TPOT p95 < 50 ms (20 tokens/s is faster than people read, approx 5-6 tokens/s).
- Model: Llama-3.1-70B-class, one region to start.

**2. Estimate (the numbers).**

```text
request rate          = 10,000 / 60 s                  = ~167 requests/s
output tokens/s       = 167 x 300                      = ~50,000 tokens/s
new prefill tokens/s  = 167 x 450                      = ~75,000 tokens/s
decode time per req   = 300 tokens x ~50 ms             = ~15 s
live sequences        = 167 req/s x 15 s (Little's law) = ~2,500 at any moment
```

**3. Choose the replica.** Llama-3.1-70B in **FP8** on **2× H100** (TP=2):

```text
weights                 = ~71 GB of 160 GB
KV budget at 0.9 util   = 0.9 x 160 - 71 = ~73 GB  (minus activations; say ~70 GB)
KV per token (FP8)      = 2 x 80 x 8 x 128 x 1 = 160 KiB
KV per sequence         = 1,800 tokens x 160 KiB = ~295 MB  -> ~240 sequences max by memory

TPOT check at batch 96:  bytes per step = 71 GB weights + 96 x 295 MB KV = ~99 GB
                         ideal 99 GB / (2 x 3.35 TB/s) = ~15 ms; real ~2x = ~30 ms  -> under 50 ms
```

So the TPOT SLO, not memory, limits each replica to approx 96 live sequences. Why not TP=4? It lowers TPOT but costs twice the GPUs per replica; TP=2 already meets the SLO. Why not BF16? It would need TP=4 for the weights and leave less room for KV.

```text
replicas  = 2,500 / 96            = ~26
headroom  = x1.3 for peaks + 2 spare (failures, rollouts) = ~36 replicas = 72 H100
```

**4. Draw.** Gateway (auth, per-user quotas, token rate limits, admission control) → router → 36 vLLM or SGLang replicas. The router uses session affinity, so the conversation's prefix stays cached, and picks the least queue among candidates. Each replica runs prefix caching, chunked prefill and FP8 KV cache.

**5. Walk the TTFT budget (p95 < 1 s).**

```text
network + gateway + router              ~30-60 ms
queue wait (keep p95 under)             ~250 ms   <- admission control enforces this
prefill of 450 new tokens               2 x 70e9 x 450 / (2 GPUs x ~790 TFLOPS effective FP8) = ~40 ms
first decode step                       ~30 ms
total p95                               ~0.4 s typical; worst case cold 8k-token prompt: prefill ~0.7 s
```

Prefill load in total: 75,000 tokens/s × 140 GFLOP ≈ 1.05e16 FLOP/s, approx 13 H100s' worth at 40% of FP8 peak, spread over 72 GPUs. Chunked prefill keeps it from stalling decodes. If prompts get much longer (RAG, documents), consider a separate prefill pool (disaggregation).

**6. Operate.**

- **Autoscaling:** HPA (or KEDA) on waiting requests per replica and TTFT p95; warm buffer of 2-4 replicas because cold start of a 70B replica takes minutes.
- **Failures:** a replica dies → in-flight requests fail → gateway retries on another replica (only if no tokens were streamed yet) → that replica recomputes the prefill. The N+2 spare absorbs it.
- **Rollouts:** canary 5% by the gateway, compare TTFT/TPOT/error rate and a quality signal, then ramp.
- **Observability:** the dashboard from question 37, with goodput against both SLOs.

**7. Cost.**

```text
72 H100 x ~$2.50/h = ~$180/h = ~$131k/month (on-demand rental, late 2026, check current; reserved is cheaper)
output tokens/month at peak-hour rate if sustained: 50k x 3,600 x 730 = ~131B -> ~$1 per 1M output tokens
```

Biggest levers: real traffic is not at peak all day, so autoscaling down at night can cut 30-50%. FP8 was already a 2× lever. A smaller model for easy turns (routing) is the next one.

**What interviewers probe:**

- "Why 60 s think time?"
- "What if prompts are 10k tokens?" (disaggregate, or more TP for prefill)
- "Why not one huge TP=8 replica?" (blast radius; TP=2 meets the SLO; more replicas give better load balance)
- "How do you keep the cache hit rate under autoscaling?" (consistent hashing with bounded load, session affinity)

### Design 2: a voice agent with a 300 ms budget

![Voice agent latency budget](../assets/boards/inference/inf-interview-prep-voice.png)

**1. Clarify.** 300 ms from the moment the system decides the user has stopped speaking (after endpointing) to the first audio byte the user hears. Calls last approx 5 minutes, approx 25 turns. 2,000 concurrent calls at peak. Needs tool calls (look up an appointment). English first.

Say clearly: endpointing (deciding the user stopped) often costs 200-500 ms by itself with simple silence timers. Smarter endpointing (a model that predicts end of turn) is part of the latency design, even if it is outside the 300 ms.

**2. Budget (the numbers).**

| Stage | Budget | How |
|---|---|---|
| ASR final transcript | ~50 ms | streaming ASR; the partial transcript is already there, only finalise |
| network to LLM | ~20 ms | ASR, LLM and TTS in the same region, ideally the same node |
| LLM TTFT | ~110 ms | small model, prefix cache per call, no queue |
| first phrase | ~40 ms | approx 5-8 tokens at approx 5 ms each |
| TTS first audio | ~60 ms | streaming TTS that starts on the first phrase |
| network to user | ~20 ms | edge / WebRTC media server close to the user |

**3. Choose.** An 8B-class model in FP8 on H100: approx 8 GB of weights, so approx 2.4 ms per token for the weight read. Real TPOT is approx 4-6 ms at low batch. A 70B model would use most of the LLM budget on TPOT alone (approx 10-20 ms per token at TP=2-4) and on TTFT. For harder turns, use a bigger model only for tool-planning turns, or speak a "filler" phrase while the big model works.

**4. Make TTFT approx 100 ms reliable.**

- **Prefix cache per call with sticky routing:** each turn only prefills the new user words (approx 40-100 tokens, a few ms).
- **Low utilisation:** run decode replicas at approx 40-60% so requests do not queue. Queueing is the main source of p95/p99 spikes. This costs money; that is the price of voice.
- **Chunked prefill with a small token budget**, or separate replicas for long tool results, so one big prompt does not stall other calls.
- **Speculative decoding** (n-gram or EAGLE) works well at low batch and short replies.
- **Barge-in:** when the user interrupts, cancel the generation at once (free its KV blocks) and keep the conversation prefix cached.

**5. Capacity.**

```text
2,000 concurrent calls, one turn per ~12 s per call   = ~167 LLM requests/s
each turn: ~60 output tokens x ~6 ms                  = ~0.36 s of decode per request
live sequences (Little's law)                          = 167 x 0.4 s = ~67
at ~50% target utilisation and batch <= 16 per GPU for low TPOT -> ~8-10 GPUs for the LLM, plus N+2
```

The LLM fleet is small; ASR and TTS GPUs may be larger. Put them on the same nodes to remove network hops.

**6. Operate and measure.** The SLO is **p95 voice-to-voice latency** per turn, measured from end of user speech to first audio byte, broken down by stage (OpenTelemetry spans per stage). Alert on p95, not mean. Track barge-in rate and "dead air" events (silence > 1 s).

**7. Cost.** LLM cost per minute is small (see [economics.md](economics.md): approx $0.0004 per minute on a small API model). Self-hosted: approx 12 GPUs × $2.50/h ≈ $30/h for 2,000 concurrent calls ≈ $0.00025 per call-minute for the LLM part. Speech models and the low-utilisation rule usually dominate the bill.

> 🙋 **Question:** *"Why does voice need its own design? Is it not only chat with audio?"*
>
> Chat users accept a 1-2 second wait before text appears, and they read while it streams. On a phone call, 1 second of silence feels like the line dropped, and people start to talk over the agent. So the budget is 3-5 times tighter, it covers three models in a chain (ASR, LLM, TTS), and the tail matters more than the average. That changes the GPU choices: small models, low utilisation, and everything close together.

**What interviewers probe:**

- "Where does the time really go?" (endpointing and TTS, not only the LLM)
- "What if a tool call takes 800 ms?" (speak a short acknowledgement first, stream)
- "Why not a bigger model?" (TPOT and TTFT budgets)
- "How do you test it?" (replay recorded calls under load, measure p95 per stage)

### Design 3: an agent platform with heavy shared prefixes

![Design 3: an agent platform](../assets/boards/inference/inf-interview-prep-agent-platform.png)

**1. Clarify.** A platform hosts 5,000 customer agents. Each agent has its own system prompt and tool schemas: approx 12,000 tokens, identical for all sessions of that agent. Sessions run 10-30 turns, each adding approx 1-3k tokens. Peak 2,000 requests/s. Mixed models: an 8B model for most turns, a frontier API for hard ones. SLO: p95 TTFT < 1.5 s.

**2. Estimate the problem (the numbers).**

```text
uncached prefill load   = 2,000 req/s x 12,000 prefix tokens = 24M tokens/s
GPU cost if uncached    = 24M x 2 x 8e9 FLOPs / (40% x 989 TFLOPS) = ~970 H100s, for prefixes alone
with a 95% hit rate     = ~50 H100s
```

The whole design is about the **prefix-cache hit rate**.

```text
KV per token (8B, BF16)     = 128 KiB
one agent's prefix          = 12,000 x 128 KiB = ~1.6 GB
all 5,000 prefixes          = ~7.9 TB    -> cannot live in HBM anywhere
prefixes per replica (~40 GB KV budget) = ~25
```

**3. Architecture.**

- **Gateway:** auth per tenant, token budgets per tenant, MCP tool scoping per agent (only that agent's tools), model routing (small vs frontier).
- **Cache-aware router:** route by `agent_id` (the prefix owner) with consistent hashing and bounded load. Then each agent's sessions land on a small set of replicas that hold its prefix. Inside the set, prefer the replica that has this **session's** history cached (session affinity), then the least queue. A KV-aware router can read real cache state instead of guessing (Dynamo's router, the Gateway API Inference Extension's endpoint picker, or SGLang's router).
- **Engines:** SGLang (RadixAttention, cache-aware scheduling) or vLLM with prefix caching. Keep tool definitions first and in a fixed order (prompt layout contract with customers' agent builders).
- **Tiered KV cache:** HBM holds the hot set. CPU RAM per node (for example 1-2 TB) holds warm prefixes. Loading them back over PCIe is much faster than recomputing (LMCache, Dynamo KV block manager, or the engine's offload feature). Cold prefixes are recomputed or read from SSD.
- **Prefill/decode disaggregation** for cold-prefix requests: a prefill pool computes a 12k-token prefix once and ships KV to decode replicas; the decode pool keeps a steady TPOT.
- **Frontier fallback:** hard turns or overload go to an API that has its own prompt caching (pay cache-read prices).

**4. Walk one request.** Session turn 7 of agent A:

1. The gateway checks the tenant budget.
2. The router hashes agent A and picks replica 12, which holds A's prefix and this session's turns 1-6.
3. The engine finds a radix-tree match for 12k + 9k tokens.
4. It prefills only approx 1.5k new tokens (approx 60 ms), then decodes.

**5. Operate.** Metrics that matter: prefix-hit rate per tenant and per replica, KV usage, evictions per minute, TTFT split into queue vs prefill, cached vs uncached tokens per tenant (also the billing basis). Alert when a tenant's hit rate drops (they put a timestamp in the system prompt). Rebalance hot agents across more replicas when one exceeds the load bound.

**6. Cost and pricing.** Bill tenants like the API providers do: uncached input, cached input, output, at different prices. It aligns incentives: customers who keep prompts cache-friendly pay less, and your GPUs do less work.

**What interviewers probe:**

- "What happens when you add replicas?" (consistent hashing moves only a fraction of keys; warm new replicas from CPU-tier KV)
- "One tenant is 30% of traffic." (spread its key over N replicas, replicate its prefix)
- "How do you prove the router works?" (hit-rate dashboard, A/B test against round-robin)
- "Is longest-prefix-first scheduling fair?" (cap the waiting time)

---

## Section 4: back-of-envelope cheat sheet

**Picture it.** One napkin with every formula and number you need. If you can rewrite the napkin from memory, you can answer most questions in 30 seconds.

### Formulas

```text
weights (bytes)          = parameters x bytes per parameter        (BF16 2, FP8 1, INT4 0.5)
KV per token (bytes)     = 2 x layers x kv_heads x head_dim x bytes_per_element
KV per request           = KV per token x (prompt + output tokens)
decode ceiling, batch 1  = HBM bandwidth / weight bytes            (tokens/s)
decode step time         ~ (weight bytes + sum of KV bytes of the batch) / (bandwidth x ~0.7-0.85)
prefill FLOPs            ~ 2 x parameters x prompt tokens  (+ attention, which grows with prompt^2)
prefill time             ~ prefill FLOPs / (peak FLOPS x ~0.3-0.5)
E2E latency              ~ TTFT + TPOT x (output tokens - 1)
live sequences           = arrival rate x time in system           (Little's law)
cost per 1M tokens       = $/h / (tokens/s x 3,600 x utilisation) x 1e6
ring all-reduce traffic  = 2 x (N - 1) / N x message bytes per GPU
spec decoding tokens     = (1 - a^(g+1)) / (1 - a) per target pass  (a = acceptance, g = draft length)
agent total input        ~ T x base + growth x T^2 / 2
```

### Hardware (approx, dense, no sparsity)

| GPU | Memory | Bandwidth | BF16 dense | FP8 dense | Notes |
|---|---|---|---|---|---|
| H100 SXM | 80 GB HBM3 | ~3.35 TB/s | ~989 TFLOPS | ~1,979 TFLOPS | NVLink 4, ~900 GB/s per GPU (both directions) |
| H200 | 141 GB HBM3e | ~4.8 TB/s | ~989 TFLOPS | ~1,979 TFLOPS | same compute as H100, more and faster memory |
| B200 | ~180 GB HBM3e | ~8 TB/s | ~2,250 TFLOPS | ~4,500 TFLOPS | NVLink 5, FP4 support; check exact SKU |
| A100 80GB SXM | 80 GB HBM2e | ~2.0 TB/s | ~312 TFLOPS | no FP8 | |
| L40S | 48 GB GDDR6 | ~864 GB/s | ~362 TFLOPS | ~733 TFLOPS | PCIe, no NVLink |
| L4 | 24 GB GDDR6 | ~300 GB/s | ~121 TFLOPS | ~242 TFLOPS | low power, cheap |
| RTX 4090 | 24 GB GDDR6X | ~1 TB/s | ~165 TFLOPS | ~330 TFLOPS | consumer, no NVLink |
| T4 (free Colab) | 16 GB GDDR6 | ~320 GB/s | no BF16 (FP16 ~65) | no FP8 | Turing, sm_75 |

Links: PCIe Gen4 x16 ~32 GB/s, Gen5 x16 ~64 GB/s per direction. InfiniBand NDR 400 Gb/s ≈ 50 GB/s per NIC per direction.

### Models

| Model | Layers | KV heads | head_dim | KV per token BF16 | Weights BF16 |
|---|---|---|---|---|---|
| Qwen2.5-0.5B | 24 | 2 | 64 | 12 KiB | ~1 GB |
| Qwen2.5-7B | 28 | 4 | 128 | 56 KiB | ~15 GB |
| Llama-3.1-8B | 32 | 8 | 128 | 128 KiB | ~16 GB |
| Llama-3.1-70B | 80 | 8 | 128 | 320 KiB | ~141 GB |
| Llama-3.1-405B | 126 | 8 | 128 | 504 KiB | ~810 GB |

### Rules of thumb

- 1 token ≈ 4 characters ≈ 0.75 English words. People read approx 4-5 words/s, so 20 tokens/s streams faster than reading.
- Engines reach approx 70-85% of HBM bandwidth in decode and approx 30-50% of peak FLOPS in prefill (MFU).
- Kernel launch in eager PyTorch: approx 5-10 µs of CPU per op.
- Cold start for a 70B replica: minutes (weights download dominates).
- GPU failures at scale: approx 0.0005 per GPU per day (from the Llama 3 training report) → a 1,000-GPU fleet loses a GPU approx every 2 days.
- Prices (late 2026, check current): H100 approx $2-3/h, A100 80GB approx $1.2-1.8/h, L40S approx $0.8-1.2/h, L4 approx $0.4-0.8/h, RTX 4090 approx $0.3-0.7/h on RunPod / Lambda / Vast.ai.

### 🧪 Try it yourself: a 10-minute daily drill

🧮 **Python** (no dependencies). Run it each morning in the days before your interviews. Answer each prompt on paper, then check.

```python
# drill.py - random back-of-envelope questions with answers
import random
MODELS = {"Llama-3.1-8B": (8.0e9, 32, 8, 128), "Llama-3.1-70B": (70.6e9, 80, 8, 128), "Qwen2.5-7B": (7.6e9, 28, 4, 128)}
GPUS = {"H100": (80, 3.35e12, 989e12), "A100-80GB": (80, 2.0e12, 312e12), "L4": (24, 0.3e12, 121e12)}

name, (p, L, kvh, hd) = random.choice(list(MODELS.items()))
g, (mem, bw, fl) = random.choice(list(GPUS.items()))
ctx = random.choice([2048, 8192, 32768])
kv_tok = 2 * L * kvh * hd * 2
print(f"Model {name} in BF16 on {g}. Context {ctx} tokens.")
input("1) KV cache per token and per request? (Enter for answer)")
print(f"   {kv_tok/1024:.0f} KiB per token, {kv_tok*ctx/2**30:.2f} GiB per request")
input("2) Single-stream decode ceiling (tokens/s)?")
print(f"   {bw/(2*p):.0f} tokens/s  (= {bw/1e12:.2f} TB/s / {2*p/1e9:.0f} GB)")
input("3) Prefill time for the full context at 40% of peak?")
print(f"   {2*p*ctx/(0.4*fl):.2f} s  (linear layers only)")
input("4) How many such requests fit next to the weights at 90% memory use?")
free = 0.9 * mem * 1e9 - 2 * p
print(f"   {max(0, free) / (kv_tok*ctx):.0f} requests" + ("  (weights do not fit!)" if free <= 0 else ""))
```

**What to notice:** after 5-7 mornings you answer in seconds, and you start to see patterns: the L4 cannot hold a 70B model at all, a 32k context on 70B costs approx 10 GiB of KV cache per request, an eighth of an H100, prefill on an L4 is approx 8 times slower than on an H100.

---

## Section 5: portfolio checklist

**Picture it.** A chef's portfolio is photos of real dishes, each with the date and the kitchen. Your portfolio is the project from each lesson, each with its hardware, date and chart.

![Every lesson project becomes proof](../assets/boards/inference/inf-interview-prep-portfolio.png)

Every claim on your CV should point to proof: a repo, a chart, a post. Map each lesson's project to what it proves:

| Lessons | Project | Proves | Public artefact | Done? |
|---|---|---|---|---|
| Part 1 project ([Lesson 4](first-benchmark.md)) | First benchmark: vLLM OpenAI server, concurrency 1/4/16/64, TTFT/TPOT/tokens/s/cost table, reproducible script | you can measure correctly and reason with the roofline | repo + blog post with the table and 2 charts | ☐ |
| Part 2 project ([Lesson 7](agent-workloads.md)) | vLLM vs SGLang on the same model and agent workload (shared system prompt + tools), prefix-cache hit impact | you understand engine internals and agent traffic | repo + blog: "prefix caching for agents, measured" | ☐ |
| Part 3 project ([Lessons 8](quantization.md)-[9](speculative-decoding.md)) | Quantization matrix: BF16 / FP8 / AWQ INT4 / GGUF; quality (perplexity + task eval with a holdout) vs speed vs memory; speculative decoding acceptance rates | you can trade quality for speed with evidence | repo + one chart per axis + a short write-up | ☐ |
| Part 4 capstone ([Lesson 14](capstone-router.md)) | local0 v2 inference router: local vLLM/SGLang + cloud escalation, eval-gated, cost dashboard, OpenTelemetry + Prometheus/Grafana | you can build the platform layer end to end | repo + architecture board + dashboard screenshot + demo video | ☐ |
| [Lessons 15](gpu-programming.md)-[16](tensorrt-and-distributed.md) | Kernels lab (Triton add + softmax, a profiler trace explained), engines-compare (TRT-LLM vs vLLM), all-reduce benchmark | you can go below the engine | repo + trace screenshot with annotations | ☐ |
| [Lesson 17](papers.md) | `papers/` notes: one file per paper, same template, with your re-derived numbers | you can read research and connect it to code | repo of notes + one board per paper | ☐ |
| Part 5 project ([Lesson 18](economics.md)) | 2 deep blogs (agent inference economics; MCP token burn to GPU cost) + 1 talk proposal | you can explain and influence, not only build | 2 posts + CFP submission | ☐ |
| Ongoing | One upstream contribution (docs fix, benchmark script, small bug fix in vLLM, SGLang or a tool you used) | you work in the open-source ecosystem labs use | merged PR link | ☐ |

Quality bar for every repo: a README with hardware, versions, date and cost; one command to reproduce; raw results in CSV/JSON; charts generated by a script; one paragraph of conclusions with numbers. "Every claim needs a chart."

---

## Section 6: how to talk about your background

**Picture it.** A new restaurant hires a chef who ran front-of-house for years. That chef already knows queues, rush hours and angry guests. Tell the interviewers that story.

Your background is not "no ML experience". It is **production traffic management plus evaluation**, which is exactly the half of inference that model people often lack. Tell three stories, each with a number.

**Story 1: the gateway engineer (Gravitee).** Frame: "I work on an API gateway: policies, rate limits, quotas, multi-tenant traffic. LLM serving needs the same layer, with tokens instead of requests." Bridge to: token-based rate limiting, admission control, cache-aware routing, MCP tool scoping, fallbacks. Have one concrete example of a policy or plugin you built or shipped, and what it protected.

**Story 2: local0, a two-tier inference router.** Frame: "I built a RAG service behind a gateway. It serves a small local Qwen3 model. When the question is too hard, it returns HTTP 424, and the gateway re-routes to a cloud model." Then give the v2 numbers from the capstone: share of traffic served locally, TTFT locally vs cloud, cost per 1,000 questions before and after, and how you evaluate the escalation decision. Interviewers for agent-platform and GPU-cloud roles value this story. It is the same architecture they run, at small scale, with real measurements.

**Story 3: rinne, an eval harness.** Frame: "I built a Mac app that runs Claude Code workflows in scored rounds against a holdout set." Bridge to eval-gated rollouts, quantization quality checks, "cost per solved task", and catching regressions before users do. This answers the question every inference team has: "How do we know the faster model is still good?"

Rules for all three:

- **Say what you measured, not what you believe.** "TTFT dropped from 1.8 s to 0.6 s at concurrency 16 after prefix caching" beats "it was much faster".
- **Own the limits.** "This ran on one rented H100, not a fleet. At fleet scale I would add X." Honesty about scale reads as seniority.
- **Connect to their problem.** For a voice company: latency tails. For a GPU cloud: utilisation and $ per token. For a lab: correctness and depth.

> 🙋 **Question:** *"What if they ask something deep I don't know, like CUDA warp scheduling details?"*
>
> Say what you know, mark where it ends, and reason from first principles. For example: "I know a warp is 32 threads, and the SM switches warps to hide memory latency. I have not tuned occupancy by hand in a kernel. I would check achieved occupancy and the stall reasons in Nsight Compute." That answer shows a working method. Bluffing is the only wrong answer.

---

## Section 7: negotiation note

**Picture it.** At a market, the first price said out loud pulls the whole deal toward it. Say a high, well-researched first number, and ask the visa question before you fall in love with the job.

Inference and GPU-platform skills are scarce, and offers for them sit in the top bands. Prepare for the money conversation as carefully as for the system design.

- **Anchor high, with data.** Check current bands for the level and location (levels.fyi and similar sources; ask peers). When asked for your expectation, give a number at the top of the band for the level you target, or say you want to see their range first. Do not give your current salary as the anchor.
- **Negotiate the level, not only the number.** The level decides the band. Your public proof (repos, blogs, talk) is the argument for the higher level.
- **Total compensation has parts:** base, bonus, equity (amount, vesting schedule, refresh policy; for startups, the share count, the latest preferred price and the strike price), sign-on bonus, relocation. Ask for each in writing.
- **Ask about visa sponsorship explicitly, early,** in the first recruiter call, not after the offer. Ask: "Do you sponsor work visas for this role and location? Which visa type? Who pays legal and government fees, and for dependants? Do you support permanent residency later, and when?" A clear yes, in writing, is part of the offer's value.
- **Use parallel processes.** Interview with several companies at the same time so offers arrive close together. A competing offer is the strongest negotiation tool.
- **Get it in writing and take time.** A real offer survives 3-7 days of consideration. Pressure to sign the same day is information.

---

## How the story ends

The loops come in. In the recruiter calls you ask the visa question first, and two companies say yes in writing. In the coding rounds you write an async client that measures TTFT and ITL under concurrency, the same one you used in [Lesson 4](first-benchmark.md).

In the system design at the voice-AI company you split the 300 ms budget by stage before you name a model: approx 50 ms ASR, 110 ms LLM TTFT, 40 ms first phrase, 60 ms TTS, 40 ms network. In the GPU-cloud design you serve the 70B model on 36 replicas of 2× H100 in FP8, because the TPOT SLO (not memory) limits each replica to approx 96 sequences, and you end with approx $131k per month.

In the model-lab deep dive the interviewer keeps asking "why?". You go from the router, to the scheduler, to the KV cache layout, to coalesced reads, to the 3.35 TB/s of HBM. At every step you say a number and point to a chart in your repo.

With the hiring manager you tell three stories with numbers: the gateway policy at Gravitee, local0's share of traffic served locally and its cost per 1,000 questions, and the regression rinne caught. Two offers arrive in the same few days. You negotiate the level first, then the band, with your portfolio as the argument. You are an inference engineer now, and you have the proof.

---

## 🛠️ Build it

Create `interview/` in your notes repo:

```text
interview/
  question-bank.md         # the 44 questions with YOUR answers, timed (target < 90 s each)
  designs/
    70b-chat.md            # your own version of design 1, with your arithmetic
    voice-agent.md
    agent-platform.md
    boards/                # your own whiteboard photos for each
  cheat-sheet.md           # one page, from memory, rewritten after each drill until it is stable
  stories.md               # gateway / local0 / rinne stories with real numbers
  drill-log.csv            # date, question, your answer, correct?, seconds
  applications.csv         # company, role type, stage, sponsorship answer, band, notes
```

Track two numbers as you practise (log them after every few sessions): questions answered correctly within 90 seconds (target: 40/44), and mock system designs completed end to end in 45 minutes (target: all three, twice).

---

## ✅ Check yourself

1. Without notes: KV cache per token for Llama-3.1-70B in BF16, and the single-stream decode ceiling for Llama-3.1-8B BF16 on an H100.
   <details><summary>Answer</summary>

   2 × 80 × 8 × 128 × 2 = 327,680 bytes = 320 KiB per token. 3.35 TB/s ÷ 16 GB ≈ 209 tokens/s ceiling (real approx 150-180).
   </details>

2. Use Little's law: 50 requests/s, each spends 2 s queued+prefill and 10 s decoding. How many requests are in the system?
   <details><summary>Answer</summary>

   50 × (2 + 10) = 600 requests in the system at any moment, of which approx 500 are decoding (live sequences holding KV cache).
   </details>

3. What are the seven steps of the system-design method in this lesson?
   <details><summary>Answer</summary>

   Clarify, estimate, choose (model, precision, engine, GPU, parallelism), draw, walk the SLO path, operate (autoscaling, failures, rollouts, observability), cost.
   </details>

4. In the 70B design, what limited the batch per replica: memory or the TPOT SLO? Why does that matter?
   <details><summary>Answer</summary>

   The TPOT SLO (approx 96 sequences at approx 30 ms per step), not memory (approx 240 sequences would fit). It means more KV memory would not help; faster steps would (FP8 weights were already used; more TP or a smaller model are the next options).
   </details>

5. Why is the agent-platform design mostly about the prefix-cache hit rate?
   <details><summary>Answer</summary>

   Uncached, the 12k-token prefixes alone need approx 970 H100s of prefill compute at 2,000 requests/s; at a 95% hit rate approx 50. Every architecture choice (routing by agent, session affinity, tiered KV, stable prompt layout, tenant pricing) exists to keep the hit rate high.
   </details>

6. Name your three background stories and the number you will quote in each.
   <details><summary>Answer</summary>

   Gateway (a policy or plugin and what it protected, for example requests/s or tenants), local0 (share of traffic served locally, TTFT local vs cloud, cost per 1,000 questions), rinne (eval rounds, holdout score, a regression caught). The numbers come from your own measurements; fill them in before interviews.
   </details>

7. When do you ask about visa sponsorship, and what exactly do you ask?
   <details><summary>Answer</summary>

   In the first recruiter call. Ask whether they sponsor for this role and location, which visa type, who pays legal and government fees (including dependants), and whether they support permanent residency later. Get the answer in writing with the offer.
   </details>

---

## 🎯 Interview angle

This whole lesson is the interview angle. The meta-points:

- **Number first, then reason.** Every answer in the bank starts with a number or a formula. Practise until that is automatic.
- **Name the bottleneck.** Memory bandwidth, compute, launch overhead, interconnect, queueing, or cache misses. Then the fix that matches it.
- **Trade-offs, not answers.** "TP=2 meets the SLO with half the GPUs of TP=4; TP=4 would buy lower TPOT we do not need."
- **Close the loop with measurement.** "I would verify with a profiler trace / a load test at concurrency 64 / the hit-rate metric."
- **Show the platform half.** Gateways, budgets, observability, rollouts and cost are where your background makes you stronger than many candidates.

---

## 📚 Go deeper

- Chip Huyen, *AI Engineering* (O'Reilly, 2025): chapters on inference optimisation and evaluation.
- *Designing Data-Intensive Applications*, Martin Kleppmann: the general system-design foundation (queues, partitioning, replication).
- vLLM documentation, especially "Optimization and Tuning", "Metrics" and "Parallelism and Scaling": https://docs.vllm.ai
- SGLang documentation: https://docs.sglang.ai
- The six papers and their follow-ups: [papers.md](papers.md).
- Horace He, *Making Deep Learning Go Brrrr From First Principles*: https://horace.io/brrr_intro.html
- NVIDIA H100 and Blackwell datasheets (for the hardware numbers; check the exact SKU).
- OpenTelemetry GenAI semantic conventions: https://opentelemetry.io/docs/specs/semconv/gen-ai/
- levels.fyi (compensation data by company, level and location).
