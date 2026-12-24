# Lesson 6: SGLang, llama.cpp & Local

**Part 2: Serving engines** · about 7 hours (3.5 h reading, 3.5 h labs: half on your Mac, half on a rented GPU) · [previous lesson](vllm.md) · [next lesson](agent-workloads.md)

> **Where you are:** [vLLM Deep Dive](vllm.md) explained paged KV cache, continuous batching and prefix caching by block hash. [KV Cache Math](kv-cache.md) and [GPU Basics & the Roofline](gpu-basics.md) gave you bytes per token and "decode speed ≈ bandwidth / bytes read". [Hands-on: Local LLM Lab](../ai-engineering/hands-on-local.md) ran Ollama on your Mac. This lesson adds a second data-center engine (SGLang) and opens the local stack (llama.cpp, GGUF, Ollama, MLX).

---

## The story

Kettle Help now runs well on vLLM ([Lesson 5](vllm.md)). Then two new asks arrive on the same day.

The first ask comes from the Kettle Agent team. The agent calls tools by writing JSON, for example `{"tool": "run_tests", "args": {...}}`. Sometimes the model writes "Sure! Here is the JSON:" first, or forgets a closing brace. The parser fails, the agent retries the whole call, and the user watches the agent stall. The team asks: "Can tool calls be valid JSON every time, not most of the time?"

The second ask comes from a customer who cares about privacy. They want Kettle to run on their employees' laptops, with no prompt sent to any cloud. Only for questions that are too hard or too long may Kettle use a cloud model, and only where the customer allows it.

![Two new asks: valid JSON every time, and Kettle on a laptop](../assets/boards/inference/inf-sglang-and-local-story.png)

In this lesson you meet SGLang, a second data-center engine with a tree-shaped prefix cache and fast structured output. Then you open the local world: llama.cpp, GGUF files, Ollama, MLX and Mac unified memory. You will see that the laptop ask has the same shape as your own local0 project.

---

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| **SGLang** | An open-source serving engine, like vLLM, built for shared prompts and structured output | A second restaurant kitchen with a different filing system |
| **Radix tree** | A tree where each branch holds a run of tokens. A path from the top spells the start of a prompt | A family tree of notebooks: shared first pages, then branches |
| **RadixAttention** | SGLang's way to keep the KV cache of every prompt start in a radix tree, and reuse it | Many guests read from one shared trunk of pages |
| **LRU eviction** | When memory is full, remove the item that nobody used for the longest time | Throw out the dustiest notebook first |
| **Constrained decoding** | At each step, the engine allows only the tokens that keep the output in the right format | Writing through a stencil: the pen can only go where the holes are |
| **Logit** | The raw score the model gives each possible next token, before it picks one | A score card for every word in the dictionary |
| **Token mask** | A yes/no list over all tokens: which ones are legal next | Tape over the illegal words on the score card |
| **State machine (FSM)** | A diagram of states and the allowed moves between them | A board game where each square lists the next legal squares |
| **Jump-forward** | When only one path is legal, write all those tokens at once with no model call | The stencil has one long fixed word, so you trace it in one move |
| **llama.cpp** | A C/C++ engine that runs models well on one machine: a laptop, a Mac, a CPU server | A good home kitchen |
| **GGUF** | llama.cpp's file format: one file holds the weights, tokenizer and settings | A meal kit in one box |
| **Quantization (`Q4_K_M`)** | Storing each weight in fewer bits, so the file is smaller and faster to read | Writing the recipe book in shorthand |
| **Ollama / MLX** | Ollama: an easy wrapper with a model manager over a llama.cpp-style engine. MLX: Apple's own array library for Macs | A meal-kit service / the Mac's own kitchen tools |
| **Unified memory** | On Apple silicon, the CPU and GPU share one big memory pool | One huge pantry, with a slower walk |
| **HTTP 424** | The status code local0 returns to say "the local model should not answer this one" | A note to the gateway: "send this order to the big kitchen" |

---

## What you will be able to do

* Explain RadixAttention (radix tree, LRU eviction of leaves, cache-aware scheduling) and compare it with vLLM's block hashing.
* Explain how constrained decoding forces valid JSON, and why compressed state machines and xgrammar make it cheap.
* Launch SGLang with an OpenAI-compatible API, and read its cache numbers.
* Give an honest vLLM vs SGLang comparison without made-up benchmark numbers.
* Explain llama.cpp, GGUF and quant names like `Q4_K_M`, run `llama-bench` and `llama-server`, and predict Mac decode speed from memory bandwidth.
* Connect all of it to local0: when the small local model answers, and when the router returns HTTP 424 to escalate to the cloud.

---

## First half: SGLang

## 1. What SGLang is

### Picture it

vLLM and SGLang are two restaurant kitchens that cook the same food. They differ in how they file the notebooks. vLLM puts pages in numbered binders and finds shared pages by barcode. SGLang keeps one family tree of pages: the shared first pages sit on the trunk, and each guest's own pages grow on a branch. For Kettle Agent, where every turn starts with the same pages, that tree is a natural fit.

### How it works

SGLang is an open-source serving engine. It started at LMSYS (the group behind Chatbot Arena) and is now a large community project. The paper is *SGLang: Efficient Execution of Structured Language Model Programs* (Zheng et al., NeurIPS 2024). The paper reported up to 6.4x higher throughput than other systems of that time on workloads with much prefix sharing: agents, few-shot prompts, multi-turn chat, and JSON output.

SGLang started with two big ideas:

1. **RadixAttention:** keep the KV cache of every prefix in a tree, and reuse any shared prefix automatically.
2. **Structured generation:** make constrained output (JSON, regex) fast, with compressed state machines and later the xgrammar library.

It also has a small Python **frontend language** for programs that call the model many times. Today both vLLM and SGLang have most of the same features. The difference is in the design details and in which workloads each one handles best.

> 🙋 **Question:** *"Why learn two engines? Is one not enough?"*
>
> Interviewers at GPU clouds and labs expect you to compare engines with evidence, not with opinions. Many teams run both: one for general chat, the other for agent or structured-output traffic. And the comparison itself teaches you the design space: block hashing vs radix tree, page size 16 vs 1, and so on. If you can explain why one engine wins on a workload, you understand the workload.

---

## 2. RadixAttention: the KV cache as a tree

### Picture it

![RadixAttention radix tree](../assets/boards/inference/inf-sglang-and-local-radix-tree.png)

### How it works: the data structure

A **radix tree** (also called a compressed trie) is a tree where each edge holds a sequence of tokens. A path from the root to a node spells a prefix. Children of one node start with different tokens. Each edge also holds the KV cache of its tokens.

Here is what happens when a request arrives:

1. SGLang walks the tree from the root, matching the request's tokens against the edges.
2. It stops at the longest match. All the KV cache on that path is reused. No prefill for those tokens.
3. It computes K and V only for the rest of the prompt (and later the output).
4. When the request finishes, its new tokens stay in the tree as a new branch or leaf. If the match ended in the middle of an edge, SGLang splits that edge into two.

Picture a team of 50 developers at one customer who use Kettle Agent against your server. Every request starts with the same 6,000-token system prompt and tool schemas (the green node in the board). Then each session has its own repo summary (one branch per session). Then each turn adds the conversation so far (leaves). The 6,000 shared tokens are stored **once**. With Qwen2.5-7B at 56 KiB per token, that is 328 MiB stored once instead of 50 x 328 MiB = 16 GiB.

### Eviction: leaves first, LRU

Each node has a reference count: the number of running requests that use it now. A node in use is locked and cannot be evicted. When the engine needs memory, it evicts **leaves** with a reference count of zero, oldest first (LRU, least recently used). Evicting a leaf can turn its parent into a leaf, so the tree shrinks from the outside in. The shared root prefix stays the longest, because every new request touches it again.

Current SGLang also lets you choose other policies with `--radix-eviction-policy` (default `lru`; the docs list `lfu` and others). For CPU memory as an extra cache tier, see `--enable-hierarchical-cache` (HiCache).

### Cache-aware scheduling

A tree also helps the scheduler. If 100 requests wait, and 60 of them share a prefix that is in the tree now, it is better to run those 60 first, before the prefix is evicted. SGLang has a **longest-prefix-match** policy (`--schedule-policy lpm`) that sorts the waiting queue by matched prefix length. The current docs list `fcfs` (first come, first served) as the default, with `lpm` and several other policies available. Measure both on your workload. LPM can starve requests with no shared prefix, so it is a trade-off between hit rate and fairness.

### RadixAttention vs vLLM block hashing

Both engines solve the same problem. The designs differ:

| | vLLM prefix caching | SGLang RadixAttention |
|---|---|---|
| Lookup | Hash each full 16-token block, chained with the previous block's hash | Walk a radix tree of token sequences |
| Granularity | Full blocks only (a 1,000-token prefix reuses 992 tokens) | Page size 1 by default on common backends (`--page-size 1`): any token prefix. Some attention backends, such as FlashMLA or TRT-LLM, force 32-64; check `page_size` in the startup log |
| Eviction | LRU queue of free blocks | LRU of unused leaves (other policies available) |
| Scheduling | FCFS or priority | FCFS by default, `lpm` and others available |
| On by default | Yes (V1) | Yes (turn off with `--disable-radix-cache`) |

In practice both give very high hit rates on agent traffic. The real-world hit rate depends more on your prompt layout and your router than on the engine (see [Lab: Agent Workloads & Prefix Caching](agent-workloads.md)).

### In real products

> 🙋 **Question:** *"Character.ai said they reach a 95% cache hit rate. Is that RadixAttention?"*
>
> Not the same code, but the same idea. Their blog post *Optimizing AI Inference at Character.AI* (2024) describes how they keep the KV cache of chat history between turns, in host memory. They find it with a rolling hash of the prefix. "Sticky sessions" send one conversation to the same server. They also cut KV size per token with multi-query attention and cross-layer KV sharing. Long, repetitive conversations plus sticky routing make very high hit rates possible. Your agent workloads look similar.

---

## 3. Structured generation

### Picture it: the problem

This is Kettle Agent's ask. Picture a cook who must write an order on a form. A careful cook fills the form most of the time. A stencil over the form makes a mistake impossible: the pen can only go where the holes are. Constrained decoding is that stencil.

Agents need machine-readable output: a tool call as JSON, a category from a fixed list, a date in `YYYY-MM-DD` format. A plain model sometimes writes "Sure! Here is the JSON:" before the JSON, or forgets a closing brace. Then your code retries the whole call. That costs time and tokens.

**Constrained decoding** fixes this inside the engine. At each decode step, the engine knows which tokens are legal next. It sets the probability of every illegal token to zero (in practice, its logit, the raw score the model gives each token, to minus infinity) before sampling. The model can only choose among legal tokens, so the output always matches the grammar.

![Constrained decoding](../assets/boards/inference/inf-sglang-and-local-constrained-decoding.png)

### How it works: how the engine knows what is legal

1. Convert the constraint (a JSON schema, a regex, or a grammar) into a **state machine**. A regex becomes a finite-state machine (FSM: a diagram of states and the allowed moves between them). A full JSON grammar with nesting needs a pushdown automaton (a state machine with a stack for brackets).
2. At each step, find the current state. Compute the **token mask**: which of the model's vocabulary tokens (about 150,000 for Qwen) lead to a legal next state.
3. Apply the mask to the logits, sample, and move the state machine forward.

The hard part is speed. A mask over 150,000 tokens at every step, for every request in the batch, can cost more than the forward pass if done naively.

### Compressed FSM and jump-forward

The LMSYS blog post *Fast JSON Decoding for Local LLMs with Compressed Finite State Machine* (February 2024) added a trick. In a JSON schema, many parts have **only one legal path**. After `{`, the schema requires `"name": "`. There is no choice. A plain engine still runs the model once per token of that forced text. SGLang **compresses** chains of single-choice transitions into one edge. When the machine reaches such an edge, the engine appends all those tokens at once with no model call (jump-forward), then continues. The blog reported large latency and throughput gains for JSON output.

### Grammar backends: xgrammar and friends

Today the standard library for this is **xgrammar** (Dong et al., 2024). It handles full context-free grammars, so nested JSON works. It splits the vocabulary into tokens it can pre-check once and tokens it must check at runtime. It also computes the mask while the GPU runs the forward pass. The paper reported up to 100x faster mask generation than earlier methods, with near-zero overhead in end-to-end serving.

| Engine | Backends | How you choose |
|---|---|---|
| SGLang | `xgrammar` (default), `outlines`, `llguidance` | `--grammar-backend` |
| vLLM | `auto` (default; picks per request), `xgrammar`, `guidance` | `--structured-outputs-config.backend` |
| llama.cpp | GBNF grammars (its own format), JSON schema converted to GBNF | `grammar` / `json_schema` request fields |

### In real products

> 🙋 **Question:** *"Anthropic and OpenAI both have 'structured outputs' and strict tool calling. Is that the same thing?"*
>
> Very likely yes, at the mechanism level: the provider constrains decoding so the output matches your schema. That is why "strict" mode can guarantee valid JSON, while "please answer in JSON" in the prompt cannot. The exact implementation is private. When you self-host, you get the same guarantee from xgrammar or a similar backend.

### 🧪 Try it yourself: JSON and regex constraints on SGLang

☁️ **GPU: 1x L4 24 GB (about $0.40-0.80/hour) or RTX 4090 24 GB (about $0.35-0.70/hour). Late 2026 prices, check current price.** About 30 minutes including install.

1. Install and launch SGLang (on the GPU machine):

   ```bash
   pip install -U "sglang[all]"
   python -m sglang.launch_server --model-path Qwen/Qwen2.5-7B-Instruct \
     --port 30000 --context-length 8192 --enable-metrics 2>&1 | tee sglang.log
   ```

   If `pip` fails, use the install command from the SGLang docs for your CUDA version. Run `python -m sglang.launch_server --help` to see all flags.

2. Send a constrained request. Save as `structured.py`:

   ```python
   # structured.py: JSON schema and regex constraints through the OpenAI API
   import json
   from openai import OpenAI

   client = OpenAI(base_url="http://localhost:30000/v1", api_key="none")
   MODEL = "Qwen/Qwen2.5-7B-Instruct"

   ticket_schema = {
       "type": "object",
       "properties": {
           "category": {"type": "string", "enum": ["billing", "shipping", "returns", "other"]},
           "urgent": {"type": "boolean"},
           "order_id": {"type": "string", "pattern": "^ORD-[0-9]{6}$"},
       },
       "required": ["category", "urgent", "order_id"],
   }

   r = client.chat.completions.create(
       model=MODEL, temperature=0, max_tokens=100,
       messages=[{"role": "user", "content": "Ticket: my shoes from order ORD-482913 came broken, I need them for a wedding tomorrow!"}],
       response_format={"type": "json_schema", "json_schema": {"name": "ticket", "schema": ticket_schema}},
   )
   print("JSON :", json.loads(r.choices[0].message.content))

   r = client.chat.completions.create(
       model=MODEL, temperature=0, max_tokens=20,
       messages=[{"role": "user", "content": "When did the order ship? Answer with a date."}],
       extra_body={"regex": r"20[0-9]{2}-[01][0-9]-[0-3][0-9]"},   # SGLang key; vLLM uses structured_outputs={"regex": ...}
   )
   print("regex:", r.choices[0].message.content)
   ```

3. Run `python structured.py`.

Expected output (values vary):

```text
JSON : {'category': 'returns', 'urgent': True, 'order_id': 'ORD-482913'}
regex: 2026-12-20
```

**What to notice:**

* `json.loads` never fails, even at higher temperature. Try `temperature=1.0` ten times.
* The regex answer is a date even though the model has no real data. Constraints guarantee **format**, not **truth**. You still need evals (see [LLM Evaluation](../ai-engineering/evaluation.md)).
* Remove `response_format` and ask for "JSON only". Count how often the output fails `json.loads` over 20 runs at `temperature=1.0`.

---

## 4. The frontend language (in brief)

### Picture it

Instead of ordering one dish at a time, you hand the kitchen a full written order: starter, then two mains cooked side by side. The kitchen sees the whole plan and reuses the same prep for every dish.

Most production users call SGLang through the OpenAI-compatible API. But SGLang also has a Python **frontend language** for programs that call the model several times in one flow. The program describes the flow. The runtime then reuses the shared prefix automatically, runs parallel branches in one batch, and applies constraints.

```python
# triage.py: one program, several model calls, shared prefix reused automatically
import sglang as sgl

@sgl.function
def triage(s, ticket):
    s += sgl.system("You are a support triage assistant for ACME Shop.")
    s += sgl.user("Ticket: " + ticket)
    s += sgl.assistant(sgl.gen("category", choices=["billing", "shipping", "returns", "other"]))
    forks = s.fork(2)                                    # two branches share everything above
    forks[0] += sgl.user("Write a one-line reply to the customer.")
    forks[0] += sgl.assistant(sgl.gen("reply", max_tokens=60))
    forks[1] += sgl.user("Write a one-line internal note for the team.")
    forks[1] += sgl.assistant(sgl.gen("note", max_tokens=60))
    s += "\nReply: " + forks[0]["reply"] + "\nNote: " + forks[1]["note"]   # join the branches

sgl.set_default_backend(sgl.RuntimeEndpoint("http://localhost:30000"))
state = triage.run(ticket="My order ORD-482913 never arrived.")
print("category:", state["category"])
print(state.text()[-300:])            # the end of the full program text, with both branches
```

* `sgl.gen(..., choices=[...])` picks one option from a fixed list (a constraint).
* `s.fork(2)` makes two branches. Both reuse the KV cache of the shared conversation, because it is one path in the radix tree.

The important lesson is not the syntax. It is that a **program** of many calls with shared context is the normal shape of agent traffic. The engine should treat shared context as one thing, not as N copies.

---

## 5. Launch, API and metrics

### Picture it

Opening a new kitchen: one switch to start it, one door where orders come in, and one dashboard on the wall that shows how busy it is.

| Task | Command or endpoint |
|---|---|
| Launch | `python -m sglang.launch_server --model-path <hf-model> --port 30000` |
| OpenAI chat API | `POST http://localhost:30000/v1/chat/completions` |
| Native API (raw prompt, `sampling_params`) | `POST http://localhost:30000/generate` |
| Prometheus metrics | add `--enable-metrics`, then `GET /metrics` |
| Memory for weights + KV | `--mem-fraction-static` (auto by default) |
| Concurrency limit | `--max-running-requests` |
| Prefill chunk size | `--chunked-prefill-size` (`-1` turns chunking off) |
| Radix cache off (baseline) | `--disable-radix-cache` |
| KV cache dtype | `--kv-cache-dtype fp8_e4m3` (and others) |
| Tensor parallelism | `--tp-size 2` |

Useful metrics with `--enable-metrics` (check your version with `curl -s localhost:30000/metrics | grep "^sglang:"`):

| Metric | Meaning | vLLM equivalent |
|---|---|---|
| `sglang:num_running_reqs` | Requests in the batch | `vllm:num_requests_running` |
| `sglang:num_queue_reqs` | Requests waiting | `vllm:num_requests_waiting` |
| `sglang:token_usage` | Fraction of KV cache in use | `vllm:kv_cache_usage_perc` |
| `sglang:cache_hit_rate` | Prefix cache hit rate (0-1) | `prefix_cache_hits / prefix_cache_queries` |
| `sglang:time_to_first_token_seconds` | TTFT histogram | `vllm:time_to_first_token_seconds` |

SGLang also prints a log line for each prefill batch. It looks similar to this (exact fields vary by version):

```text
Prefill batch. #new-seq: 1, #new-token: 9, #cached-token: 4013, token usage: 0.05, #running-req: 3, #queue-req: 0
```

`#cached-token` is the number of prompt tokens that came from the radix tree. `#new-token` is the prefill work that was really done.

### 🧪 Try it yourself: watch the radix cache hit

☁️ **Same SGLang server as above.** About 10 minutes.

```python
# radix_hit.py: same long prefix, four questions; read #cached-token in sglang.log
import time, requests

URL = "http://localhost:30000/v1/completions"
MODEL = "Qwen/Qwen2.5-7B-Instruct"
PREFIX = "You are a support agent for ACME Shop. Policy text follows. " + " policy" * 4000

for q in ["Where is my order?", "Can I return shoes?", "Do you ship to Spain?", "What is your phone number?"]:
    t0 = time.perf_counter()
    r = requests.post(URL, json={"model": MODEL, "prompt": PREFIX + "\nQ: " + q + "\nA:", "max_tokens": 1})
    print(f"{(time.perf_counter()-t0)*1000:7.1f} ms  {q}")
```

Then:

```bash
grep "Prefill batch" sglang.log | tail -4
curl -s localhost:30000/metrics | grep "^sglang:cache_hit_rate"
```

Expected: the first request takes about 0.7-1 s on an L4 and shows `#cached-token: 0`. The next three take tens of milliseconds and show `#cached-token` close to 4,000, with `#new-token` only about 10-20. Restart with `--disable-radix-cache` and every request takes the full time.

**What to notice:**

* The cached-token count is almost the full prefix, with no 16-token rounding. This is the page-size-1 radix tree at work.
* This is the same experiment as the vLLM prefix-caching lab in [vLLM Deep Dive](vllm.md). Put both results side by side in your notes.

---

## 6. vLLM vs SGLang: an honest comparison

### Picture it

Two kitchens, the same recipe book and the same guests: only then can you say which kitchen is faster.

Both projects move fast and copy good ideas from each other. Any benchmark number from a blog is a snapshot of one model, one GPU, one version and one workload. So this table names **where each one tends to win** and why, as of late 2026, without invented numbers. Your own benchmark on your own workload is the only number that counts.

| Topic | vLLM | SGLang |
|---|---|---|
| Core memory design | Paged KV blocks (default 16 tokens), block-hash prefix cache | Radix tree of prefixes, page size 1 by default |
| Prefix reuse | Very good; full blocks only; on by default | Very good; any token prefix; LPM scheduling option |
| Structured output | `structured_outputs` (xgrammar, guidance); `response_format` | xgrammar default, jump-forward over forced text; `regex` / `ebnf` / `json_schema` |
| Hardware breadth | Very wide: NVIDIA, AMD, TPU, Intel, AWS Neuron and others through plugins | NVIDIA and AMD first; also Ascend NPU, Intel XPU, TPU (sglang-jax), and an experimental Apple MLX/MPS backend |
| Model coverage on release day | Usually the widest | Very wide; strong on the newest large MoE models |
| Ecosystem | Largest: llm-d, production-stack, KServe, Ray Serve, most cloud "managed vLLM" offers | SGLang router (cache-aware), strong ties to large-scale MoE deployments |
| Large-scale features | TP, PP, expert parallelism, disaggregated prefill/decode, KV connectors | TP, PP, expert parallelism, disaggregated prefill/decode, HiCache |
| Programs of many calls | Through the API only | Frontend language with `fork`, shared prefixes |
| Where it tends to win | Breadth: many models, many accelerators, standard platform integration | Prefix-heavy and structured workloads; low scheduler overhead |
| How to choose | Run both on **your** model, GPU, dtype, max lengths and traffic shape. Compare goodput at your SLO, not peak tokens/s. | (same) |

A fair comparison keeps these the same on both sides:

* model and revision
* dtype (BF16 vs FP8 changes everything)
* max context length and KV cache capacity in tokens
* prefix cache on or off
* speculative decoding off (or the same)
* the benchmark client, the dataset, and the request rate or concurrency

The Part 2 project in [Lab: Agent Workloads & Prefix Caching](agent-workloads.md) gives you a plan that controls all of these.

> 🙋 **Question:** *"I saw a chart where SGLang is 3x faster than vLLM. Is that wrong?"*
>
> It is probably right for that setup, and wrong as a general claim. Check four things:
>
> 1. The versions. A six-month-old vLLM is a different engine.
> 2. The workload. Shared-prefix or JSON-heavy traffic favors radix trees and jump-forward.
> 3. Defaults that differ: memory fraction, chunk size, CUDA graph sizes.
> 4. The metric: peak throughput at unlimited concurrency, or goodput at an SLO.
>
> Then reproduce it. This habit is exactly what interviewers look for.

---

## Second half: the local stack

Now the second ask: Kettle on a laptop, with no cloud.

## 7. llama.cpp: the engine under most local tools

### Picture it

vLLM and SGLang are restaurant kitchens: many cooks, many guests at once. llama.cpp is a very good home kitchen. It serves one family, or a few guests, on whatever stove the house has: an Apple GPU, an NVIDIA card, or only a CPU. That is exactly what a laptop mode for Kettle needs.

### How it works

**llama.cpp** is a C/C++ inference engine by Georgi Gerganov, built on his tensor library **ggml**. It started in March 2023 to run LLaMA on a MacBook CPU. Today it runs on Apple Metal, NVIDIA CUDA, AMD (HIP), Vulkan, Intel (SYCL) and plain CPUs. It powers, directly or indirectly, Ollama, LM Studio, and many desktop and mobile apps.

How it differs from vLLM and SGLang:

| | vLLM / SGLang | llama.cpp |
|---|---|---|
| Main goal | Throughput for many users on data-center GPUs | Run well on **one** machine, any hardware |
| Language | Python + CUDA kernels | C/C++, no Python at runtime |
| Weights | Hugging Face safetensors (BF16, FP8, AWQ, GPTQ...) | One **GGUF** file, usually quantized |
| Memory | Pre-allocates most GPU memory | Memory-maps the file (reads it straight from disk when needed); offloads layers to the GPU with `-ngl` |
| Concurrency | Hundreds of requests | A few slots (`-np`), continuous batching on by default |
| Best at | Serving traffic | Laptops, Macs, edge devices, CPU-only servers |

### The main tools

* `llama-cli`: chat in the terminal.
* `llama-server`: an HTTP server with an OpenAI-compatible API (`/v1/chat/completions`) and a native `/completion` API. Key flags: `-m` (model file), `-c` (context size), `-np` (parallel slots), `-ngl` (layers on GPU), `-fa` (flash attention: `on`, `off` or `auto`), `-ctk`/`-ctv` (KV cache type, for example `q8_0`).
* `llama-bench`: measures prompt processing (prefill, `pp`) and token generation (decode, `tg`) speed. This is the fastest way to see prefill vs decode on your own Mac.
* `llama-quantize`: converts a GGUF file to another quant type.

### Prompt cache in llama-server

`llama-server` also reuses KV cache. Each slot keeps the KV cache of its last prompt. If the next request in that slot starts with the same tokens, it skips their prefill. The native `/completion` API has `cache_prompt` (default `true`), and the response field `tokens_cached` says how many prompt tokens were reused. It is a simple single-prefix cache per slot, not a radix tree, but for one user on a laptop it gives most of the gain.

---

## 8. GGUF and the quant names

### Picture it

A Hugging Face model is a folder of many files, like ingredients from many shops. A GGUF file is a meal kit: one box with the recipe, the ingredients and the instructions. The quant name on the box (for example `Q4_K_M`) tells you how tightly the recipe book was packed.

![GGUF file anatomy and how to read Q4_K_M](../assets/boards/inference/inf-sglang-and-local-gguf.png)

### How it works

**GGUF** is the file format of llama.cpp. One file holds everything needed to run the model:

```text
model.gguf
├── header: magic "GGUF", version
├── metadata (key-value): architecture, layers, heads, context length,
│                         tokenizer vocab + merges, chat template, quant type
├── tensor info: name, shape, type, offset for every tensor
└── tensor data: the weights, aligned so the file can be memory-mapped
```

Compare this with a Hugging Face model folder: `config.json`, `tokenizer.json`, `tokenizer_config.json`, `generation_config.json`, and several `.safetensors` files. GGUF puts all of it in one file, which is why local tools can "just run" it.

### Reading a quant name

Quantization stores each weight in fewer bits (see [Quantization](quantization.md) for the full story). llama.cpp quantizes in small **blocks** of weights. Each block shares a scale (and sometimes a minimum). That shared scale costs extra bits, so "4-bit" types use a bit more than 4 bits per weight on average.

| Name | How to read it | Bits per weight (approx) | Notes |
|---|---|---|---|
| `F16` / `BF16` | unquantized 16-bit | 16 | reference quality, biggest file |
| `Q8_0` | 8-bit, "type 0" (scale only), blocks of 32 | 8.5 | near-lossless for most models |
| `Q6_K` | 6-bit K-quant | 6.6 | very close to Q8_0 quality |
| `Q5_K_M` | 5-bit K-quant, **M**edium mix | 5.7 | a common quality pick |
| `Q4_K_M` | 4-bit K-quant, **M**edium mix | 4.8-4.9 | the most common default |
| `Q4_K_S` | 4-bit K-quant, **S**mall mix | 4.6 | a bit smaller, a bit worse |
| `Q4_0` | old 4-bit, scale only, blocks of 32 | 4.5 | older and simpler |
| `IQ4_XS`, `IQ3_M`, `IQ2_XXS`... | "i-quants", use an importance matrix | 2-4.3 | best quality per bit at very low bits; slower on some hardware |

* **K** means "K-quant": weights are grouped in super-blocks of 256. Each super-block is split into sub-blocks (for Q4_K, 8 sub-blocks of 32 weights). Each sub-block has its own scale and minimum, stored with 6 bits, plus one FP16 scale for the whole super-block. This gives better quality per bit than the old `Q4_0`.
* **_S / _M / _L** is the mix. The file does not use one type for all tensors. `Q4_K_M` keeps some sensitive tensors (for example parts of the attention value and feed-forward output weights) at a higher type like `Q6_K`, and the rest at `Q4_K`.
* An **importance matrix** (imatrix) is a measurement of which weights matter most on sample text. Quantizers use it to put precision where it counts.

### The numbers

Real sizes for Llama-3.1-8B-Instruct (8.03B parameters), from common GGUF releases (approx):

| Quant | File size | Fits a 16 GB Mac with room for context? |
|---|---|---|
| F16 | ~16.1 GB | No |
| Q8_0 | ~8.5 GB | Yes, but tight |
| Q6_K | ~6.6 GB | Yes |
| Q5_K_M | ~5.7 GB | Yes |
| Q4_K_M | ~4.9 GB | Yes, easily |

The check: `8.03e9 params x 4.85 bits / 8 = 4.87 GB`. The arithmetic gives the file size within a few percent.

> 🙋 **Question:** *"GGUF vs AWQ vs GPTQ: which one do I use?"*
>
> It depends on the engine. GGUF is the native format of llama.cpp (and so Ollama and LM Studio). AWQ and GPTQ are 4-bit formats for GPU engines like vLLM and SGLang, with fast CUDA kernels. vLLM can load some GGUF files, but that path is less optimized. Rule of thumb: on your Mac, use GGUF or MLX. On a rented NVIDIA GPU with vLLM or SGLang, use FP8, AWQ or GPTQ. The quality trade-offs are on the [Quantization](quantization.md) page.

### 🧪 Try it yourself: prefill vs decode with `llama-bench`

💻 **Mac (Apple silicon, 16 GB or more).** About 20 minutes, mostly download time.

```bash
brew install llama.cpp
pip install -U huggingface_hub            # gives the `hf` command (older name: huggingface-cli)
hf download bartowski/Qwen2.5-7B-Instruct-GGUF \
  --include "*Q4_K_M.gguf" "*Q8_0.gguf" --local-dir models
ls -lh models/

llama-bench -m models/Qwen2.5-7B-Instruct-Q4_K_M.gguf -p 512,2048 -n 128
llama-bench -m models/Qwen2.5-7B-Instruct-Q8_0.gguf   -p 512,2048 -n 128
```

If the file names in `models/` differ, use the names that `ls` shows.

Expected output: a table with one row per test. `pp512` and `pp2048` are prefill tokens per second. `tg128` is decode tokens per second.

```text
| model             |  size  | backend | test   |        t/s |
| qwen2 7B Q4_K_M   | 4.36 GiB | Metal | pp512  |   (hundreds) |
| qwen2 7B Q4_K_M   | 4.36 GiB | Metal | tg128  |   (tens)     |
```

**What to notice:**

* `pp` is many times larger than `tg`. Prefill is parallel and compute-bound. Decode is one token at a time and bandwidth-bound. This is the same picture as on a data-center GPU, with smaller numbers.
* `tg128` for Q8_0 is close to `tg128` for Q4_K_M multiplied by (Q4 size / Q8 size). Decode speed follows **bytes read per token**.
* `pp` changes much less between Q4_K_M and Q8_0, because prefill is limited by compute, not by bytes.
* Divide your Mac's bandwidth (table in section 10) by the file size. `tg128` should be about 60-80% of that ceiling.

### 🧪 Try it yourself: llama-server prompt cache

💻 **Mac.** About 10 minutes. Uses the model from the previous lab.

```bash
llama-server -m models/Qwen2.5-7B-Instruct-Q4_K_M.gguf -c 8192 -np 1 --port 8081
```

```python
# llama_cache.py: same 3,000-token prefix twice; read timings and tokens_cached
import requests

PREFIX = "You are the local0 assistant. Company handbook follows. " + " handbook" * 3000
for q in ["What is the leave policy?", "Who approves expenses?"]:
    r = requests.post("http://localhost:8081/completion",
                      json={"prompt": PREFIX + "\nQ: " + q + "\nA:", "n_predict": 16, "cache_prompt": True}).json()
    t = r.get("timings", {})
    print(f"cached={r.get('tokens_cached')}  prompt_n={t.get('prompt_n')}  "
          f"prompt_ms={t.get('prompt_ms', 0):.0f}  decode_tok/s={t.get('predicted_per_second', 0):.1f}")
```

Expected: the first request processes about 3,000 prompt tokens and `prompt_ms` is in the seconds range on most Macs. The second request processes only the last few tokens (`prompt_n` small) and `prompt_ms` drops to tens of milliseconds.

**What to notice:**

* On a Mac, prefill is the slow part for long prompts. A prompt cache matters even more here than on an H100.
* Change one word at the **start** of `PREFIX` between the two calls. The cache misses. This is the same "stable content first" rule as in vLLM.

---

## 9. Ollama and MLX

### Picture it

If llama.cpp is the home kitchen, Ollama is a meal-kit service on top of it: it orders the kits (model files), keeps the fridge stocked, and puts food away when nobody eats. MLX is a set of kitchen tools made by Apple for its own kitchens.

### Ollama: a wrapper with a model manager

**Ollama** wraps a llama.cpp-based engine (built on ggml). It adds a model registry (`ollama pull qwen3:4b`), automatic load and unload, a Modelfile format, and an HTTP API on port 11434 (native `/api/chat` and OpenAI-compatible `/v1`). You already used it in [Hands-on: Local LLM Lab](../ai-engineering/hands-on-local.md). The server-level settings map to engine concepts you now know:

| Ollama setting | Engine concept |
|---|---|
| `OLLAMA_NUM_PARALLEL` | parallel slots (llama.cpp `-np`), each with its own KV cache |
| `num_ctx` (per request option) or `OLLAMA_CONTEXT_LENGTH` | context size, which sizes the KV cache |
| `OLLAMA_FLASH_ATTENTION=1` | flash attention kernels |
| `OLLAMA_KV_CACHE_TYPE=q8_0` | KV cache quantization (needs flash attention), about half the KV memory of `f16` |
| `OLLAMA_KEEP_ALIVE` | how long a model stays loaded after the last request (cold start vs memory) |
| `OLLAMA_MAX_LOADED_MODELS` | how many models share memory at once |

A common surprise: Ollama's default context depends on the memory it can use: 4k tokens below 24 GiB, 32k for 24-48 GiB, 256k from 48 GiB (current docs; older versions used 2k-4k). Run `ollama ps` and read the CONTEXT column. If local0 sends a 6,000-token RAG prompt to a model loaded with a 4k context, Ollama truncates the prompt with no error. Always set `num_ctx` on purpose and check `prompt_eval_count`.

### MLX: Apple's own array framework

**MLX** is an array framework from Apple machine learning research, made for Apple silicon and unified memory. **mlx-lm** runs and fine-tunes LLMs with it. On many Macs, MLX decode speed is close to or a bit higher than llama.cpp for the same model and bit width. Measure it on your machine.

```bash
pip install -U mlx-lm
mlx_lm.generate --model mlx-community/Qwen2.5-7B-Instruct-4bit \
  --prompt "Explain prefill vs decode in two sentences." --max-tokens 100
# OpenAI-compatible server:
mlx_lm.server --model mlx-community/Qwen2.5-7B-Instruct-4bit --port 8082
```

`mlx_lm.generate` prints prompt tokens per second, generation tokens per second and peak memory at the end.

### 🧪 Try it yourself: llama.cpp vs MLX vs Ollama on your Mac

💻 **Mac.** About 20 minutes. Run the same model at about the same bit width on three stacks.

1. llama.cpp: `llama-bench -m models/Qwen2.5-7B-Instruct-Q4_K_M.gguf -p 512 -n 128`
2. MLX: the `mlx_lm.generate` command above, with a prompt of about 500 tokens.
3. Ollama: `ollama run qwen2.5:7b --verbose` and ask the same question. Read `prompt eval rate` and `eval rate`.

Write a table:

| Stack | Quant | Prefill tok/s | Decode tok/s | Peak memory |
|---|---|---|---|---|
| llama.cpp | Q4_K_M | | | |
| MLX | 4-bit | | | |
| Ollama | Q4_K_M (default tag) | | | |

**What to notice:**

* Ollama and llama.cpp should be close, because Ollama uses a ggml-based engine.
* "4-bit" is not one thing. MLX 4-bit (group size 64 by default) and `Q4_K_M` use different bits per weight, so the file sizes differ a little. Compare decode speed **per GB read**, not only per model name.
* None of these stacks is built for 100 concurrent users. That is the job of vLLM and SGLang on a GPU.

---

## 10. Why Mac unified memory changes the maths

### Picture it

![Mac unified memory](../assets/boards/inference/inf-sglang-and-local-mac-memory.png)

On a PC with an NVIDIA card, the GPU has its own small, very fast memory (VRAM). An RTX 4090 has 24 GB at about 1 TB/s. If a model does not fit, some layers stay in system RAM. Each token must then cross PCIe (about 32 GB/s for PCIe 4.0 x16), and speed collapses.

On Apple silicon, the CPU and GPU share **one** memory pool on the same package (unified memory). There is no separate VRAM, and no copy over PCIe. The pool is large: up to 128 GB on an M5 Max, up to 512 GB on an M3 Ultra. But its bandwidth is lower than a high-end NVIDIA card. In the kitchen analogy: a Mac has a huge pantry, with a slower walk.

### The numbers

Apple silicon memory bandwidth (approx, from Apple specs; the bigger chips have two bins, two versions of one chip with different speeds):

| Chip | Bandwidth (GB/s) | Max memory |
|---|---|---|
| M1 / M1 Pro / M1 Max / M1 Ultra | 68 / 200 / 400 / 800 | 16 / 32 / 64 / 128 GB |
| M2 / M2 Pro / M2 Max / M2 Ultra | 100 / 200 / 400 / 800 | 24 / 32 / 96 / 192 GB |
| M3 / M3 Pro / M3 Max / M3 Ultra | 100 / 150 / 300-400 / 819 | 24 / 36 / 128 / 512 GB |
| M4 / M4 Pro / M4 Max | 120 / 273 / 410-546 | 32 / 64 / 128 GB |
| M5 / M5 Pro / M5 Max | 153 / 307 / 460-614 | 32 / 64 / 128 GB |
| (compare) RTX 4090 / L4 / H100 SXM | ~1,008 / ~300 / ~3,350 | 24 / 24 / 80 GB |

Two consequences:

1. **Capacity:** a Mac can hold models that no single consumer GPU can. Llama-3.1-70B at Q4_K_M is about 42 GB. It fits in a 64 GB Mac. It does not fit in a 24 GB RTX 4090.
2. **Speed:** decode speed ≈ bandwidth / bytes per token. The 70B model at Q4_K_M on an M4 Max (546 GB/s): 546 / 42 ≈ 13 tokens/s ceiling. On an M4 Pro (273 GB/s): about 6.5 tokens/s. Usable for chat, slow for an agent that writes a lot.

Prefill is a different story. Prefill is compute-bound, and Mac GPUs have much less compute than a data-center GPU. So a long prompt (a big RAG context, an agent's tool list) takes much longer to prefill on a Mac than on an L4 or H100. Apple says the M5 generation adds neural accelerators in each GPU core and gives over 4x the peak GPU compute for AI compared with M4, which helps prefill most. Measure it with `llama-bench -p`.

macOS also limits how much unified memory the GPU may use by default (a large part of the RAM, not all of it). Advanced users raise it with `sudo sysctl iogpu.wired_limit_mb=<MB>`. Leave enough memory for macOS and your apps.

### 🧪 Try it yourself: predict your Mac's decode speed

🧮 **Python, pen and paper.**

```python
# mac_ceiling.py: decode ceiling = bandwidth / bytes read per token
BW = {"M1": 68, "M1 Pro": 200, "M2": 100, "M3 Pro": 150, "M4": 120, "M4 Pro": 273,
      "M4 Max": 546, "M5": 153, "M5 Pro": 307, "M5 Max": 614}
MODELS = {"Qwen3-4B Q4_K_M": 2.5, "Qwen2.5-7B Q4_K_M": 4.7, "Llama-3.1-8B Q8_0": 8.5,
          "Llama-3.1-70B Q4_K_M": 42.5}   # GB, approx file size

chip = "M4 Pro"            # put your chip here (Apple menu > About This Mac)
for name, gb in MODELS.items():
    ceiling = BW[chip] / gb
    print(f"{name:24s} ceiling {ceiling:6.1f} tok/s   realistic ~{0.6*ceiling:5.1f}-{0.8*ceiling:5.1f}")
```

**What to notice:**

* Compare the "realistic" range with your `llama-bench` `tg128` result. If you are far below, check that the model runs on the GPU (Metal), not the CPU.
* The KV cache is also read every step. At long contexts, add KV bytes to the model bytes (see [KV Cache Math](kv-cache.md)). The ceiling drops as the conversation grows.

---

## 11. How this connects to local0

### Picture it

Kettle's laptop mode and your own local0 project are the same machine. A small local model answers what it can. When a question is too long, too slow or too hard, the router does not guess: it returns HTTP 424, and the gateway sends the question to a cloud model, if the customer allows it.

![Laptop mode: local first, 424 to escalate](../assets/boards/inference/inf-sglang-and-local-laptop-mode.png)

### How it works

local0 is your FastAPI RAG router behind a Gravitee gateway. It runs a small Qwen3 model through Ollama on your Mac. When the local model should not answer, local0 returns **HTTP 424 (Failed Dependency)**, and the gateway reroutes the request to a cloud model. This lesson gives you the inference-level reasons to return 424, with numbers instead of guesses.

```text
client -> Gravitee gateway -> local0 (FastAPI)
                                 │
                                 ├─ small, short, in-scope  -> Ollama (Qwen3, local)  -> 200
                                 │
                                 └─ too long / too slow / low confidence -> 424
                                                         │
                         gateway policy on 424 ──────────┴──> cloud model (Claude, GPT) -> 200
```

Inference-level escalation rules, each one tied to a concept in this lesson:

| Rule | Concept | How to measure it |
|---|---|---|
| Prompt tokens > local `num_ctx` minus room for the answer | Context size sizes the KV cache; Ollama truncates silently. The default context depends on memory (4k below 24 GiB, 32k for 24-48 GiB, 256k from 48 GiB), so set `num_ctx` on purpose | Count tokens before the call; check `prompt_eval_count` after; read CONTEXT in `ollama ps` |
| Predicted TTFT > budget | Prefill on a Mac is slow | `predicted_ttft = prompt_tokens / pp_rate` from your `llama-bench` run |
| Predicted answer time > budget | Decode speed ≈ bandwidth / model size | `max_tokens / tg_rate` |
| All local slots busy | `OLLAMA_NUM_PARALLEL` slots, queue grows | Track in-flight requests in local0 |
| Output failed the JSON schema | Constrained decoding, or a validation step | `json.loads` + schema check; or use Ollama's `format` field with a JSON schema |
| Low answer confidence or low eval score | Quality, not speed | rinne-style eval scores on a holdout set (see [Capstone: local0 v2 Router](capstone-router.md)) |

A small sketch of the speed rules (the rates are placeholders; put in your own `llama-bench` numbers):

```python
# local0_budget.py: decide local vs 424 from measured prefill/decode rates
PP_RATE = 600.0     # prefill tok/s on your Mac for this model (from llama-bench pp2048) - example value
TG_RATE = 35.0      # decode tok/s (from llama-bench tg128) - example value
NUM_CTX = 8192

def route(prompt_tokens: int, max_tokens: int, ttft_budget_s=1.5, total_budget_s=8.0) -> int:
    if prompt_tokens + max_tokens > NUM_CTX:
        return 424                                   # does not fit the local KV cache
    ttft = prompt_tokens / PP_RATE
    total = ttft + max_tokens / TG_RATE
    if ttft > ttft_budget_s or total > total_budget_s:
        return 424                                   # too slow locally, let the gateway escalate
    return 200                                       # answer locally

assert route(500, 200) == 200          # short RAG question
assert route(6000, 200) == 424         # 6k-token context: ~10 s prefill at 600 tok/s
assert route(9000, 100) == 424         # does not fit num_ctx
print("ok")
```

Two more connections:

* **Prompt layout for the local cache:** put the RAG system prompt and stable instructions first, and the retrieved chunks and the question last. Then the llama.cpp/Ollama slot cache reuses the system prompt on every call.
* **Same rules in the cloud:** when the gateway escalates, the cloud provider's prompt cache works the same way. A stable prefix lowers TTFT and cost on both sides (see [Lab: Agent Workloads & Prefix Caching](agent-workloads.md)).

> 🙋 **Question:** *"Why not run vLLM on my Mac instead of Ollama?"*
>
> vLLM and SGLang are built for NVIDIA and AMD data-center GPUs and many concurrent users. Apple silicon support for vLLM exists only as experimental or community plugins. SGLang has an experimental MLX/MPS backend. For one user on a Mac, llama.cpp, Ollama and MLX are the right tools: they read GGUF or MLX files, they use Metal well, and they start in seconds. Use vLLM or SGLang on a rented GPU when you need many users or want to learn the server internals.

---

## How the story ends

You answer both asks with what this lesson taught.

**Ask 1: JSON that never breaks.** You put Kettle Agent's tool calls behind constrained decoding. On SGLang the grammar backend is xgrammar by default; on vLLM it is chosen per request. Each tool gets a JSON schema, sent as `response_format`. At every step the engine masks every token that would break the schema, so the model can only pick legal tokens. In the lab, `json.loads` never fails, even at `temperature=1.0`. A prompt that only says "answer in JSON" has no such guarantee. Jump-forward writes the forced parts (like `"name": "`) with no model call, so the guarantee is cheap. You also tell the team the limit: the format is guaranteed, the content is not. The tool arguments still need an eval.

**Ask 2: a laptop mode with a cloud fallback.** You pick the local stack for one user per machine: llama.cpp (or Ollama on top of it, or MLX) with a 4-bit file such as `Q4_K_M`. You predict the speed before you test it. On an M4 Pro (273 GB/s), Qwen2.5-7B at `Q4_K_M` (about 4.7 GB) has a decode ceiling of about 273 / 4.7 ≈ 58 tokens/s, so about 35-46 tokens/s in practice. You put the stable system prompt first, so the slot's prompt cache skips its prefill on every call. Then you copy the local0 rules into the laptop mode: if the prompt does not fit `num_ctx`, or the predicted TTFT or total time is over budget, or no slot is free, or the output fails the schema, the router returns 424. The gateway escalates to a cloud model only where the customer's policy allows it. A short question stays on the laptop. A 6,000-token context (about 10 s of prefill at 600 tok/s) goes to the cloud, with a reason you can measure.

Kettle now has two engines in the data center and one on the laptop. Next, the finance team finds a surprise on the bill. That is [Lesson 7](agent-workloads.md).

---

## 🛠️ Build it

This lesson feeds two projects.

**Part 2 project (engines):** the SGLang half of the vLLM vs SGLang benchmark. Keep the SGLang server command, version and results in the same repo as the vLLM results (layout in [vLLM Deep Dive](vllm.md)). The full agent-workload comparison is in [Lab: Agent Workloads & Prefix Caching](agent-workloads.md).

**Local angle (for local0):** a measured table of your Mac, used by the local0 router to decide when to return 424:

```text
results/local-mac.md
| date | Mac chip | RAM | stack (llama.cpp/MLX/Ollama) + version | model | quant | file GB | pp512 tok/s | pp2048 tok/s | tg128 tok/s | ceiling (BW/GB) | % of ceiling |
|------|----------|-----|----------------------------------------|-------|-------|---------|-------------|--------------|-------------|-----------------|--------------|
```

Chart to draw: **decode tok/s vs file size (GB)** for Q4_K_M, Q5_K_M, Q8_0 (and F16 if it fits), with the line `bandwidth / size` drawn on top. The points should follow the line. That one chart proves "decode is bandwidth-bound" on your own hardware.

---

## ✅ Check yourself

1. What does each edge of SGLang's radix tree hold, and what gets evicted first?
<details><summary>Answer</summary>
Each edge holds a sequence of tokens and their KV cache. SGLang evicts leaves with a reference count of zero (no running request uses them), in least-recently-used order. Nodes in use are locked. The shared root prefix stays the longest because new requests keep touching it.
</details>

2. A prompt shares its first 1,000 tokens with a cached prompt. How many tokens can vLLM reuse, and how many can SGLang (default page size) reuse?
<details><summary>Answer</summary>
vLLM: 992 (62 full 16-token blocks). SGLang with page size 1: all 1,000.
</details>

3. What does the `lpm` schedule policy do, and what is its risk?
<details><summary>Answer</summary>
Longest prefix match sorts waiting requests by how much of their prompt is already in the radix tree, so cached prefixes are used before they are evicted. The risk is unfairness: requests with no shared prefix can wait a long time.
</details>

4. Why does constrained decoding guarantee valid JSON, and what does it not guarantee?
<details><summary>Answer</summary>
At each step the engine masks every token that would break the grammar, so the model can only sample legal tokens. It does not guarantee that the content is true or correct, only that the format is valid.
</details>

5. What is jump-forward in a compressed FSM?
<details><summary>Answer</summary>
Chains of state-machine transitions with only one legal path (for example a fixed JSON key) are merged. The engine appends all those forced tokens at once without running the model for each one.
</details>

6. Read the name `Q4_K_M`. Why is its average above 4 bits per weight?
<details><summary>Answer</summary>
4-bit K-quant with the medium mix. Blocks of weights share scales, which cost extra bits, and the medium mix keeps some sensitive tensors at a higher type such as Q6_K. The average is about 4.8-4.9 bits per weight.
</details>

7. Your M4 Pro (273 GB/s) runs an 8B model at Q8_0 (~8.5 GB). What decode speed do you expect, and what changes if you use Q4_K_M?
<details><summary>Answer</summary>
Ceiling 273 / 8.5 ≈ 32 tokens/s, so about 19-26 tokens/s in practice. Q4_K_M (~4.9 GB) raises the ceiling to about 56 tokens/s, so roughly 1.7x faster decode. Prefill speed changes much less.
</details>

8. Name three inference-level reasons for local0 to return HTTP 424.
<details><summary>Answer</summary>
The prompt plus answer does not fit the local context (KV cache); predicted TTFT from prompt length and measured prefill rate is over budget; all local slots are busy. Others: predicted total time over budget, output failed schema validation, low eval confidence.
</details>

---

## 🎯 Interview angle

**What they probe:**

* "Compare PagedAttention and RadixAttention." Strong answer: both page the KV cache; vLLM finds shared prefixes by chained block hashes over full 16-token blocks; SGLang keeps a radix tree with page size 1, evicts unused leaves by LRU, and can schedule by longest prefix match. In practice the hit rate depends more on prompt layout and routing than on the engine.
* "How would you make tool-call JSON reliable at scale?" Constrained decoding with a grammar backend (xgrammar), jump-forward for forced tokens, a schema per tool, plus validation and an eval for content quality.
* "vLLM or SGLang for our product?" Do not pick from memory. Name the workload features that matter (prefix sharing, structured output, model and hardware, ecosystem), then describe a fair benchmark: same model, dtype, lengths, memory, client, and goodput at your SLO.
* "Why is a Mac good or bad for local LLMs?" Unified memory gives capacity (70B fits in 64 GB), but bandwidth sets decode speed (273-614 GB/s on Pro/Max chips vs ~3.35 TB/s on an H100), and low compute makes long prefills slow.
* "Explain Q4_K_M." Block-wise 4-bit K-quant, medium mix, about 4.85 bits per weight, the usual default for local use.

**Strong answer shape:** mechanism -> number -> trade-off -> how you would measure it. Example: "On a Mac, decode is about bandwidth over model bytes: an 8B model at Q4_K_M is about 4.9 GB, so an M4 Pro at 273 GB/s tops out near 56 tokens/s. Prefill is compute-bound and slow, so for long RAG prompts I would return 424 and let the gateway escalate once predicted TTFT passes the budget."

---

## 📚 Go deeper

* Zheng et al., *SGLang: Efficient Execution of Structured Language Model Programs*, NeurIPS 2024. arXiv: [2312.07104](https://arxiv.org/abs/2312.07104). RadixAttention, the frontend language, compressed FSM.
* LMSYS blog, *Fast and Expressive LLM Inference with RadixAttention and SGLang* (January 2024).
* LMSYS blog, *Fast JSON Decoding for Local LLMs with Compressed Finite State Machine* (February 2024).
* Dong et al., *XGrammar: Flexible and Efficient Structured Generation Engine for Large Language Models*, 2024. arXiv: [2411.15100](https://arxiv.org/abs/2411.15100).
* Character.AI blog, *Optimizing AI Inference at Character.AI* (2024): inter-turn KV caching, sticky sessions, multi-query attention, cross-layer KV sharing.
* SGLang docs: [Server Arguments](https://docs.sglang.io/advanced_features/server_arguments.html), [Structured Outputs](https://docs.sglang.io/advanced_features/structured_outputs.html), and the bench serving guide.
* llama.cpp: the [llama-server README](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md), and the GGUF specification in the ggml repository.
* Apple MLX: the `ml-explore/mlx` and `ml-explore/mlx-lm` repositories on GitHub.
* Next: [Lab: Agent Workloads & Prefix Caching](agent-workloads.md) puts vLLM and SGLang under the same agent traffic.
