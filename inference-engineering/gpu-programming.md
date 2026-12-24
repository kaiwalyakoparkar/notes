# Lesson 15: PyTorch, CUDA & Triton Basics

**Part 5: Going deeper** · about 8-10 hours (4 h reading, 4-6 h labs) · [previous lesson](capstone-router.md) · [next lesson](tensorrt-and-distributed.md)

> **Back to:** [GPU Basics & the Roofline](gpu-basics.md) explains HBM bandwidth, FLOPS and why decode is memory-bound. [FlashAttention, CUDA Graphs, torch.compile](kernels.md) names the optimisations. This lesson goes one level lower: what a tensor is in memory, how a GPU runs your code, how to read a profiler trace, and how to write your own kernel.

## The story

Kettle now runs well. The router from the Part 4 capstone is live, and the dashboards are green. You decide to apply for a senior role at a model lab, to see how good you have become.

The first technical interview starts with one sentence: *"Write a fused softmax in Triton and tell me why it is faster."* You know what vLLM does. You do not yet know what happens **under** vLLM: how a GPU really runs one line of PyTorch.

On the same day, a teammate shows you a test script. It runs Kettle's small 0.5B helper model on an H100 at 30 tokens/s. The roofline (the speed limit set by memory bandwidth and compute) from [Lesson 3](gpu-basics.md) says approx 3,000 tokens/s is possible. Is the GPU broken? No. The GPU waits for Python. Only a profiler trace (a timeline of what the CPU and GPU did) shows this.

This lesson takes you one level below the serving engine. You learn PyTorch tensors and async execution, the CUDA model of threads, warps and blocks, the GPU memory levels, the profilers, and your first Triton kernels on a free Colab GPU. At the end you answer the interviewer, and you explain the 30 tokens/s.

![The 30 tokens/s mystery](../assets/boards/inference/inf-gpu-programming-story.png)

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| Tensor | a block of numbers in memory plus a note that says how to read it | a shelf of jars plus a reading guide |
| Stride | how many numbers to skip to get to the next row or column | "next row = jump 4 jars" |
| View | a new reading guide for the same numbers; nothing is copied | a second guide for the same shelf |
| dtype | the size and format of each number (for example 2 bytes for BF16) | the size of each jar |
| Kernel | one small program that runs on the GPU | one kitchen ticket |
| Launch overhead | the CPU time needed to send one kernel to the GPU | the time the waiter needs to write one ticket |
| CUDA stream | the queue of kernels that the GPU runs in order | the ticket rail above the stove |
| Synchronize | make the CPU wait until the GPU has finished its queue | the waiter waits at the pass until the dish is ready |
| Thread | one copy of the kernel, working on one small piece of the data | one cook |
| Warp | 32 threads that do the same instruction at the same time | a row of 32 cooks who must chop together |
| Block | a group of warps that run on one SM and share fast memory | one tray of work for one station |
| SM (streaming multiprocessor) | one hardware work unit of the GPU; an H100 has 132 | one cooking station with its own counter |
| Shared memory | small, very fast memory inside one SM | the counter next to the station |
| Coalesced read | 32 threads read neighbouring bytes, so one memory trip serves them all | one full tray from the pantry, not 32 trips for one spoon |
| Profiler | a tool that records what the CPU and GPU did over time | CCTV for the kitchen |
| Triton | a Python-like language to write GPU kernels for one block of data | a recipe card for one tray, not for each cook |

## What you will be able to do

- Explain what a PyTorch tensor is in memory (pointer, shape, strides, dtype, device) and why `.contiguous()` sometimes costs a copy.
- Explain threads, warps, blocks, grids and SMs, and map them to a real GPU (H100, T4).
- Time GPU code correctly, and explain why a timer without `torch.cuda.synchronize()` gives a wrong number.
- Capture a decode-step trace with `torch.profiler`, open it in Perfetto, and say if the step is launch-bound, memory-bound or compute-bound.
- Write, test and benchmark two Triton kernels (vector add and fused softmax) on a free Colab GPU.

---

## Why an inference engineer needs this layer

**Picture it.** So far you learned how fast the chef cooks and how far the pantry is. This lesson is about the **kitchen tickets**: who writes them, how they queue, and how the cooks share the work.

You do not need to write CUDA (NVIDIA's language for GPU programs) to run vLLM. But when a number looks wrong, the answer is almost always at this layer. Interviewers at model labs and GPU clouds know this. They ask "why is this kernel slow?" more often than "what is attention?".

Here is the stack under one `vllm serve` call. A GEMM is a big matrix multiply; cuBLAS is NVIDIA's library of fast GEMM kernels:

```text
your request (HTTP, OpenAI API)
  └── vLLM scheduler (Python)          <- vllm.md
        └── model code (PyTorch)        <- this page, part 1
              └── kernels: cuBLAS GEMMs, FlashAttention, Triton kernels, custom CUDA
                    └── CUDA runtime: streams, launches, graphs   <- this page, part 2
                          └── GPU: SMs, warps, registers, shared memory, HBM   <- this page, part 3
```

Real example (the one from the story): an engineer sees 30 tokens/s for a 0.5B model on an H100. The roofline from [GPU Basics](gpu-basics.md) says approx 3,000 tokens/s is possible (1 GB of weights, 3.35 TB/s). The GPU is not slow. The GPU waits for Python to launch the next kernel. You can only see this in a profiler trace. This lesson teaches you to see it.

Kitchen version: the chef can cook a dish in seconds. But if the waiter writes tickets slowly, the chef stands still most of the night.

---

## Section 1: PyTorch internals for inference people

### A tensor is a pointer plus a description

**Picture it.** Think of one long shelf of numbered jars. The jars never move. A tensor is that shelf plus a small reading guide: "start here, read 4 jars as one row, then go to the next row". A second guide can read the same jars in a different order, with no jar moved.

![A tensor is a shelf of jars plus a reading guide](../assets/boards/inference/inf-gpu-programming-strides.png)

**How it works.** A **tensor** is a block of memory plus metadata (a small description) that says how to read it. The metadata has five parts:

| Part | Meaning | Example |
|---|---|---|
| data pointer | where the bytes start | address in HBM, CPU RAM or Mac unified memory |
| shape | size of each dimension | `(3, 4)` |
| strides | how many elements to jump to move one step in each dimension | `(4, 1)` |
| dtype | how many bytes per element and how to read them | `torch.bfloat16` = 2 bytes |
| device | which memory the bytes live in | `cpu`, `cuda:0`, `mps` |

**Strides** are the important part. For a `(3, 4)` tensor stored row by row, the strides are `(4, 1)`. To move one row down, jump 4 elements. To move one column right, jump 1 element.

A transpose does **not** move any data. It only swaps the strides. The result is a **view**: a new description of the same bytes.

```text
memory:   [ 0  1  2  3  4  5  6  7  8  9 10 11 ]

x (3x4), strides (4,1)        x.t() (4x3), strides (1,4)
 0  1  2  3                    0  4  8
 4  5  6  7                    1  5  9
 8  9 10 11                    2  6 10
                               3  7 11
neighbours in a row are       neighbours in a row are
1 element apart (fast)        4 elements apart (strided)
```

A tensor is **contiguous** when its rows sit next to each other in memory, in order. Many kernels need contiguous input. If you give them a view, PyTorch calls `.contiguous()`, which **copies** the data. In model code, a hidden `.contiguous()` in a hot loop can cost more time than the maths.

### 🧪 Try it yourself: strides, views and a strided copy

💻 **Mac** (Apple silicon, uses the MPS backend; also runs on CPU). Needs only `torch`.

```bash
uv run --python 3.12 --with torch python strides_demo.py   # or: pip install torch && python strides_demo.py
```

```python
# strides_demo.py
import time, torch

x = torch.arange(12, dtype=torch.float32).reshape(3, 4)
print("shape", tuple(x.shape), "stride", x.stride(), "contiguous", x.is_contiguous())
t = x.t()                                   # transpose: no copy, only new strides
print("x.t() shape", tuple(t.shape), "stride", t.stride(), "contiguous", t.is_contiguous())
print("same memory?", t.data_ptr() == x.data_ptr())
print("bytes per element:", x.element_size(), "| bf16:", torch.empty(1, dtype=torch.bfloat16).element_size())

dev = "mps" if torch.backends.mps.is_available() else "cpu"
sync = torch.mps.synchronize if dev == "mps" else (lambda: None)
big = torch.randn(8192, 8192, device=dev)    # 256 MB of fp32

def bench(fn, n=10):
    fn(); sync()
    t0 = time.perf_counter()
    for _ in range(n): fn()
    sync()
    return (time.perf_counter() - t0) / n

gb = 2 * big.numel() * big.element_size() / 1e9   # read + write
a = bench(lambda: big.clone())
b = bench(lambda: big.t().contiguous())
print(f"{dev}: copy rows in order : {a*1e3:6.1f} ms  {gb/a:6.0f} GB/s")
print(f"{dev}: copy transposed    : {b*1e3:6.1f} ms  {gb/b:6.0f} GB/s")
```

Expected output (measured on an Apple silicon Mac, Dec 2026; your GB/s depend on the chip):

```text
shape (3, 4) stride (4, 1) contiguous True
x.t() shape (4, 3) stride (1, 4) contiguous False
same memory? True
bytes per element: 4 | bf16: 2
mps: copy rows in order :    2.8 ms     192 GB/s
mps: copy transposed    :    4.3 ms     126 GB/s
```

**What to notice:**

- `x.t()` has the same `data_ptr` as `x`. A transpose is free until something needs contiguous data.
- The transposed copy moves the same bytes but reaches approx 35% less bandwidth (approx 1.5 times the time). It reads memory with a stride, so many bytes in each memory transaction are not used. Section 3 explains this ("coalesced access").
- The plain copy speed (approx 192 GB/s here) is the memory bandwidth you can really use on this machine. Compare it with your chip's spec sheet.

### dtypes: bytes decide speed

**Picture it.** Each number sits in a jar. A smaller jar means more jars per trip from the pantry. The chef reads every jar of the recipe book once per token, so jar size sets the speed.

For decode, every weight is read once per step. So **bytes per element is the speed knob**. You saw this in [Quantization](quantization.md). Here is the table at the PyTorch level:

| dtype | Bytes | PyTorch name | Where you meet it |
|---|---|---|---|
| FP32 | 4 | `torch.float32` | default for new tensors, too big for serving |
| BF16 | 2 | `torch.bfloat16` | default for LLM weights (same range as FP32, less precision) |
| FP16 | 2 | `torch.float16` | older GPUs (T4, V100) that have no fast BF16 |
| FP8 | 1 | `torch.float8_e4m3fn`, `torch.float8_e5m2` | Ada (L4, L40S, RTX 4090) and Hopper/Blackwell (H100/H200/B200) weights and KV cache |
| INT8 | 1 | `torch.int8` | W8A8 quantization |
| INT4 | 0.5 | packed into `int32` or `uint8` | AWQ/GPTQ weights; a custom kernel unpacks them |

Real example: a free Colab T4 has no fast BF16 support (it is a 2018 Turing GPU). If you load Qwen in `bfloat16` on a T4, it runs, but slowly or with fallbacks. Use `float16` on a T4. On an H100, use `bfloat16` or FP8.

### Devices and the cost of `.to("cuda")`

**Picture it.** The GPU's own memory (HBM) is the pantry next to the stove. CPU RAM is a warehouse across the street. The road between them (the PCIe bus) is narrow. Bringing a full recipe book over that road takes a long time.

A **device** is the memory the bytes live in. Moving a tensor between devices is a copy over a bus. The bus is much slower than HBM. NVLink is NVIDIA's fast direct cable between GPUs; PCIe is the normal slot that connects a GPU to the CPU:

| Path | Approx bandwidth | Time to move 16 GB (Llama-3.1-8B in BF16) |
|---|---|---|
| HBM3 inside an H100 | ~3,350 GB/s | ~5 ms |
| NVLink 4 GPU to GPU (H100, one direction) | ~450 GB/s | ~36 ms |
| PCIe Gen5 x16 CPU to GPU (one direction) | ~64 GB/s theoretical, ~50 real | ~0.3 s |
| PCIe Gen4 x16 (A100, L4, many cloud boxes) | ~32 GB/s theoretical, ~25 real | ~0.6 s |
| NVMe SSD to CPU RAM | ~3-7 GB/s | ~2-5 s |

This is why model loading takes seconds to minutes (see [TensorRT-LLM & Distributed Serving](tensorrt-and-distributed.md)). It is also why "KV cache offload to CPU" is only useful if the data comes back much less often than it is used.

### The dispatcher: why one PyTorch op costs microseconds of CPU

**Picture it.** Every ticket goes through a front desk first. The desk checks the order: which kitchen (CPU, NVIDIA GPU or Mac GPU), which jar size, do we need to keep notes for training? Then it sends the ticket to the right cook. The check is fast, but it is not free, and it happens for every ticket.

When you write `y = x + 1`, PyTorch does not add numbers in Python. It sends the call to the **dispatcher**. The dispatcher is a lookup table in C++. It reads the tensor's device, dtype and flags (for example "autograd needed?"; autograd is the bookkeeping PyTorch does for training). Then it picks the right kernel: a CUDA kernel for `cuda`, a Metal kernel for `mps`, a CPU loop for `cpu`.

```text
x + 1
  -> Python binding
  -> dispatcher: keys = {Autograd?, CUDA, bfloat16}
       -> autograd layer (skipped under torch.inference_mode())
       -> CUDA backend: pick add kernel for bf16
  -> launch the kernel on the current CUDA stream  (returns at once)
```

Each step costs CPU time (microseconds, µs: millionths of a second). In eager PyTorch, one op costs approx 5-10 µs of CPU work, even if the GPU work takes 2 µs. This is **launch overhead**.

Do the arithmetic for one decode step of Llama-3.1-8B (32 layers):

```text
kernels per layer (eager, unfused)   ~ 15-25   (norms, 3-4 GEMMs, rotary, attention, activation, adds)
kernels per step                     ~ 32 x 20 = ~640
CPU cost per step                    ~ 640 x 5 us = ~3.2 ms
GPU cost per step at batch 1         ~ 16 GB / 3.35 TB/s = ~4.8 ms   (H100)
```

The CPU overhead is close to the GPU work. For a 0.5B model the GPU work is approx 0.3 ms, so the CPU overhead is 10 times larger. That is why serving engines use **CUDA graphs** (record all launches once, replay them with one call) and **fused kernels** (fewer, bigger kernels). See [kernels.md](kernels.md).

Two cheap habits remove some of the overhead:

- Wrap inference code in `with torch.inference_mode():`. It turns off autograd tracking, so the dispatcher skips that layer and no graph for backprop is stored.
- Avoid Python work between ops in the hot loop (no `.item()`, no `print`, no list building per token). Each `.item()` forces a sync, explained next.

### Eager mode, streams and async execution

**Picture it.** The waiter (Python) pins tickets on a rail and walks away at once. The cooks (the GPU) take tickets from the rail in order, later. If you stop your stopwatch when the waiter walks away, you time the waiter, not the cooking.

PyTorch runs in **eager mode** by default: each line runs when Python reaches it. But "runs" means "is queued". A CUDA kernel launch only puts the kernel in a queue called a **CUDA stream**. The call returns to Python at once. The GPU runs the queue in order, later.

![The CPU only queues work](../assets/boards/inference/inf-gpu-programming-async.png)

This is good for speed: Python can queue kernel 6 while the GPU still runs kernel 2. It is bad for naive timing. If you read the clock after the loop, you measure how fast Python queued the work, not how fast the GPU did it.

Some calls force the CPU to wait for the GPU. They are **synchronization points**:

- `torch.cuda.synchronize()` (wait for all queued work)
- `tensor.item()`, `tensor.tolist()`, `print(tensor)` on a GPU tensor (the CPU needs the value)
- `.cpu()` / `.to("cpu")` (copy back)
- some ops whose output size depends on data, for example `torch.nonzero`

Real example: in a sampler, `if next_token.item() == eos_id:` runs once per token. It forces one sync per step, so the CPU cannot queue step N+1 while step N runs. vLLM and SGLang avoid this kind of per-token sync, or overlap it with the next step's scheduling.

### 🧪 Try it yourself: the fake 3,861 TFLOP/s

💻 **Mac** (MPS). The same lesson applies to `cuda` with `torch.cuda.synchronize()`.

```python
# async_demo.py
import time, torch
dev = "mps" if torch.backends.mps.is_available() else "cpu"
a = torch.randn(4096, 4096, device=dev)
b = torch.randn(4096, 4096, device=dev)
for _ in range(3):                      # warm-up: first calls pay setup costs
    a @ b
if dev == "mps": torch.mps.synchronize()

t0 = time.perf_counter()
for _ in range(20):
    c = a @ b
t1 = time.perf_counter()                # CPU has only queued the work
if dev == "mps": torch.mps.synchronize()
t2 = time.perf_counter()                # now the GPU has really finished

flops = 2 * 4096**3 * 20
print(f"device={dev}")
print(f"without sync: {(t1-t0)*1e3:8.1f} ms  -> looks like {flops/(t1-t0)/1e12:6.1f} TFLOP/s (fake)")
print(f"with sync:    {(t2-t0)*1e3:8.1f} ms  -> real      {flops/(t2-t0)/1e12:6.1f} TFLOP/s")
```

Measured output (Apple silicon Mac, Dec 2026):

```text
device=mps
without sync:      0.7 ms  -> looks like 3861.5 TFLOP/s (fake)
with sync:       439.3 ms  -> real         6.3 TFLOP/s
```

**What to notice:**

- 3,861 TFLOP/s is approx 4 times an H100. A laptop cannot do that. The number is only the speed of Python putting 20 tickets on the rail.
- The real number (approx 6 TFLOP/s in FP32) is plausible for a Mac GPU.
- Every benchmark in this section ([first-benchmark.md](first-benchmark.md), the Triton labs below) synchronizes before it reads the clock. If a blog shows a speed-up that is too good, check this first.

On NVIDIA GPUs, the clean way to time one region is CUDA events:

```python
start, end = torch.cuda.Event(enable_timing=True), torch.cuda.Event(enable_timing=True)
start.record()
y = model(x)
end.record()
torch.cuda.synchronize()          # wait until 'end' has happened on the GPU
print(f"{start.elapsed_time(end):.2f} ms")   # GPU time between the two events
```

> 🙋 **Question:** *"If launches are async, why is my GPU still idle between kernels in the trace?"*
>
> Because the queue ran empty. The GPU is faster than Python at small kernels. If one kernel takes 3 µs on the GPU and Python needs 8 µs to launch the next one, the GPU waits 5 µs every time. Async execution only helps when the CPU stays **ahead** of the GPU. Big batches (longer kernels) and CUDA graphs (one launch for hundreds of kernels) keep the CPU ahead.

---

## Section 2: the CUDA programming model

### Threads, warps, blocks, grids, SMs

**Picture it.** A big order comes in: "add these two lists of 67 million numbers". One cook cannot do it alone. The head chef splits the order into trays, gives each tray to a station, and each station has rows of 32 cooks who work in step. Every cook reads a small card: "you are cook 5 on tray 3, so you do item 773".

**How it works.** A **kernel** is a function that runs on the GPU. When you launch it, you do not say "run this once". You say "run this on N threads at the same time". The GPU groups those threads in a fixed hierarchy:

![Who does the work: threads, warps, blocks, grid](../assets/boards/inference/inf-gpu-programming-hierarchy.png)

| Level | What it is | Size | Real numbers |
|---|---|---|---|
| **Thread** | one copy of your kernel function, with its own registers | 1 | |
| **Warp** | 32 threads that run the same instruction at the same time | 32 (fixed on NVIDIA) | |
| **Block** (thread block, CTA) | a group of warps that run on one SM and can share fast memory | up to 1,024 threads | often 128-256 |
| **Grid** | all the blocks of one kernel launch | up to billions of threads | |
| **SM** (streaming multiprocessor) | the hardware unit that runs blocks | | H100 SXM: 132, A100: 108, L4: 58, T4: 40 |

Three rules matter for performance:

1. **The warp is the real unit of work.** The hardware issues one instruction for 32 threads. If threads in one warp take different branches of an `if`, the warp runs both branches one after the other, with half the threads idle each time. This is **warp divergence**.
2. **A block stays on one SM.** All threads in a block can use that SM's **shared memory** and wait for each other (`__syncthreads()`). Threads in different blocks cannot share memory or wait for each other inside one kernel.
3. **You need many warps per SM to hide memory latency.** A load from HBM takes hundreds of cycles. While one warp waits, the SM's schedulers switch to another warp that is ready. An H100 SM can hold up to 64 warps (2,048 threads). The share of that maximum you really use is **occupancy**.

Kitchen version: a thread is one cook. A warp is a row of 32 cooks who must chop at the same moment. A block is one tray of work given to one station. An SM is a station with its own counter (shared memory). The grid is the full order. While one row of cooks waits for the pantry, the station manager tells another row to work.

### The index arithmetic, in CUDA C

Every thread runs the same code. It finds its own piece of work from its block number and its thread number:

```cpp
// add.cu  - one thread adds one pair of numbers
__global__ void add(const float* x, const float* y, float* out, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;   // my global index
    if (i < n) out[i] = x[i] + y[i];                 // the guard: last block may be partly empty
}

// launch: 1M elements, 256 threads per block -> 4,096 blocks
int threads = 256;
int blocks  = (n + threads - 1) / threads;           // ceil division
add<<<blocks, threads>>>(x, y, out, n);
```

```text
blockDim.x = 256
block 0: threads 0..255   -> i = 0..255
block 1: threads 0..255   -> i = 256..511
...
block 4095                -> i = 1,048,320..1,048,575
```

The `if (i < n)` guard is important. If `n` is not a multiple of 256, the last block has threads with no work. Without the guard, they write past the end of the array. Triton calls the same idea a **mask**.

### 🧪 Try it yourself: your first CUDA kernel

☁️ **GPU**: free Google Colab T4 (Runtime → Change runtime type → T4 GPU). Colab images include `nvcc`.

Put this in a Colab cell:

```cpp
%%writefile add.cu
#include <cstdio>
#include <cuda_runtime.h>

__global__ void add(const float* x, const float* y, float* out, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) out[i] = x[i] + y[i];
}

int main() {
    int n = 1 << 26;                          // 67M floats = 256 MB per array
    size_t bytes = n * sizeof(float);
    float *x, *y, *out;
    cudaMalloc(&x, bytes); cudaMalloc(&y, bytes); cudaMalloc(&out, bytes);
    cudaMemset(x, 0, bytes); cudaMemset(y, 0, bytes);

    int threads = 256, blocks = (n + threads - 1) / threads;
    add<<<blocks, threads>>>(x, y, out, n);   // warm-up
    cudaEvent_t s, e; cudaEventCreate(&s); cudaEventCreate(&e);
    cudaEventRecord(s);
    for (int r = 0; r < 20; r++) add<<<blocks, threads>>>(x, y, out, n);
    cudaEventRecord(e); cudaEventSynchronize(e);
    float ms; cudaEventElapsedTime(&ms, s, e); ms /= 20;
    printf("blocks=%d threads/block=%d  time=%.3f ms  bandwidth=%.0f GB/s\n",
           blocks, threads, ms, 3.0 * bytes / ms / 1e6);
    return 0;
}
```

```bash
!nvcc -O3 -arch=sm_75 add.cu -o add && ./add
```

Expected output (approx; T4 spec is 320 GB/s of GDDR6):

```text
blocks=262144 threads/block=256  time=3.4 ms  bandwidth=235 GB/s
```

**What to notice:**

- The kernel reads 2 arrays and writes 1, so it moves 3 × 256 MB per run. It does one add per 12 bytes. Its arithmetic intensity is approx 0.08 FLOP/byte, far left on the roofline. It is purely memory-bound.
- You reach approx 70-80% of the spec bandwidth. Nobody reaches 100%. Treat approx 75-90% of spec as "good" for a memory-bound kernel.
- Change `threads` to 32 and to 1024. With 32 the time gets worse (too few warps per block to hide latency); 128-512 usually gives the same time. This is occupancy at work.
- `-arch=sm_75` is the T4's compute capability (NVIDIA's version number for a GPU generation). Use `sm_80` for A100, `sm_89` for L4/RTX 4090, `sm_90` for H100.

### Tensor Cores: the other kind of cook

So far each thread does one add. Matrix multiplies use **Tensor Cores**: special units that multiply small matrix tiles (for example 16×16 by 16×8) in one instruction, for one warp (or a group of warps) together. They give most of the "989 TFLOPS" on an H100. Plain FP32 maths on the normal cores (CUDA cores) is approx 67 TFLOPS on an H100 SXM, 15 times less.

That is why your GEMMs must be in BF16, FP16, FP8 or INT8 to be fast: Tensor Cores only take those types (and TF32). It is also why a T4 gives 65 TFLOPS in FP16 but only approx 8 TFLOPS in FP32.

> 🙋 **Question:** *"Do I need to write Tensor Core code by hand?"*
>
> Almost never. cuBLAS (behind `torch.matmul`), CUTLASS, FlashAttention and Triton's `tl.dot` use Tensor Cores for you. Your job as an inference engineer is to keep the inputs in a Tensor Core dtype, with shapes that are multiples of 8 or 16, and to keep enough work in each GEMM (batching) so the Tensor Cores are not idle.

---

## Section 3: the GPU memory model

**Picture it.** A cook keeps a few things in their hands (registers). The station has a small counter (shared memory). The kitchen has a side shelf that everyone shares (L2 cache). The big pantry is far away (HBM). Every step closer to the cook is smaller and faster. A good recipe walks to the pantry once, keeps everything on the counter, and walks back once.

**How it works.** The previous lessons treated the GPU as "cores plus HBM". In reality there are four levels of memory. Each level closer to the cores is smaller and much faster.

![GPU memory hierarchy](../assets/boards/inference/inf-gpu-programming-memory.png)

| Level | Scope | Size (H100 SXM) | Size (T4) | Approx latency | Who controls it |
|---|---|---|---|---|---|
| Registers | one thread | 256 KB per SM | 256 KB per SM | ~1 cycle | compiler |
| Shared memory / L1 | one block (one SM) | up to 228 KB per SM (256 KB combined with L1) | 64 KB per SM | ~20-30 cycles | you (CUDA `__shared__`, Triton does it for you) |
| L2 cache | whole GPU | 50 MB | 4 MB | ~200 cycles | hardware |
| HBM / global memory | whole GPU | 80 GB, ~3.35 TB/s | 16 GB GDDR6, ~320 GB/s | ~500+ cycles | you (`cudaMalloc`, PyTorch allocator) |

(Latencies are approx and vary by GPU generation. Use them to compare levels, not as exact values.)

The one rule from this table: **read from HBM once, keep the data close, do all the maths, write once.** Every fast kernel in this section follows it:

- **FlashAttention** loads tiles of Q, K and V into shared memory and never writes the N×N score matrix to HBM.
- **Fused RMSNorm** reads a row once, computes the mean square and the scale in registers, and writes once.
- **Quantized GEMM kernels** (AWQ, GPTQ, Marlin) read 4-bit weights from HBM and convert them to FP16 in registers, so HBM traffic stays at 4 bits per weight.

### Coalesced access

**Picture it.** The pantry only hands out full trays of 32 spoons. If the 32 cooks of a row each want the spoon next to their neighbour's, one tray serves them all. If each cook wants a spoon from a different shelf, the pantry sends up to 32 trays and 31 spoons on each tray go back unused.

![Coalesced reads](../assets/boards/inference/inf-gpu-programming-coalesced.png)

HBM is read in wide chunks (sectors of 32 bytes, cache lines of 128 bytes). When the 32 threads of a warp read 32 neighbouring 4-byte values, the hardware joins them into one 128-byte transaction. This is a **coalesced** read and it runs at full bandwidth.

When the 32 threads read values that are far apart (a strided read, like a column of a row-major matrix), the hardware needs up to 32 transactions and throws away most of each one. You saw this in the Mac lab: the transposed copy reached approx 35% less bandwidth (approx 1.5 times the time). On NVIDIA GPUs a badly strided kernel can be 5-10 times slower.

Real example: the KV cache layout in vLLM is chosen so that the attention kernel reads each block of keys with coalesced loads. A layout that is "logical" for humans (one token's keys for all heads next to each other) is not always the fastest for the kernel. When you read kernel code and see strange layouts like `[num_blocks, num_heads, head_size/x, block_size, x]`, the reason is coalescing.

### How this connects to the roofline

[GPU Basics](gpu-basics.md) gave you **arithmetic intensity** = FLOPs ÷ bytes moved from HBM. The memory hierarchy is how a kernel raises it. A GEMM that loads a 128×128 tile of A and B into shared memory once reuses each loaded value 128 times. So it does many FLOPs per HBM byte and becomes compute-bound. An elementwise add cannot reuse anything, so it stays memory-bound at any size.

```text
op                          FLOPs per byte (approx)   bound by
vector add (fp32)           0.08                      memory
softmax (fused, fp32)       ~1                        memory
decode GEMV, batch 1, bf16  ~1                        memory
prefill GEMM, 2k tokens     ~1,000                    compute
H100 ridge point            ~989 TFLOPS / 3.35 TB/s = ~295
```

---

## Section 4: profiling

**Picture it.** First you watch the whole kitchen on CCTV to see who stands still. Only then do you time one cook with a stopwatch.

![Profiling: find WHERE first, then ask WHY](../assets/boards/inference/inf-gpu-programming-profilers.png)

You cannot optimise what you cannot see. Two tools cover almost every case:

| Tool | Question it answers | Granularity | Cost |
|---|---|---|---|
| `torch.profiler` | Which ops and kernels take the time? Where is the GPU idle? | timeline of ops and kernels | free, in PyTorch, works on Colab |
| **Nsight Systems** (`nsys`) | What does the whole process do over time: CPU threads, CUDA API calls, kernels, memory copies, NCCL? | timeline, whole system | free, NVIDIA, best on a rented GPU |
| **Nsight Compute** (`ncu`) | Why is **this one kernel** slow? Memory-bound or compute-bound? Occupancy? Cache hit rate? | one kernel, hardware counters | free, NVIDIA, slow (replays the kernel many times) |

Use them in this order: `torch.profiler` or `nsys` first to find **which** kernel or gap matters, then `ncu` on that one kernel. Running `ncu` on a whole serving process is a common beginner mistake. It replays every kernel tens of times and the run takes hours.

(NCCL, in the table, is NVIDIA's library that moves data between GPUs. CUDA API calls are the CPU-side calls that launch kernels and copy memory.)

### 🧪 Try it yourself: profile a decode step and open it in Perfetto

☁️ **GPU**: free Colab T4. Needs `torch` and `transformers` (both pre-installed on Colab).

```python
# profile_decode.py
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from torch.profiler import profile, ProfilerActivity, record_function

name = "Qwen/Qwen2.5-0.5B-Instruct"          # 24 layers, ~1 GB in fp16
tok = AutoTokenizer.from_pretrained(name)
model = AutoModelForCausalLM.from_pretrained(name).half().cuda().eval()   # fp16: T4 has no fast bf16
ids = tok("Explain the KV cache in one paragraph.", return_tensors="pt").input_ids.cuda()

with torch.inference_mode():
    model.generate(ids, max_new_tokens=8, do_sample=False)           # warm-up
    torch.cuda.synchronize()
    with profile(activities=[ProfilerActivity.CPU, ProfilerActivity.CUDA]) as prof:
        with record_function("generate_32_tokens"):
            model.generate(ids, max_new_tokens=32, do_sample=False)
        torch.cuda.synchronize()

prof.export_chrome_trace("decode_trace.json")
print(prof.key_averages().table(sort_by="cuda_time_total", row_limit=12))
```

Then download `decode_trace.json` (Colab file panel) and drag it into **https://ui.perfetto.dev** (or `chrome://tracing`). Perfetto is a free trace viewer that runs in your browser.

Expected result (approx, T4, eager Hugging Face):

- The table shows GEMM kernels (names with `gemm`, `gemv` or `sm75_xmma`) at the top of CUDA time, then elementwise kernels (`mul`, `add`, `pow`, `rsqrt`, `silu`) and attention (`scaled_dot_product` or flash/efficient attention kernels).
- The trace shows 32 repeated "steps". The first step (prefill) is wider. Each decode step lasts approx 20-40 ms.
- The GPU row is mostly **empty**, with thin kernel slivers. The CPU row is full of `aten::` ops.

**What to notice:**

- Roofline check: 1 GB of fp16 weights ÷ 320 GB/s ≈ 3 ms per token is the memory-bound floor. If you measure approx 25 ms, the GPU works approx 10-15% of the time. The step is **launch-bound** (CPU-bound), not memory-bound.
- Count the kernels in one step: a few hundred. Multiply by approx 5-10 µs of CPU each and you get the step time. This is the arithmetic from Section 1, now on screen.
- Fix ideas you can test: `model.generation_config.cache_implementation = "static"` plus `torch.compile` (Hugging Face "static cache" recipe), or serve with vLLM, which uses CUDA graphs. Re-profile and compare the GPU-busy share.

### Reading a decode-step trace

A trace is a timeline. Each row is a thread or a CUDA stream. Each bar is an op or a kernel. Here is one transformer layer of a decode step as a trace shows it, sketched by hand:

```text
time ->
CPU   |aten::linear|aten::linear|aten::linear|rotary|sdpa  |aten::linear|add|rmsnorm|linear|linear|silu|mul|linear|add|
GPU   |  q_proj    | k  | v |   |rot|  |attn|       |o_proj|  |+|    |rms|  |gate   |up    |s|  |*| |down  | |+|
                                   ^ gap: GPU waits for the next launch

Same layer in vLLM with CUDA graphs and fused kernels:
CPU   |cudaGraphLaunch (whole step, all layers) ...........................................|
GPU   |rmsnorm+|qkv_proj (1 GEMM)|rope|paged_attn|o_proj|add+rmsnorm|gate_up (1 GEMM)|silu*mul|down|
       no gaps: the GPU runs back to back
```

Four questions turn a trace into a diagnosis:

1. **Is the GPU row full or full of gaps?** Gaps mean launch-bound or CPU-bound (scheduler, tokenizer, Python). Fix with CUDA graphs, bigger batches, less Python per step.
2. **Which kernels take the most time?** In decode at small batch, GEMMs (really GEMVs) should dominate, and their time should be close to bytes ÷ bandwidth. In long-context decode, attention grows and can dominate (it reads the whole KV cache).
3. **Is there a `cudaMemcpy` or `cudaStreamSynchronize` every step?** That is a sync point, often an `.item()` or a CPU-side sampler.
4. **In multi-GPU runs, how long are the NCCL kernels** (`ncclDevKernel_AllReduce...`)? If all-reduce takes 30% of the step, the interconnect is the limit (see [Multi-GPU & Disaggregation](parallelism.md)).

### Nsight Systems and Nsight Compute commands

☁️ **GPU**: rent any NVIDIA GPU (RunPod / Lambda / Vast.ai; an L4 or RTX 4090 is approx $0.3-0.8/h, late 2026, check current). Many cloud containers block hardware counters for `ncu`. If you see `ERR_NVGPUCTRPERM`, pick a provider or a "bare metal / full VM" option that allows profiling, or use `nsys` only.

```bash
# Whole-process timeline: CUDA API, kernels, NVTX ranges, OS runtime
nsys profile -t cuda,nvtx,osrt -o decode_nsys --force-overwrite true python profile_decode.py
nsys stats decode_nsys.nsys-rep          # text summary: top kernels, CUDA API time
# open decode_nsys.nsys-rep in the Nsight Systems GUI (free download, runs on a Mac)

# One kernel, deep: hardware counters for the first matching kernel
ncu --set full -k regex:gemv -c 1 -o gemv_report python profile_decode.py
# open gemv_report.ncu-rep in the Nsight Compute GUI
```

In the Nsight Compute report, read these sections first:

| Section | What to look at | What it tells you |
|---|---|---|
| GPU Speed Of Light | "Memory Throughput %" vs "Compute (SM) Throughput %" | which one is near the roof: that is your bound |
| Memory Workload Analysis | DRAM bandwidth, L2 hit rate | is the kernel reading HBM efficiently? |
| Occupancy | achieved vs theoretical occupancy | too few warps to hide latency? |
| Warp State Statistics | top stall reasons | for example "long scoreboard" = waiting for memory |

Real example: a decode GEMV at batch 1 shows approx 80-90% memory throughput and approx 5% compute throughput. That is a healthy memory-bound kernel. The only way to make it faster is to move fewer bytes (FP8 or INT4 weights) or to reuse each byte for more requests (bigger batch).

> 🙋 **Question:** *"Why does `nsys` show the kernels but `torch.profiler` already did that? Why two tools?"*
>
> `torch.profiler` sees what PyTorch sees. `nsys` sees the whole process and the OS: CPU threads that are not PyTorch (the vLLM scheduler, the tokenizer, the HTTP server), NCCL, memory copies, and NVTX ranges you add. In a real serving process, the slow part is often outside PyTorch. Use `torch.profiler` for model code, `nsys` for "why is the server slow?".

---

## Section 5: Triton basics

### Why Triton

**Picture it.** In CUDA you write instructions for **one cook**, and you also plan the trays, the counter space and the walks to the pantry yourself. In Triton you write one recipe card for **one tray**, and the compiler (a tool that turns your code into GPU instructions) plans the cooks and the counter for you.

**How it works.** Writing a fast CUDA kernel means you handle threads, warps, shared memory, coalescing and Tensor Core instructions by hand. **Triton** is a Python-based language and compiler from OpenAI. You write the kernel for **one block of data**, and the compiler handles threads, shared memory and vectorised loads.

Triton matters for inference engineers because:

- `torch.compile` generates Triton kernels for fused ops (see [kernels.md](kernels.md)). When you read its output, you read Triton.
- vLLM and SGLang contain Triton kernels (for example some attention, MoE and quantization kernels), because Triton also runs on AMD GPUs.
- It is the fastest way to prove an optimisation idea before somebody writes it in CUDA.

The mental model change from CUDA:

| CUDA | Triton |
|---|---|
| you write code for **one thread** | you write code for **one program** (one block of elements) |
| `blockIdx.x * blockDim.x + threadIdx.x` | `tl.program_id(0) * BLOCK_SIZE + tl.arange(0, BLOCK_SIZE)` |
| `if (i < n)` | `mask = offs < n` passed to `tl.load` / `tl.store` |
| you manage shared memory | the compiler does it |
| `<<<blocks, threads>>>` | `kernel[grid](...)` and `num_warps=` |

**`BLOCK_SIZE`** is how many elements one program handles. It must be a `tl.constexpr` (a compile-time constant) and a power of two. The compiler builds one version of the kernel per `BLOCK_SIZE`.

**Masks** handle the edge. If `n = 1,000` and `BLOCK_SIZE = 1,024`, the program loads 1,024 positions but the mask turns off the last 24.

> **Hardware note (Dec 2026):** recent Triton releases list NVIDIA compute capability 8.0+ (Ampere and newer) as officially supported. The free Colab T4 is compute capability 7.5. Simple FP32/FP16 kernels like the two below usually still compile and run on a T4, but this is not guaranteed by the Triton project. If you get a compile error on a T4, use a Colab L4 runtime (paid units) or rent an L4, A10 or RTX 4090 (approx $0.3-0.8/h, check current price).

### 🧪 Try it yourself: Triton vector add

☁️ **GPU**: Colab T4 (see the hardware note) or any rented NVIDIA GPU. Triton ships with PyTorch on Linux, so `import triton` works on Colab.

```python
# triton_add.py
import torch, triton
import triton.language as tl

@triton.jit
def add_kernel(x_ptr, y_ptr, out_ptr, n, BLOCK_SIZE: tl.constexpr):
    pid = tl.program_id(axis=0)                       # which block am I?
    offs = pid * BLOCK_SIZE + tl.arange(0, BLOCK_SIZE) # my BLOCK_SIZE element indices
    mask = offs < n                                    # guard the last, partial block
    x = tl.load(x_ptr + offs, mask=mask)
    y = tl.load(y_ptr + offs, mask=mask)
    tl.store(out_ptr + offs, x + y, mask=mask)

def add(x, y, block_size=1024):
    out = torch.empty_like(x)
    n = out.numel()
    grid = (triton.cdiv(n, block_size),)               # number of programs
    add_kernel[grid](x, y, out, n, BLOCK_SIZE=block_size)
    return out

# 1) correctness first
x = torch.rand(98_432, device="cuda"); y = torch.rand(98_432, device="cuda")
assert torch.allclose(add(x, y), x + y), "kernel is wrong"
print("correct")

# 2) then speed, across sizes and block sizes
for size in [2**16, 2**20, 2**24, 2**26]:
    x = torch.rand(size, device="cuda"); y = torch.rand(size, device="cuda")
    gb = 3 * x.numel() * x.element_size() / 1e9
    ms_torch = triton.testing.do_bench(lambda: x + y)
    row = f"n=2^{size.bit_length()-1:<3} torch {gb/ms_torch*1e3:6.0f} GB/s"
    for bs in [128, 1024, 4096]:
        ms = triton.testing.do_bench(lambda: add(x, y, bs))
        row += f" | triton BS={bs:<4} {gb/ms*1e3:6.0f} GB/s"
    print(row)
```

`triton.testing.do_bench` runs warm-ups, synchronizes and returns a time in milliseconds. It handles the async trap from Section 1.

Expected output (approx, T4; spec bandwidth 320 GB/s):

```text
correct
n=2^16  torch     40 GB/s | triton BS=128     35 GB/s | triton BS=1024    40 GB/s | triton BS=4096    38 GB/s
n=2^20  torch    200 GB/s | triton BS=128    170 GB/s | triton BS=1024   200 GB/s | triton BS=4096   195 GB/s
n=2^24  torch    240 GB/s | triton BS=128    200 GB/s | triton BS=1024   240 GB/s | triton BS=4096   240 GB/s
n=2^26  torch    245 GB/s | triton BS=128    210 GB/s | triton BS=1024   245 GB/s | triton BS=4096   245 GB/s
```

**What to notice:**

- Small sizes are slow for both. With 2^16 elements (768 KB of traffic) the kernel finishes in a few µs and the launch overhead dominates. Same story as a batch-1 decode step.
- At large sizes Triton matches PyTorch. Both reach approx 75% of spec bandwidth. A simple elementwise kernel cannot beat the memory wall; it can only reach it.
- Very small `BLOCK_SIZE` can be slower (more programs, less work per program). The best value is hardware-specific. Triton's `@triton.autotune` tries several and keeps the fastest.

### 🧪 Try it yourself: Triton fused softmax

Softmax (the step that turns a row of scores into probabilities that add up to 1) is the classic fusion example, and it is inside every attention layer. The unfused version in eager PyTorch launches several kernels. Each one reads its input from HBM and writes its output back.

![Kernel fusion: fewer walks to the pantry](../assets/boards/inference/inf-gpu-programming-fusion.png)

For an M × N matrix, the naive version reads approx 5MN and writes approx 3MN elements. The fused version reads MN and writes MN. Softmax is memory-bound, so 4 times less traffic can mean up to approx 4 times faster.

☁️ **GPU**: same as above.

```python
# triton_softmax.py
import torch, triton
import triton.language as tl

def naive_softmax(x):
    """Eager PyTorch, one kernel per line: each line is a round trip to HBM."""
    x_max = x.max(dim=1)[0]
    z = x - x_max[:, None]          # subtract the row max for numerical stability
    num = torch.exp(z)
    den = num.sum(dim=1)
    return num / den[:, None]

@triton.jit
def softmax_kernel(out_ptr, in_ptr, in_row_stride, out_row_stride, n_cols,
                   BLOCK_SIZE: tl.constexpr):
    row = tl.program_id(0)                               # one program = one row
    cols = tl.arange(0, BLOCK_SIZE)
    mask = cols < n_cols
    x = tl.load(in_ptr + row * in_row_stride + cols, mask=mask, other=-float("inf"))
    x = x - tl.max(x, axis=0)                            # everything below stays on-chip
    num = tl.exp(x)
    den = tl.sum(num, axis=0)
    tl.store(out_ptr + row * out_row_stride + cols, num / den, mask=mask)

def softmax(x):
    n_rows, n_cols = x.shape
    BLOCK_SIZE = triton.next_power_of_2(n_cols)          # whole row fits in one block
    num_warps = 4 if BLOCK_SIZE <= 2048 else (8 if BLOCK_SIZE <= 4096 else 16)
    y = torch.empty_like(x)
    softmax_kernel[(n_rows,)](y, x, x.stride(0), y.stride(0), n_cols,
                              BLOCK_SIZE=BLOCK_SIZE, num_warps=num_warps)
    return y

# correctness: odd column count, so the mask matters
x = torch.randn(1823, 781, device="cuda")
assert torch.allclose(softmax(x), torch.softmax(x, dim=1), atol=1e-6), "kernel is wrong"
print("correct")

print(f"{'N':>6} {'naive':>10} {'torch.softmax':>14} {'triton':>10}   (GB/s, counting 1 read + 1 write)")
for n_cols in [256, 1024, 4096, 8192]:
    x = torch.randn(4096, n_cols, device="cuda")
    gb = 2 * x.numel() * x.element_size() / 1e9
    res = [gb / triton.testing.do_bench(f) * 1e3
           for f in (lambda: naive_softmax(x), lambda: torch.softmax(x, dim=1), lambda: softmax(x))]
    print(f"{n_cols:>6} {res[0]:>10.0f} {res[1]:>14.0f} {res[2]:>10.0f}")
```

Expected output shape (approx, T4; your numbers vary):

```text
correct
     N      naive  torch.softmax     triton   (GB/s, counting 1 read + 1 write)
   256         50            200        210
  1024         60            230        240
  4096         60            230        235
  8192         60            220        200
```

**What to notice:**

- `naive_softmax` reaches only approx a quarter of the "useful" bandwidth. It moves approx 4 times more bytes than needed. This is the fusion lesson in one number.
- `torch.softmax` is already a fused kernel written by the PyTorch team. Your 15-line Triton kernel matches it. That is the point of Triton: near-expert speed with little code.
- At very large `N` the whole row no longer fits well in registers. Speed drops, and a real kernel would loop over the row in chunks. FlashAttention's **online softmax** solves exactly this: it computes the max and the sum chunk by chunk, so a row of any length fits.
- `other=-float("inf")` fills the masked positions. `exp(-inf) = 0`, so the padding adds nothing to the sum. A wrong fill value (for example 0) gives a wrong answer only when `N` is not a power of two. That is why the test uses 781 columns.

> 🙋 **Question:** *"If torch.softmax is already fused, why learn this?"*
>
> Because real models need fusions that PyTorch does not ship: RMSNorm plus residual add plus FP8 quantize in one kernel, a softmax with a special mask, a sampler that applies top-p and a grammar mask together. Each of these, written as separate PyTorch ops, costs several HBM round trips per layer per token. Serving engines are full of such custom fused kernels. Triton is how you write the first version.

---

## How this maps to the earlier lessons

Everything in Part 3 ("Making it faster") is one of the ideas from this lesson, applied with care:

| Earlier lesson | Technique | The idea from this lesson |
|---|---|---|
| [kernels.md](kernels.md) | FlashAttention | tiling into shared memory + fusion + online softmax: the N×N matrix never goes to HBM |
| [kernels.md](kernels.md) | CUDA graphs | remove launch overhead: one launch replays hundreds of kernels, no gaps in the trace |
| [kernels.md](kernels.md) | `torch.compile` | the compiler fuses elementwise ops and emits Triton kernels |
| [vllm.md](vllm.md) | PagedAttention kernel | attention reads KV blocks through a block table (an indirect, but still coalesced, load) |
| [quantization.md](quantization.md) | AWQ / GPTQ / Marlin kernels | read 4-bit weights from HBM, convert to FP16 in registers, feed Tensor Cores |
| [quantization.md](quantization.md) | FP8 KV cache | half the bytes per token read by every decode step |
| [gpu-basics.md](gpu-basics.md) | roofline | arithmetic intensity rises when data is reused from shared memory |
| [parallelism.md](parallelism.md) | tensor parallelism | NCCL all-reduce kernels appear in the trace; their share of step time is the cost of TP |

FlashAttention is "Triton softmax done well, for attention". Tri Dao's insight was not new maths. It was the memory hierarchy in Section 3: do the work in SRAM, and accept more FLOPs to move fewer bytes. Read the paper with this lesson open (see [papers.md](papers.md)).

---

## How the story ends

Back to the interview. You write the 15-line Triton softmax from the Triton section on the whiteboard. You say the mask out loud, and you explain the `other=-float("inf")` fill. Then you explain why it is faster, with numbers:

- Softmax is memory-bound: it does approx 1 FLOP per byte, far below the H100 ridge point of approx 295.
- The unfused eager version runs 5 kernels. It reads approx 5MN and writes approx 3MN elements, so approx 8MN in total.
- The fused kernel reads MN and writes MN: approx 4 times less traffic, so up to approx 4 times faster. On the T4 lab the naive version reached approx 50-60 GB/s and your Triton kernel approx 200-240 GB/s.
- The same idea, done chunk by chunk with an online softmax, is FlashAttention.

Then the 30 tokens/s mystery. You profile the script and open the trace in Perfetto. The GPU row is mostly empty, with thin kernel slivers. At 30 tokens/s one step takes approx 33 ms, but the GPU work in it adds up to well under 1 ms. The rest is Python: launching a few hundred kernels (approx 5-10 µs each in the best case), plus the Python code of the generate loop between them. The step is launch-bound (CPU-bound), not memory-bound. Serving the model with vLLM (CUDA graphs and fused kernels) fills the gaps. You give the interviewer one roofline number, one measured number and one trace. That is the answer shape model labs look for.

---

## 🛠️ Build it

Create `kernels-lab/` in your Part 3 repo (the quantization and kernels repo) or a new repo `gpu-basics-lab`:

```text
kernels-lab/
  README.md              # GPU model, driver, torch + triton versions, date, cost of the rented GPU
  strides_demo.py        # Mac: strides + transposed copy
  async_demo.py          # Mac: fake vs real TFLOP/s
  add.cu                 # CUDA vector add
  triton_add.py
  triton_softmax.py
  profile_decode.py      # trace + table
  results/
    add_bandwidth.csv
    softmax_bandwidth.csv
    decode_trace.json    # (or a screenshot of Perfetto)
  charts/
    softmax_gbps.png     # x = N columns, y = GB/s, 3 lines (naive, torch, triton), dashed line = spec bandwidth
```

Results table template:

| Kernel | Size | Time (ms) | Achieved GB/s | % of spec bandwidth | Notes |
|---|---|---|---|---|---|
| CUDA add | 2^26 fp32 | | | | |
| Triton add BS=1024 | 2^26 fp32 | | | | |
| naive softmax | 4096 × 4096 | | | | |
| Triton softmax | 4096 × 4096 | | | | |
| decode step, HF eager, Qwen2.5-0.5B | batch 1 | | (n/a) | GPU busy %: | launch-bound? |

Write one paragraph under the chart: "Fusion cut softmax HBM traffic by approx X times; measured speed-up Y times; the gap is because ...". Every claim gets a chart.

---

## ✅ Check yourself

1. A tensor has shape `(1024, 4096)` and strides `(1, 1024)`. Is it contiguous? What probably created it?
   <details><summary>Answer</summary>

   No. A contiguous row-major `(1024, 4096)` tensor has strides `(4096, 1)`. Strides `(1, 1024)` mean neighbours in a row are 1,024 elements apart. It is almost certainly the transpose (`.t()`) of a contiguous `(4096, 1024)` tensor. A kernel that needs contiguous input will copy it first.
   </details>

2. Your benchmark loop of 100 matmuls takes 1.2 ms on an H100 and you compute 4,000 TFLOP/s. What went wrong, and how do you fix it?
   <details><summary>Answer</summary>

   You timed the kernel launches, not the GPU work. CUDA launches are asynchronous. Call `torch.cuda.synchronize()` before reading the end time, or use `torch.cuda.Event(enable_timing=True)` pairs, or `triton.testing.do_bench`. The H100 peak is approx 989 dense BF16 TFLOPS, so any higher number is a bug.
   </details>

3. How many warps does a block of 256 threads have? Why do kernels rarely use blocks of 32 threads?
   <details><summary>Answer</summary>

   8 warps (256 ÷ 32). A block of 32 threads is one warp. An SM can hold only a limited number of blocks at once (for example 32 on H100), so tiny blocks limit the warps per SM. Then the SM has too few ready warps to switch to while others wait for memory, and memory latency is not hidden.
   </details>

4. A decode step of a 0.5B model on a T4 takes 25 ms. The weights are 1 GB in FP16. Is the step memory-bound? What do you expect to see in the trace?
   <details><summary>Answer</summary>

   No. The memory floor is approx 1 GB ÷ 320 GB/s ≈ 3 ms. 25 ms is approx 8 times slower, so the GPU is idle most of the time. The trace shows thin kernels with large gaps on the GPU row and a busy CPU row. The step is launch-bound. CUDA graphs or a serving engine (vLLM, SGLang) fix most of it.
   </details>

5. Why does the Triton softmax test use 781 columns and not 1,024?
   <details><summary>Answer</summary>

   To test the mask. With 1,024 columns, `BLOCK_SIZE` equals the row length and the mask does nothing. With 781, the kernel loads 1,024 positions and must turn off 243 of them. If the fill value or the mask is wrong, the test fails.
   </details>

6. When do you use Nsight Compute instead of Nsight Systems?
   <details><summary>Answer</summary>

   After you know which kernel matters. Nsight Systems gives the whole-process timeline (CPU threads, API calls, kernels, copies, NCCL) and shows where time goes. Nsight Compute replays one kernel with hardware counters and tells you why it is slow: memory vs compute throughput, occupancy, cache hit rates, stall reasons.
   </details>

7. Name two ways an inference kernel can become faster when it is already at 85% of HBM bandwidth.
   <details><summary>Answer</summary>

   It cannot get much faster by better code; it is at the memory roof. You must move fewer bytes per useful result: (1) smaller dtypes (FP8 or INT4 weights, FP8 KV cache), or (2) more reuse per byte (a bigger batch, so one weight read serves more requests). Fusion with the next op (to skip a write and a read) is a third way.
   </details>

---

## 🎯 Interview angle

Interviewers probe this layer to see if you can debug, not only configure. Common questions and a strong answer shape:

- **"Why is decode at batch 1 slow, and how do you prove it?"** Shape: roofline number first (weights ÷ bandwidth), then the measured number, then the trace. "Llama-3.1-8B BF16 is 16 GB; on an H100 that is approx 4.8 ms per token, approx 200 tokens/s ceiling. If I measure 60 tokens/s, I profile: gaps on the GPU row mean launch overhead, so I check CUDA graphs are on."
- **"What is a warp and why does divergence matter?"** 32 threads, one instruction at a time; branches run one after the other; keep branches uniform per warp (for example, sort or pad work so a warp sees similar lengths).
- **"Explain coalescing with an example from LLM serving."** KV cache layout chosen so that a warp reads neighbouring bytes; transposed reads waste most of each 128-byte transaction.
- **"Write a kernel."** Expect a vector add or a row softmax in Triton or CUDA on a whiteboard. Say the mask out loud, say why `BLOCK_SIZE` is a power of two, and say how you test with an odd size.
- **"How do you time GPU code?"** Warm-up, synchronize (or CUDA events), many repetitions, report median, report GB/s or TFLOP/s next to the hardware peak.

Strong candidates always give a number and compare it with the hardware limit. Weak candidates say "it is slow because GPUs are complicated".

---

## 📚 Go deeper

- *PyTorch internals*, Edward Z. Yang (blog, 2019): strides, the dispatcher, how a tensor is laid out. http://blog.ezyang.com/2019/05/pytorch-internals/
- *CUDA C++ Programming Guide*, NVIDIA: the programming model, memory hierarchy, compute capability tables. https://docs.nvidia.com/cuda/cuda-c-programming-guide/
- *CUDA C++ Best Practices Guide*, NVIDIA: coalescing, occupancy, shared memory.
- *Triton tutorials* (vector add, fused softmax, matrix multiplication, fused attention): https://triton-lang.org/main/getting-started/tutorials/index.html
- *PyTorch Profiler* recipe: https://pytorch.org/tutorials/recipes/recipes/profiler_recipe.html
- *Perfetto UI*: https://ui.perfetto.dev
- *Nsight Systems* and *Nsight Compute* user guides (NVIDIA docs).
- *Making Deep Learning Go Brrrr From First Principles*, Horace He (blog): compute-bound vs memory-bound vs overhead-bound, the best single read for this lesson. https://horace.io/brrr_intro.html
- *Programming Massively Parallel Processors*, Hwu, Kirk, El Hajj (book, 4th edition): the textbook if you want to write CUDA seriously.
- GPU MODE lectures and Discord (community): kernel-writing lectures, many on Triton and CUDA for LLMs.
