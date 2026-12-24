# Lesson 10: FlashAttention, CUDA Graphs, torch.compile

**Part 3: Making it faster** · about 6 hours · [previous lesson](speculative-decoding.md) · [next lesson](gateway.md)

> **You already know:** [Self-Attention](../ai-engineering/attention.md) showed what attention computes (Q, K, V, softmax). [Lesson 3: GPU Basics & the Roofline](gpu-basics.md) showed HBM vs compute and arithmetic intensity. [Lesson 5: vLLM Deep Dive](vllm.md) showed the engine loop that runs one model step at a time. This lesson looks one level lower: the **kernels** that a step is made of, and the three tricks that make them fast.

---

## The story

Kettle has a third model that nobody talks about: a small router model (Qwen2.5-0.5B) that reads each incoming request and decides where it goes. It is tiny, it runs on an H100, and it is strangely slow. Its latency is worse than you expect from the Lesson 3 roofline.

You capture a profiler trace (a timeline of everything the CPU and GPU did). It shows a row of tiny GPU kernels with white gaps between them. The GPU is busy only about 40% of the time. The weights of a 0.5B model take about 0.3 ms to read on an H100, but the step takes much longer. In the startup log you find the reason: `--enforce-eager`, left on from an old debug session.

On the same day, Kettle Agent users complain that the first answer after they open a big repository takes too long. Kettle Agent sends 100k+ tokens of repo context. Standard attention for one layer at 128k tokens (32 heads, FP16) would need a score matrix of about 1.1 TB. Something must avoid that matrix, and you want to know what.

The engine is not the problem this time. The problem is one level lower, in the kernels. This lesson teaches the three speed-ups that live there: CUDA graphs, torch.compile (fusion) and FlashAttention.

![The profiler trace: an idle GPU and a slow long prompt](../assets/boards/inference/inf-kernels-story.png)

---

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| Kernel | One function that runs on the GPU, started by one call from the CPU | One recipe card handed to the cooks |
| Launch / launch overhead | The CPU work to start one kernel (about 5-10 µs from PyTorch) | The time to write a card and hand it over |
| Launch-bound | The GPU waits for the CPU to send the next kernel | Cooks standing idle between cards |
| HBM | The GPU's main memory: large but far from the compute units | The pantry |
| SRAM (shared memory) | Small, very fast memory on the chip, next to the compute units | The kitchen counter |
| Element-wise op | A simple operation on each value (add, multiply, GELU); almost no math, mostly memory traffic | Salting every plate, one by one |
| Kernel fusion | Several operations combined in one kernel, so results stay on the counter | Several steps written on one card |
| FlashAttention | An attention kernel that works in tiles on the counter and never stores the full score matrix | Cooking in small batches on the counter instead of filling the pantry with trays |
| Online softmax | A way to compute softmax one tile at a time, with a running max and sum | Keeping a running tally as each tray arrives |
| Attention backend | The attention kernel library that vLLM picks (FlashAttention, FlashInfer, Triton...) | Which specialist cook makes the sauce |
| CUDA graph | A recording of a whole sequence of kernel launches, replayed with one call | A laminated card for the whole dinner service |
| Capture / replay / padding | Record a graph once per batch size; replay it; fill a smaller batch up to the recorded size | Laminated cards for 8 and 16 guests; a party of 5 uses the card for 8 |
| `--enforce-eager` | A vLLM flag that turns off CUDA graphs and torch.compile | Going back to hand-written cards for every step |
| torch.compile | A PyTorch tool that turns your model code into fewer, faster kernels | A chef who rewrites the recipe book into fewer, smarter cards |
| Graph break | A point where torch.compile can not follow the code and must split its work | A recipe step the chef can not read, so the card is cut in two |
| Profiler trace | A timeline of every CPU call and GPU kernel | A security-camera recording of the kitchen |

---

## What you will be able to do

* Say what a kernel is, what a launch costs, and why small-batch decode can be **launch-bound**.
* Explain FlashAttention (tiling, SRAM, online softmax) and why it is exact and uses O(N) memory, not O(N²).
* Explain CUDA graphs, why vLLM captures them for decode, and what `--enforce-eager` costs you.
* Explain torch.compile (TorchDynamo, Inductor, graph breaks) and kernel fusion with a real example.
* Measure all of it yourself on a free Colab T4: naive vs fused attention, eager vs compiled, vLLM with and without CUDA graphs.

---

## Why this lesson matters

Kitchen version: a **kernel** is one recipe card the head chef hands to the cooks. Each card costs time to write and hand over. **Fusion** puts several steps on one card, so the cooks do not walk to the pantry between steps. **FlashAttention** is a recipe that keeps the work on the counter (SRAM) instead of on the pantry shelves (HBM). A **CUDA graph** is a laminated card for the whole dinner service: hand it over once, and the cooks repeat it.

Each section below shows where a real product depends on the trick.

---

## 1. What a kernel is

### Picture it

The head chef (the CPU) does not cook. The head chef writes recipe cards and hands them to the cooks (the GPU). The cooks follow one card, put the result back in the pantry, and wait for the next card. If each card says "salt one plate", the cooks finish in a moment and then stand idle while the next card is written.

![Kernel launches vs CUDA graph](../assets/boards/inference/inf-kernels-launch.png)

### How it works

A **kernel** is one function that runs on the GPU, started by one **launch** from the CPU. The launch says which function to run and how many threads to use (a **grid** of thread **blocks**). All threads run the same code on different data. When the kernel ends, its results sit in HBM (GPU memory), and the next kernel reads them from there.

Every PyTorch operation becomes one or more kernels. One decoder layer of Llama or Qwen in a simple implementation runs roughly 10-15 kernels:

```
RMSNorm -> QKV matmul -> rotary embedding -> attention -> output matmul -> residual add
-> RMSNorm -> gate/up matmul -> SiLU x mul -> down matmul -> residual add
```

A 32-layer model therefore runs about 300-500 kernels per decode step. In [Lesson 15: GPU Programming](gpu-programming.md) you will look inside one kernel (threads, blocks, shared memory). Here, treat a kernel as a box with a launch cost, an HBM read, some math and an HBM write.

### Launch overhead

A launch is not free. From PyTorch in eager mode (one Python call per operation), each kernel costs roughly **5-10 µs of CPU time**: Python, PyTorch's dispatcher, and the CUDA driver. The raw driver launch is a few µs of that. If the kernel itself runs longer than the launch, the CPU stays ahead and the GPU is never idle. If the kernel is shorter, the GPU **waits** between kernels.

### The numbers: is decode launch-bound?

Assume about 12 kernels per layer and 5 µs per launch.

| Model, GPU, batch 1 | Weight read time (bytes ÷ bandwidth) | Kernels per step | Launch time per step | Launch-bound? |
|---|---|---|---|---|
| Qwen2.5-0.5B (~1 GB BF16), H100 3.35 TB/s | ~0.3 ms | ~290 | ~1.5 ms | **yes, badly** |
| Qwen2.5-0.5B, T4 ~320 GB/s | ~3.1 ms | ~290 | ~1.5 ms | mostly no: launches (1.5 ms) hide behind the GPU work, but tiny kernels (norm, rotary, add) still leave short gaps |
| Llama-3.1-8B (~16 GB BF16), H100 | ~4.8 ms | ~390 | ~2.0 ms | mostly no: launches (2.0 ms) hide behind the GPU work, but tiny kernels (norm, rotary, add) still leave short gaps |
| Llama-3.1-8B, L4 ~300 GB/s | ~54 ms | ~390 | ~2.0 ms | no |

The faster the GPU and the smaller the model, the more the launches matter. At large batch the kernels themselves get longer (more tokens per kernel), so the overhead is hidden.

### In real products

* **Small, fast models.** A 0.5B-3B model (Cursor-style tab completion, a router model like Kettle's, local0's classifier) reads its weights in a fraction of a millisecond. The CPU's time to **launch** hundreds of kernels can be longer than the GPU work. CUDA graphs fix that.

### 🧪 Try it yourself: measure one launch, then remove it with a CUDA graph

**☁️ GPU** · free Google Colab T4 · 5 minutes.

Open Colab, choose **Runtime → Change runtime type → T4 GPU**, and run:

```python
# launch_overhead.py: what one kernel launch costs, and what a CUDA graph saves
import time, torch
dev = "cuda"
x = torch.randn(1024, device=dev)           # tiny: the GPU work per kernel is ~nothing

def many_small(x):
    for _ in range(200): x = x * 1.0001 + 0.0001   # 400 tiny kernels (one mul + one add each)
    return x

def wall(fn, reps=20):
    fn(); torch.cuda.synchronize()
    t = time.perf_counter()
    for _ in range(reps): fn()
    torch.cuda.synchronize()
    return (time.perf_counter() - t) / reps * 1e3

eager_ms = wall(lambda: many_small(x))
print(f"eager : 400 launches in {eager_ms:.2f} ms  ->  {eager_ms * 1000 / 400:.1f} us per kernel")

# Capture the same 400 kernels into a CUDA graph once, then replay it with ONE launch.
static_x = x.clone()
s = torch.cuda.Stream(); s.wait_stream(torch.cuda.current_stream())
with torch.cuda.stream(s):                  # warm up on a side stream (required before capture)
    for _ in range(3): many_small(static_x)
torch.cuda.current_stream().wait_stream(s)
g = torch.cuda.CUDAGraph()
with torch.cuda.graph(g):
    static_out = many_small(static_x)
graph_ms = wall(g.replay)
print(f"graph : 400 kernels in {graph_ms:.2f} ms  ->  {graph_ms * 1000 / 400:.1f} us per kernel")
print(f"speedup {eager_ms / graph_ms:.1f}x   same result: {torch.allclose(static_out, many_small(static_x))}")
```

Expected output shape: eager costs several µs per kernel (often 5-15 µs on Colab, because Colab CPUs are slow). The graph replay costs a few µs per kernel or less. The speedup is several times. The last value is `True`.

**What to notice:**

* The GPU work is identical in both runs. Only the CPU-side launch work changed.
* A CUDA graph replays **fixed** work: the same kernels, the same tensor addresses, the same shapes. To run new input, you copy it into `static_x` and replay. This is why engines capture one graph per batch size (section 4).
* Change `torch.randn(1024)` to `torch.randn(50_000_000)`. Each kernel now takes much longer than a launch, and the speedup almost disappears. CUDA graphs help only when kernels are short.

---

## 2. Kernel fusion

### Picture it

Three cards say: "take the tray from the pantry, add bias, put it back", "take the tray, apply GELU, put it back", "take the tray, multiply, put it back". The cooks walk to the pantry three times for almost no cooking. One fused card says: "take the tray, add bias, apply GELU, multiply, put it back". One walk.

![Kernel fusion and torch.compile](../assets/boards/inference/inf-kernels-fusion.png)

### How it works

**Kernel fusion** combines several operations into one kernel, so the intermediate results stay in registers or SRAM instead of going to HBM and back.

Element-wise operations (add, multiply, GELU, SiLU, RMSNorm's scaling) do 1-10 FLOPs per value, so they are completely **memory-bound**. Their time is the time to read and write the tensor. If three element-wise ops run as three kernels, the tensor goes to HBM and back three times. Fused, it goes once.

### The numbers

Worked example: `y = gelu(x @ W + b)` on a 4096 × 4096 FP16 matrix (32 MB).

* Unfused: matmul writes y (32 MB). The bias kernel reads 32 MB, writes 32 MB. GELU reads 32 MB, writes 32 MB. Total extra traffic after the matmul: **128 MB**.
* Fused (bias + GELU in one kernel, or in the matmul's **epilogue**, the last step of the matmul kernel): one read and one write, or none. Total extra traffic: **0-64 MB**.
* On a T4 (~320 GB/s), 128 MB is about 0.4 ms. The matmul itself (137 GFLOP) takes a few ms, so the gain here is modest. In a chain of only element-wise ops, the gain is several times.

### In real products

Real serving engines ship hand-written fused kernels for the hot paths. In vLLM you find custom ops such as `fused_add_rms_norm` (residual add + RMSNorm), `silu_and_mul` (the SwiGLU activation), `rotary_embedding`, a single merged QKV matmul, and fused MoE kernels. FlashAttention (section 3) is the most famous fused kernel of all.

---

## 3. FlashAttention

### Picture it

Standard attention fills the pantry with huge trays: every query scored against every key, all written down, carried out, and carried back. At 100k tokens the trays do not fit in any pantry. FlashAttention cooks in small batches on the counter. It scores one tile of keys, updates a running tally, throws the tile away, and moves on. The huge tray never exists.

![Why standard attention runs out of room](../assets/boards/inference/inf-kernels-score-matrix.png)

### The problem: standard attention is a memory problem

For one head, attention is `O = softmax(Q Kᵀ / √d) V`, with N tokens and head dimension d (usually 128). The standard implementation runs three steps, each a kernel:

1. `S = Q Kᵀ / √d`: an **N × N** matrix, written to HBM.
2. `P = softmax(S)`: read S, write another N × N matrix.
3. `O = P V`: read P, write O (N × d).

![FlashAttention vs standard attention](../assets/boards/inference/inf-kernels-flashattention.png)

The N × N matrices are the problem. Worked example, Llama-3.1-8B-like attention (32 query heads), FP16, one sequence, one layer:

| N (tokens) | S size = 32 × N² × 2 bytes | FlashAttention extra state = 32 × N × 2 values × 4 bytes |
|---|---|---|
| 2,048 | 0.27 GB | 0.5 MB |
| 8,192 | 4.3 GB | 2.1 MB |
| 32,768 | 69 GB | 8.4 MB |
| 131,072 | 1.1 TB | 34 MB |

The FLOPs of attention are not the bottleneck at these sizes; the HBM traffic for S and P is. Kitchen version: the cooks write every intermediate result on a huge sheet, carry it to the pantry, and carry it back for the next step.

### The fix: tiling in SRAM

A GPU has a small, very fast on-chip memory, **SRAM** (shared memory, next to the compute units). An A100 has 192 KB per SM × 108 SMs ≈ 20 MB, at roughly 19 TB/s (numbers from the FlashAttention paper). An SM (streaming multiprocessor) is one of the GPU's compute blocks: one cooking station. HBM is 40-80 GB at 1.5-2.0 TB/s. An H100 has about 228 KB per SM × 132 SMs ≈ 30 MB. SRAM is about **10× faster but about 4,000× smaller** than HBM.

**FlashAttention** (Dao et al., 2022) runs attention as **one fused kernel**:

1. Load a tile of Q (for example 128 query rows) into SRAM.
2. Loop over K and V in tiles (for example 64-128 rows at a time). Load each tile into SRAM.
3. Compute the scores for this Q tile × K tile in SRAM. They never go to HBM.
4. Update a **running softmax** and a running output with these scores (next section).
5. After the last K, V tile, write the final O tile to HBM **once**.

The full N × N matrix never exists anywhere. Each block of scores lives only in SRAM for a moment. HBM traffic drops from O(N²) to roughly the size of Q, K, V and O.

### Online softmax: how you can softmax without seeing the whole row

Softmax needs the **maximum** of the row (for numerical safety) and the **sum** of exponentials of the row. With tiles, you see only part of the row at a time. The **online softmax** trick (Milakov & Gimelshein, 2018) keeps three running values per query row:

* `m`: the largest score seen so far.
* `l`: the sum of `exp(score − m)` seen so far.
* `o`: the running weighted sum of V rows, scaled to the current `m`.

When a new tile has a larger maximum `m_new`, multiply the old `l` and `o` by `exp(m − m_new)`. That rescales the old values to the new maximum exactly. At the end, `O = o / l`. Because this is an exact rewrite of the same formula, **FlashAttention is exact**, not an approximation. Differences from standard attention are only floating-point rounding.

The picture below works one row of 4 scores by hand, in 2 tiles of 2.

![Online softmax worked by hand](../assets/boards/inference/inf-kernels-online-softmax.png)

### In real products

* **Long context at all.** Claude Code can send 100k+ tokens of repo context. With standard attention, the score matrix for one layer at N = 131,072 tokens and 32 heads in FP16 is 32 × 131,072² × 2 bytes ≈ **1.1 TB**. No GPU has that. FlashAttention never stores it, so long-context prefill is possible. Kettle Agent's big-repo prompts depend on it too.

### 🧪 Try it yourself: online softmax gives the same answer

🧮 **Python on any laptop, no GPU** · 5 minutes.

```python
# online_softmax.py   (pip install numpy)
import numpy as np

rng = np.random.default_rng(0)
N, d = 4096, 64
q = rng.normal(size=d)
K = rng.normal(size=(N, d))
V = rng.normal(size=(N, d))

# 1. Standard attention for one query: build all N scores, softmax, weighted sum.
s = K @ q / np.sqrt(d)
w = np.exp(s - s.max()); w /= w.sum()
ref = w @ V

# 2. Online softmax: read K, V in tiles of 256 rows, keep only a running max (m),
#    a running sum (l) and a running output (o). Never hold all N scores.
m, l, o = -np.inf, 0.0, np.zeros(d)
for start in range(0, N, 256):
    k_t, v_t = K[start:start+256], V[start:start+256]
    s_t = k_t @ q / np.sqrt(d)
    m_new = max(m, s_t.max())
    fix = np.exp(m - m_new)          # rescale the old sum and output to the new max
    p_t = np.exp(s_t - m_new)
    l = l * fix + p_t.sum()
    o = o * fix + p_t @ v_t
    m = m_new
out = o / l

print("max abs difference:", np.abs(out - ref).max())
```

Expected output: `max abs difference: 1.5265566588595902e-16` (or another number near 1e-16, which is FP64 rounding).

**What to notice:**

* The loop holds only 256 scores at a time, never 4,096. On a GPU, that tile fits in SRAM.
* Remove the `fix` rescaling (set `fix = 1.0`). The answer becomes wrong. The rescale step is the whole trick.
* Change the tile size to 1, 17 or 4096. The answer stays the same. The tile size is a speed choice, not a correctness choice.

### FlashAttention versions

| Version | Year | Main idea | Reported result |
|---|---|---|---|
| FlashAttention (v1) | 2022 | tiling + online softmax + recompute in backward | 3× faster GPT-2 training (seq 1K), 15% faster BERT-large; memory linear in N |
| FlashAttention-2 | 2023 | fewer non-matmul FLOPs, parallel over sequence length, better split of work between warps | ~2× over v1; 50-73% of A100 peak |
| FlashAttention-3 | 2024 | Hopper-only: asynchronous TMA copies, warp specialization (producer and consumer warps), overlap of softmax with matmuls, FP8 | 1.5-2× over v2 on H100; ~740 TFLOPS FP16 (~75% of peak); FP8 near 1.2 PFLOPS |
| FlashAttention-4 | 2025 | written for Blackwell (B200) | vLLM can select it on Blackwell |

Three points that interviewers like:

* **FLOPs go up slightly, time goes down a lot.** In training, the backward pass **recomputes** S from Q and K instead of storing it. More math, far less memory traffic. On a bandwidth-limited chip, that is a good trade.
* **FlashAttention mostly helps prefill and training.** There, N queries meet N keys. In **decode** there is one new query per sequence, and the work is reading the KV cache: a bandwidth problem of a different shape. Decode kernels (PagedAttention in vLLM, FlashDecoding-style "split-KV" kernels, FlashInfer's decode kernels) split the KV cache along the sequence so that all SMs help read it.
* **FA3's FP8 mode** uses block quantization and "incoherent processing" (a random Hadamard rotation that spreads outliers) to keep FP8 attention accurate. The paper reports 2.6× lower numerical error than a baseline FP8 attention.

**In real products: H100 vs A100.** FlashAttention-3 uses Hopper-only hardware features (asynchronous copies, warp specialization, FP8) and reaches about 740 TFLOPS in FP16 on an H100, about 75% of peak. Software written for the chip is part of why a new GPU generation is faster.

### Attention backends in vLLM

vLLM calls its attention implementations **backends**. It picks one automatically from the GPU, dtype, head size and features (for example FP8 KV cache). You can force one with `--attention-backend`:

```bash
vllm serve Qwen/Qwen2.5-7B-Instruct --attention-backend FLASHINFER
```

| Backend name | What it is | Notes (vLLM docs, late 2026) |
|---|---|---|
| `FLASH_ATTN` | FlashAttention (v2, v3 or v4) | first choice on Ampere and Hopper; version set by `--attention-config.flash_attn_version` |
| `FLASHINFER` | FlashInfer library (paged KV, cascade attention for shared prefixes) | first choice on Blackwell; supports FP8 KV cache |
| `TRITON_ATTN` | attention written in Triton | runs on any compute capability; supports FP8 KV cache |
| `FLEX_ATTENTION` | PyTorch FlexAttention | flexible masks; no FP8 KV cache |
| `FLASHMLA`, `CUTLASS_MLA` | kernels for MLA (DeepSeek's multi-head latent attention) | for DeepSeek-style models |

Two practical facts come from the docs. First, FlashAttention 2 does **not** support an FP8 KV cache (FA3/FA4, FlashInfer and Triton do). Second, `FLASH_ATTN` needs compute capability 8.0 or higher, so on a T4 (7.5) vLLM selects another backend. The older environment variable `VLLM_ATTENTION_BACKEND` still appears in many blog posts; current docs use the flag. The startup log prints the chosen backend; copy it into your benchmark notes.

**In real products: every serving engine.** vLLM, SGLang and TensorRT-LLM all use FlashAttention-style kernels (FlashAttention, FlashInfer, or their own) for prefill, and paged variants for decode.

### 🧪 Try it yourself: naive attention vs PyTorch's fused attention

**☁️ GPU** · free Google Colab T4 · 10 minutes.

`torch.nn.functional.scaled_dot_product_attention` (SDPA) calls a fused attention kernel (FlashAttention, a memory-efficient kernel, or a plain "math" fallback). This script compares it with the naive 3-step version at growing N.

```python
# attn_bench.py: naive attention vs torch's fused scaled_dot_product_attention (SDPA)
import torch, torch.nn.functional as F
from torch.nn.attention import sdpa_kernel, SDPBackend

dev = "cuda"
B, H, D = 1, 16, 64                         # 1 sequence, 16 heads, head_dim 64

def naive(q, k, v):
    s = (q @ k.transpose(-2, -1)) / D ** 0.5    # (B, H, N, N) score matrix in HBM
    p = torch.softmax(s, dim=-1)                # another (B, H, N, N) matrix
    return p @ v

def timed(fn, *args, reps=10):
    fn(*args); torch.cuda.synchronize()        # warm-up
    torch.cuda.reset_peak_memory_stats()
    start, end = torch.cuda.Event(enable_timing=True), torch.cuda.Event(enable_timing=True)
    start.record()
    for _ in range(reps): out = fn(*args)
    end.record(); torch.cuda.synchronize()
    return start.elapsed_time(end) / reps, torch.cuda.max_memory_allocated() / 2**20, out

backends = {"sdpa-auto": None, "sdpa-flash": SDPBackend.FLASH_ATTENTION,
            "sdpa-mem-efficient": SDPBackend.EFFICIENT_ATTENTION, "sdpa-math": SDPBackend.MATH}
print(f"{'N':>6} {'kernel':>20} {'ms':>9} {'peak MiB':>9}")
for N in (512, 1024, 2048, 4096, 8192):
    q, k, v = (torch.randn(B, H, N, D, device=dev, dtype=torch.float16) for _ in range(3))
    ms, mem, ref = timed(naive, q, k, v)
    print(f"{N:6d} {'naive':>20} {ms:9.3f} {mem:9.0f}")
    for name, be in backends.items():
        try:
            if be is None: ms, mem, out = timed(F.scaled_dot_product_attention, q, k, v)
            else:
                with sdpa_kernel(be): ms, mem, out = timed(F.scaled_dot_product_attention, q, k, v)
            err = (out - ref).abs().max().item()
            print(f"{N:6d} {name:>20} {ms:9.3f} {mem:9.0f}   max diff vs naive {err:.1e}")
        except RuntimeError as e:
            print(f"{N:6d} {name:>20}   not available on this GPU ({str(e).splitlines()[0][:50]})")
    del q, k, v, ref; torch.cuda.empty_cache()
```

Expected output shape (T4, FP16):

* `naive` peak memory grows about **4×** each time N doubles. At N = 8,192 it is several GB (each 16 × 8,192 × 8,192 FP16 matrix is 2 GB, and the naive code holds more than one).
* `sdpa-auto` and `sdpa-mem-efficient` peak memory grows about **2×** per doubling (only Q, K, V, O), and they are several times faster than naive at N = 4,096-8,192.
* `sdpa-flash` usually prints "not available on this GPU" on a T4. PyTorch's FlashAttention kernel needs a newer GPU (Ampere or later); the T4 uses the memory-efficient kernel instead.
* `max diff vs naive` is about 1e-3: FP16 rounding, not an approximation.

**What to notice:**

* The FLOPs are the same for naive and fused. The difference in time is HBM traffic and kernel count.
* Run it on an L4 or A100 (rented). `sdpa-flash` becomes available and is usually the fastest.
* Try N = 16,384 with naive. On a 16 GB T4 it runs out of memory. SDPA does not.

---

## 4. CUDA graphs

### Picture it

Every evening the same dinner service runs. Instead of writing hundreds of cards each time, the head chef writes them once and laminates the whole set. During service the head chef hands over the laminated set with one gesture. The catch: a laminated set is for a fixed number of guests. Make sets for 1, 2, 4, 8 and 16 guests. A party of 5 uses the set for 8, and 3 places stay empty.

![CUDA graphs: one recording per batch size](../assets/boards/inference/inf-kernels-graph-buckets.png)

### What a CUDA graph is

A **CUDA graph** is a recorded sequence of kernel launches (with their arguments and memory addresses). You **capture** it once by running the work in capture mode. After that, one call **replays** the whole sequence on the GPU, with almost no CPU work per kernel. The launch tax from section 1 disappears.

The limits come from "recorded":

* **Fixed shapes.** A graph captured for batch size 8 only runs batch size 8. To serve other sizes, capture several graphs and **pad** each batch up to the next captured size (a batch of 5 runs in the graph for 8, with 3 empty slots).
* **Fixed memory addresses.** Inputs must be copied into the same static buffers before each replay.
* **No CPU logic inside.** Anything that depends on values at runtime (Python `if` on a tensor value, a `.item()` call) can not be inside the graph.

### Why decode benefits most, at small batch

Decode steps are short and repeated thousands of times with the same shapes (batch size B, 1 new token each). That is the ideal case for capture. At small batch each kernel is short, so launch overhead is a large share of the step. At large batch and in prefill, kernels are long and the launch share is small.

### CUDA graphs in vLLM

vLLM captures CUDA graphs at startup for a list of batch sizes (for example 1, 2, 4, 8, 16, … up to a maximum). Attention with paged KV caches is hard to capture for every shape, so vLLM supports several modes in `--compilation-config`, field `cudagraph_mode`:

| Mode | What is captured | Notes from the vLLM docs |
|---|---|---|
| `NONE` | nothing | for debugging |
| `PIECEWISE` | everything except attention (attention runs eagerly between graph pieces) | needs piecewise compilation |
| `FULL` | the whole step, including attention | good for small models or short prompts |
| `FULL_DECODE_ONLY` | full graphs for pure-decode batches only | saves memory; suits decode instances in prefill/decode disaggregation |
| `FULL_AND_PIECEWISE` | full graphs for uniform decode, piecewise for everything else | usually fastest; most memory and longest capture; the default in recent V1 releases |

```bash
# default behaviour, made explicit
vllm serve Qwen/Qwen2.5-0.5B-Instruct --compilation-config '{"cudagraph_mode": "FULL_AND_PIECEWISE"}'
# no CUDA graphs and no torch.compile: fastest startup, slowest small-batch decode
vllm serve Qwen/Qwen2.5-0.5B-Instruct --enforce-eager
```

The **costs**, which you see in the startup log:

* **Memory.** Graphs need their own buffers. vLLM's docs note that graph memory "comes out of the KV cache". Compare `GPU KV cache size: N tokens` with and without `--enforce-eager`.
* **Startup time.** Capture runs every graph size once, and torch.compile (section 5) runs before it. A line like `Graph capturing finished in X secs, took Y GiB` reports both costs. Expect tens of seconds to a few minutes in total, depending on the model and the number of sizes.
* **Padding waste.** A batch of 17 in a graph for 24 computes 7 empty slots.

The list of captured sizes is set in `CompilationConfig` (fields such as `cudagraph_capture_sizes` and `max_cudagraph_capture_size` in recent releases; the docs also describe separate decode and prefill capture sizes). The names change between versions, so check `vllm serve --help` and the CUDA graphs design doc for your version before you tune them.

`--enforce-eager` turns off CUDA graphs (and torch.compile). Use it for debugging, for very fast startup in autoscaling tests, or when memory is extremely tight. Do not use it in production latency tests without saying so.

SGLang has the same ideas with its own flags (decode and prefill CUDA graph settings and `--enable-torch-compile`). Run `python3 -m sglang.launch_server --help` for the current names.

### In real products

* **vLLM startup.** When you run `vllm serve`, the log shows torch.compile time and a line like `Graph capturing finished in X secs, took Y GiB`. Those seconds and GiB are the price of CUDA graphs and torch.compile. The tokens/s you get afterwards is the payoff.

> 🙋 **Question:** *"If CUDA graphs are so good, why does vLLM not capture every batch size from 1 to 1,024?"*
>
> Each captured size costs capture time at startup and graph memory that comes out of the KV cache. 1,024 graphs would take minutes to capture and cost KV cache space that serves real users. Above a few hundred sequences per step, kernels are long enough that launch overhead is small anyway, so vLLM runs those batches without a full graph. Engines capture a sparse list of sizes and pad up to the next one.

---

## 5. torch.compile basics

### Picture it

A new chef reads the whole recipe book before service. The chef finds steps that can share one card, writes new, smarter cards, and notes the conditions ("this card works for 8 guests with these pans"). If service changes (a new party size), the chef rewrites the cards. If a recipe step is unreadable, the chef stops, does that step by hand, and starts a new card after it.

### How it works

`torch.compile` turns a PyTorch function or model into optimized code without hand-written kernels. Three parts do the work:

1. **TorchDynamo** captures the graph. It hooks into Python's frame evaluation, watches the PyTorch operations your code runs, and records them as an **FX graph**. It also records **guards**: conditions (shapes, dtypes, some Python values) under which the captured graph stays valid. If a guard fails on a later call (for example a new shape), Dynamo **recompiles**.
2. **AOTAutograd** traces the backward pass ahead of time. It matters for training; for inference it mostly passes the forward graph on.
3. **TorchInductor** is the default compiler backend. It fuses operations, plans memory, and generates code: **Triton** kernels on GPU (C++/OpenMP on CPU). Matmuls usually still go to cuBLAS or CUTLASS, sometimes with fused epilogues.

### Graph breaks

When Dynamo meets code it can not trace, it ends the current graph, runs that code in normal Python, and starts a new graph after it. That is a **graph break**. Common causes: `print()` of a tensor, `.item()` or `.tolist()` followed by Python control flow on the value, calls into libraries that Dynamo does not understand, and some in-place tricks. Each break means fewer fusions and more launches.

Find them:

```bash
TORCH_LOGS="graph_breaks" python my_script.py        # print every break and its reason
```

```python
import torch._dynamo
print(torch._dynamo.explain(my_fn)(example_input))   # graph count, break count, reasons
```

### Modes

* `torch.compile(model)`: default; fusion and code generation.
* `torch.compile(model, mode="reduce-overhead")`: also uses **CUDA graphs** to cut launch overhead. Good for small batches.
* `torch.compile(model, mode="max-autotune")`: tries many kernel configurations (and CUDA graphs) to find the fastest; long compile time.

> 🙋 **Question:** *"Are torch.compile and CUDA graphs the same thing?"*
>
> No. They solve two different problems. torch.compile changes **which kernels run**: it fuses operations, so there are fewer and better kernels. CUDA graphs change **how kernels are launched**: the same kernels run, but one replay call replaces hundreds of launches. They combine well. `mode="reduce-overhead"` does both, and vLLM compiles first and then captures graphs of the compiled code.

### torch.compile in vLLM

vLLM compiles the model with torch.compile at startup, splits the graph at attention (so attention can use its own kernels), and then captures CUDA graphs over the compiled pieces. It saves the compiled artifacts in a cache directory on disk (under `~/.cache/vllm` by default), so the second start of the same model and settings is faster. In autoscaling, keep that cache on a persistent volume, or each new replica pays the full compile time during a traffic spike.

### 🧪 Try it yourself: fusion with torch.compile, and count the kernels

**☁️ GPU** · free Google Colab T4 · 10 minutes.

```python
# compile_fusion.py: eager vs torch.compile, and how many GPU kernels run
import torch, torch.nn.functional as F
from torch.profiler import profile, ProfilerActivity

dev, dt = "cuda", torch.float16
x = torch.randn(4096, 4096, device=dev, dtype=dt)
W = torch.randn(4096, 4096, device=dev, dtype=dt) / 64
b = torch.randn(4096, device=dev, dtype=dt)

def block(x):
    y = x @ W                 # kernel 1: matmul (cuBLAS)
    y = y + b                 # kernel 2: read y, add bias, write y
    return F.gelu(y)          # kernel 3: read y, GELU, write y

def chain(x):                 # only element-wise ops: eager = one kernel (one HBM round trip) per op
    return F.gelu(x + b) * 0.5 + torch.sigmoid(x)

def ms(fn, reps=50):
    for _ in range(3): fn(x)                     # warm-up (the first compiled call compiles)
    torch.cuda.synchronize()
    a, z = torch.cuda.Event(enable_timing=True), torch.cuda.Event(enable_timing=True)
    a.record()
    for _ in range(reps): fn(x)
    z.record(); torch.cuda.synchronize()
    return a.elapsed_time(z) / reps

def kernels(fn):
    fn(x); torch.cuda.synchronize()
    with profile(activities=[ProfilerActivity.CUDA]) as prof:
        fn(x); torch.cuda.synchronize()
    names = [e.name for e in prof.events() if e.device_type == torch.autograd.DeviceType.CUDA]
    return names

for label, f in [("matmul+bias+gelu", block), ("element-wise chain", chain)]:
    c = torch.compile(f)
    for name, fn in [("eager", f), ("torch.compile", c)]:
        ks = kernels(fn)
        print(f"{label:18s} {name:13s} {ms(fn):7.3f} ms  {len(ks)} kernels: {[k[:38] for k in ks]}")
    print(f"{label:18s} same result: {torch.allclose(f(x), c(x), atol=1e-2, rtol=1e-2)}")
```

Expected output shape (the first compiled call takes several seconds because it compiles; that time is not in `ms`):

* `matmul+bias+gelu`: eager runs about 3 kernels (a GEMM kernel, an element-wise add, a GELU). Compiled runs about 2 (a GEMM, sometimes with the bias fused in, and one Triton kernel with a name like `triton_poi_fused_...`). Time improves a little, because the matmul dominates.
* `element-wise chain`: eager runs about 5 kernels (add, gelu, mul, sigmoid, add). Compiled runs **1** fused Triton kernel, and the time drops several times, because the tensor goes through HBM once instead of five times.
* `same result: True` for both.

**What to notice:**

* Kernel names tell you who wrote them: names with `gemm` come from cuBLAS, names that start with `triton_` come from Inductor.
* Add `print(x.sum().item())` inside `chain`, and run with `TORCH_LOGS="graph_breaks"`. You see the break, and the fused kernel splits into pieces.
* Try `torch.compile(f, mode="reduce-overhead")` on the small `launch_overhead.py` loop from section 1. It applies CUDA graphs for you.

### 🧪 Try it yourself: vLLM with and without CUDA graphs

**☁️ GPU** · free Google Colab T4, or a rented L4 · about 40 minutes.

This lab shows the effect on a real engine. A small model makes the effect large. It is the same experiment that solves the Kettle router mystery.

**Hardware:** Colab T4 (free). vLLM supports compute capability 7.5 (T4) and up. The T4 has no BF16, so pass `--dtype half`. The vLLM wheels need a recent CUDA driver. If `pip install vllm` fails on Colab, rent an L4 24 GB and drop `--dtype half`. An L4 costs about $0.40-0.80/hour (approximate for late 2026; check the current price).

In Colab, open **Terminal** from the left panel and paste the lines there, or put `!` in front of each line in a code cell (`!nohup vllm serve ... &` keeps the server running). Wait for `Application startup complete` in the log before you start the benchmark.

```bash
pip install vllm
# Run A: default (torch.compile + CUDA graphs). In Colab, start it in the background:
nohup vllm serve Qwen/Qwen2.5-0.5B-Instruct --dtype half --max-model-len 2048 --port 8000 > graphs.log 2>&1 &
# wait until the log shows the server is up, then:
for C in 1 32; do
  vllm bench serve --backend openai --base-url http://localhost:8000 --endpoint /v1/completions \
    --model Qwen/Qwen2.5-0.5B-Instruct --dataset-name random --random-input-len 256 --random-output-len 256 \
    --ignore-eos --num-prompts $((C*8 > 32 ? C*8 : 32)) --max-concurrency $C --percentile-metrics ttft,tpot,itl
done
grep -E "Graph capturing|KV cache size|torch.compile|init engine" graphs.log
pkill -f "vllm serve"

# Run B: eager (no CUDA graphs, no torch.compile)
nohup vllm serve Qwen/Qwen2.5-0.5B-Instruct --dtype half --max-model-len 2048 --port 8000 --enforce-eager > eager.log 2>&1 &
# same bench loop, then:
grep -E "KV cache size|init engine" eager.log
```

Expected shape:

* **TPOT at concurrency 1:** clearly lower with graphs (often 2× or more for a 0.5B model; it depends on the CPU, and Colab CPUs are slow, which makes eager worse).
* **TPOT at concurrency 32:** the gap shrinks. Kernels are longer, so launches matter less.
* **Startup:** the eager server is ready sooner. The graph log has a `Graph capturing finished in X secs, took Y GiB` line.
* **KV cache size:** slightly larger in eager mode, because no memory goes to graphs.

**What to notice:**

* Write down all three costs and the benefit: startup seconds, GiB, KV cache tokens, and TPOT at concurrency 1 and 32. That is a complete trade-off, not a slogan.
* Repeat with a 7B model on an L4 (`Qwen/Qwen2.5-7B-Instruct`, `--max-model-len 4096`). The TPOT gain at concurrency 1 is much smaller, because each kernel now reads much more data. This matches the table in section 1.

---

## 6. Putting it together in a real decode step

### Picture it

One decode step is one dinner service. The head chef picks the guests, hands over one laminated set of cards, and the cooks run every fused card in order, with specialist cooks for the sauce (attention) and packed ingredients (quantized weights).

Here is one decode step of a 7B model in vLLM at batch 16, with the techniques from this lesson and the last two lessons ([Lesson 8](quantization.md), [Lesson 9](speculative-decoding.md)):

```
CPU (vLLM scheduler) picks 16 requests, copies their token IDs into the static input buffer
  -> ONE CUDA graph replay (captured for batch 16):
       per layer:  fused_add_rms_norm -> QKV GEMM (AWQ Marlin kernel, INT4 weights)
                   -> rotary_embedding -> paged decode attention (FlashInfer / FA, FP8 KV cache)
                   -> O-proj GEMM -> fused_add_rms_norm -> gate/up GEMM -> silu_and_mul -> down GEMM
  -> sampler -> 16 new tokens (or more with speculative decoding)
CPU streams the tokens to 16 HTTP clients
```

Each item maps to a measurable choice: the quantization method (memory, decode speed), the KV cache dtype (concurrency), the attention backend (long-context speed), CUDA graphs (small-batch latency), and speculation (tokens per pass).

> 🙋 **Question:** *"Do I need to write CUDA kernels to work as an inference engineer?"*
>
> For most platform and serving roles, no. You must know **which** kernel runs, **why** it is fast or slow (bytes moved, launches, fusion), and **how to measure** it (profiler traces, startup logs, benchmarks). Kernel engineering is a specialty on top. Many teams write their kernels in Triton or use libraries like FlashInfer and CUTLASS. [Lesson 15: GPU Programming](gpu-programming.md) gives you enough to read a Triton kernel and a profiler trace, which is what interviewers usually expect.

> 🙋 **Question:** *"My profiler trace shows the GPU busy only 40% of the time during decode. Is the GPU too slow?"*
>
> The opposite. The GPU is waiting. Gaps between kernels mean the CPU can not launch work fast enough (launch-bound), or the scheduler does Python work between steps. Check that CUDA graphs are on (no `--enforce-eager`), check that the batch size is inside the captured sizes, and look for CPU work between steps (tokenization, logits processing, structured-output grammar). This is why vLLM V1 moved the API server and the engine core into separate processes ([Lesson 5: vLLM Deep Dive](vllm.md)).

---

## Production reality

* **Defaults are good.** vLLM picks the attention backend, compiles, and captures graphs automatically. Change these only with a benchmark that shows a gain.
* **Startup time is an autoscaling cost.** A new replica that needs 2-5 minutes (model download + weights load + torch.compile + graph capture) is useless for a traffic spike that lasts 3 minutes. Keep the compile cache on a persistent volume, pre-pull model weights, and keep warm replicas.
* **Memory accounting.** Graph memory and the torch.compile workspace come out of the KV cache. The startup log is your source of truth.
* **Correctness incidents.** Kernel bugs exist: a new attention backend or a new FP8 kernel can change outputs. Run your eval set (the rinne-style harness in [Lesson 8: Quantization](quantization.md)) after every engine upgrade, not only after model changes.
* **Hardware specific.** FA3 is for Hopper, FA4 and FlashInfer's TRT-LLM paths for Blackwell, FA2 for Ampere; T4 falls back to other kernels. The same flags give different speeds on different GPUs. Always state the GPU next to a number.

---

## How the story ends

You remove `--enforce-eager` from the router's start command and restart it. The startup log now shows torch.compile time and a `Graph capturing finished in X secs, took Y GiB` line. You copy both into your notes, with the `GPU KV cache size` before and after.

* **The router.** The profiler trace no longer shows white gaps. One CUDA graph replay replaces about 300 launches per step. For a 0.5B model the launch time (about 1.5 ms) was larger than the weight read (about 0.3 ms on an H100), so TPOT at concurrency 1 drops a lot: the lab shows 2× or more for a 0.5B model. You now know the price too: tens of seconds to a few minutes of startup, and some GiB taken from the KV cache. For a router that restarts rarely, that price is small.
* **The long prompts.** The startup log shows that vLLM picked a FlashAttention-style backend. It never writes the 1.1 TB score matrix; it keeps a running max and sum per row, so its extra memory grows with N, not N². You also check one trap: Kettle Help now uses `--kv-cache-dtype fp8` from Lesson 8, so its backend must read FP8 KV (FlashInfer, Triton or FA3/FA4). FlashAttention 2 can not.

You add one rule to the team runbook: "Never ship `--enforce-eager` to production without a benchmark row that says so. Always copy the attention backend name into the benchmark notes."

---

## 🛠️ Build it

Add a "kernels" section to your benchmark repo (the Part 3 project repo, next to the [quantization matrix](quantization.md)) with three small tables. Each row states GPU, PyTorch / vLLM version and dtype.

**Table 1: attention, naive vs fused** (from `attn_bench.py`)

| N | naive ms | naive peak MiB | SDPA (auto) ms | SDPA peak MiB | backend chosen | speedup |
|---|---|---|---|---|---|---|
| 512 … 8,192 | | | | | | |

Chart: peak memory vs N on log-log axes, naive vs SDPA. The slopes (2 vs 1) are O(N²) vs O(N) in one picture.

**Table 2: launches and fusion** (from `launch_overhead.py` and `compile_fusion.py`)

| Test | eager | compiled / graph | kernels eager → compiled | speedup |
|---|---|---|---|---|
| 400 tiny kernels | | | 400 → 1 replay | |
| matmul + bias + GELU | | | | |
| element-wise chain | | | | |

**Table 3: vLLM CUDA graphs** (from the vLLM lab)

| Mode | Startup to ready (s) | Graph memory (GiB) | KV cache tokens | TPOT p50 c=1 (ms) | TPOT p50 c=32 (ms) |
|---|---|---|---|---|---|
| default (graphs) | | | | | |
| `--enforce-eager` | | | | | |

Write one conclusion per table, with the cell it comes from. Example: "On a T4, CUDA graphs cut TPOT at c=1 from __ to __ ms for Qwen2.5-0.5B at a cost of __ s startup and __ GiB (= __ KV tokens)."

---

## ✅ Check yourself

1. What is a kernel, and why does a 0.5B model on an H100 at batch 1 benefit more from CUDA graphs than an 8B model on an L4?
<details><summary>Answer</summary>
A kernel is one GPU function started by one launch from the CPU. The 0.5B model reads about 1 GB per step, about 0.3 ms on an H100, but it runs about 300 kernels at about 5 µs of launch each (about 1.5 ms). Launches dominate, so removing them (CUDA graph replay) gives a big gain. The 8B model on an L4 reads 16 GB at 300 GB/s (about 54 ms per step), so 2 ms of launches is a small share.
</details>

2. Why is FlashAttention exact, and why does it use O(N) extra memory?
<details><summary>Answer</summary>
It computes the same formula. The online softmax keeps a running max and sum per row and rescales earlier partial results by exp(m_old − m_new) when a larger max appears, which is an exact algebraic rewrite. It stores only the running max and sum (2 values per query row) and the output, never the N × N score matrix, so extra memory is O(N).
</details>

3. FlashAttention does slightly more FLOPs than standard attention in training. Why is it still faster?
<details><summary>Answer</summary>
Attention at these sizes is limited by HBM traffic, not FLOPs. Standard attention writes and reads the N × N matrices S and P. FlashAttention keeps tiles in SRAM and, in the backward pass, recomputes S from Q and K instead of reading a stored copy. More math, far fewer bytes; on a bandwidth-limited GPU, bytes decide the time.
</details>

4. Name three costs of CUDA graphs in vLLM and where you see them.
<details><summary>Answer</summary>
(1) Startup time: the "Graph capturing finished in X secs" log line (plus torch.compile time before it). (2) GPU memory taken from the KV cache: the "took Y GiB" part, and a smaller "GPU KV cache size" than with --enforce-eager. (3) Padding waste: batches run in the next captured size. Also: only fixed shapes, so non-captured sizes run without full graphs.
</details>

5. What is a graph break in torch.compile, and how do you find one?
<details><summary>Answer</summary>
TorchDynamo stops the captured graph when it meets code it can not trace (for example .item() with Python control flow, print of a tensor, unsupported library calls), runs that code in Python, and starts a new graph. It reduces fusion and adds launches. Find breaks with TORCH_LOGS="graph_breaks" or torch._dynamo.explain(fn)(inputs).
</details>

6. Why does fusing "add + GELU + multiply" give a bigger speedup than fusing "matmul + bias"?
<details><summary>Answer</summary>
Element-wise ops are memory-bound: their time is the HBM read and write of the tensor. Three separate kernels move the tensor through HBM three times; fused, once, so the time drops about 3×. A matmul is compute-heavy; fusing the bias into it removes one small memory pass from a step that the matmul's FLOPs dominate.
</details>

7. You enable `--kv-cache-dtype fp8` on an A100 and vLLM fails to start or picks a different attention backend. Why?
<details><summary>Answer</summary>
Not every attention backend reads an FP8 KV cache. Per the vLLM docs, FlashAttention 2 (the FA version for Ampere) does not support FP8 KV, while FlashInfer and Triton backends do. vLLM must select (or you must force with --attention-backend) a backend that supports FP8 KV on that GPU.
</details>

---

## 🎯 Interview angle

* **"Explain FlashAttention."** Shape: "Standard attention materializes the N × N scores in HBM and is limited by memory traffic. FlashAttention tiles Q, K and V into SRAM, computes scores block by block, and uses online softmax (running max and sum with rescaling) so it never stores the full matrix. It is exact, uses O(N) extra memory, and is faster because it moves far fewer bytes. FA2 improved work partitioning; FA3 uses Hopper's async copies, warp specialization and FP8."
* **"Why does decode need different attention kernels than prefill?"** "Prefill is N queries against N keys: compute-heavy, FlashAttention shines. Decode is one query per sequence against a long paged KV cache: a bandwidth problem. Decode kernels split the KV along the sequence (split-KV, FlashDecoding style) so all SMs read in parallel, and they read paged blocks."
* **"What are CUDA graphs and when do they matter?"** "Capture a sequence of kernel launches once, replay with one call. They remove CPU launch overhead, which dominates small-batch decode of small models on fast GPUs. Costs: fixed shapes (capture per batch size, pad), memory taken from the KV cache, startup time. In vLLM, `--enforce-eager` turns them off."
* **"What does torch.compile do?"** "Dynamo captures an FX graph with guards, Inductor fuses ops and generates Triton kernels. Wins come from fusion (memory-bound ops) and, with reduce-overhead, CUDA graphs. Watch for graph breaks and recompiles on new shapes."
* **"A small model's latency is bad on an H100, and GPU utilization is low. What do you check?"** "Launch-bound: CUDA graphs on? Batch size inside the captured sizes? CPU work between steps? Then a profiler trace to see the gaps."

---

## 📚 Go deeper

* Dao, Fu, Ermon, Rudra, Ré, **"FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness"** (NeurIPS 2022), arXiv:2205.14135.
* Dao, **"FlashAttention-2: Faster Attention with Better Parallelism and Work Partitioning"** (2023), arXiv:2307.08691.
* Shah, Bikshandi, Zhang, Thakkar, Ramani, Dao, **"FlashAttention-3: Fast and Accurate Attention with Asynchrony and Low-precision"** (2024), arXiv:2407.08608.
* Milakov, Gimelshein, **"Online normalizer calculation for softmax"** (2018), arXiv:1805.02867.
* Dao et al., **"Flash-Decoding for long-context inference"** (blog post, 2023), the split-KV idea for decode.
* Ye et al., **"FlashInfer: Efficient and Customizable Attention Engine for LLM Inference Serving"** (2025), arXiv:2501.01005.
* Ansel et al., **"PyTorch 2: Faster Machine Learning Through Dynamic Python Bytecode Transformation and Graph Compilation"** (ASPLOS 2024): TorchDynamo and TorchInductor.
* PyTorch docs: **"torch.compile"** tutorial and **"Accelerating PyTorch with CUDA Graphs"** (PyTorch blog, 2021).
* NVIDIA CUDA Programming Guide, section **"CUDA Graphs"**.
* vLLM docs: **CUDA Graphs** design page (https://docs.vllm.ai/en/latest/design/cuda_graphs/), **Attention Backend Feature Support** (https://docs.vllm.ai/en/latest/design/attention_backends/), and the **torch.compile integration** design page.
* Horace He, **"Making Deep Learning Go Brrrr From First Principles"** (blog post, 2022): compute-bound vs memory-bound vs overhead-bound, the best short read on this whole lesson.
