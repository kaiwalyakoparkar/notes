# Lesson 12: Observability for Inference

**Part 4: Running it in production** · about 6 hours (2.5 h reading, 3.5 h lab) · [previous lesson](gateway.md) · [next lesson](parallelism.md)

> **Builds on:** [Lesson 1: Latency & Cost Metrics](metrics.md) defines TTFT, TPOT, ITL and goodput. [Lesson 5: vLLM Deep Dive](vllm.md) explains the scheduler, the KV cache blocks and preemption. [Lesson 11: The Inference Gateway](gateway.md) uses these metrics for routing, admission control and autoscaling. The earlier intro is the L3 part of [Inference Engineering](../ai-engineering/inference.md).

---

## The story

Black Friday went well (Lesson 11). Two months later, at 03:00 on a quiet night, your phone wakes you. The on-call alert says: **"Kettle Help feels slow."** A large customer in another time zone says their shoppers wait several seconds for the first word.

You open the dashboard that Kettle has today. Request rate: normal. Error rate: 0%. `nvidia-smi` says every GPU is 100% busy, as always. GPU memory: approx 90% used, as always. Everything is green. Is the GPU really full? Do you need more GPUs at 3 a.m.?

![03:00: "Kettle feels slow". The dashboard says all is fine.](../assets/boards/inference/inf-observability-story.png)

The old dashboard measures the machines, not what users feel. In this lesson, you build the dashboards and alerts that answer "what is wrong?" in minutes: latency percentiles, the queue, the KV cache, preemptions, cache hits, real GPU activity, cost per request and traces. At the end, you come back to this 3 a.m. alert and find the cause in 5 minutes.

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| Observability | Seeing inside a running system from the numbers it sends out | The kitchen's window and its order board |
| Metric | A number measured again and again over time | A thermometer reading every 5 seconds |
| TTFT | Time from the request to the first token | Time from ordering to the first dish |
| ITL / TPOT | The gap between two streamed tokens / the average gap for one request | The gap between dishes |
| Percentile (p95) | The value that 95% of requests are faster than | The wait time of the 95th guest in a line of 100 |
| Histogram | Counts of requests that fall into fixed time buckets | Sorting guests into "waited under 1 min, under 5 min, ..." |
| Prometheus | A server that collects metrics from every service every few seconds | A clerk who walks past every kitchen and writes down the counters |
| PromQL | The query language of Prometheus | The clerk's calculator |
| Grafana | A tool that draws dashboards from Prometheus data | The wall of screens in the control room |
| Preemption | The engine stops a running request to free KV memory, and redoes it later | A guest's notebook is taken off the shelf to make room |
| Prefix cache hit rate | The share of prompt tokens the engine did not need to compute again | How often the notebook was already open |
| DCGM | NVIDIA's tool that reads real hardware counters from the GPU | A sensor on every chef, not only on the stove |
| SM | Streaming multiprocessor: one group of GPU cores. An H100 SXM has 132 | One chef |
| Trace / span | The record of one request across services / one step inside it | A parcel tracking page / one stop of the parcel |
| Error budget / burn rate | The share of requests that may miss the SLO / how fast you use it up | A monthly allowance / how fast you spend it |

## What you will be able to do

* Name the 12 metrics that tell you if an LLM service is healthy, and read each one from vLLM, llama.cpp and the GPU.
* Explain why `nvidia-smi` utilisation lies, and which DCGM metrics to use instead.
* Write the PromQL for TTFT p95, prefix cache hit rate, preemptions and cost per 1M tokens.
* Trace one request across gateway, router and engine with OpenTelemetry GenAI attributes.
* Set SLO burn-rate alerts, and run a full Prometheus + Grafana stack on your Mac.

---

## Why inference needs its own observability

**Picture it.** A restaurant manager checks three things: guests came in, nobody was thrown out, the bill was paid. All three can be fine while every guest waited an hour for the first dish. You need a clock on every table, not only a counter at the door.

**How it works.** A normal web service has three golden numbers: request rate, error rate and latency. If all three are green, users are usually happy. An LLM service can show all three green while users leave.

**In real products.** A real shape of this failure: a team adds `Current time: 14:03:22` to the top of its system prompt, to help the model with dates. Request rate is the same. Error rate is 0%. Average latency rises a little. But the prefix cache hit rate falls from 85% to 3%, TTFT p95 goes from 0.4 s to 2.1 s, and the GPUs now do 6x more prefill work. Nobody notices for two days, because no dashboard shows the cache.

LLM serving needs three more kinds of signal:

1. **Token-level latency.** TTFT and ITL, not only request latency. A request that takes 20 s can be perfect (long answer, smooth stream) or terrible (19 s of waiting).
2. **Engine state.** Queue, running batch, KV cache use, preemptions, prefix cache hits. These are the inside of the kitchen.
3. **Cost.** Each request has a different cost. You need cost per request, per tenant and per 1M tokens.

![Three layers of signals and where they go](../assets/boards/inference/inf-observability-stack.png)

The stack has three layers. Each layer has its own source of truth:

| Layer | What it knows | Source | Kitchen version |
|---|---|---|---|
| Gateway / router | Tenant, API key, status codes, client-side TTFT, routing decision, cost | Gateway logs and metrics, OpenTelemetry spans | The host: who came, who was refused, who waited |
| Engine | Queue, batch, KV cache, preemptions, prefix hits, token counts, server-side TTFT and ITL | vLLM / SGLang / llama-server `/metrics` | The pass: how many orders cook now, how full the shelves are |
| GPU | SM activity, memory bandwidth use, memory used, power, temperature, errors | DCGM exporter | The chefs and the pantry walk |

---

## The life of one request, in metrics

**Picture it.** One guest's evening has parts. They wait at the door for a table (queue). The chef reads their whole order and writes their notebook (prefill). Then the dishes arrive one by one (decode). Each part has its own clock, and each clock is one metric.

![The life of one request, with the metric for each part](../assets/boards/inference/inf-observability-request-timeline.png)

**How it works.** Every metric in this lesson measures one part of this timeline:

```
arrive      scheduled     first token                                     last token
  |---queue---|---prefill---|--decode: t1--t2--t3-- ... --tN-------------|
  |<-------- TTFT --------->|<- ITL ->|                                  |
  |<---------------------------------- E2E ------------------------------>|
                            TPOT = (E2E - TTFT) / (N - 1)
```

* **Queue time** is the wait before the scheduler gives the request a place in the batch. It is zero when the engine has room. It grows fast under overload.
* **Prefill time** is the time to compute the KV cache of the whole prompt. It grows with *uncached* prompt tokens.
* **TTFT** (time to first token) = queue + prefill + one decode step. This is what a chat user feels as "it starts to answer".
* **ITL** (inter-token latency) is the gap between two streamed tokens. **TPOT** (time per output token) is the average gap for one request. ITL shows the spikes; TPOT hides them.
* **E2E** (end-to-end latency) is the whole request.

### The vLLM metric names

vLLM serves Prometheus metrics at `http://<host>:8000/metrics`. All names start with `vllm:`. Every series has the labels `model_name` and `engine`. These are the names in vLLM V1 (late 2026). Names change between releases, so always check your own server (see the next lab).

| What | vLLM metric | Type | What healthy looks like (approx) |
|---|---|---|---|
| TTFT | `vllm:time_to_first_token_seconds` | histogram | p95 inside your SLO, for example < 1 s for chat |
| ITL | `vllm:inter_token_latency_seconds` (older releases: `vllm:time_per_output_token_seconds`) | histogram | p95 < 50 ms for chat (20+ tokens/s per user) |
| TPOT per request | `vllm:request_time_per_output_token_seconds` | histogram | Close to ITL p50 |
| E2E | `vllm:e2e_request_latency_seconds` | histogram | Depends on output length |
| Queue time | `vllm:request_queue_time_seconds` | histogram | Near 0. Growth = overload |
| Prefill / decode time | `vllm:request_prefill_time_seconds`, `vllm:request_decode_time_seconds` | histogram | Shows where the time goes |
| Running requests | `vllm:num_requests_running` | gauge | Your batch size. Below `--max-num-seqs` |
| Waiting requests | `vllm:num_requests_waiting` | gauge | 0 most of the time |
| KV cache use | `vllm:kv_cache_usage_perc` (0 to 1; older: `vllm:gpu_cache_usage_perc`) | gauge | Below approx 0.9 |
| Preemptions | `vllm:num_preemptions_total` | counter | 0. Any steady rate = memory pressure |
| Prefix cache | `vllm:prefix_cache_queries_total`, `vllm:prefix_cache_hits_total` (both counted in tokens) | counters | Hit ratio stable. A sudden drop = prompt change |
| Tokens | `vllm:prompt_tokens_total`, `vllm:generation_tokens_total` | counters | The base of all cost numbers |
| Finished requests | `vllm:request_success_total`, label `finished_reason` = `stop`, `length` or `abort` | counter | Many `length` = `max_tokens` too low; many `abort` = clients give up |

> 🙋 **Question:** *"Why are some names `_total` and some not, and why is the KV metric called `perc` if it is 0 to 1?"*
>
> The Prometheus Python client adds `_total` to every counter when it exposes it. So the code defines `vllm:num_preemptions` and you query `vllm:num_preemptions_total`. Histograms become three series: `_bucket`, `_sum` and `_count`. The `perc` name is history: the value is a fraction, where 1.0 means the KV cache is full. Read the `# HELP` line on `/metrics` when in doubt.

### Client-side vs server-side TTFT

The engine measures TTFT from the moment the request reaches the engine. The user measures it from the click. The difference is real time:

```
user's TTFT  = network to gateway  (20-80 ms, more across regions)
             + gateway policies     (1-10 ms; more with a semantic cache lookup)
             + router decision      (1-5 ms)
             + engine TTFT          (what vllm:time_to_first_token_seconds shows)
             + network back         (20-80 ms)
```

For a voice agent with a 300 ms budget for the first audio, 150 ms of network and gateway time is half the budget. Measure TTFT at **both** ends: in the engine, and at the gateway or in the client. The load generator in the lab below measures it on the client side.

### 🧪 Try it yourself: read the raw metrics

**☁️ GPU: one RTX 4090 or L4 (24 GB), approx $0.40-0.80/hour on RunPod or Vast.ai (late 2026, check current price).** Start a small model:

```bash
pip install vllm
vllm serve Qwen/Qwen2.5-1.5B-Instruct --max-model-len 4096 --enable-prefix-caching
```

In a second terminal, list every metric name the server exposes:

```bash
curl -s localhost:8000/metrics | grep -v '^#' | grep '^vllm' | sed 's/[{ ].*//' | sort -u
```

Send one request, then look at the counters and the TTFT histogram:

```bash
curl -s localhost:8000/v1/chat/completions -H 'Content-Type: application/json' \
  -d '{"model":"Qwen/Qwen2.5-1.5B-Instruct","messages":[{"role":"user","content":"Name 3 colours."}],"max_tokens":30}' > /dev/null
curl -s localhost:8000/metrics | grep -E '^vllm:(prompt_tokens_total|generation_tokens_total|time_to_first_token_seconds_bucket)'
```

**What to expect:** a list of 40-80 metric names. After one request, `generation_tokens_total` is 30 or less. The TTFT bucket lines are cumulative: every bucket with `le` above your TTFT shows `1.0`, every bucket below shows `0.0`.

**What to notice:**

* Find the first bucket that shows `1.0`. Your TTFT is between that `le` and the one before it. A histogram never stores the exact value.
* The bucket edges are fixed. For TTFT in current vLLM they are `... 0.25, 0.5, 0.75, 1.0, 2.5, 5.0 ...`. There is no `2.0`. Choose SLO thresholds that match an edge, or the numbers are interpolated guesses.
* Send the same request again. `vllm:prefix_cache_hits_total` grows, because the prompt is now cached.

---

## GPU metrics, and why nvidia-smi "utilization" lies

**Picture it.** A manager walks past the kitchen once a minute. If any chef is at the stove, the manager writes "busy". One chef cooking alone and 132 chefs cooking together both get "busy". That is the 3 a.m. "100%" from the story.

**How it works.** `nvidia-smi` shows `GPU-Util`. Its definition is: the percent of time, over the sample period, during which **one or more kernels** ran on the GPU. It does not say how much of the GPU each kernel used.

An H100 SXM has 132 streaming multiprocessors (SMs: the groups of cores that do the work). A small kernel that uses 4 SMs for the whole second counts as 100% utilisation. So does a large matrix multiply on all 132. In the kitchen: the manager sees "a chef was at the stove every minute" and writes "100% busy". He does not count that one chef worked and 131 stood still.

Real batch-1 decode is a softer version of the same trap. Its kernels spread over many SMs, but the SMs mostly wait for weights to arrive from HBM, and the tensor cores stay almost idle. The counter still says 100%.

![Two GPUs that both show 100% in nvidia-smi](../assets/boards/inference/inf-observability-gpu-util.png)

Two more traps:

* **Memory used is always approx 90%.** vLLM reserves `--gpu-memory-utilization` (default 0.9) of HBM at start, for weights plus the KV cache pool. The memory panel is flat from the first second. Use `vllm:kv_cache_usage_perc` to see how full the pool is.
* **Utilisation does not show the bottleneck.** Decode reads all weights for every step, so it is bound by memory bandwidth (see [GPU Basics & the Roofline](gpu-basics.md)). Its signal is DRAM activity, not compute.

### DCGM: the metrics that tell the truth

NVIDIA DCGM (Data Center GPU Manager) reads hardware counters. The `dcgm-exporter` container publishes them for Prometheus on port 9400. **The names changed in dcgm-exporter 4.9.0 (late 2026).** Check which version you run:

| What it measures | dcgm-exporter 4.8.x and older | 4.9.0 and newer | Read it as |
|---|---|---|---|
| "A kernel ran" (same as nvidia-smi) | `DCGM_FI_DEV_GPU_UTIL` (0-100) | `DCGM_FI_DEV_GPU_UTIL_RATIO` (0-1) | Almost useless for LLM load |
| Graphics engine active | `DCGM_FI_PROF_GR_ENGINE_ACTIVE` | `DCGM_FI_PROF_GR_ENGINE_UTIL_RATIO` | Same idea, a bit better |
| SM activity | `DCGM_FI_PROF_SM_ACTIVE` | `DCGM_FI_PROF_SM_UTIL_RATIO` | Share of SMs with work. Better load signal. Not on by default: enable it in the counters CSV |
| Tensor core activity | `DCGM_FI_PROF_PIPE_TENSOR_ACTIVE` | `DCGM_FI_PROF_TENSOR_UTIL_RATIO` | High in prefill, low in small-batch decode |
| Memory bandwidth activity | `DCGM_FI_PROF_DRAM_ACTIVE` | `DCGM_FI_PROF_DRAM_UTIL_RATIO` | The decode signal. High = bandwidth-bound |
| Memory used | `DCGM_FI_DEV_FB_USED` (MiB) | `DCGM_FI_DEV_FB_USED_BYTES` | Flat at approx 90% with vLLM |
| Power | `DCGM_FI_DEV_POWER_USAGE` (W) | `DCGM_FI_DEV_BOARD_POWER_WATTS` | A cheap, honest proxy of real work |

Verify the new names with `curl -s <node>:9400/metrics | grep DCGM_FI` and the 4.9.0 upgrade checklist in the DCGM Exporter release notes.

Typical shapes (approx; measure your own in the next lab):

| Workload | nvidia-smi util | Tensor active | DRAM active | Power (H100 SXM, 700 W max) |
|---|---|---|---|---|
| Idle, model loaded | 0% | 0 | 0 | approx 70-100 W |
| 1 user, decode | 90-100% | low (< 0.1) | medium-high | low-medium |
| 64 users, decode | 100% | medium | high | high |
| Long prompt prefill | 100% | high | medium | near max |

> 🙋 **Question:** *"So should I never look at GPU utilisation?"*
>
> Look at it only to answer "is the GPU used at all?" For "how loaded is it?", use engine metrics first (running requests, KV use, queue), then DCGM tensor and DRAM activity, then power. For a capacity decision, use your benchmark: the batch size where TPOT p95 still meets the SLO.

### 🧪 Try it yourself: watch nvidia-smi lie

**☁️ GPU: one RTX 4090 or L4, approx $0.40-0.80/hour (check current price).** Keep the `vllm serve` from the last lab running. In terminal 2, watch the GPU every second:

```bash
nvidia-smi --query-gpu=utilization.gpu,memory.used,power.draw --format=csv -l 1
```

In terminal 3, use the load generator from the lab section below (`loadgen.py`) at concurrency 1, then 32:

```bash
python loadgen.py --base-url http://localhost:8000/v1 --model Qwen/Qwen2.5-1.5B-Instruct --concurrency 1 --requests 20 --max-tokens 256
python loadgen.py --base-url http://localhost:8000/v1 --model Qwen/Qwen2.5-1.5B-Instruct --concurrency 32 --requests 200 --max-tokens 256
```

If your machine has DCGM (full VMs on Lambda usually do; many container pods do not allow profiling counters), also run:

```bash
dcgmi dmon -e 1002,1004,1005,155 -d 1000    # SM active, tensor active, DRAM active, power
```

**What to expect:** `utilization.gpu` is near 100% in both runs. `memory.used` is the same in both runs and does not move. `power.draw` and the output tokens/s are much higher at concurrency 32.

**What to notice:**

* The only GPU-side numbers that separate "1 user" from "32 users" are power and the DCGM activity counters.
* Output tokens/s from `loadgen.py` grows many times from concurrency 1 to 32, on the same "100%" GPU. That is batching: one weight read serves 32 users.
* If `dcgmi` is missing or reports that profiling is not supported, the pod does not give access to the counters. That is common on shared GPU clouds. Plan for it in production: you need node-level access for DCGM.

---

## Prometheus: collect it

**Picture it.** A clerk walks past every kitchen every 5 seconds, reads the counters on the wall ("orders started: 10,412", "notebooks on the shelf: 87%") and writes them in a big ledger with the time. Later, anyone can ask the ledger "how fast did orders start between 02:40 and 03:00?".

**How it works.** Prometheus scrapes (reads over HTTP) each target's `/metrics` page every few seconds and stores the time series. A config for two vLLM replicas and the DCGM exporter:

```yaml
# prometheus.yml
global:
  scrape_interval: 5s          # 5 s for a lab; 15 s is common in production
scrape_configs:
  - job_name: vllm
    static_configs:
      - targets: ["vllm-0:8000", "vllm-1:8000"]
  - job_name: dcgm
    static_configs:
      - targets: ["gpu-node-0:9400"]
```

On Kubernetes you use a `ServiceMonitor` or `PodMonitor` (Prometheus Operator) instead of static targets. The idea is the same: every engine pod and every GPU node is a target.

### The PromQL cookbook

Keep these in a file in your repo. Each line answers one question.

```promql
# TTFT p95 over 5 minutes, per model
histogram_quantile(0.95, sum by (le, model_name) (rate(vllm:time_to_first_token_seconds_bucket[5m])))

# ITL p95 and E2E p99
histogram_quantile(0.95, sum by (le) (rate(vllm:inter_token_latency_seconds_bucket[5m])))
histogram_quantile(0.99, sum by (le) (rate(vllm:e2e_request_latency_seconds_bucket[5m])))

# Request rate and output tokens per second, whole fleet
sum(rate(vllm:request_success_total[1m]))
sum(rate(vllm:generation_tokens_total[1m]))

# Prefix cache hit rate (token-weighted), per replica
sum by (instance) (rate(vllm:prefix_cache_hits_total[5m]))
  / sum by (instance) (rate(vllm:prefix_cache_queries_total[5m]))

# Saturation
max by (instance) (vllm:kv_cache_usage_perc)
sum by (instance) (vllm:num_requests_waiting)
sum(rate(vllm:num_preemptions_total[5m])) * 60          # preemptions per minute

# Average batch size (running requests)
avg_over_time(sum by (instance) (vllm:num_requests_running)[5m:])

# Share of SLO-good requests: TTFT <= 1.0 s (1.0 is a bucket edge)
sum(rate(vllm:time_to_first_token_seconds_bucket{le="1.0"}[5m]))
  / sum(rate(vllm:time_to_first_token_seconds_count[5m]))
```

![Percentiles, buckets, and why the average lies](../assets/boards/inference/inf-observability-histogram.png)

Two rules that catch everyone once:

1. **Take `rate()` of the buckets, then `sum by (le)`, then `histogram_quantile`.** If you drop `le` from the `by`, the query returns nothing useful. If you average quantiles across replicas, the result is mathematically wrong: you cannot average two p95s.
2. **The quantile is an estimate inside one bucket.** If the true p95 is 1.7 s, it lies between the `1.0` and `2.5` edges. Prometheus interpolates linearly and may report 1.4 s or 2.1 s. For a tight SLO, prefer the "share of good requests" query on an exact bucket edge.

> 🙋 **Question:** *"Why not just show average TTFT? It is easier."*
>
> Because averages hide the users who suffer. If 90 requests take 0.3 s and 10 take 8 s, the average is 1.07 s. That looks almost fine. But one user in ten waits 8 s, and those users write the complaints. SLOs use percentiles (p95, p99) or "share of requests under X" for this reason.

---

## Grafana: the dashboard panels

**Picture it.** A car dashboard puts speed in the middle, fuel and temperature next to it, and the odometer small in a corner. You see the most important thing first. An inference dashboard does the same: what users feel on top, then how full the kitchen is, then how well it works, then what it costs.

**How it works.** Build one dashboard with four rows. Each panel answers a question an on-call engineer asks. The vLLM repository also ships an example Grafana dashboard JSON with its Prometheus example (the folder moves between releases; search the repo for `grafana`).

| Row | Panel | Query basis | The question it answers |
|---|---|---|---|
| **1. User experience** | TTFT p50 / p95 / p99 | `vllm:time_to_first_token_seconds_bucket` | Do users wait too long for the first word? |
| | ITL p50 / p95 | `vllm:inter_token_latency_seconds_bucket` | Does the stream stutter? |
| | Goodput (% of requests inside SLO) | TTFT bucket `le="1.0"` / count | Are we meeting the promise? |
| | Error and refusal rate | Gateway 429, 503, 5xx, 424 | Who did we refuse, and why? |
| **2. Saturation** | Running and waiting requests per replica | `vllm:num_requests_running`, `vllm:num_requests_waiting` | Is there a queue? On which replica? |
| | KV cache use per replica | `vllm:kv_cache_usage_perc` | How close to preemptions? |
| | Preemptions per minute | `rate(vllm:num_preemptions_total[5m]) * 60` | Is memory pressure hurting latency now? |
| | Queue time p95 | `vllm:request_queue_time_seconds_bucket` | How much of TTFT is waiting? |
| **3. Efficiency** | Prefix cache hit rate per replica | hits / queries | Did a prompt change break caching? |
| | Tokens/s in and out | `prompt_tokens_total`, `generation_tokens_total` | How much work do we do? |
| | Tokens/s per replica | same, `by (instance)` | Is one replica slow? |
| | Tensor and DRAM activity, power | DCGM | Is the hardware busy, and with what? |
| **4. Cost** | Cost per 1M output tokens | GPU $/h / tokens per hour | Is self-hosting cheaper than the API? |
| | Cost per request and per tenant | gateway token logs x internal price | Who drives the bill? |
| | Cloud escalation share and $ | gateway 424 count, cloud token usage | How much spills to the cloud? |

---

## Tracing with OpenTelemetry

**Picture it.** A parcel tracking page shows every stop: "picked up 09:02, sorting centre 11:40, out for delivery 14:10". A trace is the tracking page of one request. Each stop is a **span**. The shared **trace ID** is the tracking number that every stop writes down.

**How it works.** OpenTelemetry (OTel) is the open standard for traces and metrics that most tools speak. Metrics answer "how many and how fast, on average". Traces answer "what happened to *this* request". When a customer says "my request at 14:02 took 12 s", you need the trace: 9 s in the gateway queue, 2.5 s in prefill on replica 3, 0.5 s decode.

### The trace of one request

```
trace 4bf92f3577b34da6a3ce929d0e0e4736
└─ gateway: POST /v1/chat/completions          12.1 s   tenant=acme  status=200
   ├─ policy: token-rate-limit                  0.4 ms
   ├─ policy: semantic-cache lookup            18 ms    hit=false
   └─ router: chat llama-3.1-8b                12.0 s   replica=vllm-3  reason=prefix_match
      └─ vllm: llm_request                      11.9 s
           gen_ai.latency.time_in_queue        = 9.0
           gen_ai.latency.time_to_first_token  = 11.5
           gen_ai.usage.prompt_tokens          = 14,200
           gen_ai.usage.completion_tokens      = 210
```

The `traceparent` HTTP header (W3C Trace Context) carries the trace ID from hop to hop. Gravitee, Envoy and most gateways can create and forward it. FastAPI and `httpx` have OpenTelemetry instrumentation packages that do the same in your router. vLLM reads the incoming `traceparent` and adds its own span when you start it with an OTLP endpoint.

### The GenAI semantic conventions

OpenTelemetry defines standard attribute names for LLM calls, the **GenAI semantic conventions**. They live in their own repository now (`open-telemetry/semantic-conventions-genai`), and their status is **Development**: names can still change. The core attributes of an inference span:

| Attribute | Example | Meaning |
|---|---|---|
| `gen_ai.operation.name` | `chat` | The kind of call: `chat`, `text_completion`, `embeddings`, ... |
| `gen_ai.provider.name` | `openai`, `anthropic`, `vllm`-style self-hosted | Who serves it (older versions used `gen_ai.system`) |
| `gen_ai.request.model` | `meta-llama/Llama-3.1-8B-Instruct` | The model the caller asked for |
| `gen_ai.response.model` | `meta-llama/Llama-3.1-8B-Instruct` | The model that answered (can differ after fallback) |
| `gen_ai.request.max_tokens`, `gen_ai.request.temperature` | `1024`, `0.2` | Request parameters |
| `gen_ai.request.stream` | `true` | Streaming or not |
| `gen_ai.usage.input_tokens` | `1500` | Input tokens, including cached tokens |
| `gen_ai.usage.cache_read.input_tokens` | `1200` | Input tokens served from a cache |
| `gen_ai.usage.output_tokens` | `250` | Output tokens |
| `gen_ai.response.finish_reasons` | `["stop"]` | Why generation ended |
| `gen_ai.response.time_to_first_chunk` | `0.42` | Client-side TTFT |
| `gen_ai.conversation.id` | `sess-81f2` | Groups the turns of one conversation |
| `server.address`, `server.port` | `vllm-3`, `8000` | Which backend answered |

The span name is `{gen_ai.operation.name} {gen_ai.request.model}`, for example `chat meta-llama/Llama-3.1-8B-Instruct`. The span kind is `CLIENT`.

The conventions also define metrics. Server side: `gen_ai.server.time_to_first_token`, `gen_ai.server.time_per_output_token`, `gen_ai.server.request.duration`. The client-side metric names were reorganised in the new repository (for example `gen_ai.client.inference.time_to_first_chunk`). Older SDKs emit `gen_ai.client.token.usage` and `gen_ai.client.operation.duration`. Check which version your SDK emits before you build dashboards on it.

Real systems do not all follow the newest names. vLLM's own spans use attributes such as `gen_ai.usage.prompt_tokens`, `gen_ai.usage.completion_tokens`, `gen_ai.latency.time_in_queue` and `gen_ai.latency.time_to_first_token`. Normalise names in the OpenTelemetry Collector, not in every service.

> 🙋 **Question:** *"Should I put the prompt and the answer into the trace?"*
>
> Not by default. The conventions define `gen_ai.input.messages` and `gen_ai.output.messages`, but they are opt-in, because prompts contain personal data, secrets and customer documents. Record token counts and IDs always. Record content only for a sampled, access-controlled debug stream, with a retention limit. Your gateway background helps here: it is the same rule as "do not log request bodies".

### vLLM tracing flags

```bash
pip install opentelemetry-sdk opentelemetry-api opentelemetry-exporter-otlp
export OTEL_SERVICE_NAME=vllm-llama-8b
vllm serve meta-llama/Llama-3.1-8B-Instruct \
  --otlp-traces-endpoint http://otel-collector:4317 \
  --collect-detailed-traces all      # optional, and costly: per-step timing inside the engine
```

`--collect-detailed-traces` needs `--otlp-traces-endpoint`. It adds model-forward and model-execute timings, and it can slow the engine. Use it to debug, not all the time.

### 🧪 Try it yourself: a router span with GenAI attributes

**💻 Mac.** This is the span your [local0 v2 router](capstone-router.md) emits for every request. It prints spans to the console, so you need no collector.

```python
# span_demo.py  -- pip install opentelemetry-sdk openai
import time
from openai import OpenAI
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor, ConsoleSpanExporter

trace.set_tracer_provider(TracerProvider())
trace.get_tracer_provider().add_span_processor(SimpleSpanProcessor(ConsoleSpanExporter()))
tracer = trace.get_tracer("local0-router")

client = OpenAI(base_url="http://localhost:11434/v1", api_key="ollama")   # Ollama on the Mac
model = "qwen2.5:1.5b"                                                     # any model from `ollama list`

with tracer.start_as_current_span(f"chat {model}", kind=trace.SpanKind.CLIENT) as span:
    span.set_attribute("gen_ai.operation.name", "chat")
    span.set_attribute("gen_ai.provider.name", "ollama")
    span.set_attribute("gen_ai.request.model", model)
    span.set_attribute("gen_ai.request.stream", True)
    t0 = time.perf_counter(); first = None; text = ""
    stream = client.chat.completions.create(
        model=model, stream=True, stream_options={"include_usage": True},
        messages=[{"role": "user", "content": "Give me one sentence about GPUs."}])
    for chunk in stream:
        if chunk.choices and chunk.choices[0].delta.content:
            first = first or time.perf_counter()
            text += chunk.choices[0].delta.content
        if chunk.usage:
            span.set_attribute("gen_ai.usage.input_tokens", chunk.usage.prompt_tokens)
            span.set_attribute("gen_ai.usage.output_tokens", chunk.usage.completion_tokens)
    if first is not None:   # no content chunk: do not record a TTFT
        span.set_attribute("gen_ai.response.time_to_first_chunk", round(first - t0, 3))
    span.set_attribute("server.address", "localhost")
print(text)
```

Run `ollama pull qwen2.5:1.5b` first if you do not have the model, then `python span_demo.py`.

**What to expect:** a JSON span with `"name": "chat qwen2.5:1.5b"`, your attributes, a start and end time, then the sentence. Input tokens are approx 30-40, output tokens approx 15-40.

**What to notice:**

* `stream_options={"include_usage": True}` makes the server send a last chunk with `usage`. Without it, a streaming client does not get token counts, and your cost numbers are guesses.
* Run it twice. The second `time_to_first_chunk` is much lower: the first run included loading the model into memory. That is a cold start, visible in one trace.

---

## Cost observability

**Picture it.** Five friends share a holiday house. The rent is the same if the house is full or half empty. Fair sharing splits the rent by how much each friend used, and an empty week still costs rent. Your GPUs are the house: you pay per hour, and you split the bill by tokens.

**How it works.** The question every platform team gets: *"What does one request cost us, and who spends the money?"* With an API, the provider sends a bill per token. With your own GPUs, you pay per GPU-hour, busy or idle, and you must divide the bill yourself.

### Cost per 1M tokens from live metrics

```
cost per 1M output tokens = (GPU count x $ per GPU-hour) / (output tokens per hour) x 1,000,000
```

Worked example: one H100 at approx $2.50/hour (late 2026, check current price) serves Llama-3.1-8B.

```
at peak load:   3,000 output tokens/s x 3,600 = 10.8 M tokens/hour
                $2.50 / 10.8 M x 1M             = approx $0.23 per 1M output tokens
average day:    30% of peak = 3.24 M tokens/hour
                $2.50 / 3.24 M x 1M             = approx $0.77 per 1M output tokens
```

The GPU costs the same per hour in both lines. Idle time is the hidden cost of self-hosting. The PromQL version over the last hour:

```promql
# 1 GPU at $2.50/h; replace with your GPU count and price
(1 * 2.50) / (sum(rate(vllm:generation_tokens_total[1h])) * 3600) * 1e6
```

### Cost per request and per tenant

The engine does not know tenants. The gateway does. So split the GPU bill by token use at the gateway:

1. For each request, log tenant, uncached input tokens, cached input tokens and output tokens.
2. Give each kind of token a weight that matches its GPU time. A practical start: 1 unit per uncached input token, 0.1 per cached input token, 5 per output token. Cloud price lists use a similar 5:1 output-to-input ratio (for example $3 vs $15 per 1M). Tune the weights from your benchmark.
3. Each hour: `cost per unit = GPU $ that hour / total units that hour`. Then `cost of request = its units x cost per unit`.

Example hour, one H100 at $2.50:

| Tenant | Requests | Uncached in | Cached in | Out | Units | Share | Cost |
|---|---|---|---|---|---|---|---|
| acme | 30,000 | 9.0 M | 36.0 M | 7.5 M | 9.0 + 3.6 + 37.5 = 50.1 M | 77% | $1.92 |
| globex | 6,000 | 6.0 M | 0 | 1.8 M | 6.0 + 0 + 9.0 = 15.0 M | 23% | $0.58 |
| **Total** | 36,000 | | | | 65.1 M | 100% | $2.50 |

globex sends 5x fewer requests than acme but costs 30% as much. Its prompts are unique per request, so it gets no cache benefit. That is a good conversation to have with globex: "put your fixed instructions first, and your bill drops".

---

## Alerts tied to SLOs: burn rate

**Picture it.** You get a monthly allowance. Spending it evenly is fine. Spending one fifth of it in one night is a problem, even if the month is not over yet. An error budget is an allowance of slow requests. The **burn rate** says how fast you spend it.

![The error budget: an allowance of slow requests](../assets/boards/inference/inf-observability-burn-rate.png)

**How it works.** Alert on what users feel, not on what machines do. "GPU at 100%" is not an incident. "TTFT SLO budget will be gone in 2 days" is.

**The SLO:** 99% of requests have TTFT <= 1.0 s, over 30 days. The **error budget** is the 1% that may be slow. The **burn rate** is how fast you spend it:

```
burn rate = (share of slow requests in a window) / (allowed share, 0.01)
burn rate 1    -> you use exactly the budget in 30 days
burn rate 14.4 -> you use 2% of the 30-day budget in 1 hour (budget gone in approx 2 days)
burn rate 6    -> you use 5% of the budget in 6 hours
```

**In real products.** The Google SRE Workbook recommends a fast-burn alert (page someone) and a slow-burn alert (open a ticket). Each checks a long window and a short window. The long window proves it is real. The short window proves it is still happening.

```yaml
# slo-rules.yml
groups:
  - name: ttft-slo
    rules:
      - record: slo:ttft_slow_ratio:rate5m
        expr: 1 - (sum(rate(vllm:time_to_first_token_seconds_bucket{le="1.0"}[5m]))
                   / sum(rate(vllm:time_to_first_token_seconds_count[5m])))
      - record: slo:ttft_slow_ratio:rate1h
        expr: 1 - (sum(rate(vllm:time_to_first_token_seconds_bucket{le="1.0"}[1h]))
                   / sum(rate(vllm:time_to_first_token_seconds_count[1h])))
      - record: slo:ttft_slow_ratio:rate30m
        expr: 1 - (sum(rate(vllm:time_to_first_token_seconds_bucket{le="1.0"}[30m]))
                   / sum(rate(vllm:time_to_first_token_seconds_count[30m])))
      - record: slo:ttft_slow_ratio:rate6h
        expr: 1 - (sum(rate(vllm:time_to_first_token_seconds_bucket{le="1.0"}[6h]))
                   / sum(rate(vllm:time_to_first_token_seconds_count[6h])))
      - alert: TTFTBudgetFastBurn
        expr: slo:ttft_slow_ratio:rate1h > (14.4 * 0.01) and slo:ttft_slow_ratio:rate5m > (14.4 * 0.01)
        labels: { severity: page }
        annotations: { summary: "TTFT SLO: 2% of the monthly budget burned in the last hour" }
      - alert: TTFTBudgetSlowBurn
        expr: slo:ttft_slow_ratio:rate6h > (6 * 0.01) and slo:ttft_slow_ratio:rate30m > (6 * 0.01)
        labels: { severity: ticket }
      - alert: KVCachePressure
        expr: max by (instance) (vllm:kv_cache_usage_perc) > 0.95 and on(instance) rate(vllm:num_preemptions_total[10m]) > 0
        for: 10m
        labels: { severity: ticket }
        annotations: { summary: "KV cache full and preempting on {{ $labels.instance }}" }
```

Add two more simple alerts: **"no traffic"** (request rate is 0 for 10 minutes during business hours: often a broken gateway route) and **"prefix cache hit rate fell by half compared to the same hour yesterday"** (often a prompt change).

> 🙋 **Question:** *"Why two windows? One should be enough."*
>
> With only a 1-hour window, the alert fires late and keeps firing for up to an hour after you fix the problem. With only a 5-minute window, one short spike pages someone at 3 am for nothing. Both together: the 1-hour window says "this is big enough to matter", and the 5-minute window says "and it is still going on now".

---

## Lab: the full stack on your Mac

You will run a model server with metrics, Prometheus and Grafana, put load on it, and watch the panels move.

### 🧪 Try it yourself: llama-server + Prometheus + Grafana

**💻 Mac (Apple silicon), approx 45 minutes.** Ollama does not publish a Prometheus `/metrics` page, so this lab uses `llama-server` from llama.cpp. It runs natively on the Mac with Metal. Docker runs only Prometheus and Grafana.

**Step 1: start the model server.**

```bash
brew install llama.cpp
llama-server -hf Qwen/Qwen2.5-1.5B-Instruct-GGUF:Q4_K_M \
  --port 8080 --host 0.0.0.0 -c 16384 -np 4 --metrics
```

`-np 4` gives 4 parallel slots that share the 16,384-token context (approx 4,096 each). `--metrics` turns on `/metrics`. Always give `--port`: llama.cpp has announced that the default port will change from 8080 to 9931. Check: `curl -s localhost:8080/metrics | head`.

**Step 2: create the files.**

```
obs-lab/
├── docker-compose.yml
├── prometheus.yml
└── grafana/provisioning/datasources/prometheus.yml
```

```yaml
# docker-compose.yml
services:
  prometheus:
    image: prom/prometheus:latest
    ports: ["9090:9090"]
    volumes: ["./prometheus.yml:/etc/prometheus/prometheus.yml:ro"]
  grafana:
    image: grafana/grafana:latest
    ports: ["3000:3000"]
    environment:
      GF_AUTH_ANONYMOUS_ENABLED: "true"
      GF_AUTH_ANONYMOUS_ORG_ROLE: Admin
    volumes: ["./grafana/provisioning:/etc/grafana/provisioning:ro"]
```

```yaml
# prometheus.yml
global:
  scrape_interval: 5s
scrape_configs:
  - job_name: llama-server
    static_configs:
      - targets: ["host.docker.internal:8080"]   # the Mac host, seen from Docker
```

```yaml
# grafana/provisioning/datasources/prometheus.yml
apiVersion: 1
datasources:
  - name: Prometheus
    type: prometheus
    access: proxy
    url: http://prometheus:9090
    isDefault: true
```

Start it with `docker compose up -d`. Open `http://localhost:9090/targets`: the `llama-server` target must show `UP`.

**Step 3: the load generator.** It works with any OpenAI-compatible server: llama-server, vLLM, SGLang or Ollama. It measures TTFT and ITL on the client side.

```python
# loadgen.py: send N streaming chat requests at a fixed concurrency; print client-side TTFT and ITL.
# Works with any OpenAI-compatible server: vLLM, SGLang, llama-server, Ollama.
# usage: python loadgen.py --base-url http://localhost:8080/v1 --model any --concurrency 4 --requests 40
import argparse, asyncio, time, statistics
from openai import AsyncOpenAI

SYSTEM = "You are a support assistant for an online shop. " * 40   # approx 400-token shared prefix

async def one(client, model, i, max_tokens, results):
    t0 = time.perf_counter(); first = None; last = None; gaps = []; n = 0
    stream = await client.chat.completions.create(
        model=model, max_tokens=max_tokens, stream=True,
        messages=[{"role": "system", "content": SYSTEM},
                  {"role": "user", "content": f"Question {i}: explain your return policy in detail."}])
    async for chunk in stream:
        if not chunk.choices or not chunk.choices[0].delta.content:
            continue
        now = time.perf_counter()
        if first is None: first = now
        else: gaps.append(now - last)
        last = now; n += 1
    if first is None:   # no delta.content (empty answer, or only reasoning_content): failed request
        return
    results.append((first - t0, gaps, last - t0, n))

async def main(a):
    client = AsyncOpenAI(base_url=a.base_url, api_key="none")
    sem = asyncio.Semaphore(a.concurrency); results = []
    async def guarded(i):
        async with sem:
            await one(client, a.model, i, a.max_tokens, results)
    t0 = time.perf_counter()
    await asyncio.gather(*(guarded(i) for i in range(a.requests)))
    wall = time.perf_counter() - t0
    ttft = sorted(r[0] for r in results); itl = sorted(g for r in results for g in r[1])
    p = lambda xs, q: xs[min(len(xs) - 1, int(q * len(xs)))]
    chunks = sum(r[3] for r in results)
    print(f"concurrency={a.concurrency} requests={len(results)} failed={a.requests - len(results)} wall={wall:.1f}s")
    print(f"TTFT p50={p(ttft,.5)*1000:.0f} ms  p95={p(ttft,.95)*1000:.0f} ms")
    print(f"ITL  p50={p(itl,.5)*1000:.1f} ms  p95={p(itl,.95)*1000:.1f} ms")
    print(f"output chunks/s (approx tokens/s) = {chunks / wall:.0f}")

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://localhost:8080/v1")
    ap.add_argument("--model", default="any")
    ap.add_argument("--concurrency", type=int, default=4)
    ap.add_argument("--requests", type=int, default=40)
    ap.add_argument("--max-tokens", type=int, default=128)
    asyncio.run(main(ap.parse_args()))
```

```bash
pip install openai
python loadgen.py --concurrency 1 --requests 20
python loadgen.py --concurrency 4 --requests 40
python loadgen.py --concurrency 16 --requests 80
```

**Step 4: build the panels.** Open Grafana at `http://localhost:3000`, create a dashboard, and add these panels. llama.cpp has its own metric names (prefix `llamacpp:`):

| Panel | PromQL |
|---|---|
| Output tokens/s | `rate(llamacpp:tokens_predicted_total[30s])` |
| Prompt tokens/s | `rate(llamacpp:prompt_tokens_total[30s])` |
| Requests in progress | `llamacpp:requests_processing` |
| Requests waiting for a slot | `llamacpp:requests_deferred` |
| Average busy slots per decode call (batch size) | `llamacpp:n_busy_slots_per_decode` |

**What to expect** (Apple M-series, 1.5B Q4 model, approx; your Mac will differ): at concurrency 1, TTFT approx 50-200 ms after warm-up, and 60-150 output tokens/s. At concurrency 4, total tokens/s goes up, but less than 4x. At concurrency 16, only 4 slots exist: `requests_deferred` rises above 0, and client-side TTFT p95 jumps, while ITL barely moves.

**What to notice:**

* **Queueing shows in TTFT, not in ITL.** At concurrency 16, 12 requests wait for a slot. Their TTFT includes the wait. Once they run, they decode at the same speed. This is the queue-time part of the request timeline.
* **Batching shows in tokens/s.** From 1 to 4 slots, total throughput rises, because one weight read serves several slots.
* **llama-server has no TTFT histogram.** The engine exports counters and gauges only, so `loadgen.py` measures TTFT from the client. In production you want both: engine-side (from vLLM histograms) and client-side (from the gateway).
* On a GPU box, replace `llama-server` with `vllm serve` on port 8000, change the scrape target, and build the vLLM panels from the cookbook above. Add the `nvcr.io/nvidia/k8s/dcgm-exporter` container (port 9400, needs `--gpus all`) for GPU panels.

---

## Real incident stories

**In real products.** These three shapes happen at every company that serves LLMs. Learn to see them on the dashboard.

### Incident 1: a prompt change kills the prefix cache

**Symptom:** on Tuesday at 10:00, TTFT p95 rises from 0.4 s to 2.1 s. Error rate 0%. Request rate normal. GPUs "100%" as always.

**On the dashboard:** prefix cache hit rate falls from 85% to 3% in one step, at the minute of a deploy. Prompt tokens/s computed (`prompt_tokens_total` minus the hits) rises approx 6x.

**Cause:** a new release put `Current time: 2026-11-24T10:00:03Z` as the first line of the system prompt. Every request now has a unique first line, so no prefix matches. Prefix caching matches from the first token, so one changed token at the start invalidates the whole prefix.

**Fix:** move all changing content (time, user name, request ID) to the end of the prompt, after the stable system prompt and tools. Send the date, not the second. Add the alert "hit rate fell by half compared to yesterday". The same rule saves money with Anthropic and OpenAI prompt caching. See [Lab: Agent Workloads & Prefix Caching](agent-workloads.md).

### Incident 2: KV cache fills, preemptions spike

**Symptom:** on Thursday afternoon, ITL p99 goes from 40 ms to 900 ms for some users. TTFT p95 also rises. No deploy happened.

**On the dashboard:** `vllm:kv_cache_usage_perc` sits at 1.0 on two replicas. `rate(vllm:num_preemptions_total[5m])` goes from 0 to approx 30 per minute. `vllm:num_requests_waiting` grows.

**Cause:** a new enterprise customer started to send 32,000-token contracts. On Llama-3.1-8B, one 32k request needs 32,000 x 131,072 bytes = approx 4.2 GB of KV cache. A handful of them fill the pool. The scheduler preempts running requests to make room. In vLLM V1, a preempted request loses its KV blocks and later recomputes them, so its user sees a long pause in the middle of the stream.

**Fix:** short term, lower `--max-num-seqs` or route long-context requests to a separate pool with its own `--max-model-len`. Medium term, use `--kv-cache-dtype fp8` (half the bytes per token), or a GPU with more memory. At the gateway, admission control on KV use. Add the `KVCachePressure` alert.

### Incident 3: one replica is slow

**Symptom:** TTFT p95 and ITL p95 for the fleet are a little worse than last week. No single replica alarms.

**On the dashboard:** the "tokens/s per replica" panel shows 7 replicas at approx 3,000 tokens/s and one at approx 1,600. That replica's ITL p50 is twice the others.

**Cause:** someone started that replica by hand during a debug session, with `--enforce-eager`. That flag turns off CUDA graphs, so every decode step pays the CPU launch cost of each kernel (see [FlashAttention, CUDA Graphs, torch.compile](kernels.md)). Another common cause of the same shape: one GPU runs hot and lowers its clock. Check DCGM power and SM clock for that node.

**Fix:** remove the replica. Make the launch flags part of the deployment config, never manual. Add a per-replica outlier panel: any replica 30% below the fleet median for 15 minutes opens a ticket.

---

## How the story ends: the cause in 5 minutes

Back to 03:00. This time Kettle has the four-row dashboard and the alerts from this lesson. You do not guess. You walk from the user to the hardware.

![Five-minute triage: from "it feels slow" to the cause](../assets/boards/inference/inf-observability-triage.png)

1. **Minute 1, row 1 (user experience).** TTFT p95 went from 0.4 s to 2.1 s. ITL p95 did not move. So the stream is smooth, and the first word is late. The problem is before the first token: queue or prefill.
2. **Minute 2, row 2 (saturation).** Queue time p95 is near 0. `vllm:num_requests_waiting` is 0 most of the time. KV cache use is normal. No preemptions. The kitchen is not full, so more GPUs will not help.
3. **Minute 3, row 3 (efficiency).** The prefix cache hit rate fell from 85% to 3% in one step. The step lines up with a deploy marker at 02:40. Prompt tokens computed per second rose approx 6x.
4. **Minute 4, the diff.** The 02:40 release added `Current time: <timestamp>` as the first line of the system prompt. Every request now starts with a unique token, so no prefix matches. This is Incident 1 from the list above.
5. **Minute 5, the fix.** Roll back, or move the timestamp to the end of the prompt and send the date, not the second. Within minutes the hit rate climbs back towards 85% and TTFT p95 returns to approx 0.4 s.

`nvidia-smi` said "100%" before, during and after the incident. It never helped. The next morning you add the alert "prefix cache hit rate fell by half compared to the same hour yesterday", so the next prompt change pages someone in minutes, not days.

---

## 🛠️ Build it

This lesson gives the metrics and dashboard for the Part 4 project, the [local0 v2 router](capstone-router.md) in Lesson 14. Record:

| Measurement | Concurrency 1 | 4 | 16 |
|---|---|---|---|
| Client TTFT p50 / p95 (ms), from `loadgen.py` | | | |
| Client ITL p50 / p95 (ms) | | | |
| Output tokens/s (total) | | | |
| `llamacpp:requests_deferred` (max during run) | | | |
| (GPU box) `vllm:kv_cache_usage_perc` max | | | |
| (GPU box) prefix cache hit rate | | | |
| (GPU box) cost per 1M output tokens at this load | | | |

Charts to draw: **TTFT p95 vs concurrency** and **output tokens/s vs concurrency** on the same x axis. Export your Grafana dashboard as JSON and commit it to the repo as `dashboards/inference.json`. A screenshot of the dashboard under load goes in the README.

---

## ✅ Check yourself

1. `nvidia-smi` shows 100% utilisation on a GPU that serves one user. Is the GPU full? What do you look at instead?
<details><summary>Answer</summary>

No. `GPU-Util` means "at least one kernel ran during the sample period", not "all SMs were busy". Look at engine metrics (`vllm:num_requests_running`, `vllm:kv_cache_usage_perc`, queue), then DCGM SM, tensor and DRAM activity, and power.
</details>

2. Why is GPU memory used a useless load signal for vLLM?
<details><summary>Answer</summary>

vLLM reserves `--gpu-memory-utilization` (default 0.9) of HBM at start for weights and the KV cache pool. Memory used is flat at approx 90% with 0 or 200 users. Use `vllm:kv_cache_usage_perc` to see how full the pool is.
</details>

3. Write the PromQL for TTFT p95 across all replicas. What is the common mistake?
<details><summary>Answer</summary>

`histogram_quantile(0.95, sum by (le) (rate(vllm:time_to_first_token_seconds_bucket[5m])))`. The common mistakes: dropping `le` from the `sum by`, or computing p95 per replica and averaging them. Quantiles cannot be averaged.
</details>

4. The prefix cache hit rate falls from 85% to 3% right after a deploy. What is the most likely cause, and the fix?
<details><summary>Answer</summary>

Something unique per request now sits at the start of the prompt (a timestamp, request ID, user name). Prefix matching starts at token 0, so the whole prefix misses. Move changing content to the end of the prompt.
</details>

5. `vllm:kv_cache_usage_perc` is at 1.0 and `vllm:num_preemptions_total` grows. What do users feel, and what are two fixes?
<details><summary>Answer</summary>

Long pauses in the middle of streams (preempted requests recompute their KV cache) and higher TTFT. Fixes: limit long-context requests (separate pool, lower `--max-model-len` per tier), lower `--max-num-seqs`, use `--kv-cache-dtype fp8`, add GPUs or memory, and use admission control on KV use.
</details>

6. One H100 at $2.50/hour produces 3,000 output tokens/s at peak, but the daily average is 30% of peak. What is the cost per 1M output tokens at peak and on average?
<details><summary>Answer</summary>

Peak: 3,000 x 3,600 = 10.8 M tokens/hour, so $2.50 / 10.8 = approx $0.23 per 1M. Average: 3.24 M tokens/hour, so approx $0.77 per 1M. Idle time triples the real cost.
</details>

7. Why does a burn-rate alert use two windows (for example 1 h and 5 min)?
<details><summary>Answer</summary>

The long window shows the problem is big enough to matter. The short window shows it is still happening, so the alert stops soon after the fix. One window alone either pages on short spikes or fires late and for too long.
</details>

8. Which OpenTelemetry attributes do you put on every LLM span, and which do you leave out by default?
<details><summary>Answer</summary>

Always: `gen_ai.operation.name`, `gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.response.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, cache-read tokens, finish reasons, `server.address`. Leave out by default: `gen_ai.input.messages` and `gen_ai.output.messages` (prompt and answer content), because they contain personal and secret data.
</details>

---

## 🎯 Interview angle

Interviewers check if you can debug a live system from numbers. Typical prompts:

* *"Users say the chatbot is slow. Walk me through your debugging."*
* *"What would you put on the dashboard for an LLM serving platform?"*
* *"GPU utilisation is 100%. Do we need more GPUs?"*
* *"How do you charge internal teams for a shared GPU cluster?"*

A strong answer shape:

1. **Split the latency.** "First I check if it is TTFT or ITL. TTFT problems are queue or prefill. ITL problems are batch size, preemptions or a slow replica."
2. **Go from user to hardware.** "Gateway: client TTFT and refusals. Engine: queue, KV use, preemptions, prefix hit rate. GPU: DCGM activity and power. Utilisation from nvidia-smi does not answer 'how loaded'."
3. **Name the exact metrics.** `vllm:time_to_first_token_seconds`, `vllm:kv_cache_usage_perc`, `vllm:num_preemptions_total`, prefix cache hits over queries. Naming them shows you have run it.
4. **Alert on SLOs.** "Multi-window burn-rate alerts on the share of requests under the TTFT threshold, plus saturation tickets on KV pressure."
5. **Cost.** "GPU dollars per hour divided by tokens per hour, split per tenant by weighted tokens at the gateway. Idle time is the real cost driver."
6. **Tell an incident.** The prefix-cache timestamp story is short and memorable. It proves you know why the metric exists.

---

## 📚 Go deeper

* vLLM docs, *Metrics* design page and *Production Metrics*: the full list of `vllm:` metrics for your release.
* vLLM docs, *OpenTelemetry* example: `--otlp-traces-endpoint` and the collector setup.
* OpenTelemetry, *Semantic conventions for generative AI* (repository `open-telemetry/semantic-conventions-genai`): spans, metrics, events.
* NVIDIA, *DCGM Exporter* README and release notes for 4.9.0 (the metric renames).
* NVIDIA, *nvidia-smi* documentation: the definition of `utilization.gpu`.
* llama.cpp, `tools/server/README.md`: `/metrics` and the `llamacpp:` names.
* Google, *The Site Reliability Workbook*, chapter *Alerting on SLOs*: multi-window, multi-burn-rate alerts.
* Prometheus docs, *Histograms and summaries*: why quantiles are estimates and cannot be averaged.
