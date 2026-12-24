# Lesson 16: TensorRT-LLM & Distributed Serving

**Part 5: Going deeper** · about 6-8 hours (4 h reading, 2-4 h labs on a rented multi-GPU box) · [previous lesson](gpu-programming.md) · [next lesson](papers.md)

> **Back to:** [vLLM Deep Dive](vllm.md) and [SGLang, llama.cpp & Local](sglang-and-local.md) cover the two open engines. [Multi-GPU & Disaggregation](parallelism.md) explains tensor, pipeline and expert parallelism as ideas. [PyTorch, CUDA & Triton Basics](gpu-programming.md) shows what a kernel and a trace are. This lesson covers NVIDIA's own stack and what it takes to run a model across many GPUs and many nodes in production.

## The story

Kettle signs its biggest customer so far: a bank. The bank wants Kettle Help, but with three hard rules. It must run in the bank's own data centre. It must run only on the bank's NVIDIA cluster, with a "supported NVIDIA stack". And the bank's risk team picked Llama-3.1-405B in BF16, because that is the model they tested.

The CTO asks you three questions. First: which engine do we use, TensorRT-LLM, vLLM or SGLang? Second: the model is approx 810 GB of weights, and one H100 node holds 640 GB, so how do 16 GPUs on 2 nodes work as one model? Third: what happens when one of those GPUs dies at 3 a.m. during month-end processing?

Remember the gateway from [Lesson 11](gateway.md) and the parallelism ideas from [Lesson 13](parallelism.md). This lesson turns those ideas into a real deployment: NVIDIA's engine and servers, the cables between GPUs, the library that moves data over them, and the Kubernetes object that keeps a 2-node replica alive.

![The bank deal](../assets/boards/inference/inf-tensorrt-and-distributed-story.png)

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| TensorRT-LLM (TRT-LLM) | NVIDIA's own engine for serving LLMs on NVIDIA GPUs | a kitchen built by the oven maker |
| Engine (TensorRT engine) | in old TRT-LLM, a compiled file made for one GPU type and fixed limits | a meal pre-cooked for one exact table size |
| In-flight batching | TRT-LLM's name for continuous batching: new requests join between steps | guests sit down at any free seat, any time |
| Triton Inference Server | an NVIDIA server that hosts many kinds of models in one process | one restaurant with many menus |
| NVIDIA Dynamo | NVIDIA's framework that runs many LLM engine workers as one cluster | the head office that runs many kitchens |
| Replica | one full copy of the model that can answer requests | one complete kitchen team |
| Node | one server machine, usually with 8 GPUs | one building with 8 stoves |
| NVLink / NVSwitch | very fast direct cables between GPUs inside one node | a hatch between two stoves in the same kitchen |
| InfiniBand / RoCE | fast network cables between nodes | a delivery van between two buildings |
| NCCL | NVIDIA's library that moves and adds data across GPUs | the runner who carries dishes between stoves |
| All-reduce | every GPU sends its part, and every GPU ends with the sum | every cook adds their spice, everyone gets the final mix |
| LeaderWorkerSet (LWS) | a Kubernetes object that starts and restarts a group of pods as one unit | a banquet team that always works together |
| TP / PP (tensor / pipeline parallelism) | TP splits each layer across GPUs; PP gives each GPU group a different set of layers | TP: cooks share one dish; PP: an assembly line of stations |
| DCGM | NVIDIA's tool that watches GPU health (errors, heat, link faults) | a smoke alarm on each stove |
| Cold start | time from "new machine" to "first answer" | the time to open a new kitchen in the morning |
| Blast radius | how much capacity you lose when one part fails | how many tables go hungry when one stove breaks |

## What you will be able to do

- Explain what TensorRT-LLM is in late 2026 (PyTorch-based, `trtllm-serve`), what changed since the "build an engine" days, and run it next to vLLM on the same benchmark.
- Explain the difference between Triton Inference Server and NVIDIA Dynamo, and say when each one fits.
- Choose between TensorRT-LLM, vLLM and SGLang for a given team, model and hardware, with honest reasons.
- Draw the interconnect hierarchy (HBM, NVLink/NVSwitch, InfiniBand/RoCE, PCIe) with numbers, and use it to decide where tensor parallelism stops.
- Deploy a multi-node replica on Kubernetes with LeaderWorkerSet, estimate cold-start time, and design for GPU failures.

---

## Section 1: TensorRT-LLM

### What it is

**Picture it.** vLLM and SGLang are kitchens built by chefs. TensorRT-LLM is a kitchen built by the company that makes the ovens. It often knows the newest oven's tricks first. But it only works with that company's ovens.

**How it works.** **TensorRT-LLM** (TRT-LLM) is NVIDIA's open-source library (Apache 2.0) for LLM inference on NVIDIA GPUs. It contains NVIDIA's most tuned kernels for attention, GEMMs (large matrix multiplications), MoE (mixture-of-experts layers, Lesson 13) and quantized maths. NVIDIA uses it for its own published benchmark results (for example MLPerf Inference, the industry speed contest) and inside its packaged containers (NIM).

Real example: when NVIDIA launches a new GPU (Hopper in 2022, Blackwell in 2024-2025), the first record-setting LLM numbers usually come from TensorRT-LLM. The kernels for new hardware features (FP8 on Hopper, NVFP4 on Blackwell) often land there first, then appear in vLLM and SGLang (sometimes by direct reuse of NVIDIA kernel libraries).

### Then: "build an optimized engine"

**Picture it.** The old way was like pre-cooking a meal for one exact table: 8 guests, 4 courses, one oven type. It was very fast to serve. But a 9th guest or a new oven meant cooking the whole meal again.

From 2023 to 2025, using TRT-LLM meant **compiling** (turning the model into one optimised binary file ahead of time):

1. Convert the Hugging Face checkpoint into TRT-LLM's format (`convert_checkpoint.py`), with optional quantization.
2. Run `trtllm-build` to compile a **TensorRT engine**: a binary file optimised for one GPU type, one tensor-parallel size, and fixed maximums (max batch size, max input length, max sequence length).
3. Serve the engine, usually with the TRT-LLM backend of **Triton Inference Server**.

The compile step gave speed: the compiler fused layers, picked the fastest kernel for each shape by measuring them on the real GPU, and removed Python from the hot path. The cost was flexibility. A new GPU type, a longer max context or a different TP size meant a new build. A build of a large model took many minutes. Teams kept a matrix of engines per model, per GPU, per configuration.

### Now: PyTorch backend and `trtllm-serve`

![TensorRT-LLM then and now](../assets/boards/inference/inf-tensorrt-and-distributed-trtllm.png)

TRT-LLM changed direction (check the [release notes](https://nvidia.github.io/TensorRT-LLM/release-notes.html) for your version):

| Release | Change (from the TRT-LLM release notes) |
|---|---|
| 0.x (2023-2025) | TensorRT engine flow (`trtllm-build`) is the default. A PyTorch backend appears as an option. |
| 1.0 (2025) | The PyTorch-based architecture becomes stable and the **default**. The LLM API becomes stable. |
| 1.2 | The TensorRT backend is **removed**. PyTorch is the only execution backend. |
| 1.3 / 1.4 (1.4 dated Nov 2026) | More speculative-decoding drafters (EAGLE-3 trees, MTP), disaggregated-serving features, per-conversation KV block reuse, new `trtllm-serve` options. |

So in late 2026, TRT-LLM looks much like vLLM from the outside: you point it at a Hugging Face checkpoint and it serves an OpenAI-compatible API. Inside, the model code is PyTorch, and the hot ops call NVIDIA's custom kernels. CUDA graphs and an autotuner give back most of the speed the old compile step gave.

The main pieces you configure:

| Feature | TRT-LLM name | Same idea in vLLM |
|---|---|---|
| continuous batching | **in-flight batching** | continuous batching |
| paged KV cache | paged KV cache (`kv_cache_config`) | PagedAttention |
| prefix caching | **KV cache block reuse** (`enable_block_reuse`) | `--enable-prefix-caching` |
| chunked prefill | chunked context | `--enable-chunked-prefill` |
| quantization | NVIDIA **ModelOpt** checkpoints: FP8, NVFP4 (Blackwell), INT4 AWQ, W4A8, INT8 | `--quantization`, compressed-tensors, FP8 |
| KV cache dtype | `kv_cache_dtype` (FP8, NVFP4 on some GPUs) | `--kv-cache-dtype fp8` |
| speculative decoding | EAGLE-3, MTP (DeepSeek-style), n-gram, draft-target | `--speculative-config` |
| disaggregated serving | built in, with a disaggregated server | prefill/decode via KV connectors |
| memory share for KV | `--kv_cache_free_gpu_memory_fraction` | `--gpu-memory-utilization` |

> 🙋 **Question:** *"If TRT-LLM is now PyTorch too, is it still faster than vLLM?"*
>
> Sometimes, on NVIDIA hardware, for popular models. The difference comes from kernels (NVIDIA writes them for its own GPUs first), from tuning for specific model families, and from new-hardware features (NVFP4 on Blackwell). The gap moves every release, in both directions. vLLM and SGLang reuse many NVIDIA kernel libraries too (for example FlashInfer, CUTLASS and some TRT-LLM kernels). The only honest answer is a benchmark on **your** model, **your** GPU and **your** traffic shape. The lab below does that.

### `trtllm-serve` in practice

The command takes a model name or path and options. Options that do not have a flag go into a YAML file passed with `--config` (the older alias `--extra_llm_api_options` still works):

```bash
trtllm-serve Qwen/Qwen2.5-7B-Instruct \
  --host 0.0.0.0 --port 8000 \
  --tp_size 1 \
  --max_batch_size 64 \
  --max_num_tokens 8192 \
  --kv_cache_free_gpu_memory_fraction 0.90 \
  --config config.yaml
```

```yaml
# config.yaml  (keys map to tensorrt_llm.llmapi.LlmArgs; check the docs for your version)
kv_cache_config:
  enable_block_reuse: true        # prefix caching
  free_gpu_memory_fraction: 0.90  # same as the CLI flag; set it in one place only
enable_iter_perf_stats: true      # per-iteration stats at GET /metrics
```

| Flag | Meaning | vLLM equivalent |
|---|---|---|
| `--tp_size` | tensor-parallel size | `--tensor-parallel-size` |
| `--max_batch_size` | max requests in one iteration | `--max-num-seqs` |
| `--max_num_tokens` | max tokens (prefill + decode) per iteration | `--max-num-batched-tokens` |
| `--kv_cache_free_gpu_memory_fraction` | share of **free** memory (after weights) for KV cache | `--gpu-memory-utilization` (share of **total** memory) |

Note the difference in the last row. vLLM's `--gpu-memory-utilization 0.9` means "use 90% of the whole GPU for everything". TRT-LLM's `0.9` means "after the weights load, give 90% of what is left to the KV cache". The same number gives different KV cache sizes. Read the startup log of each engine and compare the KV cache size in GB or in tokens, not the flag value.

Metrics: `GET /metrics` returns per-iteration JSON stats when `enable_iter_perf_stats` is on. The docs also list a Prometheus-format endpoint at `/prometheus/metrics`. Wire it into the same dashboard as vLLM ([Observability](observability.md)).

The Python **LLM API** gives the same engine without HTTP, for offline batch jobs:

```python
from tensorrt_llm import LLM, SamplingParams

llm = LLM(model="Qwen/Qwen2.5-7B-Instruct")
outs = llm.generate(["Explain the KV cache in two sentences."],
                    SamplingParams(max_tokens=64, temperature=0.0))
print(outs[0].outputs[0].text)
```

### 🧪 Try it yourself: TRT-LLM vs vLLM, same model, same benchmark

☁️ **GPU**: 1× H100 80GB (approx $2-3/h on RunPod / Lambda, late 2026, check current) or 1× L40S 48GB (approx $0.8-1.2/h). Budget approx 1.5 hours. Use the same machine for both engines.

**Step 1.** Start TRT-LLM. Use NVIDIA's release container from NGC (`nvcr.io/nvidia/tensorrt-llm/release`, pick the current tag on the NGC page). On RunPod, set it as the pod image. On a VM:

```bash
docker run --rm -it --gpus all --ipc=host -p 8000:8000 \
  -e HF_TOKEN=$HF_TOKEN nvcr.io/nvidia/tensorrt-llm/release:<tag> \
  trtllm-serve Qwen/Qwen2.5-7B-Instruct --host 0.0.0.0 --port 8000 \
  --max_batch_size 64 --max_num_tokens 8192 --kv_cache_free_gpu_memory_fraction 0.85
```

**Step 2.** From a second shell (with `pip install vllm` for the benchmark client), run the same load you used in [Your First Benchmark](first-benchmark.md):

```bash
vllm bench serve --backend openai --base-url http://localhost:8000 --endpoint /v1/completions \
  --model Qwen/Qwen2.5-7B-Instruct \
  --dataset-name random --random-input-len 1024 --random-output-len 256 \
  --num-prompts 300 --max-concurrency 32 --save-result --result-filename trtllm_c32.json
```

**Step 3.** Stop TRT-LLM. Start vLLM with matching limits and run the identical benchmark:

```bash
vllm serve Qwen/Qwen2.5-7B-Instruct --port 8000 --max-num-seqs 64 \
  --max-num-batched-tokens 8192 --gpu-memory-utilization 0.90 --enable-prefix-caching
# same 'vllm bench serve' command, with --result-filename vllm_c32.json
```

Repeat both at `--max-concurrency 1` and `64`.

Expected result (shape, not exact numbers): at concurrency 1 the two engines give similar TPOT, because both are near the memory roof (approx 15 GB of BF16 weights ÷ 3.35 TB/s ≈ 4.5 ms per token on an H100). At concurrency 32-64 the differences show up in TTFT and total output tokens/s; expect them within approx ±30% of each other, in either direction.

**What to notice:**

- At low concurrency, no engine can beat the roofline. Kernel quality shows at high concurrency, where scheduling and GEMM efficiency matter.
- Compare the KV cache size each engine reports at startup. If one has more KV cache, it can hold more concurrent requests, and its throughput at high concurrency rises for that reason alone.
- Time the cold start too: from `docker run` to first answer. In autoscaling, this number matters as much as tokens/s.
- Write the result as a table with versions and date. Engine results change with every release, so an undated comparison is worthless.

---

## Section 2: Triton Inference Server vs NVIDIA Dynamo

**Picture it.** One restaurant with many menus (Triton Inference Server) is a different business from a head office that runs a chain of identical kitchens (Dynamo). Both come from the same company, and one of them shares a name with a kernel language.

![Five NVIDIA-world names](../assets/boards/inference/inf-tensorrt-and-distributed-names.png)

Two NVIDIA products have confusing names. Fix them in your head first:

- **Triton Inference Server**: a model **server** (2018+). Not the Triton **language** from [gpu-programming.md](gpu-programming.md). Different projects, same name.
- **NVIDIA Dynamo**: a **distributed inference framework** for LLMs, announced at GTC in March 2025, open source. NVIDIA describes Dynamo as the successor to Triton Inference Server for generative AI. Some NVIDIA pages also use the name "Dynamo-Triton" for the enterprise-supported Triton server.

| | Triton Inference Server | NVIDIA Dynamo |
|---|---|---|
| Unit it manages | one server process, many models | a cluster of many engine workers for one or more LLMs |
| Built for | any model type: vision, ASR, embeddings, classic ML, LLMs | LLM serving at data-center scale |
| Engines inside | backends: TensorRT, ONNX Runtime, PyTorch, Python, TRT-LLM, vLLM | vLLM, SGLang or TRT-LLM as the worker engine |
| Batching | dynamic batching per model (requests joined in a short window) | engine's continuous batching, plus cluster-level routing |
| Key features | model repository, ensembles (pipelines of models), HTTP/gRPC (KServe protocol), model versioning | **disaggregated prefill/decode**, **KV-cache-aware router**, **NIXL** (fast KV transfer between GPUs, CPU and storage), KV block manager (offload KV to CPU/SSD), a planner that resizes prefill and decode pools |
| Where it fits | an existing multi-model platform; non-LLM models next to LLMs | large LLM fleets where cache hits and prefill/decode balance drive cost |

Real example: a voice-AI company serves an ASR model, a small LLM and a TTS model. Triton Inference Server with an ensemble keeps all three in one server with one API. A company that serves one large chat model to millions of users cares about prefix-cache hit rate across hundreds of GPUs. That is Dynamo's problem (and llm-d's, see Section 4).

**NIM** (NVIDIA Inference Microservices) is a third name: prebuilt containers per model that pick an engine (TRT-LLM, vLLM or SGLang) and a tuned configuration for the GPU. It is part of NVIDIA AI Enterprise (paid support). For an interview, know that it exists and that it packages the engines above.

---

## Section 3: TRT-LLM vs vLLM vs SGLang, honestly

**Picture it.** Three good kitchens, all with the same basic equipment. You do not pick by the brochure. You cook your own menu in each kitchen for one evening and count the plates.

All three are open source (Apache 2.0), all three serve an OpenAI-compatible API, and all three have continuous batching, paged KV cache, prefix caching, FP8, speculative decoding and multi-GPU support. The differences are in hardware reach, speed of new model support, community and where the team spends its effort.

| Question | TensorRT-LLM | vLLM | SGLang |
|---|---|---|---|
| Hardware | NVIDIA only | NVIDIA, AMD, Google TPU, Intel, AWS Neuron and more (via plugins) | NVIDIA, AMD, others growing |
| Peak speed on newest NVIDIA GPUs | often first to use new features (FP8, NVFP4) | close behind, reuses many NVIDIA kernels | close behind, strong on MoE and large-scale EP |
| New open model on launch day | good for popular families, can lag | usually the broadest day-0 support | fast for popular models |
| Prefix-heavy / agent workloads | block reuse works | automatic prefix caching works well | **RadixAttention** is its core design; strong here |
| Structured output (JSON, grammars) | supported | supported (several backends) | a core strength (fast constrained decoding) |
| Community, issues, contributors | NVIDIA-led | largest open community | large, very active, many lab users |
| Enterprise support | NVIDIA AI Enterprise / NIM | vendors (for example Red Hat), clouds | vendors, clouds |
| Debuggability | PyTorch now, but more NVIDIA-specific internals | Python-first, easy to read | Python-first, easy to read |

Decision rules that hold up in an interview:

1. **Mixed or non-NVIDIA hardware, or you want to avoid lock-in:** vLLM (or SGLang). TRT-LLM is not an option.
2. **NVIDIA-only fleet, one or two big models, every % of cost matters, and the team can benchmark per release:** test TRT-LLM next to the others. It may win on your model.
3. **Agent platform with heavy shared prefixes, tool schemas, JSON output:** start with SGLang and vLLM, measure prefix hit rate ([Agent Workloads](agent-workloads.md)).
4. **You need many different open models, updated often:** vLLM, for breadth.
5. **Whatever you pick, put a gateway in front** ([The Inference Gateway](gateway.md)) so you can switch engines per model without a client change. Many large teams run more than one engine.

Real example: a GPU cloud that sells "serverless inference" for 100+ open models usually standardises on vLLM or SGLang for breadth. The same cloud can run its two highest-volume models on TRT-LLM, because a 15% cost difference on the top models pays for the extra engineering.

---

## Section 4: distributed serving end to end

### When one GPU is not enough

**Picture it.** Some banquets are too big for one kitchen. You must either shrink the menu (a smaller dtype such as FP8) or split one meal across two buildings, with vans in between. Vans are slow, so you only split when you must.

There are two reasons to use more than one GPU for **one replica** (one copy of the model that serves requests):

1. **The model does not fit.** Weights plus a useful KV cache exceed one GPU's memory.
2. **One GPU is too slow for the latency target.** Tensor parallelism splits each layer, so each GPU reads fewer bytes per token and TPOT goes down.

Do the fit arithmetic first. Weights = parameters × bytes per parameter:

| Model | Precision | Weights | Fits on | Notes |
|---|---|---|---|---|
| Llama-3.1-8B | BF16 | ~16 GB | 1× L4 (24 GB, tight), 1× H100 | KV cache gets the rest |
| Llama-3.1-70B | BF16 | ~141 GB | 2× H100 minimum; 4× for a useful KV cache | TP=4 or TP=8 inside one node |
| Llama-3.1-70B | FP8 | ~71 GB | 1× H100 (tight), 2× H100 comfortable | |
| Llama-3.1-405B | BF16 | ~810 GB | 1× H200 node (8 × 141 = 1,128 GB) or 2× H100 nodes (2 × 640 GB) | 2 nodes = multi-node |
| Llama-3.1-405B | FP8 | ~405 GB | 1× H100 node (640 GB) | Meta released an FP8 version for this reason |
| DeepSeek-V3/R1 (671B MoE) | FP8 | ~671 GB+ | 1× H200 node, or multi-node H100 | MoE: expert parallelism across many GPUs |

The rule from [parallelism.md](parallelism.md): **stay inside one node if you can.** The reason is the interconnect.

### The interconnect hierarchy

**Picture it.** Inside one kitchen, cooks pass dishes through a hatch (NVLink): very fast. Between buildings, dishes go by van (InfiniBand): approx 9 times slower per GPU, and every trip has a fixed delay. The pantry next to each stove (HBM) is faster than both.

![How GPUs talk](../assets/boards/inference/inf-tensorrt-and-distributed-fabric.png)

| Link | What it connects | Approx bandwidth per GPU | Approx latency |
|---|---|---|---|
| HBM3 | GPU to its own memory | ~3,350 GB/s (H100 SXM) | lowest |
| **NVLink 4 + NVSwitch** (HGX H100) | any GPU to any GPU in the node | ~900 GB/s total, ~450 GB/s each direction | ~µs |
| **NVLink 5** (GB200 NVL72) | 72 GPUs in one rack-scale domain | ~1.8 TB/s total per GPU | ~µs |
| **InfiniBand NDR** / **RoCE** (400 Gb/s per NIC) | node to node, one NIC per GPU ("rail") | ~50 GB/s each direction | a few µs more than NVLink, plus switch hops |
| PCIe Gen5 x16 | GPU to CPU, GPU to NIC | ~64 GB/s each direction (theoretical) | |
| PCIe Gen4 x16 | same, older boxes, RTX 4090 / L4 / A10 servers | ~32 GB/s each direction | |

Words you need:

- **NVLink** is NVIDIA's GPU-to-GPU link. **NVSwitch** is a switch chip that connects all GPUs in a node with full NVLink bandwidth, so every pair talks at the same speed.
- **InfiniBand** (IB) is a low-latency network used in AI clusters. **RoCE** (RDMA over Converged Ethernet) gives similar features on Ethernet. Both support **RDMA**: one machine writes into another machine's memory without the remote CPU.
- **GPUDirect RDMA** lets the NIC read and write GPU memory directly, with no copy through CPU RAM.
- **Rail-optimised**: GPU 0 of every node connects to switch 0, GPU 1 to switch 1, and so on. Traffic between "the same GPU index" on different nodes takes one switch hop.

Real example: a 2× RTX 4090 box on Vast.ai is cheap (approx $0.6-1.0/h), but consumer cards have no NVLink and often have peer-to-peer disabled. GPU-to-GPU traffic goes through PCIe and the CPU. Tensor parallelism across them works, but it is much slower per byte than on an NVSwitch box. For a hobby lab it is fine. For a TPOT target it is a trap.

### NCCL: the library behind every multi-GPU step

**Picture it.** Tensor parallelism splits every layer across 8 cooks. After each half of a layer, every cook must share their partial result and get the total back. NCCL is the runner who does this, 160 times per decode step for a 70B model.

**How it works.** **NCCL** (NVIDIA Collective Communications Library, said "nickel") implements **collectives**: operations where all GPUs in a group exchange data. Every TP, PP and EP step in vLLM, SGLang and TRT-LLM calls NCCL (or a custom kernel that does the same job for small messages).

| Collective | What it does | Where inference uses it |
|---|---|---|
| all-reduce | every GPU ends with the sum of all GPUs' tensors | tensor parallelism: after attention output and after MLP down projection, every layer |
| all-gather | every GPU ends with all pieces concatenated | TP for the vocabulary (logits), some sequence-parallel schemes |
| reduce-scatter | sum, then each GPU keeps one piece | TP variants |
| all-to-all | each GPU sends a different piece to every other GPU | **expert parallelism** in MoE: send tokens to the GPU that holds their expert |
| send / recv | point to point | **pipeline parallelism** (activations to the next stage), KV transfer in disaggregation |

NCCL picks an algorithm (ring, tree, NVLink SHARP) and a path (NVLink, PCIe, IB) from the topology. You can see what it chose with `NCCL_DEBUG=INFO`.

Do the arithmetic for TP on Llama-3.1-70B (80 layers, hidden size 8,192), decode at batch 64, TP=8:

```text
all-reduces per decode step   = 2 per layer x 80 layers = 160
message size                  = batch x hidden x 2 bytes = 64 x 8192 x 2 = 1 MiB
ring all-reduce traffic       = 2 x (N-1)/N x 1 MiB = 1.75 MiB per GPU

over NVLink (~450 GB/s, ~10 us latency)  : ~14 us each  -> 160 x 14 us = ~2.3 ms per step
over IB     (~50 GB/s,  ~25 us latency)  : ~62 us each  -> 160 x 62 us = ~9.9 ms per step

weight read per GPU per step  = 141 GB / 8 / 3.35 TB/s = ~5.3 ms
```

(The latencies are approx; vLLM and TRT-LLM use custom all-reduce kernels that are faster than plain NCCL for small messages.)

Inside the node, communication adds less than half of the weight-read time. Across nodes, communication takes almost twice the weight-read time, so TPOT gets much worse. This is the arithmetic behind "TP inside the node, PP or EP across nodes". Pipeline parallelism sends activations only once per stage boundary, not twice per layer.

### 🧪 Try it yourself: measure all-reduce bandwidth

☁️ **GPU**: a 2-GPU or 8-GPU box. Compare two kinds if your budget allows: 2× A100/H100 SXM with NVLink (approx $3-6/h total) vs 2× RTX 4090 or 2× L4 over PCIe (approx $0.6-1.5/h total). Late 2026 prices, check current. Approx 30 minutes each.

First, look at the topology:

```bash
nvidia-smi topo -m
```

Expected: on an NVSwitch box, GPU pairs show `NV18` (18 NVLink links, H100) or `NV12` (A100). On a PCIe box they show `PHB`, `PXB` or `SYS` (the path goes through a PCIe bridge or the CPU).

Then run this script (needs only `torch`):

```python
# allreduce_bench.py   run: torchrun --nproc_per_node=2 allreduce_bench.py   (or 8)
import os, torch, torch.distributed as dist

torch.cuda.set_device(int(os.environ["LOCAL_RANK"]))   # set the device first, so NCCL maps to the right GPU
dist.init_process_group("nccl")
rank, world = dist.get_rank(), dist.get_world_size()

for size_mb in [0.0625, 1, 16, 256, 1024]:
    x = torch.zeros(int(size_mb * 2**20 / 2), dtype=torch.bfloat16, device="cuda")
    for _ in range(5):
        dist.all_reduce(x)                         # warm-up
    torch.cuda.synchronize()
    start, end = torch.cuda.Event(enable_timing=True), torch.cuda.Event(enable_timing=True)
    iters = 20
    start.record()
    for _ in range(iters):
        dist.all_reduce(x)
    end.record(); torch.cuda.synchronize()
    ms = start.elapsed_time(end) / iters
    algbw = size_mb * 2**20 / (ms / 1e3) / 1e9     # bytes of the tensor / time
    busbw = algbw * 2 * (world - 1) / world        # what each link really carried (nccl-tests definition)
    if rank == 0:
        print(f"{size_mb:9.4f} MB  {ms*1e3:9.1f} us  algbw {algbw:7.1f} GB/s  busbw {busbw:7.1f} GB/s")

dist.destroy_process_group()
```

Expected output shape (approx):

```text
8 x H100 SXM, NVSwitch               2 x RTX 4090, PCIe, no P2P
   0.0625 MB   ~15-30 us              0.0625 MB   ~30-80 us
   1 MB        ~20-40 us              1 MB        ~100-200 us
   256 MB      busbw ~350-450 GB/s    256 MB      busbw ~10-20 GB/s
```

**What to notice:**

- Small messages are **latency-bound**: the time barely changes from 64 KB to 1 MB. Decode-time all-reduces are small, so link latency matters as much as bandwidth.
- Large messages approach the link bandwidth. The NVSwitch box is approx 20-40 times faster than the PCIe box for big messages.
- Now run `vllm serve Qwen/Qwen2.5-7B-Instruct --tensor-parallel-size 2` on each box and benchmark TPOT at concurrency 1 vs TP=1. On NVLink, TP=2 lowers TPOT. Over PCIe, TP=2 can be **slower** than TP=1 for a model that fits on one GPU.
- For more detail, build NVIDIA's `nccl-tests` (`all_reduce_perf -b 8 -e 4G -f 2 -g 8`). Its `busbw` column uses the same formula as the script.

### Multi-node serving with vLLM

**Picture it.** Two buildings cook one banquet. One building (the leader) talks to the guests. The other (the worker) only cooks and sends its part over.

When a replica spans nodes, every node runs part of the model and one node exposes the API. Current vLLM supports this natively (the LeaderWorkerSet example in the vLLM docs uses these flags), and it also supports Ray as the distributed backend:

```bash
# 405B in BF16 on 2 nodes x 8 H100: TP=8 inside each node, PP=2 across nodes
# node 0 (leader, serves HTTP)
vllm serve meta-llama/Llama-3.1-405B-Instruct --tensor-parallel-size 8 --pipeline-parallel-size 2 \
  --nnodes 2 --node-rank 0 --master-addr 10.0.0.10 --port 8000
# node 1 (worker, no HTTP)
vllm serve meta-llama/Llama-3.1-405B-Instruct --tensor-parallel-size 8 --pipeline-parallel-size 2 \
  --nnodes 2 --node-rank 1 --master-addr 10.0.0.10 --headless
```

Check `vllm serve --help` on your version. Older versions need a Ray cluster first (`ray start --head` on the leader, `ray start --address=<leader>:6379` on workers) and `--distributed-executor-backend ray`.

Operational details that break first in multi-node setups:

- `NCCL_SOCKET_IFNAME` and `GLOO_SOCKET_IFNAME` must name the right network interface, or NCCL picks a slow management NIC.
- `NCCL_IB_HCA` selects the InfiniBand adapters. If NCCL falls back to TCP sockets, the log says `NET/Socket` instead of `NET/IB`, and throughput drops by an order of magnitude.
- All nodes need the same model files, versions and CUDA/NCCL libraries. A mismatch hangs at startup with no clear error.

### Kubernetes with LeaderWorkerSet

**Picture it.** A normal Deployment hires single cooks. A multi-node replica is a banquet team: if one member is sick, the whole team stops and starts again together.

![LeaderWorkerSet](../assets/boards/inference/inf-tensorrt-and-distributed-lws.png)

A normal Kubernetes **Deployment** treats each pod (one running container group on one machine) as an independent replica. A multi-node model replica is a **group** of pods that must start together, know each other's addresses, and die together. **LeaderWorkerSet** (LWS) is a Kubernetes SIG Apps project for exactly this: each replica is one leader pod plus N-1 worker pods.

```yaml
# Abridged from the vLLM docs' LWS example. Check the docs for the full, current manifest.
apiVersion: leaderworkerset.x-k8s.io/v1
kind: LeaderWorkerSet
metadata:
  name: vllm
spec:
  replicas: 2                          # 2 model replicas
  leaderWorkerTemplate:
    size: 2                            # each replica = 1 leader + 1 worker = 2 nodes
    restartPolicy: RecreateGroupOnPodRestart   # one pod fails -> restart the whole group
    leaderTemplate:
      metadata:
        labels: { role: leader }
      spec:
        containers:
          - name: vllm-leader
            image: docker.io/vllm/vllm-openai:latest
            command: ["sh", "-c"]
            args:
              - vllm serve meta-llama/Llama-3.1-405B-Instruct --port 8080
                --tensor-parallel-size 8 --pipeline-parallel-size $(LWS_GROUP_SIZE)
                --nnodes $(LWS_GROUP_SIZE) --node-rank $(LWS_WORKER_INDEX)
                --master-addr $(LWS_LEADER_ADDRESS)
            resources: { limits: { nvidia.com/gpu: "8" } }
            ports: [{ containerPort: 8080 }]
            readinessProbe: { tcpSocket: { port: 8080 }, initialDelaySeconds: 15, periodSeconds: 10 }
            volumeMounts: [{ mountPath: /dev/shm, name: dshm }]
        volumes: [{ name: dshm, emptyDir: { medium: Memory, sizeLimit: 15Gi } }]
    workerTemplate:
      spec:
        containers:
          - name: vllm-worker
            image: docker.io/vllm/vllm-openai:latest
            command: ["sh", "-c"]
            args:
              - vllm serve meta-llama/Llama-3.1-405B-Instruct --headless
                --tensor-parallel-size 8 --pipeline-parallel-size $(LWS_GROUP_SIZE)
                --nnodes $(LWS_GROUP_SIZE) --node-rank $(LWS_WORKER_INDEX)
                --master-addr $(LWS_LEADER_ADDRESS)
            resources: { limits: { nvidia.com/gpu: "8" } }
            volumeMounts: [{ mountPath: /dev/shm, name: dshm }]
        volumes: [{ name: dshm, emptyDir: { medium: Memory, sizeLimit: 15Gi } }]
```

What LWS gives you:

- `LWS_LEADER_ADDRESS`, `LWS_GROUP_SIZE` and `LWS_WORKER_INDEX` environment variables, so each pod knows its role and where the leader is.
- **All-or-nothing restart** with `RecreateGroupOnPodRestart`. A TP/PP group with one dead pod is useless, so restart the group.
- A **Service** that selects only leader pods (label `role: leader`). Your gateway sends traffic only to leaders.
- Rolling updates per group, and scaling by `replicas`.

Real example from your own background: in a Gravitee-style setup, the gateway sees "replica = one leader endpoint". It does not need to know that one endpoint is 16 GPUs on 2 nodes. The Kubernetes **Gateway API Inference Extension** and the **llm-d** project (Kubernetes-native distributed inference with vLLM, started in 2025) add model-aware routing to this layer: an endpoint picker that reads queue length and KV cache state from each replica. That is the same idea as cache-aware routing in [gateway.md](gateway.md), built into Kubernetes.

> 🙋 **Question:** *"Why not run each node as its own replica and skip multi-node?"*
>
> Do that whenever the model fits in one node. 8 independent single-node replicas are simpler, fail independently, and need no cross-node traffic. Multi-node replicas exist only because some models (405B in BF16, very large MoE models with wide expert parallelism) do not fit, or because wide expert parallelism makes MoE decode much cheaper per token (DeepSeek's decode units span 18 nodes for this reason).

### Model loading time and weight streaming

**Picture it.** Opening a new kitchen in the morning: unlock the doors (pull the image), carry in the recipe books from the warehouse (download the weights), put them on the shelves (copy to GPUs), heat the ovens (warm-up). The carrying takes most of the time.

![Cold start of a 70B replica](../assets/boards/inference/inf-tensorrt-and-distributed-coldstart.png)

Cold start is the time from "new pod scheduled" to "first token served". Autoscaling can only react as fast as cold start. For a 70B model, do the arithmetic per step:

| Step | Example | Approx time |
|---|---|---|
| Pull the container image | `vllm/vllm-openai`, ~10+ GB, if not cached on the node | 1-5 min |
| Get the weights | 141 GB (70B BF16) from Hugging Face at ~200 MB/s | ~12 min |
| | from object storage (S3/GCS) at ~1 GB/s | ~2.4 min |
| | from node-local NVMe at ~5 GB/s | ~28 s |
| Copy to GPUs | 17.7 GB per GPU at TP=8, PCIe ~25 GB/s real, in parallel | ~1 s |
| Engine warm-up | profile memory, allocate KV cache, capture CUDA graphs, maybe `torch.compile` | ~30 s to several min |

The download dominates. Mitigations, from simple to advanced:

1. **Cache weights on the node** (a hostPath or a local PV pre-filled by a DaemonSet), so a restart reads from NVMe, not from the internet.
2. **Stream weights from object storage straight to the GPU**, in parallel, while reading. vLLM supports the Run:ai Model Streamer:
   ```bash
   pip install "vllm[runai]"
   vllm serve s3://my-bucket/Llama-3.1-70B-Instruct --load-format runai_streamer --tensor-parallel-size 4
   ```
   Tune it with `--model-loader-extra-config '{"concurrency": 16}'`. Other options in the ecosystem: CoreWeave's tensorizer and fastsafetensors.
3. **Keep the image small and pre-pulled** on GPU nodes (image cache, or a DaemonSet that pulls the image).
4. **Cache compilation artefacts** (`torch.compile` cache directory on a persistent volume) so warm-up does not recompile.
5. **Keep a warm pool**: a few idle replicas ready, because "scale from zero" for a 70B model takes minutes, not seconds. vLLM's sleep mode (offload weights to CPU memory, wake quickly) is another way to keep a replica "warm" at lower GPU cost; check the vLLM docs for its current status.

Real example: a Black Friday support-bot rush builds over 10-15 minutes. If cold start is 12 minutes, the autoscaler always arrives late, and the gateway must shed load or route to a cloud API (your local0 pattern with HTTP 424). With node-local weights and a warm pool, new capacity arrives in under a minute.

### Fault tolerance

**Picture it.** One stove rarely breaks. A city of 1,000 stoves has a broken stove every two days. If 8 stoves cook as one team, one broken stove stops all 8.

GPUs fail often at scale. The best public number comes from Meta's Llama 3 paper: in a 54-day period of pre-training on 16,384 H100 GPUs, there were **419 unexpected interruptions**, and approx 78% were attributed to confirmed or suspected hardware issues (GPUs, HBM, host components, silent data corruption). Training load is harsher than serving load, but use it as an order of magnitude:

```text
rate      ~ 419 / (16,384 GPUs x 54 days) ~ 0.00047 failures per GPU per day
1,000-GPU serving fleet                    ~ 0.5 failures per day  (one every ~2 days)
one TP=8 replica (8 GPUs)                  ~ one failure every ~260 days
```

So a single replica is fairly reliable, but a fleet has a failure every few days. Design rules:

- **The blast radius is the replica.** One bad GPU in a TP group kills the whole group. Smaller replicas (TP=2-4 with FP8 instead of TP=8 with BF16) lose less capacity per failure.
- **Detect it fast.** Run NVIDIA DCGM (and `dcgm-exporter` for Prometheus) to watch Xid errors, ECC errors, thermal throttling and NVLink errors. NCCL timeouts in the logs usually mean one peer is dead or hung.
- **Requests are retryable, the KV cache is not.** An in-flight request on a failed replica is lost, with its KV cache. The gateway retries on another replica, and that replica recomputes the prefill. Make retries safe: idempotent requests, a retry budget, and no retry after tokens have already streamed to the user (or resume carefully).
- **Drain on shutdown.** On `SIGTERM`, stop accepting requests, finish in-flight ones (with a timeout), then exit. Set `terminationGracePeriodSeconds` longer than your longest expected generation.
- **Health checks that mean something.** A TCP check says "the port is open". A good readiness check sends a 1-token generation. Cache the result so the check itself does not load the GPU.

> 🙋 **Question:** *"Can the KV cache survive a replica failure?"*
>
> Only if it was copied somewhere else before the failure. Systems with a KV store in CPU RAM or SSD (Dynamo's KV block manager, LMCache, Mooncake's store) can reload a shared prefix on another replica instead of recomputing it. Per-request KV for the active conversation is usually lost. For long agent sessions, this is a strong reason to keep prompt prefixes stable: after a failure, the next replica gets a prefix-cache hit on everything except the newest turns.

---

## Section 5: how frontier labs serve, a mental model

**Picture it.** You cannot see inside a famous restaurant chain's kitchens. But you can read their menu prices, their published talks and their job adverts, and draw the kitchen they probably have.

Labs do not publish their full serving stacks. Do not invent private details in an interview. Instead, build a mental model from public patterns and public papers, and say clearly which parts are public.

![A mental model of serving at frontier scale](../assets/boards/inference/inf-tensorrt-and-distributed-frontier.png)

The layers, from the user inward:

1. **A global API gateway.** Authentication, per-customer quotas, token-based rate limits, priority tiers, region selection. Public evidence: every provider documents rate limits in tokens per minute, priority tiers and batch APIs. This is your Gravitee home ground.
2. **A cache-aware router.** It sends requests that share a prefix to the replica that already holds that prefix's KV cache, and balances by queue depth and KV usage. Public evidence: prompt-caching discounts. Anthropic prices cache reads at a fraction of the base input price (0.025×-0.1× depending on the model, Dec 2026 docs) and OpenAI discounts cached input automatically. A provider can only offer this if the router keeps hits high.
3. **Many replicas per model, in several regions.** Each replica is a TP group (often one node, sometimes a rack-scale NVLink domain for very large models).
4. **Disaggregated prefill and decode pools** for large models. Public evidence: DeepSeek's inference write-up (Feb 2025) describes separate prefill units (4 nodes, EP32) and decode units (18 nodes, EP144). Kimi's Mooncake paper (FAST 2025) describes a KV-cache-centric disaggregated design. DistServe ([papers.md](papers.md)) is the academic root.
5. **A tiered KV cache.** HBM for active requests, CPU RAM and SSD for recent prefixes. Public evidence: DeepSeek reports that 56.3% of input tokens (342B of 608B in one day) hit an **on-disk** KV cache. Character.AI reports serving approx 20,000 queries per second, with KV cache kept between conversation turns in host memory.
6. **A separate pool for offline / batch work** at lower priority and lower price (public: batch APIs at approx 50% off), to fill GPUs at night.
7. **A planner / autoscaler** that moves capacity between pools and regions from TTFT, ITL and queue metrics.

Public economics, to calibrate your intuition: DeepSeek reported (for one day in Feb 2025) 608B input and 168B output tokens, an average of 226.75 nodes of 8× H800, a daily cost of approx $87,072 at an assumed $2 per GPU-hour, and an average throughput per node of approx 73.7k input tokens/s in prefill or 14.8k output tokens/s in decode. Use these numbers when someone asks "how many GPUs does a big chat service need?". Scale from them, and say they are one company's published numbers.

What you can say in an interview: "From public information, I would expect a global gateway, cache-aware routing, many TP replicas per model, prefill/decode disaggregation for the biggest models, a tiered KV cache, and a batch tier. The details (GPU counts, exact policies) are private, so I would design them from first principles: here is the arithmetic."

---

## How the story ends

You answer the CTO's three questions with numbers.

**Which engine?** The bank is NVIDIA-only, runs one big model, and every % of cost matters. That is decision rule 2: test TRT-LLM next to vLLM on the same box with the same `vllm bench serve` command. You compare the KV cache size each engine logs, not the flag values. Whatever wins, the Kettle gateway stays in front, so you can switch engines later with no client change.

**How do 16 GPUs work as one model?** First the fit arithmetic: 405B in BF16 is approx 810 GB, one H100 node is 640 GB. You offer two options. Option A: the FP8 version (approx 405 GB) on one H100 node, if the bank's quality eval passes. Option B: BF16 on 2 nodes with TP=8 inside each node and PP=2 across nodes. TP stays inside the node because 160 all-reduces per step cost approx 2.3 ms over NVLink but approx 9.9 ms over InfiniBand (numbers for the 70B example). Each 2-node replica is one LeaderWorkerSet group, and the gateway only sees the leader.

**What happens at 3 a.m.?** At the Llama 3 rate (approx 0.00047 failures per GPU per day), one 16-GPU replica loses a GPU approx once every 130 days, and a fleet of 4 such replicas (64 GPUs) approx once a month. When it happens, `RecreateGroupOnPodRestart` restarts the whole group, the gateway retries in-flight requests on another replica, and DCGM alerts the on-call engineer. Each node loads its half of the weights (approx 405 GB). From node-local NVMe at approx 5 GB/s that takes approx 80 s. From Hugging Face at approx 200 MB/s it would take over 30 minutes (the 70B table above gives approx 28 s vs approx 12 min). So you keep the weights on node-local NVMe and keep a warm spare replica. The bank signs.

---

## 🛠️ Build it

Add `engines-compare/` and `distributed/` to your benchmark repo:

```text
engines-compare/
  README.md                 # GPU, driver, engine versions, container tags, date, $/h
  run_trtllm.sh             # exact trtllm-serve command + config.yaml
  run_vllm.sh               # exact vllm serve command
  bench.sh                  # the identical 'vllm bench serve' commands, concurrency 1 / 32 / 64
  results/*.json
  charts/engines_tpot_ttft.png     # grouped bars: TTFT p50/p95 and TPOT p50 per engine per concurrency
  charts/engines_throughput.png    # output tokens/s vs concurrency, one line per engine
distributed/
  topo.txt                  # nvidia-smi topo -m output for each box
  allreduce_bench.py
  results/allreduce_nvlink.csv, allreduce_pcie.csv
  charts/allreduce_busbw.png        # x = message size (log), y = busbw GB/s, one line per box
  coldstart.md              # measured cold start per step (image pull, weights, warm-up)
```

Results table template:

| Engine | Version | Concurrency | TTFT p50 (ms) | TTFT p95 (ms) | TPOT p50 (ms) | Output tok/s | KV cache size (GB / tokens) | Cold start (s) |
|---|---|---|---|---|---|---|---|---|
| TRT-LLM | | 1 | | | | | | |
| vLLM | | 1 | | | | | | |
| TRT-LLM | | 32 | | | | | | |
| vLLM | | 32 | | | | | | |

Write two sentences under each chart: what won, by how much, and why you think so (kernel, KV cache size, scheduling).

---

## ✅ Check yourself

1. What does `--kv_cache_free_gpu_memory_fraction 0.9` mean in TRT-LLM, and why is it not the same as vLLM's `--gpu-memory-utilization 0.9`?
   <details><summary>Answer</summary>

   In TRT-LLM it is the share of the memory that is **free after the weights load** that goes to the KV cache. In vLLM it is the share of the **total** GPU memory that vLLM may use for everything (weights, activations, KV cache). On an 80 GB GPU with 16 GB of weights, TRT-LLM's 0.9 gives approx 0.9 × (80 − 16 − overhead); vLLM's 0.9 gives approx 72 − 16 − overhead. Compare the KV cache size each engine logs at startup.
   </details>

2. Why did TRT-LLM move away from the `trtllm-build` engine flow?
   <details><summary>Answer</summary>

   The compiled engine was tied to one GPU type, one TP size and fixed maximum batch and sequence lengths. Every change meant a rebuild, and builds of big models took many minutes. The PyTorch backend keeps NVIDIA's fast kernels and uses CUDA graphs and autotuning, so it gets most of the speed with much more flexibility. Release 1.0 made it the default and release 1.2 removed the TensorRT backend.
   </details>

3. Llama-3.1-70B at TP=8, batch 64. How many all-reduces per decode step, and why does TP across two nodes hurt?
   <details><summary>Answer</summary>

   2 per layer × 80 layers = 160, each approx 1 MiB (64 × 8192 × 2 bytes). Over NVLink that is approx 2.3 ms per step, less than the approx 5.3 ms weight-read time. Over a 400 Gb/s network (approx 50 GB/s, higher latency) it is approx 10 ms per step, almost twice the weight-read time. So keep TP inside the NVLink domain and use PP or EP across nodes.
   </details>

4. What problem does LeaderWorkerSet solve that a Deployment does not?
   <details><summary>Answer</summary>

   A multi-node replica is a group of pods that must start together, know the leader's address and their own rank, and restart together. LWS creates leader + worker pods as one unit, injects `LWS_LEADER_ADDRESS`, `LWS_GROUP_SIZE` and `LWS_WORKER_INDEX`, restarts the whole group when one pod fails (`RecreateGroupOnPodRestart`), and lets a Service select only leaders.
   </details>

5. Your 70B replica takes 14 minutes to become ready. Name the likely biggest step and two fixes.
   <details><summary>Answer</summary>

   Downloading 141 GB of weights over the internet (approx 12 minutes at 200 MB/s). Fixes: cache weights on node-local NVMe, stream them from object storage in parallel (`--load-format runai_streamer`), pre-pull the image, and keep a warm pool of replicas.
   </details>

6. When would you choose Triton Inference Server over Dynamo?
   <details><summary>Answer</summary>

   When you serve many model types in one place (ASR, embeddings, vision, classic ML, a small LLM), need ensembles or a KServe-style multi-model server, or already run Triton. Dynamo is for large LLM fleets where disaggregation, KV-aware routing and KV transfer drive cost.
   </details>

7. A fleet of 2,000 GPUs serves with TP=8 replicas. Roughly how often do you lose a replica to a GPU fault, using the Llama 3 rate?
   <details><summary>Answer</summary>

   Approx 0.00047 failures per GPU per day × 2,000 ≈ 0.95 per day, so approx one replica lost per day (250 replicas, each failure takes one replica down). Plan retries, fast detection (DCGM, NCCL timeouts) and spare capacity for it. The rate comes from training load, so treat it as an upper-range estimate.
   </details>

---

## 🎯 Interview angle

What interviewers probe:

- **"Which engine would you pick and why?"** They want trade-offs, not loyalty. Shape: hardware → model breadth → workload shape (prefix-heavy, structured output) → team skills → "and I would benchmark the top two on our traffic, with a gateway in front so we can switch".
- **"Serve a 405B model."** Fit arithmetic first (810 GB BF16 vs 640 GB per H100 node), options (FP8 on one node, BF16 on an H200 node, BF16 on 2 nodes with TP=8 × PP=2), then the interconnect argument for where TP stops, then LWS, then cold start.
- **"What happens when a GPU dies mid-request?"** Blast radius = replica, detection (Xid, NCCL timeout, health checks), retry at the gateway, recompute prefill, prefix cache helps, drain on shutdown.
- **"How do frontier labs serve?"** Use public evidence only: prompt-caching prices, DeepSeek's write-up, Mooncake, DistServe. Say "I don't know their private details; here is how I would build it".
- **NVLink vs InfiniBand numbers.** Know approx 900 GB/s per GPU NVLink 4 (both directions), 400 Gb/s ≈ 50 GB/s per NIC, and why small all-reduces are latency-bound.

A strong answer always contains one calculation. "TP across nodes is bad" is weak. "160 all-reduces per step at approx 60 µs each is approx 10 ms, twice the weight-read time" is strong.

---

## 📚 Go deeper

- TensorRT-LLM documentation and release notes: https://nvidia.github.io/TensorRT-LLM/ (read the `trtllm-serve` page and the release notes for your version)
- TensorRT-LLM on GitHub: https://github.com/NVIDIA/TensorRT-LLM
- NVIDIA Dynamo: https://developer.nvidia.com/dynamo and https://github.com/ai-dynamo/dynamo
- Triton Inference Server: https://github.com/triton-inference-server/server
- vLLM docs: "Parallelism and Scaling", "LeaderWorkerSet" deployment, "Run:ai Model Streamer": https://docs.vllm.ai
- LeaderWorkerSet: https://github.com/kubernetes-sigs/lws
- Gateway API Inference Extension (Kubernetes SIGs) and the llm-d project.
- NCCL docs and nccl-tests: https://github.com/NVIDIA/nccl-tests
- *DeepSeek-V3/R1 Inference System Overview* (DeepSeek, open-infra-index, Feb 2025).
- *Mooncake: Trading More Storage for Less Computation — A KVCache-centric Architecture for Serving LLM Chatbot* (FAST 2025).
- *The Llama 3 Herd of Models* (Meta, 2024), section on infrastructure and reliability.
- *Optimizing AI Inference at Character.AI* (Character.AI blog, 2024).
