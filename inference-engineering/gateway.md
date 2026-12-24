# Lesson 11: The Inference Gateway

**Part 4: Running it in production** · about 6 hours (3 h reading, 3 h labs) · [previous lesson](kernels.md) · [next lesson](observability.md)

> **Builds on:** [Lesson 1: Latency & Cost Metrics](metrics.md) defines TTFT, TPOT and goodput. [Lesson 2: KV Cache Math](kv-cache.md) shows why a cached prefix saves GPU time. [Lesson 5: vLLM Deep Dive](vllm.md) shows the queue and the scheduler inside one engine. The intro version of this lesson is the L2/L3 part of [Inference Engineering](../ai-engineering/inference.md).

---

## The story

Kettle Help answers shoppers for many online shops. Each shop is a **tenant**: one customer account with its own API key, its own system prompt and its own bill. Black Friday is one week away. The CEO asks you one question: *"Will we survive the night?"*

You replay a rush against the fleet in a load test. Three things break at the same time:

1. **The rush is faster than new GPUs.** Traffic climbs in about 90 seconds. A new GPU replica (one more copy of the model on one more GPU) needs 5-15 minutes to start. For those minutes, the queue grows and the time to the first word climbs.
2. **One big tenant eats the kitchen.** One shop sends 80-page contracts to summarise. The request limit counts each one as "1 request", but each one costs the GPUs as much work as approx 43 normal questions.
3. **Round-robin scatters the notebooks.** The router sends request 1 to replica 1, request 2 to replica 2, and so on. Every replica must keep the system prompt of every shop in its KV cache, the shelf is too small, and the prefix cache hit rate falls.

![Black Friday at Kettle Help: three problems at once](../assets/boards/inference/inf-gateway-story.png)

You already know how to fix problems like these. You work with API gateways every day: rate limits, quotas, routing and retries. This lesson adapts those tools to LLM traffic. At the end, you walk through the real Black Friday night, control by control.

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| Gateway | The service in front of the model servers. Every request passes through it | The host at the restaurant door |
| Tenant | One customer account with its own key, limits and bill | One restaurant group with a booking account |
| Replica | One full copy of the model on its own GPU(s) | One more kitchen with the same recipe book |
| Token rate limit | A limit on tokens per minute, not on requests per minute | A limit on kilos of food, not on number of plates |
| Quota and budget | A limit over days or months, in tokens or in dollars | A monthly allowance |
| Round-robin | Send each request to the next replica in turn | Deal cards around the table |
| Least-loaded routing | Send each request to the replica with the least work now | Send the guest to the kitchen with the shortest line |
| Prefix-aware routing | Send each request to the replica that already holds the start of its prompt in its KV cache | Send the guest to the kitchen that already has their notebook open |
| Session affinity | Send all turns of one conversation to the same replica | Seat a returning guest at the same table |
| Admission control | Refuse a request at the door when the fleet cannot serve it in time | "Full tonight. Come back in 5 minutes." |
| Load shedding | Refuse the least important traffic first when the fleet is full | Close the takeaway counter, keep the dining room open |
| Autoscaling | Add or remove replicas when demand changes | Call in more chefs for the rush |
| Cold start | The minutes a new replica needs before it can serve | The time a new chef needs to arrive and wash hands |
| SLO | The latency promise, for example "95% of first words within 1 s" | The promise on the menu: "served within 10 minutes" |
| TTFT | Time from sending the request to the first word of the answer | Time from ordering to the first dish |
| Prefix cache hit rate | The share of prompt tokens the engine did not need to compute again | How often the guest's notebook was already open |
| Semantic cache | Return a stored answer when a new question means the same as an old one | The host answers "what time do you close?" from memory |
| Goodput | Requests per second that finish inside the SLO (the latency promise) | Meals served hot, not meals served |
| Fallback | Send the request somewhere else when the first choice fails | Call the caterer across town |

## What you will be able to do

* Explain what changes when an API gateway carries LLM traffic, and why request-based limits fail.
* Pick a routing strategy (round-robin, least-loaded, prefix-aware, session affinity) and prove the choice with numbers.
* Design token-based rate limits, dollar budgets, admission control and priority classes.
* Autoscale model replicas on the right signal, and plan for cold starts that take minutes.
* Walk an interviewer through a traffic spike, control by control.

---

## Why this lesson is your unfair advantage

Most inference engineers come from ML. They know kernels and the KV cache, but they never ran a gateway at scale. You work at an API-gateway company. Rate limits, policies, routing, quotas and retries are your daily tools. This lesson connects those tools to GPU serving.

**Picture it.** The gateway is the **front door of the kitchen**. The chefs (GPU cores) and the pantry (HBM, the GPU's main memory) live inside the engine. The gateway decides which order goes to which kitchen, which order waits, and which order the host refuses at the door. A good front door can double the useful output of the same GPUs, because it sends orders to the kitchen that already has the ingredients out.

**In real products.** Real companies sell exactly this layer:

| Product or project | What it does at the gateway |
|---|---|
| Gravitee APIM LLM Proxy (4.10+) | "AI Token Rate Limit" policy: limits input + output tokens per time window |
| Envoy AI Gateway | Token-based rate limits through `llmRequestCosts`, provider fallback |
| LiteLLM proxy | Per-key and per-team budgets in dollars, fallbacks between providers |
| Kubernetes Gateway API Inference Extension | An "endpoint picker" that routes on KV cache use and queue length |
| llm-d | A Kubernetes inference scheduler with prefix-cache-aware scoring |
| NVIDIA Dynamo | KV-cache-aware router and disaggregated serving |

---

## What changes when the traffic is LLM traffic

**Picture it.** At a normal restaurant door, every guest orders a sandwich. Counting guests is a good way to count work. At an LLM door, one guest orders a sandwich and the next guest orders a wedding banquet for 200 people. Counting guests now tells you almost nothing about how busy the kitchen will be.

**How it works.** A REST API request costs about the same every time. A `GET /orders/42` takes 5 ms and some CPU. An LLM request can cost 1 token or 1 million tokens. This one fact changes every gateway control.

| Property | Normal REST API | LLM API |
|---|---|---|
| Cost per request | Almost constant | Varies 1,000x or more (tokens in + tokens out) |
| Duration | 5-200 ms | 0.3 s to several minutes |
| Response | One body | A stream of tokens (Server-Sent Events) |
| Cost known at admission? | Yes | Input yes, output no (the model decides when to stop) |
| Backend state | Stateless | Each replica holds a KV cache; where you send a request changes its cost |
| Failure mode under load | Latency grows slowly | The queue grows, TTFT explodes, clients retry, the fleet melts |
| Fallback | Retry the same call | Retry on a *different model* with different quality and price |

### Uneven request cost: a worked example

Look at two requests to the same customer-support bot on Llama-3.1-8B:

```
Request A: "Where is my order?"
  input  =   1,500 tokens (system prompt + tools + question)
  output =     120 tokens
Request B: "Summarise this 80-page contract PDF"
  input  = 100,000 tokens
  output =   1,500 tokens
```

Prefill work grows with input tokens. Decode work grows with output tokens. Request B has 67x more input and 12.5x more output than request A. A "100 requests per minute" limit treats them as equal. 100 requests like B cost about as much GPU time as approx 4,000 requests like A, if one output token costs approx 10 prefill tokens: B = 100,000 + 1,500 x 10 = 115,000 units, A = 1,500 + 120 x 10 = 2,700 units.

> 🙋 **Question:** *"Why not just count requests, like we do for every other API?"*
>
> Because a request is not a unit of cost here. The unit of cost is the token. OpenAI and Anthropic both publish limits in tokens per minute, not only requests per minute. Anthropic splits them into input tokens per minute and output tokens per minute. Keep a request limit as a cheap first guard against floods. Put the real budget in tokens.

### Long-lived streaming connections

ChatGPT and Claude stream tokens because a 500-token answer at 50 tokens/s takes 10 s. Nobody wants to look at a blank screen for 10 s. Streaming uses Server-Sent Events (SSE, a way for the server to keep sending small messages on one open HTTP response): one HTTP response that stays open and sends one small `data:` line per token or group of tokens.

For the gateway, this means:

* **Connections stay open for seconds to minutes.** Little's law says: concurrent connections = arrival rate x time in system. At 50 requests/s and 8 s each, you hold 400 open streams at all times.
* **Timeouts must be long and split.** Set a short timeout for the first byte (TTFT) and a long idle timeout between chunks. A default 30 s total timeout kills long answers in the middle.
* **Buffering breaks streaming.** If a proxy buffers the response body, the user gets all tokens at the end. Disable response buffering on every hop.
* **Policies that read the body need care.** A policy that counts output tokens must read the final `usage` chunk of the stream, not the whole body at once. In the OpenAI API, ask for it with `"stream_options": {"include_usage": true}`.

### Model fallbacks are not simple retries

A REST retry sends the same call to another copy of the same service. An LLM fallback often sends the call to a *different model*: a bigger model, another provider, or a cloud model instead of a local one. The answer changes in quality, latency and price. Your local0 project already does this: the local Qwen3 returns HTTP 424 and the gateway sends the question to a cloud model. This lesson treats that pattern in [Cloud escalation and fallback](#cloud-escalation-and-fallback).

---

## The request path through an inference gateway

**Picture it.** Before a guest reaches a chef, the host checks the booking, the budget and the waiting list. Cheap questions come first ("do you have a booking?"). The expensive work, cooking, comes last.

![The controls on the request path](../assets/boards/inference/inf-gateway-request-path.png)

**How it works.** Each request passes these controls, in this order. The order matters: put cheap checks first and expensive work last.

1. **Authenticate** the API key or token. Find the tenant, the tier and the budget.
2. **Request-rate guard** (requests per second). This is cheap protection against floods and bugs.
3. **Token rate limit and dollar budget.** Count input tokens now. Reserve output tokens until the response ends.
4. **Exact or semantic cache.** If a stored answer is valid, return it and skip the GPU.
5. **Admission control.** If the fleet is full, refuse now with 429 or 503. Do not let the request wait forever.
6. **Priority.** Put interactive traffic before batch traffic.
7. **Route** to one replica: least-loaded, prefix-aware, or session affinity.
8. **Fallback.** If the replica fails before the first token, try another replica or escalate to a cloud model.
9. **Observe.** Emit TTFT, tokens, cost and the routing decision for every request. See [Observability for Inference](observability.md).

The autoscaler is not on the request path. It reads metrics from the engines and adds or removes replicas in the background.

---

## Routing strategies

**Picture it.** Each kitchen keeps a few guest notebooks open on its shelf (the KV cache). A guest who goes to a kitchen that already has their notebook open sits down and eats fast. A guest who goes to any other kitchen must wait while the chef writes the notebook again from page 1. That rewrite is prefill work. Routing decides how often it happens.

**How it works.** The router picks one replica for each request. In a normal API, any healthy replica gives the same result at the same cost. In LLM serving, the same request can cost 10x more on the wrong replica, because only some replicas hold its prefix in their KV cache.

![Routing strategies compared](../assets/boards/inference/inf-gateway-routing.png)

### Round-robin

Round-robin sends request 1 to replica 1, request 2 to replica 2, and so on. It works well when every request costs the same. LLM requests do not.

Real failure: a support team sends a nightly batch of 500 contract summaries at 02:00. Round-robin gives each replica an equal share of *requests*. But by chance one replica gets 30 long contracts in a row. Its queue grows, and the interactive users on that replica see TTFT jump from 0.4 s to 9 s. The other three replicas are half idle.

Round-robin also spreads every tenant over every replica. Each replica must hold the system prompt of every tenant in its KV cache. With many tenants, the cache cannot hold all of them, and the hit rate falls.

### Least outstanding requests (least-loaded)

The router sends each request to the replica with the least work in flight. Good signals, from cheap to accurate:

| Signal | Where it comes from | Weakness |
|---|---|---|
| Open connections at the gateway | The gateway itself | Ignores request size |
| `vllm:num_requests_running` + `vllm:num_requests_waiting` | Engine `/metrics` | Scraped every few seconds, so it is a bit old |
| `vllm:kv_cache_usage_perc` | Engine `/metrics` | Shows memory pressure, not compute load |
| Estimated tokens in flight | The router adds input + `max_tokens` per request | Needs a token count at the router |

Least-loaded fixes the hot-spot problem. It does not fix the cache problem: it still spreads one tenant over all replicas.

### Prefix-aware and KV-cache-aware routing

An agent request is mostly prefix. Claude Code sends a long system prompt, the tool definitions and the conversation so far on every turn. Only the newest user message is new. A support bot sends the same 1,200-token system prompt and tool list on every request. See [Lab: Agent Workloads & Prefix Caching](agent-workloads.md).

If the request goes to a replica that already holds that prefix in its KV cache, prefill skips those tokens. The worked numbers for the support bot:

```
prompt = 1,500 tokens, of which 1,200 are the shared prefix
miss:  prefill 1,500 tokens
hit:   prefill   300 tokens   -> 5x less prefill work, lower TTFT
```

This is the same reason Anthropic and OpenAI give a discount on cached input tokens. The provider skips the prefill work, and gives you part of the saving.

There are two ways to know which replica holds a prefix:

1. **Guess with a hash.** Hash the first N tokens (or the system prompt, or the tenant ID). Send equal hashes to the same replica. This needs no data from the engines. *Consistent hashing* keeps most keys on the same replica when you add or remove one, so a scale-up does not erase all cache locality.
2. **Ask the engines.** The engines publish which KV blocks they hold. The router keeps an index of block hashes per replica and picks the replica with the longest match. NVIDIA Dynamo, llm-d and the vLLM production-stack router work this way. It is exact, but it needs an event stream from every engine.

Pure prefix routing has a trap: **hot spots**. Your largest tenant sends 30% of all traffic. A hash sends all of it to one replica. That replica saturates while others idle. Real routers mix two scores: the cache match and the load. NVIDIA Dynamo documents a cost of the form `overlap_score_weight x prefill_blocks + decode_blocks`, and picks the lowest cost. The llm-d default profile weighs a prefix-cache scorer against a queue scorer. The rule in plain words: *prefer the replica with the cache, unless it is much busier than the others*.

### Session affinity

Session affinity sends all requests with the same session ID to the same replica. Use a header such as `x-session-id`, or a hash of the user ID. It is the simplest form of prefix routing for chat and agents. Turn 7 of a conversation contains turns 1-6 as a prefix. The replica that served turn 6 already holds turns 1-6 in its KV cache.

Affinity is a preference, not a promise. If that replica is overloaded or gone, send the request elsewhere and accept one cache miss.

### Real routers, side by side

| System | Routing idea | Notes |
|---|---|---|
| Kubernetes Gateway API Inference Extension | `InferencePool` = a group of model server pods. An Endpoint Picker (EPP) service scores pods on queue length, KV cache use, prefix match and LoRA adapters | Runs as an Envoy external processor. Implemented by GKE Inference Gateway, Istio and others |
| llm-d | Inference scheduler on top of the Inference Extension. Scorers such as `prefix-cache-scorer` and `queue-scorer` with weights | "Well-lit paths" are tested recipes, for example intelligent inference scheduling and P/D disaggregation |
| vLLM production-stack router | Round-robin, session-ID routing, prefix-aware and KV-aware routing (KV-aware uses LMCache) | Check the routing options of your release |
| NVIDIA Dynamo | KV-aware router with a global index of KV blocks per worker; cost = cache overlap vs current load | Also does disaggregated prefill/decode. See [Multi-GPU & Disaggregation](parallelism.md) |
| SGLang router | Cache-aware routing that keeps an approximate radix tree per worker | Pairs with RadixAttention, see [SGLang, llama.cpp & Local](sglang-and-local.md) |

> 🙋 **Question:** *"If prefix routing is so good, why do people still use round-robin?"*
>
> Round-robin needs no state and never fails in a strange way. Prefix routing needs token-level knowledge at the router, and it can make hot spots. If your requests share no prefix, for example short one-off questions with no system prompt, prefix routing gives nothing. Measure the prefix cache hit rate first. If it is above approx 30% with round-robin, prefix routing will probably pay off.

### 🧪 Try it yourself: compare four routing strategies

**🧮 Python, any laptop, 1 minute.** This simulation has 4 replicas and 40 tenants. Each tenant has a 3,000-token system prompt and tools. Each replica can keep 12 prefixes in its KV cache. A few large tenants send most of the traffic, as in real SaaS.

```python
# route_sim.py: compare routing strategies on a fake agent workload. Only stdlib.
import random, hashlib, statistics

random.seed(42)
REPLICAS = 4
TENANTS = 40                  # 40 customers, each has its own 3,000-token system prompt + tools
PREFIX_TOKENS = 3000
QUESTION_TOKENS = 200
CACHE_SLOTS = 12              # each replica keeps the KV cache of 12 prefixes (LRU)

def make_requests(n=20000):
    # Zipf-like: a few big tenants send most traffic, like real SaaS
    weights = [1 / (i + 1) for i in range(TENANTS)]
    reqs = []
    for _ in range(n):
        tenant = random.choices(range(TENANTS), weights)[0]
        out = random.choice([50, 100, 200, 400, 800, 1600])   # very uneven output length
        reqs.append((tenant, out))
    return reqs

class Replica:
    def __init__(self):
        self.cache = []            # LRU list of tenant prefixes held in KV cache
        self.work = 0              # total tokens this replica computed (load)
        self.outstanding = 0.0     # decaying count of work in flight

    def serve(self, tenant, out):
        hit = tenant in self.cache
        if hit:
            self.cache.remove(tenant)
        self.cache.insert(0, tenant)
        del self.cache[CACHE_SLOTS:]
        prefill = QUESTION_TOKENS + (0 if hit else PREFIX_TOKENS)
        cost = prefill + out * 10  # rough: 1 decode token ~ 10 prefill tokens of GPU time
        self.work += cost
        self.outstanding += cost
        return hit, prefill

def h(key):
    return int(hashlib.sha256(str(key).encode()).hexdigest(), 16)

def run(strategy):
    reps = [Replica() for _ in range(REPLICAS)]
    hits = 0; prefill_total = 0; rr = 0
    for tenant, out in make_requests():
        for x in reps:
            x.outstanding *= 0.9   # work finishes as time passes
        if strategy == "round_robin":
            r = reps[rr % REPLICAS]; rr += 1
        elif strategy == "least_outstanding":
            r = min(reps, key=lambda x: x.outstanding)
        elif strategy == "prefix_hash":
            r = reps[h(tenant) % REPLICAS]
        elif strategy == "prefix_aware_bounded":
            # prefer a replica that holds the prefix, unless it is >2x busier than the least busy one
            least = min(reps, key=lambda x: x.outstanding)
            holders = [x for x in reps if tenant in x.cache]
            best = min(holders, key=lambda x: x.outstanding) if holders else None
            r = best if best and best.outstanding <= least.outstanding * 2.0 + 1 else least
        hit, pf = r.serve(tenant, out)
        hits += hit; prefill_total += pf
    loads = [x.work for x in reps]
    imbalance = max(loads) / statistics.mean(loads)
    return hits / 20000, prefill_total / 1e6, imbalance

print(f"{'strategy':24} {'cache hit':>9} {'prefill Mtok':>12} {'max/mean load':>14}")
for s in ["round_robin", "least_outstanding", "prefix_hash", "prefix_aware_bounded"]:
    hit, pf, imb = run(s)
    print(f"{s:24} {hit:9.0%} {pf:12.1f} {imb:14.2f}")
```

Run it with `python3 route_sim.py`. Expected output:

```
strategy                 cache hit prefill Mtok  max/mean load
round_robin                    61%         27.1           1.01
least_outstanding              61%         27.5           1.00
prefix_hash                    97%          5.8           1.86
prefix_aware_bounded           88%         10.9           1.00
```

**What to notice:**

* Round-robin and least-loaded balance the load (max/mean approx 1.0), but they compute approx 27 million prefill tokens. Each replica must cache all 40 tenants and cannot.
* A pure prefix hash cuts prefill work by approx 4.7x. But one replica does 1.86x the average work: the hot spot of the largest tenant.
* The bounded mix keeps 88% of the cache benefit and keeps the load even. This is the trade-off that Dynamo and llm-d expose as weights.
* Change `CACHE_SLOTS` to 40. Every strategy then hits often, and routing matters less. Routing is worth its cost when the KV cache is smaller than the working set of prefixes.

---

## Token-based rate limits, quotas and dollar budgets

**Picture it.** A hotel takes a deposit when you check in. It does not know what you will order from room service, so it holds enough for a big order. When you leave, it charges what you really ordered and gives back the rest. A token bucket at an LLM gateway works the same way: it holds the worst case, then gives back the change.

![A token bucket: hold the worst case, give back the change](../assets/boards/inference/inf-gateway-token-bucket.png)

**How it works.** You already know the token bucket from request rate limiting. For LLM traffic, the bucket holds **tokens**, not requests. The difficulty: at admission (the moment the gateway lets a request in) you know the input tokens, but not the output tokens.

The standard pattern is **reserve, then settle**:

1. Count the input tokens with the tokenizer of the model (or estimate approx 4 characters per token for English).
2. Reserve `input + max_tokens` from the bucket. If the bucket does not have it, return `429` with `Retry-After`.
3. Stream the response. Read the real `usage` at the end.
4. Refund `max_tokens - output_tokens`.

Some gateways skip the reservation and charge after the response. The Envoy AI Gateway docs say this directly: the limit is checked against usage so far, and the real count is applied after the response. A request that crosses the limit still completes. That is simpler, but one large request can overshoot the budget.

> 🙋 **Question:** *"Should cached input tokens count against the limit?"*
>
> Decide on purpose, and write it down. Cached tokens cost the GPU much less, because prefill skips them. Anthropic does not count cache reads toward the input-token rate limit for most current models (check the rate-limit docs for your model). If you count them in full, you punish the tenants who structure prompts well. A good rule for your own platform: count cached input at a fraction, for example 10-25%, close to its real GPU cost.

### Quotas per team and per key

Use three layers, as with any API product:

| Layer | Example | Window |
|---|---|---|
| Rate limit | 20,000 tokens/min per API key | Seconds to minutes. Protects the fleet |
| Quota | 50 M tokens/month per team | Days to months. Protects the plan |
| Budget | $2,000/month per team, alert at 80%, hard stop at 100% | Money. Protects the company |

A dollar budget needs a price per model. Keep the price table in config and compute the cost per request at the gateway. Most APIs report `input_tokens` with the cached tokens included (OpenAI `usage.prompt_tokens`, OTel `gen_ai.usage.input_tokens`), so subtract them first:

```
uncached_input_tokens = input_tokens - cached_tokens

cost = uncached_input_tokens x price_in     / 1e6
     + cached_tokens         x price_cached / 1e6
     + output_tokens x price_out / 1e6

Example, a Sonnet-class cloud model at $3 / 1M input and $15 / 1M output (list price, check current):
  2,000 input + 400 output = 2,000 x 3/1e6 + 400 x 15/1e6 = $0.006 + $0.006 = $0.012
```

For a self-hosted model there is no list price. Use an internal price: GPU $/hour divided by tokens/hour at normal load. [Observability for Inference](observability.md) shows how to compute it from live metrics.

### 🧪 Try it yourself: a token bucket with reserve and refund

**🧮 Python, any laptop.**

```python
# token_bucket.py: a per-key token budget that reserves max_tokens up front and refunds later.
import time

class TokenBucket:
    def __init__(self, tokens_per_minute):
        self.capacity = tokens_per_minute
        self.level = tokens_per_minute
        self.rate = tokens_per_minute / 60.0      # refill per second
        self.last = time.monotonic()

    def _refill(self):
        now = time.monotonic()
        self.level = min(self.capacity, self.level + (now - self.last) * self.rate)
        self.last = now

    def reserve(self, input_tokens, max_tokens):
        """Before the call: input is known, output is not. Reserve the worst case."""
        self._refill()
        need = input_tokens + max_tokens
        if need > self.level:
            wait = (need - self.level) / self.rate
            return None, round(wait, 1)            # caller returns 429 with Retry-After
        self.level -= need
        return need, 0

    def settle(self, reserved, input_tokens, output_tokens):
        """After the call: refund what the model did not use."""
        self.level = min(self.capacity, self.level + reserved - (input_tokens + output_tokens))

bucket = TokenBucket(tokens_per_minute=20_000)
calls = [(1_500, 1_000, 220), (1_500, 1_000, 180), (12_000, 4_000, 900), (1_500, 1_000, 200), (8_000, 2_000, 500)]
for i, (inp, max_out, real_out) in enumerate(calls, 1):
    reserved, retry_after = bucket.reserve(inp, max_out)
    if reserved is None:
        print(f"call {i}: 429 Too Many Requests, Retry-After: {retry_after} s (level {bucket.level:,.0f})")
        continue
    bucket.settle(reserved, inp, real_out)
    print(f"call {i}: ok, reserved {reserved:,}, used {inp + real_out:,}, level now {bucket.level:,.0f}")
```

Expected output:

```
call 1: ok, reserved 2,500, used 1,720, level now 18,280
call 2: ok, reserved 2,500, used 1,680, level now 16,600
call 3: ok, reserved 16,000, used 12,900, level now 3,700
call 4: ok, reserved 2,500, used 1,700, level now 2,000
call 5: 429 Too Many Requests, Retry-After: 24.0 s (level 2,000)
```

**What to notice:**

* Call 3 is one request, but it uses 65% of the minute. A request limit cannot see this.
* The refund matters. Without it, the bucket holds only approx 15,000 tokens after calls 1 and 2, and call 3 (16,000 reserved) fails too.
* `Retry-After` is exact: the bucket knows when it will have 10,000 tokens again. Good clients wait. Bad clients retry at once, so also keep a request-rate guard.
* Set `max_tokens` low by default (for example 1,024). Clients that leave it at the model maximum reserve far too much.

---

## Admission control and load shedding

**Picture it.** On a full night, a good host says "we are full, come back in 5 minutes" at the door. A bad host lets everyone in. The line fills the room, food gets cold, guests leave angry, and the kitchen cooks meals for tables that are already empty.

![A host at the door: queue forever vs admission control](../assets/boards/inference/inf-gateway-admission.png)

**How it works.** Admission control decides, at the door, if the fleet can serve a request within its SLO. If not, the gateway refuses it at once. This feels harsh. It is the kindest choice under overload.

### Why "queue forever" fails

Assume the fleet can start 50 requests/s, and 60 requests/s arrive. With an unbounded queue:

1. The queue grows by 10 requests every second.
2. After 60 s, 600 requests wait. A new request waits 12 s before prefill starts. TTFT is now 12 s.
3. Clients time out after 10 s, and retry. Arrivals rise from 60/s to more than 100/s.
4. The fleet now spends GPU time on requests whose client already left. If the engine does not abort on disconnect, it computes answers that nobody reads.
5. Goodput falls to almost zero, while GPU utilisation shows 100%.

This is the dinner rush with no host at the door. The kitchen cooks for tables whose guests already went home.

### Reject early, with the right status code

| Status | Meaning | When the gateway sends it |
|---|---|---|
| `429 Too Many Requests` | *This caller* is over its limit | Token or request rate limit, quota, budget |
| `503 Service Unavailable` + `Retry-After` | *The service* is overloaded or down | Fleet saturated: queue wait estimate > SLO |
| `529` (Anthropic, non-standard) | Overloaded | You will see this from the Anthropic API under global load |
| `424 Failed Dependency` | The local model cannot answer this one | local0: the gateway escalates to cloud |

The admission check is simple. Estimate the wait: `queued requests / start rate per second`. If the estimate plus normal TTFT exceeds the TTFT SLO, refuse. Better signals come from the engines: `vllm:num_requests_waiting` per replica and `vllm:kv_cache_usage_perc`. If every replica has KV usage above approx 95% and a queue, new requests will cause preemptions.

### Priority classes: interactive before batch

Not all traffic has the same value per second of delay. A user in a chat window notices 2 s. A nightly batch job does not notice 2 hours.

| Class | Examples | SLO | Under overload |
|---|---|---|---|
| Critical / interactive | Voice agent (approx 300 ms budget for the first audio), chat, Cursor-style tab completion | TTFT p95 < 0.5-1 s | Serve first |
| Standard | Agent tool loops, internal copilots | TTFT p95 < 3 s | Serve if capacity |
| Sheddable / batch | Evals, nightly summaries, embeddings backfill | Hours | Refuse or pause first |

Where to put priority:

* **At the gateway:** a separate queue per class, and a shed order. The Gateway API Inference Extension lets an `InferenceObjective` give a model a priority, so the endpoint picker can shed sheddable requests first when the pool is saturated.
* **In the engine:** start vLLM with `--scheduling-policy priority`. Each request then carries a `priority` field (lower value = served earlier). Under memory pressure, the scheduler preempts low-priority requests first.
* **With separate pools:** send batch traffic to its own replicas, or to an offline batch API at a discount (OpenAI and Anthropic both sell a batch API at approx 50% of the price). Batch work then never shares a queue with interactive work.

> 🙋 **Question:** *"Is refusing requests not worse than serving them slowly?"*
>
> For the refused user, yes, a little. For everyone else, no. A 503 in 5 ms lets the client show "busy, retrying in 5 s", or fall back to another model. A 12 s TTFT followed by a timeout wastes 12 s of the user's time and some GPU time, and still fails. Admission control turns a slow failure for everybody into a fast failure for a few.

### 🧪 Try it yourself: simulate a rush with and without admission control

**🧮 Python, any laptop.** A fleet starts 50 requests/s. For 10 minutes, approx 60 requests/s arrive. The TTFT SLO is 2 s. Clients give up after 10 s and retry at once. Refused clients get `Retry-After: 5`, and 30% of them come back.

```python
# admission_sim.py: a 10-minute rush, with and without admission control. Only stdlib.
import random, collections

def simulate(admission, seconds=600, arrival_rate=60, capacity=50,
             slo_ttft=2.0, client_timeout=10.0, max_wait=1.5, seed=1):
    random.seed(seed)
    queue = collections.deque()            # arrival times of waiting requests
    retries = collections.defaultdict(int)  # second -> number of retries due
    good = served_late = rejected = abandoned = 0
    for t in range(seconds):
        # 1. new arrivals plus clients that come back to retry
        n = sum(1 for _ in range(arrival_rate * 2) if random.random() < 0.5) + retries.pop(t, 0)
        for _ in range(n):
            est_wait = len(queue) / capacity
            if admission and est_wait > max_wait:
                rejected += 1
                retries[t + 5] += random.random() < 0.3   # 30% obey Retry-After: 5 and try again
            else:
                queue.append(t)
        # 2. clients that waited too long give up and retry at once (no Retry-After to obey)
        while queue and t - queue[0] > client_timeout:
            queue.popleft(); abandoned += 1
            retries[t + 1] += 1
        # 3. the GPU fleet starts `capacity` requests this second
        for _ in range(min(capacity, len(queue))):
            ttft = t - queue.popleft() + 0.3
            if ttft <= slo_ttft: good += 1
            else: served_late += 1
    return good / seconds, served_late, rejected, abandoned

print(f"{'mode':22} {'goodput req/s':>13} {'late':>7} {'429s':>7} {'gave up':>8}")
for mode in (False, True):
    g, late, rej, ab = simulate(mode)
    name = "admission control" if mode else "queue forever"
    print(f"{name:22} {g:13.1f} {late:7d} {rej:7d} {ab:8d}")
```

Expected output:

```
mode                   goodput req/s    late    429s  gave up
queue forever                    1.0   29422       0   122675
admission control               50.0       0    8399        0
```

**What to notice:**

* Both runs use the same GPUs at 100% busy. Throughput is the same. Goodput is 50x different.
* "Queue forever" serves almost every request late. The retries of abandoned clients make the queue grow faster than the overload alone.
* Admission control refuses approx 8,400 requests over 10 minutes, but every served request meets the SLO.
* Change `arrival_rate` to 45. Both modes then give the same result. Admission control costs nothing when you are not overloaded.

---

## Autoscaling on the right signal

**Picture it.** You want to call in more chefs before the rush hurts. Two questions decide if that works. **What do you watch** to know you need more chefs? And **how long** does a new chef take to arrive? A manager who counts "how often a chef touched the stove" calls nobody, because the chefs always touch the stove. A manager who counts the guests at the door calls in help at the right time.

![Which signal tells you to add a GPU?](../assets/boards/inference/inf-gateway-autoscale-signals.png)

**How it works.** You add replicas when demand grows. The hard parts for LLM serving are the **signal** and the **delay**.

### CPU is the wrong signal

A vLLM pod uses one or two CPU cores at almost any load. All the work happens on the GPU. A HorizontalPodAutoscaler on CPU never scales. GPU utilisation from `nvidia-smi` is also a poor signal: it shows "a kernel ran in the last sample period", so it reads near 100% with 1 request or with 200. See [Observability for Inference](observability.md).

Use signals that measure **demand against capacity**:

| Signal | Metric | Why it works | Watch out |
|---|---|---|---|
| Queue depth | `vllm:num_requests_waiting` | Requests wait only when the engine has no room. Direct sign of overload | Zero until saturation, then jumps |
| KV cache use | `vllm:kv_cache_usage_perc` (0-1) | Above approx 0.9, the engine soon preempts or queues | Long contexts fill it with few requests |
| TTFT p95 | `histogram_quantile` over `vllm:time_to_first_token_seconds_bucket` | It is the SLO itself | Lags; noisy at low traffic |
| Running requests | `vllm:num_requests_running` | Good leading signal if you know the batch size that meets the SLO | Needs a benchmark to set the target |

A practical setup: scale up on queue depth or KV use (fast, leading signals). Use TTFT p95 as the alarm that tells you the targets are wrong.

### A KEDA example

KEDA (Kubernetes Event-Driven Autoscaling) reads a Prometheus query and drives the HPA (HorizontalPodAutoscaler, the Kubernetes part that changes the replica count) of a Deployment. This `ScaledObject` scales a vLLM Deployment of Llama-3.1-8B between 2 and 8 replicas:

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: vllm-llama-8b
spec:
  scaleTargetRef:
    name: vllm-llama-8b              # the Deployment that runs `vllm serve`
  minReplicaCount: 2                 # never below 2: one can fail, and cold start is slow
  maxReplicaCount: 8
  pollingInterval: 15                # seconds between Prometheus queries
  cooldownPeriod: 600
  advanced:
    horizontalPodAutoscalerConfig:
      behavior:
        scaleDown:
          stabilizationWindowSeconds: 600   # wait 10 min before removing a replica
          policies:
            - type: Pods
              value: 1
              periodSeconds: 300            # remove at most 1 replica per 5 min
  triggers:
    - type: prometheus               # 1. queue: target 5 waiting requests per replica
      metadata:
        serverAddress: http://prometheus.monitoring.svc:9090
        query: sum(vllm:num_requests_waiting{model_name="meta-llama/Llama-3.1-8B-Instruct"})
        threshold: "5"
    - type: prometheus               # 2. KV cache: average use across replicas above 0.85
      metricType: Value
      metadata:
        serverAddress: http://prometheus.monitoring.svc:9090
        query: avg(vllm:kv_cache_usage_perc{model_name="meta-llama/Llama-3.1-8B-Instruct"})
        threshold: "0.85"
```

The first trigger uses the default `AverageValue` type: the HPA divides the query result by the replica count. The second uses `Value`, because the query is already an average. The HPA uses the trigger that asks for the most replicas. Without KEDA, you can use a plain HPA with the Prometheus Adapter, which exposes the same queries as custom metrics.

### Cold start: the delay that changes the design

A new web pod starts in 5 s. A new LLM replica takes minutes. Approximate timeline for one new Llama-3.1-8B replica on a cloud Kubernetes cluster (late 2026, varies a lot):

```
t=0        autoscaler decides to add a replica
+1-5 min   cloud provider gives a new GPU node (if none is free; can fail if the region has no GPUs)
+2-6 min   pull the vLLM container image (approx 10 GB or more)
+0.5-3 min download 16 GB of weights (BF16), or read them from a local cache
+0.5 min   load weights into HBM
+0.5-1 min warm-up: torch.compile and CUDA graph capture
------------------------------------------------------------
approx 5-15 min before the first request. For a 70B model (140 GB of weights), add more.
```

A traffic spike reaches its peak in 1-2 minutes. Reactive autoscaling alone is too late. What teams do:

* **Keep a warm floor.** `minReplicaCount` covers normal peak plus one spare.
* **Scale on a schedule** before known events: a product launch, Black Friday, the start of the work day in the US.
* **Cut the cold start:** pre-pull the image on GPU nodes, keep weights on a local NVMe disk or a fast shared volume, and stream weights into the GPU (vLLM supports `--load-format runai_streamer`).
* **Keep the process, release the memory:** vLLM sleep mode (`--enable-sleep-mode`) frees GPU memory between bursts and wakes up much faster than a new start.
* **Spill to the cloud** while new replicas start. This is local0's escalation pattern, used for capacity instead of difficulty.

> 🙋 **Question:** *"So should I scale to zero to save money?"*
>
> Only for traffic that can wait minutes. Scale-to-zero suits an internal eval model or a demo that runs a few times per day. An H100 costs approx $2-3 per hour on RunPod or Lambda (late 2026, check current price), approx $1,500-2,200 per month if always on. If the first user each morning waits 10 minutes, scale-to-zero is a bad trade for interactive traffic. Modal and similar platforms sell fast cold start (seconds, with snapshots) as their main feature, because this problem is real.

---

## SLO-aware goodput as the control target

**Picture it.** A kitchen that sends out 100 plates per hour, 60 of them cold, is not better than a kitchen that sends out 80 hot plates. Guests count the hot plates. Goodput counts the hot plates.

**How it works.** Every control in this lesson needs one target number. Throughput is the wrong one. A fleet can show high throughput while every user waits too long.

**Goodput** = requests per second that complete **within all SLOs**. For example, TTFT p95 < 1 s and TPOT p95 < 50 ms. See [Latency & Cost Metrics](metrics.md). The DistServe paper made this the main metric for LLM serving.

| Config | Throughput (req/s) | % within SLO | Goodput (req/s) |
|---|---|---|---|
| Max batch, no admission control | 14 | 40% | 5.6 |
| Max batch 64, admission control | 11 | 97% | 10.7 |
| Max batch 32, admission control | 8 | 99.5% | 8.0 |

The middle row wins, although its throughput is not the highest. Write each control as "this change raised goodput from X to Y". Use that sentence in a design review and in an interview.

---

## Caching at the gateway: exact and semantic

**Picture it.** On Black Friday, a hundred guests ask the host "what time do you close?". The host does not send each one to the kitchen. The host answers from memory. That is a gateway cache. The danger: a guest asks "what time does the *bar* close?", and the host gives the same answer because the question sounds similar.

**How it works.** The gateway can skip the GPU completely for some requests. There are two kinds of gateway cache. Both are different from the prefix cache inside the engine.

| Cache | Key | What it saves | Hit rate (approx) | Risk |
|---|---|---|---|---|
| Exact response cache | Hash of model + messages + parameters | The whole request | High for repeated classification, FAQ buttons, eval reruns. Near 0 for free chat | Stale answers. Wrong if `temperature` > 0 is meant to vary |
| Semantic cache | Embedding of the question, similarity above a threshold | The whole request | 10-30% for narrow support bots, lower elsewhere | Wrong answer for a *similar but different* question |
| Engine prefix cache (vLLM, SGLang) | Hash of KV blocks of the prompt | Prefill of the shared part | 50-90% for agents with long system prompts | Only the cost of a miss |
| Provider prompt caching (Anthropic, OpenAI) | Prompt prefix | Input price discount and TTFT | Same as engine prefix cache | Write cost and time-to-live rules |

The semantic cache has a real danger. "How do I cancel my order?" and "How do I cancel my subscription?" have very similar embeddings. A threshold that catches rephrasings also catches different questions. Rules for a safe semantic cache:

* Key it per tenant and per model. Never share answers across customers.
* Do not cache answers that depend on user data ("Where is *my* order?").
* Use a high threshold (start at approx 0.95 cosine similarity) and measure false hits on a labelled set.
* Give every entry a short time-to-live, and clear it when the source documents change.

For local0, the RAG retrieval already depends on the documents. A semantic cache in front of it must be cleared whenever you re-index.

---

## Cloud escalation and fallback

**Picture it.** The restaurant has a contract with a big caterer across town. When the kitchen is full, or when a guest orders something the kitchen cannot cook, the host phones the caterer. The guest still gets a meal. It costs more, and it may taste different.

**How it works.** Fallback means: if the first choice cannot serve the request, try a second choice. For LLMs, the second choice is often a different model.

### The local0 424 contract

local0 runs a small local Qwen3 model behind a Gravitee gateway. When the local model cannot answer well, the FastAPI service returns **HTTP 424 Failed Dependency**. The gateway sees the 424 and sends the same request to a cloud model. This is a clean contract for three reasons:

* **The decision lives where the knowledge is.** Only the router knows that retrieval found nothing, or that the model is unsure. The gateway does not need to understand the answer.
* **The status code is specific.** 424 does not collide with real errors (500), overload (503) or rate limits (429). A gateway flow can match it exactly.
* **It is cheap to observe.** "Percent of requests with 424" is the escalation rate. It is also your cloud bill driver.

The [Capstone: local0 v2 Router](capstone-router.md) builds this into a full router with eval gating and a cost dashboard.

### Fallback chains and circuit breakers

A production fallback chain for one model name might be:

```
1. self-hosted Llama-3.1-8B pool          (cheapest, fastest TTFT)
2. self-hosted pool in a second region    (same model, same answers)
3. cloud provider A, same model family    (if 1 and 2 return 503 or time out)
4. cloud provider B, a different model    (last resort; different quality, log it)
```

Add a **circuit breaker** on each step. If step 1 fails 50% of calls in 30 s, skip it for 60 s and go straight to step 2. Without the breaker, every request first waits for the timeout of a dead backend.

> 🙋 **Question:** *"Can the gateway fall back in the middle of a streamed answer?"*
>
> Not cleanly. After the first token leaves the gateway, the client has part of an answer. A new model would start a different answer. So fall back only **before the first byte**. Set a short time-to-first-byte timeout (for example 2-5 s) on the primary. If the primary fails after the first token, end the stream with an error event, and let the client retry. This is one reason to keep TTFT low and stable.

---

## How the story ends: the Black Friday rush, control by control

Back to Kettle Help. You now have every control from this lesson. Here is how you use them, from the plan one week before to the review after the night.

Kettle Help runs its customer-support bot on self-hosted Llama-3.1-8B-Instruct with vLLM on H100 80 GB GPUs. The shops it serves open their sales at 00:00 on Friday.

**Normal traffic:** 5 requests/s. **Black Friday forecast:** 10x, so 50 requests/s for the first 2 hours. Each request has 1,500 input tokens (1,200 of them are the shared system prompt and tools) and approx 250 output tokens. SLO: TTFT p95 < 1 s, TPOT p95 < 50 ms.

### Step 1: capacity numbers (one week before)

Your benchmark from [Lab: Your First Benchmark](first-benchmark.md) says one H100 replica meets the SLO up to approx 12 requests/s for this shape (approx 3,000 output tokens/s). Use your own measured number, not this one.

```
replicas for peak   = 50 / 12          = 4.2  -> 5
plus one spare      = 5 + 1            = 6 replicas
concurrency (Little's law):
  time per request  = 0.4 s TTFT + 250 tokens x 0.03 s = 7.9 s
  in flight         = 50 req/s x 7.9 s = approx 395 requests -> approx 66 per replica
KV cache per replica:
  KV per token (Llama-3.1-8B) = 2 x 32 layers x 8 KV heads x 128 x 2 bytes = 131,072 bytes
  per request       = 1,750 tokens x 131,072 B = approx 229 MB
  66 requests       = approx 15 GB  (fits easily next to 16 GB of weights in 80 GB)
cost                = 6 x approx $2.50/h = approx $15/h  (late 2026, check current price)
```

### Step 2: each control, in the order of the request path

| Control | Normal day | Black Friday setting | Why |
|---|---|---|---|
| Authentication + tenant tier | as usual | as usual | Needed to apply all other rules |
| Request-rate guard | 50 req/s per key | 50 req/s per key | Stops a broken client loop |
| Token rate limit | 200k tokens/min per key | unchanged for shoppers, 20k for internal tools | Keep capacity for customers |
| Semantic cache | off | on for 5 FAQ intents ("return policy", "shipping times"), threshold 0.97 | These questions repeat thousands of times on this day |
| Admission control | queue wait > 1 s -> 503 | same | Protects goodput |
| Priority | single class | chat = critical; agent-assist for staff = standard; nightly analytics batch = paused | Batch can wait until Monday |
| Routing | least-loaded | prefix-aware with load bound | 1,200 of 1,500 tokens are shared. Hits cut prefill 5x |
| Autoscaling | min 2, max 8, on queue | **pre-scale to 6 at 23:00** on Thursday; max 10 | Cold start is 5-15 min; the spike peaks in 2 min |
| Fallback | none | cloud model for overflow when all replicas refuse | Spill instead of 503 for paying customers |
| Observability | standard dashboard | war-room dashboard: goodput, queue, KV use, preemptions, 503 rate, cloud spill $ | You decide from numbers, not feelings |

### Step 3: the night itself

![Black Friday: demand, capacity and the cold-start gap](../assets/boards/inference/inf-gateway-black-friday.png)

```
23:00  pre-scale job sets min replicas to 6 (capacity approx 6 x 12 = 72 req/s). All warm by 23:12.
00:00  sales open. Arrivals go from 5 to 85 req/s in 90 s. The forecast (50) was wrong.
00:01  queues grow on all replicas. Prefix routing holds the cache hit rate at approx 80%.
00:01-00:12  demand is above capacity. Admission control refuses approx 13 req/s
       (approx 15%). For paying customers, the fallback route spills them to the cloud model.
00:03  KEDA sees sum(waiting) / replicas > 5 and asks for 8 replicas (capacity 96 req/s).
       No new replica is ready until 00:12.
00:12  replicas 7 and 8 are ready. 503 rate goes to 0. Cloud spill stops.
02:00  traffic falls. Scale-down removes 1 replica per 5 min, back to 2 by 05:00.
```

### Step 4: the numbers you write in the post-incident review

* Goodput at peak: approx 72 req/s within SLO from the GPU fleet, plus approx 13 req/s served by the cloud spill.
* Time with spill or 503s: approx 11 minutes, approx 15% of requests in that window. Action: pre-scale to 8, not 6, next year.
* Cloud spill cost: 13 req/s x 660 s = approx 8,600 requests. Each is 1,500 input + 250 output tokens, approx $0.00825 at $3/$15 per 1M. Total approx $71. Two extra idle H100s for the whole week cost approx $840.
* Prefix cache hit rate: 80%. Action: move the order-status tool definition out of the system prompt middle, so the prefix is identical for all intents.

Look back at the three problems from the story. **The rush beat new GPUs:** the pre-scale at 23:00 and the cloud spill covered the 11-minute gap. **One big tenant ate the kitchen:** token limits per key, not request limits, kept each tenant inside its share. **Round-robin scattered the notebooks:** prefix-aware routing with a load bound held the cache hit rate at approx 80%. The CEO gets a one-page review with numbers, not a story about luck.

---

## 🛠️ Build it

This lesson feeds the Part 4 project, the [local0 v2 router](capstone-router.md) in Lesson 14. Write these numbers into your repo before you move on:

| Experiment | Number to record | Your value |
|---|---|---|
| `route_sim.py`, 4 strategies | cache hit %, prefill Mtok, max/mean load | |
| `route_sim.py` with `CACHE_SLOTS = 40` | same three columns | |
| `admission_sim.py` | goodput req/s with and without admission control | |
| `admission_sim.py` at `arrival_rate=45` | goodput, both modes | |
| Real vLLM, 2 replicas, round-robin vs session affinity (agent workload from [agent-workloads.md](agent-workloads.md)) | `vllm:prefix_cache_hits_total / vllm:prefix_cache_queries_total`, TTFT p50/p95 | |

Chart to draw: **cache hit rate (y) vs routing strategy (x)**, with a second axis for max/mean load. One chart per claim.

---

## ✅ Check yourself

1. Two tenants each send 100 requests per minute. Tenant A sends 1,500-token prompts, tenant B sends 100,000-token prompts. Why does a request limit fail here, and what limit do you use?
<details><summary>Answer</summary>

The request limit treats both as equal, but B uses approx 67x more prefill work per request. Use a token rate limit (input + output tokens per minute), with a reservation of `max_tokens` at admission and a refund after the response. Keep a request-rate guard only as a flood guard.
</details>

2. Why does pure hash-based prefix routing create hot spots, and how do real routers fix it?
<details><summary>Answer</summary>

All requests of one large tenant (or one popular system prompt) hash to one replica. That replica saturates while others idle. Real routers combine a cache-match score with a load score (Dynamo: overlap weight vs decode blocks; llm-d: prefix-cache scorer vs queue scorer). They prefer the cached replica unless it is much busier.
</details>

3. The HPA on CPU never scales your vLLM Deployment. Why? Name two better signals.
<details><summary>Answer</summary>

vLLM uses one or two CPU cores at any load, because the work is on the GPU. Better signals: `vllm:num_requests_waiting` (queue depth) and `vllm:kv_cache_usage_perc`. Use TTFT p95 as the check that the targets are right.
</details>

4. What is the difference between 429 and 503 at an inference gateway?
<details><summary>Answer</summary>

429 means *this caller* is over its own limit (rate limit, quota, budget). 503 with `Retry-After` means *the service* is overloaded for everybody. Clients and dashboards need the difference: 429 is a customer problem, 503 is a capacity problem.
</details>

5. A new replica takes 10 minutes to start. The spike peaks in 2 minutes. List three things you do.
<details><summary>Answer</summary>

Pre-scale on a schedule before known events. Keep a warm floor of replicas. Reduce cold start (pre-pulled images, local weights, weight streaming, sleep mode). While replicas start, use admission control and spill overflow to a cloud model.
</details>

6. Why can the gateway not fall back to another model in the middle of a stream?
<details><summary>Answer</summary>

The client already shows part of the answer from the first model. A second model would start a different answer. Fall back only before the first byte, with a short time-to-first-byte timeout.
</details>

7. Config X gives 14 req/s with 40% inside the SLO. Config Y gives 11 req/s with 97% inside the SLO. Which is better and why?
<details><summary>Answer</summary>

Y. Goodput of X = 14 x 0.40 = 5.6 req/s. Goodput of Y = 11 x 0.97 = approx 10.7 req/s. Users feel goodput, not throughput.
</details>

8. Give one reason a semantic cache is dangerous for a support bot.
<details><summary>Answer</summary>

Similar questions can need different answers ("cancel my order" vs "cancel my subscription"), and many answers depend on user data ("where is *my* order"). A cache hit returns a confident wrong answer. Key it per tenant, use a high threshold, skip personal questions and measure false hits.
</details>

---

## 🎯 Interview angle

Interviewers for inference platform roles probe this layer with design questions. Typical prompts:

* *"Design the serving front end for a chat product with 10,000 concurrent users."*
* *"Our GPU utilisation is 100% but users complain. What do you look at?"*
* *"How do you rate-limit an LLM API fairly across customers?"*
* *"How would you route requests to maximise prefix cache hits without hot spots?"*

A strong answer shape:

1. **Name the unit of cost.** "LLM requests vary 1,000x in cost, so I limit and route on tokens, not requests."
2. **Name the target.** "I optimise goodput under a TTFT and TPOT SLO, not raw throughput."
3. **Walk the request path.** Auth, token limit and budget, cache, admission control, priority, cache-aware routing with a load bound, fallback before the first byte.
4. **Name the scaling signal and the delay.** "Scale on queue depth and KV use. Cold start is minutes, so I keep a warm floor, pre-scale for known events and spill to a cloud model."
5. **Give a number.** "In my simulation, bounded prefix routing kept 88% cache hits with even load, against 61% for round-robin."
6. **Show the gateway background.** "This is the same pattern as API gateway rate limiting and circuit breaking, with tokens as the unit and the KV cache as state that makes routing matter."

---

## 📚 Go deeper

* Kubernetes blog, *Introducing Gateway API Inference Extension* (June 2025): `InferencePool`, endpoint picker, model-aware routing.
* Gateway API Inference Extension project docs (kubernetes-sigs): API reference for `InferencePool` and `InferenceObjective`.
* llm-d project docs and Red Hat Developer articles on llm-d intelligent inference scheduling: prefix-cache scorer and queue scorer.
* NVIDIA Dynamo docs, *KV Cache Routing* / *Router Guide*: the overlap-score cost and its tuning.
* vLLM Production Stack docs: router logic, prefix-aware and KV-cache-aware routing.
* Envoy AI Gateway docs, *Usage-based rate limiting* and *Quota policy*.
* Gravitee APIM docs, *AI Token Rate Limit* policy for LLM proxies.
* Zhong et al., *DistServe: Disaggregating Prefill and Decoding for Goodput-optimized Large Language Model Serving* (OSDI 2024): the goodput definition.
* Google SRE Book, chapter *Handling Overload*, and the SRE Workbook chapter *Alerting on SLOs*: load shedding and criticality classes.
* KEDA docs, *Prometheus scaler*.
