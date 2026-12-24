# Lesson 17: The Six Papers

**Part 5: Going deeper** · about 10-12 hours (six papers × 90 minutes, plus the small simulations) · [previous lesson](tensorrt-and-distributed.md) · [next lesson](economics.md)

> **Back to:** Every earlier lesson in this section uses ideas from these papers: [vLLM Deep Dive](vllm.md) (PagedAttention, continuous batching), [kernels.md](kernels.md) (FlashAttention), [Speculative Decoding](speculative-decoding.md), [Multi-GPU & Disaggregation](parallelism.md) (DistServe), [SGLang, llama.cpp & Local](sglang-and-local.md) (RadixAttention). [PyTorch, CUDA & Triton Basics](gpu-programming.md) gives you the GPU vocabulary the papers assume.

## The story

The model-lab interview from [Lesson 15](gpu-programming.md) went well. The next round is a "paper round". The recruiter writes: *"Pick any two of PagedAttention, Orca, FlashAttention, speculative decoding, DistServe and SGLang. Be ready to go deep."*

At first this sounds like homework. Then you look at the list again. Every paper on it describes a problem you already met at Kettle. Remember the KV notebooks that reserved a full shelf for every guest in [Lesson 5](vllm.md)? That is PagedAttention. The long reply that held the whole batch hostage? Orca. The walks to the pantry for the N × N score table in [Lesson 10](kernels.md)? FlashAttention. The idle chef in decode in [Lesson 9](speculative-decoding.md)? Speculative decoding. Long prompts that made streaming text stutter in [Lesson 13](parallelism.md)? DistServe. The same agent prefix cooked again every turn in [Lesson 6](sglang-and-local.md)? SGLang.

So you read the six papers as the history of the problems you solved. For each one you use the same 90-minute method, and you come out with the problem, the mechanism, one number, and its limits.

![Every Kettle problem already has a famous paper](../assets/boards/inference/inf-papers-story.png)

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| Systems paper | a research paper that measures a bottleneck on real hardware and removes it | an inspector's report: "here is why the kitchen is slow, here is the fix" |
| Baseline | the older system the paper compares itself against | the old knife in a knife test |
| Headline number | the one result the paper puts in its abstract (for example "2-4×") | the number on the poster |
| Virtual memory / paging | splitting memory into small fixed pages and keeping a map of where each page lives | notebook pages handed out one at a time, with an index |
| Block table | the map from a request's pages to their real places in GPU memory | the index card at the front of each notebook |
| Iteration-level scheduling | choosing the batch again at every token step | a waiter who re-checks free seats after every course |
| SRAM | the small, very fast memory inside each GPU core group (shared memory) | the counter next to the stove |
| Online softmax | computing softmax chunk by chunk with a running max and sum | adding up a long bill page by page, not all at once |
| Rejection sampling | accept a guessed token with a rule that keeps the big model's exact odds | the head chef tastes the junior's dish and keeps it only by a fair rule |
| Acceptance rate (α) | the share of draft tokens the big model accepts | how often the junior's guess is good enough |
| Goodput | requests per second that meet both latency targets | plates that reach the table while still hot |
| Disaggregation | running prefill and decode on separate GPUs | separate prep kitchen and line kitchen |
| Radix tree | a tree where shared beginnings of token sequences are stored once | one shared trunk of "starter" notebook pages, many branches |
| Finite state machine (FSM) | a small map of which characters are allowed next, used to force valid JSON | a stencil that only lets the pen draw allowed letters |

## What you will be able to do

- Read a systems paper in 90 minutes and come out with the problem, the mechanism, the headline number and its limits.
- Explain each of the six papers on a whiteboard in 3 minutes, with one board and one number.
- Say what each paper changed in production engines (vLLM, SGLang, TensorRT-LLM) and what came after it.
- Answer the follow-up questions interviewers use to separate "read the abstract" from "understood the paper".

---

## Why these six

**Picture it.** Each paper is one fix for one kind of waste in the kitchen. Read together, they describe one well-run kitchen.

These six papers explain most of what a modern serving engine does. Together they answer one question from six sides: **how do you keep an expensive GPU busy with useful work while users wait?**

```text
2022  Orca ............ schedule every iteration, not every request    -> continuous batching
2022  FlashAttention .. move fewer bytes inside attention              -> fast, long-context attention
2023  FlashAttention-2  better parallel work split                     -> ~2x more
2023  Speculative dec.  turn decode into a short "prefill" check       -> fewer target passes per token
2023  PagedAttention .. KV cache in pages, not reserved slabs          -> vLLM, big batches
2024  SGLang .......... reuse KV across requests with a radix tree     -> prefix caching for agents
2024  DistServe ....... split prefill and decode, optimise goodput     -> disaggregated serving
```

Kitchen version: Orca lets new orders join the line the moment a cook is free. PagedAttention gives each guest notebook pages one at a time, not a whole shelf. FlashAttention stops cooks from walking to the pantry for every step. Speculative decoding lets a junior cook guess the next few steps while the head chef approves them in one glance. SGLang keeps notebooks of popular starters so nobody writes them twice. DistServe gives prep cooks and line cooks separate kitchens.

All headline numbers in this lesson come from the papers themselves. They were measured on the hardware and baselines of their time. Treat them as "how big the idea was then", not as what you get today.

---

## How to read a systems paper in 90 minutes

![Read a systems paper in 90 minutes](../assets/boards/inference/inf-papers-method.png)

**Picture it.** You do not read a cookbook from page 1 to page 300. You look at the photos, read the one recipe you need, and test it once. A systems paper is the same: figures first, one mechanism, one number you check yourself.

Systems papers have a fixed shape: a bottleneck measured on real hardware, one mechanism that removes it, and an evaluation against a baseline. Use that shape to read fast.

| Time | Pass | Read | Write down |
|---|---|---|---|
| 0-10 min | **Survey** | title, abstract, last paragraph of the introduction (the "contributions" list), every figure and its caption, conclusion | the problem in one sentence; the idea in one sentence |
| 10-35 min | **Motivation** | background section and the motivating measurement (usually Figure 1-3) | redo one of their numbers with your own arithmetic |
| 35-60 min | **Design** | the main design figure, section headings, the one mechanism that matters | draw it on one board, from memory |
| 60-80 min | **Evaluation** | hardware, models, workloads, baselines, metric definitions, the headline plot | the weakest baseline, the missing workload, the condition where the idea stops helping |
| 80-90 min | **Write** | nothing new | a 5-line summary, 3 questions, and the file in vLLM or SGLang that implements the idea |

Rules that save time:

- **Skip proofs, appendices and related work on the first read.** Come back to related work only if you need "how is this different from X?".
- **Read figures before text.** In systems papers the figures carry the argument. The text explains the figures.
![Before you trust a headline number](../assets/boards/inference/inf-papers-traps.png)

- **Check the baseline.** A 30× speed-up against a weak baseline means less than 1.5× against a strong one. Ask: was the baseline tuned? Same hardware? Same batch size?
- **Check the metric.** Throughput at what latency? p50 or p99? Tokens/s of what (input, output, total)? Many papers report "at the same latency" for a reason.
- **Connect it to code.** Search the vLLM or SGLang repository for the mechanism name (`block_table`, `RadixCache`, `spec_decode`). Reading 50 lines of the real implementation fixes the idea in memory better than a second read of the paper.

This is a systems version of S. Keshav's classic "three-pass" method (*How to Read a Paper*, 2007).

---

## 1. PagedAttention / vLLM

**Paper:** *Efficient Memory Management for Large Language Model Serving with PagedAttention*, Kwon et al., SOSP 2023 (UC Berkeley). arXiv 2309.06180.

**Picture it.** Kettle met this in [Lesson 5](vllm.md). Old servers gave every guest a full shelf of notebook pages, sized for the longest possible meal. Most guests used a few pages, so most shelves were empty but still reserved. PagedAttention hands out one page at a time and keeps an index card of where each page is.

### The problem

To batch many requests, a server must hold every request's KV cache in GPU memory at once. Earlier systems stored each request's KV cache in one **contiguous** block, sized for the **maximum** possible length, because they did not know in advance how long the output would be. Most of that space was never used. Some was lost between blocks (fragmentation). The paper measured that in existing systems only **20.4%-38.2%** of KV cache memory held real token states. Less useful memory meant smaller batches, and smaller batches meant low throughput, because decode is memory-bound and batching is the main way to share each weight read.

### The key idea

![PagedAttention](../assets/boards/inference/inf-papers-paged.png)

**How it works.** Borrow **virtual memory** from operating systems. Split the KV cache into fixed-size **blocks** (pages), for example 16 tokens each. A request gets a new block only when its current block is full. A **block table** maps each request's logical blocks to physical blocks anywhere in GPU memory. The attention kernel (PagedAttention) reads keys and values through the block table.

Consequences:

- Waste only in the last, partly filled block of each request.
- Requests can **share** physical blocks. Parallel samples and beam-search branches share the prompt's blocks, with copy-on-write when they diverge. Later, the same mechanism made **prefix caching** cheap.
- When memory runs out, the scheduler can **preempt** a request (free or swap its blocks) and resume it later.

### Headline result (from the paper)

**The numbers.** vLLM improves throughput of popular LLMs by **2-4×** at the same level of latency, compared with FasterTransformer and Orca. The gain is larger with longer sequences, larger models and more complex decoding (parallel sampling, beam search).

### What changed in industry

**In real products.** vLLM became the default open-source serving engine. Every major engine now has a paged KV cache: SGLang, TensorRT-LLM ("paged KV cache"), Hugging Face TGI. "KV cache blocks", "block size 16" and "preemption" became standard vocabulary. The KV cache moved from "a tensor per request" to "a memory pool with an allocator", which is the base for prefix caching, KV offload to CPU, and KV transfer between machines in disaggregated serving.

> 🙋 **Question:** *"Why 16 tokens per block? Why not 1, or 1,000?"*
>
> It is a trade-off. Small blocks waste less memory (only the last block of a request is partly empty), but the block table gets longer and the attention kernel does more small, scattered reads. Large blocks read memory in big, fast chunks but waste more in the last block and share less in prefix caching. The paper measured 16 as a good middle point on its GPUs, and vLLM still uses 16 as the default (`--block-size`).

### Skim vs read closely

| Skim | Read closely |
|---|---|
| Section on the vLLM frontend and API | Section 3 (memory challenges, the 20.4-38.2% measurement, Figure 2-3) |
| Distributed execution details | Section 4.1-4.3: PagedAttention, the KV cache manager, the block table |
| Related work | Section 4.4-4.5: shared prefixes, parallel sampling, beam search, copy-on-write |
| | Scheduling and preemption: swapping vs recomputation |
| | Evaluation: what the baselines are, and the throughput-vs-request-rate plots |

### 🧪 Try it yourself: how much memory holds real tokens?

🧮 **Python** (no dependencies). Simulate 200 requests with random prompt and output lengths, then compare "reserve the max length" with "allocate 16-token blocks".

```python
# paged_sim.py
import random
random.seed(0)
MAX_LEN, BLOCK = 2048, 16                # reserve for max length vs allocate 16-token blocks
reqs = [(random.randint(50, 1000), random.randint(20, 600)) for _ in range(200)]  # (prompt, output)

used = sum(p + o for p, o in reqs)                         # tokens really stored at the end
contig = len(reqs) * MAX_LEN                               # each request reserves MAX_LEN slots
paged = sum(-(-(p + o) // BLOCK) * BLOCK for p, o in reqs) # round each request up to whole blocks

print(f"real tokens            : {used:,}")
print(f"contiguous reservation : {contig:,} slots -> {used/contig:5.1%} useful")
print(f"paged, 16-token blocks : {paged:,} slots -> {used/paged:5.1%} useful")
```

Output:

```text
real tokens            : 168,838
contiguous reservation : 409,600 slots -> 41.2% useful
paged, 16-token blocks : 170,352 slots -> 99.1% useful
```

**What to notice:**

- With max-length reservation, approx 60% of the memory is reserved but empty. The paper's 20.4-38.2% is even lower, because real systems also lose memory to fragmentation between blocks.
- With paging, more than 99% is useful. The same GPU holds approx 2.4 times more requests in this simulation, so the batch is 2.4 times bigger.
- Change `BLOCK` to 1 and to 256. Small blocks waste less but need a bigger block table and less efficient kernels. This is why vLLM's default is 16.

### 3 questions to answer after reading

1. Why does the server not know the KV cache size of a request in advance, and why does that force over-reservation without paging?
2. When memory runs out, vLLM can swap blocks to CPU or recompute them later. When is recomputation the better choice?
3. How does block sharing with copy-on-write make parallel sampling (n = 4 completions for one prompt) cheaper?

### How an interviewer uses it

- "Design the KV cache memory manager for a serving engine." They want blocks, a free list, a block table, reference counts for sharing, and an eviction or preemption policy.
- "Why does vLLM have higher throughput than a naive Hugging Face server?" Paged KV cache allows bigger batches; continuous batching (Orca) keeps them full.
- Follow-up: "What is the cost of paging?" An indirect lookup in the attention kernel, and some kernel complexity. The answer they want: the cost is small compared with the batch size gain.

---

## 2. Orca: iteration-level scheduling

**Paper:** *Orca: A Distributed Serving System for Transformer-Based Generative Models*, Yu et al., OSDI 2022 (Seoul National University and FriendliAI). https://www.usenix.org/conference/osdi22/presentation/yu

**Picture it.** Kettle met this in [Lesson 5](vllm.md) too. An old restaurant seats 8 guests, and nobody new sits down until all 8 have finished dessert. One guest who orders 10 courses keeps 7 empty chairs blocked. Orca lets a guest leave after any course and a new guest sit down at once.

### The problem

Earlier serving systems scheduled at the **request level**. They formed a batch, ran it until **every** request in it finished, then formed the next batch. Generation lengths vary a lot. A request that finished early kept its slot idle until the longest request in its batch finished. A new request that arrived waited for the whole batch, even if slots were idle. Both effects waste GPU time and add latency.

### The key idea

![Orca](../assets/boards/inference/inf-papers-orca.png)

**How it works.** Two ideas:

1. **Iteration-level scheduling.** The scheduler decides the batch again at **every decode iteration** (one token step). A finished request leaves at once. A waiting request joins at the next iteration. Today this is called **continuous batching** (TensorRT-LLM calls it "in-flight batching").
2. **Selective batching.** Requests in one iteration have different lengths, so their attention cannot be one simple batched matrix multiply. Orca batches the operations that do not care about length (the linear layers, which are most of the FLOPs) across all requests, and runs attention per request.

### Headline result (from the paper)

**The numbers.** On a GPT-3 175B model, Orca achieves **36.9×** throughput improvement at the same level of latency, compared with NVIDIA FasterTransformer.

### What changed in industry

**In real products.** Continuous batching is now in every LLM serving engine: vLLM, SGLang, TensorRT-LLM, TGI, llama.cpp's server (with parallel slots), Ollama (`OLLAMA_NUM_PARALLEL`). "Static batching" is now only a teaching example. Orca did not solve memory: it still reserved KV cache space for the max length per request. PagedAttention solved that one year later. The two papers are the two halves of vLLM.

> 🙋 **Question:** *"Claude and ChatGPT stream tokens to many users at once. Is that Orca?"*
>
> The idea is. Every large serving system today schedules per iteration: a new request joins the running batch at the next decode step and a finished one leaves at once. Without it, your reply would wait until the slowest reply in your batch was finished. The exact schedulers at the big providers are not public, but the open engines (vLLM, SGLang, TensorRT-LLM "in-flight batching") all use this design.

### Skim vs read closely

| Skim | Read closely |
|---|---|
| Distributed architecture (intra-layer and inter-layer parallelism details) | The motivation figures that show request-level batching waste |
| Implementation details of their engine | Iteration-level scheduling (section 3-4) and the scheduling algorithm |
| | Selective batching: why attention is handled per request |
| | The evaluation setup: what "same level of latency" means in their plots |

### 🧪 Try it yourself: static vs continuous batching

🧮 **Python** (no dependencies). 64 requests with output lengths of 20, 40, 80 or 400 tokens, batch size 8.

```python
# orca_sim.py
import random
random.seed(1)
BATCH = 8
outs = [random.choice([20, 40, 80, 400]) for _ in range(64)]   # output lengths, a few long ones

# request-level: take 8, run until the LONGEST finishes, then take the next 8
steps_static = sum(max(outs[i:i + BATCH]) for i in range(0, len(outs), BATCH))

# iteration-level: after every step, finished requests leave and queued ones join
queue, running, steps_cont = list(outs), [], 0
while queue or running:
    while queue and len(running) < BATCH:
        running.append(queue.pop(0))
    running = [r - 1 for r in running if r - 1 > 0]
    steps_cont += 1

total = sum(outs)
print(f"tokens to generate      : {total}")
print(f"request-level steps     : {steps_static}  (slot use {total/(steps_static*BATCH):5.1%})")
print(f"iteration-level steps   : {steps_cont}  (slot use {total/(steps_cont*BATCH):5.1%})")
print(f"speed-up                : {steps_static/steps_cont:.2f}x")
```

Output:

```text
tokens to generate      : 10620
request-level steps     : 2880  (slot use 46.1%)
iteration-level steps   : 1500  (slot use 88.5%)
speed-up                : 1.92x
```

**What to notice:**

- With request-level batching, more than half of the slots are idle: one 400-token request holds 7 slots hostage.
- The gain depends on how much the lengths vary. Set all lengths to 80 and the speed-up drops to approx 1×. Real chat and agent traffic has very uneven lengths, so the real gain is large.
- The simulation ignores memory. In a real engine, a bigger effective batch also needs more KV cache, which is why Orca + PagedAttention together give the big win.

### 3 questions to answer after reading

1. Why can attention not be batched as one simple matrix multiply across requests of different lengths, and what does selective batching do about it?
2. If the scheduler can change the batch every iteration, what new problem appears when a long **prefill** joins a batch of running decodes? (This is the root of chunked prefill and DistServe.)
3. Why did Orca still reserve max-length KV cache per request, and which paper fixed that?

### How an interviewer uses it

- "Explain continuous batching and why it matters." They want: per-iteration scheduling, finished requests leave, new ones join, GPU stays busy, tail latency drops for short requests.
- "What is the downside?" Prefill-decode interference: a big prompt joining the batch makes every running request's next token slow (ITL spike). Strong answer: name chunked prefill (Sarathi-Serve) and disaggregation (DistServe) as the two fixes.

---

## 3. FlashAttention and FlashAttention-2

**Papers:** *FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness*, Dao, Fu, Ermon, Rudra, Ré, NeurIPS 2022 (arXiv 2205.14135). *FlashAttention-2: Faster Attention with Better Parallelism and Work Partitioning*, Dao, 2023 (arXiv 2307.08691).

**Picture it.** Kettle met this in [Lesson 10](kernels.md). Standard attention writes a huge table of scores to the pantry (HBM), walks back to read it, writes again, and reads again. FlashAttention works on small tiles on the counter (SRAM) and never stores the big table at all.

### The problem

Standard attention computes the full N × N score matrix S = QKᵀ, writes it to HBM, reads it back for softmax, writes the probabilities P to HBM, and reads them again to multiply by V. For long sequences this matrix is huge (N = 8,192 gives 67M entries per head), and the work is dominated by **HBM traffic**, not by FLOPs. Earlier "fast attention" papers reduced FLOPs with approximations, but they often did not get faster in wall-clock time, because FLOPs were not the bottleneck.

### The key idea

![FlashAttention](../assets/boards/inference/inf-papers-flash.png)

**How it works.** Make attention **IO-aware**: count bytes moved between HBM and on-chip SRAM, not FLOPs.

1. **Tiling.** Split Q, K and V into blocks that fit in SRAM (shared memory). Load a Q block, then loop over K/V blocks. Compute scores for the tile on-chip. Never write the N × N matrix to HBM.
2. **Online softmax.** Softmax needs the row max and the row sum, which normally need the whole row. Keep a running max and a running sum, and rescale the partial result when a new block raises the max. The result is **exact** attention, not an approximation.
3. **Recomputation** (for training). Do not store the N × N matrix for the backward pass; recompute tiles from Q, K, V. More FLOPs, far fewer bytes, faster overall.

FlashAttention-2 keeps the algorithm and fixes the GPU work split: fewer non-matmul FLOPs, parallelism over the sequence dimension too (so long sequences with small batches still fill all SMs), and a better split of work between warps inside a block to reduce shared-memory traffic.

### Headline results (from the papers)

**The numbers.**

- FlashAttention: **15%** end-to-end wall-clock speed-up on BERT-large (sequence length 512) compared with the MLPerf 1.1 training record, **3×** speed-up on GPT-2 (sequence length 1K), and **2.4×** on Long Range Arena (sequence length 1K-4K). It also enabled the first Transformers to beat chance on Path-X (16K) and Path-256 (64K).
- FlashAttention-2: approx **2×** speed-up over FlashAttention, reaching **50-73%** of the theoretical maximum FLOPs/s on A100, and up to **225 TFLOPs/s** per A100 (72% model FLOPs utilisation) in end-to-end GPT-style training.

### What changed in industry

**In real products.** FlashAttention became the default attention implementation almost everywhere: PyTorch's `scaled_dot_product_attention` includes a FlashAttention backend, and vLLM, SGLang and TensorRT-LLM use FlashAttention-style kernels (FlashAttention, FlashInfer, their own). Long context windows (128K, 1M tokens) became practical partly because attention memory became linear in N. FlashAttention-3 (2024) adds Hopper-specific features (asynchronous copies, FP8). The bigger lesson changed how people optimise: **count bytes first**. That is the roofline thinking in [GPU Basics](gpu-basics.md).

For inference specifically: prefill benefits most (long N). Decode attention reads the whole KV cache for one new query, so it is a different shape; split-KV variants ("Flash-Decoding") and paged variants handle it.

> 🙋 **Question:** *"If FlashAttention does more FLOPs, how can it be faster?"*
>
> Because attention was waiting for memory, not for maths. Think of the chef again: the slow part was walking to the pantry (HBM) to store and fetch the N × N score table. FlashAttention keeps small tiles on the counter (SRAM) and never stores the table. The chef does a little extra chopping (recomputation), but saves many walks. Saving bytes beat saving FLOPs.

### Skim vs read closely

| Skim | Read closely |
|---|---|
| Block-sparse FlashAttention extension | Section 2: the GPU memory hierarchy and why attention is memory-bound |
| Proofs of IO complexity (read the statement, not the proof) | Algorithm 1 (the tiled forward pass with online softmax) |
| Long Range Arena experiments | The IO analysis summary: HBM accesses drop from quadratic in N to much less |
| | FA2 section 3: the three work-partitioning changes |

### 🧪 Try it yourself: online softmax in 20 lines

🧮 **Python** with `numpy` (`pip install numpy`). Compute one attention output row in chunks of 256 keys, keep only a running max, a running sum and a running output, and compare with the full softmax.

```python
# online_softmax.py
import numpy as np
rng = np.random.default_rng(0)
N, d, CHUNK = 4096, 64, 256
q = rng.standard_normal(d); K = rng.standard_normal((N, d)); V = rng.standard_normal((N, d))

s = K @ q / np.sqrt(d)                                  # full reference: needs all N scores at once
p = np.exp(s - s.max()); ref = (p / p.sum()) @ V

m, l, acc = -np.inf, 0.0, np.zeros(d)                   # running max, running sum, running output
for i in range(0, N, CHUNK):                            # only CHUNK scores live at a time ("SRAM")
    sc = K[i:i + CHUNK] @ q / np.sqrt(d)
    m_new = max(m, sc.max())
    scale = np.exp(m - m_new)                           # rescale old sums to the new max
    pc = np.exp(sc - m_new)
    l = l * scale + pc.sum()
    acc = acc * scale + pc @ V[i:i + CHUNK]
    m = m_new
out = acc / l
print("max abs difference vs full softmax:", float(np.abs(out - ref).max()))
print(f"scores held at once: full={N}, online={CHUNK}  ({N//CHUNK}x less)")
```

Output:

```text
max abs difference vs full softmax: 1.5265566588595902e-16
scores held at once: full=4096, online=256  (16x less)
```

**What to notice:**

- The difference is at floating-point rounding level (approx 1e-16): online softmax is **exact**.
- Only 256 scores exist at any time. On a GPU, that tile lives in SRAM, so the N × N matrix never goes to HBM.
- The `scale` line is the whole trick. When a new chunk has a bigger max, all earlier partial sums are multiplied down to the new reference. Connect this to the Triton softmax in [gpu-programming.md](gpu-programming.md): that kernel needed the whole row in one block; this loop removes that limit.

### 3 questions to answer after reading

1. FlashAttention does **more** FLOPs than standard attention (recomputation in the backward pass). Why is it still faster?
2. Why does attention memory become linear in sequence length, and why does that matter for long-context serving?
3. What did FlashAttention-2 change, if the algorithm is the same? Why does parallelising over the sequence dimension help at small batch sizes?

### How an interviewer uses it

- "Why is FlashAttention fast?" Weak: "it is optimised CUDA". Strong: "attention was memory-bound because of the N × N matrix in HBM; tiling plus online softmax keeps it in SRAM; HBM traffic drops, so time drops, even with more FLOPs".
- "Does FlashAttention help decode?" Strong: "mostly prefill; decode attention is a different shape, memory-bound on KV cache reads; Flash-Decoding style split-KV kernels and paged kernels help there, and FP8 KV cache halves the bytes".
- Kernel-role interviews may ask you to write the online softmax update on a whiteboard. The script above is the answer.

---

## 4. Speculative decoding

**Papers:** *Fast Inference from Transformers via Speculative Decoding*, Leviathan, Kalman, Matias (Google), ICML 2023 (arXiv 2211.17192). *Accelerating Large Language Model Decoding with Speculative Sampling*, Chen, Borgeaud, Irving, Lespiau, Sifre, Jumper (DeepMind), 2023 (arXiv 2302.01318). Two teams found the same method at about the same time.

**Picture it.** Kettle met this in [Lesson 9](speculative-decoding.md). The head chef (the big model) is slow to start each dish but can taste 5 dishes as fast as 1. A junior cook (the draft model) quickly guesses the next 5 steps. The head chef tastes them all at once and keeps the good ones by a fair rule, so the final meal is exactly what the head chef would have cooked.

### The problem

Decode generates one token per forward pass of the big model. Each pass reads all the weights, so at small batch sizes the GPU is memory-bound and its compute is mostly idle. Verifying several tokens costs about the same as generating one, because a forward pass over k tokens reads the weights once (it looks like a tiny prefill). The question: can you use that idle compute to produce more than one token per pass, **without changing the output distribution**?

### The key idea

![Speculative decoding](../assets/boards/inference/inf-papers-spec.png)

**How it works.** 1. A small, fast **draft** model generates γ (gamma) tokens, one by one (cheap).
2. The big **target** model scores all γ positions in **one** forward pass.
3. Go left to right. Accept draft token x with probability min(1, p(x) / q(x)), where p is the target's probability and q is the draft's. At the first rejection, sample a replacement from the normalised distribution max(0, p − q), and stop.
4. If all γ are accepted, the target pass also gives one extra token for free.

This **modified rejection sampling** guarantees that the output tokens have exactly the target model's distribution. With greedy decoding it reduces to "accept while the draft's token equals the target's argmax".

The acceptance rate α (the chance a draft token is accepted) decides everything. Leviathan et al. give the expected number of tokens per target pass: (1 − α^(γ+1)) / (1 − α).

### Headline results (from the papers)

**The numbers.**

- Leviathan et al.: **2×-3×** acceleration on T5-XXL compared with the standard T5X implementation, **with identical outputs**.
- Chen et al.: **2-2.5×** decoding speed-up on Chinchilla 70B in a distributed setup (with a 4B-parameter draft model), without changing sample quality or the model.

### What changed in industry

**In real products.** Speculative decoding is now a standard serving feature: vLLM (`--speculative-config`), SGLang, TensorRT-LLM (EAGLE-3, MTP, n-gram, draft-target), llama.cpp. The draft became cheaper and better over time:

- **n-gram / prompt lookup:** the draft is a copy of text already in the prompt. Free, and very good for code editing and RAG answers that quote the context.
- **Medusa** and **EAGLE** (1, 2, 3): small extra heads or a tiny layer on top of the target model's hidden states, trained to predict the next few tokens. Higher acceptance than a separate small model.
- **MTP** (multi-token prediction): DeepSeek-V3 trains extra prediction modules with the model; they work as a built-in draft.

Google Research later wrote that the technique is used in Google products. Groq-style and Cerebras-style speed demos, and "fast mode" offerings from API providers, combine faster hardware with speculative methods (the exact mix is usually private).

### Skim vs read closely

| Skim | Read closely |
|---|---|
| Proof of correctness (read the statement) | The algorithm (Leviathan Algorithm 1, Chen Algorithm 2) |
| Choice-of-draft experiments for other model families | The expected-tokens formula and the walltime speed-up analysis (cost ratio c of draft vs target) |
| | When it does **not** help: low α, expensive draft, large batch |

### 🧪 Try it yourself: when does speculation pay?

🧮 **Python** (no dependencies). Use the paper's formulas. `c` is the cost of one draft step divided by one target step.

```python
# spec_sim.py
def expected_tokens(alpha, gamma):
    return (1 - alpha ** (gamma + 1)) / (1 - alpha)

def speedup(alpha, gamma, c):          # c = cost of one draft step / cost of one target step
    return expected_tokens(alpha, gamma) / (gamma * c + 1)

print("alpha gamma  tokens/pass  speed-up(c=0.05)  speed-up(c=0.2)")
for alpha in (0.5, 0.7, 0.8, 0.9):
    for gamma in (3, 5, 8):
        print(f"{alpha:5.1f} {gamma:5d} {expected_tokens(alpha, gamma):11.2f} "
              f"{speedup(alpha, gamma, 0.05):16.2f} {speedup(alpha, gamma, 0.2):15.2f}")
```

Output (abridged):

```text
alpha gamma  tokens/pass  speed-up(c=0.05)  speed-up(c=0.2)
  0.5     3        1.88             1.63            1.17
  0.5     8        2.00             1.43            0.77
  0.7     5        2.94             2.35            1.47
  0.8     5        3.69             2.95            1.84
  0.9     5        4.69             3.75            2.34
  0.9     8        6.13             4.38            2.36
```

**What to notice:**

- At α = 0.5 with an expensive draft (c = 0.2) and γ = 8, the speed-up is **0.77**: speculation makes it slower. Long drafts only pay when acceptance is high.
- A cheap draft (c = 0.05, for example EAGLE heads or n-gram lookup) gives most of the gain. This is why the industry moved from "separate small model" to "heads on the big model".
- The formula assumes the target pass costs the same for γ+1 tokens as for 1. That is true at small batch (memory-bound). At large batch the GPU is already compute-busy, so speculation helps less. vLLM and SGLang benchmarks show this: big gains at concurrency 1, small or none at concurrency 64.

### 3 questions to answer after reading

1. Why is the output distribution unchanged, and what is the role of the max(0, p − q) residual?
2. Why does verifying γ tokens cost about the same as generating one, and at what batch size does that stop being true?
3. Which workloads give high α? (Code edits, quoting RAG context, structured output, low temperature.) Which give low α?

### How an interviewer uses it

- "Does speculative decoding change model quality?" Strong: "no, it is exact for the target distribution with the rejection rule; with greedy decoding the output tokens are identical".
- "Would you turn it on for a high-throughput batch service?" Strong: "probably not, or with care: at large batch decode is less memory-bound and the spare compute is gone; measure throughput, not only TPOT".
- "Voice agent with a 300 ms budget?" Strong: speculation is a good fit at low concurrency, n-gram or EAGLE draft, measure α on real transcripts.

---

## 5. DistServe: disaggregated prefill and decode

**Paper:** *DistServe: Disaggregating Prefill and Decoding for Goodput-optimized Large Language Model Serving*, Zhong et al., OSDI 2024 (Peking University and UC San Diego). arXiv 2401.09670.

**Picture it.** Kettle met this in [Lesson 13](parallelism.md). In one shared kitchen, a huge prep job (a long prompt) blocks the line cooks who plate small dishes (decode), so every guest's next bite is late. DistServe gives prep and plating separate kitchens, and counts only the plates that arrive hot (goodput).

### The problem

Prefill and decode are very different work. Prefill is compute-bound and decides **TTFT**. Decode is memory-bound and decides **TPOT**. When both run on the same GPUs (colocated, with continuous batching), they interfere: a long prefill in the batch makes every running decode wait, so TPOT spikes; prioritising decode makes new requests wait, so TTFT grows. Colocation also forces both phases to use the **same parallelism and the same GPU count**, even though prefill might want more tensor parallelism and decode might want more replicas. Systems optimised **throughput**, but users only care about requests that meet their latency targets.

### The key idea

![DistServe](../assets/boards/inference/inf-papers-distserve.png)

**How it works.** 1. **Disaggregate.** Run prefill on one set of GPUs and decode on another. After prefill, send the request's KV cache to a decode GPU. No more interference.
2. **Optimise goodput.** Define **goodput** as the maximum request rate per GPU at which a target share of requests (for example 90%) meets both the TTFT SLO and the TPOT SLO. Throughput counts every finished request; goodput counts only the ones that met the SLO.
3. **Choose resources and parallelism per phase**, with a search algorithm that also considers cluster bandwidth when it places prefill and decode instances (so the KV transfer runs over fast links).

### Headline result (from the paper)

**The numbers.** Compared with state-of-the-art systems, DistServe can serve **7.4×** more requests or meet a **12.6×** tighter SLO, while keeping more than **90%** of requests within latency constraints.

### What changed in industry

**In real products.** Disaggregated serving became a mainstream architecture for large deployments within about a year: NVIDIA Dynamo, llm-d, SGLang and vLLM prefill/decode modes, TensorRT-LLM disaggregated serving, Kimi's Mooncake, and DeepSeek's published inference system (separate prefill and decode units). Related papers from the same period: Splitwise (Microsoft) and Mooncake. The word **goodput** became standard in serving benchmarks and SLO dashboards (see [Latency & Cost Metrics](metrics.md) and [Observability](observability.md)).

It is not always the right choice. Disaggregation adds KV transfer cost, more moving parts and pool-sizing decisions. For small deployments or short prompts, **chunked prefill** (Sarathi-Serve, OSDI 2024) on colocated GPUs reduces interference with much less complexity.

> 🙋 **Question:** *"Why not just add more GPUs to the same pool instead of splitting prefill and decode?"*
>
> More GPUs in one pool raise capacity, but prefill and decode still interfere on each GPU: a long prefill delays the next token of every running decode. Splitting lets each pool use its own batch size and parallelism, so you buy only the GPUs each SLO needs. The cost is KV transfer between pools, so it pays off at large scale with fast links, not on a single small server.

### Skim vs read closely

| Skim | Read closely |
|---|---|
| Placement algorithm details and complexity analysis | The interference measurements (Figure 1-2): how a prefill hurts decode latency |
| Implementation section | The goodput definition and why it is per GPU |
| | Section on phase-specific parallelism: why prefill and decode want different TP |
| | KV transfer cost analysis: when bandwidth makes disaggregation pay |
| | Evaluation: workloads (chatbot, code completion, summarisation) and which SLOs they used |

### 🧪 Try it yourself: compute goodput from your own benchmark

☁️ **GPU** (reuse your [first benchmark](first-benchmark.md) setup) or 🧮 **Python** on saved results. `vllm bench serve` can report goodput directly when you give it SLOs:

```bash
vllm bench serve --model Qwen/Qwen2.5-7B-Instruct \
  --dataset-name random --random-input-len 2048 --random-output-len 256 \
  --num-prompts 300 --request-rate 4 \
  --goodput ttft:1000 tpot:50 \
  --save-result --result-filename rate4.json
```

`--goodput ttft:1000 tpot:50` means "a request counts as good if TTFT ≤ 1,000 ms and TPOT ≤ 50 ms". Check `vllm bench serve --help` for the exact metric names in your version. Repeat for `--request-rate 2, 4, 8, 16`.

Expected shape: throughput keeps rising with request rate until the GPU saturates. Goodput rises, then **falls** past a point, because queueing pushes TTFT over 1 s for more and more requests.

**What to notice:**

- The best operating point for users is the peak of goodput, not the peak of throughput. Autoscaling and admission control ([gateway.md](gateway.md)) should target it.
- Now add `--enable-chunked-prefill` and a smaller `--max-num-batched-tokens` on the server and re-run. TPOT outliers shrink, so goodput at high rate improves. That is the colocated answer to the problem DistServe solves with separate pools.
- Write both curves on one chart. This is the chart that explains disaggregation to a manager.

### 3 questions to answer after reading

1. Why does a single request rate give good TTFT or good TPOT but not both on colocated GPUs?
2. The KV cache must move from prefill to decode GPUs. Estimate the size for a 2,000-token prompt on Llama-3.1-70B (320 KiB per token in BF16 → approx 655 MB). How long does that take at 50 GB/s, and when does it hurt?
3. When is chunked prefill on colocated GPUs enough, and when do you need separate pools?

### How an interviewer uses it

- "What is goodput and why not throughput?" Strong: definition with both SLOs, plus "throughput can rise while users get a worse experience".
- "When would you disaggregate?" Strong: long prompts, strict TPOT, large scale, fast interconnect for KV transfer; not for small fleets or short prompts, where chunked prefill is simpler.
- System-design rounds often expect you to propose separate prefill and decode pools for a long-context agent or RAG product, and to size them.

---

## 6. SGLang and RadixAttention

**Paper:** *SGLang: Efficient Execution of Structured Language Model Programs*, Zheng et al., NeurIPS 2024 (Stanford, UC Berkeley and others; LMSYS). arXiv 2312.07104.

**Picture it.** Kettle met this in [Lesson 6](sglang-and-local.md). Every Kettle Agent request starts with the same long system prompt and tool list. Old engines threw the notebook pages away after each request and wrote the same starter pages again. SGLang keeps the shared starter pages as the trunk of a tree, and each conversation is a branch.

### The problem

Real LLM applications are **programs**, not single calls: an agent loop with tools, few-shot prompts with a shared example set, tree-of-thought branching, multi-turn chat, JSON-constrained output. These programs send many requests that **share long prefixes** (the same system prompt, the same few-shot examples, the same conversation history). Serving engines threw away each request's KV cache when it finished, so the next request recomputed the shared prefix. Constrained decoding (for example "valid JSON only") was also slow, because the engine checked the grammar one token at a time even where the next characters were fully determined.

### The key idea

![SGLang RadixAttention](../assets/boards/inference/inf-papers-sglang.png)

**How it works.** 1. **RadixAttention.** Keep KV caches of finished requests in GPU memory, organised as a **radix tree** keyed by token sequences. A new request walks the tree, reuses the longest cached prefix, and prefills only the rest. Evict least-recently-used **leaves** first when memory is full. Schedule waiting requests with **cache-aware** ordering (longest shared prefix first) to raise the hit rate.
2. **Compressed finite state machine** for constrained decoding. When the grammar allows only one continuation (for example `{"name": "`), decode several tokens in one step instead of one by one.
3. **A frontend language** (Python-embedded primitives such as `gen`, `select`, `fork`) that exposes the program structure, so the runtime can find sharing and parallelism. Also API speculative execution for calls to closed models.

### Headline result (from the paper)

**The numbers.** SGLang achieves up to **6.4×** higher throughput than state-of-the-art inference systems across workloads such as agent control, logical reasoning, few-shot learning benchmarks, JSON decoding, retrieval-augmented generation and multi-turn chat.

### What changed in industry

**In real products.** Prefix caching became a default expectation, especially for agents. vLLM added Automatic Prefix Caching (hash-based on KV blocks, a different data structure for the same goal). TensorRT-LLM has KV block reuse. API providers sell the same idea as **prompt caching** with large discounts on cached input tokens (see [Agent Inference Economics](economics.md)). Cache-aware routing across replicas (the [gateway](gateway.md) topic) is the cluster-level version of RadixAttention's cache-aware scheduling. SGLang itself grew into one of the two leading open serving engines and is widely used for large MoE models.

### Skim vs read closely

| Skim | Read closely |
|---|---|
| The frontend language (unless you build agent frameworks) | RadixAttention: the tree, LRU eviction of leaves, reference counting |
| API speculative execution | Cache-aware scheduling and the argument for longest-prefix-first |
| | Compressed FSM: where it saves steps and where it cannot |
| | Evaluation: which workloads gain most, and cache hit rates |

### 🧪 Try it yourself: how much prefill does prefix sharing save?

🧮 **Python** (no dependencies). An agent workload: 50 sessions, 10 turns each, a 1,500-token system prompt and 6,000 tokens of tool schemas shared by everyone.

```python
# radix_sim.py
import random
random.seed(2)
SYSTEM, TOOLS, REPLY = 1500, 6000, 150     # tokens: shared system prompt, tool schemas, model reply
sessions, turns = 50, 10

no_cache = with_cache = 0
for s in range(sessions):
    history = 0                            # tokens of earlier turns (already in the KV cache)
    for t in range(turns):
        new = random.randint(30, 200) + (random.randint(200, 1500) if t else 0)  # user msg + last tool output
        prompt = SYSTEM + TOOLS + history + new
        no_cache += prompt
        shared_hit = SYSTEM + TOOLS if (s or t) else 0   # cached by every request after the very first
        with_cache += prompt - shared_hit - history     # only the new tokens need prefill
        history += new + REPLY
print(f"prefill tokens, no prefix cache : {no_cache:,}")
print(f"prefill tokens, radix cache     : {with_cache:,}")
print(f"saved                           : {1 - with_cache/no_cache:5.1%}")
```

Output:

```text
prefill tokens, no prefix cache : 6,302,734
prefill tokens, radix cache     : 446,194
saved                           : 92.9%
```

**What to notice:**

- Approx 93% of prefill work disappears, so TTFT and GPU cost for agents drop by a similar factor. This is why Claude Code, Cursor and every agent framework care so much about prompt caching.
- The simulation assumes the cache is never evicted and every turn hits the same replica. In production, eviction and routing decide the real hit rate. Measure it in [Agent Workloads](agent-workloads.md).
- Put a timestamp at the start of the system prompt and the shared hit becomes 0. One changing token at the front breaks the whole tree under it.

### 3 questions to answer after reading

1. Why a radix tree and not a hash of the whole prompt? What does the tree give for partial matches?
2. Why evict leaves first, and why does longest-prefix-first scheduling raise hit rates? What fairness problem can it cause?
3. How does the compressed FSM speed up JSON output, and why can it not skip the parts where the model chooses values?

### How an interviewer uses it

- "Design prefix caching for an agent platform." They want: tree or block hashing, eviction policy, hit-rate metric, prompt layout rules (stable prefix first), and cache-aware routing across replicas (consistent hashing on the prefix, with load balancing).
- "How does this relate to Anthropic's or OpenAI's prompt caching?" Strong: same mechanism, priced; the provider must route your requests to replicas that hold your prefix; that is why there are minimum prefix lengths and cache lifetimes (TTLs).

---

## How the six fit together

**Picture it.** Follow one Kettle Agent request from the door to the last token. Each paper owns one step.

![One request, six papers](../assets/boards/inference/inf-papers-pipeline.png)

```text
                 the request arrives
                        |
   [Orca]  scheduler admits it at the next iteration (continuous batching)
                        |
 [SGLang]  longest cached prefix found in the radix tree -> skip that prefill
                        |
[DistServe] prefill runs on the prefill pool (or chunked, if colocated)
                        |
[FlashAttn] prefill attention runs tiled in SRAM; no N x N matrix in HBM
                        |
   [Paged]  KV cache written into 16-token blocks via the block table
                        |
     [Spec] decode: draft proposes gamma tokens, target verifies in one pass
                        |
                 tokens stream back
```

If you can tell this story on a whiteboard, with one number per box, you have the core of every inference-engine interview.

---

## How the story ends

In the paper round you pick PagedAttention and DistServe, because you met both problems at Kettle.

For PagedAttention you start with their measurement: only 20.4%-38.2% of KV cache memory held real tokens in older systems. Then your own simulation: max-length reservation was 41.2% useful, 16-token pages were 99.1% useful, so the same GPU holds approx 2.4 times more requests. The mechanism fits on one board: blocks, a block table, copy-on-write for shared prompts. The headline is 2-4× throughput at the same latency. The limit: an indirect lookup in the attention kernel, which is small next to the batch-size gain.

For DistServe you define goodput with both SLOs, and you show the curve from your own `vllm bench serve --goodput ttft:1000 tpot:50` run: throughput keeps rising, goodput peaks and falls. The headline is 7.4× more requests or a 12.6× tighter SLO. The limit: KV transfer (approx 655 MB for a 2,000-token prompt on Llama-3.1-70B), so for small fleets chunked prefill is the simpler fix.

The interviewer asks one follow-up per paper: "why 16-token blocks?" and "when would you not disaggregate?". Both answers are in the "3 questions" of this lesson. You pass the round.

---

## 🛠️ Build it

Create `papers/` in your notes repo, one file per paper, same template every time:

```text
papers/
  01-pagedattention.md
  02-orca.md
  03-flashattention.md
  04-speculative-decoding.md
  05-distserve.md
  06-sglang.md
  sims/                      # the five scripts from this page, with your outputs
  boards/                    # your own one-board drawing per paper (photo or Excalidraw)
```

Template for each file:

```markdown
# <Paper title> (<venue, year>)
Problem (1 sentence):
Idea (1 sentence):
Motivating measurement (their number):   ... my re-derivation: ...
Mechanism (5 bullets):
Headline result (their number, their baseline, their hardware):
Limitation / when it does not help:
Where it lives in code: vllm/... or sglang/... (file + function)
My 3 questions and my answers:
How I would explain it in 3 minutes (script):
```

The two deep blogs from the Part 5 project in [Lesson 18: Agent Inference Economics](economics.md) get stronger if each blog cites two of these papers with the exact numbers.

---

## ✅ Check yourself

1. In one sentence each: what problem did Orca solve, and what problem did PagedAttention solve?
   <details><summary>Answer</summary>

   Orca: request-level batching left slots idle until the longest request finished; iteration-level scheduling lets requests leave and join at every step. PagedAttention: contiguous max-length KV reservation wasted most of the memory (only 20.4-38.2% held real tokens); paged blocks remove the waste, so batches get bigger.
   </details>

2. FlashAttention does more FLOPs than standard attention. Why is it faster?
   <details><summary>Answer</summary>

   Standard attention is memory-bound: it writes and reads the N × N score and probability matrices in HBM. FlashAttention tiles Q, K, V into SRAM and uses online softmax, so the N × N matrix never goes to HBM. Far fewer bytes move, and bytes were the bottleneck, so wall-clock time drops even with recomputation.
   </details>

3. With α = 0.6 and γ = 4, how many tokens per target pass do you expect? Is a draft with c = 0.25 worth it?
   <details><summary>Answer</summary>

   (1 − 0.6⁵) / (1 − 0.6) = (1 − 0.0778) / 0.4 ≈ 2.31 tokens per pass. Speed-up ≈ 2.31 / (4 × 0.25 + 1) = 2.31 / 2 ≈ 1.15. A small gain; a cheaper draft (EAGLE heads, n-gram) or a smaller γ would do better.
   </details>

4. Define goodput. Give an example where throughput rises but goodput falls.
   <details><summary>Answer</summary>

   Goodput is the request rate (per GPU) at which a target share of requests meets both the TTFT and TPOT SLOs. Example: raise the request rate from 4 to 16 requests/s. Total tokens/s rises because batches are bigger, but queueing pushes TTFT above 1 s for most requests, so the number of requests that meet the SLO falls.
   </details>

5. Why does RadixAttention evict leaves first?
   <details><summary>Answer</summary>

   A leaf is the most specific suffix (one conversation's last turn). Inner nodes (the system prompt, tool schemas, shared few-shot examples) are shared by many requests. Evicting an inner node would invalidate all its children. LRU on leaves keeps the widely shared prefixes in memory longest.
   </details>

6. Which two of these papers explain why a long new prompt makes other users' streaming text stutter, and what are the two fixes?
   <details><summary>Answer</summary>

   Orca (continuous batching lets a long prefill join the batch of running decodes) and DistServe (it names this prefill-decode interference). Fixes: chunked prefill on colocated GPUs (split the long prefill into pieces mixed with decodes), or disaggregation (separate prefill and decode pools).
   </details>

7. What is wrong with this claim: "Speculative decoding gave us 3× speed-up, so it will triple our batch-serving throughput"?
   <details><summary>Answer</summary>

   The speed-up comes from spare compute at small batch, where decode is memory-bound. At large batch the GPU is already busy, so verification is no longer "free", and the gain shrinks or becomes a loss. Measure throughput at the real concurrency.
   </details>

---

## 🎯 Interview angle

Interviewers rarely ask "summarise the paper". They use papers in three ways:

1. **As a design prompt.** "Design the KV cache manager" (PagedAttention), "design the scheduler" (Orca, chunked prefill), "design prefix caching across a fleet" (SGLang plus routing), "should we disaggregate?" (DistServe). Answer with the mechanism, then the trade-off, then a number.
2. **As a depth probe.** They pick one detail: "why 16-token blocks?", "write the online softmax update", "why is speculative decoding exact?", "how is goodput measured?". The "3 questions" in each section are the usual probes.
3. **As a lineage check.** "What came after FlashAttention-2?" (FA3, FlashInfer, Flash-Decoding). "What fixed Orca's memory problem?" (PagedAttention). "What is the colocated alternative to DistServe?" (chunked prefill, Sarathi-Serve). Knowing the chain shows you follow the field.

Answer shape that works: **problem (with their measurement) → mechanism (one board) → headline number → limitation → where it is in vLLM/SGLang today.** Keep it under 3 minutes, then let them dig.

---

## 📚 Go deeper

The six:

- Kwon et al., *Efficient Memory Management for Large Language Model Serving with PagedAttention*, SOSP 2023. https://arxiv.org/abs/2309.06180
- Yu et al., *Orca: A Distributed Serving System for Transformer-Based Generative Models*, OSDI 2022. https://www.usenix.org/conference/osdi22/presentation/yu
- Dao et al., *FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness*, NeurIPS 2022. https://arxiv.org/abs/2205.14135
- Dao, *FlashAttention-2: Faster Attention with Better Parallelism and Work Partitioning*, 2023. https://arxiv.org/abs/2307.08691
- Leviathan, Kalman, Matias, *Fast Inference from Transformers via Speculative Decoding*, ICML 2023. https://arxiv.org/abs/2211.17192
- Chen et al., *Accelerating Large Language Model Decoding with Speculative Sampling*, 2023. https://arxiv.org/abs/2302.01318
- Zhong et al., *DistServe: Disaggregating Prefill and Decoding for Goodput-optimized Large Language Model Serving*, OSDI 2024. https://arxiv.org/abs/2401.09670
- Zheng et al., *SGLang: Efficient Execution of Structured Language Model Programs*, NeurIPS 2024. https://arxiv.org/abs/2312.07104

Next papers, in the same lineage:

- Agrawal et al., *Taming Throughput-Latency Tradeoff in LLM Inference with Sarathi-Serve* (chunked prefill), OSDI 2024. https://arxiv.org/abs/2403.02310
- Shah et al., *FlashAttention-3: Fast and Accurate Attention with Asynchrony and Low-precision*, 2024. https://arxiv.org/abs/2407.08608
- Li et al., *EAGLE: Speculative Sampling Requires Rethinking Feature Uncertainty*, 2024. https://arxiv.org/abs/2401.15077
- Cai et al., *Medusa: Simple LLM Inference Acceleration Framework with Multiple Decoding Heads*, 2024. https://arxiv.org/abs/2401.10774
- Patel et al., *Splitwise: Efficient Generative LLM Inference Using Phase Splitting*, 2023. https://arxiv.org/abs/2311.18677
- Qin et al., *Mooncake: A KVCache-centric Disaggregated Architecture for LLM Serving*, FAST 2025. https://arxiv.org/abs/2407.00079
- S. Keshav, *How to Read a Paper*, ACM SIGCOMM CCR, 2007.
