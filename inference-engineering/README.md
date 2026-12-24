# Inference Engineering ⚡

*A tutorial in 19 lessons. Written in Practical Simplified Technical English (~80% ASD-STE100): short sentences, one term for one idea, active voice.*

## What this tutorial teaches

When you send a message to Claude or Codex, a model on a GPU reads your words and writes an answer, one token at a time. **Inference** is that work: running a trained model to answer requests. **Inference engineering** is making that work **fast, cheap and reliable** for many people at the same time.

Training a model happens once. Inference happens for every request, all day. For a popular model, the inference bill is larger than the training bill. That is why this skill is in demand: few people understand the GPU, the serving engine and the production platform together.

You do not need a GPU, CUDA or maths background. If you use AI chat tools and coding agents, you have enough to start. Each lesson explains every new word in simple words before it uses it.

![19 lessons in 5 parts](../assets/boards/inference/inf-readme-map.png)

## The story and the pictures

Every lesson is part of one story. **You just joined Kettle**, a small AI startup, as its first inference engineer. Kettle runs two products on its own GPUs:

* **Kettle Help**, a customer-support chatbot.
* **Kettle Agent**, a coding agent like Claude Code.

Each lesson starts with a real problem at Kettle: users say it is slow, the GPU bill is too high, Black Friday traffic arrives, a big model does not fit. The lesson teaches what you need, and the story ends when you fix the problem with real numbers.

To help you **see** each idea, the lessons use one picture language: a restaurant kitchen.

![Meet Kettle](../assets/boards/inference/inf-readme-kettle.png)

| In the kitchen | In the GPU | Why the picture helps |
|---|---|---|
| The **chef** | GPU cores | Very fast at maths, but waits when ingredients are late |
| The **pantry shelf** | HBM / VRAM (GPU memory) | Everything the chef uses must fit on it |
| **Walking to the pantry** | Memory bandwidth | Writing each token needs a walk; the walk, not the cooking, sets the speed |
| The **recipe book** | Model weights | One copy serves every guest |
| Each **guest's notebook** | That request's KV cache | Grows with every word; many notebooks fill the shelf |
| The **dinner rush** | A traffic spike | More guests arrive than the kitchen can seat |

## How each lesson works

Every lesson has the same shape, so you always know where you are:

1. **The story:** today's problem at Kettle.
2. **Words you will meet:** each new term in simple words, with a picture to remember it.
3. **The lesson:** for each idea, first a picture, then how it works, then the numbers, then where you see it in real products.
4. **🧪 Try it yourself:** commands and scripts you run, with the output to expect and what to notice.
5. **How the story ends:** the problem fixed with what you learned.
6. **🛠️ Build it**, **✅ Check yourself**, **🎯 Interview angle** and **📚 Go deeper**.

## The lessons

**Part 1: How inference works**

| # | Lesson | After it, you can |
|---|---|---|
| 1 | [Latency & Cost Metrics](metrics.md) | Measure TTFT, TPOT, ITL, throughput, goodput and cost per 1M tokens |
| 2 | [KV Cache Math](kv-cache.md) | Calculate KV cache size for any model, and how many users fit on a GPU |
| 3 | [GPU Basics & the Roofline](gpu-basics.md) | Explain why writing tokens is limited by memory speed, and estimate the tokens/s ceiling |
| 4 | [Lab: Your First Benchmark](first-benchmark.md) | Serve a model with vLLM and publish a reproducible benchmark (Part 1 project) |

**Part 2: Serving engines**

| # | Lesson | After it, you can |
|---|---|---|
| 5 | [vLLM Deep Dive](vllm.md) | Explain PagedAttention, continuous batching and chunked prefill, and tune vLLM |
| 6 | [SGLang, llama.cpp & Local](sglang-and-local.md) | Explain RadixAttention and structured output; run GGUF models on a Mac |
| 7 | [Lab: Agent Workloads & Prefix Caching](agent-workloads.md) | Benchmark vLLM vs SGLang on agent traffic and prove the cache effect (Part 2 project) |

**Part 3: Making it faster**

| # | Lesson | After it, you can |
|---|---|---|
| 8 | [Quantization](quantization.md) | Build a quality vs speed vs memory matrix with no handwaving (Part 3 project) |
| 9 | [Speculative Decoding](speculative-decoding.md) | Calculate the speed-up from the acceptance rate, and know when it hurts |
| 10 | [FlashAttention, CUDA Graphs, torch.compile](kernels.md) | Explain the three main speed-ups below the serving engine |

**Part 4: Running it in production**

| # | Lesson | After it, you can |
|---|---|---|
| 11 | [The Inference Gateway](gateway.md) | Design routing, rate limits, admission control and autoscaling for LLM traffic |
| 12 | [Observability for Inference](observability.md) | Build the dashboards and SLO alerts that an inference team uses |
| 13 | [Multi-GPU & Disaggregation](parallelism.md) | Choose tensor, pipeline and expert parallelism; explain the prefill/decode split |
| 14 | [Capstone: local0 v2 Router](capstone-router.md) | Ship an eval-gated router with local engines, cloud escalation and a cost dashboard (Part 4 project) |

**Part 5: Going deeper**

| # | Lesson | After it, you can |
|---|---|---|
| 15 | [PyTorch, CUDA & Triton Basics](gpu-programming.md) | Profile a decode step and write a Triton kernel |
| 16 | [TensorRT-LLM & Distributed Serving](tensorrt-and-distributed.md) | Compare TensorRT-LLM with vLLM and SGLang; explain multi-node serving |
| 17 | [The Six Papers](papers.md) | Explain the six papers behind modern serving |
| 18 | [Agent Inference Economics](economics.md) | Turn token burn into GPU cost; outline two deep blogs and a talk (Part 5 project) |
| 19 | [Interview Prep](interview-prep.md) | Answer the question bank and do three system-design rounds |

Take the lessons in order. Each one uses words and numbers from the lessons before it.

## Your lab

You run the labs in three places:

| Lab | What runs there | Cost |
|---|---|---|
| 💻 **Your Mac** (Apple silicon) | Ollama, llama.cpp, MLX, Prometheus/Grafana, the router code, all Python scripts | free |
| ☁️ **A rented NVIDIA GPU** (RunPod, Lambda, Vast.ai, Modal) | vLLM, SGLang, TensorRT-LLM, real benchmarks | approx. $0.40–$3 per hour (late 2026, check current price) |
| 🆓 **Google Colab** (free T4 GPU) | Triton kernels, PyTorch profiling, small FlashAttention tests | free |

Rent a GPU only while you benchmark. Write and test the script on your Mac first. Then start the GPU, run the script, copy the results back, and stop the GPU. Working this way, one lab costs approx. $1–$5.

## Build proof, not notes

Each part ends with a project: a repo, a table or a chart that you made. Interviewers trust a number that you measured. They do not trust a sentence that you read. So follow one study rule in every lesson: **read it, run its labs, and write each number down** in a results file the same day. Every claim you later make in a blog or an interview needs a chart behind it.

## Terms used in every lesson

One term means one thing in this tutorial:

| Term | In simple words |
|---|---|
| **Prefill** | The first step. The model reads the whole prompt at once and fills the KV cache. |
| **Decode** | The loop after prefill. The model writes one token per step. |
| **KV cache** | The saved notes about every earlier token, one "notebook" per request. |
| **TTFT** | Time to first token: how long you wait before the answer starts. |
| **ITL** | Inter-token latency: the gap between two words as they stream in. |
| **TPOT** | Time per output token: the average ITL of one request. |
| **Throughput** | How many tokens (or requests) the whole system finishes per second. |
| **Goodput** | How many requests per second finish **and** meet the speed target. |
| **Replica** | One running copy of the model on one or more GPUs. |
| **SLO** | Service level objective: the speed target, for example "95% of users see the first token within 1 s". |

## Where this leads

These lessons aim at four kinds of jobs. [Lesson 19](interview-prep.md) shows what each one asks in interviews.

* **Inference engineer** at a model lab or a GPU cloud: engine internals, kernels, quantization, benchmarks.
* **ML platform engineer:** serving on Kubernetes, autoscaling, routing, observability, cost.
* **Agent infrastructure engineer** at an agent platform: prefix caching, tool-heavy traffic, gateways, token economics.
* **Realtime AI engineer** (voice and video): very tight first-token budgets, streaming, speculative decoding.

If you already know API gateways, you have an advantage. Most inference engineers know the GPU but not the platform around it. [Lesson 11](gateway.md) and [Lesson 14](capstone-router.md) use that advantage on purpose.

## Diagrams

The diagrams come from source files in `assets/boards/inference/src/`. To change one, edit its spec and run `node render.mjs specs/<name>.mjs` in that folder. The [renderer README](../assets/boards/inference/src/README.md) shows the format.
