# Lesson 5: vLLM Deep Dive

**Part 2: Serving engines** · about 8 hours (4 h reading, 4 h labs on a rented GPU) · [previous lesson](first-benchmark.md) · [next lesson](sglang-and-local.md)

> **Where you are:** [Inference Engineering (intro)](../ai-engineering/inference.md) named vLLM as "the popular default". [KV Cache Math](kv-cache.md) showed how many bytes each token costs. [GPU Basics & the Roofline](gpu-basics.md) showed why decode is bandwidth-bound. [Latency & Cost Metrics](metrics.md) defined TTFT, TPOT, ITL and goodput. [Lab: Your First Benchmark](first-benchmark.md) ran `vllm serve` once. This lesson opens the box.

---

## The story

When you joined Kettle, Kettle Help (the support chatbot) ran on a simple Python server that a founder wrote in two days. It loaded the model, collected a few chats, and ran them together until all of them were done. It worked on a quiet day.

Then you looked at the GPU. Each chat got a big block of GPU memory for the longest possible conversation, "just in case". Most chats are short, so most of that memory sat empty. And because a batch left the GPU together, a customer who asked "What are your opening hours?" waited for the slowest answer in the batch, a 400-token refund explanation. New customers stood in a queue while the GPU had free capacity.

![Kettle Help on the old server: reserved memory and a batch that waits for its slowest answer](../assets/boards/inference/inf-vllm-story-old-server.png)

The CTO asks you one question: "Can we serve more customers on the same GPUs, and stop the long waits?" Your answer is to move Kettle Help to vLLM. In this lesson you open vLLM up, part by part, and learn which part fixes which problem. At the end you tune it for Kettle Help, and you can read its logs and metrics like a dashboard.

---

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| **vLLM** | An open-source program that runs a model for many users at the same time | A busy restaurant kitchen with a head chef |
| **KV cache** | The notes the model keeps about every token of a conversation, so it does not read the conversation again | Each guest's notebook |
| **HBM / GPU memory** | The GPU's main memory, where the weights and the KV cache live | The pantry shelf |
| **Block** | A small fixed piece of KV cache memory, 16 tokens by default | One page of a notebook |
| **PagedAttention** | Storing each KV cache in small blocks anywhere in memory, with a table that says where each block is | Loose notebook pages in a binder, with an index card |
| **Step (iteration)** | One run of the model that makes one new token for every running request | One "tick" of the kitchen clock |
| **Continuous batching** | Deciding again at every step which requests run, so a finished request leaves at once and a new one joins | A free stove takes the next order now |
| **Token budget** | The most tokens the engine handles in one step (`--max-num-batched-tokens`) | How many lines all cooks can write in one tick |
| **Chunked prefill** | Splitting a long prompt into pieces that fit the token budget | Reading a long order slip a few lines per tick |
| **Prefix caching** | Keeping the KV cache of a prompt start, and reusing it when a new prompt starts with the same tokens | Photocopying the first pages of a notebook that every guest needs |
| **Hash** | A short fingerprint computed from data. The same data always gives the same fingerprint | A barcode on each notebook page |
| **Preemption** | Taking memory away from a running request when the KV cache is full | Throwing away one notebook and putting that order back in line |
| **Scheduler** | The part that picks, each step, which requests run and how many tokens each gets | The head chef with the order board |
| **`/metrics`** | A web page where vLLM prints live numbers for monitoring tools | The kitchen's scoreboard on the wall |

---

## What you will be able to do

* Draw the vLLM V1 architecture from memory and say which part decides what.
* Explain PagedAttention with the OS paging analogy, and give the paper's waste numbers.
* Explain continuous batching and the per-step token budget, with a timeline.
* Say what chunked prefill, prefix caching and preemption do, and when each one helps or hurts.
* Turn each important `vllm serve` knob, predict the effect, and prove it with the startup log and `/metrics`.

---

## Why a whole lesson on one engine

vLLM is the engine that most of the industry starts from. Many GPU clouds, inference startups and internal platforms run it, or run a fork of it. Its ideas (paged KV cache, continuous batching, prefix caching) are now standard in SGLang, TensorRT-LLM and llama.cpp too. So when you understand vLLM, you understand the vocabulary of the whole field.

There is a second reason. Interviewers for inference roles ask "what happens inside vLLM when a request arrives?" more than almost any other question. A strong answer names the parts, the per-step loop, and one knob with its trade-off. This lesson gives you that answer, and the labs give you numbers to back it.

> 🙋 **Question:** *"I use Claude and Codex every day. Do they run vLLM?"*
>
> Anthropic and OpenAI run their own private serving stacks, so we do not know their exact code. But the problems are the same: many users, one shared copy of the weights, a KV cache that grows with every token. When Claude Code waits a few seconds before the first token on a huge repo, it is the same prefill cost you will measure here. When a provider gives you a discount for cached input, it is the same idea as vLLM prefix caching. vLLM is the open version of the machine you already use.

---

## 1. The architecture tour (V1 engine)

### Picture it

Think of vLLM as Kettle's kitchen. A front desk takes each order and brings the food back. A head chef stands at an order board and decides, every few milliseconds, which orders the cooks work on next. A clerk hands out notebook pages. The cooks at the stoves (the GPU) do the real cooking. Each person has one job, and nobody waits for anybody else's paperwork.

![vLLM V1 architecture](../assets/boards/inference/inf-vllm-architecture.png)

### How it works

In early 2025 vLLM released a rewrite of its core called **V1**. V1 is now the only engine in current releases, so this lesson describes V1. The older design (V0) appears in old blog posts and old flags. If a tutorial mentions `--swap-space` or "prefill phase vs decode phase scheduler", it describes V0.

A request moves through five parts. Each part has one job.

| Part | Where it runs | Its one job | Kitchen version |
|---|---|---|---|
| **API server** | process 1 (CPU) | Receive HTTP, apply the chat template, tokenize (cut the text into tokens), stream tokens back | the front desk takes the order and brings the food |
| **EngineCore** | process 2 (CPU) | Run the busy loop: schedule, execute, update | the head chef with the order board |
| **Scheduler** | inside EngineCore | Each step, pick which requests run and how many tokens each gets | the head chef decides who cooks what this minute |
| **KV cache manager** | inside EngineCore | Give out and take back KV cache blocks, keep the prefix-cache hash table | the clerk who hands out notebook pages |
| **Worker + model runner** | one process per GPU | Build the input batch, run the forward pass (one full run of the model), sample (pick) the next token | the cooks at the stoves |

### The busy loop

The EngineCore runs one loop, many times each second. One turn of the loop is one **step** (also called an iteration).

```text
while True:
    batch = scheduler.schedule()          # which requests, how many tokens each, which KV blocks
    output = executor.execute(batch)      # one forward pass on the GPU(s)
    scheduler.update(output)              # append new tokens, free finished requests
    send new tokens to the API server     # the API server detokenizes and streams them
```

Each step does a single forward pass for every running request together. A request in decode gets 1 new token per step. A request in prefill gets a chunk of its prompt processed in the same step. This is why the scheduler is the brain of the engine: it decides the shape of every forward pass.

### Why two processes

The API server and the EngineCore are separate processes. They talk over ZeroMQ (a fast local message library). The reason is the Python GIL (a lock that lets only one Python thread run at a time). If tokenizing 500 incoming prompts and streaming 500 responses ran in the same process as the GPU loop, the GPU would wait for the CPU. V1 moved that CPU work out, so the GPU loop stays busy.

> 🙋 **Question:** *"Why does the CPU matter at all? The GPU does the maths."*
>
> One decode step for a small model on an H100 takes only a few milliseconds. If Python spends 2 ms preparing each step, the GPU is idle for a large part of the time. A large part of the V1 rewrite was about this CPU overhead. Three examples:
>
> * A persistent input batch that changes only a little each step.
> * CUDA graphs: a recorded sequence of GPU kernels that the GPU replays without Python.
> * Async scheduling: the CPU prepares step N+1 while the GPU runs step N.
>
> For small models, CPU overhead is often the real bottleneck, not the GPU.

---

## 2. PagedAttention: the KV cache in pages

### Picture it: reserved notebooks

This was Kettle Help's first problem on the old server. Recall the analogy from the intro notes: each user has a **notebook** (their KV cache). Every token the user sends or the model writes adds a line to the notebook. The notebook must stay in the pantry (GPU memory, HBM) for the whole conversation.

Before vLLM, serving systems gave each request one **contiguous** (unbroken) region of memory. The region had to be big enough for the longest possible conversation, so the system reserved `max_model_len` slots up front. Most conversations are much shorter than the maximum.

Here is the waste for one real model. Llama-3.1-8B stores 128 KiB of KV cache per token in BF16 (a 16-bit number format, 2 bytes per value; see [KV Cache Math](kv-cache.md)):

```text
KV per token   = 2 (K and V) x 32 layers x 8 KV heads x 128 head_dim x 2 bytes
               = 131,072 bytes = 128 KiB
Reserve 4,096 tokens per request   = 4,096 x 128 KiB = 512 MiB
Request actually uses 600 tokens   =   600 x 128 KiB =  75 MiB
Waste for this request             = 1 - 600/4096    = 85%
```

The PagedAttention paper (Kwon et al., SOSP 2023) measured this in real systems. Only **20.4% to 38.2%** of the KV cache memory held real token states. So **60-80% of the KV cache memory was wasted**: reserved space, internal fragmentation (empty space inside a region that one request owns) and external fragmentation (free gaps between regions, too small to use).

### How it works: pages, like an operating system

![PagedAttention](../assets/boards/inference/inf-vllm-paged-attention.png)

Your laptop solved the same problem decades ago. A program thinks it has one long block of memory (virtual memory). In reality the operating system gives it small fixed-size **pages**, scattered anywhere in physical RAM. A **page table** maps each virtual page to a physical page. The OS gives a new page only when the program touches it.

PagedAttention applies this to the KV cache:

| Operating system | vLLM |
|---|---|
| byte | token (its K and V vectors, for all layers) |
| page (e.g. 4 KiB) | **block** (default 16 tokens) |
| process | request |
| page table | **block table** (logical block number -> physical block ID) |
| physical RAM | the KV cache region of GPU memory |
| allocate on page fault | allocate a new block when the last block is full |
| shared pages (fork) | shared blocks (same prefix, parallel samples) with a reference count (how many requests use the block now) |

The attention kernel was changed so it reads K and V through the block table. The blocks of one request do not need to sit next to each other.

Now the waste is only the unfilled part of the **last** block of each request. With 16-token blocks, the average waste is about 8 tokens per request:

```text
Request with 600 tokens -> ceil(600/16) = 38 blocks = 608 slots
Waste = 8 slots / 608 = 1.3%
```

The paper reports **under 4% waste** in practice. With the same GPU memory, vLLM fits 2-4 times more requests in a batch. The paper measured 2-4x throughput compared with FasterTransformer and Orca at the same latency. The original vLLM blog (June 2023) reported up to 24x throughput compared with plain Hugging Face Transformers.

### The numbers: what one block costs in bytes

| Model | KV per token (BF16) | One 16-token block |
|---|---|---|
| Qwen2.5-1.5B (28 layers, 2 KV heads) | 28 KiB | 448 KiB |
| Qwen2.5-7B (28 layers, 4 KV heads) | 56 KiB | 896 KiB |
| Llama-3.1-8B (32 layers, 8 KV heads) | 128 KiB | 2 MiB |
| Qwen3-8B (36 layers, 8 KV heads) | 144 KiB | 2.25 MiB |
| Llama-3.1-70B (80 layers, 8 KV heads) | 320 KiB | 5 MiB |

> 🙋 **Question:** *"Why 16 tokens? Why not 1 token per block, so there is zero waste?"*
>
> Each block costs bookkeeping: an entry in the block table, a lookup in the attention kernel, a hash for prefix caching. Tiny blocks mean more lookups and scattered memory reads, which makes the kernel slower. Huge blocks mean more waste in the last block, and coarser prefix sharing. 16 is a good middle point for most GPUs. You can set `--block-size`, but most people never change it. (SGLang defaults to a page size of 1 token, because its radix tree works per token. See [SGLang, llama.cpp & Local](sglang-and-local.md).)

### 🧪 Try it yourself: the waste calculator

🧮 **Python on your Mac, no GPU.** Compare static reservation with paged blocks for a realistic mix of request lengths.

```python
# paged_waste.py: static reservation vs 16-token blocks
import numpy as np

rng = np.random.default_rng(0)
MAX_LEN = 4096          # what a static system reserves per request
BLOCK = 16
KV_PER_TOKEN = 128 * 1024   # Llama-3.1-8B, BF16, bytes

# Chat traffic: most conversations are short, a few are long (log-normal)
lengths = np.clip(rng.lognormal(mean=6.3, sigma=0.8, size=1000).astype(int), 20, MAX_LEN)

used = lengths.sum()
static_reserved = len(lengths) * MAX_LEN
paged_reserved = (np.ceil(lengths / BLOCK) * BLOCK).sum()

print(f"median length       : {np.median(lengths):.0f} tokens")
print(f"static: {static_reserved*KV_PER_TOKEN/2**30:7.1f} GiB reserved, waste {1-used/static_reserved:.1%}")
print(f"paged : {paged_reserved*KV_PER_TOKEN/2**30:7.1f} GiB reserved, waste {1-used/paged_reserved:.1%}")
print(f"same memory fits {static_reserved/paged_reserved:.1f}x more requests with paging")
```

Expected output (shape):

```text
median length       : 512 tokens
static:   500.0 GiB reserved, waste 82.8%
paged :    87.0 GiB reserved, waste 1.1%
same memory fits 5.7x more requests with paging
```

**What to notice:**

* Static reservation wastes most of the memory even with a modest `MAX_LEN`. Set `MAX_LEN = 32768` and watch the waste climb above 98%.
* The paged waste does not depend on `MAX_LEN` at all. It depends only on the block size.
* "Fits more requests" is the point. More requests in one batch means each weight read from HBM serves more users (see [GPU Basics](gpu-basics.md)).

---

## 3. Continuous batching: schedule every step

### Picture it: static batching and its idle slots

This was Kettle Help's second problem. Picture a restaurant that seats a whole table, and seats the next table only when every guest at the first table has finished dessert. A guest who only wanted coffee sits there for an hour.

![Static vs continuous batching](../assets/boards/inference/inf-vllm-continuous-batching.png)

Early serving systems used **static batching** (also called request-level batching). The server collects, for example, 4 requests. It runs them together until **all four** are done. Then it takes the next 4.

Output lengths differ a lot. In a customer-support bot like Kettle Help, "What are your opening hours?" gets a 20-token answer. "Explain the refund policy for damaged items shipped abroad" gets 400 tokens. With static batching, the short answer is done after 20 steps, but its slot stays idle for 380 more steps. New requests wait in the queue while the GPU has free capacity.

### How it works: iteration-level scheduling (Orca)

The Orca paper (Yu et al., OSDI 2022) changed one thing: the scheduler decides the batch **every step** (every iteration), not every request. When a request finishes, its slot is free at the next step. A waiting request joins at once. Orca reported up to 36.9x throughput compared with NVIDIA FasterTransformer on GPT-3 175B at the same latency.

vLLM calls this **continuous batching**. In the board above, the same 8 requests finish in 11 steps instead of 14. With real traffic the gain is larger, because real output lengths vary more (from 1 token to thousands).

Orca also introduced **selective batching**. Most layers (the matrix multiplications) do not care which request a token belongs to, so the engine flattens all tokens of all requests into one long list. Only attention needs to know the request, because each token attends to its own request's KV cache. PagedAttention makes that easy: each token carries its block table.

### In real products: the Black Friday example

Picture a customer-support bot for an online shop on Black Friday (the dinner rush). Traffic jumps from 5 to 200 concurrent chats.

* **Static batching, batch size 16:** a new chat waits until the current batch of 16 finishes. If one of the 16 is a 600-token answer, the new chat waits for 600 steps, maybe 15-20 seconds, before its prefill even starts. TTFT explodes.
* **Continuous batching:** the new chat joins at the next step after any slot frees. With 200 chats and answers of mixed length, slots free every few steps. TTFT stays at roughly the prefill time plus a short queue.

The batch size changes every step, and that is normal. The number of running requests goes up and down. The upper limit is `--max-num-seqs`. The other limits are the token budget (next section) and free KV cache blocks. The metric `vllm:num_requests_running` shows the current value.

---

## 4. The scheduler: one token budget per step

### Picture it

The head chef has a fixed number of lines that all cooks together can write in one tick of the clock. Every guest who is already eating (in decode) needs only 1 line. A guest with a long new order slip (a prompt in prefill) needs many lines. The head chef serves the eating guests first, then gives the rest of the lines to the new order slips.

![Token budget per step](../assets/boards/inference/inf-vllm-token-budget.png)

### How it works

The V1 scheduler has a simple model. It does not have a "prefill phase" and a "decode phase". Each request has two numbers:

* `num_tokens`: prompt tokens plus output tokens so far.
* `num_computed_tokens`: how many of those already have K and V in the KV cache.

The difference is the work still to do. A request that just arrived with a 7,000-token prompt has 7,000 tokens to compute. A request in decode has exactly 1. Each step, the scheduler gives out tokens from one **token budget**, `--max-num-batched-tokens`.

The rules, in order:

1. Take running requests first, in arrival order. A decode request gets 1 token.
2. A running request that is still in prefill gets the rest of its prompt, or what is left of the budget.
3. If there is budget left and `--max-num-seqs` is not reached, take requests from the waiting queue.
4. For each request, ask the KV cache manager for enough blocks. If there are no free blocks, preempt (section 7).
5. Stop when the budget is used, the sequence limit is reached, or there are no more requests.

### The numbers

Worked example. The budget is 2,048. There are 200 chats in decode, and a 7,000-token prompt arrives (for example, a Claude Code-style agent such as Kettle Agent sends a big repo context to your server).

```text
Step 1: 200 decode tokens + 1,848 prompt tokens = 2,048   (prompt: 1,848 / 7,000 done)
Step 2: 200 + 1,848 = 2,048                                (3,696 / 7,000)
Step 3: 200 + 1,848 = 2,048                                (5,544 / 7,000)
Step 4: 200 + 1,456 = 1,656, room for 392 more tokens      (7,000 / 7,000 -> first token)
```

The long prompt gets its first token after 4 steps. The 200 chats get a token every step.

---

## 5. Chunked prefill: why it protects ITL

### Picture it

A guest hands the kitchen a 7,000-line order slip in the middle of the dinner rush. If the cooks read the whole slip before they do anything else, 200 other guests wait with empty plates. If the cooks read the slip in pieces between the other dishes, every guest keeps getting food, and the long order is only a little later. The bottom half of the token budget board above shows the first case. The top half shows the second case.

### How it works

The example above **is** chunked prefill: a long prompt is split into chunks that fit the token budget. In V1, chunked prefill is on by default whenever possible.

Without chunking, the scheduler must put the whole 7,000-token prompt into one step. That step does much more work than a normal decode step, so it takes much longer. Every request in decode waits for it. Users see this as a pause in the stream: the text stops for a moment, then continues. This pause is an **ITL spike** (ITL = inter-token latency, the gap between two streamed tokens).

### The numbers

How long is the pause? Prefill work is about `2 x parameters x prompt tokens` floating-point operations (FLOPs):

```text
Qwen2.5-7B, 7,000-token prompt:
FLOPs  = 2 x 7.6e9 x 7,000 = 1.06e14
L4 (~121 TFLOPS BF16 dense, assume ~50% efficiency = 60e12 FLOP/s):  1.06e14 / 60e12 = ~1.8 s
H100 SXM (~989 TFLOPS, ~50%):                                         1.06e14 / 495e12 = ~0.21 s
```

On an L4, a 7,000-token prompt without chunking freezes every other stream for almost 2 seconds. With a 2,048-token budget, each step adds only about 0.5 s of prefill work on an L4, so the freeze is shorter, and it is spread over 4 steps.

> 🙋 **Question:** *"So I should make the budget tiny, like 256, for the smoothest ITL?"*
>
> No. A very small budget has three costs. First, long prompts need many steps, so TTFT for long prompts goes up. Second, each step has fixed overhead, so small steps waste a part of the GPU. Third, prefill with few tokens per step does not use the GPU's compute well. The vLLM docs say that smaller values (for example 2048) give better ITL. Larger values give better TTFT. Values above 8192 are good for pure throughput on small models with large GPUs. Pick by your SLO (service level objective, your latency target).

### In real products

Real-life mapping:

| Product | What users feel | Budget direction |
|---|---|---|
| Voice agent (speech-to-text -> LLM -> text-to-speech) with a ~300 ms turn budget | A gap in the audio is very bad | Smaller budget, protect ITL |
| Chat app (ChatGPT-style streaming) | A short freeze is OK, a long wait for the first word is bad | Middle (2k-8k) |
| Offline batch job (summarize 1 million support tickets overnight) | Nobody watches the stream | Large budget, maximize throughput |
| Coding agent with huge prompts (Claude Code-style) | TTFT dominates; output is short | Larger budget, plus prefix caching |

The idea comes from the Sarathi-Serve paper (Agrawal et al., OSDI 2024), which calls it "stall-free scheduling": decodes are never paused by a long prefill.

---

## 6. Prefix caching: reuse blocks by hash

### Picture it

Every guest at Kettle's kitchen gets the same first ten pages in their notebook: the house rules and the menu. Without a cache, a cook writes those ten pages again for every guest. With a cache, the kitchen keeps one finished copy, and every new notebook starts from it. Kettle Agent has this exact shape: every turn starts with the same system prompt and tool list.

![Prefix caching by chained block hashes](../assets/boards/inference/inf-vllm-prefix-hash.png)

Many requests start with the same tokens. A coding agent sends the same system prompt and the same tool definitions on every turn. A RAG bot sends the same instructions before every question. Without caching, the engine computes K and V for those same tokens again and again. That is pure waste of prefill time.

**Prefix caching** keeps the KV cache blocks of finished requests. When a new request starts with the same tokens, the engine reuses those blocks and skips their prefill. Only the new part of the prompt is computed.

### How it works: block hashing

vLLM gives every **full** block a hash (a short fingerprint of its content; the same content always gives the same fingerprint):

```text
hash(block i) = H( hash(block i-1),  token IDs in block i,  extra keys )
```

* `hash(block i-1)` chains the blocks. A block's hash depends on **every token before it**, not only on its own 16 tokens. So two blocks with the same 16 tokens but different history get different hashes. This is correct, because K and V of a token depend on all earlier tokens.
* **Extra keys** are things that change K and V or must keep requests apart: the LoRA adapter (a small add-on file that changes how a model behaves), image hashes for multimodal input (images in the prompt), and an optional `cache_salt` per request.
* The hash algorithm is set with `--prefix-caching-hash-algo` (default `sha256`). The docs warn that non-cryptographic hashes raise collision risk (two different blocks with the same fingerprint) in multi-tenant setups (many customers on one server).

When a request arrives, the KV cache manager hashes its prompt block by block. It looks up each hash in a table. It stops at the first miss. All blocks before the miss are a **cache hit**: their K and V already exist.

```text
New prompt:     [sys prompt 0-15][sys 16-31][tools 32-47][tools 48-63][user question 64-79][...]
Hash lookup:         hit              hit         hit          hit           MISS -> stop
Prefill work:   only tokens from 64 onward
```

Only full blocks are cached. If a shared prefix is 1,000 tokens long, 992 tokens (62 blocks x 16) can hit. The last 8 tokens are computed again.

### Eviction

A block whose reference count is zero (no running request uses it) is not deleted at once. It goes to a free queue in least-recently-used (LRU) order, and keeps its hash. If a new request needs it, it is "revived" from the queue at no cost. If the engine needs fresh blocks, it takes the oldest free block and drops its hash. So the cache costs nothing extra: it uses memory that is free anyway.

In V1, prefix caching is on by default. Its overhead is very small, even when the hit rate is 0%.

### In real products

> 🙋 **Question:** *"Is this the same as Anthropic's prompt caching, where cached input costs about 10% of the normal price?"*
>
> The same idea, at a different layer. Anthropic caches the prefix (`tools`, then `system`, then `messages`) up to a `cache_control` breakpoint. A cache write costs 1.25x the base input price for a 5-minute cache. A cache read costs 0.1x on most models, and less on some newer ones (check the current pricing page). OpenAI caches long prompts automatically and shows `cached_tokens` in the usage field. Inside those providers, some engine keeps the KV cache of your prefix, the same as vLLM does with blocks. The discount exists because the provider really skips the prefill work. See [Lab: Agent Workloads & Prefix Caching](agent-workloads.md) for the full story.

### What breaks the cache

The match is **exact and from the start**. One different token early in the prompt changes the hash of that block and of every block after it.

* A timestamp at the top of the system prompt ("Current time: 14:03:27") breaks the cache every second.
* A request ID or user name in the first line breaks it for every user.
* Tool definitions in a different order break it from the first tool onward.

Put stable content first, changing content last. This rule is the same for vLLM, SGLang, Anthropic and OpenAI.

---

## 7. Preemption: when the pantry is full

### Picture it

The KV cache grows by one token per request per decode step. The scheduler admits requests based on the blocks free **now**. It cannot know how long each answer will be. So at some point, running requests need a new block and there is none free. The engine must take memory from someone. This is **preemption** (taking memory away from a running request).

![Preemption by recompute](../assets/boards/inference/inf-vllm-preemption.png)

### How it works

Two ways exist:

| Mode | What happens | Cost |
|---|---|---|
| **Recompute** (V1 default) | Free all blocks of the newest running request. Put it back in the waiting queue. Later, prefill its prompt **and** the tokens it already wrote, then continue. | Extra prefill work (GPU compute) |
| **Swap** (V0 only) | Copy the request's blocks to CPU RAM over PCIe (the link between the GPU card and the rest of the computer), copy them back later. | PCIe transfer time, CPU memory |

V1 uses recompute. The vLLM docs say recompute has lower overhead in the V1 architecture, and the `--swap-space` option is gone. With prefix caching on, a recomputed request often hits its own old blocks if they are not yet evicted, so the recompute is cheaper than it looks.

V1 does not log a warning for each preemption. Preemptions show in two places. The first is the periodic stats line, which adds a `Preemptions` field when the count is above 0 (exact text varies by version):

```text
INFO ... Avg prompt throughput: 812.3 tokens/s, Avg generation throughput: 1450.2 tokens/s, Running: 41 reqs, Waiting: 23 reqs, Preemptions: 17, GPU KV cache usage: 99.6%, Prefix cache hit rate: 12.0%
```

The second is the counter `vllm:num_preemptions` (exposed as `vllm:num_preemptions_total`). Watch the `Preemptions` field and this counter. Older V0 logs printed a "Sequence group ... is preempted" warning; you may still see it in old blog posts.

Kitchen version: the pantry shelf for notebooks is full. The head chef takes the notebook of the newest order, throws it away, and puts that order back in the line. Later, a cook rewrites that notebook from the order slip. Nothing is lost, but work is done twice.

### In real products: when it happens

* **Long outputs that nobody planned for.** A reasoning model writes 8,000 "thinking" tokens per answer. Each request needs many more blocks than the scheduler expected.
* **Too-high `--max-num-seqs` for the memory.** 256 slots, each growing, on a 24 GB GPU.
* **A long-context burst.** Ten agents send 30k-token prompts at the same time.

Occasional preemption is fine. Constant preemption means the server does work twice and throughput drops. The fixes, from the vLLM docs: give more memory to the KV cache, lower `--max-num-seqs` or `--max-num-batched-tokens`, or add GPUs (tensor or pipeline parallelism, which split one model over several GPUs; see [Multi-GPU & Disaggregation](parallelism.md)). A gateway can also help: admission control stops new requests before the engine starts to thrash (see [The Inference Gateway](gateway.md)).

---

## 8. The knobs, and what each one trades

### Picture it

A knob is a setting you give `vllm serve` at startup. Each knob moves one trade-off, like the dials on a kitchen oven: more heat cooks faster but can burn the food. The most important knob decides how the pantry is shared between the recipe book (weights) and the notebooks (KV cache).

![Where the GPU memory goes on an L4](../assets/boards/inference/inf-vllm-memory-budget.png)

### How it works

These are the flags you will turn most. Each one moves a trade-off. Check `vllm serve --help` for your version, because defaults change between releases.

| Flag | What it sets | Turn it up | Turn it down |
|---|---|---|---|
| `--gpu-memory-utilization` | Fraction of GPU memory vLLM may use (weights + activations + KV cache) | More KV cache -> more concurrency, fewer preemptions | Room for other processes on the same GPU; less KV cache |
| `--max-model-len` | Longest prompt + output one request can have | Longer contexts allowed | Less memory each request can claim; the startup check passes on smaller GPUs |
| `--max-num-seqs` | Most requests in one step | More concurrency, more throughput, until KV cache runs out | Lower ITL per request, fewer preemptions |
| `--max-num-batched-tokens` | Token budget per step | Better TTFT for long prompts, more throughput | Smoother ITL, smaller ITL spikes |
| `--enable-prefix-caching` | Reuse KV blocks for shared prefixes (on by default in V1) | Big TTFT win when prompts share a prefix | Turn off only to measure the baseline |
| `--enable-chunked-prefill` | Split long prompts into chunks (on by default in V1 when possible) | Protects ITL | If off, the budget must be at least `max_model_len` |
| `--kv-cache-dtype` | Storage type of K and V (`auto` = model dtype; `fp8` and others) | `fp8` halves KV bytes per token -> about 2x tokens in the same memory | `auto` keeps full precision (best quality) |

### `--gpu-memory-utilization`: a recent change

For years the default was 0.9: vLLM took 90% of GPU memory and left 10% for safety. Recent releases (late 2026) changed the sizing on CUDA and ROCm. vLLM now sizes the KV cache from the memory that is really free after warmup, and the docs give the default as 1.0 on those platforms (0.92 on others). The docs say to leave it unset unless you need headroom. An explicit value is a hard cap.

So when you read older guides that say "set `--gpu-memory-utilization 0.95` for more KV cache", check your version first. Set it explicitly when two vLLM instances share one GPU, or another process (an embedding model, a notebook) uses the same GPU. In the labs below we set it explicitly, so the numbers are easy to compare.

The KV cache gets what is left:

```text
KV cache memory ≈ total GPU memory x utilization
                  - weights
                  - activation peak (measured with a dummy run)
                  - CUDA graph memory
```

### The numbers

Worked example. Qwen2.5-7B-Instruct on an NVIDIA L4 (24 GB, about 22.5 GiB usable), `--gpu-memory-utilization 0.9`:

```text
budget          = 22.5 GiB x 0.9        = 20.2 GiB
weights         = 7.62e9 params x 2 B   = 14.2 GiB
activations etc ≈                          1.5 GiB   (approx, varies by version)
KV cache        ≈ 20.2 - 14.2 - 1.5     =  4.5 GiB
tokens          = 4.5 GiB / 56 KiB per token ≈ 85,000 tokens
```

### `--max-model-len` and the "max concurrency" line

`--max-model-len` does not reserve memory per request (that is the point of paging). But vLLM checks at startup that **one** request of full length fits in the KV cache. If it does not, the server refuses to start and tells you the largest length that fits. Recent versions also accept `--max-model-len auto` (or `-1`), which picks the largest length that fits.

vLLM also prints how many full-length requests fit at the same time. With the numbers above and `--max-model-len 8192`:

```text
85,000 tokens / 8,192 tokens per request ≈ 10.4x
```

That "10.4x" is a worst case, because real requests are shorter than the maximum. The real concurrency at your traffic is usually higher.

### `--kv-cache-dtype fp8`

FP8 stores each K and V value in 1 byte instead of 2. The KV cache holds about twice as many tokens. The decode step also reads half as many KV bytes, which helps at long contexts where KV reads are a large part of the traffic. The cost is a small quality loss. Measure it with your own evals before you ship it (see [Quantization](quantization.md)). FP8 needs hardware support for fast kernels (Ada Lovelace like L4 and RTX 4090, Hopper like H100, and newer). On older GPUs like the T4 or A100, check the docs for your version.

> 🙋 **Question:** *"Which knob do I turn first when users complain?"*
>
> Name the symptom first (the intro page has a table for this). If the first token is slow and the queue (`vllm:num_requests_waiting`) is long, you need more capacity or more KV cache. If the first token is slow and the queue is empty, prompts are long: check prefix cache hits. If the stream stutters, look at ITL p99 and the token budget. If `vllm:num_preemptions` climbs, the KV cache is too small for your `--max-num-seqs`. Turn one knob at a time, and measure before and after.

---

## 9. Reading the startup log

The first minute of `vllm serve` output tells you most of what you need. Lines look similar to this (exact text varies by version):

```text
INFO ... Resolved architecture: Qwen2ForCausalLM
INFO ... Using max model len 8192
INFO ... Chunked prefill is enabled with max_num_batched_tokens=2048.
INFO ... Loading weights took 6.10 seconds
INFO ... Model loading took 14.25 GiB and 7.2 seconds
INFO ... Available KV cache memory: 4.55 GiB
INFO ... GPU KV cache size: 85,216 tokens
INFO ... Maximum concurrency for 8,192 tokens per request: 10.40x
INFO ... Capturing CUDA graphs ...
INFO ... Starting vLLM API server on http://0.0.0.0:8000
```

How to read it:

| Line | What it tells you | Check it against |
|---|---|---|
| `Using max model len` | The context limit the server enforces | Your `--max-model-len`, or the model's config |
| `max_num_batched_tokens=` | The per-step token budget | Your ITL and TTFT targets |
| `Model loading took X GiB` | Weight memory | params x bytes per param |
| `Available KV cache memory` | What is left for notebooks | Your budget minus weights minus overhead |
| `GPU KV cache size: N tokens` | Total tokens of KV cache, all requests together | KV memory / KV bytes per token |
| `Maximum concurrency for L tokens per request: Nx` | How many full-length requests fit | N tokens / L |

### 🧪 Try it yourself: predict, then read the startup log

☁️ **GPU: 1x NVIDIA L4 24 GB (about $0.40-0.80/hour) or RTX 4090 24 GB (about $0.35-0.70/hour) on RunPod, Vast.ai, Lambda or Modal. Late 2026 prices, check current price.** About 30 minutes.

1. Install vLLM in a fresh environment on the GPU machine:

   ```bash
   pip install -U vllm
   ```

2. Predict the KV cache size with pen and paper (use the worked example in section 8). Write your number down.

3. Start the server and save the log:

   ```bash
   vllm serve Qwen/Qwen2.5-7B-Instruct \
     --max-model-len 8192 \
     --gpu-memory-utilization 0.90 \
     2>&1 | tee serve_090.log
   ```

4. In a second shell, find the important lines:

   ```bash
   grep -E "max model len|max_num_batched_tokens|Model loading took|KV cache memory|KV cache size|Maximum concurrency" serve_090.log
   ```

5. Stop the server (Ctrl+C). Start it again with `--gpu-memory-utilization 0.80` and save `serve_080.log`. Compare.
6. Stop it again. Start it with `--gpu-memory-utilization 0.70` and save `serve_070.log`.

Expected on an L4:

* At 0.90: 22.5 x 0.90 - 14.2 - 1.5 ≈ 4.55 GiB. That is about 85,000 tokens and about 10x concurrency for 8,192 tokens.
* At 0.80: 22.5 x 0.80 - 14.2 - 1.5 ≈ 2.3 GiB. That is about 43,000 tokens and about 5.3x concurrency.
* At 0.70: 22.5 x 0.70 - 14.2 - 1.5 ≈ 0.06 GiB, about 1,000 tokens. One 8,192-token request does not fit, so the server refuses to start. The error says that `max_model_len` is larger than the KV cache can hold, and it usually gives the largest value that fits.

On an RTX 4090 the numbers are a little higher, because it has slightly more usable memory.

**What to notice:**

* Weights are a fixed cost. Every GiB you give or take from the budget moves the KV cache by the same GiB.
* 10% of a 24 GB GPU is about 2.25 GiB, which is half of the KV cache here. Small GPUs are very sensitive to this knob.
* Your prediction should be within about 10-15%. If it is far off, find which term you missed (activations or CUDA graphs).

---

## 10. Reading `/metrics`

vLLM exposes Prometheus metrics at `http://<host>:8000/metrics`. Prometheus is a tool that scrapes (reads) such endpoints every few seconds and stores the values as time series. Grafana draws them.

The metrics come in three types. A **gauge** is a value that goes up and down, like a thermometer. A **counter** only goes up, like the odometer in a car. A **histogram** counts values in ranges (buckets), so you can compute percentiles such as p99 (the value that 99% of requests are below). You will build the full dashboard in [Observability for Inference](observability.md). Here you learn to read the raw text.

The metrics you will use most (names from the vLLM docs, current V1):

| Metric | Type | What it shows | Use it to |
|---|---|---|---|
| `vllm:num_requests_running` | gauge | Requests in the current batch | See real concurrency |
| `vllm:num_requests_waiting` | gauge | Requests in the queue | Detect overload; scale or shed load |
| `vllm:kv_cache_usage_perc` | gauge | Fraction of KV blocks in use (1 = 100%) | See memory pressure before preemption |
| `vllm:num_preemptions` | counter | Total preemptions | Detect thrashing |
| `vllm:prefix_cache_queries` | counter | Prompt tokens looked up in the prefix cache | Hit-rate denominator |
| `vllm:prefix_cache_hits` | counter | Prompt tokens found in the cache | Hit-rate numerator |
| `vllm:prompt_tokens_total` | counter | Prompt tokens processed | Input throughput |
| `vllm:generation_tokens_total` | counter | Output tokens produced | Output throughput |
| `vllm:time_to_first_token_seconds` | histogram | TTFT per request | TTFT p50/p99 |
| `vllm:inter_token_latency_seconds` | histogram | Gap between streamed outputs | ITL p99, stutter |
| `vllm:request_time_per_output_token_seconds` | histogram | TPOT per request | Writing speed |
| `vllm:e2e_request_latency_seconds` | histogram | Whole request latency | End-to-end SLO |
| `vllm:request_queue_time_seconds` | histogram | Time a request waited in the queue | Separate queue time from compute time |

Prometheus client libraries add `_total` to counter names in the exposed text, so `vllm:num_preemptions` can appear as `vllm:num_preemptions_total`. Histograms appear as `_bucket`, `_sum` and `_count` lines. Always `grep` your own server, because names change between versions:

```bash
curl -s localhost:8000/metrics | grep -E "^vllm:(num_requests|kv_cache_usage|num_preemptions|prefix_cache)"
```

Typical output (labels shortened):

```text
vllm:num_requests_running{engine="0",model_name="Qwen/Qwen2.5-7B-Instruct"} 12.0
vllm:num_requests_waiting{engine="0",model_name="Qwen/Qwen2.5-7B-Instruct"} 0.0
vllm:kv_cache_usage_perc{engine="0",model_name="Qwen/Qwen2.5-7B-Instruct"} 0.31
vllm:num_preemptions_total{engine="0",model_name="Qwen/Qwen2.5-7B-Instruct"} 0.0
vllm:prefix_cache_queries_total{engine="0",model_name="Qwen/Qwen2.5-7B-Instruct"} 48210.0
vllm:prefix_cache_hits_total{engine="0",model_name="Qwen/Qwen2.5-7B-Instruct"} 39872.0
```

The prefix cache hit rate is `hits / queries`, here 39,872 / 48,210 = 83%. In PromQL (the Prometheus query language), use rates so you see the current hit rate, not the all-time average:

```text
rate(vllm:prefix_cache_hits_total[1m]) / rate(vllm:prefix_cache_queries_total[1m])
```

### 🧪 Try it yourself: a live metrics watcher

☁️ **Same GPU and server as the previous lab.** Keep this script running in one shell while you run benchmarks in another. It works on both old and new metric names.

```python
# watch_metrics.py: print the key vLLM gauges and counters every second
import time, requests

URL = "http://localhost:8000/metrics"
WANT = ["num_requests_running", "num_requests_waiting", "kv_cache_usage_perc",
        "num_preemptions", "prefix_cache_queries", "prefix_cache_hits"]

def scrape():
    vals = {}
    for line in requests.get(URL, timeout=2).text.splitlines():
        if not line.startswith("vllm:"):
            continue
        name_labels, value = line.rsplit(" ", 1)
        name = name_labels.split("{")[0].removeprefix("vllm:").removesuffix("_total")
        if name in WANT:
            # counters/queues: sum over engines; usage is a fraction, so take the max
            vals[name] = (max(vals.get(name, 0.0), float(value)) if name == "kv_cache_usage_perc"
                          else vals.get(name, 0.0) + float(value))
    return vals

prev = scrape()
print("run  wait  kv%   preempt  hit-rate(last 1s)")
while True:
    time.sleep(1)
    cur = scrape()
    dq = cur.get("prefix_cache_queries", 0) - prev.get("prefix_cache_queries", 0)
    dh = cur.get("prefix_cache_hits", 0) - prev.get("prefix_cache_hits", 0)
    hit = f"{dh/dq:.0%}" if dq > 0 else "  -"
    print(f"{cur.get('num_requests_running',0):3.0f}  {cur.get('num_requests_waiting',0):4.0f}  "
          f"{cur.get('kv_cache_usage_perc',0):4.0%}  {cur.get('num_preemptions',0):7.0f}  {hit}")
    prev = cur
```

Run it with `python watch_metrics.py`. You use it in every lab below.

---

## 11. Labs: turn each knob and see the effect

All labs use the same rented GPU as above. Write every number in your results table (template in **Build it**, at the end of this lesson). Each lab needs only a server restart with one changed flag.

### 🧪 Try it yourself: `--max-num-seqs` and the waiting queue

☁️ **1x L4 or RTX 4090, about 20 minutes.**

1. Start a server with a small sequence limit:

   ```bash
   vllm serve Qwen/Qwen2.5-7B-Instruct --max-model-len 8192 --gpu-memory-utilization 0.90 --max-num-seqs 8
   ```

2. Start `python watch_metrics.py` in a second shell.

3. In a third shell, send 64 concurrent requests:

   ```bash
   vllm bench serve --model Qwen/Qwen2.5-7B-Instruct \
     --dataset-name random --random-input-len 512 --random-output-len 256 \
     --num-prompts 256 --max-concurrency 64 --ignore-eos
   ```

4. Restart the server with `--max-num-seqs 64` and run the same benchmark.

Expected (shape, not exact numbers):

| `--max-num-seqs` | running | waiting | output tokens/s | mean TTFT | mean TPOT |
|---|---|---|---|---|---|
| 8 | 8 | ~56 | low (about 1/4 to 1/3 of the 64 run) | high (seconds, mostly queue time) | low (fast per request) |
| 64 | up to 64 | ~0 | high | low | higher (each step serves more requests) |

**What to notice:**

* With 8 seqs, the GPU writes fast for 8 users while 56 users wait. TTFT is mostly queue time. Check `vllm:request_queue_time_seconds`.
* With 64 seqs, TPOT gets worse but total throughput is much better. Each weight read from HBM serves 64 users instead of 8. This is the throughput vs per-user-speed trade-off from [GPU Basics](gpu-basics.md).
* `kv_cache_usage_perc` rises with 64. With longer outputs it can reach 100%, and then preemptions start.

### 🧪 Try it yourself: `--max-num-batched-tokens` and the ITL spike

☁️ **1x L4 or RTX 4090, about 30 minutes.** This lab shows section 5 with real numbers. Sixteen "chat" streams run while three long prompts (12,000 tokens) arrive. The script records the largest gap between tokens of the chat streams.

```python
# itl_probe.py: do long prompts freeze the other streams?
import asyncio, time, statistics, httpx

BASE = "http://localhost:8000/v1/completions"
MODEL = "Qwen/Qwen2.5-7B-Instruct"

async def stream(client, prompt, max_tokens, gaps=None):
    t0 = time.perf_counter(); first = last = None
    body = {"model": MODEL, "prompt": prompt, "max_tokens": max_tokens,
            "stream": True, "ignore_eos": True, "temperature": 0}
    async with client.stream("POST", BASE, json=body) as r:
        async for line in r.aiter_lines():
            if not line.startswith("data: ") or line.endswith("[DONE]"):
                continue
            now = time.perf_counter()
            if first is None:
                first = now - t0
            elif gaps is not None:
                gaps.append(now - last)
            last = now
    return first

async def main():
    gaps = []
    async with httpx.AsyncClient(timeout=600) as client:
        chats = [asyncio.create_task(stream(client, f"Chat {i}: tell a long story.", 400, gaps))
                 for i in range(16)]
        await asyncio.sleep(3)                       # let the chats reach steady decode
        # each long prompt differs from its first token: a shared prefix would hit
        # the prefix cache and hide the prefill cost we want to measure
        longs = [asyncio.create_task(stream(client, f"Document {i}: " + " hello" * 12000, 16))
                 for i in range(3)]                  # about 12,000 tokens each
        long_ttft = await asyncio.gather(*longs)
        await asyncio.gather(*chats)
    gaps.sort()
    print(f"chat ITL p50 {statistics.median(gaps)*1000:6.1f} ms | "
          f"p99 {gaps[int(len(gaps)*0.99)]*1000:6.1f} ms | max {gaps[-1]*1000:6.1f} ms")
    print("long-prompt TTFT (s):", [round(t, 2) for t in long_ttft])

asyncio.run(main())
```

Run it twice, each time against a fresh server. The long prompts start with different text, so shared prefixes do not hit the prefix cache and hide the prefill cost.

```bash
# run A: small budget, smooth ITL
vllm serve Qwen/Qwen2.5-7B-Instruct --max-model-len 16384 --gpu-memory-utilization 0.90 \
  --max-num-batched-tokens 512
# run B: big budget, a 12k prompt fits in one step
vllm serve Qwen/Qwen2.5-7B-Instruct --max-model-len 16384 --gpu-memory-utilization 0.90 \
  --max-num-batched-tokens 16384
```

Expected (shape on an L4): ITL p50 is similar in both runs (tens of milliseconds). In run B, the max ITL is much larger, in the range of seconds, because one step contains a whole 12,000-token prefill. In run A, the max ITL stays much lower, but the long prompts' TTFT is higher, because they need about 24 steps of 512 tokens each.

**What to notice:**

* p50 hides the problem. Only p99 and max show the freeze. This is why SLOs use high percentiles (see [Latency & Cost Metrics](metrics.md)).
* The budget moves latency between two groups of users: the chat users (ITL) and the long-prompt users (TTFT). There is no free setting.
* Repeat with `--max-num-batched-tokens 2048`. It is usually a good middle point for chat traffic.

### 🧪 Try it yourself: prefix caching, cold vs warm

☁️ **1x L4 or RTX 4090, about 15 minutes.**

```python
# prefix_ttft.py: same 4,000-token prefix, different questions
import time, requests

URL = "http://localhost:8000/v1/completions"
MODEL = "Qwen/Qwen2.5-7B-Instruct"
PREFIX = "You are a support agent for ACME Shop. Policy text follows. " + " policy" * 4000

def ttft(question):
    t0 = time.perf_counter()
    with requests.post(URL, json={"model": MODEL, "prompt": PREFIX + "\nQ: " + question + "\nA:",
                                  "max_tokens": 8, "stream": True}, stream=True) as r:
        for line in r.iter_lines():
            if line.startswith(b"data: ") and not line.endswith(b"[DONE]"):
                return time.perf_counter() - t0

for q in ["Where is my order?", "Can I return shoes?", "Do you ship to Spain?", "What is your phone number?"]:
    print(f"{ttft(q)*1000:7.1f} ms  {q}")
```

Run it against the default server (prefix caching on). Then restart with `--no-enable-prefix-caching` and run it again (current docs also list `--disable-prefix-caching`; use the one `vllm serve --help | grep -i prefix` shows).

Expected on an L4:

```text
caching on:   ~700-1000 ms (cold, first request)   then ~40-80 ms, ~40-80 ms, ~40-80 ms
caching off:  ~700-1000 ms for every request
```

**What to notice:**

* The first request pays the full prefill. Each later request computes only the few new tokens.
* `watch_metrics.py` shows a hit rate near 99% for requests 2-4.
* The saving grows with the prefix. A 7,000-token prefix on an L4 costs about 1.8 s of prefill (section 5). Agents send prefixes this size on every turn. This is the core of [Lab: Agent Workloads](agent-workloads.md).

### 🧪 Try it yourself: force preemption

☁️ **1x L4, RTX 4090, or a free Google Colab T4 (16 GB).** Use the small model, so the lab runs on any GPU. The flag `--num-gpu-blocks-override` sets the number of KV blocks directly. The vLLM docs say it exists for testing preemption.

```bash
# 256 blocks x 16 tokens = only 4,096 tokens of KV cache for everyone
vllm serve Qwen/Qwen2.5-1.5B-Instruct --max-model-len 2048 --max-num-seqs 64 \
  --num-gpu-blocks-override 256 2>&1 | tee preempt.log
# On a T4 add: --dtype half   (T4 has no BF16)
```

In another shell:

```bash
vllm bench serve --model Qwen/Qwen2.5-1.5B-Instruct \
  --dataset-name random --random-input-len 256 --random-output-len 1024 \
  --num-prompts 128 --max-concurrency 64 --ignore-eos
curl -s localhost:8000/metrics | grep num_preemptions_total   # main check
grep -c "Preemptions:" preempt.log                             # stats lines that report preemptions
```

Then restart without `--num-gpu-blocks-override` and run the same benchmark.

Expected: with 256 blocks, `vllm:num_preemptions_total` climbs steadily, many stats lines show a `Preemptions:` field, `kv_cache_usage_perc` stays near 100%, and output throughput is clearly lower. Without the override, there are zero or few preemptions.

**What to notice:**

* Each request needs (256 + 1,024) / 16 = 80 blocks at the end. 256 blocks fit only about 3 full requests. The scheduler admits more, because at admission time each request needs only 16 blocks.
* Preempted requests restart their prefill, so total prompt tokens processed (`vllm:prompt_tokens_total`) is larger than 128 x 256. That is the wasted work.
* Lower `--max-num-seqs` to 4 with the override still on. Preemptions drop, but the queue grows. You trade thrashing for waiting.

### 🧪 Try it yourself: `--kv-cache-dtype fp8`

☁️ **1x L4 or RTX 4090 (both support FP8).** About 10 minutes.

```bash
vllm serve Qwen/Qwen2.5-7B-Instruct --max-model-len 8192 --gpu-memory-utilization 0.90 \
  --kv-cache-dtype fp8 2>&1 | tee serve_fp8.log
grep -E "KV cache size|Maximum concurrency" serve_090.log serve_fp8.log
```

Expected: the `GPU KV cache size` roughly doubles (about 85,000 -> about 170,000 tokens on an L4), and the max concurrency line doubles too. Run the `--max-num-seqs 64` benchmark again: with long outputs you see fewer preemptions and less `kv_cache_usage_perc`.

**What to notice:**

* The weights did not change. Only the notebook format changed, from 2 bytes to 1 byte per value.
* You did not measure quality. Before production, run an eval on a task you care about (see [Quantization](quantization.md) and the rinne-style harness idea there).

---

## 12. Production reality

What changes when vLLM runs real traffic, not a lab:

* **One model per server, many servers behind a router.** vLLM serves one model per process (plus LoRA adapters). Production runs many **replicas** (copies of the server) behind a load balancer or gateway. The router decides where each request goes. Round-robin routing spreads a shared prefix over all replicas and lowers the hit rate on each. Prefix-aware routing (used by llm-d, the SGLang router and NVIDIA Dynamo, among others) sends requests with the same prefix to the same replica. See [The Inference Gateway](gateway.md).
* **Cold start is slow.** Loading 15 GB of weights, profiling memory and capturing CUDA graphs takes from tens of seconds to several minutes. Autoscaling must start replicas before the rush, not during it.
* **Startup memory profile is a snapshot.** If another process on the same GPU grows later, vLLM can run out of memory. Do not share a GPU between engines without explicit `--gpu-memory-utilization` caps.
* **Defaults move.** V1 changed defaults (chunked prefill on, prefix caching on, recompute only), and late 2026 releases changed memory sizing. Pin the vLLM version in your container image. Read the release notes before an upgrade, and rerun your benchmark.
* **Watch four numbers on the dashboard:** `num_requests_waiting` (is there a queue?), `kv_cache_usage_perc` (is memory full?), `num_preemptions` rate (is it thrashing?), and TTFT/ITL p99 (do users feel it?).

---

## How the story ends

You move Kettle Help to vLLM on one L4 with Qwen2.5-7B-Instruct, and you walk the CTO through the result, one problem at a time.

**Problem 1, the empty reserved memory, is gone.** PagedAttention gives out 16-token blocks only when a chat needs them. A 600-token chat now uses 38 blocks, and the waste is 1.3%, not 85%. The paper's numbers say the same at scale: from 60-80% waste down to under 4%.

**Problem 2, the wait for the slowest answer, is gone.** Continuous batching decides the batch at every step. When "What are your opening hours?" is answered, its slot takes the next customer at the next step. On the board in section 3, the same 8 requests finish in 11 steps instead of 14, and real traffic gains more.

**You tune it for Kettle Help.** You pick each knob from a symptom, and you prove it with a number:

```bash
vllm serve Qwen/Qwen2.5-7B-Instruct \
  --max-model-len 8192 \
  --gpu-memory-utilization 0.90 \
  --max-num-batched-tokens 2048 \
  --max-num-seqs 64
```

* `--gpu-memory-utilization 0.90`: the startup log shows about 85,000 tokens of KV cache and about 10.4x concurrency for 8,192-token chats. At 0.70 the server does not start.
* `--max-num-batched-tokens 2048`: a chat workload, so you protect ITL. A long prompt takes a few more steps of TTFT, but the 200 other streams do not freeze.
* `--max-num-seqs 64`: total throughput is much better than with 8, at a small TPOT cost per customer.
* Prefix caching stays on (the V1 default). Every Kettle Help prompt starts with the same support policy, so later requests skip that prefill: about 40-80 ms TTFT instead of about 700-1000 ms on an L4 for a 4,000-token prefix.

**You can read the dashboard.** You watch four numbers: `num_requests_waiting` (is there a queue?), `kv_cache_usage_perc` (is memory full?), the `num_preemptions` rate (is it thrashing?), and TTFT/ITL p99 (do customers feel it?). When a number moves, you know which part of the kitchen to look at.

The next ask is already waiting. Kettle Agent needs tool calls that are always valid JSON, and a customer wants Kettle on laptops with no cloud. That is [Lesson 6](sglang-and-local.md).

---

## 🛠️ Build it

This lesson is half of the Part 2 project. The other half is the agent workload comparison in [Lab: Agent Workloads & Prefix Caching](agent-workloads.md). Record every lab in one table, in your benchmark repo:

```text
results/vllm-knobs.md
| date | GPU | vLLM version | model | flag changed | value | KV cache tokens | max conc. | out tok/s | TTFT p50/p99 (ms) | ITL p50/p99 (ms) | preemptions | prefix hit % |
|------|-----|--------------|-------|--------------|-------|-----------------|-----------|-----------|-------------------|------------------|-------------|--------------|
```

Charts to draw (one claim, one chart):

1. **`gpu-memory-utilization` vs KV cache tokens:** a line, from the startup logs. Shows the linear relation.
2. **`max-num-seqs` vs throughput and TPOT:** two lines on one x-axis. Shows the throughput vs per-user-speed trade-off.
3. **`max-num-batched-tokens` vs chat ITL p99 and long-prompt TTFT:** two lines that cross. Shows that the budget moves latency between two user groups.
4. **Prefix caching on vs off:** TTFT bars for request 1 and requests 2-4.

Suggested repo layout:

```text
inference-bench/
  README.md              # hardware, versions, how to reproduce
  scripts/
    watch_metrics.py
    itl_probe.py
    prefix_ttft.py
    run_knob_sweep.sh    # restarts vllm serve with each flag value, runs vllm bench serve
  results/
    vllm-knobs.md
    raw/                 # --save-result JSON files from vllm bench serve
  charts/
```

---

## ✅ Check yourself

1. Name the two processes in vLLM V1 and the job of each.
<details><summary>Answer</summary>
The API server process receives HTTP requests, applies the chat template, tokenizes, detokenizes and streams tokens back. The EngineCore process runs the busy loop (schedule, execute, update) with the scheduler and the KV cache manager. They are separate so that CPU work on HTTP and tokenization does not block the GPU loop (the Python GIL).
</details>

2. In the PagedAttention analogy, what are the "page", the "page table" and the "process"?
<details><summary>Answer</summary>
The page is a KV cache block (default 16 tokens). The page table is the block table, which maps logical block numbers of a request to physical block IDs in GPU memory. The process is the request.
</details>

3. The paper says older systems wasted 60-80% of KV memory. Where did the waste come from, and why is vLLM under 4%?
<details><summary>Answer</summary>
Older systems reserved a contiguous region of max length per request (reserved but unused slots), plus internal fragmentation and external fragmentation. vLLM gives out blocks only when needed, so the only waste is the unfilled part of the last block of each request, less than 16 tokens.
</details>

4. The token budget is 4,096. There are 100 requests in decode, and a 10,000-token prompt arrives. How many steps until the long prompt gets its first token? (Assume no other new requests.)
<details><summary>Answer</summary>
Each step gives 100 tokens to decodes and 3,996 to the prompt. 10,000 / 3,996 = 2.5, so 3 steps (3,996 + 3,996 + 2,008). The first output token comes from the third step.
</details>

5. Why does chunked prefill protect ITL, and what does it cost?
<details><summary>Answer</summary>
Without chunking, a long prompt's whole prefill runs in one step, so every decoding request waits for that long step (an ITL spike). With chunking, each step contains at most the token budget, so decodes get a token every step. The cost is a higher TTFT for long prompts (more steps) and a little overhead per step.
</details>

6. Two prompts share the first 1,000 tokens. How many tokens can hit the vLLM prefix cache, and why not all 1,000?
<details><summary>Answer</summary>
992 tokens (62 full blocks of 16). Only full blocks get a hash and can be cached. The last 8 shared tokens sit in a partial block and are computed again.
</details>

7. Why does a timestamp at the start of a system prompt destroy the prefix cache hit rate?
<details><summary>Answer</summary>
Block hashes are chained: each block's hash includes the hash of the block before it. A changed token in block 0 changes the hash of block 0 and of every later block, so no block matches.
</details>

8. `vllm:num_preemptions` climbs fast and throughput falls. Give three fixes.
<details><summary>Answer</summary>
Give the KV cache more memory (higher or unset `--gpu-memory-utilization`, `--kv-cache-dtype fp8`, shorter `--max-model-len`); lower `--max-num-seqs` or `--max-num-batched-tokens`; add GPUs with tensor or pipeline parallelism, or add replicas. Admission control in front of the engine also helps.
</details>

---

## 🎯 Interview angle

**What they probe:**

* "Walk me through what happens when a request hits vLLM." They want the parts (API server, EngineCore, scheduler, KV cache manager, workers) and the per-step loop.
* "Explain PagedAttention." They want the OS analogy, the block table, and the waste numbers (60-80% before, under 4% after), and that the gain is **more requests per batch**, which means more throughput.
* "Continuous batching vs static batching?" Draw the timeline. Mention Orca and iteration-level scheduling.
* "How would you tune vLLM for a voice agent vs an offline batch job?" They want a knob and a trade-off: token budget and `max-num-seqs` for latency, larger budget and FP8 KV for throughput.
* "Our ITL p99 spikes every few seconds. Why?" Long prefills in the same step: check the token budget and chunked prefill, and look at the prompt length distribution.
* "Prefix cache hit rate dropped from 80% to 10% after a release. What do you check?" A changed prompt template (timestamp or ID at the start, reordered tools), a new routing policy, or more memory pressure (evictions).

**Strong answer shape:** name the mechanism, give one number, give the trade-off, say how you would measure it. Example: "Chunked prefill caps each step at `max_num_batched_tokens`, for example 2,048 tokens, with decodes first. That keeps ITL p99 flat when a 10k-token prompt arrives, at the cost of a few more steps of TTFT for that prompt. I would prove it with `vllm:inter_token_latency_seconds` p99 before and after, under a mixed workload."

---

## 📚 Go deeper

* Kwon et al., *Efficient Memory Management for Large Language Model Serving with PagedAttention*, SOSP 2023. arXiv: [2309.06180](https://arxiv.org/abs/2309.06180). Read sections 3-4 and the memory waste figure.
* Yu et al., *Orca: A Distributed Serving System for Transformer-Based Generative Models*, OSDI 2022. The origin of iteration-level scheduling and selective batching.
* Agrawal et al., *Taming Throughput-Latency Tradeoff in LLM Inference with Sarathi-Serve*, OSDI 2024. arXiv: [2403.02310](https://arxiv.org/abs/2403.02310). Chunked prefill and stall-free scheduling.
* vLLM blog, *vLLM V1: A Major Upgrade to vLLM's Core Architecture* (January 2025). Why V1 was rewritten.
* Aleksa Gordić, *Inside vLLM: Anatomy of a High-Throughput LLM Inference System* (2025). A long, code-level tour of the V1 engine.
* vLLM docs: [Optimization and Tuning](https://docs.vllm.ai/en/latest/configuration/optimization.html) (preemption, chunked prefill, memory), [Production Metrics](https://docs.vllm.ai/en/latest/usage/metrics.html), [Engine Arguments](https://docs.vllm.ai/en/latest/configuration/engine_args.html), and the Automatic Prefix Caching design doc.
* Next: [SGLang, llama.cpp & Local](sglang-and-local.md) for a different cache design, and [Lab: Agent Workloads & Prefix Caching](agent-workloads.md) to put both engines under agent traffic.
