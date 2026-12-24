# Lesson 3: GPU Basics & the Roofline

**Part 1: How inference works** · about 3 hours (1.5 h reading, 1.5 h labs) · [previous lesson](kv-cache.md) · [next lesson](first-benchmark.md)

> **Before this lesson:** [Inference Engineering (intro)](../ai-engineering/inference.md) said "decode is slow because of memory, not maths". [KV Cache Math](kv-cache.md) counted the bytes. This lesson explains the hardware that moves those bytes, and gives you one model (the roofline) to predict the speed of any GPU before you rent it.

---

## The story

Remember the full shelf of notebooks in [Lesson 2](kv-cache.md)? Kettle now plans its memory with the KV cache formula. But Kettle Agent users still say the answers type out slowly.

The CTO has a plan: "Rent a GPU with three times the FLOPS (the maths operations per second)." The team moves Kettle Agent's Llama-3.1-8B from an A100 80GB (312 TFLOP/s) to an H100 (989 TFLOP/s). That is 3.2× the compute. Everybody expects the typing to get 3× faster.

You measure TPOT again. Long prompts are now read much faster. But the writing speed per user rises only ~1.6×: the single-user ceiling goes from ~127 to ~209 tokens/s. The rent went up too.

Why? In this lesson, you find out that the chef is fast, but **the walk to the pantry** sets the pace. You also find the trick that makes each walk count: serve many guests per walk. At the end, the CTO asks you to rent a GPU for Kettle's first real benchmark, and you pick it by bandwidth and price, not by FLOPS.

![3× the chefs, only 1.6× the writing speed](../assets/boards/inference/inf-gpu-basics-story.png)

---

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| **FLOP** | One floating point operation: one multiply or one add | One cut with a knife |
| **TFLOP/s** | 10¹² FLOPs per second: how fast the GPU can do maths | How fast the chefs can cut |
| **SM** (streaming multiprocessor) | One of the many identical processors on a GPU chip | One cooking station |
| **Tensor core** | A unit inside an SM that multiplies small matrices (tables of numbers) in one step | A food processor at each station |
| **HBM / VRAM** | The GPU's main memory, next to the chip | The pantry shelf |
| **GDDR** | A cheaper, slower kind of GPU memory used in gaming and small GPUs | A pantry with a narrow door |
| **SRAM** | Very small, very fast memory on the chip itself | The cutting board |
| **Memory bandwidth** | How many bytes per second the memory can deliver to the cores | How fast the cooks walk to the pantry and back |
| **Arithmetic intensity** | FLOPs done for each byte read from memory | How many plates you make per pantry trip |
| **Memory-bound** | The work waits for data, not for maths | The chef waits for the walk |
| **Compute-bound** | The work waits for maths, not for data | The ingredients wait for the chef |
| **Roofline / ridge point** | A chart of both speed limits; the ridge is where they meet | The point where walking and cutting take the same time |
| **Tensor parallelism** | Splitting one model over several GPUs that work on every token together | Eight kitchens cook one dish together |
| **NVLink / PCIe** | Fast GPU-to-GPU links / the normal, slower computer bus | A wide corridor / a narrow road between kitchens |
| **nvidia-smi** | NVIDIA's command that shows the GPU's memory, use and power | The kitchen's status board |

---

## What you will be able to do

* Name the parts of a GPU that matter for inference (SMs, tensor cores, SRAM, L2, HBM) and give their sizes and speeds.
* Calculate arithmetic intensity for decode and prefill, and say if a step is memory-bound or compute-bound.
* Draw the roofline for any GPU from two datasheet numbers, and find its ridge point.
* Predict the tokens/s ceiling of a model on a GPU, and plan GPU memory (weights + KV cache + overhead).
* Pick a GPU from a comparison table for a given model and SLO, and read `nvidia-smi` correctly.

---

## Why this matters

A real decision you will make in [Lesson 4](first-benchmark.md): *"Should I rent an L4 at ~$0.60/h or an H100 at ~$2.50/h for my benchmark?"* The H100 has ~8× the compute of the L4. For decode it is ~11× faster, because it has ~11× the memory bandwidth. For your small model at low concurrency, the L4 may be the better deal.

You cannot answer this from "the H100 is the best GPU". You need two numbers from each datasheet (peak FLOP/s and memory bandwidth) and one idea (arithmetic intensity). With those, you can predict decode speed within a factor of ~1.5-2 before you spend money. Interviewers at GPU clouds ask exactly this.

**Picture it: the kitchen** (continued from the intro). The GPU cores are a team of very fast chefs. The weights sit on the pantry shelf (HBM, the GPU's main memory). For every token, the chefs must carry **every ingredient** (every weight) from the pantry to the cutting board. The chefs are fast; the walk is slow. **Memory bandwidth is the speed of that walk.**

---

## GPU anatomy for software people

**Picture it.** A GPU is a huge kitchen with 132 cooking stations. Each station has normal cooks and a few food processors that chop a whole tray in one push. Next to every station is a tiny cutting board. Far away is the big pantry shelf. Even further, across the street, is a warehouse.

![Inside an H100](../assets/boards/inference/inf-gpu-basics-memory.png)

### The chefs: SMs, CUDA cores, tensor cores

**How it works.** A GPU is a chip with many identical processors called **SMs** (streaming multiprocessors). An H100 SXM has 132 SMs. An A100 has 108. An L4 has 58. Each SM runs many threads at the same time and has two kinds of maths units:

* **CUDA cores:** general units that do one floating point multiply-add per clock each. An H100 SM has 128 FP32 CUDA cores. All together: ~67 TFLOP/s in FP32.
* **Tensor cores:** units that multiply small **matrices** in one operation. An H100 SM has 4 (fourth generation). All together: ~989 TFLOP/s in BF16, ~1,979 TFLOP/s in FP8 (dense, no sparsity).

Tensor cores give ~15× more FLOP/s than CUDA cores. LLM inference is almost all matrix multiplication (weights × activations), so **tensor cores do nearly all the useful work**. This is also why number formats matter: the H100's tensor cores run FP8 at twice the BF16 rate, and the A100 has no FP8 tensor cores at all. (FP8 is an 8-bit number format: 1 byte per value instead of 2 for BF16.)

> 🙋 **Question:** *"What is a FLOP, and what does TFLOP/s mean?"*
>
> A **FLOP** is one floating point operation: one multiply or one add. Multiplying a 4,096-long vector by a 4,096 × 4,096 matrix takes 4,096 × 4,096 multiplies and the same number of adds: ~33.6 million FLOPs. **TFLOP/s** is 10¹² FLOPs per second. An H100 could do that matrix-vector product ~29 million times per second, **if** the matrix were already next to the cores. It is not, and that fact is the subject of this lesson.

> 🙋 **Question:** *"Datasheets show two numbers, for example 989 and 1,979 TFLOPS for BF16. Which one is real?"*
>
> The bigger one assumes **2:4 structured sparsity** (half of the weights forced to zero in a fixed pattern). LLM serving almost never uses it. Use the **dense** number. In this lesson, every TFLOP/s value is dense. When a vendor slide looks too good, check for "with sparsity" in the footnote.

### The memory hierarchy: from the chef's hands to the warehouse

Each level is bigger and slower than the one before. Numbers for an H100 SXM (approx):

| Level | Kitchen | Size | Speed | What lives there during inference |
|---|---|---|---|---|
| **Registers** | the chef's hands | 256 KB per SM (~33 MB in total) | 1 clock | the numbers being multiplied right now |
| **Shared memory / L1 (SRAM)** | the cutting board at each station | up to 228 KB per SM (~30 MB in total) | tens of TB/s for all SMs together | tiles of weights and of the KV cache that a kernel works on |
| **L2 cache** | one shared counter | 50 MB | several TB/s | recently used data, shared by all SMs |
| **HBM (VRAM)** | the pantry shelf | 80 GB | 3.35 TB/s | the weights, the KV cache, activations |
| **CPU RAM** | a warehouse across the street | hundreds of GB | ~64 GB/s per direction (PCIe Gen5 x16) | model files during loading; offloaded KV cache |

A published reference point: the FlashAttention paper (2022) gives A100 numbers of ~19 TB/s for on-chip SRAM (~20 MB in total) vs ~1.5 TB/s for HBM (40 GB). **SRAM is roughly 10× faster than HBM and ~2,000× smaller.**

Three consequences you will meet in later lessons:

1. **The weights do not fit on chip.** 16 GB of weights cannot sit in ~80 MB of SRAM, registers and L2. Every decode step must stream them from HBM.
2. **Good kernels keep data on chip.** FlashAttention is fast because it computes attention in tiles that stay in SRAM, instead of writing a big intermediate matrix to HBM and reading it back. See [FlashAttention, CUDA Graphs, torch.compile](kernels.md).
3. **Some companies put the weights in SRAM.** Groq and Cerebras build chips with a lot of on-chip SRAM (Cerebras' wafer-scale chip has tens of GB) and spread a model over it. That is how they reach very high per-user tokens/s: they remove the slow walk to the pantry.

> 🙋 **Question:** *"Is VRAM the same as HBM?"*
>
> VRAM is the general word for "the GPU's own memory". **HBM** (high-bandwidth memory) is one technology for it: memory chips stacked next to the GPU die on the same package, with a very wide bus. Data-centre GPUs (A100, H100, H200, B200, MI300X) use HBM. Cheaper GPUs (T4, L4, A10G, RTX 4090) use **GDDR** memory: cheaper, but ~3-10× less bandwidth. For decode, that difference is the difference in speed.

---

## FLOPS vs memory bandwidth

**Picture it.** To cook one plate, the chef needs time to cut and time to fetch the ingredients. If the pantry is far away, a faster chef does not help. If the ingredients are already on the board, a faster walk does not help. The slower of the two sets the time.

**How it works.** Every GPU has two speed limits:

* **Peak compute:** how many FLOPs per second the tensor cores can do. H100: ~989 TFLOP/s (BF16).
* **Memory bandwidth:** how many bytes per second HBM can deliver. H100: ~3.35 TB/s.

Any piece of work needs some FLOPs and some bytes. The time it takes is set by **whichever limit you hit first**:

```
time ≈ max( FLOPs ÷ peak FLOP/s ,  bytes ÷ bandwidth )
```

**The numbers.** Worked example: one decode step of Llama-3.1-8B in BF16, one user, on an H100.

```
FLOPs  ≈ 2 × 8e9 parameters = 1.6e10 FLOPs     →  1.6e10 ÷ 989e12 = 0.016 ms
bytes  ≈ 8e9 × 2 bytes      = 1.6e10 bytes     →  1.6e10 ÷ 3.35e12 = 4.8 ms
time   ≈ max(0.016 ms, 4.8 ms) = 4.8 ms
```

The maths takes 0.016 ms. The walk to the pantry takes 4.8 ms. **The tensor cores are idle ~99.7% of the time.** This is what "decode is memory-bandwidth-bound" means, in numbers.

---

## Arithmetic intensity

**Picture it.** The chef walks to the pantry and carries back one ingredient. With one guest, that ingredient goes into one plate. With 64 guests, the same ingredient goes into 64 plates. The walk is the same. The work per walk is 64× more. That ratio, work per walk, is **arithmetic intensity**.

**How it works.** **Arithmetic intensity** is the number of FLOPs you do for each byte you read from memory:

```
arithmetic intensity = FLOPs ÷ bytes moved     (unit: FLOP/byte)
```

It is a property of the **work**, not of the GPU. High intensity = you do a lot of maths with each byte = compute-bound. Low intensity = you move a lot of data for little maths = memory-bound.

### Decode: matrix × vector

Take one weight matrix of a layer: `d × d` with `d = 4,096`, stored in BF16 (2 bytes per weight). In decode with one user, you multiply it by **one** vector (the newest token).

```
FLOPs = 2 × d × d                 = 2 × 4,096 × 4,096 ≈ 33.6 million
bytes = d × d × 2 (weights)       ≈ 33.6 million   (+ a tiny input and output vector)
intensity ≈ 33.6M ÷ 33.6M ≈ 1 FLOP/byte
```

Each weight is read (2 bytes) and used for exactly one multiply and one add (2 FLOPs). Then it is thrown away until the next step.

### Big batch or prefill: matrix × matrix

Now multiply the same matrix by `N` token vectors at once: `N` users in a decode batch, or `N` prompt tokens in prefill.

```
FLOPs = 2 × N × d × d
bytes ≈ 2 × d × d (weights, read once) + 2 × 2 × N × d (inputs and outputs)
intensity ≈ N × d ÷ (d + 2N)
```

Each weight is read **once** and used `N` times. Worked numbers with `d = 4,096`:

| Work | N (tokens per step) | Intensity (FLOP/byte) |
|---|---|---|
| Decode, 1 user | 1 | ~1 |
| Decode, 8 users | 8 | ~8 |
| Decode, 64 users | 64 | ~62 |
| Decode, 256 users | 256 | ~228 |
| Prefill, 2,048-token prompt | 2,048 | ~1,024 |
| Prefill, 8,192-token prompt | 8,192 | ~1,638 |

![One trip to the pantry, many plates](../assets/boards/inference/inf-gpu-basics-batching.png)

**Rule of thumb for the weight matmuls: intensity ≈ number of tokens in the step** (until `N` gets close to `d`). Decode with a small batch has intensity ~1-60. Prefill has intensity in the thousands.

> 🙋 **Question:** *"Then a batch of 256 makes decode fully efficient?"*
>
> For the weight matmuls, nearly. But attention in decode reads each user's **own** KV cache, and no other user can share it. For attention, intensity stays ~1 per user no matter how big the batch is. In long-context decode, the KV cache reads can be more bytes than the weights (see [KV Cache Math](kv-cache.md#long-context-why-it-costs-so-much)). So decode stays partly memory-bound even at large batch. This is why FP8 KV cache, GQA and MLA speed up decode, not only save memory.

---

## The roofline model

**Picture it.** Draw one chart for the kitchen. Left to right: how many plates you make per pantry trip. Bottom to top: how much food comes out per second. At first, more plates per trip means more food: the walk is the limit (a slanted line). At some point, the chefs cannot cut faster: the line becomes a flat roof. The corner is the **ridge point**.

![The roofline](../assets/boards/inference/inf-gpu-basics-roofline.png)

**How it works.** The **roofline model** (Williams, Waterman and Patterson, 2009) puts both limits into one picture:

```
attainable FLOP/s = min( peak FLOP/s ,  bandwidth × arithmetic intensity )
```

* On the left, the slanted line: speed = bandwidth × intensity. You are **memory-bound**. More FLOP/s does not help. Faster memory or higher intensity helps.
* On the right, the flat roof: speed = peak compute. You are **compute-bound**. Faster memory does not help.
* The corner is the **ridge point**: the intensity where both limits meet.

```
ridge point = peak FLOP/s ÷ bandwidth
H100 SXM:  989e12 ÷ 3.35e12 ≈ 295 FLOP/byte
A100 80GB: 312e12 ÷ 2.04e12 ≈ 153 FLOP/byte
L4:        121e12 ÷ 0.30e12 ≈ 403 FLOP/byte
```

**Reading the ridge:** on an H100, a step needs ~295 FLOPs per byte to use all its compute. Decode at batch 1 has ~1. So it reaches ~3.4 TFLOP/s, **0.3% of peak**. Decode at batch 64 has ~64 and reaches ~214 TFLOP/s (~22%). Prefill of a 2,048-token prompt has ~1,024 and hits the roof.

Two surprising lessons from the ridge numbers:

1. **Newer GPUs have higher ridges.** Compute has grown faster than bandwidth for years. From A100 to H100, BF16 compute grew ~3.2× and bandwidth ~1.6×, so the ridge doubled (153 → 295). Each new generation needs **bigger batches** to use its compute. Decode at small batch gains only from the bandwidth increase.
2. **The L4 has a higher ridge than the H100.** It has decent compute but little bandwidth (GDDR6). It is a good prefill/batch GPU for its price, and a slow decode GPU per user.

> 🙋 **Question:** *"What does 'batching moves you toward compute-bound' mean in practice?"*
>
> It means each extra user in the batch is almost free, until you reach the ridge. On the H100, going from 1 to 64 users keeps the step at ~4.8 ms for the weights (memory time), but you now get 64 tokens per step instead of 1. That is why vLLM's continuous batching gives 10-50× more throughput than one-at-a-time serving. Past the ridge, each extra user makes the step longer, and per-user speed falls quickly.

### 🧪 Try it yourself: draw the roofline

**🧮 Python** (any machine; `pip install numpy matplotlib`).

```python
# roofline.py: draw the roofline of a few GPUs and place decode and prefill on it
import matplotlib.pyplot as plt
import numpy as np

gpus = {  # name: (peak dense BF16 FLOP/s, memory bandwidth bytes/s)  -- datasheet values, approx
    "H100 SXM": (989e12, 3.35e12),
    "A100 80GB": (312e12, 2.039e12),
    "L4": (121e12, 0.300e12),
}
workloads = {  # name: arithmetic intensity (FLOP per byte) of the weight matmuls, BF16 weights
    "decode, batch 1": 1,
    "decode, batch 64": 64,
    "prefill, 2048 tokens": 1024,
}
ai = np.logspace(-0.5, 4, 200)
fig, ax = plt.subplots(figsize=(9, 6))
for name, (peak, bw) in gpus.items():
    ax.plot(ai, np.minimum(peak, bw * ai) / 1e12, label=f"{name} (ridge {peak / bw:.0f} FLOP/B)")
    print(f"{name:10} ridge point = {peak:.3g} / {bw:.3g} = {peak / bw:6.0f} FLOP/byte")
peak, bw = gpus["H100 SXM"]
for name, x in workloads.items():
    y = min(peak, bw * x) / 1e12
    ax.scatter([x], [y], zorder=3)
    ax.annotate(f"{name}\n{y:.0f} TFLOP/s on H100 ({y / (peak / 1e12):.0%} of peak)", (x, y),
                textcoords="offset points", xytext=(8, -28), fontsize=8)
    print(f"H100 {name:22} intensity {x:5} -> attainable {y:6.1f} TFLOP/s = {y / (peak / 1e12):5.1%} of peak")
ax.set_xscale("log"); ax.set_yscale("log")
ax.set_xlabel("arithmetic intensity (FLOP per byte read from HBM)")
ax.set_ylabel("attainable TFLOP/s")
ax.set_title("Roofline: attainable = min(peak compute, bandwidth x intensity)")
ax.grid(alpha=0.3, which="both"); ax.legend()
fig.tight_layout(); fig.savefig("roofline.png", dpi=130)
print("wrote roofline.png")
```

Expected output:

```
H100 SXM   ridge point = 9.89e+14 / 3.35e+12 =    295 FLOP/byte
A100 80GB  ridge point = 3.12e+14 / 2.04e+12 =    153 FLOP/byte
L4         ridge point = 1.21e+14 / 3e+11 =    403 FLOP/byte
H100 decode, batch 1        intensity     1 -> attainable    3.4 TFLOP/s =  0.3% of peak
H100 decode, batch 64       intensity    64 -> attainable  214.4 TFLOP/s = 21.7% of peak
H100 prefill, 2048 tokens   intensity  1024 -> attainable  989.0 TFLOP/s = 100.0% of peak
wrote roofline.png
```

**What to notice:**

* On the log-log chart, all three GPUs have the same slope on the left. Their height on the left is set only by bandwidth. That part of the chart is where decode lives.
* Add a row for your Mac. An M4 Pro has ~273 GB/s; in the next lab you measure its compute (~7.6 TFLOP/s in FP16 with PyTorch). Its ridge is only ~28 FLOP/byte.

### 🧪 Try it yourself: find the ridge with a real matmul

**💻 Mac** (Apple silicon, PyTorch with MPS) or **☁️ GPU** (any NVIDIA GPU; L4 ~$0.40-0.80/h, late 2026, check current). The same script runs on both.

```bash
pip install torch
```

```python
# matmul_roofline.py: measure FLOP/s and bytes/s of one weight matrix times a batch of tokens
# Decode = few tokens (matrix x vector), prefill = many tokens (matrix x matrix).
# Runs on an NVIDIA GPU (cuda) or an Apple silicon Mac (mps).
import time

import torch

dev = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
dtype = torch.bfloat16 if dev == "cuda" else torch.float16
d = 8192                                   # one 8192 x 8192 weight matrix (like a Llama-70B projection)
W = torch.randn(d, d, device=dev, dtype=dtype)
bpe = W.element_size()                     # bytes per element: 2


def sync():
    torch.cuda.synchronize() if dev == "cuda" else torch.mps.synchronize() if dev == "mps" else None


print(f"device={dev}  weight matrix {d}x{d} = {d * d * bpe / 1e6:.0f} MB")
print(f"{'tokens':>7} {'FLOP/byte':>10} {'time (us)':>10} {'TFLOP/s':>9} {'GB/s':>8}")
for n in [1, 4, 16, 64, 256, 1024, 4096]:
    x = torch.randn(n, d, device=dev, dtype=dtype)
    for _ in range(5):                     # warm-up
        y = x @ W
    sync()
    iters = 50
    t0 = time.perf_counter()
    for _ in range(iters):
        y = x @ W
    sync()
    t = (time.perf_counter() - t0) / iters
    flops = 2 * n * d * d                  # one multiply + one add per weight per token
    bytes_moved = (d * d + 2 * n * d) * bpe  # read W once, read x, write y
    print(f"{n:>7} {flops / bytes_moved:>10.1f} {t * 1e6:>10.1f} {flops / t / 1e12:>9.2f} {bytes_moved / t / 1e9:>8.0f}")
```

Output on an M4 Pro Mac (MPS, FP16):

```
device=mps  weight matrix 8192x8192 = 134 MB
 tokens  FLOP/byte  time (us)   TFLOP/s     GB/s
      1        1.0      578.6      0.23      232
      4        4.0      628.4      0.85      214
     16       15.9      639.7      3.36      211
     64       63.0     1410.1      6.09       97
    256      240.9     4671.6      7.36       31
   1024      819.2    18140.5      7.58        9
   4096     2048.0    71918.9      7.64        4
```

On an H100, expect roughly 40-60 µs and 2.3-3 TB/s at 1 token, and several hundred TFLOP/s at 4,096 tokens. On an L4, expect ~0.5 ms and ~250 GB/s at 1 token.

**What to notice:**

* **1, 4 and 16 tokens take the same time** (~0.6 ms on the Mac). The matrix read dominates, so 16 tokens cost the same as 1. This is batching, measured.
* At 1 token, the GPU moves ~232 GB/s, about 85% of the M4 Pro's 273 GB/s. It is memory-bound, and close to the slanted line.
* From ~64 tokens on, TFLOP/s stops growing (~7.6 on the Mac). That plateau is the roof. The ridge is where the two regimes meet: between 16 and 64 FLOP/byte on this Mac, ~295 on an H100.

---

## Why decode is bandwidth-bound, and the tokens/s ceiling

**Picture it.** To write one token, the chef must carry the whole recipe book from the pantry once. A heavier book means a slower trip. A faster corridor means a faster trip. So the best possible writing speed is simply "corridor speed ÷ book weight". This is the answer to Kettle's mystery: the H100's corridor is only 1.6× faster than the A100's.

**How it works.** Put it together. In one decode step, the GPU must read **all weights once** (shared by the whole batch) plus **each user's KV cache**. For small batches the compute is negligible. So:

```
tokens/s ceiling for one user ≈ memory bandwidth ÷ bytes read per step
bytes read per step ≈ weight bytes + that user's KV cache bytes
```

**The numbers.** Worked ceilings for one user with a short context (weights only):

| GPU (bandwidth) | Llama-3.1-8B BF16 (16 GB) | Llama-3.1-8B 4-bit (~4.9 GB) | Qwen2.5-1.5B BF16 (3.1 GB) |
|---|---|---|---|
| H100 SXM (3,350 GB/s) | ~209 tokens/s | ~684 | ~1,088 |
| A100 80GB (2,039 GB/s) | ~127 | ~416 | ~662 |
| RTX 4090 (1,008 GB/s) | ~63 | ~206 | ~327 |
| L4 (300 GB/s) | ~19 | ~61 | ~97 |
| M4 Max (546 GB/s) | ~34 | ~111 | ~177 |
| M4 Pro (273 GB/s) | ~17 | ~56 | ~89 |

Real engines reach roughly 50-85% of the ceiling at batch 1. The rest goes to kernel launch gaps, attention, small layers and sampling. Small models lose more, because fixed per-step costs are a bigger share.

**In real products: why quantization speeds up decode.** **Quantization** stores each weight in fewer bits (for example 4 instead of 16). A 4-bit model reads ~3.3× fewer bytes per step than BF16, so its ceiling is ~3.3× higher. The maths per token does not change much, but the walk to the pantry is shorter. This is why llama.cpp and Ollama default to 4-bit models on laptops. See [Quantization](quantization.md).

**In real products: why an H200 beats an H100 at the same FLOPS.** The H200 has the same compute (~989 TFLOP/s BF16) as the H100 but 4.8 TB/s instead of 3.35 TB/s and 141 GB instead of 80 GB. For decode, that is ~1.4× more tokens/s per user and ~2× more room for KV cache. NVIDIA marketed it for inference for this reason.

> 🙋 **Question:** *"With batching, what is the ceiling for the whole server?"*
>
> Each step reads the weights once plus every user's KV cache: `step time ≈ (weights + Σ KV cache of all users) ÷ bandwidth`, until you reach the compute roof. Each step makes one token per user. So `system tokens/s ≈ batch ÷ step time`. That is the table in [Latency & Cost Metrics](metrics.md#throughput-three-numbers-that-people-mix-up): Llama-3.1-8B on one H100 with 2k tokens per user gives ~205 tokens/s at batch 1 and ~6,450 at batch 64.

### 🧪 Try it yourself: prove decode is bandwidth-bound on your Mac

**💻 Mac** · 10 minutes · needs Ollama. Run three model sizes and read the `eval rate` (decode speed):

```bash
ollama pull qwen2.5:1.5b && ollama pull llama3.2:3b && ollama pull llama3.2:3b-instruct-q8_0
ollama list        # shows each model's size on disk
for m in qwen2.5:1.5b llama3.2:3b llama3.2:3b-instruct-q8_0; do
  echo "== $m"; ollama run $m --verbose "Write two sentences about bicycles." 2>&1 | grep "^eval rate"
done
```

Results on an M4 Pro (273 GB/s), measured for this lesson:

| Model | Size on disk | Decode tokens/s | Ceiling 273 ÷ size | Share of ceiling | Effective GB/s (size × tokens/s) |
|---|---|---|---|---|---|
| qwen2.5:1.5b (4-bit) | 0.99 GB | 168 | ~277 | 61% | ~166 |
| llama3.2:3b (4-bit) | 2.0 GB | 102 | ~137 | 75% | ~204 |
| llama3.2:3b-instruct-q8_0 (8-bit) | 3.4 GB | 67 | ~80 | 83% | ~226 |

**What to notice:**

![Bigger book, slower walk: size × tokens/s stays about the same](../assets/boards/inference/inf-gpu-basics-mac-walk.png)

* Size × tokens/s is roughly constant (~170-230 GB/s). That constant is your Mac's **effective memory bandwidth**. If decode were compute-bound, this product would not be constant.
* The same 3B model is ~1.5× faster in 4-bit than in 8-bit. Fewer bytes per weight, fewer bytes per step.
* The smallest model reaches the lowest share of its ceiling. Fixed per-step costs (kernel launches, sampling) matter more when each step is short.

---

## Memory capacity planning

**Picture it.** A fast corridor does not help if the shelf is too small for the recipe book and the notebooks. Before you rent a kitchen, check that everything fits on its shelf, with room to spare.

**How it works.** Bandwidth sets speed. **Capacity** sets what fits. The full budget:

```
GPU memory needed = weights + KV cache + activations + framework overhead
```

| Part | How to estimate | Example: Qwen2.5-7B on an L4 (24 GB) |
|---|---|---|
| Weights | parameters × bytes per weight | 7.6B × 2 B ≈ 15.2 GB (BF16); ~5 GB at 4-bit |
| KV cache | [KV Cache Math](kv-cache.md): tokens in flight × bytes per token | what is left: ~4.9 GB ≈ 85,000 tokens |
| Activations | temporary tensors for one step; grows with `--max-num-batched-tokens` | ~0.5-2 GB |
| Overhead | CUDA context (~0.5 GB), CUDA graphs, NCCL buffers for multi-GPU, memory fragments | ~0.5-2 GB |
| Safety margin | vLLM keeps `1 − gpu_memory_utilization` free (10% by default) | 2.4 GB |

Planning rules that come from real incidents:

* **"It loads" is not "it serves".** A model whose weights use 90% of VRAM has almost no KV cache and serves only a few short requests. Aim for weights ≤ ~50-65% of VRAM for chat workloads, less for long context.
* **Count parameters, not the name.** "7B" can be 7.0B or 7.6B; embedding and LM-head tables add up for big vocabularies (Qwen's vocabulary has ~152,000 tokens). Read the size of the safetensors files on Hugging Face.
* **Multi-GPU adds overhead per GPU.** With tensor parallelism, each GPU holds `1/N` of the weights plus its own CUDA context, CUDA graphs and communication buffers.
* **Apple silicon is different.** The Mac's GPU uses **unified memory**: the same RAM as the CPU. A 128 GB M4 Max can hold models that need several data-centre GPUs, but at 546 GB/s it decodes them slowly. macOS also limits how much RAM the GPU can use by default (roughly two thirds to three quarters, approx; the `iogpu.wired_limit_mb` sysctl changes it). Big capacity, modest bandwidth: good for trying models, not for serving many users.

> 🙋 **Question:** *"Llama-3.1-70B is 141 GB in BF16. What are my options?"*
>
> (1) Two H100s with tensor parallelism hold the weights but leave only ~3 GB for KV cache: not useful. (2) Four H100s: ~135 GB of KV pool, ~100 users at 4k. (3) One H200 or one MI300X with FP8 weights (~71 GB): fits on one GPU with room for KV cache. (4) INT4 (AWQ/GPTQ, ~40 GB): fits on one 80 GB GPU with a big KV pool, some quality loss. Each option is a cost/quality/latency trade-off. The arithmetic is the same every time: weights + KV + overhead ≤ VRAM × utilisation.

---

## The GPU comparison table

**Picture it.** A rental list of kitchens. For each one, you read four numbers: shelf size (VRAM), corridor speed (bandwidth), chef speed (TFLOP/s) and rent. Each number answers a different question.

Datasheet values, approx. TFLOP/s are **dense** (no sparsity). Prices are on-demand rental per GPU-hour on clouds such as RunPod, Lambda, Vast.ai and Modal, approx, **late 2026, check current**; spot and community prices are lower, big clouds are often higher.

| GPU | VRAM | Bandwidth | BF16 TFLOP/s | FP8 TFLOP/s | Ridge (BF16) | Interconnect | Rent $/h (approx) | Good for |
|---|---|---|---|---|---|---|---|---|
| **T4** (2018) | 16 GB GDDR6 | 320 GB/s | 65 (FP16; no BF16) | — | ~203 | PCIe Gen3 | ~$0.20-0.40; free on Colab | first experiments, ≤ 3B models (`--dtype half`) |
| **L4** (2023) | 24 GB GDDR6 | 300 GB/s | ~121 | ~242 | ~403 | PCIe Gen4 | ~$0.40-0.80 | cheap labs, small models, video/vision |
| **A10G** (AWS g5) | 24 GB GDDR6 | ~600 GB/s | ~70 (A10: 125) | — | ~117 | PCIe Gen4 | ~$1.00 (AWS on-demand) | 7B models in AWS shops |
| **RTX 4090** | 24 GB GDDR6X | ~1,008 GB/s | ~165 (FP32 accumulate; GeForce half rate) | ~330 (FP32 acc.) | ~164 | PCIe Gen4 | ~$0.30-0.70 | best decode $/token for ≤ 8B models |
| **A100 40GB** SXM | 40 GB HBM2 | ~1,555 GB/s | 312 | — | ~201 | NVLink 3, 600 GB/s | ~$1.00-1.50 | older workhorse |
| **A100 80GB** SXM | 80 GB HBM2e | ~2,039 GB/s | 312 | — | ~153 | NVLink 3, 600 GB/s | ~$1.20-2.00 | 13-34B models, cheap HBM |
| **H100** SXM | 80 GB HBM3 | ~3,350 GB/s | ~989 | ~1,979 | ~295 | NVLink 4, 900 GB/s | ~$2.00-3.00 | the default for serious serving |
| **H200** SXM | 141 GB HBM3e | ~4,800 GB/s | ~989 | ~1,979 | ~206 | NVLink 4, 900 GB/s | ~$3.00-4.00 | 70B on one GPU (FP8), long context |
| **B200** | ~180 GB HBM3e | ~8,000 GB/s | ~2,250 | ~4,500 (FP4 ~9,000) | ~281 | NVLink 5, 1,800 GB/s | ~$4.00-7.00 | frontier models, FP4, big batches |
| **MI300X** (AMD) | 192 GB HBM3 | ~5,300 GB/s | ~1,307 | ~2,615 | ~247 | Infinity Fabric | ~$2.00-3.50 | big models on one GPU, ROCm stack |
| **M4 Pro** (Mac) | up to 64 GB unified | 273 GB/s | not published as tensor TFLOP/s (~7.6 measured FP16) | — | ~28 (measured) | — | (you own it) | local0, development |
| **M4 Max** (Mac) | up to 128 GB unified | up to 546 GB/s | not published | — | — | — | (you own it) | 30-70B models locally, slowly |
| **M3 Ultra** (Mac Studio) | up to 512 GB unified | ~819 GB/s | not published | — | — | — | (you own it) | very big models locally |

How to read the table for a decision:

* **Decode speed per user** follows the bandwidth column.
* **Prefill speed and big-batch throughput** follow the TFLOP/s column (until bandwidth limits).
* **What fits** follows the VRAM column; **$ per token** follows (tokens/s ÷ $/h) at your SLO.
* A100s have no FP8 tensor cores. FP8 serving needs H100 or newer (or MI300X). This matters in [Quantization](quantization.md).

**In real products: picking a GPU for local0's cloud fallback.** If local0 routes hard questions to a self-hosted 8B model in the cloud, an RTX 4090 or L4 is enough for a few users. A 4090 decodes an 8B BF16 model at up to ~63 tokens/s per user; an L4 at up to ~19. For a chat SLO of ≥ 20 tokens/s per user, the L4 fails at BF16 (ceiling ~19), is borderline with FP8 (ceiling ~37, ~19-32 real), and passes clearly with 4-bit (ceiling ~61). That one line of arithmetic saves you a day of trial and error.

---

## NVLink vs PCIe

**Picture it.** One dish is too big for one kitchen, so eight kitchens cook it together. After every step, they must swap their half-finished parts. A wide corridor (NVLink) makes the swap quick. A narrow road (PCIe) makes the cooks wait longer than they cook.

![Eight kitchens, one dish: NVLink vs PCIe](../assets/boards/inference/inf-gpu-basics-links.png)

**How it works.** When one model spans several GPUs (tensor parallelism), the GPUs must exchange partial results **in every layer of every step**. The link between them becomes part of the step time.

| Link | Bandwidth per GPU (approx) | Where |
|---|---|---|
| PCIe Gen4 x16 | ~32 GB/s per direction | L4, A10G, RTX 4090, most cloud PCIe GPUs |
| PCIe Gen5 x16 | ~64 GB/s per direction | H100 PCIe, newer servers |
| NVLink 3 (A100) | 600 GB/s total | A100 SXM in an HGX board |
| NVLink 4 (H100/H200) | 900 GB/s total | H100/H200 SXM in an HGX board |
| NVLink 5 (B200) | 1,800 GB/s total | B200, GB200 NVL72 racks |

**The numbers.** Worked example: Llama-3.1-70B with tensor parallelism on 8 GPUs. In each layer, the GPUs do two all-reduce operations (after attention and after the MLP) on the hidden state: 8,192 values × 2 bytes = 16 KB per token. In an all-reduce, every GPU adds up the partial results of all GPUs. For one prefill of 4,096 tokens:

```
data per all-reduce = 16 KB × 4,096 tokens ≈ 67 MB
all-reduces per pass = 2 per layer × 80 layers = 160
total ≈ 67 MB × 160 ≈ 10.7 GB moved between GPUs (before the ring all-reduce factor)
```

At ~450 GB/s per direction (NVLink 4), that is ~24 ms. At ~32 GB/s (PCIe Gen4), it is ~0.3 s, longer than the maths. **Tensor parallelism across PCIe GPUs is usually a bad idea for big models.** Use NVLink GPUs, or use pipeline parallelism / separate replicas instead. Details in [Multi-GPU & Disaggregation](parallelism.md).

> 🙋 **Question:** *"How do I know if my rented 8-GPU machine has NVLink?"*
>
> Run `nvidia-smi topo -m`. It prints a matrix of GPU-to-GPU links. `NV18` (or another `NV#`) means the pair is connected with that many NVLink links. `PIX`, `PXB`, `PHB`, `NODE` or `SYS` mean the data goes over PCIe (and possibly across CPU sockets). Cheap "8× H100" offers are sometimes PCIe cards; the SXM version with NVLink costs more.

---

## nvidia-smi and how to read it

**Picture it.** The kitchen has a status board on the wall. It says how full the shelf is and whether any cook is working. It does not say how hard they work. A cook who waits for the walk counts as "busy" too.

**How it works.** `nvidia-smi` is the first command you run on any NVIDIA machine. An example (trimmed) from an L4 that is serving a model with vLLM:

```
+-----------------------------------------------------------------------------------------+
| NVIDIA-SMI 570.xx.xx              Driver Version: 570.xx.xx      CUDA Version: 12.8     |
|-----------------------------------------+------------------------+----------------------+
| GPU  Name                 Persistence-M | Bus-Id          Disp.A | Volatile Uncorr. ECC |
| Fan  Temp   Perf          Pwr:Usage/Cap |           Memory-Usage | GPU-Util  Compute M. |
|=========================================+========================+======================|
|   0  NVIDIA L4                      On  |   00000000:00:03.0 Off |                    0 |
| N/A   62C    P0             68W /   72W |   20861MiB /  23034MiB |    100%      Default |
+-----------------------------------------+------------------------+----------------------+
| Processes:                                                                              |
|  GPU   GI   CI        PID   Type   Process name                              GPU Memory |
|    0   N/A  N/A      4242      C   python3                                    20852MiB |
+-----------------------------------------------------------------------------------------+
```

| Field | What it means | Common wrong reading |
|---|---|---|
| `CUDA Version: 12.8` | the newest CUDA version the **driver** supports | "this CUDA is installed": no, your PyTorch wheel brings its own CUDA runtime |
| `Memory-Usage 20861MiB / 23034MiB` | memory allocated on the GPU | "the model uses 20 GB": no, vLLM reserves ~90% at startup for the KV cache pool, even when idle |
| `GPU-Util 100%` | share of time in the last sample period when **at least one kernel** was running | "the GPU is fully used": no, a memory-bound decode kernel shows 100% while the tensor cores do ~1% of peak |
| `Pwr:Usage/Cap 68W / 72W` | power draw vs limit | near the cap during heavy compute; memory-bound decode often draws less |
| `Perf P0` | performance state; P0 = maximum clocks | P8 while idle is normal |
| `Temp 62C` | GPU temperature | above ~85 °C, clocks may drop (thermal throttling) |
| `Volatile Uncorr. ECC` | uncorrectable memory errors since boot | non-zero = hardware problem; tell the provider |

Useful commands:

```bash
nvidia-smi -l 1                       # refresh every second
nvidia-smi --query-gpu=name,memory.total,memory.used,utilization.gpu,utilization.memory,power.draw,temperature.gpu,clocks.sm \
           --format=csv -l 1          # one CSV line per second, good for logging during a benchmark
nvidia-smi topo -m                    # GPU-to-GPU links: NVLink (NV#) or PCIe
nvidia-smi dmon                       # compact per-second stats (power, temperature, utilisation, clocks)
```

> 🙋 **Question:** *"If GPU-Util does not show efficiency, how do I see real tensor core use?"*
>
> Use a profiler or DCGM. NVIDIA's DCGM exporter (for Prometheus) has metrics such as tensor-pipe activity and DRAM activity that show how busy the tensor cores and the memory are. Nsight Systems and Nsight Compute show it per kernel. You meet them in [Observability for Inference](observability.md) and [PyTorch, CUDA & Triton Basics](gpu-programming.md). For now, remember: **`GPU-Util` says "busy", not "efficient"**.

### 🧪 Try it yourself: watch the GPU while you benchmark

**☁️ GPU** · L4 (~$0.40-0.80/h) or RTX 4090 (~$0.30-0.70/h), late 2026, check current. Use the server from [Lab: Your First Benchmark](first-benchmark.md).

```bash
# shell 1: the server
vllm serve Qwen/Qwen2.5-1.5B-Instruct --max-model-len 8192
# shell 2: log GPU stats every second
nvidia-smi --query-gpu=timestamp,utilization.gpu,utilization.memory,power.draw,memory.used --format=csv -l 1 | tee gpu.csv
# shell 3: two loads, one after the other
vllm bench serve --model Qwen/Qwen2.5-1.5B-Instruct --dataset-name random --random-input-len 128 --random-output-len 512 \
  --num-prompts 32 --max-concurrency 1 --ignore-eos
vllm bench serve --model Qwen/Qwen2.5-1.5B-Instruct --dataset-name random --random-input-len 128 --random-output-len 512 \
  --num-prompts 256 --max-concurrency 64 --ignore-eos
```

**What to notice:**

* `memory.used` jumps to ~90% of VRAM when the server starts, before any request. That is the KV cache pool reservation.
* `utilization.gpu` is high in **both** runs, but the output throughput (in the bench summary) is many times higher at concurrency 64. Utilisation % does not measure efficiency.
* `power.draw` is usually higher in the concurrency-64 run. The tensor cores do more work per second when the batch is big, which is the roofline in watts.

---

## How the story ends

You go back to the CTO with one line of arithmetic. Decode at batch 1 is memory-bound, so its ceiling is `bandwidth ÷ bytes read per step`:

```
A100 80GB: 2,039 GB/s ÷ 16 GB ≈ 127 tokens/s per user
H100 SXM:  3,350 GB/s ÷ 16 GB ≈ 209 tokens/s per user   → 1.6×, the bandwidth ratio, not the 3.2× FLOPS ratio
```

The extra FLOPS were not wasted: prefill (reading long prompts) is compute-bound, so it got faster, and so do big batches. But single-user typing follows the pantry walk.

So you give the CTO three levers that do follow the physics:

1. **Carry a lighter book.** A 4-bit model reads ~3.3× fewer bytes per step, so its ceiling is ~3.3× higher (~684 tokens/s for Llama-3.1-8B on an H100). Quality is the trade-off ([Lesson 8](quantization.md)).
2. **Use a faster corridor.** An H200 has the same compute as an H100 but 4.8 TB/s instead of 3.35 TB/s: ~1.4× more tokens/s per user.
3. **Serve many guests per walk.** On the H100, going from 1 to 64 users keeps the step at ~4.8 ms for the weights, but makes 64 tokens per step instead of 1. That is why batching is the biggest lever on cost.

Then the CTO asks the next question: "Which GPU do we rent for our first real benchmark?" The model is Qwen2.5-1.5B (~3.1 GB in BF16), so it fits on any of them. You do not pick by FLOPS. You pick by bandwidth and price:

![Which GPU for the first benchmark?](../assets/boards/inference/inf-gpu-basics-gpu-pick.png)

Your choice: an **RTX 4090** (decode ceiling ~327 tokens/s at ~$0.30-0.70/h) or an **L4** (~97 tokens/s at ~$0.40-0.80/h, where the slow decode makes the knee easy to see). The H100 is overkill for a 1.5B model. In the next lesson, you rent it and measure.

---

## 🛠️ Build it

Add to your Part 1 project repo (the benchmark repo of [Lesson 4](first-benchmark.md)):

1. `tools/roofline.py` and `tools/matmul_roofline.py` from this lesson.
2. `docs/hardware.md` with this table, filled for your Mac and every GPU you rent:

| Machine | Datasheet bandwidth | Measured GB/s (matmul, 1 token) | Datasheet TFLOP/s | Measured TFLOP/s (4,096 tokens) | Ridge (measured) | Decode ceiling for my model | Measured decode tokens/s (batch 1) |
|---|---|---|---|---|---|---|---|
| M4 Pro 24 GB | 273 GB/s | ~232 | — | ~7.6 (FP16) | ~28 | qwen2.5:1.5b: ~277 | 168 |
| (rented GPU) | | | | | | | |

3. One chart for the blog: the roofline of your rented GPU with your **measured** points from `matmul_roofline.py` (tokens 1 to 4,096) on top of the datasheet lines. "Every claim needs a chart": this is the chart for "decode is bandwidth-bound".

---

## ✅ Check yourself

1. Why is decode memory-bound on an H100? Give the numbers for Llama-3.1-8B at batch 1.
<details><summary>Answer</summary>

Each step reads all 16 GB of weights but does only ~16 GFLOPs. Memory time = 16e9 ÷ 3.35e12 ≈ 4.8 ms; compute time = 1.6e10 ÷ 989e12 ≈ 0.016 ms. The step takes ~4.8 ms, set by bandwidth; the tensor cores are idle ~99.7% of the time. Arithmetic intensity is ~1 FLOP/byte vs a ridge of ~295.

</details>

2. What is arithmetic intensity, and what is it for decode at batch 32 and for prefill of a 4,096-token prompt (weight matmuls, d = 4,096)?
<details><summary>Answer</summary>

FLOPs per byte moved. Decode at batch 32: ~32 (≈ N × d ÷ (d + 2N) = 31.5). Prefill of 4,096 tokens: 4,096 × 4,096 ÷ (4,096 + 8,192) ≈ 1,365.

</details>

3. Compute the ridge point of an H200 (989 TFLOP/s BF16, 4.8 TB/s). Is it higher or lower than the H100's, and what does that mean for decode?
<details><summary>Answer</summary>

989e12 ÷ 4.8e12 ≈ 206 FLOP/byte, lower than the H100's ~295. The H200 reaches its compute roof at smaller batches, and its decode is ~1.4× faster per user because decode follows bandwidth.

</details>

4. What is the decode ceiling for a 4-bit Llama-3.1-8B (~4.9 GB) on an RTX 4090 (~1,008 GB/s) for one user? What share would you expect to reach in practice?
<details><summary>Answer</summary>

1,008 ÷ 4.9 ≈ 206 tokens/s. In practice roughly 50-85% of that, so ~100-175 tokens/s, depending on the engine and context length.

</details>

5. `nvidia-smi` shows 100% GPU-Util and 90% memory used, with only one user. Is the GPU saturated?
<details><summary>Answer</summary>

No. GPU-Util counts time when any kernel runs, not how busy the tensor cores are; a memory-bound decode kernel shows 100%. The 90% memory is the KV cache pool that vLLM reserves at startup. Adding users would raise throughput a lot.

</details>

6. Why is tensor parallelism of a 70B model across PCIe GPUs usually slow?
<details><summary>Answer</summary>

Every layer needs all-reduce communication between GPUs. For a 4,096-token prefill on Llama-3.1-70B that is ~10 GB of data per pass. NVLink 4 moves it in tens of ms; PCIe Gen4 needs ~0.3 s, more than the compute. Communication dominates.

</details>

7. Plan memory for Llama-3.1-8B BF16 on an L4 (24 GB) with `--gpu-memory-utilization 0.9`. How much KV cache is left, and how many 4k-token users fit?
<details><summary>Answer</summary>

24 × 0.9 = 21.6 GB; minus 16 GB of weights and ~1.5 GB overhead ≈ 4.1 GB. At 128 KiB per token: 4.1e9 ÷ 131,072 ≈ 31,000 tokens ≈ 7 users at 4k. And the decode ceiling is only ~19 tokens/s per user. A 4-bit or FP8 model, or a bigger GPU, is the better plan.

</details>

---

## 🎯 Interview angle

GPU clouds and model labs probe if you can reason from hardware numbers to serving behaviour.

| They ask | A strong answer shape |
|---|---|
| "Why is LLM decode memory-bound?" | Matrix-vector: each weight is read once and used for 2 FLOPs, so intensity ~1. The H100 ridge is ~295. Compute time ~0.02 ms vs memory time ~4.8 ms for an 8B model. Batching raises intensity because the weight read is shared. |
| "Estimate the max tokens/s of model X on GPU Y." | Bandwidth ÷ bytes per step (weights + KV). Say "ceiling", then "expect 50-85%". Mention the batch effect for system throughput. |
| "Explain the roofline." | `min(peak, bandwidth × intensity)`; ridge = peak ÷ bandwidth; where decode, big-batch decode and prefill sit; what each hardware upgrade changes. |
| "H100 vs H200 vs B200 for inference?" | Same-generation compute for H100/H200, but H200 has ~1.4× bandwidth and ~1.8× memory, so better decode and more KV cache. B200 roughly doubles both again and adds FP4. Pick by bandwidth/$ for decode and VRAM for model + KV. |
| "What does GPU utilisation 100% mean?" | Kernel-active time, not efficiency. Use DCGM tensor/DRAM activity or a profiler. Throughput per $ at the SLO is the real efficiency metric. |
| "Why does prefill and decode disaggregation make sense?" | Prefill is compute-bound (high intensity), decode is memory-bound (low intensity). Mixing them in one batch makes each disturb the other; separate pools can use different GPUs and settings. |

A strong signal: you **compute the ridge point in your head** and use it. "On an H100 you need ~300 tokens per step to be compute-bound, so batch-1 decode uses well under 1% of the FLOPs."

---

## 📚 Go deeper

* **Roofline:** Williams, Waterman and Patterson, "Roofline: An Insightful Visual Performance Model for Multicore Architectures", Communications of the ACM, 2009.
* **FlashAttention:** Dao et al., "FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness", 2022. Section 2 has the clearest description of SRAM vs HBM for ML people. [arXiv:2205.14135](https://arxiv.org/abs/2205.14135)
* **"Making Deep Learning Go Brrrr From First Principles"**, Horace He (blog, 2022): compute-bound vs memory-bound vs overhead-bound, with simple examples.
* **"Transformer Inference Arithmetic"**, kipply (blog, 2022): the arithmetic in this lesson, done for big models and multiple GPUs.
* **"How to Scale Your Model"**, Google DeepMind (online book, 2025): rooflines for TPUs and GPUs, and the maths of parallelism.
* **NVIDIA H100 Tensor Core GPU Architecture whitepaper** (2022): SM counts, cache sizes, NVLink. Also the H200 and B200 datasheets for current numbers.
* Next lesson: [Lesson 4: Lab: Your First Benchmark](first-benchmark.md), where you measure these effects on a real server.
