# Lesson 2: KV Cache Math

**Part 1: How inference works** · about 3 hours (2 h reading and arithmetic, 1 h labs) · [previous lesson](metrics.md) · [next lesson](gpu-basics.md)

> **Before this lesson:** [Self-Attention](../ai-engineering/attention.md) explained Query, Key and Value. [Generating Text](../ai-engineering/generation.md) introduced the KV cache as the model's "notebook". [Latency & Cost Metrics](metrics.md) showed that batch size sets the cost per token. This lesson shows that the **KV cache sets the batch size**.

---

## The story

Remember launch day in [Lesson 1](metrics.md)? Kettle survived it, and the team now measures TTFT, TPOT and cost. Then sales brings good news. A big customer wants Kettle Agent to read their **whole repo** in one conversation. Sales promised them **128k tokens of context** (about 131,000 tokens) for every user.

You test it on one H100 GPU (80 GB of memory) with Llama-3.1-8B. The model weights use only 16 GB of the 80 GB. Three test users open their repos, and everything is fine. The fourth user's request waits. The server says that its memory is full.

How can 80 GB be full when the model uses only 16 GB? The answer is the guests' **notebooks**: the KV cache. In this lesson, you learn to calculate its size for any model. At the end, you can tell sales exactly how many users fit at each context length, and why some models are much cheaper to serve than others.

![Sales promised 128k tokens of context. Only 3 users fit.](../assets/boards/inference/inf-kv-cache-shelf-story.png)

---

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| **Layer** | One of the many identical blocks that a model stacks; each one reads and refines the tokens | One station on the kitchen line |
| **Query (Q)** | The newest token's question: "what am I looking for?" | The chef asks "what did this guest order before?" |
| **Key (K)** | Each token's label: "what do I contain?" | The heading on a notebook line |
| **Value (V)** | What a token gives when it is picked | The text on that notebook line |
| **KV cache** | The K and V of every earlier token, kept in GPU memory | Each guest's notebook |
| **Attention head** | One of several parallel "readers" in a layer; each looks for different things | Several cooks who read the same notebook for different details |
| **head_dim** | The length of one K or V vector (how many numbers) | How wide one notebook line is |
| **MHA / MQA / GQA** | Every head has its own K and V / all heads share one / groups of heads share one | Each cook has a notebook / all cooks share one / each team shares one |
| **MLA** | DeepSeek's method: store one small compressed vector per token instead of K and V | A short-hand summary instead of full notes |
| **BF16 / FP8** | Number formats: 2 bytes per value / 1 byte per value | Normal handwriting / smaller handwriting |
| **Context length** | All tokens of one conversation so far: prompt plus answer | How many pages the notebook has |
| **VRAM / HBM** | The GPU's own memory | The pantry shelf |
| **KV pool** | The part of GPU memory that the engine keeps for KV caches | The part of the shelf kept for notebooks |
| **Preemption** | The engine pauses a running request to free memory, and recomputes it later | A guest gives up their seat and comes back later |
| **Sliding window** | Each token looks back only at the last W tokens | The notebook keeps only the last W pages |

---

## What you will be able to do

* Explain what K and V are, why the server keeps them, and what happens without them.
* Calculate the KV cache size of any model from its `config.json`, by hand and with a script.
* Compare MHA, MQA, GQA and MLA, and give the saving factor for real models (Llama 2 70B, Llama 3, DeepSeek-V3).
* Say how many users at a given context length fit on a given GPU after the weights.
* Explain why long context is expensive, and what sliding-window attention changes.

---

## Why this matters

Here is a real question from capacity planning: *"We serve Llama-3.1-8B on one H100. How many users can we serve at the same time?"*

The weights are 16 GB. The GPU has 80 GB. A naive answer is "the rest is free, so many". The real answer is: **it depends on how long each conversation is**. At 4,000 tokens per user, about 100 users fit. At 128,000 tokens per user, about 3 fit. The difference is the KV cache.

Every serving engine feature you meet in later lessons (vLLM's PagedAttention, SGLang's RadixAttention, prefix caching, FP8 KV cache, disaggregation) is a way to store, share or move the KV cache. If you can do the arithmetic in this lesson, you understand why those features exist.

**Picture it: the kitchen.** The weights are the recipe book. One copy serves all guests. The KV cache is **each guest's notebook**: the chef writes down every detail of that guest's order so far, so the chef does not ask again. The recipe book has a fixed size. The notebooks grow with every course, and every new guest brings a new one. The pantry shelf (VRAM) fills with notebooks long before it fills with recipe books.

---

## What K and V are, and why we keep them

**Picture it.** A guest orders course after course. Before each new course, the chef must know everything the guest said so far. The chef can ask the guest to repeat the whole order every time. Or the chef can keep a notebook and add one line per course. The notebook is faster, but it takes space on the shelf.

**How it works.** In [self-attention](../ai-engineering/attention.md), each token makes three vectors in every layer:

* **Query (Q):** "what am I looking for?"
* **Key (K):** "what do I contain?" (other tokens compare their query with this)
* **Value (V):** "what do I give if you pick me?"

To make the next token, the newest token's query compares itself with the **keys of all earlier tokens**, then takes a weighted mix of their **values**. The earlier tokens' K and V do not change when a new token arrives, because of the [causal mask](../ai-engineering/attention.md#no-looking-ahead-the-causal-mask): a token never looks at tokens after it.

So the server has two choices for every decode step:

1. **Recompute** K and V for all earlier tokens, in every layer, for every new token. The work for token number `n` grows with `n`, and the total work for an answer grows with `n²`.
2. **Keep** K and V from earlier steps in GPU memory, and compute K and V only for the one new token. This is the **KV cache**.

Every serving engine picks option 2. It trades memory for compute. The price is the memory, and this lesson is about that price.

![Recompute every step, or keep a notebook?](../assets/boards/inference/inf-kv-cache-notebook.png)

> 🙋 **Question:** *"Why cache K and V, but not Q?"*
>
> The query of an old token is never used again. Only the **newest** token asks a question in each decode step. The old tokens only answer, with their K and V. So the cache holds K and V for every token, and Q only exists for one step.

> 🙋 **Question:** *"Is the KV cache the same thing as the prompt caching that Anthropic and OpenAI sell?"*
>
> It is the same data, kept for longer. During one request, the server always keeps the KV cache in GPU memory. **Prompt caching** (Anthropic's `cache_control`, OpenAI's automatic caching) keeps the KV cache of a prompt prefix **after** the request ends, for minutes to an hour, so the next request with the same prefix skips its prefill. You pay a lower price for cache hits because the provider skips that work. The provider charges for cache writes because the stored KV cache uses memory. On your own server, vLLM's prefix caching does the same thing. See [Lab: Agent Workloads & Prefix Caching](agent-workloads.md).

---

## The formula

**Picture it.** One notebook line holds one token. Its size depends on how many stations (layers) write in it, how many cooks per station keep notes (KV heads), how wide each note is (head_dim), and how small the handwriting is (bytes per value). Multiply those, and you get the size of one line. Multiply by the number of lines (tokens) and notebooks (users), and you get the shelf space.

![KV cache bytes, one factor at a time](../assets/boards/inference/inf-kv-cache-formula.png)

**How it works.**

```
KV cache bytes = 2 × layers × kv_heads × head_dim × bytes_per_value × tokens (× users)
```

Each factor, and where it comes from:

| Factor | Meaning | Where to find it in `config.json` |
|---|---|---|
| `2` | one K vector and one V vector | — |
| `layers` | every transformer layer has its own attention, so its own K and V | `num_hidden_layers` |
| `kv_heads` | number of K/V heads per layer (can be fewer than query heads, see GQA) | `num_key_value_heads` (missing = same as `num_attention_heads`) |
| `head_dim` | length of each K or V vector | `head_dim`, or `hidden_size ÷ num_attention_heads` |
| `bytes_per_value` | 2 for FP16/BF16, 1 for FP8 | your serving choice (`--kv-cache-dtype`) |
| `tokens` | prompt tokens + tokens generated so far | grows during the request |
| `users` | requests in the batch | grows with traffic |

The first five factors are fixed for a model and a data type. `config.json` is the small settings file that every model on Hugging Face (the main website for open models) ships with its weights. Multiply them once to get the **bytes per token**. Then everything else is "bytes per token × tokens in memory".

### The numbers: Llama-3.1-8B

From the model's `config.json`: `num_hidden_layers` = 32, `num_attention_heads` = 32, `num_key_value_heads` = 8, `head_dim` = 128.

```
bytes per token = 2 × 32 × 8 × 128 × 2 bytes
                = 2 × 32        = 64
                  64 × 8        = 512
                  512 × 128     = 65,536 values
                  65,536 × 2 B  = 131,072 bytes = 128 KiB per token (BF16)
```

Now multiply by the context length:

```
4k context    (4,096 tokens):    4,096 × 128 KiB =   512 MiB
32k context   (32,768 tokens):  32,768 × 128 KiB =     4 GiB
128k context (131,072 tokens): 131,072 × 128 KiB =    16 GiB
```

**At 128k tokens, one user's KV cache is as big as the model weights (16 GB).** Two such users need more memory than the model.

> 🙋 **Question:** *"KiB, MiB, GiB vs KB, MB, GB, does it matter?"*
>
> A little. 1 KiB = 1,024 bytes; 1 KB = 1,000 bytes. 1 GiB is ~7% bigger than 1 GB. GPU vendors sell memory in GB-like units (an "80 GB" H100 has ~79.6 GiB usable from the driver's view). The formula gives exact bytes. In this lesson, KV cache sizes use KiB/MiB/GiB (powers of 2), and GPU memory budgets use GB. For capacity planning, a 7% difference is smaller than the other uncertainties, but do not mix units inside one calculation.

### The three models every inference engineer should know by heart

All numbers checked against each model's `config.json` on Hugging Face. BF16 = 2 bytes per value, FP8 = 1 byte.

![Notebook size per token for real models](../assets/boards/inference/inf-kv-cache-per-model.png)

| Model | layers | query heads | KV heads | head_dim | KiB per token (BF16) |
|---|---|---|---|---|---|
| Llama-3.1-8B | 32 | 32 | 8 | 128 | **128** |
| Llama-3.1-70B | 80 | 64 | 8 | 128 | **320** |
| Qwen2.5-7B | 28 | 28 | 4 | 128 | **56** |

KV cache **per user** at each context length:

| Model | 4k BF16 | 4k FP8 | 32k BF16 | 32k FP8 | 128k BF16 | 128k FP8 |
|---|---|---|---|---|---|---|
| Llama-3.1-8B | 512 MiB | 256 MiB | 4 GiB | 2 GiB | 16 GiB | 8 GiB |
| Llama-3.1-70B | 1.25 GiB | 640 MiB | 10 GiB | 5 GiB | 40 GiB | 20 GiB |
| Qwen2.5-7B | 224 MiB | 112 MiB | 1.75 GiB | 896 MiB | 7 GiB | 3.5 GiB |

Notes:

* Qwen2.5-7B's config says `max_position_embeddings: 32768`. Its model card describes 128k context with YaRN rope scaling (a method that stretches the model's position signal to longer texts). The 128k column shows what that costs if you enable it.
* **Qwen2.5-7B has less than half the KV cache per token of Llama-3.1-8B**, although the models are about the same size. The reason is 4 KV heads and 28 layers, instead of 8 KV heads and 32 layers. For a long-context product, this matters more than the 0.5B difference in parameters.
* Surprise example: **Qwen3-1.7B** (28 layers, 8 KV heads, head_dim 128) needs **112 KiB per token**, about twice Qwen2.5-7B, a model four times larger. Small models are not always small in KV cache. Always read the config.

### 🧪 Try it yourself: do it by hand first

**🧮 Pen and paper**, 10 minutes.

1. Open `https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct/blob/main/config.json` in a browser.
2. Find `num_hidden_layers`, `num_attention_heads`, `num_key_value_heads` and `hidden_size`. There is no `head_dim`, so compute `hidden_size ÷ num_attention_heads`.
3. Compute KiB per token in BF16, then MiB for an 8k context.

<details><summary>Answer</summary>

28 layers, 12 query heads, 2 KV heads, hidden_size 1536, so head_dim = 1536 ÷ 12 = 128.
Bytes per token = 2 × 28 × 2 × 128 × 2 = 28,672 bytes = 28 KiB.
8k context = 8,192 × 28 KiB = 224 MiB.

</details>

**What to notice:** you needed only four numbers from one JSON file. You can now estimate the memory of any open model before you download 15 GB of weights.

---

## MHA vs MQA vs GQA vs MLA

**Picture it.** A station has 32 cooks. In the old design, every cook keeps a private notebook: 32 notebooks per guest. A newer design gives one notebook to each team of 4 cooks: 8 notebooks per guest, 4× less shelf space. The extreme design gives one notebook to all 32 cooks. DeepSeek's design keeps one short-hand summary that every cook can expand when they need it.

![Fewer K/V heads, smaller notebook](../assets/boards/inference/inf-kv-cache-variants.png)

**How it works.** The `kv_heads` factor is a model design choice. It is the biggest lever on KV cache size, and the model designers pull it **for inference cost**, not for quality.

### MHA: multi-head attention (the original)

In the original Transformer, every query head has its own K head and V head. `kv_heads = num_attention_heads`.

Llama 2 7B: 32 layers, 32 heads, 32 KV heads, head_dim 128.

```
2 × 32 × 32 × 128 × 2 B = 524,288 bytes = 512 KiB per token
4k context = 2 GiB per user
```

On an 80 GB A100 with ~55 GB free for KV cache, that is ~26 users at 4k context. The same GPU with Llama-3.1-8B (GQA) fits ~102 users at 4k. Almost the same model size, **4× the users**.

### MQA: multi-query attention

All query heads share **one** K head and one V head. `kv_heads = 1`. Noam Shazeer proposed it in 2019 ("Fast Transformer Decoding: One Write-Head is All You Need"). Google's PaLM used it.

* Saving: `num_attention_heads ×`. For a model with 32 query heads, the KV cache is 32× smaller.
* Cost: some quality loss, and less flexible tensor parallelism (splitting one model over several GPUs; one KV head cannot be split across 8 GPUs, so each GPU keeps a copy).

**In real products: Character.ai.** In its 2024 engineering post "Optimizing AI Inference at Character.AI", the company described three tricks that together cut its KV cache by more than 20×:

* **MQA** in all layers: they say ~8× smaller than the GQA common in open models.
* **Local attention** in most layers, with global attention in only 1 of every 6 layers.
* **Cross-layer KV sharing** between neighbouring layers: a further 2-3×.

They also keep the KV cache of chat history in host memory between turns, so the next message does not need a full prefill. Their product is long, chatty conversations with millions of users, so the KV cache was their main cost.

### GQA: grouped-query attention (the modern default)

GQA is the middle point. Query heads are split into groups, and each group shares one K/V head. Ainslie et al. proposed it in 2023 ("GQA: Training Generalized Multi-Query Transformer Models from Multi-Head Checkpoints"). **Llama 2 70B** was one of the first big open models to use it. All Llama 3 models, Qwen2.5, Qwen3 and Mistral use it.

* Llama-3.1-8B: 32 query heads, 8 KV heads. Groups of 4. Saving 4× vs MHA.
* Llama-3.1-70B (and Llama 2 70B): 64 query heads, 8 KV heads. Groups of 8. Saving 8× vs MHA.
* Qwen2.5-7B: 28 query heads, 4 KV heads. Groups of 7. Saving 7×.

Worked example, Llama 70B with and without GQA:

```
MHA (64 KV heads): 2 × 80 × 64 × 128 × 2 B = 2,621,440 B = 2.5 MiB per token
GQA  (8 KV heads): 2 × 80 ×  8 × 128 × 2 B =   327,680 B = 320 KiB per token
ratio = 8×
32k context: MHA 80 GiB per user (does not fit next to the weights on any single GPU)
             GQA 10 GiB per user
```

Without GQA, a 70B model with 32k context would need a full GPU of memory **per user**. With GQA, the same deployment serves many users. This is why almost every new open model uses GQA.

> 🙋 **Question:** *"Why 8 KV heads so often? Why not 1?"*
>
> Two reasons. Quality: the GQA paper showed that a few KV heads keep quality close to MHA, and MQA loses more. Tensor parallelism: big models run on 8 GPUs (one node). With 8 KV heads, each GPU holds exactly one KV head and no GPU stores a duplicate. With 1 KV head, every GPU must keep a full copy, and the memory saving disappears across the node.

### MLA: multi-head latent attention (DeepSeek-V2 and V3)

DeepSeek took a different path. Instead of fewer heads, **MLA stores one small compressed vector (a "latent") per token per layer**, and rebuilds the full K and V for all heads from it with a learned matrix during attention. DeepSeek-V2 introduced it in 2024; DeepSeek-V3 and R1 use it.

From DeepSeek-V3's `config.json`: 61 layers, 128 attention heads, `kv_lora_rank` = 512 (the latent size), `qk_rope_head_dim` = 64 (a small extra key part for position, stored next to the latent). There is no factor 2, because one latent replaces both K and V.

```
MLA cache per token = 61 layers × (512 + 64) values × 2 B = 70,272 B ≈ 69 KiB

Same model with plain MHA (128 heads, K = 192 dims incl. rope, V = 128 dims):
                    = 61 × 128 × (192 + 128) × 2 B = 4,997,120 B ≈ 4.8 MiB
ratio ≈ 71×
```

So **DeepSeek-V3, a 671B-parameter model, has about the same KV cache per token as Qwen2.5-7B (56 KiB) and less than Llama-3.1-8B (128 KiB)**. The DeepSeek-V2 paper reports a 93.3% smaller KV cache than its earlier dense DeepSeek 67B model. MLA costs a bit more compute per step (the up-projection), but decode is memory-bound (limited by memory speed, not maths; see [Lesson 3](gpu-basics.md)), so extra compute is cheap and memory is expensive. That trade is the whole idea.

In serving engines, the up-projection matrices are folded ("absorbed") into the query and output projections. Decode attention then reads only the 576-value latent per token, and all 128 heads share that one read. This gives MLA decode a high arithmetic intensity (much maths for each byte read, see [Lesson 3](gpu-basics.md#arithmetic-intensity)).

| Method | KV stored per token per layer | Saving vs MHA | Real models |
|---|---|---|---|
| MHA | `2 × heads × head_dim` | 1× | Llama 2 7B/13B, GPT-2, GPT-3 |
| GQA | `2 × kv_heads × head_dim` | `heads ÷ kv_heads` (4-8× typical) | Llama 2 70B, Llama 3.x, Qwen2.5/3, Mistral |
| MQA | `2 × 1 × head_dim` | `heads×` | PaLM, Falcon-7B, Character.ai's models |
| MLA | `kv_lora_rank + rope_dim` (one latent) | ~50-70× vs the same model with MHA | DeepSeek-V2, V3, R1, Kimi K2 |

---

## How many users fit on one GPU

**Picture it.** Put the recipe book on the shelf first. Keep a little space for the chef's tools. Everything that is left is notebook space. Divide that space by the size of one notebook, and you know how many guests you can seat.

![One H100 (80 GB) serving Llama-3.1-8B](../assets/boards/inference/inf-kv-cache-budget.png)

**How it works.** A serving engine splits GPU memory into four parts:

```
GPU memory × utilisation limit = weights + activations/overhead + KV cache pool (+ spare)
```

* **Utilisation limit:** vLLM uses `--gpu-memory-utilization` (default 0.9). It leaves 10% for other processes and safety.
* **Weights:** parameters × bytes (8B × 2 bytes = 16 GB in BF16; see [Model Weights](../ai-engineering/model-weights.md)).
* **Activations and overhead:** temporary tensors (arrays of numbers) for one forward pass, CUDA graphs (pre-recorded GPU work, see [Lesson 10](kernels.md)), the CUDA context (NVIDIA's software state on the GPU). Approx 1-5 GB for small and medium models; vLLM measures it at startup with a test pass.
* **KV cache pool:** everything that is left. The engine cuts it into fixed blocks and gives blocks to requests as they grow.

### Worked example 1: Llama-3.1-8B on one H100 80 GB

```
budget      = 80 GB × 0.9                = 72 GB
KV pool     = 72 − 16 (weights) − 3 (overhead) = 53 GB
tokens      = 53e9 B ÷ 131,072 B per token     ≈ 404,000 tokens
users @ 4k  = 404,000 ÷ 4,096   ≈ 98
users @ 32k = 404,000 ÷ 32,768  ≈ 12
users @128k = 404,000 ÷ 131,072 ≈ 3
```

With FP8 KV cache (`--kv-cache-dtype fp8`), every number doubles: ~808,000 tokens, ~197 users at 4k.

### Worked example 2: Qwen2.5-7B on one L4 24 GB (the GPU you may rent for the labs)

```
budget   = 24 × 0.9 = 21.6 GB
weights  = 7.6B params × 2 B ≈ 15.2 GB
KV pool  = 21.6 − 15.2 − 1.5 ≈ 4.9 GB
tokens   = 4.9e9 ÷ 57,344 ≈ 85,000 tokens → ~20 users at 4k, ~2 at 32k
```

The same L4 with Qwen2.5-1.5B (3.1 GB of weights, 28 KiB per token) has ~17 GB of KV pool, ~593,000 tokens, ~144 users at 4k. **That is why the first benchmark uses a small model on a small GPU: you can push concurrency to 64 and still fit.**

### Worked example 3: Llama-3.1-70B, where it does not fit

```
weights BF16 = 70.6B × 2 B ≈ 141 GB
2 × H100 (160 GB) × 0.9 = 144 GB  → 3 GB left → almost no KV cache → useless
4 × H100 (320 GB) × 0.9 = 288 GB  → 288 − 141 − 12 ≈ 135 GB → ~411,000 tokens → ~100 users at 4k
1 × H200 (141 GB), FP8 weights ≈ 71 GB → 141 × 0.9 − 71 − 4 ≈ 52 GB → ~160,000 tokens (BF16 KV)
                                        → ~38 users at 4k; ~77 with FP8 KV
```

Lesson: **"it fits" means "the weights fit AND enough KV cache fits for your traffic"**. A 70B model that loads on 2 × H100 but has room for only a few thousand tokens of KV cache cannot serve real users.

> 🙋 **Question:** *"In real traffic, users have different lengths. Do I plan for the maximum?"*
>
> No, plan for the **sum**. vLLM's PagedAttention gives memory in small blocks (16 tokens per block by default) as each request grows. It does not reserve `max_model_len` per user. So the real limit is "total tokens in flight ≤ KV pool tokens". If your average request has 1,500 tokens in memory (prompt + output so far), the H100 example fits ~270 requests, even with `--max-model-len 32768`. When the pool is full, the engine stops admitting new requests or **preempts** (pauses and later recomputes) running ones. You see this in [vLLM Deep Dive](vllm.md).

### 🧪 Try it yourself: a KV calculator that reads any config.json

**🧮 Python** (any machine; needs `requests`). This is a reusable tool for your repo.

```bash
pip install requests
```

```python
# kv_calc.py: KV cache size from a Hugging Face config.json
# Usage:
#   python kv_calc.py Qwen/Qwen2.5-7B-Instruct                 # downloads config.json from the Hub
#   python kv_calc.py ./config.json --gpu-gb 80 --weights-gb 16  # local file, plus "how many users fit"
# Gated models (meta-llama/*) need a token: export HF_TOKEN=hf_...  or use a mirror such as unsloth/...
import argparse, json, os, sys

import requests

GiB = 1024**3


def load_config(src):
    if os.path.exists(src):
        return json.load(open(src))
    url = f"https://huggingface.co/{src}/resolve/main/config.json"
    headers = {"Authorization": f"Bearer {os.environ['HF_TOKEN']}"} if os.environ.get("HF_TOKEN") else {}
    r = requests.get(url, headers=headers, timeout=30)
    r.raise_for_status()
    return r.json()


def kv_values_per_token(c):
    """Return (values cached per token over all layers, description)."""
    c = c.get("text_config", c)  # multimodal configs nest the language model
    layers = c["num_hidden_layers"]
    if c.get("kv_lora_rank"):  # MLA (DeepSeek-V2/V3): one compressed latent + a small RoPE key per layer
        per_layer = c["kv_lora_rank"] + c.get("qk_rope_head_dim", 0)
        return layers * per_layer, f"MLA: {layers} layers x ({c['kv_lora_rank']} latent + {c.get('qk_rope_head_dim', 0)} rope)"
    heads = c["num_attention_heads"]
    kv_heads = c.get("num_key_value_heads") or heads  # missing = plain multi-head attention
    head_dim = c.get("head_dim") or c["hidden_size"] // heads
    kind = "MHA" if kv_heads == heads else ("MQA" if kv_heads == 1 else f"GQA ({heads // kv_heads} query heads share 1 KV head)")
    return 2 * layers * kv_heads * head_dim, f"{kind}: 2 x {layers} layers x {kv_heads} kv_heads x {head_dim} head_dim"


def human(b):
    return f"{b / GiB:8.2f} GiB" if b >= GiB else f"{b / 1024**2:8.1f} MiB"


def main():
    p = argparse.ArgumentParser()
    p.add_argument("model", help="HF repo id or path to config.json")
    p.add_argument("--contexts", default="4096,32768,131072")
    p.add_argument("--gpu-gb", type=float, help="GPU memory in GB, e.g. 80 for H100")
    p.add_argument("--weights-gb", type=float, help="model weights in GB, e.g. 16 for an 8B model in BF16")
    p.add_argument("--util", type=float, default=0.90, help="like vLLM --gpu-memory-utilization")
    p.add_argument("--overhead-gb", type=float, default=3.0, help="activations, CUDA graphs, fragments (approx)")
    a = p.parse_args()

    c = load_config(a.model)
    values, desc = kv_values_per_token(c)
    print(f"{a.model}\n  {desc}\n  = {values:,} values per token")
    window = c.get("sliding_window") if c.get("use_sliding_window", True) else None
    if window:
        print(f"  note: sliding_window={window} (if every layer uses it, KV stops growing past {window} tokens)")
    print(f"\n  {'context':>8} | {'FP16/BF16 (2 B)':>15} | {'FP8 (1 B)':>12}")
    for ctx in map(int, a.contexts.split(",")):
        print(f"  {ctx:>8} | {human(values * 2 * ctx):>15} | {human(values * 1 * ctx):>12}")
    print(f"  per token: {values * 2 / 1024:.0f} KiB (BF16), {values / 1024:.0f} KiB (FP8)")

    if a.gpu_gb and a.weights_gb:
        free = a.gpu_gb * a.util - a.weights_gb - a.overhead_gb  # GB left for KV cache
        print(f"\n  KV budget: {a.gpu_gb} GB x {a.util} - {a.weights_gb} GB weights - {a.overhead_gb} GB overhead = {free:.1f} GB")
        for bytes_per in (2, 1):
            tokens = free * 1e9 / (values * bytes_per)
            fits = ", ".join(f"{int(tokens // ctx)} users @ {ctx // 1024}k" for ctx in map(int, a.contexts.split(",")))
            print(f"  {'BF16' if bytes_per == 2 else 'FP8 '} KV: {tokens:,.0f} tokens total -> {fits}")


if __name__ == "__main__":
    sys.exit(main())
```

```bash
python kv_calc.py unsloth/Meta-Llama-3.1-8B-Instruct --gpu-gb 80 --weights-gb 16
python kv_calc.py deepseek-ai/DeepSeek-V3
python kv_calc.py Qwen/Qwen3-1.7B
```

Expected output of the first command:

```
unsloth/Meta-Llama-3.1-8B-Instruct
  GQA (4 query heads share 1 KV head): 2 x 32 layers x 8 kv_heads x 128 head_dim
  = 65,536 values per token

   context | FP16/BF16 (2 B) |    FP8 (1 B)
      4096 |       512.0 MiB |    256.0 MiB
     32768 |        4.00 GiB |     2.00 GiB
    131072 |       16.00 GiB |     8.00 GiB
  per token: 128 KiB (BF16), 64 KiB (FP8)

  KV budget: 80.0 GB x 0.9 - 16.0 GB weights - 3.0 GB overhead = 53.0 GB
  BF16 KV: 404,358 tokens total -> 98 users @ 4k, 12 users @ 32k, 3 users @ 128k
  FP8  KV: 808,716 tokens total -> 197 users @ 4k, 24 users @ 32k, 6 users @ 128k
```

DeepSeek-V3 prints `MLA: 61 layers x (512 latent + 64 rope)` and `69 KiB (BF16)` per token. Qwen3-1.7B prints `112 KiB (BF16)`.

**What to notice:**

* `unsloth/Meta-Llama-3.1-8B-Instruct` is a public copy of the config. The official `meta-llama/...` repo needs a Hugging Face token because it is gated.
* The user counts assume every user is at the full context. Real traffic is shorter on average, so real capacity is higher. The total-token number is the one to keep.
* Run it on `mistralai/Mistral-7B-v0.1`. The script prints a sliding-window note. The next section explains it.

### 🧪 Try it yourself: let vLLM tell you the number

**☁️ GPU** · L4 24 GB (~$0.40-0.80/h, late 2026, check current) or any NVIDIA GPU with ≥ 16 GB. Setup as in [Lab: Your First Benchmark](first-benchmark.md).

```bash
vllm serve Qwen/Qwen2.5-1.5B-Instruct --max-model-len 32768 2>&1 | tee serve.log
# in a second shell, after startup:
grep -E "KV cache size|Maximum concurrency" serve.log
```

vLLM logs one line like this at startup (your numbers depend on the GPU):

```
GPU KV cache size: 592,000 tokens, Maximum concurrency for 32,768 tokens per request: 18.07x
```

Then restart with `--kv-cache-dtype fp8` and compare. Then restart with `--gpu-memory-utilization 0.5`.

**What to notice:**

* Compute the expected token count with `kv_calc.py` before you look. Your estimate and vLLM's number should agree within ~10-20% (vLLM measures the real overhead).
* FP8 KV cache roughly doubles the token count. `--gpu-memory-utilization 0.5` shrinks the pool by much more than half, because the weights and overhead do not shrink.
* "Maximum concurrency 18x" means 18 requests at the **full** 32k length. At 2k tokens each, ~290 requests fit (but the default `--max-num-seqs` 256 caps running requests first; raise it to see more).

---

## Long context: why it costs so much

**Picture it.** A guest with a 300-page notebook costs the kitchen three ways. The notebook takes shelf space. The chef must read every page before each new course. And the first reading of the order, before any food comes out, takes a long time.

**How it works.** Long context costs in three places. Each one is a real reason that providers charge more or limit context.

1. **Memory (capacity):** the KV cache grows linearly with tokens, as above. A 128k-token user of Llama-3.1-8B takes the space of ~32 users at 4k.
2. **Memory traffic (decode speed):** every decode step reads the user's full KV cache from HBM. At 128k tokens, Llama-3.1-8B reads 16 GB of weights **plus** 17 GB of KV cache per step. On an H100, the ceiling falls from ~208 tokens/s to ~100 tokens/s for that user. Long-context users decode more slowly, even alone.
3. **Compute (prefill):** in prefill, every token attends to all earlier tokens, so attention work grows with the **square** of the prompt length. For short prompts the weight matmuls dominate. Above roughly 10-30k tokens (depends on the model), attention becomes a big share of prefill time.

**In real products: Claude Code on a large repo.** A coding agent session can carry 100k+ tokens of context. Without prompt caching, every turn pays the full prefill (compute) again, and the server holds a huge KV cache (memory) for the turn. With caching, the provider keeps the KV cache of the unchanged prefix and pays only for the new tokens. This is why agent harnesses put the stable parts (system prompt, tool definitions, files) first. See [Harness Engineering](../ai-engineering/harness-engineering.md).

### Sliding-window attention: capping the notebook

![Sliding window: the notebook keeps only the last W pages](../assets/boards/inference/inf-kv-cache-sliding-window.png)

**Sliding-window attention** (also called local attention) lets each token attend only to the last `W` tokens, not to the whole context. The KV cache of that layer then never needs more than `W` tokens per user.

* **Mistral 7B v0.1:** `sliding_window` = 4096 in all layers. The KV cache per user is capped at 4,096 × 128 KiB = 512 MiB, even at 32k tokens of context. Information from older tokens still flows forward, because each layer looks 4,096 tokens back from the previous layer's output. (Later Mistral models dropped the window.)
* **Gemma 2 and Gemma 3:** they mix local and global layers. Gemma 3 uses 5 local layers (window of 1,024 tokens) for every 1 global layer. At 128k context, the KV cache is about `1/6 + 5/6 × 1,024/131,072 ≈ 17%` of a model with all-global layers, a ~5.8× saving.
* **gpt-oss** (OpenAI's open-weight models, 2025) alternates full attention layers with banded (windowed) layers.
* **Character.ai** used the same idea: global attention in only 1 of every 6 layers.

The trade: windowed layers cannot directly "see" far-back tokens, so model quality on long-range tasks depends on the global layers. Engines must also support it: vLLM and SGLang handle sliding-window and hybrid layouts, but check that prefix caching and your quantisation work with them.

> 🙋 **Question:** *"Qwen2.5's config.json has `sliding_window: 131072`. Does Qwen use a window?"*
>
> Not by default. The same config has `use_sliding_window: false`. The window value is only used if that flag is true. This is why `kv_calc.py` checks the flag. Lesson: read config fields together, not one at a time.

---

## The KV cache is the real limiter of batch size

**Picture it.** The chef can carry plates for 100 guests per pantry walk. But the restaurant has notebook space for only 13 guests with very long orders. So only 13 guests sit down, and the chef walks to the pantry with a nearly empty tray. Seats, not the chef, set the pace.

**How it works.** Put the pieces together. In decode, the server wants a **big batch**, because one read of the weights then serves many users ([Latency & Cost Metrics](metrics.md#throughput-three-numbers-that-people-mix-up)). Three things limit the batch:

1. **The engine setting:** vLLM `--max-num-seqs` (max running requests). In recent versions the default depends on the GPU: 256 on most GPUs, 1024 on H100/H200-class GPUs. Check `vllm serve --help` for your version.
2. **The SLO:** a bigger batch makes each step slower (higher TPOT).
3. **The KV cache pool:** the sum of all running requests' tokens must fit.

For long-context and agent workloads, number 3 usually wins. Example: an agent platform runs Llama-3.1-8B on an H100 with 404,000 tokens of KV pool. Agent requests carry ~30,000 tokens of context. Only ~13 requests fit, even though the GPU has compute and bandwidth for 100+. The GPU is **memory-capacity-bound** at batch 13, and cost per token is high.

The fixes for "KV cache is full" are the topics of later lessons:

| Fix | What it changes in the formula | Page |
|---|---|---|
| FP8 KV cache | `bytes_per_value` 2 → 1 | [Quantization](quantization.md) |
| Prefix caching / RadixAttention | share the same prefix's KV between users (store `tokens` once) | [vLLM Deep Dive](vllm.md), [SGLang](sglang-and-local.md) |
| PagedAttention | no wasted reserved space per request | [vLLM Deep Dive](vllm.md) |
| Tensor parallelism | more GPUs → more memory for the pool | [Multi-GPU & Disaggregation](parallelism.md) |
| Pick a model with fewer KV heads or MLA | smaller `kv_heads × head_dim` | this lesson |
| CPU offload / tiered KV storage | move cold KV to host memory or SSD | [TensorRT-LLM & Distributed Serving](tensorrt-and-distributed.md) |
| Shorter prompts | fewer `tokens` | [Agent Inference Economics](economics.md) |

Example of prefix sharing: 100 agent requests share the same 2,048-token system prompt and tool definitions. Without sharing, they store it 100 times. With prefix caching, they store it once and save `99 × 2,048 × 128 KiB ≈ 24.8 GiB` on Llama-3.1-8B. That is half of the H100's KV pool.

### 🧪 Try it yourself: watch a long prompt fill the cache

**☁️ GPU** · same L4 setup. Start vLLM with a small pool so the effect is visible.

```bash
vllm serve Qwen/Qwen2.5-1.5B-Instruct --max-model-len 16384 --gpu-memory-utilization 0.35 &
# after startup: note "GPU KV cache size: N tokens" in the log
watch -n 1 'curl -s localhost:8000/metrics | grep -E "^vllm:(num_requests_running|num_requests_waiting|kv_cache_usage_perc)"'
```

In another shell, send 32 requests with ~8,000-token prompts:

```bash
vllm bench serve --model Qwen/Qwen2.5-1.5B-Instruct --dataset-name random \
  --random-input-len 8000 --random-output-len 512 --num-prompts 32 --max-concurrency 32 --ignore-eos
```

**What to notice:**

* KV cache usage rises toward 100%. Then `num_requests_running` stops at roughly `KV pool tokens ÷ ~8,500`, and `num_requests_waiting` grows. Memory, not compute, limits the batch.
* If the metric names differ in your version, run `curl -s localhost:8000/metrics | grep -i kv` to find the current name. vLLM has renamed metrics between versions.
* Restart with `--kv-cache-dtype fp8` and repeat. About twice as many requests should run at the same time.

---

## Production reality

* **Measure, do not assume.** Engines report the KV pool at startup (vLLM: `GPU KV cache size`). Dashboards should show KV cache usage % and preemptions. A KV usage that sits at 90-100% with waiting requests means "add capacity or shrink context".
* **Context length limits are capacity decisions.** When a provider sets a lower default context window than the model supports, part of the reason is the KV cache. In vLLM, `--max-model-len` caps the longest request. Set it to what your product needs, not to the model's maximum.
* **KV cache moves between machines.** In disaggregated serving, prefill GPUs send the KV cache to decode GPUs over the network. Llama-3.1-70B at 32k tokens is 10 GiB per request. On a 400 Gb/s link (~50 GB/s), that transfer takes ~0.2 s. KV size becomes a network problem too.
* **Tool definitions are KV cache.** In an MCP-heavy agent, 30 tools with long JSON schemas can add 10,000+ tokens to every request. That is ~1.2 GiB of KV cache per request on Llama-3.1-8B, unless prefix caching shares it. See [MCP](../ai-engineering/mcp.md) and [Agent Inference Economics](economics.md).

---

## How the story ends

You go back to sales with numbers, not "it depends". For Llama-3.1-8B on one H100 (80 GB, `--gpu-memory-utilization 0.9`, ~3 GB overhead), the KV pool is ~53 GB, which is ~404,000 tokens:

| Context per user | Users that fit (BF16 KV) | Users that fit (FP8 KV) |
|---|---|---|
| 4k tokens | ~98 | ~197 |
| 32k tokens | ~12 | ~24 |
| 128k tokens | ~3 | ~6 |

You add three sentences that sales can repeat to the customer:

1. **The weights are not the problem. The notebooks are.** At 128k tokens, one user's KV cache is 16 GiB, as big as the whole model. That is why the fourth test user had to wait.
2. **Most users are not at the maximum all the time.** The engine gives memory in small blocks as each request grows, so the real limit is the **sum** of tokens in flight. If the average request holds 1,500 tokens, the same H100 serves ~270 requests.
3. **The model choice changes the price.** Llama 2 7B (MHA) needs 512 KiB per token and fits ~26 users at 4k on an 80 GB A100 with ~55 GB free. Llama-3.1-8B (GQA) fits ~102 on the same GPU: almost the same model size, 4× the users. Qwen2.5-7B (GQA with only 4 KV heads) needs 56 KiB per token. With the same H100 assumptions (15.2 GB of weights), it fits ~229 users at 4k, ~28 at 32k and ~7 at 128k (128k needs YaRN rope scaling, see the notes above).

For the 128k customer, the plan is FP8 KV cache, prefix caching for the shared repo files, a `--max-model-len` that matches the real need, and a model with a small KV cache per token. Each fix is a factor in the formula. In the next lesson, a new question arrives: why the GPU writes tokens at the speed it does.

---

## 🛠️ Build it

Add to your Part 1 project repo (the benchmark repo of [Lesson 4](first-benchmark.md)):

1. `tools/kv_calc.py`: the script from this lesson.
2. `docs/kv-cache.md`: this table, filled for the models you benchmark and the GPU you rent:

| Model | KiB/token BF16 | KV pool on my GPU (vLLM log) | My estimate | Max users @ 4k | Max users @ 32k |
|---|---|---|---|---|---|
| Qwen/Qwen2.5-1.5B-Instruct | 28 | | | | |
| Qwen/Qwen2.5-7B-Instruct | 56 | | | | |
| (your choice) | | | | | |

3. One chart: KV cache per user (GiB, y-axis) vs context length (4k to 128k, x-axis) for Llama-3.1-8B, Qwen2.5-7B and DeepSeek-V3, with a horizontal line at "weights of an 8B model = 16 GB". The crossing point is your blog's headline number.

---

## ✅ Check yourself

1. Write the KV cache formula from memory and explain each factor in one line.
<details><summary>Answer</summary>

`2 × layers × kv_heads × head_dim × bytes_per_value × tokens × users`.

* 2 = K and V.
* layers = each layer has its own attention.
* kv_heads = K/V heads per layer.
* head_dim = length of each vector.
* bytes_per_value = 2 for BF16, 1 for FP8.
* tokens = context so far.
* users = requests in the batch.

</details>

2. Llama-3.1-70B: 80 layers, 8 KV heads, head_dim 128. What is the KV cache for one user at 32k tokens in BF16 and in FP8?
<details><summary>Answer</summary>

Per token: 2 × 80 × 8 × 128 × 2 = 327,680 B = 320 KiB. At 32,768 tokens: 320 KiB × 32,768 = 10 GiB (BF16), 5 GiB (FP8).

</details>

3. Why did Llama 2 70B use GQA with 8 KV heads, and what did it save?
<details><summary>Answer</summary>

To make serving affordable. With 64 query heads and 8 KV heads, the KV cache is 8× smaller than with MHA (2.5 MiB vs 320 KiB per token). 8 KV heads also split evenly over 8 GPUs with tensor parallelism, and quality stays close to MHA.

</details>

4. How does MLA make DeepSeek-V3's KV cache smaller, and what does it cost?
<details><summary>Answer</summary>

It stores one compressed latent per token per layer (512 values + a 64-value RoPE key) instead of full K and V for 128 heads: ~69 KiB per token vs ~4.8 MiB for MHA, ~71× smaller. The cost is extra compute to rebuild K and V from the latent, which is cheap because decode is memory-bound.

</details>

5. Qwen2.5-7B on an L4 (24 GB), BF16 weights (~15.2 GB), util 0.9, ~1.5 GB overhead. About how many tokens of KV cache fit, and how many 4k-token users?
<details><summary>Answer</summary>

24 × 0.9 − 15.2 − 1.5 ≈ 4.9 GB. 4.9e9 ÷ 57,344 B per token ≈ 85,000 tokens ≈ 20 users at 4k.

</details>

6. A user's context grows from 4k to 128k tokens. Name three costs that grow.
<details><summary>Answer</summary>

KV cache memory (32× more, fewer users fit), decode memory traffic (each step reads the whole KV cache, so that user's TPOT rises), and prefill compute (attention grows with the square of prompt length).

</details>

7. Mistral 7B v0.1 has `sliding_window: 4096`. What is its maximum KV cache per user in BF16, and why?
<details><summary>Answer</summary>

4,096 × 128 KiB = 512 MiB. Each layer only attends to the last 4,096 tokens, so the server can drop K and V older than that window.

</details>

8. Your GPU has spare compute and bandwidth, but `num_requests_waiting` keeps growing and KV usage is at 98%. What is the bottleneck and name two fixes?
<details><summary>Answer</summary>

KV cache capacity. Fixes: FP8 KV cache, prefix caching (if requests share prefixes), a lower `--max-model-len` or shorter prompts, more GPUs (tensor parallelism or more replicas), or a model with fewer KV heads.

</details>

---

## 🎯 Interview angle

KV cache arithmetic is one of the most common inference interview questions. Interviewers want to see you do it **live and correctly**.

| They ask | A strong answer shape |
|---|---|
| "How much memory does the KV cache of model X need at context Y?" | Write the formula, read the four numbers from the config (say where each comes from), compute bytes per token first, then multiply. State BF16 vs FP8. Finish with "so about N users fit on GPU Z after weights". |
| "Why is long context expensive?" | Three costs: KV capacity (linear), decode bandwidth (each step reads the cache), prefill compute (quadratic attention). Give one number, e.g. "128k on Llama-3.1-8B = 16 GiB, the size of the weights". |
| "Explain GQA / MQA / MLA." | Same idea: shrink what each token stores. Give the factor for a real model (Llama 70B: 8×; DeepSeek-V3 MLA: ~70×) and the trade-off (quality, TP split, extra compute). |
| "Your deployment can only run 12 concurrent requests on an H100. Why?" | Probably KV capacity: long contexts. Show the arithmetic. Fixes: FP8 KV, prefix caching, shorter max-model-len, TP or a model with fewer KV heads. |
| "What is the difference between the KV cache and prompt caching?" | Same data; the KV cache lives for one request, prompt caching keeps a prefix's KV across requests, which saves prefill compute and TTFT. |

A strong signal: you **separate capacity from bandwidth**. "The KV cache limits how many users fit (capacity) and how fast each long-context user decodes (bandwidth)." Weak candidates mention only one.

---

## 📚 Go deeper

* **GQA:** Ainslie et al., "GQA: Training Generalized Multi-Query Transformer Models from Multi-Head Checkpoints", 2023. [arXiv:2305.13245](https://arxiv.org/abs/2305.13245)
* **MQA:** Noam Shazeer, "Fast Transformer Decoding: One Write-Head is All You Need", 2019. [arXiv:1911.02150](https://arxiv.org/abs/1911.02150)
* **MLA:** DeepSeek-AI, "DeepSeek-V2: A Strong, Economical, and Efficient Mixture-of-Experts Language Model", 2024. [arXiv:2405.04434](https://arxiv.org/abs/2405.04434). Also the DeepSeek-V3 technical report, [arXiv:2412.19437](https://arxiv.org/abs/2412.19437).
* **Sliding window:** "Mistral 7B", Jiang et al., 2023. [arXiv:2310.06825](https://arxiv.org/abs/2310.06825). Gemma 3 technical report (Google DeepMind, 2025) for the 5:1 local/global layout.
* **Character.ai:** "Optimizing AI Inference at Character.AI", Character.ai research blog, June 2024.
* **PagedAttention:** Kwon et al., "Efficient Memory Management for Large Language Model Serving with PagedAttention", SOSP 2023. [arXiv:2309.06180](https://arxiv.org/abs/2309.06180). The next step after this lesson, in [vLLM Deep Dive](vllm.md).
* Next lesson: [Lesson 3: GPU Basics & the Roofline](gpu-basics.md), where bandwidth turns these bytes into tokens per second.
