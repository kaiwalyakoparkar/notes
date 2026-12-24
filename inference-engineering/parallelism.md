# Lesson 13: Multi-GPU & Disaggregation

**Part 4: Running it in production** · about 6 hours (3.5 h reading, 2.5 h labs) · [previous lesson](observability.md) · [next lesson](capstone-router.md)

> **Builds on:** [Lesson 2: KV Cache Math](kv-cache.md) gives the bytes per token. [Lesson 3: GPU Basics & the Roofline](gpu-basics.md) explains HBM bandwidth and why decode is bandwidth-bound. [Lesson 5: vLLM Deep Dive](vllm.md) explains continuous batching and chunked prefill. The intro version is the "L2: when one GPU isn't enough" part of [Inference Engineering](../ai-engineering/inference.md).

---

## The story

A large company wants to buy Kettle Agent for its engineers. Their CTO sends one condition: *"Our engineers do not accept small models. We want a 70B model, Llama-3.1-70B, for 200 engineers at the same time, and it must feel fast."*

You do the first sum on a napkin. Llama-3.1-70B has 70.6 billion parameters. In BF16 (2 bytes per number) that is approx 141 GB of weights. One H100 has 80 GB of HBM (the GPU's own fast memory). **The model does not fit on one GPU.** And the KV cache of 200 engineers needs more memory on top.

![A 70B model for 200 engineers: the book is bigger than the shelf](../assets/boards/inference/inf-parallelism-story.png)

So the model must live on several GPUs, and the GPUs must talk to each other while they work. In this lesson, you learn the ways to split a model, how GPUs talk, and why big teams split prefill and decode into separate pools. At the end, you send the customer a sizing plan: how many GPUs, which layout, what speed and what price.

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| Data parallel (replicas) | Full copies of the model, each serving its own requests | More kitchens, each with the whole recipe book |
| Tensor parallel (TP) | Cut every weight matrix into slices, one slice per GPU | Each chef cooks one part of every dish, then they combine |
| Pipeline parallel (PP) | Give each GPU a block of whole layers, one after another | An assembly line: station 1 does layers 1-40, station 2 does 41-80 |
| Expert parallel (EP) | Put different "experts" of a MoE model on different GPUs | Specialist chefs in different rooms |
| Mixture of Experts (MoE) | A model with many small expert blocks; each token uses only a few | A big team of specialists; each order goes to two of them |
| Context parallel | Split one very long prompt across GPUs | Several clerks read one huge book, one chapter each |
| Collective | An operation that all GPUs in a group do together | A group project step |
| All-reduce | Every GPU adds its numbers, and every GPU gets the same total | Everyone counts a quarter of the votes; all learn the total |
| All-to-all | Every GPU sends a different piece to every other GPU | Everyone hands each letter to the right person |
| NCCL | NVIDIA's library that runs these collectives ("nickel") | The postal service between chefs |
| NVLink / PCIe / InfiniBand | Links between GPUs: inside a server (fast), inside a box (slower), between servers (network) | Hand to hand / a corridor / a delivery van |
| Bubble | Time when a pipeline stage waits with nothing to do | An idle assembly-line station |
| Disaggregation | Prefill runs on one pool of GPUs, decode on another | One kitchen preps, another kitchen serves |
| KV transfer | Moving a request's KV cache from the prefill GPU to the decode GPU | Carrying the guest's notebook to the other kitchen |
| RDMA | Direct copy from GPU memory to GPU memory over the network, without the CPU | A van that drives from shelf to shelf, no stop at the office |

## What you will be able to do

* Explain data, tensor, pipeline, expert and context parallelism, and the communication each one needs.
* Describe the NCCL collectives (all-reduce, all-gather, all-to-all) and run them on your Mac.
* Use real interconnect numbers (NVLink, PCIe, InfiniBand) to choose TP and PP sizes.
* Explain why prefill and decode interfere, what disaggregation costs, and when it is worth its cost.
* Size a Llama-3.1-70B deployment for 200 concurrent users at an SLO, step by step.

---

## Why one GPU is not enough

**Picture it.** A kitchen can be "not enough" in three ways. The recipe book does not fit on the shelf. Or the chef walks too far to the shelf for every page, so each dish is slow. Or the dishes are fine, but there are too many guests. Each problem has a different fix.

**How it works.** There are three different reasons to use more than one GPU. Name the reason first, because each one has a different fix.

| Reason | Real example | Fix |
|---|---|---|
| **The model does not fit** | Llama-3.1-70B in BF16 = 70.6 B parameters x 2 bytes = approx 141 GB. One H100 has 80 GB | Split the model: tensor or pipeline parallel |
| **One GPU is too slow per token** | A 70B model on one GPU (if it fit) reads 141 GB per decode step. At 3.35 TB/s that is 42 ms per token for one user, before any KV cache | Split the model, so each GPU reads only its part: tensor parallel |
| **One GPU serves too few users** | Llama-3.1-8B fits on one H100, but you need 50 requests/s, not 12 | Copy the model: data parallel (replicas) |

Some numbers to keep in mind (weights only, before the KV cache):

```
Llama-3.1-8B    BF16:  8.0 B x 2 bytes  = approx 16 GB    -> fits one 24 GB or 80 GB GPU
Llama-3.1-70B   BF16: 70.6 B x 2 bytes  = approx 141 GB   -> 2+ H100s (4 with room for KV cache)
Llama-3.1-70B   FP8:  70.6 B x 1 byte   = approx 71 GB    -> 1 H100 with almost no KV room; 2 is practical
Llama-3.1-405B  BF16: 405 B x 2 bytes   = approx 810 GB   -> more than one 8 x H100 node (640 GB)
Llama-3.1-405B  FP8:  405 B x 1 byte    = approx 405 GB   -> one 8 x H100 node (Meta released an FP8 version for this)
DeepSeek-V3     FP8:  671 B x 1 byte    = approx 671 GB   -> one 8 x H200 node (8 x 141 GB = 1,128 GB) or 2 H100 nodes
```

In the kitchen: one kitchen has one shelf (HBM). The recipe book for a 70B dish does not fit on one shelf. You must split the recipe book across several kitchens, and then the chefs must talk to each other while they cook.

---

## The five ways to split the work

**Picture it.** You can share the work of a big kitchen in five ways. Open more kitchens with the same book (data parallel). Let every chef cook one slice of every dish, then combine (tensor parallel). Build an assembly line where each station does some of the steps (pipeline parallel). Send each order to a few specialist chefs (expert parallel). Or split one enormous order between several chefs (context parallel).

![Data, tensor, pipeline and expert parallelism](../assets/boards/inference/inf-parallelism-types.png)

### Data parallel: copies of the whole model (replicas)

**How it works.** Each GPU (or group of GPUs) holds a full copy of the model and serves its own requests. The copies never talk to each other during a request. The router in front spreads the requests (see [The Inference Gateway](gateway.md)).

* **Communication:** none during inference.
* **Use it when:** the model fits, and you need more throughput or more failure tolerance.
* **Real example:** almost every Llama-3.1-8B or Qwen2.5-7B deployment. 8 H100s = 8 replicas = 8x the throughput of one.

This is the default. Use model splitting only when data parallel alone is not possible.

### Tensor parallel (TP): split every matrix

Each layer's weight matrices are cut into slices, one slice per GPU. Every GPU computes its part of every layer, for every token. The standard recipe (from Megatron-LM) cuts the first matrix of each block by columns and the second by rows. Then the GPUs need to add their partial results together **twice per layer**: once after attention and once after the feed-forward (MLP) block. That addition is an **all-reduce**.

What TP gives you:

* **Memory:** each GPU holds `1/TP` of the weights. 141 GB / 4 = approx 35 GB per GPU.
* **Speed:** all GPUs read their slices at the same time, so the bandwidths add up. 4 H100s read 141 GB at 4 x 3.35 = 13.4 TB/s, so approx 10.5 ms per decode step instead of 42 ms.
* **Cost:** many small all-reduces. Llama-3.1-70B has 80 layers, so 160 all-reduces per decode step.

The arithmetic of the communication, for a decode step with a batch of 128 users on TP8:

```
data per all-reduce  = batch x hidden size x 2 bytes = 128 x 8,192 x 2   = approx 2.1 MB
ring all-reduce sends 2 x (n-1)/n of the data per GPU = 2 x 7/8 x 2.1 MB = approx 3.7 MB
per decode step      = 160 all-reduces x 3.7 MB                        = approx 587 MB per GPU

time at 450 GB/s (NVLink 4, one direction)  = approx 1.3 ms   (fine)
time at  64 GB/s (PCIe Gen5 x16)            = approx 9.2 ms   (a large part of a 20-30 ms step)
time at  32 GB/s (PCIe Gen4 x16)            = approx 18 ms    (TP is a bad idea here)
```

Each all-reduce also has a fixed start-up delay of microseconds, so 160 of them add up to milliseconds even when the data is small. This is why **TP lives inside one NVLink domain** (one server). Across PCIe or a network, TP costs more than it gives.

Two limits from the model shape:

* The number of attention heads must divide by TP. For KV heads, either the KV head count divides by TP, or TP is a multiple of the KV head count (then each KV head is copied). Llama-3.1-70B has 64 heads and 8 KV heads, so TP 2, 4 and 8 split cleanly.
* Above TP = number of KV heads, each GPU must hold a copy of a KV head instead of a slice. Llama-3.1-70B at TP 16 would duplicate KV heads and waste KV cache memory. Qwen2.5-7B has only 4 KV heads, so TP above 4 duplicates.

```bash
# vLLM: one 70B replica over 4 GPUs in one server
vllm serve meta-llama/Llama-3.1-70B-Instruct --tensor-parallel-size 4 --max-model-len 8192
```

### Pipeline parallel (PP): split the layers

Each GPU (or group) holds a block of whole layers. With PP = 2 on an 80-layer model, GPU group 1 holds layers 1-40 and group 2 holds layers 41-80. A token passes through group 1, then its activation is sent to group 2.

* **Communication:** one small send per stage boundary per step: batch x hidden x 2 bytes = approx 2 MB for a batch of 128. That is fine even over InfiniBand between servers.
* **Memory:** each group holds `1/PP` of the layers.
* **Cost: bubbles.** While group 2 works on batch A, group 1 has nothing to do, unless another batch is ready. Engines keep several batches in flight to fill the pipeline. With continuous batching and enough users, the bubbles mostly fill. With few users, half the GPUs wait.
* **Latency:** PP does not make one token faster. Each token still goes through all 80 layers, one stage after the other, plus the transfer time. It only makes a model fit, and keeps throughput up when there are enough requests.

```bash
# vLLM: 405B in BF16 over 2 servers of 8 H100s: TP inside each server, PP across them.
# Node 1:  ray start --head
# Node 2:  ray start --address=<node-1-ip>:6379
vllm serve meta-llama/Llama-3.1-405B-Instruct \
  --tensor-parallel-size 8 --pipeline-parallel-size 2 --distributed-executor-backend ray
```

> 🙋 **Question:** *"If TP makes tokens faster and PP does not, why use PP at all?"*
>
> Because TP needs NVLink-class bandwidth, and NVLink ends at the edge of the server (except in rack-scale systems such as the GB200 NVL72). When a model needs more GPUs than one server has, the link between servers is InfiniBand or Ethernet, approx 10x slower than NVLink. PP sends only one small activation per stage boundary, so it tolerates the slow link. The usual answer: TP inside the server, PP across servers.

### Expert parallel (EP): split the experts of a MoE model

A Mixture-of-Experts (MoE) model replaces the feed-forward block of each layer with many smaller "experts". A small router network picks a few experts for each token. Only those experts run.

| Model | Total parameters | Active per token | Experts per layer | Chosen per token |
|---|---|---|---|---|
| Mixtral 8x7B | 46.7 B | approx 12.9 B | 8 | 2 |
| DeepSeek-V3 / R1 | 671 B | approx 37 B | 256 routed + 1 shared | 8 routed |
| Qwen3-235B-A22B | 235 B | approx 22 B | 128 | 8 |

This is good for compute and hard for memory. DeepSeek-V3 does the maths of a 37B model per token, but all 671B parameters must be in HBM somewhere, because the next token may pick any expert.

Expert parallel puts different experts on different GPUs. Each MoE layer then needs two **all-to-all** exchanges: send each token to the GPUs that hold its chosen experts (dispatch), then bring the results back (combine). **In real products.** Problems that appear in production:

* **Hot experts.** If many tokens pick the same expert, its GPU becomes the slowest member, and every other GPU waits. DeepSeek's serving system replicates hot experts (they call it redundant experts) to balance load.
* **All-to-all is hard on networks.** Every GPU talks to every other GPU, with small, uneven messages. DeepSeek released DeepEP, a library of all-to-all kernels for this.
* **Very wide deployments.** DeepSeek's published inference overview (2025) describes prefill on 4 nodes with EP32, and decode on 18 nodes with EP144. Large EP gives each GPU only a few experts, so each GPU has lots of HBM left for KV cache and big decode batches.

```bash
# vLLM: a MoE model on 4 GPUs: attention runs data parallel, the experts are spread over the 4 GPUs
vllm serve Qwen/Qwen3-30B-A3B --data-parallel-size 4 --enable-expert-parallel
```

### Context (sequence) parallel: split one very long prompt

Some products accept prompts of 1 million tokens or more (Gemini, Llama 4 Scout, long-document agents). Two problems appear:

* **KV cache:** a model with Llama-3.1-8B's KV shape (131,072 bytes per token) at 1M tokens needs approx 131 GB of KV cache for one request. (Llama-3.1-8B itself stops at 128k tokens; Llama 4 Scout is a real model that accepts 1M+.) That is more than one H100.
* **Prefill compute:** attention over N tokens grows with N squared. A 1M-token prefill on one GPU takes minutes.

Context parallel cuts the sequence into blocks, one per GPU. Each GPU computes attention for its block of queries, while blocks of keys and values pass around a ring of GPUs (ring attention). Meta published how they use it for million-token Llama inference. Engines are still adding it: vLLM, for example, has a decode context parallel option for some model types. Expect this area to change fast. Check the docs of your engine version.

> 🙋 **Question:** *"Can I combine these?"*
>
> Yes, and big deployments always do. A common shape: TP 8 inside each server, PP 2 across two servers, and 4 such groups as data-parallel replicas = 64 GPUs. For MoE: data parallel for attention, expert parallel for the experts, inside one large group. The rule of thumb: put the method with the most communication on the fastest link.

---

## Communication: NCCL collectives, as a group project

The GPUs talk through **NCCL** (NVIDIA Collective Communications Library, pronounced "nickel"). PyTorch, vLLM, SGLang and TensorRT-LLM all call it. It provides **collectives**: operations that all GPUs in a group do together.

**Picture it.** Think of 4 students who write a group report.

| Collective | Group project version | Where inference uses it |
|---|---|---|
| **all-reduce** | Each student counted survey answers for one quarter of the forms. Everyone needs the total. They add all counts, and every student gets the same total | Tensor parallel: after attention and after the MLP of every layer |
| **all-gather** | Each student wrote one chapter. Everyone needs the full report. Each student gives a copy of their chapter to all others | TP output logits, sequence-parallel pieces, collecting results |
| **reduce-scatter** | Everyone adds their counts, but each student keeps only the total for one chapter | Half of an all-reduce; some TP layouts |
| **all-to-all** | Each student has letters for every other student. Everyone gives each letter to the right student | MoE expert parallel: send tokens to their experts and back |
| **send / recv** | Student 1 passes the draft to student 2 | Pipeline parallel: activations to the next stage |

### How a ring all-reduce works

![All-reduce on a ring: everyone ends with the same total](../assets/boards/inference/inf-parallelism-ring.png)

**How it works.** The standard algorithm puts the GPUs in a ring. Each GPU sends a slice to its neighbour, adds the slice it receives, and passes it on. After `n-1` steps, each GPU holds the total for one slice (that half is a reduce-scatter). After `n-1` more steps, each GPU holds all totals (that half is an all-gather).

```
4 GPUs, data cut into 4 slices: a b c d
step 1..3  reduce-scatter:  each GPU ends with the full sum of ONE slice
step 4..6  all-gather:      each GPU passes its finished slice around the ring
data sent per GPU = 2 x (n-1)/n x size  -> almost 2 x size, for any n
```

The good news: the data per GPU is almost the same for 2 GPUs or 8. The bad news: the number of steps grows with `n`, and each step has a fixed delay. For the small messages of decode, the delay matters more than the bandwidth. NCCL picks other algorithms (trees, NVLink SHARP on NVSwitch systems) when they are faster.

### 🧪 Try it yourself: the collectives on your Mac

**💻 Mac, approx 10 minutes.** PyTorch can run the same collectives on the CPU with the `gloo` backend. Four processes play four GPUs.

```python
# collectives.py: the four collectives, 4 "GPUs" as 4 processes.
# Mac/CPU:  torchrun --nproc-per-node 4 collectives.py          (gloo backend)
# GPU box:  torchrun --nproc-per-node 2 collectives.py --nccl   (NCCL backend, 1 process per GPU)
import sys, torch, torch.distributed as dist

nccl = "--nccl" in sys.argv
dist.init_process_group("nccl" if nccl else "gloo")
rank, world = dist.get_rank(), dist.get_world_size()
dev = torch.device(f"cuda:{rank}") if nccl else torch.device("cpu")
if nccl: torch.cuda.set_device(dev)

def show(name, t):
    out = [torch.zeros_like(t) for _ in range(world)]
    dist.all_gather(out, t)                       # collect every rank's view, to print it once
    if rank == 0:
        print(f"{name:28}", " | ".join(f"rank{i}: {o.tolist()}" for i, o in enumerate(out)))

# all-reduce: every rank has a partial sum; afterwards every rank has the total (tensor parallel)
x = torch.tensor([float(rank + 1)] * 2, device=dev)
show("before all-reduce", x)
dist.all_reduce(x, op=dist.ReduceOp.SUM)
show("after all-reduce (sum)", x)

# all-gather: every rank has one piece; afterwards every rank has all pieces
piece = torch.tensor([float(rank * 10)], device=dev)
pieces = [torch.zeros_like(piece) for _ in range(world)]
dist.all_gather(pieces, piece)
show("after all-gather", torch.cat(pieces))

# all-to-all: rank r sends item j to rank j (MoE: tokens go to the rank that holds their expert)
send = torch.tensor([float(rank * 100 + j) for j in range(world)], device=dev)
recv = torch.zeros_like(send)
show("before all-to-all", send)
dist.all_to_all_single(recv, send)
show("after all-to-all", recv)

dist.destroy_process_group()
```

```bash
pip install torch
torchrun --nproc-per-node 4 collectives.py
```

Expected output (you can ignore warnings about NumPy):

```
before all-reduce            rank0: [1.0, 1.0] | rank1: [2.0, 2.0] | rank2: [3.0, 3.0] | rank3: [4.0, 4.0]
after all-reduce (sum)       rank0: [10.0, 10.0] | rank1: [10.0, 10.0] | rank2: [10.0, 10.0] | rank3: [10.0, 10.0]
after all-gather             rank0: [0.0, 10.0, 20.0, 30.0] | rank1: [0.0, 10.0, 20.0, 30.0] | ...
before all-to-all            rank0: [0.0, 1.0, 2.0, 3.0] | rank1: [100.0, 101.0, 102.0, 103.0] | ...
after all-to-all             rank0: [0.0, 100.0, 200.0, 300.0] | rank1: [1.0, 101.0, 201.0, 301.0] | ...
```

**What to notice:**

* After all-reduce, every rank holds the same total (1+2+3+4 = 10). In TP, this is the moment the partial results of one layer become one result.
* All-to-all is a transpose: rank 0 now holds item 0 from every rank. In MoE, item `j` is "the tokens that picked an expert on rank `j`".
* Every rank must call every collective, in the same order. If one rank skips a call, all others wait forever. That is a real failure mode: a hang, not an error message.

### 🧪 Try it yourself: measure all-reduce bandwidth on real GPUs

**☁️ GPU: a 2-GPU machine.** Compare 2 x H100 SXM (NVLink, approx $5-6/hour for the pair) with 2 x RTX 4090 (PCIe, no NVLink, approx $0.70-1.40/hour). Prices are late 2026 approx, check current.

```python
# allreduce_bw.py -- torchrun --nproc-per-node 2 allreduce_bw.py
import torch, torch.distributed as dist, time
dist.init_process_group("nccl")
rank, n = dist.get_rank(), dist.get_world_size()
torch.cuda.set_device(rank)
for size in [4 * 2**10, 256 * 2**10, 4 * 2**20, 64 * 2**20, 512 * 2**20]:   # bytes
    x = torch.ones(size // 2, dtype=torch.bfloat16, device="cuda")
    for _ in range(5): dist.all_reduce(x)                                     # warm-up
    torch.cuda.synchronize(); t0 = time.perf_counter()
    iters = 20
    for _ in range(iters): dist.all_reduce(x)
    torch.cuda.synchronize(); t = (time.perf_counter() - t0) / iters
    busbw = size / t * 2 * (n - 1) / n / 1e9                                  # NCCL "bus bandwidth"
    if rank == 0:
        print(f"{size/2**20:8.3f} MiB  {t*1e6:9.1f} us  busbw {busbw:7.1f} GB/s")
dist.destroy_process_group()
```

**What to expect (approx):** on small messages (4 KiB), each all-reduce takes tens of microseconds on both machines: that is the fixed delay. On large messages, the NVLink pair reaches a bus bandwidth of a few hundred GB/s. The PCIe pair stays far lower, often in the tens of GB/s or below, because consumer GPUs do not allow direct GPU-to-GPU transfer and the data goes through the CPU's memory.

**What to notice:**

* Multiply your small-message time by 160 (all-reduces per decode step of a 70B model). That is the communication cost of TP per token, before any data moves.
* Compare the large-message bandwidth with the 450 GB/s and 64 GB/s numbers in the table below. The real number is lower than the link speed, always.
* NVIDIA's `nccl-tests` (`all_reduce_perf`) is the standard tool for this measurement. Use it when you check a new cluster.

---

## Interconnects: the numbers that decide the layout

**Picture it.** Chefs who stand side by side pass a pan from hand to hand. Chefs in two rooms of one building use a corridor. Chefs in two buildings send a van. The more often two chefs must pass things, the closer they must stand. The kitchen version at the end of this section says the same with numbers.

![Interconnect bandwidth per GPU](../assets/boards/inference/inf-parallelism-interconnect.png)

**How it works.** Each link has a bandwidth per GPU. The table lists them from the fastest to the slowest.

| Link | Bandwidth per GPU (approx) | Where you find it |
|---|---|---|
| HBM3 on H100 SXM (for comparison) | 3,350 GB/s | Inside one GPU |
| NVLink 5 (B200) | 1,800 GB/s total (900 each way) | HGX B200 servers; GB200 NVL72 puts 72 GPUs in one NVLink domain |
| NVLink 4 (H100 SXM) | 900 GB/s total (450 each way) | HGX/DGX H100: 8 GPUs connected through NVSwitch |
| NVLink 3 (A100 SXM) | 600 GB/s total | HGX A100 |
| PCIe Gen5 x16 | approx 64 GB/s each way | H100 PCIe, H200 NVL, RTX 5090, newer servers |
| PCIe Gen4 x16 | approx 32 GB/s each way | A100 PCIe, L40S, L4, RTX 4090, many cloud servers |
| InfiniBand NDR (400 Gb/s) | approx 50 GB/s per port; DGX H100 has 8 ports = approx 400 GB/s per server | Between servers |
| 100 Gb Ethernet | approx 12.5 GB/s | Cheap clusters, many cloud VMs |

Three facts that surprise people:

* **NVLink 4 is approx 7x faster than PCIe Gen5 in each direction, and the network between servers is approx 9x slower than NVLink per GPU.** These gaps decide where each kind of parallelism goes.
* **Many GPUs have no NVLink at all.** The RTX 4090, L4 and L40S talk only through PCIe. TP on them works, but it pays the PCIe cost on every layer.
* **"8 GPUs" on a cloud page does not say how they connect.** An 8 x H100 SXM server with NVSwitch and 8 x H100 PCIe cards in one box are very different for TP. Ask, or run `nvidia-smi topo -m`: `NV18` between two GPUs means 18 NVLink links; `PIX`, `PHB` or `SYS` means PCIe paths.

In the kitchen: chefs in one kitchen pass a pan from hand to hand (NVLink). Two kitchens in one building use a corridor (PCIe). Two buildings use a delivery van (InfiniBand). Do the hand-to-hand work inside one kitchen.

---

## How to choose TP, PP and the number of replicas

**Picture it.** Use the smallest team that can cook the dish, and keep the team in one room. Only when the dish is too big for one room do you build an assembly line between rooms. Then copy the whole team to serve more guests.

**How it works.** Use this order. Stop at the first step that works.

1. **Does the model fit on one GPU, with room for the KV cache of your target batch?** Then use TP = 1 and add replicas. Llama-3.1-8B on an H100: 16 GB weights, approx 50 GB for KV cache.
2. **If not, use the smallest TP inside one server that fits weights + KV cache.** Use a power of 2 that divides the head counts. Llama-3.1-70B BF16: TP 4 (320 GB). Llama-3.1-70B FP8: TP 2 (160 GB).
3. **If one server is not enough, add PP across servers.** Llama-3.1-405B BF16: TP 8 x PP 2. Or quantize to fit one server: Llama-3.1-405B FP8 at TP 8.
4. **Then add replicas for throughput.** Two TP 4 replicas usually give more total throughput than one TP 8 replica on the same 8 GPUs, because each all-reduce is smaller and the batch per replica is easier to fill. TP 8 gives the lowest latency per token.
5. **Benchmark the top two choices** with your real prompt and output lengths (see [Lab: Your First Benchmark](first-benchmark.md)).

| Model | Weights | Typical layout on H100 80 GB |
|---|---|---|
| Llama-3.1-8B / Qwen2.5-7B | 16 / 15 GB BF16 | TP 1, N replicas |
| Llama-3.1-70B | 141 GB BF16, 71 GB FP8 | TP 4 BF16, or TP 2 FP8; N replicas |
| Llama-3.1-405B | 810 GB BF16, 405 GB FP8 | TP 8 FP8 on one server, or TP 8 x PP 2 BF16 |
| DeepSeek-V3 (671B MoE) | approx 671 GB FP8 | One 8 x H200 server, or 2 x 8 H100 with TP/PP or wide EP |

### 🧪 Try it yourself: TP 2 vs two replicas

**☁️ GPU: 2 x H100 SXM or 2 x A100 80 GB (approx $3-6/hour for the pair, late 2026, check current price).** Use Qwen2.5-7B-Instruct (28 layers, 28 heads, 4 KV heads, so TP 2 is valid).

Run A, one replica with TP 2:

```bash
vllm serve Qwen/Qwen2.5-7B-Instruct --tensor-parallel-size 2 --max-model-len 4096 --port 8000
```

Run B, two replicas with TP 1 (two terminals):

```bash
CUDA_VISIBLE_DEVICES=0 vllm serve Qwen/Qwen2.5-7B-Instruct --max-model-len 4096 --port 8000
CUDA_VISIBLE_DEVICES=1 vllm serve Qwen/Qwen2.5-7B-Instruct --max-model-len 4096 --port 8001
```

Benchmark each at low and high concurrency. For run B, run the high-concurrency command against both ports at the same time with half the concurrency each, and add the throughputs.

```bash
vllm bench serve --model Qwen/Qwen2.5-7B-Instruct --port 8000 \
  --dataset-name random --random-input-len 1024 --random-output-len 256 \
  --num-prompts 64 --max-concurrency 1
vllm bench serve --model Qwen/Qwen2.5-7B-Instruct --port 8000 \
  --dataset-name random --random-input-len 1024 --random-output-len 256 \
  --num-prompts 512 --max-concurrency 64
```

**What to expect (approx):** at concurrency 1, TP 2 gives a lower TPOT than one TP 1 replica, because two GPUs read the weights together. At concurrency 64, the two TP 1 replicas give similar or higher total output tokens/s than one TP 2 replica.

**What to notice:**

* TP buys latency. Replicas buy throughput and failure tolerance. Your SLO decides which one you need.
* On 2 x RTX 4090 (PCIe only), repeat run A. The TP 2 gain at concurrency 1 is smaller or gone. That is the PCIe all-reduce cost from the arithmetic above.
* Write both results into the table in the Build it section near the end of this lesson.

---

## Prefill/decode disaggregation

### Why prefill and decode interfere

**Picture it.** One kitchen serves 64 tables, one small dish at a time, every 7 ms. Then a guest orders a 50-page banquet menu, and the chef stops serving everyone else to read it. All 64 tables wait. If a second kitchen reads the banquet menu and only sends the finished notebook across, the 64 tables never notice.

![One long prompt arrives: what the other 64 users feel](../assets/boards/inference/inf-parallelism-interference.png)

**How it works.** Prefill and decode have opposite shapes (see [GPU Basics & the Roofline](gpu-basics.md)):

* **Prefill** processes thousands of tokens in one pass. It is compute-bound. One 8,000-token prefill on Llama-3.1-70B at TP 4 needs approx 2 x 70.6 B x 8,000 = 1.1 PFLOP, approx 0.57 s at 50% of peak.
* **Decode** processes one token per user per step. It is bandwidth-bound. A step takes 10-30 ms.

With continuous batching, both run in the same batch on the same GPUs. When a long prefill joins the batch, that step takes as long as the prefill. Every user in the decode batch sees their stream stop for that time. Real example: a RAG agent product where most chats are short, but some users paste 50-page documents. Each paste freezes the stream of every other user on that replica for a fraction of a second.

**Chunked prefill** (on by default in recent vLLM) splits a long prefill into chunks (`--max-num-batched-tokens` sets the token budget per step). The freeze becomes several smaller slowdowns. It does not remove the interference: each step with a chunk is still slower than a pure decode step.

**Disaggregation** removes it. A pool of **prefill workers** computes the KV cache of each prompt. The KV cache moves over a fast link to a pool of **decode workers**, which produce the tokens. Decode steps never contain prefill work.

![Prefill/decode disaggregation](../assets/boards/inference/inf-parallelism-disagg.png)

### 🧪 Try it yourself: simulate the interference

**🧮 Python, any laptop.** A model of Llama-3.1-8B on one H100: a decode step for 64 users takes approx 7 ms. A prefill costs approx 0.027 ms per token. One 8,000-token prompt arrives per second.

```python
# interference_sim.py: what one long prefill does to the decode stream of everyone else.
# Model: Llama-3.1-8B on one H100. Pure arithmetic, no GPU needed.
import random

DECODE_STEP_MS = 7.0        # one decode step for a batch of 64 users (approx: 4.8 ms weight read + overhead)
PREFILL_MS_PER_TOKEN = 0.027  # approx 2 x 8e9 FLOPs per token at 60% of 989 TFLOPS
KV_BYTES_PER_TOKEN = 131072   # Llama-3.1-8B: 2 x 32 x 8 x 128 x 2 bytes
LINK_GBPS = 50                # InfiniBand NDR port, approx 50 GB/s
SECONDS = 120
LONG_PROMPT = 8000            # tokens
LONG_RATE = 1.0               # long prompts per second (RAG / agent traffic)

def run(policy, chunk=2048, seed=0):
    random.seed(seed)
    t, itl, ttft, pending = 0.0, [], [], []    # pending: [arrival_ms, tokens_left]
    next_arrival = random.expovariate(LONG_RATE) * 1000
    while t < SECONDS * 1000:
        while next_arrival <= t:
            pending.append([next_arrival, LONG_PROMPT])
            next_arrival += random.expovariate(LONG_RATE) * 1000
        step = DECODE_STEP_MS
        if policy != "disaggregated" and pending:
            job = pending[0]
            n = job[1] if policy == "no_chunking" else min(chunk, job[1])
            step += n * PREFILL_MS_PER_TOKEN
            job[1] -= n
            if job[1] == 0:
                ttft.append(t + step - job[0]); pending.pop(0)
        if policy == "disaggregated":     # a separate prefill GPU does the work, then ships the KV cache
            for job in pending:
                busy = LONG_PROMPT * PREFILL_MS_PER_TOKEN
                transfer = LONG_PROMPT * KV_BYTES_PER_TOKEN / (LINK_GBPS * 1e9) * 1000
                ttft.append(busy + transfer + DECODE_STEP_MS)
            pending.clear()
        itl.append(step); t += step
    itl.sort(); ttft.sort()
    q = lambda xs, p: xs[int(p * (len(xs) - 1))]
    slow = sum(x > 50 for x in itl) / len(itl)
    return q(itl, .5), q(itl, .999), max(itl), slow, q(ttft, .5)

print(f"{'policy':14} {'ITL p50':>8} {'ITL p99.9':>10} {'ITL max':>8} {'steps >50ms':>11} {'long TTFT p50':>14}")
for p in ["no_chunking", "chunked", "disaggregated"]:
    a, b, c, d, e = run(p)
    print(f"{p:14} {a:6.1f}ms {b:8.1f}ms {c:6.1f}ms {d:11.1%} {e:12.0f}ms")
```

Expected output:

```
policy          ITL p50  ITL p99.9  ITL max steps >50ms  long TTFT p50
no_chunking       7.0ms    223.0ms  223.0ms        0.7%          227ms
chunked           7.0ms     62.3ms   62.3ms        2.8%          248ms
disaggregated     7.0ms      7.0ms    7.0ms        0.0%          244ms
```

**What to notice:**

* Without chunking, each long prompt freezes all 64 streams for approx 220 ms. A voice agent with a 300 ms budget cannot accept that.
* Chunked prefill cuts the worst freeze to approx 60 ms, but it spreads the slowdown over 4x more steps (2.8% of steps above 50 ms).
* Disaggregation keeps every decode step at 7 ms. The long prompt's TTFT includes approx 21 ms for the KV transfer (8,000 x 131,072 bytes = approx 1 GB over 50 GB/s). And you pay for a separate prefill GPU.
* Change `LONG_RATE` to 0.05 (one long prompt every 20 s). Interference becomes rare, and disaggregation is harder to justify.

### The KV transfer cost

The KV cache must move from the prefill worker to the decode worker. Its size comes straight from [KV Cache Math](kv-cache.md):

```
Llama-3.1-70B: 2 x 80 layers x 8 KV heads x 128 x 2 bytes = 327,680 bytes per token
  2,000-token prompt  = approx 0.66 GB
  32,000-token prompt = approx 10.5 GB

time for 0.66 GB:  NVLink 450 GB/s = approx 1.5 ms | IB NDR 50 GB/s = approx 13 ms | 100 GbE = approx 52 ms
time for 10.5 GB:  IB NDR 50 GB/s  = approx 210 ms (8 NICs in parallel: approx 26 ms)
```

Model design changes this a lot. DeepSeek-V3 uses Multi-head Latent Attention (MLA). It stores one compressed vector of 512 + 64 values per token per layer: (512 + 64) x 61 layers x 2 bytes = approx 70 KB per token in BF16. That is approx 4.7x less than Llama-3.1-70B. A smaller KV cache makes disaggregation cheaper. This is one reason DeepSeek can run prefill and decode on separate, large node groups.

**In real products.** Production systems move the KV cache with RDMA (direct GPU memory to GPU memory over InfiniBand or RoCE), not through the CPU. Libraries for this: NVIDIA NIXL (used by Dynamo and by vLLM's `NixlConnector`), Mooncake's transfer engine, and LMCache.

### The systems

| System | Year | Main idea | Reported result (from the paper or launch, approx) |
|---|---|---|---|
| **DistServe** (Peking University, UCSD) | OSDI 2024 | Separate prefill and decode GPUs; choose parallelism per phase to maximise goodput | Up to 7.4x more requests, or 12.6x tighter SLO, vs vLLM at the time |
| **Splitwise** (Microsoft) | ISCA 2024 | Run each phase on the hardware that suits it, even different GPU generations | approx 1.4x throughput at 20% lower cost, or 2.35x throughput at the same cost and power |
| **Mooncake** (Moonshot AI, Kimi) | FAST 2025 best paper | KV-cache-centric: disaggregated prefill, decode and a KV cache pool in CPU memory and SSD across the cluster | Up to 525% more throughput in simulated cases; approx 75% more requests on real workloads |
| **NVIDIA Dynamo** | 2025 | Open-source serving layer: disaggregated serving, KV-aware router, NIXL transfer, a planner that resizes pools | Works with vLLM, SGLang and TensorRT-LLM as engines |
| **llm-d** | 2025 | Kubernetes-native: P/D disaggregation is one of its "well-lit paths", with the Inference Gateway scheduler | Built on vLLM |
| **vLLM / SGLang built-in** | 2025-2026 | vLLM: `--kv-transfer-config` with connectors such as `NixlConnector`. SGLang: a prefill and a decode mode | The building blocks the systems above use |

### When disaggregation is worth its cost

| It is worth its cost when... | It is not worth its cost when... |
|---|---|
| Prompts are long (RAG, agents with 10k-100k tokens of context) | Prompts are short (chat with little context) |
| The ITL SLO is strict (voice, real-time agents) | Only throughput matters (batch jobs) |
| Traffic is high and steady, so both pools stay busy | Traffic is low: a dedicated prefill pool sits idle |
| GPUs have RDMA networking (InfiniBand, RoCE) or NVLink | Only standard Ethernet: transfers eat the gain |
| The model has a small KV cache per token (GQA, MLA) | Large KV per token and long prompts: transfer time dominates |

A practical path: start with chunked prefill and prefix caching. Measure ITL p99 under your real mix of prompt lengths. Move to disaggregation when ITL p99 misses the SLO and chunk-size tuning cannot fix it.

> 🙋 **Question:** *"Does disaggregation break prefix caching?"*
>
> It changes where the cache lives. The prefix cache is useful on the prefill workers, because they compute prompts. The router must now pick a prefill worker that holds the prefix, and a decode worker with free KV space. NVIDIA Dynamo's router documentation has a flag for this case (`--no-router-assume-kv-reuse`), because decode workers in a disaggregated setup do not reuse transferred blocks the same way. Mooncake goes further: it keeps a shared KV cache pool, so any worker can load a cached prefix.

### 🧪 Try it yourself: a prefill worker and a decode worker in vLLM

**☁️ GPU: one server with 2 GPUs (2 x L4 or 2 x A100 is enough), approx $1-4/hour, check current price.** This is the same-host example from the vLLM `NixlConnector` docs. First install NIXL as that page says for your vLLM release, and clone the vLLM repository for the proxy script.

```bash
# GPU 0: prefill worker (produces KV caches)
CUDA_VISIBLE_DEVICES=0 UCX_NET_DEVICES=all VLLM_NIXL_SIDE_CHANNEL_PORT=5600 \
vllm serve Qwen/Qwen3-0.6B --port 8100 --enforce-eager \
  --kv-transfer-config '{"kv_connector":"NixlConnector","kv_role":"kv_producer","kv_load_failure_policy":"fail"}'

# GPU 1: decode worker (consumes KV caches)
CUDA_VISIBLE_DEVICES=1 UCX_NET_DEVICES=all VLLM_NIXL_SIDE_CHANNEL_PORT=5601 \
vllm serve Qwen/Qwen3-0.6B --port 8200 --enforce-eager \
  --kv-transfer-config '{"kv_connector":"NixlConnector","kv_role":"kv_consumer","kv_load_failure_policy":"fail"}'

# A toy proxy: sends each request to the prefill worker first, then to the decode worker
python tests/v1/kv_connector/nixl_integration/toy_proxy_server.py --port 8192 \
  --prefiller-hosts localhost --prefiller-ports 8100 \
  --decoder-hosts localhost --decoder-ports 8200
```

Send a chat request to port 8192, as to any OpenAI-compatible server.

**What to expect:** a normal answer. The prefill worker's log shows the prompt. The decode worker's log shows the generation and the received KV blocks.

**What to notice:**

* The client sees one endpoint. The split is invisible, as with any good gateway pattern.
* `--enforce-eager` turns off CUDA graphs. It is in the doc example for simplicity, and it costs speed (see [FlashAttention, CUDA Graphs, torch.compile](kernels.md)). Do not copy it to production.
* With two GPUs in one server, the transfer goes over NVLink or PCIe. Across servers, it needs RDMA (`UCX_TLS` and an InfiniBand or RoCE NIC). Without RDMA, it falls back to TCP through host memory, which is much slower.

---

## How the story ends: sizing Llama-3.1-70B for 200 engineers

Back to the CTO's request. Kettle Agent becomes the company's internal coding assistant on Llama-3.1-70B. 200 engineers use it at the same time at peak. You now have every tool to answer with numbers, step by step.

**Workload (from logs):** average prompt 2,000 tokens, of which 1,500 are a shared system prompt and tool definitions. Average output 500 tokens. A user reads for approx 10 s between requests. **SLO:** TTFT p95 < 2 s, TPOT p95 < 50 ms (20 tokens/s or faster per user). **Hardware:** H100 SXM 80 GB, approx $2.50 per GPU-hour (late 2026, check current price).

### Step 1: memory

```
weights, BF16        = 70.6 B x 2 bytes                          = approx 141 GB
KV cache per token   = 2 x 80 x 8 x 128 x 2 bytes                = 327,680 bytes (approx 0.33 MB)
KV per user (max)    = 2,500 tokens x 0.33 MB                    = approx 0.82 GB
KV for 200 users     = 200 x 0.82 GB                             = approx 164 GB
total                = 141 + 164                                  = approx 305 GB, plus activations
```

One TP 4 group has 4 x 80 x 0.9 = 288 GB usable. That is not enough for all 200 users in BF16. So: either 8 GPUs, or FP8 weights, or both.

### Step 2: decode speed (TPOT)

A decode step reads all the weights once, plus the KV cache of every user in the batch. Ideal step time = bytes read / total bandwidth. Real steps are approx 1.5-2x slower (kernels do not reach peak bandwidth, and TP all-reduces add time).

| Option (8 H100s in total) | KV room per replica | Users per replica | Ideal step | Realistic TPOT |
|---|---|---|---|---|
| 1 replica, TP 8, BF16 | approx 419 GB = 1.28 M tokens (511 users) | 200 | 10.8 ms | approx 16-22 ms |
| 2 replicas, TP 4, BF16 | approx 139 GB = 424 k tokens (169 users) | 100 | 16.0 ms | approx 24-32 ms |
| 2 replicas, TP 4, FP8 weights | approx 209 GB = 639 k tokens (256 users) | 100 | 10.8 ms | approx 16-22 ms |
| 4 replicas, TP 2, FP8 weights + FP8 KV cache | approx 69 GB = 424 k tokens (169 users) | 50 | 13.3 ms | approx 20-27 ms |

The ideal step for "2 replicas, TP 4, BF16": (141.2 GB + 100 users x 2,250 avg tokens x 0.33 MB) / (4 x 3.35 TB/s) = (141.2 + 73.7) / 13.4 = approx 16 ms. All four options meet the 50 ms TPOT SLO on paper.

### Step 3: prefill load and TTFT

```
time per request cycle = 500 tokens x approx 0.019 s TPOT (9.5 s) + 10 s reading = approx 19.5 s
request rate           = 200 users / 19.5 s                        = approx 10.3 requests/s
prefill compute        = 2 x 70.6 B x 2,000 tokens x 10.3/s        = approx 2.9 PFLOP/s
8 H100 at 50% of peak  = 8 x 989 TFLOPS x 0.5                      = approx 4.0 PFLOP/s
```

Without prefix caching, prefill uses approx 73% of all GPU compute. That causes the interference from the last section. With prefix caching, only 500 new tokens per request need prefill: approx 0.72 PFLOP/s, approx 18% of the compute. **Prefix caching is not optional for this workload.** Also route requests of one user to the same replica (session affinity), so the conversation history is cached too.

A single 2,000-token prefill on TP 4 takes approx 0.14 s at 50% of peak. TTFT p95 < 2 s is safe unless requests queue.

### Step 4: choose

Pick **2 replicas, TP 4, FP8 weights** on one 8 x H100 server:

* TPOT approx 16-22 ms: more than 2x inside the SLO.
* 256 users of KV room per replica: one replica can hold all 200 users if the other fails (ideal step approx 16 ms at 200 users). Service degrades but stays inside the SLO.
* TP 4 has smaller all-reduces than TP 8, and two replicas let the router balance load and keep prefix caches warm.
* FP8 needs a quality check before launch. Run your eval set on BF16 and FP8 and compare (see [Quantization](quantization.md)).

If the quality check fails, use 2 replicas, TP 4, BF16, and watch `vllm:kv_cache_usage_perc` closely. Long-context outliers will cause preemptions sooner.

### Step 5: cost

```
8 GPUs x $2.50/h       = $20/h = approx $14,600 per month (always on)
output tokens          = 10.3 requests/s x 500 tokens = approx 5,130 tokens/s = approx 18.5 M tokens/h
cost per 1M output     = $20 / 18.5                   = approx $1.08 (input processing included)
```

Compare this with the per-token price of hosted Llama-3.1-70B APIs at the time you decide. Self-hosting wins at high steady utilisation, or when the data must stay inside the company. At 30% average load, the real cost per token is approx 3x higher (see [Observability for Inference](observability.md)).

### Step 6: prove it

Run the benchmark with the real shape before you sign the GPU contract:

```bash
vllm bench serve --model meta-llama/Llama-3.1-70B-Instruct --port 8000 \
  --dataset-name random --random-input-len 2000 --random-output-len 500 \
  --num-prompts 1000 --max-concurrency 100 \
  --percentile-metrics ttft,tpot,itl --metric-percentiles 50,95,99
```

Run it against one replica at concurrency 100 (normal) and 200 (one replica failed). Write TTFT p95, TPOT p95 and output tokens/s into the table below. A random dataset has no shared prefix, so this is the worst case for prefill. Run the [agent workload](agent-workloads.md) benchmark too, to see the prefix-cache gain.

### The plan you send to the customer

![The plan: one 8 x H100 server, two replicas, TP 4, FP8 weights](../assets/boards/inference/inf-parallelism-sizing.png)

One page, five lines. **Hardware:** one 8 x H100 SXM server. **Layout:** two replicas, each TP 4 inside the NVLink domain, FP8 weights after an eval check against BF16. **Speed:** TPOT approx 16-22 ms against a 50 ms SLO; TTFT safe with prefix caching and session affinity. **Failure:** one replica can carry all 200 engineers. **Price:** approx $20 per hour, approx $1.08 per 1M output tokens at this load. The CTO gets a 70B model that fits, feels fast, and has a number behind every promise.

---

## 🛠️ Build it

Record these numbers in your repo:

| Experiment | TTFT p95 | TPOT p95 | Output tokens/s | GPUs | $/hour |
|---|---|---|---|---|---|
| Qwen2.5-7B, TP 2, concurrency 1 | | | | 2 | |
| Qwen2.5-7B, 2 replicas TP 1, concurrency 1 | | | | 2 | |
| Qwen2.5-7B, TP 2, concurrency 64 | | | | 2 | |
| Qwen2.5-7B, 2 replicas TP 1, concurrency 64 (sum) | | | | 2 | |
| `allreduce_bw.py`: 4 KiB time, 512 MiB bus bandwidth | | | | 2 | |
| `interference_sim.py`: ITL p99.9 for 3 policies | | | | - | - |

Charts to draw: **TPOT p95 vs concurrency** for TP 2 and for 2 replicas (two lines on one chart), and **all-reduce bus bandwidth vs message size** (log x axis). Write one paragraph: "for my SLO, I choose ... because ...".

---

## ✅ Check yourself

1. Llama-3.1-70B in BF16 needs approx 141 GB. Why is TP 2 on two H100s a poor choice, even though 160 GB > 141 GB?
<details><summary>Answer</summary>

Only approx 144 GB is usable at 0.9 memory use, so almost nothing is left for the KV cache. A handful of users with long contexts would fill it, and the engine would preempt constantly. Use TP 4 in BF16, or TP 2 with FP8 weights.
</details>

2. Why do teams put TP inside a server and PP across servers?
<details><summary>Answer</summary>

TP does 2 all-reduces per layer, every step (160 per step for a 70B model). That needs NVLink-class bandwidth and low delay. PP sends one small activation per stage boundary, so it tolerates the approx 9x slower InfiniBand or Ethernet link between servers.
</details>

3. What does a ring all-reduce send per GPU, and why does the number of GPUs still matter?
<details><summary>Answer</summary>

Approx 2 x (n-1)/n x the data size, which is almost 2x the size for any n. But the number of steps is 2 x (n-1), and each step has a fixed start-up delay. For small decode messages, the delay dominates, so more GPUs means more time.
</details>

4. DeepSeek-V3 has 671 B parameters but uses approx 37 B per token. Why can you not serve it with the memory of a 37 B model?
<details><summary>Answer</summary>

Each token can pick any of the 256 routed experts in every layer, so all experts must be in GPU memory. Compute per token is like a 37 B model. Memory is like a 671 B model. Expert parallel spreads the experts over many GPUs, with all-to-all traffic per MoE layer.
</details>

5. Why does a long prefill hurt other users' ITL, and what does chunked prefill change?
<details><summary>Answer</summary>

With continuous batching, the prefill runs in the same step as everyone's decode. The step takes as long as the prefill, so every stream stalls. Chunked prefill splits the prefill over several steps: the worst stall becomes smaller, but more steps are slower. Only disaggregation removes the interference.
</details>

6. A 32,000-token prompt on Llama-3.1-70B: how big is the KV cache to transfer, and how long does it take over one 400 Gb/s InfiniBand port?
<details><summary>Answer</summary>

32,000 x 327,680 bytes = approx 10.5 GB. At approx 50 GB/s, approx 210 ms. With 8 NICs in parallel, approx 26 ms. This is why disaggregation needs RDMA and why small-KV designs (GQA, MLA) help.
</details>

7. Give two situations where disaggregation does not pay off.
<details><summary>Answer</summary>

Short prompts with low traffic (a dedicated prefill pool stays idle), and clusters with only standard Ethernet (KV transfer time eats the gain). Also batch workloads where ITL does not matter.
</details>

8. On the same 8 GPUs, when do you choose one TP 8 replica, and when two TP 4 replicas?
<details><summary>Answer</summary>

TP 8 for the lowest latency per token, or when the model needs that much memory. Two TP 4 replicas for more total throughput, smaller all-reduces, failure tolerance and better load balancing, if the model fits in 4 GPUs with enough KV room.
</details>

---

## 🎯 Interview angle

This is a core topic for inference roles at model labs and GPU clouds. Typical prompts:

* *"How would you serve a 70B (or 400B) model? Walk me through the parallelism choice."*
* *"What is the communication pattern of tensor parallel vs expert parallel?"*
* *"Explain prefill/decode disaggregation. When is it worth it?"*
* *"We have 8 x RTX 4090s. Can we serve a 70B model on them?"*

A strong answer shape:

1. **Start from memory and bandwidth numbers.** "70B BF16 is 141 GB, the KV cache is 0.33 MB per token, so 200 users with 2,500 tokens need 164 GB more."
2. **Map each parallelism to its communication.** "TP: 2 all-reduces per layer, needs NVLink. PP: one send per stage, tolerates the network. EP: 2 all-to-alls per MoE layer, sensitive to hot experts."
3. **Place them on the hardware.** "TP inside the NVLink domain, PP across nodes, replicas on top. TP size at most the KV head count."
4. **Disaggregation with trade-offs.** "It removes prefill/decode interference and lets each pool use its own parallelism, at the cost of KV transfer and a second pool. It is worth its cost for long prompts, strict ITL and RDMA networks."
5. **Close with a measurement.** "Then I benchmark two layouts with the real prompt and output lengths and pick by goodput."
6. **For the 4090 question:** "Possible with 4-bit quantization and TP 4 or PP over PCIe, but there is no NVLink, so TP all-reduces go over PCIe and through host memory. Expect poor latency. Fine for a demo or batch work, poor for an interactive SLO."

---

## 📚 Go deeper

* Shoeybi et al., *Megatron-LM: Training Multi-Billion Parameter Language Models Using Model Parallelism* (2019): the column/row split behind tensor parallel.
* Zhong et al., *DistServe: Disaggregating Prefill and Decoding for Goodput-optimized Large Language Model Serving* (OSDI 2024).
* Patel et al., *Splitwise: Efficient Generative LLM Inference Using Phase Splitting* (ISCA 2024).
* Qin et al., *Mooncake: A KVCache-centric Disaggregated Architecture for LLM Serving* (FAST 2025).
* DeepSeek-AI, *DeepSeek-V3 Technical Report* (2024): MoE with 256 experts, MLA. And the DeepSeek *Inference System Overview* (2025) from their open-source week: EP32 prefill, EP144 decode.
* Liu et al., *Ring Attention with Blockwise Transformers for Near-Infinite Context* (2023), and Meta, *Context Parallelism for Scalable Million-Token Inference* (2024).
* NVIDIA, *NCCL User Guide* (collectives and algorithms) and the `nccl-tests` repository.
* vLLM docs, *Distributed Inference and Serving* and *NixlConnector usage*.
* NVIDIA Dynamo docs: disaggregated serving and the KV router.
* llm-d project docs: the P/D disaggregation well-lit path.
