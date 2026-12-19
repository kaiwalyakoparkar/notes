# Inference Engineering

> **Back to:** [Generating Text](generation.md) showed one token per full pass and the KV cache. [Model Weights](model-weights.md) showed weights × bytes = memory. Inference engineering is making that loop **fast and cheap for many users at once**.

## Training vs inference

| | Training | Inference |
|---|---|---|
| What | Learning the weights | Using the weights to answer |
| When | Once (a big one-time spike) | Always on, every request |
| Who | ML research teams | Every product that uses the model |
| Cost | Huge, but one-off | Small per request × millions of requests |

For a popular model, the **inference bill quickly outgrows the training bill**, because it never stops. That's why making inference efficient is its own discipline.

**The kitchen version** (no maths): training is **culinary school** (once). Inference is **cooking every order** that comes in, all day, every day.

## API or your own GPUs?

* **Closed API** (OpenAI, Anthropic, …): the provider owns the weights, the GPUs and the serving stack. You pay **per token**. Zero setup, scales instantly.
* **Open models** can give you the **weights** (sometimes also training data, recipe, eval suite). You can run them on your own server, at the edge, or in a private cloud, which is good for **data control** and **cost at scale**.

The trade-off: an API is pure **usage cost**; self-hosting is mostly **fixed cost** (GPUs whether busy or idle). At low volume the API wins; past a crossover (rule of thumb from the course: millions of tokens per day), owning the GPUs gets cheaper.

## The three layers

![Inference = three problems](../assets/boards/ai/ai-inference-layers.png)

Inference engineering is **three different problems, not one**:

| Layer | Question | Examples | What breaks if you skip it |
|---|---|---|---|
| **L1 Runtime** | How do I make **one GPU** fast? | batching, KV cache, quantization, speculative decoding | Each GPU serves a handful of users and costs a fortune |
| **L2 Infrastructure** | How do I run **many copies** under real traffic? | autoscaling, routing to the shortest queue, multi-GPU, regions | A traffic rush builds queues and everything times out |
| **L3 Tooling** | How do I run it **safely over time**? | monitoring, cost tracking, evals before deploy, canary + rollback, gateways | A bad new version ships and nobody notices until users complain |

Kitchen version: **L1** = one chef cooking fast, **L2** = opening more kitchens when the dinner rush hits and sending each order to the shortest line, **L3** = the manager tasting the food, watching costs, and pulling a bad new recipe off the menu.

## Prefill vs decode: reading vs writing

![Prefill vs decode](../assets/boards/ai/ai-prefill-decode.png)

Every request has two phases:

* **Prefill (reading):** the model reads the **whole prompt in one parallel pass**. Fast (hundreds or thousands of tokens/second). Determines **time to first token**: a long prompt = longer wait before anything appears.
* **Decode (writing):** the model writes **one token per full pass**, in a loop. Slow (tens of tokens/second). Determines **writing speed**, and prompt length barely affects it.

You can see this on your own machine; see [Hands-on: Local LLM Lab](hands-on-local.md#reading-ollamas-timing-report).

### Why decode is slow: memory, not maths

To write **each** token, the GPU has to read **every weight** from memory. The GPU's cores are extremely fast; fetching the weights from VRAM is the bottleneck. It's like a chef who is super quick but has to walk to the pantry for *every single ingredient* of *every* dish.

So the speed limit is **memory bandwidth** (GB/s), not raw compute:

```
rough max tokens/s for one user ≈ memory bandwidth ÷ model size in memory
e.g. ~1,000 GB/s GPU ÷ 14 GB (7B at 16-bit) ≈ 70 tokens/s ceiling
```

| GPU | VRAM | Bandwidth (approx.) | Typical job |
|---|---|---|---|
| RTX 4090 | 24 GB | ~1 TB/s | hobby / small models |
| A100 | 40–80 GB | ~1.5–2 TB/s | the workhorse |
| H100 | 80 GB | ~3.3 TB/s | big models, high traffic |

## Will it fit? Weights + KV cache

![Will it fit in VRAM](../assets/boards/ai/ai-vram.png)

GPU memory has to hold:

1. **The weights:** parameters × bytes per weight (7B at 16-bit = 14 GB).
2. **The KV cache:** the saved keys/values for every token of every active conversation. It **grows with (number of users × context length)**. Long contexts and many users can need more memory than the weights themselves.

That's why "long context is expensive": every extra token of context sits in VRAM for the whole conversation.

## L1 runtime techniques

### Batching

One pass through the weights can compute the next token for **many users at once**: the expensive part (fetching every weight from memory) is shared.

* Total GPU throughput goes **way up**.
* Each individual user waits **slightly longer** per token.
* **Continuous batching** (vLLM and others): new requests join the batch the moment a slot frees up, instead of waiting for the whole batch to finish.

![One model, many users](../assets/boards/ai/ai-batching-kv.png)

> 🙋 **My question:** *"`OLLAMA_NUM_PARALLEL`: does that mean user queries per batch?"*
>
> Close. It's the **maximum number of requests one loaded model works on at the same time**. With `=1`, requests are handled one at a time and the rest queue. With `=4`, up to 4 are batched, so one pass writes the next token for all 4. A 5th waits for a free slot. It's a *maximum*, not a fixed batch: if only 2 users are active, the batch is 2.
>
> The cost: each slot gets its own **KV cache**, so 4 slots use more memory than 1.

> 🙋 **My question:** *"But it's still 1 copy of the model, right?"*
>
> Yes. **One copy of the weights**, shared by every request. Each slot only adds its own small **notebook** (KV cache) for that user's conversation. Going from 1 to 4 slots doesn't load 4 models; it adds 3 notebooks. That's exactly why batching is so cheap: the weights are read once per step and serve everyone in the batch.

### Quantization

Store each weight in **fewer bits**: 16-bit → 8-bit → 4-bit.

* **Smaller:** a 7B model goes from 14 GB to ~4 GB, so it fits smaller GPUs (or a laptop).
* **Faster:** less to read from memory per token, and memory is the bottleneck.
* **Cost:** a small loss in quality from rounding. Each weight is stored as a small integer plus a **scale** (S) and **zero-point** (Z) that map it back to roughly the original value. The difference is the *rounding error*.
* Picture a photo saved at lower quality: smaller file, slightly less detail.

### Speculative decoding

A small, fast **draft model** guesses the next few tokens; the big model **checks all of them in one pass** (checking is like prefill: parallel and fast). Every correct guess is kept, and at the first wrong guess the big model's own token is used instead.

* When the draft is usually right (predictable text, code), you get several tokens per big-model pass → big speed-up.
* When it's usually wrong, the checking is wasted work → it can be *slower*.
* Kitchen version: a junior chef preps the next few steps; the head chef approves them in one glance instead of doing each one.

### Caching (prefix caching)

Many requests start with the **same long prefix**: the same system prompt, the same tool definitions, the same document. The server can keep the KV cache for that shared prefix and **skip re-reading it**.

* Put the **stable parts first** (system prompt, tools, documents) and the changing part (the user's question) last.
* ⚠️ Anything unique at the **start** (like a timestamp or request ID) breaks the reuse for everything after it.
* **Cache-aware routing:** at L2, send requests with the same prefix to the same server copy instead of round-robin, so the cache actually gets hit.

## L2: when one GPU isn't enough

* **Model parallelism:** a model too big for one GPU is **sliced across several**: either each layer is split across GPUs (*tensor parallel*), or different layers live on different GPUs (*pipeline parallel*). The GPUs must constantly message each other, so fast links between them matter.
* **Disaggregation:** prefill (compute-heavy) and decode (memory-heavy) have different needs, so big deployments run them on **separate GPU pools**. Worth it for long prompts and high traffic; overkill for small setups.
* **Autoscaling + routing:** start more copies when queues grow, shut them down when traffic calms, and route each request to the copy with the shortest queue (or the warmest cache).

## The serving framework

You don't write all this yourself. A **serving framework** loads the model and handles batching, KV cache memory, quantized kernels and an OpenAI-compatible HTTP API:

* **vLLM:** the popular default (continuous batching, PagedAttention for KV cache memory). Launch: `vllm serve <model>`.
* **SGLang:** strong at prefix caching and structured output.
* **TensorRT-LLM:** NVIDIA's highly optimised option.
* **Ollama / llama.cpp:** easy local running on laptops and Macs.

## Name the bottleneck, then pick the fix

| Symptom | Likely bottleneck | Fix |
|---|---|---|
| Long wait before the first word | Prefill (long prompts) | Prefix caching, shorter prompts, disaggregation |
| Words come out slowly | Decode (memory bandwidth) | Quantization, speculative decoding, faster GPU |
| Doesn't fit in VRAM | Weights + KV cache | Quantization, model parallelism, fewer slots / shorter context |
| GPU cost too high per user | Low utilisation | Batching, caching |
| Falls over at peak traffic | Infrastructure | Autoscaling, smarter routing |
| Model too big for one GPU | Memory | Tensor / pipeline parallelism |
