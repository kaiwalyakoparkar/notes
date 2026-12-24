# Inference Engineering ⚡

> **Back to:** [AI Engineering](../ai-engineering/README.md). Read [Inference Engineering (intro)](../ai-engineering/inference.md) and [Hands-on: Local LLM Lab](../ai-engineering/hands-on-local.md) first. This section starts where they stop.

*Written in Practical Simplified Technical English (~80% ASD-STE100): short sentences, one term for one idea, active voice.*

## What this section is

Inference engineering is the work of making a trained model answer **fast, cheap and reliably** for many users at the same time. Training makes the weights once. Inference runs those weights for every request, all day. For a popular model, the inference bill is larger than the training bill.

The top jobs in this area pay well because few people can do all of it. You must understand the GPU, the serving engine, and the production platform around them. Most people know only one of these three.

**The rule of this section: build proof, not tutorials.** Every stage ends with a deliverable: a repo, a benchmark table or a chart. Interviewers trust a number that you measured. They do not trust a sentence that you read.

![The route](../assets/boards/inference/inf-readme-map.png)

## Who it is for

You use Claude, Codex and coding agents every day. You know what a prompt, a token and a tool call are. You do not know how a GPU works, and you never wrote CUDA. That is the starting point of every page.

Each page explains a topic in this order:

1. **Intuition** with a real product you already use (Claude Code, ChatGPT, Cursor, a voice agent).
2. **Mechanism:** how it works, with hand-drawn boards.
3. **Numbers:** worked arithmetic with real model configs and real GPUs.
4. **Production reality:** what breaks at scale, and what teams do about it.
5. **Try it yourself:** commands and scripts that you run, with the output to expect.
6. **Check yourself** and **Interview angle**.

The kitchen analogy from the earlier notes continues here. The **chef** is the GPU cores. The **pantry** is VRAM (HBM). **Walking to the pantry** is memory bandwidth. Each user's **notebook** is their KV cache. The **dinner rush** is a traffic spike.

## Your lab

You need two places to run things:

| Lab | What runs there | Cost |
|---|---|---|
| 💻 **Your Mac** (Apple silicon) | Ollama, llama.cpp, MLX, Prometheus/Grafana, the router code, all Python scripts | free |
| ☁️ **A rented NVIDIA GPU** (RunPod, Lambda, Vast.ai, Modal) | vLLM, SGLang, TensorRT-LLM, real benchmarks | approx. $0.40–$3 per hour (late 2026, check current price) |
| 🆓 **Google Colab** (free T4) | Triton kernels, PyTorch profiling, small FlashAttention tests | free |

Rent the GPU only for the hours you benchmark. Write the script on your Mac first. Start the GPU, run the script, copy the CSV back, stop the GPU. A full week of labs costs approx. $10–$30 when you work this way.

## Reading order

| # | Page | Week | You can do this after the page |
|---|---|---|---|
| 1 | [Latency & Cost Metrics](metrics.md) | 1 | Measure TTFT, TPOT, ITL, throughput, goodput and cost per 1M tokens |
| 2 | [KV Cache Math](kv-cache.md) | 1 | Calculate KV cache size for any model, and how many users fit on a GPU |
| 3 | [GPU Basics & the Roofline](gpu-basics.md) | 1 | Explain why decode is bandwidth-bound, and estimate the tokens/s ceiling |
| 4 | [Lab: Your First Benchmark](first-benchmark.md) | 2 | Serve a model with vLLM and publish a reproducible benchmark |
| 5 | [vLLM Deep Dive](vllm.md) | 3 | Explain PagedAttention, continuous batching, chunked prefill, and tune vLLM |
| 6 | [SGLang, llama.cpp & Local](sglang-and-local.md) | 3 | Explain RadixAttention and structured generation; run GGUF models locally |
| 7 | [Lab: Agent Workloads & Prefix Caching](agent-workloads.md) | 4 | Benchmark vLLM vs SGLang on an agent workload and prove the cache effect |
| 8 | [Quantization](quantization.md) | 5 | Build a quality vs speed vs memory matrix with no handwaving |
| 9 | [Speculative Decoding](speculative-decoding.md) | 6 | Calculate the speed-up from the acceptance rate, and know when it hurts |
| 10 | [FlashAttention, CUDA Graphs, torch.compile](kernels.md) | 6 | Explain the three main speed-ups below the serving engine |
| 11 | [The Inference Gateway](gateway.md) | 7 | Design routing, rate limits, admission control and autoscaling for LLM traffic |
| 12 | [Observability for Inference](observability.md) | 7 | Build the dashboard and SLO alerts that an inference team uses |
| 13 | [Multi-GPU & Disaggregation](parallelism.md) | 8 | Choose tensor, pipeline and expert parallelism; explain prefill/decode split |
| 14 | [Capstone: local0 v2 Router](capstone-router.md) | 8 | Ship an eval-gated router with local engines, cloud escalation and a cost dashboard |
| 15 | [PyTorch, CUDA & Triton Basics](gpu-programming.md) | Month 3 | Profile a decode step and write a Triton kernel |
| 16 | [TensorRT-LLM & Distributed Serving](tensorrt-and-distributed.md) | Month 3 | Compare TensorRT-LLM with vLLM and SGLang; explain multi-node serving |
| 17 | [The Six Papers](papers.md) | Month 3 | Explain PagedAttention, Orca, FlashAttention, speculative decoding, DistServe, SGLang |
| 18 | [Agent Inference Economics](economics.md) | Month 3 | Turn token burn into GPU cost; outline two deep blogs and a talk proposal |
| 19 | [Interview Prep](interview-prep.md) | Month 3 | Answer the question bank and do three system-design rounds |

## The schedule

| Weeks | Learn (1 h/day) | Build (1 h/day) | Proof at the end |
|---|---|---|---|
| 1–2 | Pages 1–3 | Page 4 lab | Benchmark repo + blog table: TTFT, TPOT, tokens/s, cost per 1M tokens |
| 3–4 | Pages 5–6 | Page 7 lab | vLLM vs SGLang on an agent workload, with prefix cache hit impact |
| 5–6 | Pages 8–10 | Quantization matrix | Quality vs speed vs memory table and chart |
| 7–8 | Pages 11–13 | Page 14 capstone | local0 v2 router: local engines + cloud escalation, eval-gated, cost dashboard |
| Month 3 | Pages 15–17, 19 | Page 18 writing | 2 deep blogs + 1 talk proposal |

**The daily rule.** Do 1 hour of learning and 1 hour of build or benchmark. Write each number down in a results file the same day. Every claim in a blog needs a chart behind it.

**The Europe trip (10–20 January).** If you start on 28 December, the trip falls in Weeks 2–4. Do light reading only: [metrics](metrics.md), [KV cache math](kv-cache.md) and [the papers](papers.md) work well on a phone. Do not rent a GPU on the trip. No guilt: the plan continues when you come back.

## Terms used in every page

One term means one thing in this section. If a page uses a term, it means this:

| Term | Meaning |
|---|---|
| **Prefill** | The first pass. The model reads the whole prompt in parallel and fills the KV cache. |
| **Decode** | The loop after prefill. The model writes one token per pass. |
| **KV cache** | The saved keys and values of every earlier token, one "notebook" per request. |
| **TTFT** | Time to first token: from the request to the first output token. |
| **ITL** | Inter-token latency: the gap between two output tokens of one request. |
| **TPOT** | Time per output token: the mean ITL of one request after the first token. |
| **Throughput** | Tokens (or requests) that the whole system completes per second. |
| **Goodput** | Requests per second that also meet the latency target (the SLO). |
| **Replica** | One running copy of the model on one or more GPUs. |
| **SLO** | Service level objective: the latency target, for example "p95 TTFT below 1 s". |

## Target roles

These notes aim at four kinds of jobs. The [Interview Prep](interview-prep.md) page shows what each one asks.

* **Inference engineer** at a model lab or a GPU cloud: engine internals, kernels, quantization, benchmarks.
* **ML platform engineer:** serving on Kubernetes, autoscaling, routing, observability, cost.
* **Agent infrastructure engineer** at an agent platform: prefix caching, tool-heavy traffic, gateways, token economics.
* **Realtime AI engineer** (voice and video): very tight TTFT budgets, streaming, speculative decoding.

Your background in API gateways is an advantage here. Most inference engineers know the GPU but not the platform around it. The [gateway](gateway.md) and [capstone](capstone-router.md) pages use that advantage on purpose.

## Diagrams

The boards in this section come from source files in `assets/boards/inference/src/`. To change a board, edit its spec and run `node render.mjs specs/<name>.mjs` in that folder. The [renderer README](../assets/boards/inference/src/README.md) shows the format.
