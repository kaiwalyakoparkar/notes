# Lesson 14: Capstone: local0 v2 Router

**Part 4: Running it in production** · the Part 4 project · about 24 hours (approx 12 working days at 2 hours per day) · [previous lesson](parallelism.md) · [next lesson](gpu-programming.md)

> **Builds on:** [Lesson 11: The Inference Gateway](gateway.md) (routing, limits, fallback, the 424 contract), [Lesson 12: Observability for Inference](observability.md) (metrics, traces, cost), [Lesson 5: vLLM Deep Dive](vllm.md) and [Lesson 6: SGLang, llama.cpp & Local](sglang-and-local.md) (the local engine), [Lesson 8: Quantization](quantization.md) (which local model fits), and [LLM Evaluation](../ai-engineering/evaluation.md) (eval sets and graders).

---

## The story

For thirteen lessons, you fixed Kettle's problems: slow first words, full KV caches, the Black Friday rush, the 3 a.m. page, the 70B model that did not fit. This lesson leaves Kettle. Now you build the same ideas into **your own project**, so you can show it to anyone.

You already have local0 v1. A small Qwen3 model runs on your Mac through Ollama. A FastAPI RAG service answers questions with it. When the small model cannot answer, the service returns HTTP 424, and your Gravitee gateway sends the question to a cloud model. It works. But an interviewer asks three questions, and you have no answer yet:

* *"How do you decide which questions are too hard for the small model?"*
* *"How do you know a change to that rule does not make the answers worse?"*
* *"How much money does it save, and when does it stop saving money?"*

![Your project: a small kitchen at home, a caterer on call](../assets/boards/inference/inf-capstone-story.png)

local0 v2 answers all three with numbers. Easy questions stay on the cheap local model. Hard ones escalate to the cloud through the 424 contract. A rinne-style eval gate (scored rounds on a dev set, a holdout set that decides) blocks bad changes. A cost dashboard proves the savings. This is the Part 4 project.

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| Router | The service that reads each request and picks who answers it | The head waiter |
| Route / reason | Where a request went (local or cloud) and why | The ticket on the order: "to caterer, cake too big" |
| Escalation | Sending a request to the bigger, more expensive cloud model | Calling the caterer |
| HTTP 424 Failed Dependency | The status code local0 sends to say "the local model cannot do this one" | A note to the manager: "please call the caterer" |
| Fail open | If the local engine fails, answer from the cloud instead of with an error | The in-house chef is sick, the caterer cooks |
| Circuit breaker | After a failure, skip the broken engine for a while | A "closed" sign on the in-house kitchen for 30 s |
| Routing policy | The ordered list of rules that decide the route | The head waiter's rule card |
| Eval set | A fixed list of questions with checks a script can run | The food critic's fixed menu |
| Dev / holdout split | Questions you tune on / questions you only use to decide "ship or not" | Practice menu / final exam menu |
| Eval gate | A script that blocks a change if holdout numbers get worse | The critic who can say "no" |
| Cost per answered request | Total cost divided by the number of correct answers | Price per meal the guest liked |
| Crossover (break-even) | The daily volume where a rented GPU becomes cheaper than all-cloud | The day the own kitchen pays for itself |
| Cascade | Answer locally first, check confidence, escalate if low | Taste the toast before you serve it |
| SLO budget rule | Escalate when the local queue would make the answer too late | Call the caterer when the line is too long |

## What you will be able to do

* Build an OpenAI-compatible router that streams, routes each request to a local engine or a cloud model, and fails open.
* Write a routing policy from real signals: prompt length, tenant tier, difficulty, retrieval confidence and SLO budget.
* Gate every routing change and every new local model behind a fixed eval set with a holdout split.
* Show cost per answered request, escalation share and TTFT by route on a dashboard.
* Present the project as proof: a README, a blog post and six charts.

---

## What you build, and why it is the right proof

local0 v1 already exists: a FastAPI RAG service behind a Gravitee gateway. It runs a small Qwen3 model through Ollama on your Mac. When the local model cannot answer, it returns **HTTP 424**, and the gateway sends the question to a cloud model.

local0 v2 turns that into an **inference router** that a platform team at a model lab or GPU cloud would recognise:

| v1 (today) | v2 (this capstone) |
|---|---|
| One local engine (Ollama) | Pluggable local engine: Ollama or llama-server on the Mac, vLLM or SGLang on a rented GPU |
| One escalation rule inside the RAG code | A routing policy with named reasons, tested on an eval set |
| "It seems to work" | An eval gate with a holdout set that blocks bad changes (the rinne pattern) |
| No numbers | Metrics, traces and a cost dashboard: cost per answered request, % escalated, TTFT by route |
| Local engine down = errors | Fail open to the cloud, with a circuit breaker |

Why this project works in interviews: it touches every layer of this tutorial. You can talk about prefill and decode (TTFT by route), the KV cache (prefix caching on the local engine), quantization (which model fits the GPU), the gateway (424, token limits), observability (dashboards) and economics (the cost crossover). And every claim has a chart.

**The kitchen version.** The restaurant has a small in-house kitchen (your local GPU or Mac) and a contract with a big catering company across town (the cloud model). The head waiter (the router) reads each order. A toast order goes to the in-house chef. A wedding cake goes to the caterer. When the in-house chef is sick, every order goes to the caterer, and no guest sees an empty plate. The manager (the gateway) holds the money and signs the caterer's bills. Once a month, a food critic tastes a fixed menu (the eval set) before the head waiter changes the rules.

**In real products.** Real products use the same pattern. Cursor, Perplexity and many support platforms route between cheap fast models and expensive strong ones. Research names this **LLM routing** or **model cascades**: RouteLLM (LMSYS, 2024) trained routers on preference data and reported over 85% cost reduction on MT Bench while keeping 95% of GPT-4 quality. FrugalGPT (Stanford, 2023) used cascades with a scorer, and reported large cost cuts at equal accuracy on its benchmarks.

---

## Architecture

**Picture it.** Each person in the restaurant has one job. The manager at the door holds the money and the guest list. The head waiter decides who cooks each order. The in-house chef cooks the easy orders. The caterer cooks the hard ones. A clerk writes everything in the ledger. Nobody does two jobs.

![local0 v2 architecture](../assets/boards/inference/inf-capstone-architecture.png)

```
client (OpenAI SDK)
   |
   v
Gravitee gateway ......... auth, tenant tier header, token rate limit, $ budget, traceparent
   |
   v
local0 v2 router (FastAPI) ... decide(route, reason) -> local or escalate
   |                 \
   v                  \  424 (gateway escalates)  or  direct call (router escalates)
local engine           v
(Ollama / llama-server  cloud model (OpenAI-compatible API)
 / vLLM / SGLang)
   |
   v
Prometheus + Grafana + OTel collector ... router, engine and (if GPU) DCGM metrics
```

Each box has one job:

| Component | Job | Runs where |
|---|---|---|
| Gravitee | Identity, tenant tier (`x-tenant-tier` header), token rate limit and budget for cloud calls, the 424 escalation flow | Your existing Gravitee setup |
| Router | Choose the route, stream the answer, fail open, emit metrics and spans | Mac (dev) or a small CPU VM |
| Local engine | Serve the local model with an OpenAI-compatible API | Mac: Ollama or llama-server. GPU: vLLM or SGLang on an L4 / RTX 4090 |
| Cloud model | Answer what the local model cannot | OpenAI, or Anthropic through its OpenAI-compatible endpoint (check the docs for the base URL and model names) |
| Eval harness | Score every change on a fixed set with a holdout | Your Mac, and CI |
| Observability | Dashboard and alerts | Docker on the Mac (the lab in [observability.md](observability.md)) |

### Two escalation modes, and when to use each

| Mode | How it works | Use it when |
|---|---|---|
| **`424` (contract mode)** | The router returns `424 Failed Dependency` with a reason. The Gravitee flow calls the cloud model | You want cloud keys, token budgets and audit logs at the gateway. This is local0 v1's behaviour |
| **`direct`** | The router calls the cloud model itself and streams the answer back | No gateway in the path (local dev), or you want one hop less |

The sketch below supports both with one environment variable. In both modes, the response header `x-route` says who answered, and `x-route-reason` says why.

> 🙋 **Question:** *"Why 424 and not 503 or 307?"*
>
> 503 means "the service is overloaded", so a gateway may retry the same backend, which is wrong here. 307 would send the client to the cloud directly, which leaks the cloud endpoint and skips the gateway's budget. 424 Failed Dependency says "I could not do this, because something I depend on cannot". Nothing else in the stack sends it, so the gateway flow can match it exactly and count it as the escalation rate.

---

## The routing policy

**Picture it.** The head waiter has a rule card. The cheap, certain questions come first: "is the kitchen open?", "is this a VIP guest?". The harder judgement ("is this dish too difficult for our chef?") comes later. Each time the waiter sends an order out, they write the reason on the ticket.

![decide(): cheap, certain rules first. Every exit has a reason.](../assets/boards/inference/inf-capstone-policy.png)

**How it works.** The policy is a function: `decide(request, tenant) -> (route, reason)`. Every reason is a label on a metric, so you can see why each request went where it went. Start with cheap rules. Add learned signals only when the eval set shows the rules fail.

| Signal | Rule (start values) | Why it works | Cost of the check |
|---|---|---|---|
| **Engine health** | Circuit open (local failed in the last 30 s) -> cloud | Do not wait for a timeout on a dead engine | Zero |
| **Tenant tier** | `premium` -> cloud | Some customers pay for the best model | Zero |
| **Prompt length** | > 6,000 estimated tokens -> cloud | A small local model and a small KV cache handle long contexts badly. See [KV Cache Math](kv-cache.md) | Zero (4 characters per token estimate) |
| **Difficulty keywords** | "prove", "legal", "contract", "step by step", ... -> cloud | Crude, but a good baseline to beat | Zero |
| **Retrieval confidence** (local0 RAG) | Best chunk similarity < threshold -> cloud | No good context = the small model will guess | Already computed by RAG |
| **SLO budget** | Local queue wait estimate + local TTFT > TTFT budget -> cloud | Capacity escalation: spill instead of queue (see the Black Friday scenario in [gateway.md](gateway.md)) | One metric read |
| **Learned router** (later) | Classifier on the prompt embedding predicts "local will fail" -> cloud | RouteLLM-style. Trained on your eval labels | One embedding call, approx 5-20 ms |
| **Cascade** (later) | Answer locally, score confidence (mean token log-probability or a self-check), escalate if low | Catches hard questions the classifier misses | Local generation time is spent, then cloud time too |

The order matters: health and tier first (cheap and certain), then length, then quality signals. The SLO-budget rule is the one most hobby projects miss. It is the reason this is an *inference* router and not only a *model* router.

### The SLO-budget rule, in code

The router sketch in the next section does not include the capacity rule. When the local engine is vLLM, append this code to `router.py` (it reuses its `os`, `httpx`, `asyncio`, `client` and `app`). A background task reads the queue length every 2 seconds. `decide()` spills to the cloud when the queue is long:

```python
from prometheus_client.parser import text_string_to_metric_families

LOCAL_METRICS = os.getenv("LOCAL_METRICS_URL", "http://localhost:8000/metrics")
MAX_LOCAL_WAITING = int(os.getenv("MAX_LOCAL_WAITING", "8"))   # tune with load test L4
local_waiting = 0.0

async def poll_queue():
    global local_waiting
    while True:
        try:
            text = (await client.get(LOCAL_METRICS)).text
            local_waiting = sum(s.value for f in text_string_to_metric_families(text)
                                for s in f.samples if s.name == "vllm:num_requests_waiting")
        except httpx.HTTPError:
            pass                                       # health is the circuit breaker's job
        await asyncio.sleep(2)

@app.on_event("startup")
async def start_poll():
    asyncio.create_task(poll_queue())

# in decide(), after the tier rule:
#     if local_waiting > MAX_LOCAL_WAITING: return "cloud", "local_queue_full"
```

How to choose `MAX_LOCAL_WAITING`: from load test L4, find the queue length where local TTFT p95 crosses your budget. For llama-server, read `llamacpp:requests_deferred` instead. A 2-second-old value is acceptable: the queue changes over seconds, not milliseconds.

> 🙋 **Question:** *"Why not ask the local model 'is this question hard?' before it answers?"*
>
> You can, and it is a valid signal. But it costs a full prefill of the prompt, plus a few output tokens, on every request. For a 1,500-token RAG prompt on an L4, that prefill alone is a large share of the local TTFT. The cheap signals (length, retrieval score) cost nothing. Use the self-assessment only if the eval set shows it beats them, and measure the added TTFT.

> 🙋 **Question:** *"Keyword rules look naive. Will interviewers laugh?"*
>
> Not if you show the numbers. A strong story is: "Rules v1 escalated 30% with 92% holdout pass rate. The retrieval-confidence rule cut escalation to 22% at the same pass rate. A learned router did not beat it on my 100-item set, so I kept the simple one." That is engineering judgement with evidence. The naive part would be a learned router without an eval set.

---

## The router: a minimal FastAPI sketch

**Picture it.** To every guest, the restaurant has one front door and one menu. The guest never knows which kitchen cooked the meal. The router speaks the OpenAI API on both sides, so any client and any engine plug in without a change.

**How it works.** This router is approx 100 lines. It was tested against Ollama on a Mac: local route, `424` escalation, `direct` escalation, streaming, fail-open when the local engine is down or the model is missing, and the circuit breaker.

### 🧪 Try it yourself: run the router on your Mac

**💻 Mac.** You need Ollama running (`ollama serve`) and one small model (`ollama pull qwen2.5:1.5b`).

```python
# router.py: local0 v2 inference router. OpenAI-compatible, streams, escalates to the cloud.
# run: LOCAL_BASE_URL=http://localhost:11434/v1 LOCAL_MODEL=qwen2.5:1.5b uvicorn router:app --port 9000
import asyncio, json, os, time
import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse, Response
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST

LOCAL = os.getenv("LOCAL_BASE_URL", "http://localhost:8000/v1")      # vLLM, SGLang, llama-server or Ollama
LOCAL_MODEL = os.getenv("LOCAL_MODEL", "Qwen/Qwen3-8B")
CLOUD = os.getenv("CLOUD_BASE_URL", "https://api.openai.com/v1")      # any OpenAI-compatible cloud API
CLOUD_MODEL = os.getenv("CLOUD_MODEL", "set-me")                       # the cloud model name
CLOUD_KEY = os.getenv("CLOUD_API_KEY", "")
MODE = os.getenv("ESCALATION_MODE", "424")           # "424": gateway escalates; "direct": router calls the cloud
MAX_LOCAL_PROMPT_TOKENS = int(os.getenv("MAX_LOCAL_PROMPT_TOKENS", "6000"))
FIRST_BYTE_TIMEOUT = float(os.getenv("FIRST_BYTE_TIMEOUT", "5"))
HARD_WORDS = ("prove", "legal", "contract", "diagnose", "step by step", "compare and contrast")

ROUTES = Counter("router_requests_total", "Requests by route and reason", ["route", "reason"])
TTFT = Histogram("router_ttft_seconds", "Client-side TTFT by route", ["route"],
                 buckets=(0.1, 0.25, 0.5, 0.75, 1.0, 2.5, 5.0, 10.0))
TOKENS = Counter("router_tokens_total", "Tokens by route and kind", ["route", "kind"])

app = FastAPI()
client = httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=2.0))
local_down_until = 0.0                                # a one-line circuit breaker

def decide(body, tier):
    """Return (route, reason). Cheap rules first; a model-based difficulty score can replace them later."""
    text = " ".join(m.get("content", "") for m in body.get("messages", []) if isinstance(m.get("content"), str))
    est_tokens = len(text) // 4                       # simplification: 4 chars/token estimate, use the tokenizer if limits get tight
    if time.monotonic() < local_down_until:
        return "cloud", "local_circuit_open"
    if tier == "premium":
        return "cloud", "tenant_tier"
    if est_tokens > MAX_LOCAL_PROMPT_TOKENS:
        return "cloud", "prompt_too_long"
    if any(w in text.lower() for w in HARD_WORDS):
        return "cloud", "hard_keyword"
    return "local", "default"

async def escalate(body, reason, stream):
    ROUTES.labels("cloud", reason).inc()
    if MODE == "424":                                 # the local0 contract: the gateway sees 424 and calls the cloud
        return JSONResponse({"error": {"type": "escalate", "reason": reason}}, status_code=424,
                            headers={"x-route": "cloud", "x-route-reason": reason})
    return await proxy(CLOUD, CLOUD_MODEL, CLOUD_KEY, body, stream, "cloud", reason)

async def proxy(base, model, key, body, stream, route, reason):
    body = {**body, "model": model}
    headers = {"Authorization": f"Bearer {key}"} if key else {}
    t0 = time.perf_counter()
    if not stream:
        r = await client.post(f"{base}/chat/completions", json=body, headers=headers)
        if route == "local":
            r.raise_for_status()                      # any local error -> the caller escalates
        TTFT.labels(route).observe(time.perf_counter() - t0)
        u = r.json().get("usage") or {}
        TOKENS.labels(route, "in").inc(u.get("prompt_tokens", 0)); TOKENS.labels(route, "out").inc(u.get("completion_tokens", 0))
        return Response(r.content, status_code=r.status_code, media_type="application/json",
                        headers={"x-route": route, "x-route-reason": reason})
    body["stream_options"] = {"include_usage": True}
    req = client.build_request("POST", f"{base}/chat/completions", json=body, headers=headers)
    resp = await client.send(req, stream=True)
    if resp.status_code != 200:
        content = await resp.aread(); await resp.aclose()
        if route == "local":
            raise httpx.HTTPStatusError("local engine error", request=req, response=resp)
        return Response(content, status_code=resp.status_code, media_type="application/json")
    async def gen():
        first = True
        try:
            async for line in resp.aiter_lines():
                if first and line.startswith("data:"):
                    TTFT.labels(route).observe(time.perf_counter() - t0); first = False
                if line.startswith("data:") and '"usage"' in line and "[DONE]" not in line:
                    u = json.loads(line[5:]).get("usage") or {}
                    TOKENS.labels(route, "in").inc(u.get("prompt_tokens", 0))
                    TOKENS.labels(route, "out").inc(u.get("completion_tokens", 0))
                yield line + "\n"
        finally:
            await resp.aclose()
    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"x-route": route, "x-route-reason": reason})

@app.post("/v1/chat/completions")
async def chat(request: Request):
    global local_down_until
    body = await request.json()
    stream = bool(body.get("stream"))
    route, reason = decide(body, request.headers.get("x-tenant-tier", "standard"))
    if route == "cloud":
        return await escalate(body, reason, stream)
    try:
        # fail open: if the local engine does not start to answer in time, escalate.
        # For a stream, the wait ends when response headers arrive; for a normal call, when the body arrives.
        resp = await asyncio.wait_for(proxy(LOCAL, LOCAL_MODEL, "", body, stream, "local", reason),
                                      FIRST_BYTE_TIMEOUT if stream else 60)
        ROUTES.labels("local", reason).inc()
        return resp
    except (httpx.HTTPError, asyncio.TimeoutError):
        local_down_until = time.monotonic() + 30      # skip the local engine for 30 s
        return await escalate(body, "local_error", stream)

@app.get("/metrics")
def metrics():
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
```

Start it, in 424 mode, with Ollama as the local engine:

```bash
pip install fastapi uvicorn httpx prometheus_client
LOCAL_BASE_URL=http://localhost:11434/v1 LOCAL_MODEL=qwen2.5:1.5b uvicorn router:app --port 9000
```

Send four requests:

```bash
# 1. easy question -> local
curl -s -i localhost:9000/v1/chat/completions -H 'content-type: application/json' \
  -d '{"model":"auto","messages":[{"role":"user","content":"Say hi in 3 words."}],"max_tokens":20}'
# 2. streaming -> local, SSE lines come back one by one
curl -s -N localhost:9000/v1/chat/completions -H 'content-type: application/json' \
  -d '{"model":"auto","stream":true,"messages":[{"role":"user","content":"Count 1 to 5."}],"max_tokens":30}'
# 3. hard keyword -> 424
curl -s -i localhost:9000/v1/chat/completions -H 'content-type: application/json' \
  -d '{"model":"auto","messages":[{"role":"user","content":"Review this contract clause for legal risk."}]}'
# 4. premium tenant -> 424 with reason tenant_tier
curl -s -i localhost:9000/v1/chat/completions -H 'x-tenant-tier: premium' -H 'content-type: application/json' \
  -d '{"model":"auto","messages":[{"role":"user","content":"hi"}]}'
curl -s localhost:9000/metrics | grep '^router_'
```

**What to expect:**

```
1. HTTP/1.1 200 OK, x-route: local, x-route-reason: default, a short JSON answer
2. data: {"id":"chatcmpl-...","object":"chat.completion.chunk",...,"delta":{"content":"Sure"}...}  (many lines)
3. HTTP/1.1 424 Failed Dependency, x-route-reason: hard_keyword
4. HTTP/1.1 424 Failed Dependency, x-route-reason: tenant_tier
router_requests_total{reason="default",route="local"} 2.0
router_requests_total{reason="hard_keyword",route="cloud"} 1.0
router_requests_total{reason="tenant_tier",route="cloud"} 1.0
```

Now test fail-open. Stop the router. Start it with a wrong local port, `direct` mode, and a second Ollama model as a stand-in for the cloud:

```bash
ollama pull qwen3:0.6b
LOCAL_BASE_URL=http://localhost:11999/v1 CLOUD_BASE_URL=http://localhost:11434/v1 CLOUD_MODEL=qwen3:0.6b \
  ESCALATION_MODE=direct uvicorn router:app --port 9000
```

Send request 1 twice. The first answer has `x-route-reason: local_error`. The second has `x-route-reason: local_circuit_open`: the router did not even try the dead engine.

**What to notice:**

* The client used one endpoint and one API shape for all routes. Any OpenAI SDK works against the router.
* Fail-open happens **before the first byte**. After the first token is streamed, the router cannot switch models (see [gateway.md](gateway.md#cloud-escalation-and-fallback)).
* For a stream, the timeout covers only the wait for response headers. Many engines send headers before the first token (vLLM does), so a very slow prefill is not caught. If your SLO needs it, add a first-chunk timeout inside `gen()`.
* The policy reason is on every metric. One PromQL query shows why the cloud bill grew.

### Connect Gravitee (424 mode)

In Gravitee, keep the flow from local0 v1: the router is the primary endpoint, and a response with status 424 triggers a call to the cloud endpoint. Add three things for v2:

1. **Set the tier header.** Remove any incoming `x-tenant-tier` header from the client request, then set it from the plan or application of the caller, so the router can apply the tier rule. Allow the router to accept traffic only from the gateway (network policy or a shared secret header). If you do not, a client can send `x-tenant-tier: premium` itself and force cloud spend.
2. **Limit cloud tokens.** Put the AI token rate limit (Gravitee APIM 4.10+ LLM proxy) on the cloud path, so escalations cannot exceed the budget.
3. **Forward `traceparent`.** One trace then covers gateway, router and engine.

---

## Eval gating: no routing change ships without the holdout

**Picture it.** Before the head waiter gets a new rule card, a food critic tastes a fixed menu. The critic practises on some dishes (dev) and keeps a sealed envelope of other dishes (holdout). The envelope opens only for the final "yes or no". If the critic saw the envelope while practising, the final test means nothing.

**How it works.** A routing change changes answers. A new local model changes answers. Without an eval gate, you find out from users. The gate is the same idea as rinne: run rounds on a **dev** set while you tune, keep a **holdout** set aside, and use the holdout only to decide "ship or not".

![The eval gate](../assets/boards/inference/inf-capstone-eval-gate.png)

### The eval set

* **Size:** start with 60-100 items. Take real questions from local0 logs (remove personal data). Add the hard cases users complained about.
* **Split:** approx 70% dev, 30% holdout. Never tune thresholds while you look at holdout results.
* **Labels:** for each item, a check that a script can run: words that must appear, a regular expression, a number, or a rubric for an LLM judge (see [LLM Evaluation](../ai-engineering/evaluation.md)).
* **Coverage:** easy questions (should stay local), hard questions (should escalate), long prompts, questions with no good retrieval match.
* **Refresh:** every few months, move the holdout into dev and write a new holdout. Otherwise you slowly tune to it.

```json
{"id": "q01", "split": "dev", "question": "What is the capital of France? Answer in one word.", "must_include": ["paris"]}
{"id": "q02", "split": "dev", "question": "What is 12 times 12? Answer with the number only.", "must_include": ["144"]}
{"id": "q03", "split": "dev", "question": "Which HTTP status code means Too Many Requests? Answer with the number only.", "must_include": ["429"]}
{"id": "q04", "split": "holdout", "question": "What is the chemical symbol for gold? Answer with the symbol only.", "must_include": ["au"]}
{"id": "q05", "split": "holdout", "question": "Compare and contrast TCP and UDP in two sentences. Mention reliability.", "must_include": ["reliab"]}
{"id": "q06", "split": "holdout", "question": "How many days are in a leap year? Answer with the number only.", "must_include": ["366"]}
```

### 🧪 Try it yourself: score and gate

**💻 Mac.** Keep the router running in 424 mode (from the first lab). `score.py` acts as the gateway: on 424, it calls the cloud model.

```python
# score.py: run the eval set through the router (and the gateway's 424 rule), score, cost and time it.
# usage: python score.py --router http://localhost:9000/v1 --out results/candidate.json
import argparse, json, os, statistics, time
import httpx

CLOUD = os.getenv("CLOUD_BASE_URL", "https://api.openai.com/v1")
CLOUD_MODEL = os.getenv("CLOUD_MODEL", "set-me")
CLOUD_KEY = os.getenv("CLOUD_API_KEY", "")
PRICE = {"cloud_in": 3.00, "cloud_out": 15.00,   # $ per 1M tokens, Sonnet-class list price; check current
         "local": 0.30}                          # $ per 1M tokens, internal price from your cost dashboard

def ask(router, question):
    body = {"model": "auto", "max_tokens": 200, "messages": [{"role": "user", "content": question}]}
    t0 = time.perf_counter()
    r = httpx.post(f"{router}/chat/completions", json=body, timeout=120)
    route = r.headers.get("x-route", "local")
    if r.status_code == 424:                     # what the gateway does on 424: call the cloud model
        hdr = {"Authorization": f"Bearer {CLOUD_KEY}"} if CLOUD_KEY else {}
        r = httpx.post(f"{CLOUD}/chat/completions", json={**body, "model": CLOUD_MODEL}, headers=hdr, timeout=120)
        route = "cloud"
    r.raise_for_status()
    data = r.json(); u = data.get("usage", {})
    tin, tout = u.get("prompt_tokens", 0), u.get("completion_tokens", 0)
    cost = (tin * PRICE["cloud_in"] + tout * PRICE["cloud_out"]) / 1e6 if route == "cloud" \
        else (tin + tout) * PRICE["local"] / 1e6
    return data["choices"][0]["message"]["content"] or "", route, time.perf_counter() - t0, cost

def main(a):
    items = [json.loads(l) for l in open(a.evalset) if l.strip()]
    rows = []
    for it in items:
        answer, route, secs, cost = ask(a.router, it["question"])
        ok = all(k.lower() in answer.lower() for k in it["must_include"])
        rows.append({**it, "answer": answer[:300], "route": route, "seconds": round(secs, 3), "cost": cost, "pass": ok})
    summary = {}
    for split in ("dev", "holdout"):
        rs = [r for r in rows if r["split"] == split]
        if not rs: continue
        secs = sorted(r["seconds"] for r in rs)
        summary[split] = {
            "n": len(rs),
            "pass_rate": round(sum(r["pass"] for r in rs) / len(rs), 3),
            "escalation_rate": round(sum(r["route"] == "cloud" for r in rs) / len(rs), 3),
            "cost_per_answered": round(sum(r["cost"] for r in rs) / max(1, sum(r["pass"] for r in rs)), 6),
            "p95_seconds": secs[min(len(secs) - 1, int(0.95 * len(secs)))],
        }
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    json.dump({"summary": summary, "rows": rows}, open(a.out, "w"), indent=2)
    print(json.dumps(summary, indent=2))

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--router", default="http://localhost:9000/v1")
    ap.add_argument("--evalset", default="evalset.jsonl")
    ap.add_argument("--out", default="results/candidate.json")
    main(ap.parse_args())
```

```python
# gate.py: block a routing change or a new local model unless the holdout numbers hold.
# usage: python gate.py results/baseline.json results/candidate.json   (exit code 1 = do not ship)
import json, sys

RULES = {  # simplification: fixed thresholds; make them per-tenant when tenants get different SLOs
    "max_pass_rate_drop": 0.02,       # holdout pass rate may fall by at most 2 points
    "max_escalation_rate": 0.40,      # at most 40% of holdout requests go to the cloud
    "max_cost_growth": 0.10,          # cost per answered request may grow by at most 10%
    "max_p95_seconds": 8.0,           # end-to-end p95 on the holdout set
}

base = json.load(open(sys.argv[1]))["summary"]["holdout"]
cand = json.load(open(sys.argv[2]))["summary"]["holdout"]
checks = [
    ("pass rate", cand["pass_rate"] >= base["pass_rate"] - RULES["max_pass_rate_drop"], f'{base["pass_rate"]} -> {cand["pass_rate"]}'),
    ("escalation", cand["escalation_rate"] <= RULES["max_escalation_rate"], f'{cand["escalation_rate"]}'),
    ("cost/answered", cand["cost_per_answered"] <= base["cost_per_answered"] * (1 + RULES["max_cost_growth"]),
     f'{base["cost_per_answered"]} -> {cand["cost_per_answered"]}'),
    ("p95 latency", cand["p95_seconds"] <= RULES["max_p95_seconds"], f'{cand["p95_seconds"]} s'),
]
for name, ok, detail in checks:
    print(f"{'PASS' if ok else 'FAIL'}  {name:14} {detail}")
sys.exit(0 if all(ok for _, ok, _ in checks) else 1)
```

Run the baseline. Use a second Ollama model as the "cloud" stand-in while you build. Switch to the real cloud API when the pipeline works.

```bash
CLOUD_BASE_URL=http://localhost:11434/v1 CLOUD_MODEL=llama3.2:3b python score.py --out results/baseline.json
cp results/baseline.json results/candidate.json
python gate.py results/baseline.json results/candidate.json; echo "exit=$?"
```

**What to expect** (from a test run with qwen2.5:1.5b local and llama3.2:3b as the stand-in cloud; your numbers will differ):

```
{
  "dev":     {"n": 3, "pass_rate": 1.0, "escalation_rate": 0.0,   "cost_per_answered": 1.4e-05, "p95_seconds": 0.323},
  "holdout": {"n": 3, "pass_rate": 1.0, "escalation_rate": 0.333, "cost_per_answered": 0.000502, "p95_seconds": 2.731}
}
PASS  pass rate      1.0 -> 1.0
PASS  escalation     0.333
PASS  cost/answered  0.000502 -> 0.000502
PASS  p95 latency    2.731 s
exit=0
```

**What to notice:**

* Question q05 ("compare and contrast") went to the cloud because of the keyword rule. It costs approx 100x more than a local answer at the example prices ($0.0015 vs approx $0.000014). One escalation can dominate the cost of a small set.
* Now make a change: remove `"compare and contrast"` from `HARD_WORDS`, restart the router, score to `results/candidate.json` and run the gate. If the local model fails q05, the pass rate drops, and the gate exits with code 1.
* `cost_per_answered` divides by *correct* answers. A cheap router that answers wrongly gets more expensive by this measure, which is the honest way to count.
* Six items are a smoke test, not an eval. With 6 items, one flip moves the pass rate by 33 points. Use 60-100 items before you trust a 2-point threshold.

### Put the gate in CI

```
.github/workflows/eval-gate.yml (outline)
on: pull_request touching router/policy.py, router/config.yaml, models.yaml
steps:
  1. start the local engine (or use a shared eval endpoint)
  2. start the router with the PR's config
  3. python score.py --out results/candidate.json
  4. python gate.py results/baseline.json results/candidate.json   -> fails the PR on exit 1
  5. upload results/candidate.json as an artifact; comment the summary on the PR
on merge to main: copy candidate.json to baseline.json
```

The same gate runs for a **new local model**: point the router at the new engine, score, gate. A quantized model (AWQ, GGUF Q4, FP8) that is 2x faster but fails 5 more holdout items does not ship. That is the "no hand-waving" rule from [Lesson 8: Quantization](quantization.md), enforced by a script.

---

## The cost dashboard

**Picture it.** An own kitchen is like a rented flat: you pay rent every month, full or empty. The caterer is like a taxi: you pay per ride, and nothing when you stay home. A flat is cheaper than taxis only if you use it enough. The crossover is the point where the flat starts to win.

**How it works.** The question the dashboard answers: *"What does one answered request cost, by route, and when does local pay off?"*

### The cost model

**Local cost is mostly fixed.** You pay per hour, busy or idle:

| Local option | Approx cost per hour | Notes |
|---|---|---|
| Your Mac (already owned) | approx $0.01 of electricity (approx 40 W at $0.30/kWh), or approx $0.10 if you amortise a $2,500 Mac over 3 years of 24/7 | Honest answer: the marginal cost is near zero, but it is not a production server |
| Rented L4 24 GB (Qwen3-8B in FP8 or AWQ fits) | approx $0.40-0.80 | RunPod / Vast.ai / Lambda, late 2026, check current price |
| Rented RTX 4090 24 GB | approx $0.35-0.70 | Faster than L4 (approx 1 TB/s vs 300 GB/s), consumer card |
| H100 80 GB | approx $2-3 | Too big for one 8B model unless traffic is high |

**Cloud cost is fully variable.** You pay per token:

```
one escalated request = 2,000 input + 400 output tokens
  at $3 / 1M input and $15 / 1M output (Sonnet-class list price, check current)
  = 2,000 x 3/1e6 + 400 x 15/1e6 = $0.006 + $0.006 = $0.012
```

**The crossover.** Take an L4 at $0.60/hour, always on: $14.40/day. Assume 25% of requests still escalate:

```
all cloud:  cost/day = N x $0.012
hybrid:     cost/day = $14.40 + 0.25 x N x $0.012
equal when  $14.40 = 0.75 x N x $0.012  ->  N = 1,600 requests/day
```

![Cost per day: all cloud vs hybrid](../assets/boards/inference/inf-capstone-cost.png)

| Requests/day | All cloud | Hybrid (L4 + 25% escalation) | Hybrid cost per request |
|---|---|---|---|
| 500 | $6.00 | $15.90 | $0.0318 |
| 1,600 | $19.20 | $19.20 | $0.0120 |
| 5,000 | $60.00 | $29.40 | $0.0059 |
| 10,000 | $120.00 | $44.40 | $0.0044 |
| 20,000 | $240.00 | $74.40 | $0.0037 |

Below approx 1,600 requests/day, the rented GPU loses money. That is a real and useful result. Say it in the blog. On the Mac, the fixed cost is near zero, so local wins at any volume, but the Mac is not a 24/7 server.

> 🙋 **Question:** *"The local model is 'free' on my Mac. Why count any local cost at all?"*
>
> Because the blog and the interview are about production, and production local is a rented or bought GPU. Also, the escalation share changes the answer more than the GPU price does. At 50% escalation, the break-even rises from 1,600 to 2,400 requests/day ($14.40 = 0.5 x N x $0.012). Better routing moves the crossover more than a cheaper GPU does.

### 🧪 Try it yourself: find your own crossover

**🧮 Pencil, or Python.** Use your numbers: your GPU price, your measured escalation share, your average tokens per escalated request.

```python
gpu_per_hour = 0.60            # your GPU, $ per hour, always on
esc = 0.25                     # escalation share from score.py (holdout)
tin, tout = 2000, 400          # average tokens per escalated request, from router_tokens_total
p_in, p_out = 3.00, 15.00      # cloud $ per 1M tokens, check current
cloud_req = (tin * p_in + tout * p_out) / 1e6
breakeven = gpu_per_hour * 24 / ((1 - esc) * cloud_req)
print(f"one cloud request ${cloud_req:.4f}; break-even {breakeven:,.0f} requests/day")
for n in (1_000, 5_000, 20_000):
    hybrid = gpu_per_hour * 24 + esc * n * cloud_req
    print(f"{n:>6}/day  all-cloud ${n * cloud_req:7.2f}  hybrid ${hybrid:6.2f}  saving {1 - hybrid / (n * cloud_req):5.0%}")
```

**Expected output** with the default values:

```
one cloud request $0.0120; break-even 1,600 requests/day
  1000/day  all-cloud $  12.00  hybrid $ 17.40  saving  -45%
  5000/day  all-cloud $  60.00  hybrid $ 29.40  saving   51%
 20000/day  all-cloud $ 240.00  hybrid $ 74.40  saving   69%
```

**What to notice:**

* The saving never reaches 75% (1 - escalation share), however high the volume. The escalated share sets the ceiling.
* Change `esc` to 0.5. Break-even moves to 2,400. Change `gpu_per_hour` to 2.50 (an H100). Break-even moves to 6,667. The router quality matters as much as the hardware price.
* This model assumes one GPU can carry all the local traffic. At 20,000 requests/day, check that with load test L3. If one GPU cannot carry it, add a second GPU to the fixed cost.

### The panels

Build them in the Grafana from the [observability lab](observability.md). The router exports `router_requests_total{route,reason}`, `router_tokens_total{route,kind}` and `router_ttft_seconds{route}`.

| Panel | PromQL (example prices: L4 $0.60/h, cloud $3 / $15 per 1M) |
|---|---|
| Escalation share | `sum(rate(router_requests_total{route="cloud"}[1h])) / sum(rate(router_requests_total[1h]))` |
| Escalations by reason | `sum by (reason) (rate(router_requests_total{route="cloud"}[1h]))` |
| Cloud $ per hour | `(sum(rate(router_tokens_total{route="cloud",kind="in"}[1h])) * 3 + sum(rate(router_tokens_total{route="cloud",kind="out"}[1h])) * 15) * 3600 / 1e6` |
| Total $ per hour | the cloud query above `+ 0.60` |
| Cost per request | total $ per hour `/ (sum(rate(router_requests_total[1h])) * 3600)` |
| TTFT p95 by route | `histogram_quantile(0.95, sum by (le, route) (rate(router_ttft_seconds_bucket[5m])))` |
| Local engine health | vLLM: `vllm:num_requests_waiting`, `vllm:kv_cache_usage_perc`, prefix cache hit rate. llama-server: `llamacpp:requests_deferred` |

"Cost per **answered** request" needs quality, which Prometheus does not know. Show it from the eval runs (`cost_per_answered` in `score.py`), as a table per release, next to the live panels.

---

## Metrics and traces

Reuse [Observability for Inference](observability.md). For this project, the minimum is:

* **Router metrics** (above), scraped by Prometheus at `/metrics`.
* **Engine metrics**: vLLM `/metrics` on the GPU box, or `llama-server --metrics` on the Mac.
* **One span per request** in the router with the GenAI attributes: `gen_ai.operation.name`, `gen_ai.request.model`, `gen_ai.response.model` (it differs after escalation), `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, plus your own `local0.route` and `local0.route_reason`. The `span_demo.py` lab in observability.md shows the code.
* **Two alerts**: escalation share above 40% for 30 minutes (cost runaway or a broken local engine), and router TTFT p95 above the SLO for 10 minutes.

---

## Step-by-step build plan

| Milestone | Days | Build | Done when |
|---|---|---|---|
| **M0 Skeleton** | 1 | Repo, `router.py` with a pass-through to Ollama, OpenAI-compatible, streaming | The OpenAI Python SDK streams through the router |
| **M1 Policy + 424** | 2-3 | `decide()` with health, tier, length, keyword rules; 424 mode; Gravitee flow; `x-route` headers | The four test requests route as expected through Gravitee |
| **M2 Observability** | 4 | Router metrics and spans; Prometheus and Grafana from the observability lab; dashboard rows 1-2 | Panels move under `loadgen.py` |
| **M3 Eval set + gate** | 5-6 | 60-100 items, dev/holdout split, `score.py`, `gate.py`; baselines for all-local, all-cloud, router v1 | Three baseline JSON files in `results/`, numbers in the README |
| **M4 GPU engine** | 7-8 | vLLM (or SGLang) on a rented L4 or RTX 4090 with Qwen3-8B, `--enable-prefix-caching`; switch `LOCAL_BASE_URL`; re-run the gate | The gate passes on the GPU engine, and you have a TTFT comparison Ollama vs vLLM |
| **M5 Load + failure tests** | 9-10 | Load test plan below; kill the engine mid-test; slow the engine; cloud 429s | Each failure test has a screenshot and a pass/fail line |
| **M6 Cost + write-up** | 11-12 | Cost panels; crossover chart; README; blog post | The six charts exist and the blog has a number in every claim |

For M4, a start command (check that your model and quantization fit 24 GB; see [Quantization](quantization.md)):

```bash
vllm serve Qwen/Qwen3-8B --max-model-len 8192 --gpu-memory-utilization 0.90 \
  --enable-prefix-caching --max-num-seqs 32 --port 8000
```

The arithmetic for a 24 GB card:

```
Qwen3-8B: 36 layers, 8 KV heads, head_dim 128
weights (BF16)       approx 8.2B x 2 bytes = approx 16.4 GB
vLLM budget          24 GB x 0.90 = 21.6 GB
left for KV cache    approx 21.6 - 16.4 - approx 1 (activations, CUDA graphs) = approx 4 GB
KV per token         2 x 36 x 8 x 128 x 2 bytes = 147,456 B = 144 KB
tokens in the cache  approx 4 GB / 144 KB = approx 29,000 tokens
                     = approx 14 requests of 2,000 tokens at the same time
```

That is enough for a lab. For more concurrency or longer contexts, use an FP8 version of the model (approx 8 GB of weights, so approx 12 GB of KV cache, approx 3x more tokens). Gate it with the eval set first. vLLM prints the real number at startup: look for the KV cache size line in the log, and write it down.

### 🧪 Try it yourself: swap the local engine to vLLM on a rented GPU

**☁️ GPU** · one L4 24 GB or RTX 4090 24 GB on RunPod, Vast.ai or Lambda · approx $0.40-0.80/hour (check current price) · approx 1 hour.

1. Start the pod with a recent vLLM image, or `pip install vllm`. Run the `vllm serve` command above.
2. Open port 8000 through the provider's proxy, or use an SSH tunnel: `ssh -L 8000:localhost:8000 <pod>`.
3. On the Mac, restart the router with the new engine:

```bash
LOCAL_BASE_URL=http://localhost:8000/v1 LOCAL_MODEL=Qwen/Qwen3-8B uvicorn router:app --port 9000
python score.py --out results/candidate-vllm.json
python gate.py results/baseline.json results/candidate-vllm.json
curl -s localhost:8000/metrics | grep -E 'vllm:(num_requests_waiting|kv_cache_usage_perc|prefix_cache_hits_total)'
```

**What to notice:**

* The router code did not change. Only one environment variable changed. That is why the router speaks the OpenAI API on both sides.
* The gate may fail on a different model, even a stronger one. A model that writes longer answers can fail a `p95_seconds` rule. A model that adds a preamble can fail a strict string check. Read the failing rows in the JSON before you change the rule.
* Through an SSH tunnel, client TTFT includes the network round trip from the Mac to the pod. Compare it with `vllm:time_to_first_token_seconds` on the server to see the network share.
* Stop the pod when you finish. An idle L4 still costs the hourly price.

---

## Load test plan

**Picture it.** A fire drill. You do not wait for a real fire to learn that a door is locked. You ring the alarm on a quiet day, watch where people go, and time it. A load test plan is a set of drills: a busy night, an overload, the in-house chef going home sick, the caterer not answering the phone.

**How it works.** Use two tools. `loadgen.py` from [observability.md](observability.md) measures streaming TTFT and ITL (it works against the router, because the router is OpenAI-compatible). `drill.py` below sends a mix of easy and hard questions and counts routes and errors in 5-second windows: use it for L3 and L5.

| # | Scenario | How | Watch | Pass when |
|---|---|---|---|---|
| L1 | Baseline | Concurrency 1, 4, 16 against the local engine directly | TTFT p50/p95, tokens/s | Numbers recorded (they are the reference) |
| L2 | Through the router | Same, through the router | Router TTFT vs engine TTFT | Router adds < 10 ms at p50 |
| L3 | Mixed traffic | 70/30 easy/hard, concurrency 16, 10 min | Escalation share, TTFT by route, cost per hour | Escalation share within 5 points of the eval-set rate |
| L4 | Overload | Concurrency 64 on the Mac engine | Queue (`llamacpp:requests_deferred` or `vllm:num_requests_waiting`), TTFT p95 | With the SLO-budget rule on, TTFT p95 stays under budget, and escalation share rises instead |
| L5 | Engine dies | Kill the local engine at minute 2 of a 5-minute run | Route split over time, error count | 0 client errors; circuit opens; traffic returns to local after restart |
| L6 | Cloud rate limit | Point the cloud URL at a stub that returns 429 | Client-visible errors | The gateway returns 429 with `Retry-After`, not 500 |

### 🧪 Try it yourself: the failure drill (L5)

**💻 Mac.** You need two local engines: one to kill, and one that stays up as the stand-in cloud. The simplest way is a second copy of the router as the "local engine", in front of Ollama. You can kill it without stopping Ollama.

```python
# drill.py: mixed load through the router; prints routes and errors per 5-second window.
# usage: python drill.py --router http://localhost:9000/v1 --concurrency 8 --seconds 60 --hard-share 0.3
import argparse, asyncio, collections, random, time
import httpx

EASY = ["What is the capital of Japan?", "Give me one synonym for fast.", "What is 7 times 8?"]
HARD = ["Compare and contrast REST and gRPC for internal APIs.", "Review this contract clause for legal risk: ..."]

async def worker(client, a, t_end, buckets):
    while time.monotonic() < t_end:
        q = random.choice(HARD if random.random() < a.hard_share else EASY)
        body = {"model": "auto", "max_tokens": 64, "messages": [{"role": "user", "content": q}]}
        t = int((time.monotonic() - a.t0) // 5) * 5
        try:
            r = await client.post(f"{a.router}/chat/completions", json=body)
            key = "error" if r.status_code >= 500 else r.headers.get("x-route", "?") + (" 424" if r.status_code == 424 else "")
        except httpx.HTTPError:
            key = "error"
        buckets[t][key] += 1

async def main(a):
    a.t0 = time.monotonic(); buckets = collections.defaultdict(collections.Counter)
    async with httpx.AsyncClient(timeout=60) as client:
        await asyncio.gather(*(worker(client, a, a.t0 + a.seconds, buckets) for _ in range(a.concurrency)))
    for t in sorted(buckets):
        print(f"t={t:3d}s  " + "  ".join(f"{k}={v}" for k, v in sorted(buckets[t].items())))

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--router", default="http://localhost:9000/v1")
    ap.add_argument("--concurrency", type=int, default=8)
    ap.add_argument("--seconds", type=int, default=60)
    ap.add_argument("--hard-share", type=float, default=0.3)
    asyncio.run(main(ap.parse_args()))
```

Run it in three terminals:

```bash
# terminal 1: the stand-in local engine (a pass-through to Ollama)
LOCAL_BASE_URL=http://localhost:11434/v1 LOCAL_MODEL=qwen2.5:1.5b uvicorn router:app --port 9100
# terminal 2: the real router, local = port 9100, cloud = Ollama directly
LOCAL_BASE_URL=http://localhost:9100/v1 CLOUD_BASE_URL=http://localhost:11434/v1 CLOUD_MODEL=qwen3:0.6b \
  ESCALATION_MODE=direct uvicorn router:app --port 9000
# terminal 3: the drill; when t is approx 12 s, press Ctrl-C in terminal 1
python drill.py --concurrency 4 --seconds 50 --hard-share 0
```

**What to expect** (from a test run; the counts depend on your Mac):

```
t=  0s  local=34
t=  5s  local=44
t= 10s  cloud=12  local=11
t= 15s  cloud=18
t= 20s  cloud=19
...
t= 45s  cloud=19
```

![The failure drill: the local engine dies, nobody sees an error](../assets/boards/inference/inf-capstone-failopen.png)

**What to notice:**

* There is no `error` column. Every request got an answer, before and after the engine died. That is fail-open.
* Throughput fell from approx 40 to approx 19 per window after the switch: the stand-in "cloud" model is slower on this Mac. With a real cloud API, the change is in cost, not in speed. Watch the cost panel during the drill.
* Restart terminal 1 while the drill runs. Within approx 30 s (the circuit breaker time), traffic returns to `local`. That is the "and back" half of chart 6.
* Run the drill again with `--hard-share 0.3` in 424 mode (no `ESCALATION_MODE`). The output shows `cloud 424` counts: those are the requests the gateway would send to the cloud.

---

## Failure modes

| Failure | What users see without a fix | Fix in v2 |
|---|---|---|
| Local engine down | Errors on every request | Fail open to the cloud; circuit breaker for 30 s; alert |
| Local engine overloaded | TTFT climbs to many seconds | SLO-budget rule: spill to the cloud when the queue is too long |
| Local model answers wrongly (silent) | Confident wrong answers, no error anywhere | Eval gate before each change; sample 1% of live local answers for an LLM-judge review |
| Cloud API down or 429 | Escalated requests fail | Retry with backoff at the gateway; a second cloud provider; or serve locally with a "lower quality" flag |
| Escalation spike (cost runaway) | A big bill at month end | Alert on escalation share; Gravitee token budget on the cloud path; per-tenant quotas |
| Users game the rules ("step by step" in every prompt to get the big model) | Cost up, no quality gain | Per-tenant cloud budget; replace keyword rules with a learned router |
| A proxy buffers the stream | Answers appear all at once at the end | Disable response buffering on every hop; test with `curl -N` |
| Prompt change breaks the prefix cache on vLLM | TTFT up, GPU work up | Stable prefix first (see the incident in [observability.md](observability.md)); hit-rate alert |

---

## The README and the blog post

### README outline

```
# local0 v2: a cost-aware inference router with eval gating
One paragraph: what it does, the headline number
  ("74% of requests served locally, 63% cheaper than all-cloud at 10k requests/day, holdout pass rate 94% vs 95% all-cloud").
## Architecture        (the board + one paragraph per component)
## Quick start          (Mac: Ollama + router + Grafana in 5 commands)
## Routing policy       (the signals table, the reasons)
## Eval gate            (set size, split, the gate rules, how to add items)
## Results              (the six charts, each with one sentence)
## Load and failure tests (the L1-L6 table with your results)
## Cost model           (the crossover arithmetic, prices dated "late 2026, check current")
## Limits and next steps (learned router, cascade, disaggregated GPU engine)
```

### Blog outline: "Routing LLM traffic between my Mac and the cloud, with numbers"

1. **The problem:** a cloud bill vs a small local model that is right most of the time.
2. **The contract:** why 424, and why the decision lives in the router and the money at the gateway.
3. **The policy:** cheap rules first, the SLO-budget rule, what the learned router did and did not add.
4. **The gate:** dev and holdout, the one change the gate blocked, and what it would have cost.
5. **The numbers:** the six charts.
6. **The crossover:** when a rented GPU loses money, and when it wins.
7. **What I would do at 100x the traffic:** prefix-aware routing across replicas, autoscaling on queue depth, disaggregation for long RAG prompts. Link the lessons of this tutorial.

### The chart set that proves it works

| # | Chart | X axis | Y axis | The claim it proves |
|---|---|---|---|---|
| 1 | Quality vs cost per policy | Cost per answered request | Holdout pass rate | The router is close to all-cloud quality at a fraction of the cost (a Pareto chart: all-local, router v1, router v2, all-cloud) |
| 2 | Escalation threshold sweep | Retrieval-confidence threshold | Pass rate and escalation share (two lines) | You chose the threshold from data |
| 3 | TTFT by route | Route (local Mac, local GPU, cloud) | TTFT p50 and p95 | Local is faster for short prompts; the cloud for long ones |
| 4 | Cost crossover | Requests per day | Cost per day (all-cloud vs hybrid) | When the GPU is cheaper than cloud (approx 1,600/day in the example) |
| 5 | Overload behaviour | Concurrency | TTFT p95, with and without the SLO-budget rule | Spill keeps the SLO; queueing does not |
| 6 | Failure drill | Time (s) | Requests per second by route, stacked | Fail-open works: traffic moves to the cloud and back with no client errors |

---

## How the story ends: three answers with numbers

Go back to the three interview questions from the story. With local0 v2 built, each one has an answer you measured.

1. **"How do you decide which questions are too hard?"** With `decide()`: health, tier, length, keywords, retrieval confidence and the SLO-budget rule, in that order. Every escalation carries a reason label, so one PromQL query shows why each request went to the cloud.
2. **"How do you know a change does not make answers worse?"** With the gate. Remove `"compare and contrast"` from `HARD_WORDS`, and if the local model fails q05, the holdout pass rate drops and `gate.py` exits with code 1. The change never ships.
3. **"How much does it save?"** With the cost model. One escalated request costs $0.012. With an L4 at $0.60/hour and 25% escalation, the hybrid breaks even at 1,600 requests/day. At 10,000 requests/day it costs $44.40 against $120.00 for all-cloud. The failure drill shows 0 client errors when the local engine dies.

Your README headline then reads like the example in the outline above: a share of requests served locally, a percent saved against all-cloud at a stated volume, and the holdout pass rate next to the all-cloud pass rate. Every claim has a chart. That is the proof the earlier lessons promised.

---

## 🛠️ Build it

The Part 4 project is the repo plus these numbers:

| Number | All-local | Router v1 (rules) | Router v2 (your best) | All-cloud |
|---|---|---|---|---|
| Holdout pass rate | | | | |
| Escalation share | 0% | | | 100% |
| Cost per answered request | | | | |
| TTFT p50 / p95, short prompts | | | | |
| TTFT p50 / p95, long prompts | | | | |
| Load test L4: TTFT p95 at concurrency 64 | | | | |
| Failure drill L5: client errors | | | | |

Repo layout:

```
local0-v2/
├── router/
│   ├── router.py            # the FastAPI router
│   └── policy.py            # decide(); split out once it grows
├── eval/
│   ├── evalset.jsonl        # dev + holdout items
│   ├── score.py
│   ├── gate.py
│   └── results/             # baseline.json, candidate.json, per-release history
├── loadtest/
│   ├── loadgen.py
│   └── prompts_easy.txt, prompts_hard.txt
├── observability/
│   ├── docker-compose.yml, prometheus.yml
│   └── dashboards/local0.json
├── charts/                  # the six PNGs, plus the notebook that draws them
├── .github/workflows/eval-gate.yml
└── README.md
```

---

## ✅ Check yourself

1. Why does local0 use 424 for escalation, instead of 503 or a redirect?
<details><summary>Answer</summary>

503 means "overloaded" and may make the gateway retry the same backend. A redirect leaks the cloud endpoint and skips the gateway's budget and audit. 424 Failed Dependency is unused elsewhere in the stack, so the gateway flow can match it exactly, and its count is the escalation rate.
</details>

2. In what order should the routing rules run, and why?
<details><summary>Answer</summary>

Health and tenant tier first (free and certain), then prompt length (free), then quality signals (keywords, retrieval confidence, a learned router), and the SLO-budget check. Cheap, certain rules first; costly or uncertain ones last.
</details>

3. Why must the holdout set stay untouched while you tune thresholds?
<details><summary>Answer</summary>

If you look at holdout results while you tune, you tune to the holdout, and its score no longer predicts live quality. Tune on dev; use the holdout only for the ship/no-ship decision. Refresh it from time to time.
</details>

4. Why does the gate use cost per *answered* request, not cost per request?
<details><summary>Answer</summary>

A policy that keeps everything local looks cheap per request, but wrong answers have no value. Dividing by correct answers charges the policy for its failures, so cost and quality are measured together.
</details>

5. An L4 costs $0.60/hour. One escalation costs $0.012. 25% of requests still escalate. At what volume does the hybrid beat all-cloud?
<details><summary>Answer</summary>

$14.40/day = 0.75 x N x $0.012, so N = 1,600 requests/day. Below that, all-cloud is cheaper.
</details>

6. Why can the router fail open only before the first byte?
<details><summary>Answer</summary>

After the first token reaches the client, a different model would start a different answer. So the router uses a short timeout for the local engine's response and escalates only if it has sent nothing yet. Errors after that end the stream, and the client retries.
</details>

7. Which signal makes this an *inference* router and not only a *model* router?
<details><summary>Answer</summary>

The SLO-budget rule: it reads the local engine's queue and TTFT and spills to the cloud when the local engine cannot meet the latency budget. That is capacity-aware routing, the same idea as admission control in the gateway lesson (Lesson 11).
</details>

---

## 🎯 Interview angle

This project is your answer to "tell me about something you built". Interviewers for inference, platform and agent-infra roles will probe:

* *"How do you decide which requests go to the small model?"* Signals, order, and the eval evidence for each rule.
* *"How do you know the router does not hurt quality?"* The holdout gate, the set size, the threshold, and one change it blocked.
* *"What happens when the local engine dies under load?"* Fail-open before the first byte, the circuit breaker, the failure drill chart.
* *"What does it cost, and when is self-hosting worth it?"* The crossover arithmetic and the measured cost per answered request.
* *"How would this look at 100x scale?"* Replicas with prefix-aware routing, KEDA on queue depth, token budgets at the gateway, disaggregation for long prompts ([gateway.md](gateway.md), [parallelism.md](parallelism.md)).

A strong answer shape (60-90 seconds): **the problem** (cloud cost vs local quality) -> **the design** (gateway owns money and identity, router owns the decision, 424 between them) -> **the evidence** (pass rate, escalation share, cost per answered request, the crossover point) -> **the failure story** (what broke in the drill and what you changed) -> **the scale-up path**.

---

## 📚 Go deeper

* Ong et al., *RouteLLM: Learning to Route LLMs with Preference Data* (LMSYS, 2024).
* Chen, Zaharia, Zou, *FrugalGPT: How to Use Large Language Models While Reducing Cost and Improving Performance* (2023).
* Gravitee APIM docs: LLM proxy and the AI Token Rate Limit policy.
* vLLM docs: *OpenAI-Compatible Server* and *Production Metrics*.
* FastAPI docs: *StreamingResponse*; HTTPX docs: *Streaming responses*.
* OpenTelemetry GenAI semantic conventions (`open-telemetry/semantic-conventions-genai`).
* RFC 4918, section 11.4: the definition of `424 Failed Dependency`.
* The earlier lessons of this tutorial, for every number you quote: [Latency & Cost Metrics](metrics.md), [Agent Inference Economics](economics.md).
