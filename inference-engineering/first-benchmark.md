# Lesson 4: Lab: Your First Benchmark

**Part 1: How inference works** · about 4-6 hours in total (2-3 h of rented GPU time, ~$1-3) · [previous lesson](gpu-basics.md) · [next lesson](vllm.md)

> **Before this lesson:** [Latency & Cost Metrics](metrics.md) defined TTFT, TPOT, throughput, goodput and $ per 1M tokens. [KV Cache Math](kv-cache.md) showed what limits the batch. [GPU Basics & the Roofline](gpu-basics.md) predicted the decode ceiling. This lab measures all of it on a real GPU and produces the Part 1 project.

---

## The story

At the end of [Lesson 3](gpu-basics.md), you picked a GPU for Kettle's first real benchmark. Now the CTO asks two questions in the planning meeting:

1. *"How many users can one GPU serve?"*
2. *"What does one million tokens cost us?"*

Nobody has a number. People guess: "about a hundred users?", "cheaper than the API, surely?". Each guess is different, and nobody can check any of them.

You say: "Give me an afternoon and one rented GPU." You serve a small Qwen model with vLLM. You send it load at four levels of concurrency (requests in flight at the same time) and with three prompt shapes. You find the **knee**: the point where more users stop giving more throughput and start only waiting. At the end, you have a reproducible repo and a table the CTO can trust, because anyone can re-run it. This lab is the **Part 1 project**.

![Two questions from the CTO, one reproducible answer](../assets/boards/inference/inf-first-benchmark-story.png)

---

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| **vLLM** | A popular open-source serving engine: software that loads a model on a GPU and answers HTTP requests | The kitchen staff and their system |
| **OpenAI-compatible API** | The server speaks the same HTTP API as OpenAI, so the same clients work | Every kitchen takes orders on the same form |
| **SSH tunnel** (`-L`) | A secure link that makes a port on the remote machine look local | A private door from your desk to the rented kitchen |
| **Streaming (SSE)** | The server sends the answer in small chunks as it writes them | Spoonfuls sent out one by one |
| **`vllm bench serve`** | vLLM's load generator: it sends many requests and times them | A team of test guests with stopwatches |
| **Workload shape** | The prompt length and output length of the test requests | Short orders, long orders, or long meals |
| **Concurrency** | How many requests are in flight at the same time | How many guests sit at the table at once |
| **Closed loop / open loop** | Fixed number of users who wait for answers / requests that arrive at a fixed rate, no matter what | A fixed group of regulars / a stream of walk-ins |
| **Sweep** | The same test at several load levels, one after the other | Timing the kitchen at 1, 4, 16 and 64 guests |
| **Knee** | The point where throughput stops growing and latency shoots up | The moment the kitchen is full |
| **Operating point** | The highest load that still meets the SLO | The busiest evening you can still serve well |
| **Warm-up** | A few unmeasured requests before the test | The chef's first practice plate |
| **`--ignore-eos`** | Forces every answer to the full length, even if the model wants to stop | Every guest eats every course |
| **CUDA graphs** | GPU work that the engine records once and replays fast | A recipe the cooks know by heart |
| **GGUF / llama.cpp** | A model file format and an engine for laptops and small machines | A home kitchen |

---

## What you will be able to do

* Rent a cloud GPU, install vLLM, and serve a small Qwen model with an OpenAI-compatible API.
* Call it with `curl` and Python, with and without streaming.
* Run a reproducible benchmark sweep (3 workload shapes × 4 concurrency levels) and save it as CSV and charts.
* Read the curves: find the knee, the goodput peak, and the cost per 1M tokens at your SLO.
* Run the same lab on a Mac with llama.cpp or Ollama, and avoid the common benchmarking mistakes.

---

## Why this lab matters

"Build proof, not tutorials." Hiring managers for inference roles see many CVs that say "familiar with vLLM". Very few candidates can show a repo with a reproducible script, a results table and a chart that says "on an L4, Qwen2.5-1.5B serves 64 concurrent chat users at a p99 TTFT of X ms and costs $Y per 1M output tokens". This lab gives you that repo.

**Picture it: the kitchen.** So far you have read about the kitchen. Now you rent a kitchen for an afternoon, send it orders at different rush levels, time every plate, and write the numbers on the wall.

---

## The plan

![Lab setup](../assets/boards/inference/inf-first-benchmark-setup.png)

| Step | What you do | Time |
|---|---|---|
| 1 | Pick and rent a GPU | 15 min |
| 2 | Install vLLM | 10-15 min |
| 3 | Serve Qwen2.5-1.5B-Instruct and call it | 20 min |
| 4 | Run one benchmark by hand and read the output | 20 min |
| 5 | Run the full sweep (script) | 20-40 min of GPU time |
| 6 | Build the CSV, the charts and the cost column | 15 min |
| 7 | Read the curves, write the table and the blog post | 1-2 h (GPU off) |

**Stop the GPU when you are not using it.** Billing runs per minute or per second while the machine exists, whether you use it or not. Copy your results to your Mac first.

---

## Step 1: pick and rent a GPU

**Picture it.** You rent a kitchen for an afternoon. It must be big enough for the recipe book and many notebooks, and the corridor to its pantry must be fast. You choose it the way [Lesson 3](gpu-basics.md) taught you.

**How it works.** The model for this lab is small (1.5B parameters, ~3.1 GB in BF16), so you do not need an H100. Pick by price and by bandwidth (decode speed follows bandwidth, see [GPU Basics](gpu-basics.md)).

| GPU | VRAM | Bandwidth | Approx $/h (late 2026, check current) | Decode ceiling, Qwen2.5-1.5B BF16, 1 user | Verdict for this lab |
|---|---|---|---|---|---|
| **RTX 4090** | 24 GB | ~1,008 GB/s | ~$0.30-0.70 (RunPod, Vast.ai) | ~327 tokens/s | best value; fast decode |
| **L4** | 24 GB | ~300 GB/s | ~$0.40-0.80 (RunPod, Modal, GCP) | ~97 tokens/s | fine; slower decode makes the knee easy to see |
| **A100 80GB** | 80 GB | ~2,039 GB/s | ~$1.20-2.00 | ~662 tokens/s | good if you also want 7-8B models |
| **H100** | 80 GB | ~3,350 GB/s | ~$2.00-3.00 | ~1,088 tokens/s | overkill for 1.5B; use it in later lessons |
| **T4** (Colab free) | 16 GB | ~320 GB/s | free (limited hours) | ~104 tokens/s | possible, see the note below |

> 🙋 **Question:** *"Can I do this on free Google Colab with a T4?"*
>
> Partly. vLLM's install docs list compute capability 7.5 (T4) as supported (compute capability is NVIDIA's version number for a GPU's features), but the T4 has no BF16, so start the server with `--dtype half`. Some newer kernels and models need compute capability 8.0+, and Colab sessions stop after a few hours. Colab is fine for steps 3-4. For the full sweep, rent an L4 or RTX 4090 for an hour: it costs less than $1, and the numbers are repeatable.

How to rent (all similar):

* **RunPod:** create a "Pod" with a PyTorch template, pick RTX 4090 or L4, 50 GB container disk. It gives you an SSH command.
* **Vast.ai:** cheapest; community hosts vary in quality. Pick a host with good reliability and a fast network for the model download.
* **Lambda:** simple on-demand VMs with good images; fewer cheap GPU types.
* **Modal:** serverless Python; good for scripted runs, different workflow (functions instead of SSH).

Connect from your Mac and forward port 8000, so that `localhost:8000` on your Mac reaches the server:

```bash
ssh -p <PORT> -L 8000:localhost:8000 root@<IP>     # use the command your provider shows, plus -L
nvidia-smi                                          # check the GPU name and that memory is ~free
df -h /                                             # need ~20+ GB free for the model and the venv
```

**What to notice:** write down the exact GPU name from `nvidia-smi` (for example "NVIDIA L4" or "NVIDIA GeForce RTX 4090"), the driver version, and the price per hour. They go into your results file.

---

## Step 2: install vLLM

**Picture it.** You hire the kitchen staff. vLLM brings its own tools (its own PyTorch and CUDA runtime), so you give it a clean room: a fresh Python virtual environment (venv).

```bash
python3 -m venv ~/venv && source ~/venv/bin/activate
pip install --upgrade pip
pip install vllm pandas matplotlib     # vLLM brings its own PyTorch + CUDA runtime wheels
vllm --version
python -c "import torch; print(torch.__version__, torch.cuda.is_available(), torch.cuda.get_device_name(0))"
```

Expected: a vLLM version string, and `True` plus your GPU name. The install downloads ~2-5 GB of wheels. If your provider's image already has a conflicting PyTorch, the fresh venv avoids it. vLLM's docs also show an install with `uv` (`uv pip install vllm --torch-backend=auto`), which is faster.

---

## Step 3: serve the model and call it

**Picture it.** The kitchen opens. First you check the menu (`/v1/models`). Then you send one order and wait for the whole plate. Then you send one order and watch the spoonfuls arrive one by one (streaming).

### Start the server

```bash
vllm serve Qwen/Qwen2.5-1.5B-Instruct \
  --max-model-len 8192 \
  --gpu-memory-utilization 0.90 \
  --port 8000 2>&1 | tee serve.log
```

What each flag does:

| Flag | Meaning | Why this value |
|---|---|---|
| `Qwen/Qwen2.5-1.5B-Instruct` | Hugging Face model id; downloaded on the first run | small, open, no token needed |
| `--max-model-len 8192` | longest request (prompt + output) the server accepts | our longest shape is 4,096 + 256; smaller limits leave the KV pool for more requests |
| `--gpu-memory-utilization 0.90` | share of VRAM vLLM may use (weights + KV pool + overhead) | the default; written out so the run is explicit |
| `--port 8000` | HTTP port | the default; matches the SSH tunnel |

Read the startup log. In order, you see the model download and load, a memory profile, a line with the KV cache size, CUDA graph capture, and finally the API server start:

```bash
grep -E "KV cache size|Maximum concurrency|startup complete" serve.log
```

Look for a line in the form `GPU KV cache size: N tokens, Maximum concurrency for 8,192 tokens per request: X.XXx`. Compare N with your own estimate from [KV Cache Math](kv-cache.md): on a 24 GB GPU, expect several hundred thousand tokens for this model (28 KiB per token).

> 🙋 **Question:** *"Can I use a Qwen3 model instead?"*
>
> Yes. `vllm serve Qwen/Qwen3-1.7B --max-model-len 8192` works the same way. Two differences: Qwen3 has a **thinking mode** that is on by default in its chat template, so chat answers start with reasoning tokens (higher TTFT for the visible answer, more output tokens). To turn it off for one request, add `"chat_template_kwargs": {"enable_thinking": false}` to the request body. And Qwen3-1.7B has 112 KiB of KV cache per token, 4× Qwen2.5-1.5B, so fewer tokens fit. The benchmark below uses the plain `/v1/completions` endpoint with random tokens, so thinking mode does not affect it.

### Call it with curl

```bash
curl -s localhost:8000/v1/models | python3 -m json.tool

curl -s localhost:8000/v1/chat/completions -H "Content-Type: application/json" -d '{
  "model": "Qwen/Qwen2.5-1.5B-Instruct",
  "messages": [{"role": "user", "content": "Explain a KV cache to a bike mechanic in two sentences."}],
  "max_tokens": 80, "temperature": 0
}' | python3 -m json.tool
```

The response has the answer in `choices[0].message.content` and a `usage` block with `prompt_tokens`, `completion_tokens` and `total_tokens`. Those counts are what an API bills you for.

Now stream it. `-N` stops curl from buffering, so you see each chunk arrive:

```bash
curl -N localhost:8000/v1/chat/completions -H "Content-Type: application/json" -d '{
  "model": "Qwen/Qwen2.5-1.5B-Instruct",
  "messages": [{"role": "user", "content": "Count from 1 to 30, one number per line."}],
  "max_tokens": 120, "stream": true
}'
```

Expected: many lines that start with `data: {...}`, each with a small `delta`, and a last line `data: [DONE]`. That is server-sent events (SSE), the same format the OpenAI and Anthropic APIs use for streaming.

### Call it with Python

```python
# client.py: the same server through the OpenAI SDK, streaming, with timing
import time

from openai import OpenAI

client = OpenAI(base_url="http://localhost:8000/v1", api_key="not-needed")
t0 = time.perf_counter()
first = None
stream = client.chat.completions.create(
    model="Qwen/Qwen2.5-1.5B-Instruct",
    messages=[{"role": "user", "content": "Give three tips for a first century ride."}],
    max_tokens=200, temperature=0, stream=True, stream_options={"include_usage": True},
)
for chunk in stream:
    if chunk.choices and chunk.choices[0].delta.content:
        first = first or time.perf_counter()
        print(chunk.choices[0].delta.content, end="", flush=True)
    if chunk.usage:
        usage = chunk.usage
end = time.perf_counter()
print(f"\n\nTTFT {1000 * (first - t0):.0f} ms, E2E {end - t0:.2f} s, "
      f"{usage.completion_tokens} tokens, TPOT {1000 * (end - first) / max(usage.completion_tokens - 1, 1):.1f} ms")
```

```bash
pip install openai && python client.py
```

Expected: the answer streams, then one line like `TTFT 25 ms, E2E 2.1 s, 200 tokens, TPOT 10.4 ms`. On an L4, TPOT is roughly 10-20 ms for this model (the ceiling is ~10 ms, see the table in Step 1). On an RTX 4090, roughly 3-6 ms.

**What to notice:**

* `api_key="not-needed"`: vLLM does not check keys unless you start it with `--api-key`. Anything that speaks the OpenAI API (LangChain, LiteLLM, your local0 router, a Gravitee AI gateway endpoint) can now use this server by changing one base URL.
* TTFT here is tiny because the prompt is short and the server is idle. The benchmark makes both of those false on purpose.

### 🧪 Try it yourself: the stream_metrics script against vLLM

**☁️ GPU** · same machine. Copy `stream_metrics.py` from [Latency & Cost Metrics](metrics.md).

```bash
python stream_metrics.py --base-url http://localhost:8000/v1 --model Qwen/Qwen2.5-1.5B-Instruct \
  --concurrency 1 --requests 8 --max-tokens 256 --ignore-eos
python stream_metrics.py --base-url http://localhost:8000/v1 --model Qwen/Qwen2.5-1.5B-Instruct \
  --concurrency 16 --requests 64 --max-tokens 256 --ignore-eos
```

**What to notice:** going from 1 to 16 requests in flight, system output throughput should grow by roughly an order of magnitude, while TPOT grows only a little. Compare with the Ollama run on your Mac in [Lesson 1](metrics.md), where concurrency only created a queue. This is continuous batching (vLLM adds new requests to the running batch at every step, [Lesson 5](vllm.md)).

---

## Step 4: one benchmark by hand

**Picture it.** You send in a team of 16 test guests. Each one orders, eats, and orders again, 128 orders in total. Every guest has a stopwatch. At the end, they hand you the times of every spoonful.

**How it works.** `vllm bench serve` is vLLM's load generator. It sends many requests to a running server and reports latency percentiles and throughput. It ships with vLLM, so you already have it.

```bash
vllm bench serve \
  --model Qwen/Qwen2.5-1.5B-Instruct --host 127.0.0.1 --port 8000 \
  --dataset-name random --random-input-len 512 --random-output-len 256 --random-range-ratio 0 \
  --ignore-eos --num-prompts 128 --max-concurrency 16 --request-rate inf \
  --percentile-metrics ttft,tpot,itl,e2el --metric-percentiles 50,90,99 \
  --goodput ttft:500 tpot:50
```

What each flag does:

| Flag | Meaning |
|---|---|
| `--dataset-name random` | synthetic prompts made of random token ids. No dataset download, exact lengths, almost no prefix cache hits. |
| `--random-input-len 512 --random-output-len 256` | prompt and output length in tokens |
| `--random-range-ratio 0` | every request has exactly these lengths (0 = no variation; the default in current versions, written out for clarity) |
| `--ignore-eos` | the model must write all 256 tokens, even if it wants to stop. Without it, output lengths vary and throughput numbers are not comparable. |
| `--num-prompts 128` | total requests in this run |
| `--max-concurrency 16` | at most 16 requests in flight; a new one starts when one finishes ("closed loop") |
| `--request-rate inf` | send as fast as the concurrency limit allows (the default) |
| `--percentile-metrics`, `--metric-percentiles` | which latency metrics to report, and at which percentiles |
| `--goodput ttft:500 tpot:50` | also report goodput: requests per second that met TTFT ≤ 500 ms **and** TPOT ≤ 50 ms |

The output is a block of lines in this form (your numbers depend on the GPU):

```
============ Serving Benchmark Result ============
Successful requests:                     128
Failed requests:                         0
Maximum request concurrency:             16
Benchmark duration (s):                  ...
Total input tokens:                      ...
Total generated tokens:                  32768
Request throughput (req/s):              ...
Request goodput (req/s):                 ...
Output token throughput (tok/s):         ...
Total token throughput (tok/s):          ...
---------------Time to First Token----------------
Mean TTFT (ms):                          ...
Median TTFT (ms):                        ...
P50 TTFT (ms):                           ...
P90 TTFT (ms):                           ...
P99 TTFT (ms):                           ...
-----Time per Output Token (excl. 1st token)------
Mean TPOT (ms):                          ...
...
---------------Inter-token Latency----------------
...
----------------End-to-end Latency----------------
...
```

How to read it, with what you learned:

* `Total generated tokens` should be exactly `128 × 256 = 32,768`. If it is lower, `--ignore-eos` was missing or failed. `Total input tokens` is close to `128 × 512 = 65,536`; it can differ a little, because the random token ids are turned into text and tokenized again.
* `Request goodput` ≤ `Request throughput`. If they are equal, every request met the SLO; try a higher concurrency.
* TPOT is "excl. 1st token": exactly the formula `(E2E − TTFT) ÷ (output_tokens − 1)` from [Lesson 1](metrics.md). In vLLM's source, TPOT is computed per request this way, then the percentiles are taken over requests.
* Output token throughput is the **system** number. Per-user speed is `1000 ÷ median TPOT`.

> 🙋 **Question:** *"Why `--max-concurrency` and not `--request-rate`?"*
>
> They model two kinds of traffic (see the picture below). `--max-concurrency N` is a **closed loop**: N users, each sends the next request only when the previous one returns. It is easy to compare and never overloads the server without limit. `--request-rate R` is an **open loop**: requests arrive at R per second (Poisson by default: random arrivals at that average rate) whatever the server does, like real users on Black Friday. If R is higher than capacity, the queue grows without limit and TTFT explodes. Start with concurrency sweeps (this lab), then add request-rate sweeps when you study queueing in [The Inference Gateway](gateway.md). The Part 1 project asks for "concurrency 1/4/16/64", which is a closed-loop sweep.

![Closed loop vs open loop](../assets/boards/inference/inf-first-benchmark-loops.png)

---

## Step 5: the reproducible sweep

**Picture it.** One test evening tells you little. So you time the kitchen on twelve evenings: three kinds of orders, each at four crowd sizes. You write every time into a file, with the date, the kitchen and the price.

![The sweep: 3 shapes × 4 concurrency levels = 12 runs](../assets/boards/inference/inf-first-benchmark-sweep-grid.png)

**How it works.** The Part 1 project needs a sweep: three workload shapes × four concurrency levels = 12 runs, saved as files, with the environment recorded.

| Shape | Input tokens | Output tokens | Real-life example |
|---|---|---|---|
| `chat` | 512 | 256 | a support bot or a Claude.ai-style chat turn |
| `rag` | 4,096 | 256 | local0 answering from retrieved chunks; prefill-heavy |
| `longout` | 256 | 1,024 | "write the report / the code file"; decode-heavy |

### The sweep script

```bash
#!/usr/bin/env bash
# sweep.sh: run vllm bench serve for every workload shape x concurrency, then build CSV + charts.
# Usage: MODEL=Qwen/Qwen2.5-1.5B-Instruct GPU_PRICE=0.60 ./sweep.sh
# Needs: a running `vllm serve $MODEL` on localhost:8000, and collect.py + plot.py next to this file.
set -euo pipefail

MODEL=${MODEL:-Qwen/Qwen2.5-1.5B-Instruct}
GPU_PRICE=${GPU_PRICE:-0.60}          # $ per GPU-hour you pay (check your provider)
CONCURRENCY=${CONCURRENCY:-"1 4 16 64"}
SHAPES=${SHAPES:-"chat:512:256 rag:4096:256 longout:256:1024"}   # name:input_len:output_len
RUN_ID=${RUN_ID:-$(date +%Y%m%d-%H%M%S)}
OUT=results/$RUN_ID
mkdir -p "$OUT/raw"

# Record the environment next to the numbers.
{
  echo "date: $(date -u +%FT%TZ)"
  echo "model: $MODEL"
  echo "gpu_price_usd_per_h: $GPU_PRICE"
  echo "vllm: $(vllm --version 2>/dev/null || echo unknown)"
  nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv,noheader 2>/dev/null || echo "gpu: unknown"
} > "$OUT/env.txt"

for shape in $SHAPES; do
  IFS=: read -r name in_len out_len <<< "$shape"
  for c in $CONCURRENCY; do
    n=$(( c * 8 > 32 ? c * 8 : 32 ))     # at least 32 requests, 8 per concurrency slot
    echo ">>> shape=$name in=$in_len out=$out_len concurrency=$c prompts=$n"
    vllm bench serve \
      --model "$MODEL" --host 127.0.0.1 --port 8000 \
      --dataset-name random --random-input-len "$in_len" --random-output-len "$out_len" \
      --random-range-ratio 0 --ignore-eos --seed 42 \
      --num-prompts "$n" --max-concurrency "$c" --request-rate inf --num-warmups "$c" \
      --percentile-metrics ttft,tpot,itl,e2el --metric-percentiles 50,90,99 \
      --goodput ttft:500 tpot:50 \
      --save-result --result-dir "$OUT/raw" --result-filename "${name}_c${c}.json" \
      --metadata shape="$name" input_len="$in_len" output_len="$out_len" gpu_price="$GPU_PRICE"
  done
done

python collect.py "$OUT/raw" "$OUT/summary.csv"
python plot.py "$OUT/summary.csv" "$OUT/charts.png"
echo "done: $OUT"
```

Details that make it reproducible:

* `--seed 42`: the same random prompts every run.
* `--num-warmups "$c"`: a few unmeasured requests first, so CUDA graphs, caches and the client are warm.
* `n = max(32, 8 × concurrency)`: enough requests that each concurrency level runs at full load for most of the test. With too few requests, the start and the end (when fewer than `c` requests are in flight) distort the numbers.
* `--metadata`: the shape, lengths and GPU price go **into** each JSON result, so `collect.py` needs no other input.
* `env.txt`: GPU name, driver, vLLM version, model, date. Without it, a result is a rumour.

### collect.py: JSON to CSV, with the cost column

```python
# collect.py: turn vllm bench serve JSON results into one CSV with a cost column
# Usage: python collect.py results/raw results/summary.csv
import glob, json, sys

import pandas as pd

raw_dir, out_csv = sys.argv[1], sys.argv[2]
rows = []
for path in sorted(glob.glob(f"{raw_dir}/*.json")):
    r = json.load(open(path))
    price = float(r.get("gpu_price", 0))  # $/GPU-hour, saved with --metadata
    out_tps = r["output_throughput"]  # system output tokens/s
    rows.append({
        "shape": r.get("shape"), "input_len": int(r.get("input_len", 0)), "output_len": int(r.get("output_len", 0)),
        "concurrency": int(r["max_concurrency"]), "completed": r["completed"], "failed": r.get("failed", 0),
        "req_per_s": round(r["request_throughput"], 2),
        "goodput_req_per_s": round(r["request_goodput"], 2) if r.get("request_goodput") is not None else None,
        "out_tok_per_s": round(out_tps, 1),
        "total_tok_per_s": round(r["total_token_throughput"], 1),
        "ttft_p50_ms": round(r["p50_ttft_ms"], 1), "ttft_p99_ms": round(r["p99_ttft_ms"], 1),
        "tpot_p50_ms": round(r["p50_tpot_ms"], 2), "tpot_p99_ms": round(r["p99_tpot_ms"], 2),
        "itl_p99_ms": round(r["p99_itl_ms"], 2), "e2e_p50_s": round(r["p50_e2el_ms"] / 1000, 2),
        "per_user_tok_per_s": round(1000 / r["p50_tpot_ms"], 1),
        # $ per 1M output tokens = ($/h) / (output tokens per hour) * 1e6
        "usd_per_1M_out": round(price / (out_tps * 3600) * 1e6, 3) if price else None,
    })
df = pd.DataFrame(rows).sort_values(["shape", "concurrency"])
df.to_csv(out_csv, index=False)
print(df.to_string(index=False))
```

The key names (`output_throughput`, `p99_ttft_ms`, `p50_tpot_ms`, `request_goodput`, `max_concurrency`, …) are the ones `vllm bench serve --save-result` writes, with the `p50`/`p99` keys present because the sweep passes `--metric-percentiles 50,90,99`. If a future vLLM version renames a key, `collect.py` fails with a `KeyError` that names it; open one JSON file and adjust.

### plot.py: four charts in one image

```python
# plot.py: four charts from summary.csv, one line per workload shape
# Usage: python plot.py results/summary.csv results/charts.png
import sys

import matplotlib.pyplot as plt
import pandas as pd

df = pd.read_csv(sys.argv[1])
panels = [("ttft_p50_ms", "TTFT p50 (ms)"), ("ttft_p99_ms", "TTFT p99 (ms)"),
          ("tpot_p50_ms", "TPOT p50 (ms/token)"), ("out_tok_per_s", "System output tokens/s")]
fig, axes = plt.subplots(2, 2, figsize=(12, 8))
for ax, (col, title) in zip(axes.flat, panels):
    for shape, g in df.groupby("shape"):
        g = g.sort_values("concurrency")
        ax.plot(g["concurrency"], g[col], marker="o", label=shape)
    ax.set_xscale("log", base=2)
    ax.set_xticks([1, 4, 16, 64], labels=["1", "4", "16", "64"])
    ax.set_xlabel("concurrency (requests in flight)")
    ax.set_title(title)
    ax.grid(alpha=0.3)
axes[0, 0].legend()
fig.suptitle(f"vllm bench serve sweep  ({sys.argv[1]})")
fig.tight_layout()
fig.savefig(sys.argv[2], dpi=130)
print("wrote", sys.argv[2])
```

### 🧪 Try it yourself: run the full sweep

**☁️ GPU** · L4 (~$0.40-0.80/h) or RTX 4090 (~$0.30-0.70/h), late 2026, check current. The full sweep takes roughly 20-40 minutes; the concurrency-1 runs are the slowest.

```bash
# shell 1 (keep it running): the server, same flags as Step 3
vllm serve Qwen/Qwen2.5-1.5B-Instruct --max-model-len 8192 --gpu-memory-utilization 0.90 --port 8000

# shell 2: GPU stats during the sweep (for the "is the GPU busy?" chart)
nvidia-smi --query-gpu=timestamp,utilization.gpu,power.draw,memory.used --format=csv -l 1 > gpu.csv

# shell 3: the sweep
mkdir -p ~/inference-bench/bench && cd ~/inference-bench/bench   # put sweep.sh, collect.py, plot.py here
chmod +x sweep.sh
MODEL=Qwen/Qwen2.5-1.5B-Instruct GPU_PRICE=0.60 ./sweep.sh       # use YOUR price per hour

# from your Mac, copy everything back before you stop the machine
scp -P <PORT> -r root@<IP>:~/inference-bench/bench/results ./results
```

Expected: 12 JSON files in `results/<run-id>/raw/`, a `summary.csv` with 12 rows, and a `charts.png` with four panels. The CSV has these columns:

```
shape,input_len,output_len,concurrency,completed,failed,req_per_s,goodput_req_per_s,out_tok_per_s,total_tok_per_s,ttft_p50_ms,ttft_p99_ms,tpot_p50_ms,tpot_p99_ms,itl_p99_ms,e2e_p50_s,per_user_tok_per_s,usd_per_1M_out
```

**What to notice** (expected shapes, from the arithmetic in Lessons 1-3):

* `per_user_tok_per_s` at concurrency 1 should be below the decode ceiling from Step 1 (~97 tokens/s on an L4, ~327 on an RTX 4090), at roughly 50-85% of it.
* `rag` TTFT is the highest of the three shapes at every concurrency: 4,096 tokens of prefill. A rough estimate on an L4 is `2 × 1.54e9 × 4,096 ÷ (~50% × 121e12) ≈ 0.2 s` at concurrency 1.
* `out_tok_per_s` grows a lot from concurrency 1 to 16 and less from 16 to 64.
* `usd_per_1M_out` falls as concurrency rises. That column is the cost lever of batching, in your own numbers.

---

## Step 6: read the curves

**Picture it.** At first, each extra guest at the table is almost free: the chef carries more plates per walk. Then the table is full. New guests only stand at the door and wait. The point where that starts is the **knee**.

![Reading the curves: find the knee](../assets/boards/inference/inf-first-benchmark-knee.png)

Open `charts.png`. Every sweep you will ever run has the same story:

1. **Left part, throughput rises almost linearly, latency barely moves.** Each extra request joins the same decode step. The step reads the weights once for everyone, so extra users are almost free ([GPU Basics](gpu-basics.md#the-roofline-model)).
2. **The knee.** At some concurrency, throughput stops growing in proportion. The cause is one of: the step becomes compute-bound (batch near the ridge), the KV cache pool is full (requests wait for memory), or the token budget per step (`--max-num-batched-tokens`) is reached, so prefills queue behind each other.
3. **Right part, latency explodes, throughput is flat.** Extra requests only wait. TTFT p99 grows fastest, because waiting time is in TTFT.

How to turn the curves into decisions:

* **The operating point** is the highest concurrency that still meets your SLO, the **goodput peak**. In the CSV, it is the row with the highest `goodput_req_per_s` for a shape.
* **Capacity per replica** = request throughput at that operating point. If peak traffic is 30 req/s and one L4 gives 6 req/s of goodput for `chat`, you need 5 replicas plus headroom.
* **Cost at the SLO** = `usd_per_1M_out` at the operating point, not at the highest concurrency.
* **Shape matters.** The `rag` knee comes earlier than the `chat` knee, because each request carries 8× more prefill. The `longout` shape keeps requests in flight longer, so its KV cache use per request grows during the run.

> 🙋 **Question:** *"My TPOT increased at high concurrency, but TTFT increased much more. Why the difference?"*
>
> TPOT grows because each decode step serves more requests (more KV cache to read, closer to the compute roof): a slow, smooth increase. TTFT grows because of **waiting**: a new request must wait until the scheduler has room for its prefill, and at high concurrency, many prefills compete. Waiting grows non-linearly near capacity (the `ρ ÷ (1 − ρ)` table in [Latency & Cost Metrics](metrics.md#queueing-delay-the-hidden-part-of-ttft)). vLLM's scheduler settings (`--max-num-seqs`, `--max-num-batched-tokens`, chunked prefill) change this balance; that is [Lesson 5](vllm.md).

### 🧪 Try it yourself: move the knee with one flag

**☁️ GPU** · same machine, ~15 minutes. Restart the server with a small KV pool and run only the `rag` shape:

```bash
vllm serve Qwen/Qwen2.5-1.5B-Instruct --max-model-len 8192 --gpu-memory-utilization 0.35 --port 8000
# check the new "GPU KV cache size" line in the log first
SHAPES="rag:4096:256" RUN_ID=rag-small-kv GPU_PRICE=0.60 ./sweep.sh
```

**What to notice:**

* Compare `results/rag-small-kv/summary.csv` with the full run. At concurrency 64, the small pool cannot hold 64 × ~4,350 tokens, so requests wait for KV cache space. TTFT p99 rises a lot; throughput stops growing earlier.
* Watch `curl -s localhost:8000/metrics | grep -E "^vllm:(num_requests_waiting|kv_cache_usage_perc|num_preemptions)"` during the run. You see the KV cache, not the GPU's compute, set the knee.

---

## Step 7 (Mac fallback): the same lab with llama.cpp or Ollama

No GPU budget right now? Run the method on your Mac. The numbers are smaller, but the curves, the scripts and the lessons are the same.

### 🧪 Try it yourself (Mac fallback A): llama.cpp `llama-server` + `llama-bench`

**💻 Mac** · 30 minutes.

```bash
brew install llama.cpp
pip install huggingface_hub
hf download Qwen/Qwen2.5-1.5B-Instruct-GGUF qwen2.5-1.5b-instruct-q4_k_m.gguf --local-dir models
# (older huggingface_hub versions: huggingface-cli download ... with the same arguments)
```

First, raw speed with `llama-bench` (no server, no HTTP; measures prefill and decode speed of the engine):

```bash
llama-bench -m models/qwen2.5-1.5b-instruct-q4_k_m.gguf -p 512,4096 -n 128,1024 -o md
```

Expected: a markdown table with one row per test. `pp512` and `pp4096` are **prompt processing** (prefill) speed in tokens/s; `tg128` and `tg1024` are **text generation** (decode) speed. On Apple silicon, `pp` numbers are hundreds to thousands of tokens/s and `tg` numbers are tens to ~150-200 tokens/s for this model.

Then the server, with 4 parallel slots so it can batch:

```bash
llama-server -m models/qwen2.5-1.5b-instruct-q4_k_m.gguf --port 8080 -c 32768 -np 4
# (or download and start in one step: llama-server -hf Qwen/Qwen2.5-1.5B-Instruct-GGUF:Q4_K_M --port 8080 -c 32768 -np 4)
curl -s localhost:8080/v1/models
```

`-np 4` creates 4 slots (4 requests at the same time). `-c` sets the context size; with several slots, the KV cache is shared between them (how exactly differs between versions; check `llama-server --help`). Use the model id that `/v1/models` prints in the next commands.

Sweep with the `stream_metrics.py` script (it appends one CSV row per run):

```bash
mkdir -p results
M=$(curl -s localhost:8080/v1/models | python3 -c "import json,sys; print(json.load(sys.stdin)['data'][0]['id'])")
for c in 1 2 4 8; do
  python stream_metrics.py --base-url http://localhost:8080/v1 --model "$M" \
    --concurrency $c --requests $((c * 4)) --max-tokens 256 --csv results/mac-llamacpp.csv
done
cat results/mac-llamacpp.csv
```

**What to notice:**

* From 1 to 4, system throughput rises: the 4 slots batch decode steps. From 4 to 8, TTFT jumps: requests 5-8 wait for a free slot. That is the knee, set here by `-np`.
* Compare `tg128` from `llama-bench` with the concurrency-1 decode speed from the server. They should be close; the difference is the HTTP and sampling overhead.
* `pp4096` is lower than `pp512` per token: attention work grows with prompt length.

### 🧪 Try it yourself (Mac fallback B): Ollama

**💻 Mac** · 15 minutes. Quit the Ollama app first, then start the server yourself with batching enabled:

```bash
OLLAMA_NUM_PARALLEL=4 ollama serve
# second terminal
mkdir -p results
for c in 1 2 4 8; do
  python stream_metrics.py --base-url http://localhost:11434/v1 --model qwen2.5:1.5b \
    --concurrency $c --requests $((c * 4)) --max-tokens 256 --csv results/mac-ollama.csv
done
```

Measured with Ollama's default settings on an M4 Pro (`qwen2.5:1.5b`, 64 output tokens), as a reference for the shape. These rows use `--max-tokens 64`. With 256, the queued request waits ~4× longer, so expect c=2 TTFT of ~1.7-1.9 s:

```
model,concurrency,max_tokens,ttft_p50_ms,ttft_p99_ms,tpot_p50_ms,itl_p99_ms,out_tok_per_s,req_per_s
qwen2.5:1.5b,1,64,88.6,97.2,6.49,8.39,128.3,2.005
qwen2.5:1.5b,2,64,496.2,554.1,6.58,9.22,137.2,2.143
```

With the default (one request at a time on this setup), concurrency 2 already multiplies TTFT by ~5.6 while throughput stays flat: the second request waits. Run the loop again with `OLLAMA_NUM_PARALLEL=4` and compare.

> 🙋 **Question:** *"Are Mac numbers useful for the blog post?"*
>
> As a **comparison**, yes: "the same method on a laptop vs an L4" is a good section. As the main result, no: interviewers for GPU-cloud roles want vLLM on NVIDIA hardware. The Mac numbers are also directly useful for local0: they tell you how many parallel users the local tier can take before the gateway should send traffic to the cloud.

---

## Benchmarking pitfalls

**Picture it.** A stopwatch can lie. If the test guests are slow to order, if the door is far from the table, or if the kitchen already prepared the same dish an hour ago, the times look wrong. You must know every way your own numbers can lie.

![Six ways a benchmark lies to you](../assets/boards/inference/inf-first-benchmark-pitfalls.png)

Most wrong benchmark results come from the same list. Check each one before you publish a number.

| Pitfall | What goes wrong | Fix |
|---|---|---|
| **No warm-up** | The first requests include CUDA graph capture, kernel autotuning, lazy allocation. TTFT p99 looks terrible. | `--num-warmups`; or run a short throwaway sweep first |
| **Cold caches** | The first server start downloads the model and reads it from disk. Startup time is not serving speed. | Start the server, wait for "startup complete", then benchmark |
| **Client bottleneck** | A Python client on a small CPU cannot generate or parse requests fast enough at high concurrency. Throughput flattens, but the GPU is not busy. | Run the client on the GPU machine; watch client CPU with `top`; check `nvidia-smi` utilisation during the run |
| **Network in the path** | Running the benchmark from your Mac over the internet adds tens of ms to TTFT and jitter to ITL. | Client and server on the same machine (this lab's setup) |
| **Prefix caching skews results** | Real or repeated prompts share prefixes. vLLM V1 enables prefix caching by default, so repeated prompts skip prefill and TTFT looks too good. | Random dataset (as here) or unique prefixes; to measure the cold case, start the server with `--no-enable-prefix-caching`; measure the cached case on purpose in [Lab: Agent Workloads](agent-workloads.md) |
| **No `--ignore-eos`** | The model stops early on some prompts. Output lengths vary, throughput is not comparable between runs or engines. | `--ignore-eos` for performance tests; real output lengths only for "realistic" tests, and then report them |
| **Too few requests** | Ramp-up and ramp-down dominate; p99 of 20 samples is one request. | ≥ 8 × concurrency requests, and ≥ 100 for p99 claims |
| **Mean instead of percentiles** | Hides tails, see [Latency & Cost Metrics](metrics.md#percentiles-why-the-mean-is-not-enough). | Report p50 and p99 (p90/p95 if your SLO uses them) |
| **Unrecorded environment** | Next month, nobody (including you) can reproduce or compare. | `env.txt`: GPU, driver, vLLM version, model, flags, date, price |
| **Wrong GPU variant** | "H100" can be SXM (3.35 TB/s) or PCIe (~2 TB/s); shared or throttled hosts on marketplaces. | Record the `nvidia-smi` name; check `nvidia-smi -q -d CLOCK,POWER`; repeat a run to check variance |
| **Comparing engines with different settings** | Different max lengths, quantisation, tokenizer or chat template. | Same model files, same dtype, same lengths, same concurrency; write them in the table |

---

## How the story ends

You come back to the CTO with a table, not a guess. Every row has a GPU, a price, a model, a shape and a concurrency, and every number comes from files that anyone can re-run with five commands.

This is how the table answers the two questions. The numbers below are an **example** of the shape you will see (they are the same example as Check yourself question 3), not a measurement. They fit an RTX 4090 at $0.60/h. An L4 cannot write 300 tokens/s for one user, because its decode ceiling is ~97 tokens/s (Step 1). Put your own numbers in their place.

| Concurrency (chat shape) | System output tokens/s | TTFT p99 | $ per 1M output tokens at $0.60/h |
|---|---|---|---|
| 1 | 300 | 60 ms | $0.556 |
| 4 | 1,100 | 70 ms | $0.152 |
| 16 | 3,000 | 150 ms | $0.056 |
| 64 | 3,400 | 1,900 ms | $0.049 |

* **"How many users can one GPU serve?"** The knee is between 16 and 64: throughput grows only ~13%, while TTFT p99 grows ~13×. With the SLO "TTFT p99 ≤ 500 ms", the operating point is about 16 users in flight. The capacity per replica is the request goodput at that row: at most 3,000 ÷ 256 ≈ 11.7 req/s for `chat`. If peak traffic is 30 req/s and every request meets the SLO, you need 3 replicas plus headroom.
* **"What does one million tokens cost us?"** Quote the cost at the operating point: `$0.60 ÷ (3,000 × 3,600) × 1,000,000 ≈ $0.056` per 1M output tokens. The 64-user row is a little cheaper, but its users wait ~2 s for the first word, so it does not count.
* **What the CTO can trust:** you predicted the decode ceiling and the KV pool **before** you measured, the client ran on the GPU machine, every run had a warm-up and `--ignore-eos`, and `env.txt` records the GPU, driver, vLLM version, flags, date and price.

Part 1 is done. You can measure, you can do the memory arithmetic, and you can predict speed from the hardware. In [Lesson 5](vllm.md), Part 2 starts: you open the serving engine and change its scheduler to move the knee.

---

## 🛠️ Build it: repo, table and blog post

### Repo layout

```
inference-bench/
├── README.md               # what this is, one headline table, how to reproduce in 5 commands
├── env/
│   └── setup.sh            # venv + pip install vllm pandas matplotlib openai
├── tools/
│   ├── stream_metrics.py   # from Latency & Cost Metrics
│   ├── kv_calc.py          # from KV Cache Math
│   ├── roofline.py         # from GPU Basics
│   └── matmul_roofline.py  # from GPU Basics
├── bench/
│   ├── sweep.sh
│   ├── collect.py
│   └── plot.py
├── results/
│   ├── 2026-12-28-l4-qwen2.5-1.5b/
│   │   ├── env.txt
│   │   ├── raw/*.json
│   │   ├── summary.csv
│   │   ├── charts.png
│   │   └── gpu.csv
│   └── mac-m4pro-ollama.csv
├── docs/
│   ├── metrics.md          # your glossary
│   ├── kv-cache.md
│   └── hardware.md
└── blog/
    └── first-benchmark.md
```

### Results table template

Put this table in the README and in the blog post. One row per shape at each concurrency (12 rows), or one row per shape at its operating point (3 rows) for the headline.

| GPU | $/h | Model | Shape (in/out) | Concurrency | TTFT p50 / p99 (ms) | TPOT p50 / p99 (ms) | Per-user tok/s | System out tok/s | Req/s | Goodput req/s (TTFT ≤ 500, TPOT ≤ 50) | $ / 1M out tokens |
|---|---|---|---|---|---|---|---|---|---|---|---|
| L4 | 0.60 | Qwen2.5-1.5B-Instruct BF16 | chat 512/256 | 1 | | | | | | | |
| L4 | 0.60 | Qwen2.5-1.5B-Instruct BF16 | chat 512/256 | 4 | | | | | | | |
| L4 | 0.60 | Qwen2.5-1.5B-Instruct BF16 | chat 512/256 | 16 | | | | | | | |
| L4 | 0.60 | Qwen2.5-1.5B-Instruct BF16 | chat 512/256 | 64 | | | | | | | |
| L4 | 0.60 | Qwen2.5-1.5B-Instruct BF16 | rag 4096/256 | … | | | | | | | |
| L4 | 0.60 | Qwen2.5-1.5B-Instruct BF16 | longout 256/1024 | … | | | | | | | |

Below the table, add three sentences: the operating point for each shape, the $ per 1M output tokens there, and one comparison with an API price (for example "vs $X per 1M output tokens for API model Y, at different quality").

### Blog post outline

1. **Title with the number.** "Serving Qwen2.5-1.5B on a $0.60/h L4: 64 users, X ms p99 TTFT, $Y per 1M tokens".
2. **The question** (2-3 sentences). How many users and at what cost can one cheap GPU serve, for three real workload shapes?
3. **Setup.** GPU, price, driver, vLLM version, model, flags. Link to `env.txt` and the repo.
4. **Predictions before measuring.** Decode ceiling from bandwidth ([GPU Basics](gpu-basics.md)), KV pool from the formula ([KV Cache Math](kv-cache.md)). Readers trust measurements more when you predicted them first.
5. **Method.** `vllm bench serve`, random dataset, fixed lengths, `--ignore-eos`, closed-loop concurrency sweep, warm-up, seeds.
6. **Results.** The four-panel chart and the table.
7. **Reading the curves.** Where the knee is for each shape and why (compute, KV cache or scheduler). Measured vs predicted.
8. **Cost.** $ per 1M output tokens vs concurrency; the price at the SLO; comparison with an API price, with the quality caveat.
9. **What I would change.** Next experiments: prefix caching on/off, FP8 KV cache, a 7B model, SGLang ([Lesson 6](sglang-and-local.md)).
10. **Reproduce it.** Five commands from the README.

Every claim in the post has a chart or a table row behind it. That is the rule of this tutorial.

### Done when you have

The Part 1 project is complete when you have:

1. The `inference-bench` repo with the layout above, pushed to GitHub.
2. One full sweep on a rented GPU: `env.txt`, 12 JSON files, `summary.csv`, `charts.png`, `gpu.csv`.
3. One Mac sweep (llama.cpp or Ollama) as a comparison CSV.
4. The results table in the README, with the operating point and $ per 1M output tokens for each shape.
5. The blog post, following the outline, with every claim backed by the table or a chart.
6. One extra chart: `usd_per_1M_out` (y-axis, log scale) vs concurrency (x-axis) for the three shapes. It is the chart that people share.

---

## ✅ Check yourself

1. Why does the lab run the benchmark client on the GPU machine and not on your Mac?
<details><summary>Answer</summary>

To keep the network (tens of ms, with jitter) and your laptop's CPU out of the measurement. Otherwise TTFT and ITL include internet latency, and high-concurrency throughput can be limited by the client, not the server.

</details>

2. What does `--ignore-eos` do, and when should you not use it?
<details><summary>Answer</summary>

It forces every request to generate exactly the requested number of output tokens, so throughput and latency are comparable across runs and engines. Do not use it when you want realistic output lengths (for example, a test with real prompts to estimate real costs); then report the actual output length distribution.

</details>

3. In a sweep, system output throughput goes 300 → 1,100 → 3,000 → 3,400 tokens/s for concurrency 1 → 4 → 16 → 64, while TTFT p99 goes 60 → 70 → 150 → 1,900 ms. Where is the knee, and what concurrency would you run at with an SLO of TTFT p99 ≤ 500 ms?
<details><summary>Answer</summary>

The knee is between 16 and 64: throughput grows only ~13% while TTFT p99 grows ~13×. Run at about 16 (or test 24-32 to find the exact limit), the highest concurrency that meets the SLO.

</details>

4. Your `rag` shape has a much higher TTFT than `chat` at concurrency 1. Is this a problem with the server?
<details><summary>Answer</summary>

No. `rag` has 4,096 prompt tokens vs 512, so prefill does ~8× more work. TTFT at concurrency 1 is mostly prefill time. Compare it with the estimate 2 × parameters × prompt tokens ÷ (effective FLOP/s).

</details>

5. Why can prefix caching make a benchmark result wrong, and how does this lab avoid it?
<details><summary>Answer</summary>

If prompts repeat or share a prefix, the server reuses the KV cache and skips prefill, so TTFT and throughput look better than for real unique traffic. The lab uses the random dataset (random token ids, so almost no shared prefixes). To measure the cold case for real prompts, start vLLM with `--no-enable-prefix-caching`.

</details>

6. How do you compute $ per 1M output tokens from the CSV, and at which row should you quote it?
<details><summary>Answer</summary>

$ per hour ÷ (output tokens/s × 3,600) × 1,000,000. Quote it at the operating point (the highest-goodput row that meets the SLO), not at the highest concurrency.

</details>

7. What is the difference between `--max-concurrency` and `--request-rate` in `vllm bench serve`?
<details><summary>Answer</summary>

`--max-concurrency` caps requests in flight: a closed loop, like N users who wait for each answer. `--request-rate` sends requests at a fixed arrival rate (Poisson by default), whatever the server does: an open loop, like real traffic. Above capacity, an open loop builds an unbounded queue.

</details>

8. Your concurrency-64 run shows the same output throughput as concurrency 16, `nvidia-smi` shows ~40% GPU utilisation, and the client machine shows one CPU core at 100%. What is happening?
<details><summary>Answer</summary>

The client is the bottleneck: it cannot send and parse requests fast enough. The server is not saturated. Run the client on a bigger machine or with more processes, and verify by checking that GPU utilisation rises when the client has more capacity.

</details>

---

## 🎯 Interview angle

"Tell me about a benchmark you ran" is a standard question for inference roles. Use this lab as your story.

| They ask | A strong answer shape |
|---|---|
| "How did you benchmark the server?" | Tool (`vllm bench serve`), workload (random dataset, fixed in/out lengths, three shapes), load model (closed-loop concurrency sweep 1-64), warm-up, seeds, client on the same host, environment recorded. |
| "What did you find?" | One number per shape at the operating point, plus the knee and its cause: "chat knee at ~16-32 on the L4, set by the token budget per step; rag knee earlier because of prefill". |
| "How do you know the numbers are right?" | Predicted them first from bandwidth and the KV formula; measured within X%; repeated runs; checked `nvidia-smi` and server metrics for consistency. |
| "What are common mistakes in LLM benchmarks?" | Pick 3-4 from the pitfalls table, especially prefix caching, `ignore_eos`, client bottlenecks and reporting means. |
| "How would you size a deployment for 50 req/s?" | Goodput per replica at the SLO from the sweep, divide, add headroom, then validate with an open-loop `--request-rate` test at 50 req/s. |

A strong signal: you talk about **what you would distrust in your own result** and how you checked it.

---

## 📚 Go deeper

* **vLLM `bench serve` CLI reference:** every flag used here, with defaults. [docs.vllm.ai/en/latest/cli/bench/serve.html](https://docs.vllm.ai/en/latest/cli/bench/serve.html)
* **vLLM quickstart and OpenAI-compatible server docs:** `vllm serve`, the API endpoints, and server flags. [docs.vllm.ai](https://docs.vllm.ai/)
* **vLLM source, `vllm/benchmarks/serve.py`:** read how TTFT, TPOT, ITL and goodput are computed. It is short and clear.
* **llama.cpp `tools/server/README.md`** and **`llama-bench`**: flags for `llama-server` (`-np`, `-c`, `-hf`) and the benchmark tool. [github.com/ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp)
* **NVIDIA GenAI-Perf docs** and the NVIDIA blog post "LLM Inference Benchmarking: Fundamental Concepts": another load generator with the same metric names, useful for a second opinion.
* **SemiAnalysis InferenceMAX** (2025 onward): an open, continuously updated benchmark across GPUs and engines; good to compare your methodology with.
* Next lesson: [Lesson 5: vLLM Deep Dive](vllm.md), where you change the scheduler flags and watch the knee move.
