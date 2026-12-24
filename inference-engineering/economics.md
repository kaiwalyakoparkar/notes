# Lesson 18: Agent Inference Economics

**Part 5: Going deeper** · about 6-8 hours (3 h reading and arithmetic, 2 h labs, 2-3 h writing your outlines) · [previous lesson](papers.md) · [next lesson](interview-prep.md)

> **Back to:** [Latency & Cost Metrics](metrics.md) defines cost per 1M tokens and goodput. [KV Cache Math](kv-cache.md) gives bytes per token. [Agent Workloads & Prefix Caching](agent-workloads.md) measures cache hits. [The Inference Gateway](gateway.md) is where budgets and routing live. [MCP: Tools & Agents](../ai-engineering/mcp.md) explains what a tool schema is. This lesson turns all of it into money, and into the two blogs and one talk that are the Part 5 project.

## The story

It is budget season at Kettle. Kettle Agent, the coding agent, runs easy turns on Kettle's own GPUs and sends hard turns to the Claude API, like the local0 v2 router from the [Lesson 14 capstone](capstone-router.md). The API invoice went up again. The team also connected more MCP servers last sprint, and the invoice went up more.

The CFO books 30 minutes with you and asks two questions. *"What does one Kettle Agent task cost?"* And: *"Why does adding MCP servers raise the bill, when nobody uses most of those tools?"* A third question follows, as it always does: *"Would it be cheaper to run everything on our own GPUs?"*

The CFO does not want "it depends". The CFO wants a number per task, the reason it grows, and a rule for when self-hosting wins. In this lesson you turn tokens into GPU-seconds and dollars. Then you turn your answers into two blog posts and a conference talk: the Part 5 project.

![The CFO asks](../assets/boards/inference/inf-economics-story.png)

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| Turn | one request to the model and its reply | one course of a meal |
| Task | all the turns needed to finish one job | the whole meal |
| Input-heavy | far more tokens go in than come out | a guest who reads the full menu aloud before each bite |
| Prompt caching | the provider keeps the KV cache of your prompt start for a few minutes, and charges less to reuse it | a notebook left on the shelf for the next course |
| Cache write | the first time a prefix is stored; priced above normal input | writing a new notebook and renting shelf space |
| Cache read (hit) | reusing a stored prefix; priced far below normal input | picking the notebook back up |
| Utilisation | the share of paid GPU time that does useful work | how many hours per night the stove is really cooking |
| Crossover | the volume where self-hosting and the API cost the same | the point where buying a car beats taking taxis |
| GPU-second | one GPU busy for one second; a unit of compute cost | one second of stove time |
| MCP tool schema | the name, description and parameter list of one tool, sent to the model | one page of the menu |
| Token burn | tokens you pay for on every turn that do no new work | reading the same menu aloud at every course |
| Tool search / lazy loading | send only the few tools the model needs for this turn | hand over the soup page, not the whole menu |
| Cost per solved task | money spent divided by tasks that really succeeded | price per meal that the guest actually ate |

## What you will be able to do

- Compute the cost of one agent task from tokens per turn, turns and price, with and without prompt caching.
- Explain why agents are input-heavy, and why total input grows with the **square** of the number of turns.
- Decide API vs self-host with arithmetic: GPU $/h, utilisation, tokens/s, and the quality trap.
- Translate MCP tool schemas into tokens, GPU-seconds and dollars at scale, and name five fixes in order of effort.
- Write two deep blog outlines and a conference talk proposal on this topic, with the charts each one needs.

All API prices in this lesson come from the Claude API pricing page (Dec 2026). Prices change often: **check current prices** before you publish a number. GPU prices are approx rental prices (late 2026, check current).

---

## Section 1: unit economics of an agent task

### The formula

**Picture it.** A taxi meter has three rates: a flag fee, a price per kilometre, and a price per minute of waiting. An agent bill also has a few rates, and each token falls into one of them. Add up tokens × rate for every turn, and you have the cost of the ride.

![Five price tags for the same token](../assets/boards/inference/inf-economics-price-tags.png)

**How it works.** A **turn** is one request to the model: the agent sends the whole context, the model returns some text or a tool call. A **task** is all the turns needed to finish one job (fix a bug, answer a customer, finish a call).

```text
cost(task) = sum over turns of:
      uncached_input_tokens x input_price
    + cache_write_tokens    x cache_write_price
    + cache_read_tokens     x cache_read_price
    + output_tokens         x output_price
```

Price table (Claude API docs, Dec 2026, per 1M tokens):

| Model | Input | 5-min cache write | Cache read (hit) | Output |
|---|---|---|---|---|
| Claude Opus 5.5 / 5.6 | $4 | $5 | $0.20 | $20 |
| Claude Sonnet 5.5 / 5.6 | $2 | $2.50 | $0.10 | $10 |
| Claude Haiku 5.5 (prompts ≤ 100k tokens) | $0.10 | $0.125 | $0.01 | $0.50 |

Three things to see in this table before any arithmetic:

1. **Output costs 5 times input.** Each output token needs one full decode step. Input tokens are processed in parallel during prefill, which uses the GPU far better (see [GPU Basics](gpu-basics.md)).
2. **A cache read costs 1/20 of normal input** on these models (0.05×; other models use 0.025× or 0.1×). On a cache hit the provider skips prefill compute for that prefix and only keeps the KV cache in memory.
3. **A cache write costs 1.25× input** (5-minute cache) or 2× (1-hour cache). Storing KV cache uses memory, so the provider charges for it. The 5-minute cache pays for itself after one read.

### Why agents are input-heavy

**Picture it.** A guest who must read the whole menu, plus a transcript of every earlier course, out loud before each new bite. Course 40 takes much longer to order than course 1.

A chat user sends a short question and reads a long answer. An agent is the opposite. At every turn it re-sends the whole history: the system prompt, the tool schemas, every earlier message, every earlier tool result. The model then writes a short tool call.

If the context starts at `B` tokens and grows by `d` tokens per turn, then over `T` turns:

```text
input at turn t   = B + d x (t - 1)
total input       = T x B + d x T x (T - 1) / 2      <- grows with T squared
total output      = T x o                             <- grows with T
```

Double the number of turns and the input bill roughly **quadruples** (for long sessions). This is why long agent sessions are expensive, and why every coding agent compacts or summarises its context when it gets long.

![An agent session is mostly re-read input](../assets/boards/inference/inf-economics-agent-tokens.png)

![Twice the turns, more than 3.5 times the input](../assets/boards/inference/inf-economics-quadratic.png)

> 🙋 **Question:** *"Why does the agent re-send everything? Can the model not remember the last turn?"*
>
> The model itself has no memory between requests. Each request is a fresh forward pass over the tokens it receives. The "memory" is the KV cache, and on an API it lives only on the provider's GPU servers for a short time. Prompt caching is how the provider keeps that notebook (the KV cache) on the shelf for a few minutes, so the next turn reads it instead of writing it again. You still send the full text every time; you only pay less for the part that is already in the notebook.

### Worked example 1: a 40-turn Claude Code session

Assumptions (approx, for a medium-size bug fix): the system prompt plus tool definitions are 20,000 tokens. Each turn adds approx 3,000 tokens of tool results (file reads, test output, grep results) and 600 tokens of model output.

```text
turns T = 40, B = 20,000, growth per turn d = 3,000 + 600 = 3,600

input at turn 40     = 20,000 + 39 x 3,600 = 160,400  (approx 164k context at the end)
total input          = 40 x 20,000 + 3,600 x 40 x 39 / 2 = 800,000 + 2,808,000 = ~3.6M tokens
total output         = 40 x 600 = 24,000 tokens
input : output       = ~150 : 1
```

Now price it (the script below does the per-turn sum exactly):

| Model | No caching | With prompt caching | Saving |
|---|---|---|---|
| Sonnet 5.5 | $7.46 | $0.99 | 87% |
| Opus 5.5 | $14.91 | $1.97 | 87% |

With caching, each turn pays the cache-read price for everything it already sent before, and the write price only for the new 3,600 tokens.

Real-life consequences you have already felt:

- **Why Claude Code's first answer on a huge repo is slow.** The first turn has nothing cached. If it reads 100k tokens of context, the provider must prefill all of it before the first token. On a self-hosted 70B model, 100k tokens is approx 1.4 × 10^16 FLOPs for the linear layers alone (2 × 70B × 100k), which takes several seconds even on 4× H100. The second turn reuses the cache and starts much faster.
- **Why a 5-minute coffee break makes the next turn slower and more expensive.** The 5-minute cache expired. The next turn writes the whole prefix again at 1.25× and prefills it again.
- **Why agents compact context.** Without compaction, turn 80 would carry approx 300k tokens, and the session cost grows quadratically.

### Worked example 2: a support agent in a Black Friday rush

Assumptions: system prompt 2,500 tokens, tool schemas 3,000 tokens (order lookup, refund, shipping status), 6 turns per conversation, each turn adds 3,000 tokens of retrieved help-centre text plus an 80-token user message, 250 tokens of output per turn. 500,000 conversations per month in normal months.

| Model | Input per conversation | Cost per conversation, no cache | With caching | 500k conversations / month, with caching |
|---|---|---|---|---|
| Haiku 5.5 | ~101k tokens (68:1 input:output) | $0.0109 | $0.0047 | ~$2,330 |
| Sonnet 5.5 | ~101k tokens | $0.218 | $0.086 | ~$42,800 |

What the numbers say:

- Model choice is an 18-20× cost lever here. Prompt caching is a 2.3-2.5× lever. Both are large.
- The input total assumes that each turn keeps its retrieved text in the history. Turn 6 carries all 6 retrieved blocks.
- The RAG text changes every turn, so it is "new input" every time. **Layout matters:** put the stable parts (system prompt, tools) first, the history next, and the new retrieved text last, so the prefix stays cacheable.
- On Black Friday, traffic is approx 5-10 times normal for a few days. With an API, cost scales with traffic and capacity is the provider's problem (subject to your rate limits). With self-hosting, you must have the GPUs ready before the rush, because cold start for a big model takes minutes ([TensorRT-LLM & Distributed Serving](tensorrt-and-distributed.md)). This is exactly the local0 pattern: serve normal traffic locally, and let the gateway send overflow (HTTP 424 or 429) to a cloud API.

### Worked example 3: a voice agent

Assumptions: a 5-minute phone call, a turn every approx 12 seconds (25 turns), a 1,500-token system prompt, approx 40 tokens per user utterance, approx 60 tokens per spoken reply.

| Model | Input per call | LLM cost per call, with caching | LLM cost per minute |
|---|---|---|---|
| Haiku 5.5 | ~67,500 tokens | ~$0.0019 | ~$0.0004 |
| Sonnet 5.5 | ~67,500 tokens | ~$0.031 | ~$0.006 |

The LLM is usually **not** the expensive part of a voice agent. Speech-to-text and text-to-speech are priced per minute or per character, and they often cost more than the LLM tokens (check your vendors' prices). The hard constraint is **latency**: a natural conversation needs the reply to start within approx 300-800 ms after the user stops speaking. That budget forces choices that cost money: a model close to the user (same region, or self-hosted next to the speech models), low GPU utilisation to avoid queueing, and speculative decoding at low batch size. For voice, you buy latency, not tokens. See the voice system design in [Interview Prep](interview-prep.md).

### 🧪 Try it yourself: a cost calculator for your own agent

🧮 **Python** (no dependencies). Change the numbers to match a real Claude Code session: `/cost` or the usage panel shows your token counts.

```python
# agent_cost.py - cost of one agent task, with and without prompt caching
PRICES = {  # $ per 1M tokens, Claude API docs Dec 2026 - check current prices
    "opus-5.5":   dict(inp=4.00, write=5.00,  hit=0.20, out=20.0),
    "sonnet-5.5": dict(inp=2.00, write=2.50,  hit=0.10, out=10.0),
    "haiku-5.5":  dict(inp=0.10, write=0.125, hit=0.01, out=0.50),   # only for prompts <= 100k tokens
}

def task_cost(base, new_per_turn, out_per_turn, turns, p):
    ctx, total_in, nocache, cache = base, 0, 0.0, 0.0
    for t in range(turns):
        total_in += ctx
        nocache += ctx * p["inp"] / 1e6 + out_per_turn * p["out"] / 1e6
        new = base if t == 0 else new_per_turn + out_per_turn   # last reply + new tool output
        cache += (ctx - new) * p["hit"] / 1e6 + new * p["write"] / 1e6 + out_per_turn * p["out"] / 1e6
        ctx += new_per_turn + out_per_turn
    return total_in, turns * out_per_turn, nocache, cache

for name, p in PRICES.items():
    tin, tout, nc, c = task_cost(base=20_000, new_per_turn=3_000, out_per_turn=600, turns=40, p=p)
    print(f"{name:11s} input {tin:>9,}  output {tout:>6,}  no cache ${nc:6.2f}  cached ${c:6.2f}")
```

Expected output:

```text
opus-5.5    input 3,608,000  output 24,000  no cache $ 14.91  cached $  1.97
sonnet-5.5  input 3,608,000  output 24,000  no cache $  7.46  cached $  0.99
haiku-5.5   input 3,608,000  output 24,000  no cache $  0.37  cached $  0.07
```

**What to notice:**

- The Haiku line is too low. Haiku 5.5 prices apply only to prompts up to 100k tokens; above that, every price is 5 times higher. The context at turn t is 20,000 + (t-1) × 3,600 tokens, so this session first passes 100k tokens at turn 24. Add that rule to the loop as an exercise.
- Change `turns` from 40 to 80. The input total goes from approx 3.6M to approx 13M: more than 3.5 times, for 2 times the turns. That is the T² term.
- Change `new_per_turn` from 3,000 to 10,000 (an agent that reads whole files). The cached cost grows fast, because cache writes are priced at 1.25×.
- Output is 24,000 tokens, under 1% of all tokens, but on the cached Sonnet run it is approx $0.24 of $0.99. Once caching works, output becomes a big share of the bill.

### API vs self-host: the crossover

**Picture it.** Taxis (the API) charge per trip. Your own car (self-hosting) costs the same every month, whether it drives or stands in the garage. The car wins only if you drive a lot, and only if it can do the trips you need.

Self-hosting turns a per-token cost into a per-hour cost. The GPU costs the same whether it is busy or idle. So the one number that decides everything is **utilisation**: the share of paid GPU time that does useful work.

```text
self-host cost per 1M tokens = GPU $/h / (tokens per second x 3,600 x utilisation) x 1,000,000
```

**Example A: an 8B model on 1× H100 at $2.50/h** (approx, late 2026, check current).

```text
prefill: 2 x 8B = 16 GFLOP per token; at ~50% of 989 TFLOPS -> ~31,000 input tokens/s
decode : ~2,500-6,000 output tokens/s at high concurrency, short contexts (measure yours in first-benchmark.md)

at 100% utilisation:  input ~$0.022 per 1M,  output ~$0.28 per 1M (2,500 tok/s) / ~$0.14 (5,000 tok/s)
at  40% utilisation:  input ~$0.056 per 1M,  output ~$0.69 per 1M (2,500 tok/s) / ~$0.35 (5,000 tok/s)
```

Compare with Haiku 5.5 at $0.10 input / $0.50 output, and $0.01 for cached input. The result is close to break-even. Self-hosted uncached input (~$0.06) is cheaper than Haiku's uncached input ($0.10), but not its cached input ($0.01). Output cost depends on your measured decode throughput. At 2,500 tok/s it is $0.69 (more than Haiku's $0.50); at 5,000 tok/s it is ~$0.35 (less). Utilisation, cache-hit rate and quality decide it. Measure them before you argue for self-hosting on cost.

**Example B: a 70B model in FP8 on 2× H100 at $5/h, for agent turns** (30k context, 27k cached, 3k new, 500 output).

```text
prefill of 3k new tokens: 2 x 70B x 3,000 = 4.2e14 FLOPs / (2 GPUs x 1,979 TFLOPS FP8 x 40%) = ~0.27 s
                          (linear layers only; attention of 3k new tokens over the 30k context adds
                           ~4 x 80 x 3,000 x 28,500 x 8,192 = ~2.2e14 FLOPs -> prefill ~0.4 s; left out below)
decode of 500 tokens at batch 14 (the KV memory limit: (0.9 x 160 - 70 - ~4 GB) / 4.9 GB = ~14)
  step = (70 GB + 14 x 4.9 GB) / 6.7 TB/s = ~21 ms -> ~680 tokens/s -> 500 tokens = ~0.74 replica-s
  (each step reads the weights plus ~4.9 GB of FP8 KV cache per request)
replica time per turn  ~1.0 s  -> ~3,600 turns per hour at 100%

cost per turn:  100% utilisation ~$0.0014,   40% utilisation ~$0.0035
Sonnet 5.5 API per turn:  3k x $2.50 + 27k x $0.10 + 500 x $10  (per 1M)  = ~$0.0152
Haiku 5.5 API per turn:                                                  = ~$0.0009

fixed cost per replica per month = $5 x 730 h = $3,650
crossover vs Sonnet  = $3,650 / $0.0152 = ~240,000 turns per month
capacity at 40% util = ~1.05M turns per month per replica
```

![API vs self-host](../assets/boards/inference/inf-economics-crossover.png)

Read the chart carefully. Against Sonnet, self-hosting a 70B model wins above approx 240k turns per month **if the 70B model solves the same tasks**. Usually it does not. A cheaper model that needs 2 more turns, or fails 20% more tasks, can cost more per **solved** task. Against Haiku, self-hosting never wins on token cost in this example.

The full decision has more terms than the GPU bill:

| Factor | Pushes toward API | Pushes toward self-host |
|---|---|---|
| Volume | low or spiky | high and steady (utilisation > approx 50%) |
| Quality needed | frontier-level reasoning | a smaller open model passes your eval |
| Data | can leave your network | regulated, must stay in your VPC or region |
| Latency | normal | a strict budget, or GPUs must sit next to other models (voice, video) |
| Customisation | prompts are enough | fine-tuned weights, custom decoding, special kernels |
| Team | no on-call for GPUs | an inference team exists (salaries are part of the cost) |

> 🙋 **Question:** *"So self-hosting is never cheaper?"*
>
> It is cheaper when utilisation is high, the open model is good enough for the task (proved by an eval, like your rinne harness), and the volume is large. Character.AI is the classic public case: approx 20,000 queries per second, with heavy KV-cache optimisation, and they report that serving costs fell at least 33× since 2022. At that scale, owning the stack wins. For most companies, the right answer is a **mix**: a small self-hosted model for easy, high-volume turns, and an API for hard ones. That is the local0 v2 router ([Capstone](capstone-router.md)).

---

## Section 2: MCP token burn

### Tool schemas ride along on every turn

**Picture it.** A restaurant with 20 kitchens, each with a 6-page menu. Before every course, the waiter reads all 120 pages aloud to every guest, even the guests who always order soup. The guest pays for every word read.

An MCP server exposes **tools**. Each tool has a name, a description and a JSON Schema for its parameters. When an agent connects to MCP servers, the client puts every tool's definition into the `tools` field of **every** request. The model needs to see the tools to choose one. The API bills these tokens as normal input. The Claude pricing page also lists a fixed tool-use system prompt of approx 285-290 tokens per request on the newest models when any tool is present.

How big does this get? A typical tool definition is approx 200-800 tokens, depending on how long the description and the schema are. Anthropic's engineering post on advanced tool use described a setup with five MCP servers (GitHub, Slack, Sentry, Grafana, Splunk) at approx 55,000 tokens of tool definitions before the conversation starts.

Take a heavy but realistic developer setup: 20 MCP servers, 6 tools each, approx 350 tokens per tool.

```text
tool tokens per request = 20 x 6 x 350 = 42,000 tokens
```

![MCP token burn](../assets/boards/inference/inf-economics-mcp-burn.png)

### From tokens to GPU-seconds

![From 42,000 tool tokens to millions of dollars](../assets/boards/inference/inf-economics-chain.png)

Assume the provider (or you) serves a 70B dense model. Prefill compute for the schemas, if they are **not** cached:

```text
linear layers : 2 x 70e9 x 42,000              = 5.9e15 FLOPs
attention     : ~2 x 80 layers x 42,000^2 x 8,192 = 2.3e15 FLOPs   (causal, Llama-70B shape: ~40% more)
total         : ~8.2e15 FLOPs per request

H100 at ~50% of 989 TFLOPS (BF16)  : ~16.6 GPU-seconds per request
H100 at ~50% of 1,979 TFLOPS (FP8) : ~8.3 GPU-seconds per request
```

Scale it to a busy agent platform with 1 million turns per day, all uncached:

```text
8.3-16.6 GPU-s x 1,000,000 = 8.3-16.6 million GPU-seconds per day
                           = ~96-192 H100s busy 24 hours a day, for the tool schemas alone
at $2.50 per H100-hour     = ~$5,700-11,500 per day = ~$2-4M per year
```

### From tokens to dollars on the API bill

| Model | Schema cost per turn, uncached | Per turn, cached | 200 developers × 300 turns/day × 21 days (1.26M turns) |
|---|---|---|---|
| Sonnet 5.5 | $0.084 | $0.0042 | uncached ~$105,800 / month; cached ~$5,300 / month |
| Opus 5.5 | $0.168 | $0.0084 | double the Sonnet numbers |
| Haiku 5.5 | $0.0042 | $0.00042 | |

Caching removes most of the bill. But tool definitions only stay cacheable if they are **byte-identical and in the same position** on every request. Many clients break this without telling you: they sort tools differently, add a server mid-session, or put a date in the system prompt before the tools.

### Cached is cheaper, not free

On a cache hit, prefill compute for the prefix disappears. Two costs remain, and they matter when you run the GPUs yourself:

1. **Memory.** The KV cache of 42,000 tokens on a Llama-70B-shaped model (320 KiB per token in BF16) is approx 13.8 GB. With paged blocks, requests that share the prefix share those blocks, so it is approx 13.8 GB per replica, not per request. It still takes space that could hold other users' KV cache.
2. **Decode bandwidth.** Every decode step of every request reads its whole KV cache, including the shared prefix. At batch 32 on 4× H100 (approx 13.4 TB/s total), reading 32 × 13.8 GB adds approx 33 ms **per decode step**. That can double TPOT. Some kernels compute attention over a shared prefix once for the whole batch (cascade or shared-prefix attention in FlashInfer and vLLM), which removes most of this cost when it applies. FP8 KV cache halves it.

So tool bloat makes every token slower, not only the first one.

> 🙋 **Question:** *"Does this matter for me if I only use the Claude API?"*
>
> Yes, in two ways. First, on the bill: uncached tool tokens cost full input price on every turn, and a broken cache prefix multiplies the bill by approx 10-20. Second, on latency: more input tokens mean a longer TTFT on every cache miss, and a long context can also make output slower. The provider pays the GPU cost, but you see it in your bill and in your users' wait time.

### Mitigations, in order of effort

1. **Cache discipline.** Tools first and in a fixed order, then the system prompt, then history. No timestamps or request IDs before the tools. Measure cache-read tokens in the API `usage` field (`cache_read_input_tokens`) and alert when the ratio drops.
2. **Tool search / lazy tool loading.** Do not send every definition. Send a search tool, and load the 3-5 definitions the model needs for this turn. The Claude API has a tool search tool (mark tools with `defer_loading`); Anthropic reports that this typically cuts tool-definition tokens by over 85%. Claude Code defers MCP tool definitions and loads them through tool search by default. `ENABLE_TOOL_SEARCH=auto` loads tools upfront until they reach 10% of the context window, `auto:N` sets a custom percentage, and `false` turns tool search off. Behind a custom `ANTHROPIC_BASE_URL` gateway, check the docs section "Tool search through an LLM gateway".
3. **Smaller schemas.** Short descriptions, fewer optional parameters, enums instead of free text, no examples inside the schema unless they change behaviour. Halving the schema halves the cost.
4. **Scope servers per agent or per task.** A support agent does not need the GitHub server. An **MCP gateway** in front of the servers can expose a curated tool set per consumer, with authentication and rate limits. This is the same job an API gateway does for REST APIs: your Gravitee background applies directly.
5. **Route simple turns to a small model.** A classifier or the gateway sends "look up order 123" to a small model with 3 tools, and only hard turns to a big model with the full set.

### 🧪 Try it yourself: see tool schemas cost prefill time on your Mac

💻 **Mac** with Ollama ([Hands-on: Local LLM Lab](../ai-engineering/hands-on-local.md)). Needs `ollama pull qwen3:4b` (or the Qwen3 model you use in local0) and `pip install requests`.

```python
# tool_burn_local.py - prompt tokens and prefill time with 0, 10 and 40 fake tool schemas
import json, requests

def fake_tool(i):
    return {"type": "function", "function": {
        "name": f"service_{i}_query",
        "description": f"Query service {i}. Returns records that match the filters. "
                       "Use this when the user asks about data stored in this service. " * 3,
        "parameters": {"type": "object", "properties": {
            "query": {"type": "string", "description": "Free-text search query."},
            "limit": {"type": "integer", "description": "Max records to return, 1-100."},
            "status": {"type": "string", "enum": ["open", "closed", "all"]},
            "since": {"type": "string", "description": "ISO 8601 date, for example 2026-01-31."}},
            "required": ["query"]}}}

for n in (0, 10, 40, 40):                 # 40 twice: the second run may reuse the cached prefix
    body = {"model": "qwen3:4b", "stream": False, "options": {"num_predict": 1, "num_ctx": 16384},
            "messages": [{"role": "user", "content": "Say OK."}],
            "tools": [fake_tool(i) for i in range(n)]}
    r = requests.post("http://localhost:11434/api/chat", json=body, timeout=600).json()
    print(f"tools={n:3d}  prompt tokens evaluated={r.get('prompt_eval_count', 0):6d}  "
          f"prefill time={r.get('prompt_eval_duration', 0)/1e9:6.2f} s  "
          f"schema JSON size={len(json.dumps(body['tools'])):7,} bytes")
```

Expected shape (approx, M-series Mac, 4B model):

```text
tools=  0  prompt tokens evaluated=    ~15   prefill time= 0.0x s
tools= 10  prompt tokens evaluated= ~2,000   prefill time= ~0.5-2 s
tools= 40  prompt tokens evaluated= ~8,000   prefill time= ~2-8 s
tools= 40  prompt tokens evaluated=   small  prefill time= small    (if the prefix cache was reused)
```

**What to notice:**

- Each fake tool costs approx 200 tokens. 40 tools cost approx 8,000 tokens before the user says anything.
- `num_ctx` must be larger than the prompt, or Ollama silently truncates it. With the default context window, the 40-tool row stops near 4k tokens.
- Prefill time grows with the tool count. On local0, this is TTFT that your users wait for on every request that does not hit the cache.
- The second 40-tool run evaluates far fewer tokens if Ollama (llama.cpp underneath) reused the cached prefix. If it does not, check that nothing changed in the prompt between runs.
- Rough rule to estimate without a tokenizer: approx 4 bytes of JSON per token.

### 🧪 Try it yourself: count exact tool tokens with the Claude API

💻 **Mac**, needs `pip install anthropic` and an API key. The token-counting endpoint is free to call and reports the exact input tokens, including tools.

```python
# count_tools.py
import anthropic
client = anthropic.Anthropic()                       # reads ANTHROPIC_API_KEY
tool = {"name": "orders_lookup", "description": "Look up an order by ID and return status, items and shipping.",
        "input_schema": {"type": "object", "properties": {"order_id": {"type": "string"}}, "required": ["order_id"]}}
msgs = [{"role": "user", "content": "Where is order 123?"}]
MODEL = "claude-sonnet-5-6"                          # use a current model ID from the models overview page
base = client.messages.count_tokens(model=MODEL, messages=msgs).input_tokens
for n in (1, 10, 50):
    tools = [dict(tool, name=f"orders_lookup_{i}") for i in range(n)]
    t = client.messages.count_tokens(model=MODEL, messages=msgs, tools=tools).input_tokens
    print(f"{n:3d} tools: {t:6d} input tokens  (+{t - base} vs no tools)")
```

**What to notice:** the first tool adds the fixed tool-use system prompt plus the schema; each extra tool adds only its own schema. Export your real MCP tool list from your agent and count it the same way. That number, times turns per day, times price, is the first chart of Blog 2.

### 🧪 Try it yourself: cached is not free, on vLLM

☁️ **GPU**: 1× H100 or A100 80GB (approx $1.5-3/h, late 2026, check current).

Serve Qwen2.5-7B with prefix caching. Its native context limit is 32,768 tokens, so use a 25k-token prefix:

```bash
vllm serve Qwen/Qwen2.5-7B-Instruct --max-model-len 32768 --enable-prefix-caching
```

If you want a longer prefix, enable YaRN rope scaling. Then you can set `--max-model-len` up to 131072:

```bash
vllm serve Qwen/Qwen2.5-7B-Instruct --max-model-len 65536 --enable-prefix-caching \
  --hf-overrides '{"rope_scaling":{"rope_type":"yarn","factor":4.0,"original_max_position_embeddings":32768}}'
```

Send the same long system message 20 times at concurrency 16, then repeat with a short one:

```python
# cached_not_free.py - TTFT and ITL with a long shared prefix vs a short one
import asyncio, time, statistics
from openai import AsyncOpenAI

client = AsyncOpenAI(base_url="http://localhost:8000/v1", api_key="x")
MODEL = "Qwen/Qwen2.5-7B-Instruct"
TOOL = "Tool search_orders(query, limit, status, since): query the order database. "  # ~20 tokens

async def one(system, sem):
    async with sem:
        t0 = time.perf_counter(); stamps = []
        stream = await client.chat.completions.create(
            model=MODEL, stream=True, max_tokens=200, temperature=0,
            messages=[{"role": "system", "content": system},
                      {"role": "user", "content": "Write a short status update about order 123."}])
        async for chunk in stream:
            if chunk.choices and chunk.choices[0].delta.content:
                stamps.append(time.perf_counter())
        ttft = stamps[0] - t0
        gaps = [b - a for a, b in zip(stamps, stamps[1:])]
        return ttft, statistics.mean(gaps) if gaps else 0.0

async def run(label, system):
    await one(system, asyncio.Semaphore(1))              # warm-up: writes the prefix to the cache
    sem = asyncio.Semaphore(16)
    res = await asyncio.gather(*[one(system, sem) for _ in range(20)])
    ttft = statistics.median(r[0] for r in res) * 1000
    itl = statistics.median(r[1] for r in res) * 1000
    print(f"{label:12s} median TTFT {ttft:7.1f} ms   median ITL {itl:6.2f} ms")

async def main():
    await run("25k prefix", TOOL * 1250)                 # approx 25k tokens
    await run("1k prefix", TOOL * 50)                    # approx 1k tokens

asyncio.run(main())
```

Check the cache hits after the run (metric names change between versions, so grep):

```bash
curl -s localhost:8000/metrics | grep prefix_cache
# look for vllm:prefix_cache_hits_total and vllm:prefix_cache_queries_total
```

Expected shape: both TTFT values are short, because the warm-up request wrote the prefix to the cache. The 25k-prefix ITL stays clearly higher than the 1k-prefix ITL (approx 1.5-2 times on an H100: 16 requests × 1.4 GB of BF16 KV is approx 23 GB extra read per step, next to approx 15 GB of weights). The hit counter rises by approx 25k tokens per request.

**What to notice:**

- A cache hit removes the prefill cost, so TTFT drops. It does not remove the decode cost.
- Every decode step reads each request's whole KV cache, including the cached prefix. That is why ITL stays higher.
- This is the GPU-side reason that "cached input is cheap but not free" in API prices (0.1× of the input price, not 0×).

---

## Section 3: two deep blog outlines

The Part 5 project asks for two deep blogs. Each outline below lists every section and the chart that section needs. "Every claim needs a chart": no section ships without its chart.

### Blog 1: "Agent inference economics: why your agent bill grows with the square of its turns"

**Audience:** engineers and engineering managers who run agents in production. **Length:** approx 3,000-4,000 words. **Repo:** `agent-economics/` with the calculator, the benchmark scripts and raw CSVs.

1. **Hook: one real session, one real bill.** Show a real Claude Code session's token counts (from `/cost` or usage logs) and its cost with and without caching.
   - *Chart 1:* stacked bar per turn (cached input, new input, output), like the board above, but with your real session.
2. **The unit of cost is the task, not the token.** Define turn, task, cost per solved task. Introduce the formula.
   - *Chart 2:* waterfall of one task's cost: uncached input, cache writes, cache reads, output.
3. **Why agents are input-heavy.** The T² argument, with the derivation and your measured input:output ratio (expect 50:1 to 200:1).
   - *Chart 3:* total input tokens vs number of turns (measured points + the quadratic fit), log scale optional.
4. **What a cache hit is on the GPU.** Prefill skipped, KV cache kept in memory, why hits cost 0.05-0.1× and writes cost 1.25-2×. Link to the SGLang/RadixAttention and PagedAttention papers.
   - *Chart 4:* TTFT vs prompt length, cold vs warm cache, measured on vLLM.
5. **Three workloads, three economics.** Coding agent, support agent, voice agent, using the worked examples in this lesson with your own measurements.
   - *Chart 5:* cost per task per workload per model (grouped bars).
6. **API vs self-host, honestly.** The utilisation formula, Example A and B, the quality trap.
   - *Chart 6:* the crossover chart (monthly cost vs volume), with a shaded band for utilisation 30-70%.
   - *Chart 7:* cost per **solved** task from a rinne-style eval run: two models, success rate and cost on one chart.
7. **Ten rules to cut the bill.** Layout for caching, compaction, small-model routing, batch API for offline work, output limits, tool search.
   - *Chart 8:* before/after cost of your own agent after applying three rules.
8. **What to measure tomorrow.** Cache hit ratio, input:output ratio, cost per solved task, per-team budgets at the gateway.

### Blog 2: "MCP token burn: from tool schemas to GPU-seconds"

**Audience:** platform and agent-infra engineers, MCP server authors. **Length:** approx 2,500-3,500 words. **Repo:** `mcp-burn/` with the token counter, the Ollama and vLLM scripts, and the numbers.

1. **Hook: 42,000 tokens before "hello".** Count the real tool tokens of a popular MCP setup (export the tool list, count with the token-counting endpoint).
   - *Chart 1:* horizontal bar chart of tokens per MCP server (top 20 servers you use).
2. **Where the tokens go in a request.** Tools → system → messages; why tools are re-sent every turn; the fixed tool-use system prompt.
   - *Chart 2:* annotated diagram of one request's token budget (stacked bar of a single request).
3. **Tokens to GPU-seconds.** The FLOPs arithmetic (linear + attention), for an 8B and a 70B model, on H100 BF16 and FP8.
   - *Chart 3:* GPU-seconds per request vs tool tokens (two model sizes), with your measured prefill time from vLLM as points.
4. **GPU-seconds to dollars at scale.** 1M turns/day example; the "H100s busy all day" number.
   - *Chart 4:* $ per day vs turns per day, uncached vs cached vs tool search.
5. **Cached is not free.** KV memory and decode bandwidth; measured ITL with a 1k vs 40k prefix.
   - *Chart 5:* ITL p50/p95 vs prefix length at concurrency 16 (measured).
   - *Chart 6:* KV cache memory used by the shared prefix vs available KV cache (from vLLM metrics).
6. **Five fixes, measured.** Cache discipline, tool search, smaller schemas, scoping via an MCP gateway, small-model routing.
   - *Chart 7:* tokens per turn and $ per 1k turns for each fix, cumulative.
7. **A checklist for MCP server authors.** Short descriptions, few parameters, stable ordering, versioned schemas, no dynamic text in descriptions.
8. **Conclusion.** Tool definitions are a fixed tax on every turn; treat them like a payload-size budget in API design.

---

## Section 4: conference talk proposal

Target conferences: KubeCon + CloudNativeCon (AI / platform track), AI Engineer World's Fair (infrastructure track), PyTorch Conference (inference track). Adjust the abstract length to each CFP.

**Title:** *The 42,000-Token Hello: What Agents and MCP Really Cost on GPUs, and How a Gateway Fixes It*

**Format:** 30-minute talk with live numbers (backup: recorded demo).

**Abstract (approx 250 words):**

> Every agent turn re-sends the whole conversation. Every connected MCP server adds its tool schemas to every request. In our measurements, a single coding-agent session sends more than 150 input tokens for every output token, and a heavy MCP setup adds tens of thousands of tokens before the user types a word. Prompt caching hides much of this on the invoice, but not on the GPU: cached prefixes still occupy KV-cache memory and slow every decode step.
>
> This talk follows those tokens all the way down. We start with the unit economics of an agent task and show why its input cost grows with the square of its turns. We translate tool schemas into prefill FLOPs, GPU-seconds and dollars, using vLLM benchmarks on H100s and a local model on a laptop. We show where self-hosting beats an API, where it never does, and why "cost per solved task" from an eval harness is the only fair comparison.
>
> Then we fix it at the platform layer. We demonstrate an inference gateway in front of local vLLM/SGLang replicas and a cloud model: cache-aware routing that raises prefix-hit rates, an MCP gateway that exposes a scoped tool set per agent, tool search that loads definitions on demand, and eval-gated escalation from a small local model to a frontier model. Every step comes with a before/after chart.
>
> Attendees leave with a cost model they can apply to their own agents, five measured fixes ranked by effort, and an open-source benchmark kit to reproduce every number in the talk.

**Outline (30 min):**

1. (3 min) The 42,000-token hello: live token count of a real MCP setup.
2. (6 min) Agent unit economics: the formula, the T² curve, three workloads.
3. (6 min) Down to the GPU: prefill FLOPs, KV memory, decode bandwidth; "cached is not free" benchmark.
4. (5 min) API vs self-host: the crossover chart and the quality trap (eval-gated cost per solved task).
5. (7 min) Fixing it at the gateway: cache-aware routing, MCP tool scoping, tool search, small-model routing with cloud escalation (local0 v2 demo).
6. (3 min) Checklist and the open benchmark kit.

**Key takeaways:**

- Agents are input-heavy; total input grows with the square of turns. Measure input:output ratio and cache-hit ratio first.
- Tool schemas are a per-turn tax. Count them, cache them, and load them lazily.
- Prompt caching cuts the API bill by approx 80-90% but does not make long prefixes free on the GPU.
- Compare models by cost per solved task, not price per token.
- The gateway is the right place for budgets, routing and tool scoping.

**Why this speaker:** I build API gateways for a living (traffic policies, rate limits, quotas at Gravitee), and I built local0, a RAG router behind a gateway that serves a local model and escalates hard questions to a cloud model, and rinne, an eval harness that scores agent workflows against a holdout set. This talk joins the two worlds: gateway engineering and GPU inference economics, with reproducible numbers from my own benchmarks.

---

## How the story ends

You walk into the CFO's office with three numbers and three charts.

**One Kettle Agent task.** A medium bug fix is approx 40 turns. It sends approx 3.6M input tokens and 24,000 output tokens, a ratio of approx 150:1. On Sonnet 5.5 that is $7.46 with no caching and $0.99 with prompt caching: 87% less. The cost grows with the square of the turns, so an 80-turn task sends approx 13M input tokens. Context compaction is a cost control, not only a quality feature.

**Why MCP servers raise the bill.** 20 MCP servers × 6 tools × approx 350 tokens is 42,000 tokens, sent on every turn before the user says anything. Uncached on Sonnet 5.5, that is $0.084 per turn, or approx $105,800 per month for 200 developers. Cached, it is approx $5,300. On Kettle's own GPUs, uncached schemas on a 70B model cost 8.3-16.6 H100-seconds per request. You propose the five fixes in order: cache discipline, tool search, smaller schemas, scoped servers through an MCP gateway, and small-model routing.

**Should Kettle self-host everything?** Against Sonnet, a 70B FP8 replica at $3,650 per month crosses over at approx 240,000 turns per month, but only if the 70B model solves the same tasks. Against Haiku it never wins on token cost in this example. So you keep the mix: easy turns local, hard turns to the API, and you compare models by cost per solved task from the rinne eval.

The CFO asks you to write it up. You write it twice: once as Blog 1 and Blog 2 for engineers, and once as a talk proposal for a conference. That is the Part 5 project below.

---

## 🛠️ Build it

Part 5 project: **2 deep blogs + 1 talk proposal.** Repo layout:

```text
agent-economics/
  README.md                    # prices used (with date), GPU prices (with date), assumptions
  agent_cost.py                # the calculator from this page
  sessions/                    # anonymised token logs of real agent sessions (turn, input, cached, output)
  tool_burn_local.py           # Ollama experiment
  count_tools.py               # exact tool tokens via the API
  vllm_prefix_itl.py           # cached-is-not-free benchmark
  results/*.csv
  charts/                      # every chart named in the two blog outlines
  blog-1-agent-economics.md
  blog-2-mcp-token-burn.md
  talk-proposal.md
```

Results table template (one row per workload × model):

| Workload | Model | Turns | Input tokens | Cached share | Output tokens | Input:output | Cost no cache | Cost cached | Success rate (eval) | Cost per solved task |
|---|---|---|---|---|---|---|---|---|---|---|
| coding agent | | | | | | | | | | |
| support agent | | | | | | | | | | |
| voice agent | | | | | | | | | | |

Tool-burn table template:

| Setup | Servers | Tools | Tool tokens per turn | Prefill GPU-s (70B FP8) | $ per 1k turns uncached | $ per 1k turns cached | After tool search |
|---|---|---|---|---|---|---|---|

---

## ✅ Check yourself

1. An agent starts with 10k tokens of context and adds 2k per turn. Roughly how many input tokens does a 30-turn task send?
   <details><summary>Answer</summary>

   30 × 10,000 + 2,000 × 30 × 29 / 2 = 300,000 + 870,000 = 1,170,000, so approx 1.2M input tokens. The growth term (870k) is already larger than the base term.
   </details>

2. Why does a cache read cost much less than normal input, while a cache write costs more?
   <details><summary>Answer</summary>

   A read skips prefill compute for the cached prefix; the provider only reads KV cache it already stores. A write does the full prefill and then keeps the KV cache in memory for the cache lifetime (5 minutes or 1 hour), which uses memory that could serve other requests. So the write is charged above normal input (1.25× or 2×) and the read far below (0.025-0.1×, by model).
   </details>

3. A self-hosted model costs $3,650 per month per replica. The API costs $0.015 per task. At what volume do they cross, and what must also be true for self-hosting to make sense?
   <details><summary>Answer</summary>

   $3,650 / $0.015 ≈ 243,000 tasks per month. Also true: the self-hosted model must solve the tasks as well (prove it with an eval), the replica must have capacity for that volume at peak, and the team must be able to run it (on-call, upgrades). Otherwise compare cost per solved task, not per task.
   </details>

4. 20 MCP servers × 6 tools × 350 tokens. How many tokens per turn, and how many H100-seconds to prefill them on a 70B model in FP8 at 50% utilisation of peak?
   <details><summary>Answer</summary>

   42,000 tokens. Linear FLOPs = 2 × 70e9 × 42,000 ≈ 5.9e15; attention adds approx 40% (≈ 2.3e15), total ≈ 8.2e15. At 50% of 1,979 TFLOPS ≈ 990 TFLOPS: approx 8.3 H100-seconds per uncached turn.
   </details>

5. Your prompt-cache hit ratio drops from 90% to 10% after a client release. Name three likely causes.
   <details><summary>Answer</summary>

   A timestamp, request ID or user name was added before the tools or system prompt; the tool order changed or became non-deterministic; a new MCP server or tool was added (the prefix changed); the system prompt text changed per request; or traffic moved to a different region or replica pool without cache-aware routing.
   </details>

6. Why can a long cached prefix still make streaming slower on a self-hosted GPU?
   <details><summary>Answer</summary>

   Every decode step of every request reads that request's whole KV cache, including the prefix. A 42k-token prefix on a 70B model is approx 13.8 GB of KV in BF16; at batch 32 that is approx 440 GB read per step, approx 33 ms extra on 4× H100. Shared-prefix (cascade) attention kernels and FP8 KV cache reduce it.
   </details>

7. For a voice agent, why is the LLM token bill often not the main cost driver?
   <details><summary>Answer</summary>

   Turns are short (tens of tokens per utterance), so LLM cost per minute is small (approx $0.0004 per minute on Haiku 5.5 in the example). Speech-to-text and text-to-speech are priced per minute or per character and often cost more, and the tight latency budget forces expensive choices: low GPU utilisation, regional placement, small fast models.
   </details>

---

## 🎯 Interview angle

Economics questions appear in system-design rounds and in hiring-manager rounds for platform and agent-infra roles:

- **"How much does this feature cost per user per month?"** Shape: tokens per turn × turns per task × tasks per user × price, with caching, then a sanity check against a measured session. Say the input:output ratio out loud.
- **"Should we self-host?"** Shape: utilisation formula, measured tokens/s, crossover volume, then the non-GPU factors (quality via eval, data, latency, team). Mention the mixed answer (route easy turns locally).
- **"Our agent bill doubled this month. Debug it."** Shape: check cache-hit ratio first, then context growth per turn (compaction?), then tool count, then model mix, then retries/loops. Each is a metric at the gateway.
- **"What does prompt caching do on the server?"** Prefix KV reuse (PagedAttention blocks, radix tree), cache-aware routing to keep hits, TTL and memory cost.
- **MCP specifically:** know that tool definitions are sent every turn, roughly how big they are, and at least two mitigations (tool search / deferred loading, scoping via a gateway).

Strong candidates give a number within 30 seconds and refine it. Weak candidates say "it depends" and stop.

---

## 📚 Go deeper

- Claude API pricing (prompt caching, batch, tool-use tokens): https://platform.claude.com/docs/en/about-claude/pricing
- Claude API prompt caching guide: https://platform.claude.com/docs/en/build-with-claude/prompt-caching
- Claude API tool search tool: https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool
- Anthropic engineering, *Introducing advanced tool use on the Claude Developer Platform* (tool search, the 85% reduction): https://www.anthropic.com/engineering/advanced-tool-use
- Claude Code docs on MCP and tool search (`ENABLE_TOOL_SEARCH`): https://code.claude.com/docs
- *DeepSeek-V3/R1 Inference System Overview* (DeepSeek, Feb 2025): public serving cost and revenue arithmetic.
- *Optimizing AI Inference at Character.AI* (Character.AI blog, 2024).
- Zheng et al., *SGLang* (RadixAttention) and Kwon et al., *PagedAttention*: the mechanisms behind prompt caching ([papers.md](papers.md)).
- Model Context Protocol specification: https://modelcontextprotocol.io
