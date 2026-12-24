# Lesson 8: Quantization

**Part 3: Making it faster** · about 8 hours · [previous lesson](agent-workloads.md) · [next lesson](speculative-decoding.md)

> **You already know:** [Inference Engineering (intro)](../ai-engineering/inference.md#quantization) gave the one-paragraph version: fewer bits per weight, smaller and faster, a little rounding error. [Model Weights](../ai-engineering/model-weights.md) showed that memory = parameters × bytes. [Lesson 3: GPU Basics & the Roofline](gpu-basics.md) showed why decode waits on memory bandwidth. [Lesson 2: KV Cache Math](kv-cache.md) gave the bytes per token formula. [Lesson 4: Lab: Your First Benchmark](first-benchmark.md) gave you TTFT, TPOT and throughput numbers for BF16. This lesson makes those numbers move.

---

## The story

An email from the CTO arrives on a Monday: the GPU budget is cut. Kettle Help, the support chatbot, runs Qwen2.5-7B-Instruct on one H100 80 GB (about $2-3/hour). From now on it must run on one RTX 4090 or L4 with 24 GB (about $0.35-0.80/hour).

You do the memory sum from Lesson 2. The BF16 weights are 15.2 GB. After the weights and about 1.5 GB of overhead, only about 4.9 GB is left for the guests' notebooks (the KV cache). That is about 85,000 tokens: about 21 conversations of 4,000 tokens at once. Remember the dinner rush from Lesson 1? It does not fit.

In the team chat, one engineer writes: "Just use 4-bit. It is 4× smaller." Another engineer answers: "4-bit breaks quality. Customers will notice." Both sound sure. Neither has a number.

You decide to measure instead of argue. By the end of this lesson you will have one table, the **quantization matrix**, that shows memory, speed and quality for every format on the same card. That table settles the debate.

![The budget cut: same model, a smaller GPU](../assets/boards/inference/inf-quantization-story.png)

---

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| Quantization | Storing each number with fewer bits, so the model is smaller and faster to read | Vacuum-packing the ingredients so more fit on the shelf |
| Bit / number format | The rule that turns a group of 0s and 1s into a value | The marks on a ruler: more bits, more marks |
| BF16, FP16, FP8, FP4 | Floating-point formats with 16, 8 or 4 bits; fewer bits give fewer possible values | Rulers with fewer and fewer marks |
| INT8, INT4 | Whole-number formats with evenly spaced steps; a separate scale says what one step is worth | A ruler with even marks and a label "1 mark = 0.057" |
| Scale | The size of one step; it turns a stored small integer back into a real value | The label on the ruler |
| Outlier | One value much larger than its neighbours | One giant pumpkin in a box of peas |
| Group size | How many weights share one scale (for example 128) | How many items share one ruler |
| Activation | A value that flows between layers while the model runs | The half-cooked food passed from one cook to the next |
| Weight-only (W4A16) | Only the weights are small; the math still runs in 16-bit | Packed ingredients that the chef unpacks before cooking |
| W8A8 | Weights and activations are both 8-bit, so the math runs on 8-bit hardware | The chef also cooks with smaller pans, so cooking is faster too |
| Calibration set | A small sample of real text, used to see which weights matter most | A few test dishes cooked before the packing |
| GPTQ, AWQ | Two smart ways to round weights to 4 bits with little damage | Careful packers who protect the delicate ingredients |
| GGUF, k-quants | The one-file model format of llama.cpp and Ollama, and its family of 2-8-bit types | A ready-packed meal kit for home kitchens |
| FP8 KV cache | Storing each guest's notebook in 8 bits instead of 16 | Writing notes in smaller handwriting, so the notebook is half as thick |
| Perplexity | How surprised the model is by real text; lower is better | How often the taster says "I did not expect that" |
| Standard error | How much a score can move by chance alone | The wobble of a kitchen scale |

---

## What you will be able to do

* Read a model name like `Qwen2.5-7B-Instruct-AWQ`, `FP8-dynamic` or `Q4_K_M` and say the bits, the memory and the speed effect before you run it.
* Predict if a quantization method speeds up decode, prefill, both, or neither, and explain why with the roofline.
* Serve the same model as BF16, FP8, AWQ INT4, GPTQ INT4 and GGUF, and measure each one the same way.
* Prove the quality cost with perplexity, a task eval and your own holdout eval, with error bars.
* Build the Part 3 project: a quantization matrix with a quality-vs-speed chart and no handwaving.

---

## Why this lesson matters

Quantization is the most common optimization in production inference. You use quantized models every day, often without knowing it. Each section below shows where a real product uses the idea.

Kitchen version: quantization is **vacuum-packing the ingredients**. The pantry (HBM, the GPU's main memory) holds more, and each walk to the pantry carries more food. The cost is that some ingredients lose a little flavour. Your job in this lesson is to measure **how much flavour**, not to guess.

---

## 1. Number formats: how many bits per value

### Picture it

A number format is a ruler. A ruler with many marks measures finely. A ruler with few marks is light and small, but every length must snap to the nearest mark. BF16 is a fine ruler. INT4 is a ruler with only 16 marks.

![Number formats](../assets/boards/inference/inf-quantization-formats.png)

### How it works

A **number format** is the rule that turns a group of bits into a value. Every weight, activation and KV cache entry is stored in some format. Fewer bits mean less memory and less data to move, but fewer possible values.

A floating-point number has three parts:

* **Sign** (1 bit): plus or minus.
* **Exponent**: sets the **range**, that is, how large or how small the value can be.
* **Mantissa**: sets the **precision**, that is, how many fine steps there are between two powers of 2.

An integer format has no exponent. It has evenly spaced steps, and a separate **scale** (section 2) maps the steps to real values.

| Format | Bits | Layout | Largest value | Typical use | GPU support (tensor cores) |
|---|---|---|---|---|---|
| FP32 | 32 | 1 + 8 exp + 23 mant | ~3.4 × 10³⁸ | master weights in training, accumulators | all |
| BF16 | 16 | 1 + 8 + 7 | ~3.4 × 10³⁸ | default for training and serving | Ampere (A100) and newer |
| FP16 | 16 | 1 + 5 + 10 | 65,504 | serving on older GPUs (T4, V100) | Volta and newer |
| FP8 E4M3 | 8 | 1 + 4 + 3 | 448 | weights and activations (W8A8), KV cache | Ada (L4, RTX 4090), Hopper (H100), Blackwell |
| FP8 E5M2 | 8 | 1 + 5 + 2 | 57,344 | gradients; some KV cache setups | same as E4M3 |
| INT8 | 8 | integer | 127 (−128 to 127) | W8A8 (SmoothQuant), LLM.int8() | Turing and newer |
| INT4 | 4 | integer | 7 (−8 to 7), or 0 to 15 with a zero-point | weight-only (GPTQ, AWQ) | unpacked to FP16 by the kernel |
| FP4 E2M1 | 4 | 1 + 2 + 1 | 6 | MXFP4, NVFP4 on Blackwell | Blackwell (B200, RTX 5090) |

"Tensor cores" in the last column are the GPU's fast matrix-math units. A format is only fast when the tensor cores can do math in it directly.

Three facts in this table explain most production choices:

1. **BF16 has the same range as FP32.** Training spikes do not overflow, so BF16 replaced FP16 as the default.
2. **FP8 needs Ada, Hopper or Blackwell (NVIDIA GPU generations: L4/RTX 4090, H100, B200) for real FP8 math.** On an A100 (Ampere, the older generation), vLLM can still load FP8 weights. It runs them as weight-only (W8A16, see section 3) with Marlin kernels (fast INT4/FP8-weight matmul kernels that vLLM uses). You save memory, but you do not get the FP8 compute speed.
3. **FP4 E2M1 has only 8 magnitudes:** 0, 0.5, 1, 1.5, 2, 3, 4, 6. It works only because a scale is attached to every small block of values.

### MXFP4 and NVFP4: block-scaled 4-bit on Blackwell

Blackwell (NVIDIA's newest GPU family) tensor cores can multiply 4-bit floats directly. A B200 gives about 9 PFLOPS dense FP4, about 2× its FP8 rate (check the current spec sheet). Two block formats exist:

| | MXFP4 (OCP Microscaling standard) | NVFP4 (NVIDIA) |
|---|---|---|
| Element | FP4 E2M1 | FP4 E2M1 |
| Block size | 32 values | 16 values |
| Block scale | 8-bit power of two (E8M0) | FP8 E4M3 |
| Extra scale | none | one FP32 scale per tensor |
| Bits per value (approx) | 4 + 8/32 = 4.25 | 4 + 8/16 = 4.5 |
| Real example | gpt-oss MoE weights | NVIDIA's FP4 checkpoints for DeepSeek-R1 and Llama |

NVFP4 uses smaller blocks and a finer scale, so it usually loses less quality. MXFP4 is an open standard that AMD and others also support.

### In real products

* **gpt-oss-120b.** OpenAI ships the MoE weights in MXFP4 (4-bit). The 120B model fits on one 80 GB GPU.
* **NVIDIA's FP4 checkpoints** for DeepSeek-R1 and Llama use NVFP4 (see the table above).

> 🙋 **Question:** *"4-bit means only 16 possible values. How can a model with billions of different weights work with 16 values?"*
>
> Each group of weights gets its own scale. Group A (weights near ±0.01) uses 16 steps spread over ±0.01. Group B (weights near ±0.3) uses 16 steps spread over ±0.3. So the whole model has millions of different step sizes. Also, a neural network is robust to small noise. Each output is a sum over thousands of weight × input products, and independent rounding errors partly cancel. The dangerous errors are the large ones on the few weights that matter most. GPTQ and AWQ (section 4) exist to protect those few.

> 🙋 **Question:** *"Why is BF16 the default and not FP16? They are both 16 bits."*
>
> BF16 spends its bits on range (8 exponent bits, like FP32). FP16 spends them on precision (10 mantissa bits). In a large model, some activations reach values above 65,504, the FP16 maximum. In FP16 they become infinity and the output breaks. In BF16 they stay finite with a little less precision. The T4 GPU (free on Colab) has no BF16 support, so on a T4 you must use `--dtype half` (FP16) in vLLM. This is why some models give bad output on a T4.

---

## 2. Scales, zero-points and groups

### Picture it

You pack a box of peas with a ruler that has 16 marks. You set the marks so that the largest item just fits on the top mark. If the box holds only peas, the marks are close together and every pea gets a good measurement. Now put one giant pumpkin in the box. The marks must now stretch to the pumpkin. They are so far apart that every pea snaps to the 0 mark. One outlier destroyed the measurement of all its neighbours.

![Rounding to INT4: one big value ruins the ruler](../assets/boards/inference/inf-quantization-rounding.png)

### How it works

Quantization stores each weight as a small integer `q` and keeps a **scale** (the size of one step) and sometimes a **zero-point** (the integer that means 0.0).

```
store:   q = round(w / scale) + zero
use:     w ≈ scale × (q − zero)
```

### The numbers: four weights to INT4

Take four weights: `[0.12, −0.40, 0.05, 0.31]`. Use symmetric INT4 (steps −8 to 7, no zero-point, so `zero = 0`).

1. Find the largest absolute value: `0.40`.
2. Set the scale so that 0.40 maps to the top step 7: `scale = 0.40 / 7 = 0.0571`.
3. Divide and round: `0.12 / 0.0571 = 2.1 → 2`, `−0.40 → −7`, `0.05 / 0.0571 = 0.875 → 1`, `0.31 / 0.0571 = 5.43 → 5`.
4. Store `[2, −7, 1, 5]` (4 bits each) and one scale (16 bits).
5. To use them, multiply back: `[0.114, −0.400, 0.057, 0.286]`.
6. The errors are `[0.006, 0.000, −0.007, 0.024]`. They are small compared to the weights.

Now change one weight to an **outlier**: `[0.12, −0.40, 0.05, 3.10]`.

1. The largest absolute value is now `3.10`, so `scale = 3.10 / 7 = 0.443`.
2. Divide and round: `0.12 → 0`, `−0.40 → −1`, `0.05 → 0`, `3.10 → 7`.
3. Multiply back: `[0, −0.443, 0, 3.10]`.

The two small weights became **zero**. One outlier destroyed the information in its neighbours. This one effect explains why the field moved from one scale per tensor to one scale per small group, and why AWQ and SmoothQuant exist.

### Granularity: how many weights share one scale

Granularity means "how many weights share one ruler". One ruler for the whole matrix is cheap but coarse. One ruler per small group costs a little memory but measures much better.

![Scale granularity](../assets/boards/inference/inf-quantization-scales.png)

| Granularity | One scale per | Extra memory | Quality | Used by |
|---|---|---|---|---|
| Per-tensor | whole weight matrix | ~0 | worst: one outlier sets the step for all | simple FP8 activation scales |
| Per-channel | output row of the matrix | tiny | good for 8-bit | INT8 and FP8 weights |
| Per-token | each token's activation vector | computed at runtime | good for 8-bit activations | FP8 "dynamic" activations |
| Group-wise (g = 128) | 128 consecutive weights in a row | +16 bits / 128 = +0.125 bits per weight | needed for 4-bit | GPTQ, AWQ |
| Block (16 or 32) | 16 or 32 values | +0.25 to +0.5 bits per value | needed for FP4 | MXFP4, NVFP4, GGUF k-quants |

So "4-bit with group size 128" really costs about **4.16 bits per weight** (4 bits + a 16-bit scale per 128 + a 4-bit zero-point per 128 if asymmetric). Real model files are bigger again, because the embedding table (the word-to-vector lookup table) and the output layer (LM head) usually stay in 16-bit.

**Worked example: why the AWQ file for Qwen2.5-7B is 5.6 GB, not 3.8 GB.**

* Qwen2.5-7B has about 7.62 B parameters (check: the BF16 GGUF file is 15.24 GB, and 15.24 / 2 = 7.62 B).
* The embedding table and LM head are each `vocab 152,064 × hidden 3,584 = 545 M` parameters. They are not tied, so together that is 1.09 B parameters.
* The rest (the transformer layers) is 7.62 − 1.09 = 6.53 B parameters.
* Layers at INT4 with g = 128: 6.53 B × 4.16 bits / 8 = 3.40 GB.
* Embedding + LM head at FP16: 1.09 B × 2 bytes = 2.18 GB.
* Total ≈ 5.58 GB. The Hugging Face repo `Qwen/Qwen2.5-7B-Instruct-AWQ` is 5.58 GB. The arithmetic matches.

### In real products

* **DeepSeek-V3.** DeepSeek trained the model in FP8 and published FP8 weights. The scale for each 128 × 128 block of weights is stored next to the block. That is block granularity at datacenter scale.

### 🧪 Try it yourself: watch an outlier destroy a tensor

🧮 **Python on any laptop, no GPU** · 5 minutes.

This script quantizes a fake 4096 × 4096 weight matrix with 20 outliers. It compares per-tensor, per-channel and group-wise scales at INT8 and INT4.

```python
# quant_toy.py   (pip install numpy)
import numpy as np

rng = np.random.default_rng(0)
W = rng.normal(0, 0.02, size=(4096, 4096)).astype(np.float32)   # like one real layer
idx = rng.integers(0, W.size, 20)                                  # add 20 outliers
W.flat[idx] = rng.choice([-1, 1], 20) * rng.uniform(0.5, 1.0, 20)

def quant_sym(x, bits, axis=None):
    """Symmetric round-to-nearest. axis=None: one scale. axis=1 or 2: one scale per row/group."""
    qmax = 2 ** (bits - 1) - 1                                     # INT8 -> 127, INT4 -> 7
    amax = np.abs(x).max() if axis is None else np.abs(x).max(axis=axis, keepdims=True)
    scale = amax / qmax
    return np.clip(np.round(x / scale), -qmax - 1, qmax) * scale   # quantize, then de-quantize

def quant_group(x, bits, g=128):
    rows, cols = x.shape
    return quant_sym(x.reshape(rows, cols // g, g), bits, axis=2).reshape(rows, cols)

def report(name, Wq):
    rel = np.linalg.norm(W - Wq) / np.linalg.norm(W)
    zeroed = np.mean((Wq == 0) & (W != 0)) * 100
    print(f"{name:28s} rel. error {rel*100:6.2f}%   weights rounded to 0: {zeroed:5.1f}%")

for bits in (8, 4):
    report(f"INT{bits} per-tensor", quant_sym(W, bits))
    report(f"INT{bits} per-channel (row)", quant_sym(W, bits, axis=1))
    report(f"INT{bits} group-wise g=128", quant_group(W, bits))
```

Expected output (this exact seed):

```
INT8 per-tensor              rel. error  11.34%   weights rounded to 0:  15.6%
INT8 per-channel (row)       rel. error   1.05%   weights rounded to 0:   1.2%
INT8 group-wise g=128        rel. error   0.65%   weights rounded to 0:   0.9%
INT4 per-tensor              rel. error  99.85%   weights rounded to 0: 100.0%
INT4 per-channel (row)       rel. error  17.07%   weights rounded to 0:  21.8%
INT4 group-wise g=128        rel. error  11.78%   weights rounded to 0:  16.0%
```

**What to notice:**

* INT4 per-tensor sets **every normal weight to zero**. The scale is set by an outlier near 1.0, and one step (about 0.14) is 7× larger than a typical weight (0.02).
* Per-channel fixes most of the problem at INT8. Only the rows with an outlier suffer.
* At INT4, even group-wise has about 12% error. Round-to-nearest is not enough at 4 bits. This is the gap that GPTQ and AWQ close.
* Change `20` outliers to `0` and run again. Per-tensor becomes almost as good as per-channel. Outliers, not bit count alone, are the enemy.

---

## 3. Weight-only vs weight + activation quantization

### Picture it

Think back to the kitchen in Lesson 3. In decode the chef waits for the walk to the pantry. In prefill the chef is the bottleneck. Packing only the ingredients (weights) makes each walk shorter, so decode gets faster. It does nothing for a chef who is already busy cooking, so prefill does not get faster. To speed up the cooking itself, the chef must also cook with smaller pans: the math must run in 8 bits (W8A8).

![W4A16: decode vs prefill](../assets/boards/inference/inf-quantization-decode-prefill.png)

### How it works

The name of a scheme says what is quantized. **W** is the weight bits and **A** is the activation bits. An **activation** is a value that flows between layers during a forward pass (for example, the hidden vector of each token).

| Scheme | Weights | Activations | Matmul runs in | Main win | Example |
|---|---|---|---|---|---|
| W16A16 | BF16 | BF16 | BF16 tensor cores | baseline | `Qwen/Qwen2.5-7B-Instruct` |
| W8A16 | FP8 or INT8 | BF16 | BF16 (weights unpacked) | memory, decode speed | FP8 checkpoint on an A100 |
| W4A16 | INT4 (g = 128) | BF16 / FP16 | FP16 (weights unpacked) | memory, decode speed | AWQ, GPTQ |
| W8A8 FP8 | FP8 | FP8 | FP8 tensor cores | memory, decode **and** prefill | `RedHatAI/Qwen2.5-7B-Instruct-FP8-dynamic` on H100 / L4 / 4090 |
| W8A8 INT8 | INT8 | INT8 | INT8 tensor cores | same, on Ampere | SmoothQuant |
| W4A4 FP4 | FP4 | FP4 | FP4 tensor cores | everything, on Blackwell | NVFP4 checkpoints |

### Why weight-only INT4 speeds up decode

In decode, the GPU reads **every weight once per step** and does very little math with each weight. The chef waits on the pantry. If each weight is 4× smaller, each walk to the pantry is 4× shorter.

Worked example, Qwen2.5-7B on an RTX 4090 (~1,008 GB/s), batch 1:

| Version | Bytes read per decode step (weights only) | Ceiling = bandwidth ÷ bytes |
|---|---|---|
| BF16 | 15.2 GB | 1,008 / 15.2 ≈ **66 tokens/s** |
| FP8 | 8.7 GB | 1,008 / 8.7 ≈ **116 tokens/s** |
| AWQ INT4 | 5.6 GB | 1,008 / 5.6 ≈ **180 tokens/s** |
| GGUF Q4_K_M | 4.7 GB | 1,008 / 4.7 ≈ **214 tokens/s** |

These use the full file size. The embedding table (1.09 GB here) is not read in full per step: decode only gathers one row per token. So the real ceilings are a little higher: BF16 ≈ 14.1 GB → ~71 tokens/s, FP8 ≈ 7.6 GB → ~132, AWQ ≈ 4.5 GB → ~225.

Real engines reach roughly 60-85% of the ceiling. So expect INT4 decode to be about **2.5-3× faster** than BF16 at batch 1, not a clean 4×. The 16-bit LM head (1.09 GB, read every step), the KV cache reads and the unpack work take the rest.

### Why weight-only INT4 does not speed up prefill

In prefill, the GPU multiplies each weight by **thousands of tokens**. The chef is the bottleneck, not the pantry. A W4A16 kernel (the GPU function that does the matmul) reads the INT4 weight, unpacks it to FP16, and then does the FP16 matmul. The FLOPs are the same as BF16, plus the unpack work. So TTFT stays about the same, and at large batches it can be **worse** than BF16.

You can predict where the switch happens with the roofline from [Lesson 3: GPU Basics](gpu-basics.md). **Arithmetic intensity** is FLOPs per byte read from memory: how much cooking the chef does per item carried from the pantry.

* In decode at batch B, each BF16 weight (2 bytes) is used for 2 × B FLOPs. Intensity ≈ **B FLOP/byte**.
* With INT4 weights (0.5 bytes), the same FLOPs need 4× fewer bytes. Intensity ≈ **4B FLOP/byte**.
* H100 ridge point: 989 TFLOPS ÷ 3.35 TB/s ≈ **295 FLOP/byte**. Below the ridge you are memory-bound; above it you are compute-bound.
* BF16 decode stays memory-bound up to batch ≈ 295. INT4 decode becomes compute-bound at batch ≈ 295 / 4 ≈ **74**.

Above batch ≈ 74 on an H100, INT4 has no bandwidth advantage left, and the unpack work is pure cost. The Marlin INT4 kernel (used by vLLM for GPTQ and AWQ) reports a near-ideal ~4× speedup up to batch 16-32, with a smaller gain above that. This is the single most common interview question on quantization.

### Why W8A8 FP8 speeds up both

With FP8 weights **and** FP8 activations, the matmul itself runs on FP8 tensor cores. An H100 does about 1,979 dense FP8 TFLOPS vs 989 dense BF16 TFLOPS. Prefill gets up to 2× more compute, and decode reads half the bytes. This is why FP8 is the default serving format for large models on H100 and B200 fleets. vLLM's docs state up to 2× less memory and up to 1.6× more throughput for FP8 W8A8.

### In real products

* **Llama 3.1 405B.** At BF16 the weights are about 810 GB. One server with 8 × H100 80 GB has 640 GB. Meta published an FP8 version (about 405 GB) so that the model fits on one 8-GPU server.

> 🙋 **Question:** *"My INT4 model is 4× smaller than BF16. Why is tokens/s at concurrency 64 almost the same as BF16?"*
>
> By the pure roofline, INT4 should still win at concurrency 64 on an H100 (the INT4 crossover is about batch 74). Three real effects remove most of the gain. (1) The Marlin INT4 kernel is near-ideal only up to batch 16-32 (its README says so), and above that the unpack work and the kernel's efficiency eat the gain. (2) The KV cache reads do not shrink with INT4 weights. At 64 requests × ~1,150 tokens × 56 KiB for Qwen2.5-7B, that is about 4 GB per step, about as many bytes as the INT4 weights. (3) On a 4090 the ridge is lower (~164 FLOP/byte, so the INT4 crossover is at about batch 41). The real gain at high concurrency comes indirectly: INT4 weights leave **more memory for the KV cache**, so the server can hold more requests at once. Measure both effects separately: TPOT at concurrency 1, and throughput at concurrency 16 and 64.

---

## 4. The methods

### Picture it

All methods pack the same ingredients into the same small boxes. They differ in how careful the packer is. A fast packer rounds everything the same way (RTN). A careful packer fixes each mistake on the next item (GPTQ). Another careful packer finds the few delicate items first and protects them (AWQ).

All methods solve the same problem: round the weights (and sometimes activations) with as little damage as possible. They differ in how smart the rounding is.

### Round-to-nearest (RTN): the baseline

RTN is what the toy script did: compute a scale, divide, round. It needs no data and takes seconds. It works well at 8 bits per-channel. At 4 bits it loses visible quality, so the methods below exist.

### GPTQ: fix the error as you go

**GPTQ** (Frantar et al., 2022) quantizes one layer at a time with a small **calibration set** (typically 128 text samples of 2,048 tokens). The calibration set shows which inputs the layer really sees.

The idea in plain words:

1. Quantize one column of the weight matrix.
2. Measure the error this rounding causes on the calibration inputs.
3. Adjust the weights that are **not yet quantized** to cancel that error. The adjustment uses second-order information (the inverse Hessian, which tells how each weight affects the output).
4. Go to the next column and repeat.

Kitchen version: a cook rounds a recipe to whole spoons. When the salt is rounded down, the cook adds a little more of the soy sauce that is still to come, so the dish tastes the same.

Facts: GPTQ quantized a 175B model in about 4 GPU hours. Settings you see on model cards: `bits=4`, `group_size=128`, `desc_act=True` ("act-order": quantize the columns with the largest activations first, a little better quality, sometimes slower kernels). Tools: `GPTQModel`, `llm-compressor`. Official example: `Qwen/Qwen2.5-7B-Instruct-GPTQ-Int4`.

### AWQ: protect the 1% that matters

**AWQ** (Activation-aware Weight Quantization, Lin et al., MLSys 2024 best paper) starts from one observation. About 1% of the weight channels are **salient** (important): they multiply the largest activations, so their errors hurt the output most.

1. Run the calibration set and record the average activation size per input channel.
2. Multiply the salient weight channels by a scale `s > 1` before quantization, and divide the matching activations by `s`. The math result is the same.
3. The scaled-up weights now use more of the INT4 steps, so their relative rounding error is smaller.
4. Search `s` per layer to minimise the output error. No backpropagation, no weight reordering.

AWQ is fast (minutes to an hour for 7B), and it is less sensitive to the choice of calibration data than GPTQ. Official example: `Qwen/Qwen2.5-7B-Instruct-AWQ`.

### SmoothQuant: make activations easy to quantize

Weight-only methods leave activations in 16-bit. To get W8A8 INT8 (for INT8 tensor cores on an A100), the activations must also be 8-bit. Activations are harder: a few **channels** have values 100× larger than the rest.

**SmoothQuant** (Xiao et al., 2022) moves the difficulty from activations to weights. For each channel j, it divides the activation by a factor `s_j` and multiplies the matching weight by `s_j`:

```
s_j = max|X_j|^α / max|W_j|^(1−α)        typical α = 0.5
Y = X · W = (X / s) · (s · W)            same result, smoother X
```

After smoothing, both X and W are moderate, so both quantize well to INT8. The paper reports up to 1.56× speedup and 2× memory reduction on large models.

### FP8: dynamic vs static activation scales

FP8 is the simplest method that gives W8A8, because FP8 has an exponent and tolerates a wide range. Weights get a per-channel (or per-tensor) scale. The question is how to scale the **activations**:

| | Dynamic | Static |
|---|---|---|
| Activation scale | computed at runtime, per token, from the real values | computed once from a calibration set, then fixed |
| Calibration data | none | needed (a few hundred samples) |
| Risk | small extra cost per step | values above the calibrated range get clipped |
| Real example | `RedHatAI/Qwen2.5-7B-Instruct-FP8-dynamic` (per-channel weights, per-token activations) | per-tensor static FP8 checkpoints |

In vLLM, a pre-quantized FP8 checkpoint loads with no flag: vLLM reads the quantization config in the model files. vLLM can also quantize a BF16 model to FP8 when it loads (online mode, `--quantization fp8` in many releases; recent docs also name a `fp8_per_tensor` mode). Online mode uses per-tensor scales, and the docs say latency gains are limited in this mode. Run `vllm serve --help` on your version to see the exact choices.

### GGUF and k-quants: the llama.cpp world

**GGUF** is the single-file model format of llama.cpp (and so of Ollama and LM Studio). It stores weights, tokenizer and metadata in one file. Its quantization types are named `Q<bits>_<variant>`:

* `Q8_0`: blocks of 32 weights, one FP16 scale per block. 32 bytes + 2 bytes per 32 weights = **8.5 bits per weight**.
* `Q4_0`: blocks of 32, 4-bit values + FP16 scale = 4.5 bits per weight. Old and simple.
* **k-quants** (`Q2_K` to `Q6_K`): super-blocks of 256 weights split into sub-blocks. The sub-block scales are themselves quantized. Better quality per bit than `Q4_0`.
* `_S`, `_M`, `_L` suffix: small, medium, large **mix**. `Q4_K_M` stores most tensors as Q4_K, but keeps sensitive tensors (for example parts of `attn_v` and `ffn_down`) at Q6_K.
* **imatrix** (importance matrix): an optional calibration step, similar in spirit to AWQ, that tells the quantizer which weights matter. It helps most at 2-3 bits.

Real file sizes for `Qwen/Qwen2.5-7B-Instruct-GGUF` (7.62 B parameters):

| Type | File size | Bits per weight (file size × 8 ÷ params) |
|---|---|---|
| fp16 | 15.24 GB | 16.0 |
| Q8_0 | 8.10 GB | 8.5 |
| Q6_K | 6.25 GB | 6.6 |
| Q5_K_M | 5.44 GB | 5.7 |
| Q4_K_M | 4.68 GB | 4.9 |
| Q3_K_M | 3.81 GB | 4.0 |
| Q2_K | 3.02 GB | 3.2 |

GGUF kernels are tuned for CPUs, Apple silicon (Metal) and single-user use. On a datacenter GPU at high concurrency, vLLM or SGLang with AWQ, GPTQ or FP8 is usually much faster. vLLM can load some GGUF files, but its docs mark GGUF support as experimental. For the matrix, run GGUF rows in llama.cpp and say so in the table.

**In real products: your own local0 router.** The Qwen3 model that Ollama runs for local0 is a GGUF file. Most Ollama default tags are `Q4_K_M`, about 4.9 bits per weight. That is why an 8B model fits in a few GB of your Mac's memory.

### bitsandbytes: LLM.int8() and NF4

**bitsandbytes** is a library that quantizes a model **at load time** in Hugging Face Transformers. No calibration and no pre-quantized checkpoint are needed.

* **LLM.int8()** (Dettmers et al., 2022): INT8 weights with **outlier decomposition**. Activation features with a magnitude above 6.0 go through a separate FP16 matmul, the rest go through INT8. Good quality, but often slower than FP16.
* **NF4** (4-bit NormalFloat, from the QLoRA paper, 2023): the 16 levels are placed at the quantiles of a normal distribution, because trained weights are roughly normal. **Double quantization** also quantizes the scales. NF4 is the standard for **QLoRA fine-tuning** (see [Fine-tuning](../ai-engineering/fine-tuning.md)).

Use bitsandbytes for experiments and fine-tuning on one GPU. For serving, prefer AWQ, GPTQ or FP8 kernels, which are built for speed.

### The methods side by side

| Method | Bits | Calibration data | Time to quantize 7B (approx) | Best place to run | Choose it when |
|---|---|---|---|---|---|
| RTN | 8 (4 is risky) | no | seconds | anywhere | quick INT8 baseline |
| GPTQ | 4, 3, 8 | yes (~128 samples) | ~10-30 min on one GPU | vLLM / SGLang (Marlin kernels) | you want INT4 on any NVIDIA GPU |
| AWQ | 4 | yes, robust to choice | ~10-60 min | vLLM / SGLang (Marlin kernels) | you want INT4, low-batch latency |
| SmoothQuant | W8A8 INT8 | yes | minutes | INT8 tensor cores (A100) | A100 fleet, high throughput |
| FP8 dynamic | W8A8 FP8 | no | minutes | H100, L4, RTX 4090, B200 | default for modern GPUs |
| GGUF k-quants | 2-8 | optional (imatrix) | minutes on CPU | llama.cpp, Ollama, Macs | local, edge, CPU, Apple silicon |
| bitsandbytes NF4 | 4 | no | at load time | Transformers | QLoRA, experiments |
| NVFP4 / MXFP4 | 4 | yes for NVFP4 | minutes-hours | Blackwell | B200 / GB200 fleets |

---

## 5. KV cache quantization (FP8 KV)

### Picture it

Each guest has a notebook (their KV cache). The notebook grows with every word of the conversation. Writing in smaller handwriting (8 bits instead of 16) makes each notebook half as thick. The shelf now holds twice as many notebooks, so twice as many guests can be served at once.

![Smaller weights = more guests fit](../assets/boards/inference/inf-quantization-kv-fit.png)

### How it works

Quantizing weights shrinks the fixed cost. The **KV cache** (each user's notebook) grows with every token of every active request, so at long context and high concurrency it can be larger than the weights. vLLM can store it in FP8 with `--kv-cache-dtype fp8` (also `fp8_e4m3` or `fp8_e5m2`).

### The numbers

Bytes per token, from the formula in [Lesson 2: KV Cache Math](kv-cache.md) (`2 × layers × kv_heads × head_dim × bytes`):

| Model | Config | BF16 KV per token | FP8 KV per token |
|---|---|---|---|
| Qwen2.5-7B | 28 layers, 4 KV heads, head_dim 128 | 2 × 28 × 4 × 128 × 2 = 57,344 B = **56 KiB** | 28 KiB |
| Llama-3.1-8B | 32 layers, 8 KV heads, head_dim 128 | 2 × 32 × 8 × 128 × 2 = 131,072 B = **128 KiB** | 64 KiB |
| Llama-3.1-70B | 80 layers, 8 KV heads, head_dim 128 | 2 × 80 × 8 × 128 × 2 = 327,680 B = **320 KiB** | 160 KiB |

Worked example: how many tokens fit on an RTX 4090 (24 GB) with Qwen2.5-7B, `--gpu-memory-utilization 0.9`? Assume about 1.5 GB for activations, CUDA graphs and other overhead (vLLM prints the real number at startup).

| Weights | Memory left for KV cache | Tokens with BF16 KV | Tokens with FP8 KV |
|---|---|---|---|
| BF16 (15.2 GB) | 21.6 − 15.2 − 1.5 ≈ 4.9 GB | ~85,000 | ~171,000 |
| FP8 (8.7 GB) | ≈ 11.4 GB | ~199,000 | ~398,000 |
| AWQ INT4 (5.6 GB) | ≈ 14.5 GB | ~253,000 | ~506,000 |

At 4,000 tokens per request, BF16 + BF16 KV holds about 21 requests at once. AWQ + FP8 KV holds about 126. That is the real reason quantization raises throughput at concurrency 16-64: more requests fit in the batch, and fewer get queued or preempted.

What FP8 KV costs and needs:

* **Quality:** usually small, but it can show on long-context retrieval and on reasoning. Measure it (section 6) on your longest prompts.
* **Scales:** K and V need scales. They come from the checkpoint (calibrated) or default to 1.0. The default works for many models because K and V values are small, but calibrated scales are safer.
* **Attention backend support:** FP8 KV needs a backend (the attention kernel that vLLM picks) that can read it. In current vLLM docs, FlashInfer, Triton and FlashAttention 3/4 support FP8 KV, but FlashAttention 2 does not. See [Lesson 10: Kernels](kernels.md).
* **Speed:** decode attention reads half the KV bytes, which helps at long context. At short context the gain is small.

### In real products

* **Character.ai.** Their June 2024 inference post describes INT8 weights, activations and KV cache. Separately, MQA, local attention layers and cross-layer KV sharing cut their KV cache by more than 20×.

> 🙋 **Question:** *"Is FP8 KV cache the same thing as an FP8 model? Can I use one without the other?"*
>
> They are independent. `--kv-cache-dtype fp8` changes only how the notebook is stored. You can run BF16 weights with FP8 KV (more concurrency, same weight quality), or FP8 weights with BF16 KV. In the matrix, add FP8 KV as a separate column or row, so that you can see each effect alone.

---

## 6. Measuring quality without handwaving

### Picture it

Before a restaurant changes its supplier, it does a taste test. A quick sniff is cheap but tells you little. A blind taste test by many people tells you more. A test with your own regular customers, on your own menu, tells you the most. Quality evidence has the same three layers.

![Three layers of evidence](../assets/boards/inference/inf-quantization-evidence.png)

"It looks fine in a few chats" is not evidence. Use three layers of evidence, from cheap and general to expensive and specific.

### In real products

* **API providers.** OpenRouter shows the quantization (for example `fp8` or `bf16`) for each provider of an open model. Moonshot released a "vendor verifier" for Kimi K2 because some providers gave lower tool-call accuracy. Quantization was one suspected cause. The same model name does not guarantee the same quality.

### 6.1 Perplexity: how surprised is the model?

**Perplexity** measures how well a model predicts real text. For each token in a test text, the model gives a probability to the true next token. Take the negative log of each probability, average them, and raise e to that average.

```
perplexity = exp( mean over tokens of −ln p(true token) )
```

Worked example, four tokens with model probabilities 0.5, 0.25, 0.8 and 0.1:

1. Negative logs: −ln 0.5 = 0.693, −ln 0.25 = 1.386, −ln 0.8 = 0.223, −ln 0.1 = 2.303.
2. Mean: (0.693 + 1.386 + 0.223 + 2.303) / 4 = 1.151.
3. Perplexity: e^1.151 = **3.16**.

A perplexity of 3.16 means the model is as unsure as if it chose among about 3 equally likely tokens. Lower is better. For quantization, the **absolute** number does not matter. The **difference from BF16** on the same text, same tokenizer, same context length and same stride is what matters.

The standard test text is **WikiText-2** (the test split of a set of Wikipedia articles, about 250,000 words). The text is longer than the context, so you slide a window over it: each window has `ctx` tokens, and you score only the new tokens of each window.

Rules for perplexity:

* Compare only numbers from the **same tool with the same settings**. lm-eval's `word_perplexity`, llama.cpp's `llama-perplexity` and the script below all give different absolute values for the same model.
* A rise of about 0.1 or less on a 7B model is usually invisible in use. A rise of 1.0 or more is a red flag. Use these as rough guides, not laws.
* Perplexity does not test chat format, instruction following, tool calls, maths or long context. It can look fine while GSM8K drops. Always pair it with a task eval.

### 🧪 Try it yourself: perplexity at FP16, INT8 and NF4

**☁️ GPU** · free Google Colab T4 · about 15 minutes.

Open Colab, choose **Runtime → Change runtime type → T4 GPU**. Install and run:

```python
# !pip install -q transformers accelerate datasets bitsandbytes
import math, torch
from datasets import load_dataset
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

MODEL = "Qwen/Qwen2.5-0.5B"           # base model, small enough for a T4
tok = AutoTokenizer.from_pretrained(MODEL)
text = "\n\n".join(load_dataset("Salesforce/wikitext", "wikitext-2-raw-v1", split="test")["text"])
ids = tok(text, return_tensors="pt").input_ids
print("test tokens:", ids.size(1))

def perplexity(model, ctx=1024, stride=512):
    nll_sum, n_tok, prev_end = 0.0, 0, 0
    for begin in range(0, ids.size(1), stride):
        end = min(begin + ctx, ids.size(1))
        trg_len = end - prev_end                 # only score tokens not scored before
        x = ids[:, begin:end].to(model.device)
        y = x.clone(); y[:, :-trg_len] = -100     # -100 = ignore in the loss
        with torch.no_grad():
            loss = model(x, labels=y).loss        # mean -ln p over scored tokens
        n = (y[:, 1:] != -100).sum().item()
        nll_sum += loss.item() * n; n_tok += n; prev_end = end
        if end == ids.size(1): break
    return math.exp(nll_sum / n_tok)

configs = {
    "fp16": dict(torch_dtype=torch.float16),      # T4 has no BF16
    "int8 (LLM.int8)": dict(quantization_config=BitsAndBytesConfig(load_in_8bit=True)),
    "nf4": dict(quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",
                                                        bnb_4bit_compute_dtype=torch.float16)),
}
for name, kw in configs.items():
    m = AutoModelForCausalLM.from_pretrained(MODEL, device_map="cuda", **kw)
    print(f"{name:16s} memory {m.get_memory_footprint()/1e9:5.2f} GB   perplexity {perplexity(m):.3f}")
    del m; torch.cuda.empty_cache()
```

Expected output shape: about 300,000 test tokens, then three lines. Memory falls from about 1 GB (fp16) to well under 1 GB. Perplexity is a two-digit number for this 0.5B model. It rises a little for INT8 and more for NF4. Each config takes a few minutes on a T4.

**What to notice:**

* The memory does not fall 4× for NF4. The embedding table of this small model (vocab 151,936 × hidden 896) is a large share of its 0.5B parameters, and bitsandbytes does not quantize it.
* The INT8 delta should be very small and the NF4 delta larger. Small models suffer more from 4-bit than large ones. Llama 3 class models are also known to be more sensitive to low-bit quantization than Llama 2.
* Change `ctx` to 2048. Every number drops (more context = better predictions), which shows why you must fix the settings before you compare.

### 6.2 Task evals: GSM8K and an MMLU subset with lm-evaluation-harness

**lm-evaluation-harness** (EleutherAI, `pip install "lm_eval[vllm]"` or `"lm_eval[api]"`) runs hundreds of standard benchmarks with fixed prompts and scoring. Two good choices for quantization:

* **GSM8K** (1,319 grade-school maths word problems, multi-step). Multi-step reasoning is sensitive to small errors, so it shows quantization damage early. Metric: `exact_match` (`strict-match` and `flexible-extract` filters).
* **MMLU** (57 subjects, multiple choice). Use `--limit 50` to run 50 questions per subject (about 2,850 in total). Metric: `acc`.

Two ways to run it:

```bash
# A. Let lm-eval start vLLM itself (fastest, vLLM-loadable models only)
lm_eval --model vllm \
  --model_args pretrained=Qwen/Qwen2.5-7B-Instruct-AWQ,dtype=auto,gpu_memory_utilization=0.8,max_model_len=4096 \
  --tasks gsm8k,wikitext --batch_size auto --output_path results/awq

# B. Point lm-eval at a running server (works for vLLM, SGLang AND llama-server)
lm_eval --model local-completions \
  --model_args model=Qwen/Qwen2.5-7B-Instruct,base_url=http://localhost:8000/v1/completions,num_concurrent=16,max_retries=3,tokenized_requests=False \
  --tasks gsm8k --output_path results/server
```

Use option B for the GGUF rows (start `llama-server`, then point lm-eval at its `/v1/completions`). Loglikelihood tasks (MMLU, wikitext) need prompt logprobs, which a completions endpoint must support. If a server does not support them, run only generation tasks (GSM8K) there.

**Error bars: the number that stops most handwaving.** A kitchen scale wobbles a little each time you weigh the same bag. A score wobbles too. A score on n questions has a standard error of about `sqrt(p × (1 − p) / n)`.

| Eval | n | Score p | Standard error | 95% range (±2 SE) |
|---|---|---|---|---|
| GSM8K full | 1,319 | 0.80 | 1.1 points | ±2.2 points |
| MMLU `--limit 50` | ~2,850 | 0.80 | 0.75 points | ±1.5 points |
| Your own set | 100 | 0.80 | 4.0 points | ±8 points |

So "AWQ dropped GSM8K from 82.1 to 81.4" is **noise**. Write "no measurable change (−0.7 ± 2.2)". lm-eval prints a `Stderr` column next to each score; copy it into your table.

### 6.3 Your own eval set: a rinne-style harness

Public benchmarks measure public skills. Your product needs your skills. For local0, three behaviours are important. It must answer from the retrieved chunks. It must return valid JSON for the router. It must say "I don't know" instead of inventing, so that the gateway can reroute with HTTP 424. A quantized model can keep its GSM8K score and still break JSON more often. Kettle Help has the same kind of needs: a support answer that invents a refund policy is worse than a slow answer.

Build it the same way rinne scores Claude Code workflows:

* **Fixed test cases** in a file. Never edit a case after you see a result.
* **A deterministic score script.** Same input, same score. Use `temperature=0` and a fixed `seed`.
* **A holdout split** that you do not look at while you tune settings (group size, KV dtype, which method). Run it once at the end, to check that you did not overfit to the dev split.

```python
# score_quant.py  (pip install openai)
# python score_quant.py --base-url http://localhost:8000/v1 --model Qwen/Qwen2.5-7B-Instruct-AWQ --tag awq --split dev
import argparse, json, re, sys
from openai import OpenAI

def score(check, expect, text):
    t = text.strip()
    if check == "exact":    return t.lower() == str(expect).lower()
    if check == "contains": return all(e.lower() in t.lower() for e in expect)
    if check == "regex":    return re.search(expect, t, re.S) is not None
    if check == "json_keys":
        dec = json.JSONDecoder()                          # models often wrap JSON in prose
        for i in [m.start() for m in re.finditer(r"\{", t)]:
            try: obj, _ = dec.raw_decode(t[i:])
            except json.JSONDecodeError: continue
            if isinstance(obj, dict) and set(expect) <= set(obj): return True
        return False
    raise ValueError(check)

ap = argparse.ArgumentParser()
ap.add_argument("--base-url", default="http://localhost:8000/v1")
ap.add_argument("--model", required=True)
ap.add_argument("--cases", default="cases.jsonl")
ap.add_argument("--split", default="dev", choices=["dev", "holdout"])
ap.add_argument("--tag", required=True)                   # bf16, fp8, awq, gptq, q4_k_m, q8_0
a = ap.parse_args()

client = OpenAI(base_url=a.base_url, api_key="none")
cases = [json.loads(l) for l in open(a.cases) if l.strip()]
cases = [c for c in cases if c["split"] == a.split]
results = []
for c in cases:
    r = client.chat.completions.create(model=a.model, temperature=0.0, max_tokens=400, seed=0,
                                       messages=[{"role": "user", "content": c["prompt"]}])
    text = r.choices[0].message.content or ""
    ok = score(c["check"], c["expect"], text)
    results.append({"id": c["id"], "pass": ok, "answer": text})
    print(("PASS " if ok else "FAIL ") + c["id"], file=sys.stderr)

passed = sum(r["pass"] for r in results)
print(json.dumps({"tag": a.tag, "split": a.split, "passed": passed, "total": len(results),
                  "score": round(passed / len(results), 3)}))
json.dump(results, open(f"answers-{a.tag}-{a.split}.json", "w"), indent=2)
```

Example `cases.jsonl` (one JSON object per line):

```json
{"id": "math-1", "split": "dev", "prompt": "What is 17 * 23? Answer with the number only.", "check": "exact", "expect": "391"}
{"id": "route-1", "split": "dev", "prompt": "Return a JSON object with keys route and reason for: 'What is the capital of France?'. route is local or cloud.", "check": "json_keys", "expect": ["route", "reason"]}
{"id": "http-1", "split": "holdout", "prompt": "Which HTTP status code means 'Failed Dependency'? Answer with the number only.", "check": "regex", "expect": "\\b424\\b"}
```

### 🧪 Try it yourself: run the harness against Ollama

**💻 Mac** · 15 minutes · needs Ollama.

```bash
ollama pull qwen2.5:7b-instruct-q4_K_M
ollama pull qwen2.5:7b-instruct-q8_0
python score_quant.py --base-url http://localhost:11434/v1 --model qwen2.5:7b-instruct-q8_0 --tag q8_0 --split dev
python score_quant.py --base-url http://localhost:11434/v1 --model qwen2.5:7b-instruct-q4_K_M --tag q4_k_m --split dev
```

Expected output: one `PASS`/`FAIL` line per case, then a JSON line like `{"tag": "q8_0", "split": "dev", "passed": 2, "total": 2, "score": 1.0}`. The script was tested against Ollama's OpenAI-compatible endpoint.

**What to notice:**

* With 3 cases the score is meaningless (±50 points). Grow the file to at least 50 dev and 50 holdout cases taken from real local0 traffic before you trust a difference.
* Open `answers-q4_k_m-dev.json` and `answers-q8_0-dev.json` side by side. Differences in **format** (extra prose around JSON) often appear before differences in **facts**.
* Run each command twice. With `temperature=0` the answers should be identical. If they are not, your server is not deterministic (batching can change floating-point order), and you need more cases to average the noise.

---

## 7. Measuring speed and memory

Measure every row with the same GPU, the same engine where possible, the same prompts and the same concurrency. Change one thing per row. A fair taste test changes one ingredient at a time.

**Memory.** vLLM prints three startup lines. Copy them into your notes for each row (the wording varies a little between versions):

* `Model loading took X GiB ...`: the weights.
* `GPU KV cache size: N tokens`: the notebook space left.
* `Maximum concurrency for M tokens per request: Yx`: how many full-length requests fit.

Also record the peak from `nvidia-smi --query-gpu=memory.used --format=csv -l 1`. For llama.cpp, `llama-server` prints the model buffer size and KV cache size at startup.

**Speed.** Use `vllm bench serve` for vLLM and SGLang, and the same prompts for llama-server:

```bash
vllm bench serve --backend openai --base-url http://localhost:8000 --endpoint /v1/completions \
  --model Qwen/Qwen2.5-7B-Instruct-AWQ --tokenizer Qwen/Qwen2.5-7B-Instruct \
  --dataset-name random --random-input-len 1024 --random-output-len 256 --ignore-eos \
  --num-prompts 200 --max-concurrency 16 --percentile-metrics ttft,tpot,itl \
  --save-result --result-dir results --result-filename awq-c16.json
```

If a server does not work with `vllm bench serve`, use this small client. It measures TTFT, TPOT and output tokens/s against any OpenAI-compatible server. It was tested against Ollama.

```python
# bench_any.py  (pip install openai)
# python bench_any.py --base-url http://localhost:8000/v1 --model Qwen/Qwen2.5-7B-Instruct --concurrency 16 --requests 64 --out bf16.json
import argparse, asyncio, json, random, statistics, time
from openai import AsyncOpenAI

WORDS = ("gateway policy rate limit token cache replica latency request prompt model "
         "kitchen chef pantry notebook shelf order rush queue budget quota").split()

def make_prompt(n_words, seed):
    rnd = random.Random(seed)                      # unique text per request: no prefix-cache hits
    filler = " ".join(rnd.choice(WORDS) for _ in range(n_words))
    return f"Request {seed}. Read this log and then write a long story about it.\n{filler}"

async def one_request(client, args, seed):
    t0 = time.perf_counter(); first = None; n_chunks = 0; usage = None
    stream = await client.chat.completions.create(
        model=args.model, max_tokens=args.max_tokens, temperature=0.0, stream=True,
        messages=[{"role": "user", "content": make_prompt(args.input_words, seed)}],
        stream_options={"include_usage": True},
        extra_body={"ignore_eos": True} if args.ignore_eos else None)
    async for chunk in stream:
        if chunk.usage: usage = chunk.usage
        if chunk.choices and chunk.choices[0].delta.content:
            n_chunks += 1
            if first is None: first = time.perf_counter()
    end = time.perf_counter()
    out_tokens = usage.completion_tokens if usage else n_chunks   # usage is exact; chunks are a fallback
    ttft = (first or end) - t0
    tpot = (end - (first or end)) / max(out_tokens - 1, 1)
    return {"ttft": ttft, "tpot": tpot, "out_tokens": out_tokens,
            "in_tokens": usage.prompt_tokens if usage else None}

async def main(args):
    client = AsyncOpenAI(base_url=args.base_url, api_key="none", timeout=600)
    sem = asyncio.Semaphore(args.concurrency)
    async def guarded(i):
        async with sem: return await one_request(client, args, i)
    await one_request(client, args, -1)            # warm-up request, not counted
    t0 = time.perf_counter()
    res = await asyncio.gather(*(guarded(i) for i in range(args.requests)))
    wall = time.perf_counter() - t0
    p = lambda xs, q: sorted(xs)[min(len(xs) - 1, int(q * len(xs)))]
    ttft = [r["ttft"] * 1000 for r in res]; tpot = [r["tpot"] * 1000 for r in res]
    summary = {
        "model": args.model, "concurrency": args.concurrency, "requests": args.requests,
        "ttft_ms_p50": statistics.median(ttft), "ttft_ms_p99": p(ttft, 0.99),
        "tpot_ms_p50": statistics.median(tpot), "tpot_ms_p99": p(tpot, 0.99),
        "output_tok_per_s": sum(r["out_tokens"] for r in res) / wall,
        "mean_in_tokens": statistics.mean(r["in_tokens"] or 0 for r in res),
    }
    print(json.dumps(summary, indent=2))
    if args.out: json.dump({"summary": summary, "requests": res}, open(args.out, "w"), indent=2)

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://localhost:8000/v1")
    ap.add_argument("--model", required=True)
    ap.add_argument("--concurrency", type=int, default=16)
    ap.add_argument("--requests", type=int, default=64)
    ap.add_argument("--input-words", type=int, default=700)   # ~1,000 tokens
    ap.add_argument("--max-tokens", type=int, default=256)
    ap.add_argument("--ignore-eos", action="store_true")     # vLLM / SGLang: always write max-tokens
    ap.add_argument("--out")
    asyncio.run(main(ap.parse_args()))
```

Expected output: a JSON summary such as `"ttft_ms_p50": 1450.5, "tpot_ms_p50": 16.2, "output_tok_per_s": 51.3` (these example numbers are from a 3B Q8_0 model in Ollama on a Mac at concurrency 2).

---

## 8. Lab: build the quantization matrix

This lab is the measurement that settles the Kettle debate. It is also the Part 3 project (see the Build it section at the end of this lesson).

### 🧪 Try it yourself: the full quantization matrix

**☁️ GPU** · one rented RTX 4090, L4 or H100 · about 4-6 GPU hours.

**Hardware:** one RTX 4090 24 GB (about $0.35-0.70/hour on RunPod or Vast.ai) or one L4 24 GB (about $0.40-0.80/hour). Both support FP8 W8A8. For H100 numbers, an H100 80 GB costs about $2-3/hour. Prices are approximate for late 2026; check the current price. Budget: about 4-6 GPU hours for all rows.

**Model:** Qwen2.5-7B-Instruct. It is not gated, and official BF16, AWQ, GPTQ-Int4 and GGUF versions exist, plus a public FP8-dynamic version.

**Step 1: set up.**

```bash
pip install vllm "lm_eval[vllm,api]" openai pandas matplotlib
pip install -U "huggingface_hub[cli]"
mkdir -p results
```

**Step 2: run the vLLM rows.** For each row, start the server, then run the speed and quality commands, then stop it (Ctrl-C).

```bash
# Row 1: BF16 baseline
vllm serve Qwen/Qwen2.5-7B-Instruct --max-model-len 4096 --gpu-memory-utilization 0.9
# Row 2: FP8 W8A8 (pre-quantized, dynamic per-token activation scales)
vllm serve RedHatAI/Qwen2.5-7B-Instruct-FP8-dynamic --max-model-len 4096 --gpu-memory-utilization 0.9
# Row 3: AWQ INT4 (vLLM picks a Marlin kernel when the GPU supports it)
vllm serve Qwen/Qwen2.5-7B-Instruct-AWQ --max-model-len 4096 --gpu-memory-utilization 0.9
# Row 4: GPTQ INT4
vllm serve Qwen/Qwen2.5-7B-Instruct-GPTQ-Int4 --max-model-len 4096 --gpu-memory-utilization 0.9
# Optional row: AWQ INT4 + FP8 KV cache (one change from row 3)
vllm serve Qwen/Qwen2.5-7B-Instruct-AWQ --max-model-len 4096 --gpu-memory-utilization 0.9 --kv-cache-dtype fp8
```

While each server runs, in a second terminal:

```bash
M=Qwen/Qwen2.5-7B-Instruct-AWQ; TAG=awq            # change per row
for C in 1 16 64; do
  vllm bench serve --backend openai --base-url http://localhost:8000 --endpoint /v1/completions \
    --model $M --tokenizer Qwen/Qwen2.5-7B-Instruct --dataset-name random \
    --random-input-len 1024 --random-output-len 256 --ignore-eos \
    --num-prompts $((C*8 > 32 ? C*8 : 32)) --max-concurrency $C \
    --percentile-metrics ttft,tpot,itl --save-result --result-dir results --result-filename $TAG-c$C.json
done
lm_eval --model local-completions \
  --model_args model=$M,base_url=http://localhost:8000/v1/completions,num_concurrent=16,max_retries=3,tokenized_requests=False \
  --tasks gsm8k --output_path results/$TAG-gsm8k
python score_quant.py --base-url http://localhost:8000/v1 --model $M --tag $TAG --split dev
```

Run perplexity for the vLLM rows with the vLLM backend of lm-eval (stop the server first, because lm-eval loads its own copy):

```bash
lm_eval --model vllm --model_args pretrained=$M,max_model_len=4096,gpu_memory_utilization=0.8 \
  --tasks wikitext --batch_size auto --output_path results/$TAG-wikitext
```

**Step 3: run the GGUF rows in llama.cpp.** Build llama.cpp with CUDA, or use the official CUDA Docker image (see the llama.cpp README for the current build command).

```bash
hf download Qwen/Qwen2.5-7B-Instruct-GGUF --include "qwen2.5-7b-instruct-q4_k_m*.gguf" --local-dir gguf
hf download Qwen/Qwen2.5-7B-Instruct-GGUF --include "qwen2.5-7b-instruct-q8_0*.gguf" --local-dir gguf
hf download Qwen/Qwen2.5-7B-Instruct-GGUF --include "qwen2.5-7b-instruct-fp16*.gguf" --local-dir gguf
# The files are split; point llama.cpp at the first part, it loads the rest.
# -np 16: 16 parallel slots; -c is the TOTAL context, shared by the slots (16 x 4096)
llama-server -m gguf/qwen2.5-7b-instruct-q4_k_m-00001-of-00002.gguf -ngl 99 -np 16 -c 65536 --port 8000
```

Then run `bench_any.py` (and `vllm bench serve` if it works with the server) at concurrency 1, 16 and 64, run GSM8K with `local-completions`, and run `score_quant.py`. For perplexity, use llama.cpp's own tool on the fp16 GGUF **and** each quantized GGUF, so that you have a baseline in the same tool:

```bash
wget https://huggingface.co/datasets/ggml-org/ci/resolve/main/wikitext-2-raw-v1.zip && unzip wikitext-2-raw-v1.zip
llama-perplexity -m gguf/qwen2.5-7b-instruct-fp16-00001-of-00004.gguf -f wikitext-2-raw/wiki.test.raw -ngl 99
llama-perplexity -m gguf/qwen2.5-7b-instruct-q4_k_m-00001-of-00002.gguf -f wikitext-2-raw/wiki.test.raw -ngl 99
```

If the zip URL has moved, the llama.cpp repo has a `scripts/get-wikitext-2.sh` helper. Report the GGUF perplexity as a **delta to the fp16 GGUF**, never next to lm-eval's absolute number.

**Expected shape of results (direction, not exact numbers):**

* Memory: BF16 ≈ 15 GB of weights, FP8 ≈ 8.7 GB, AWQ / GPTQ ≈ 5.6 GB, Q8_0 ≈ 8.1 GB, Q4_K_M ≈ 4.7 GB. KV cache tokens grow in the opposite direction.
* TPOT at concurrency 1: INT4 rows clearly fastest, FP8 in the middle, BF16 slowest.
* TTFT: FP8 better than BF16 on the 4090 / L4 / H100. INT4 rows about the same as BF16, sometimes worse.
* Tokens/s at concurrency 64: the gap between rows shrinks, and FP8 often leads.
* Quality: FP8 and Q8_0 within noise of BF16. INT4 rows show a small drop. The drop is larger on GSM8K than on perplexity.

**What to notice:**

* If a quantized row is **slower** than BF16 at concurrency 1, check the startup log for the kernel name. A fallback kernel (not Marlin, not a native FP8 kernel) is the usual cause.
* If the GGUF rows are much slower at concurrency 64, that is the engine, not the format. Say so in the table notes.
* Compare the "GPU KV cache size" line across rows. This number, not TPOT, often decides real throughput.

---

## Production reality: what to pick

| Situation | Usual choice | Why |
|---|---|---|
| H100 / B200 fleet, high concurrency, chat or agents | FP8 W8A8 + FP8 KV cache | 2× compute and 2× memory, quality within noise for most models |
| Blackwell fleet, cost pressure | NVFP4 (after a careful eval) | 2× FP8 compute again; quality needs proof per model |
| One small GPU (L4, A10, 4090), low concurrency, latency matters | AWQ or GPTQ INT4 (Marlin) | decode is bandwidth-bound, INT4 gives ~2.5-3× TPOT |
| A100 fleet | FP8 weight-only or INT8 W8A8 | no FP8 tensor cores on Ampere |
| Mac, CPU, edge, local0 | GGUF Q4_K_M or Q5_K_M (Q8_0 if memory allows) | llama.cpp kernels for Metal / CPU |
| Fine-tuning on one GPU | bitsandbytes NF4 (QLoRA) | train adapters on a 4-bit base |
| Voice agent with a 300 ms budget | INT4 or FP8 on a small model, plus FP8 KV | TPOT and TTFT both count; measure both |

> 🙋 **Question:** *"After AWQ my perplexity went down from 8.41 to 8.39. Did quantization make the model better?"*
>
> No. The difference is inside the noise of the measurement, and tiny effects like this go both ways. Quantization adds noise to the weights; it can not add knowledge. Report it as "no measurable change". The same logic applies to task scores: a change smaller than about 2 standard errors is not a result.

> 🙋 **Question:** *"Which one should local0 use: Q4_K_M or Q8_0?"*
>
> Measure it on the local0 eval set, not on GSM8K. The decision is a trade: Q8_0 uses about 1.7× the memory and decodes slower on your Mac (about 8.1 GB vs 4.7 GB to read per token for a 7B model). If Q4_K_M sends more questions to the cloud (more HTTP 424 reroutes) or breaks the router JSON more often, the cloud bill can cost more than the local speed saves. Put "reroute rate" and "JSON valid rate" next to TPOT in your table.

---

## "No handwaving" rules

Apply these rules to every number in the matrix. A reviewer (or interviewer) checks exactly these points.

1. **One change per row.** If two things change (for example the method and the engine), say so in the row note.
2. **Same everything else:** GPU, driver, engine version, `--max-model-len`, prompts, output length, concurrency, sampling settings. Write them in the table header.
3. **Warm up first.** Discard the first request (CUDA graph capture and kernel autotuning happen there).
4. **Report p50 and p99, not only the mean.** A good mean can hide a bad tail.
5. **Error bars on quality.** Print the standard error. A difference below 2 standard errors is "no measurable change".
6. **Perplexity is a delta to BF16 in the same tool.** Never compare llama.cpp and lm-eval perplexities directly.
7. **Name the kernel.** Copy the kernel or backend name from the startup log (for example a Marlin kernel for AWQ/GPTQ, a CUTLASS FP8 kernel for FP8).
8. **Memory is three numbers:** weights, KV cache tokens, peak used.
9. **Holdout once.** Tune on dev, then run the holdout split one time and report it.
10. **Every claim gets a chart or a table cell.** If you can not point to the cell, delete the claim.

---

## How the story ends

You rent one RTX 4090 for an afternoon and run the lab. You fill in the matrix with one change per row. Your results follow the expected shape from section 8, and the table answers both engineers.

* **Memory.** BF16 weights take about 15.2 GB and leave room for about 21 conversations of 4,000 tokens. FP8 weights (8.7 GB) with FP8 KV leave about 398,000 tokens, about 99 conversations. AWQ INT4 (5.6 GB) with FP8 KV leaves about 506,000 tokens, about 126 conversations. The dinner rush fits again.
* **Speed.** The ceiling at batch 1 goes from about 66 tokens/s (BF16) to about 180 tokens/s (AWQ INT4). Measured, INT4 is about 2.5-3× faster at concurrency 1. At concurrency 64 the gap shrinks, and FP8 often leads, because FP8 also speeds up prefill.
* **Quality.** FP8 is within noise of BF16. AWQ INT4 shows a small drop, larger on GSM8K than on perplexity. A drop like 82.1 → 81.4 is "no measurable change (−0.7 ± 2.2)". The Kettle Help eval set (dev and holdout) is the tie-breaker: it shows if INT4 breaks the answer format or invents policies.

So both engineers were partly right. "Just use 4-bit" is right for memory and for low-traffic latency. "4-bit breaks quality" is a claim you now check with error bars, on your own eval, before every switch. Kettle Help moves to the 24 GB card with the row that wins on its own holdout eval, plus `--kv-cache-dtype fp8`, so the dinner rush fits. You post the table and the chart in the team chat. The debate ends, because every claim now points to a cell.

---

## 🛠️ Build it: the Part 3 project

Build the quantization matrix as a small repo. Every later lesson in Part 3 adds to the same repo: [Lesson 9](speculative-decoding.md) adds a speculative decoding section, and [Lesson 10](kernels.md) adds a kernels section.

### The matrix (copy this template)

Header (fill it in once): `GPU: RTX 4090 24 GB · driver ___ · vLLM ___ · llama.cpp build ___ · model Qwen2.5-7B-Instruct · prompts: random 1,024 in / 256 out, ignore_eos · max-model-len 4096 · date ___`

| Row | Engine | Weights in memory (GB) | KV cache (tokens) | TTFT p50 / p99 c=16 (ms) | TPOT p50 c=1 (ms) | TPOT p50 c=16 (ms) | Output tok/s c=16 | Output tok/s c=64 | Perplexity Δ vs BF16 (same tool) | GSM8K (± SE) | Own eval dev / holdout | Notes (kernel, anything that changed) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| BF16 | vLLM | | | | | | | | 0 (baseline) | | | |
| FP8 W8A8 dynamic | vLLM | | | | | | | | | | | |
| AWQ INT4 g128 | vLLM | | | | | | | | | | | |
| GPTQ INT4 g128 | vLLM | | | | | | | | | | | |
| AWQ + FP8 KV | vLLM | | | | | | | | | | | |
| GGUF Q8_0 | llama.cpp | | | | | | | | Δ vs GGUF fp16 | | | engine differs |
| GGUF Q4_K_M | llama.cpp | | | | | | | | Δ vs GGUF fp16 | | | engine differs |

### The chart: quality vs speed

Draw one scatter plot. X axis: output tokens/s at concurrency 16 (higher is better). Y axis: GSM8K score with error bars. Point size: weight memory. Put a label on each point. The best rows sit top-right; anything inside BF16's error bar counts as "no quality loss".

```python
# plot_matrix.py  (pip install pandas matplotlib)
# matrix.csv columns: row,tok_s_c16,gsm8k,gsm8k_se,weights_gb
import pandas as pd, matplotlib.pyplot as plt

df = pd.read_csv("matrix.csv")
fig, ax = plt.subplots(figsize=(8, 5))
ax.errorbar(df.tok_s_c16, df.gsm8k, yerr=2 * df.gsm8k_se, fmt="none", ecolor="grey", capsize=4)
ax.scatter(df.tok_s_c16, df.gsm8k, s=df.weights_gb * 40, alpha=0.7)
for _, r in df.iterrows():
    ax.annotate(r["row"], (r.tok_s_c16, r.gsm8k), textcoords="offset points", xytext=(8, 4))
base = df[df.row == "BF16"].iloc[0]
ax.axhspan(base.gsm8k - 2 * base.gsm8k_se, base.gsm8k + 2 * base.gsm8k_se, color="green", alpha=0.08,
           label="within noise of BF16")
ax.set_xlabel("output tokens/s at concurrency 16 (higher is better)")
ax.set_ylabel("GSM8K exact match (±2 SE)")
ax.set_title("Qwen2.5-7B-Instruct: quality vs speed (point size = weight GB)")
ax.legend(); fig.tight_layout(); fig.savefig("quant-matrix.png", dpi=150)
```

Draw a second chart with the same rows: TPOT p50 at concurrency 1, 16 and 64 as grouped bars. It shows the INT4 advantage shrinking as concurrency grows, which is the roofline argument in one picture.

### Repo layout

```
quant-matrix/
  README.md            # the table, the two charts, the header line, 5 bullet conclusions
  serve/               # one shell script per row with the exact serve command
  bench/bench_any.py
  eval/score_quant.py
  eval/cases.jsonl     # dev + holdout, never edited after the first run
  results/             # raw JSON from vllm bench, lm-eval, score_quant (commit them)
  plot_matrix.py
  matrix.csv
```

Write five conclusions in the README, each with a pointer to a table cell. Example: "AWQ cuts TPOT at c=1 from __ ms to __ ms (2.7×) with GSM8K within noise (Δ −0.6 ± 2.2); at c=64 the gain falls to 1.2× (row 3, col 9)."

---

## ✅ Check yourself

1. A model card says "W4A16, group size 128, asymmetric". What is stored, and roughly how many bits per weight does it cost?
<details><summary>Answer</summary>
Weights are stored as 4-bit integers (0-15) with one 16-bit scale and one 4-bit zero-point per group of 128 weights in a row. Activations stay in 16-bit. Cost: 4 + 16/128 + 4/128 ≈ 4.16 bits per weight, plus the embedding and LM head, which usually stay 16-bit.
</details>

2. Why does AWQ INT4 make TPOT at batch 1 about 2.5-3× better, but leave TTFT almost unchanged?
<details><summary>Answer</summary>
Decode at batch 1 is memory-bandwidth-bound: each step reads all weights, and INT4 weights are about 2.7× smaller in the file (5.6 GB vs 15.2 GB; per step about 4.5 GB vs 14.1 GB, because the 16-bit embedding table is not read in full). Prefill is compute-bound: the weights are multiplied by thousands of tokens, and W4A16 kernels unpack to FP16 and do the same FP16 FLOPs. So prefill gets no speedup and pays the unpack cost.
</details>

3. On an H100 (989 dense BF16 TFLOPS, 3.35 TB/s), at about what batch size does INT4 weight-only decode stop being memory-bound?
<details><summary>Answer</summary>
Ridge point = 989 / 3.35 ≈ 295 FLOP/byte. BF16 decode intensity ≈ B; INT4 weight intensity ≈ 4B. So INT4 reaches the ridge at B ≈ 295 / 4 ≈ 74. Above that, INT4 has no bandwidth advantage and the unpack work is extra cost.
</details>

4. One weight in a group of 128 is 50× larger than the others. What happens with per-tensor INT4, and which methods help?
<details><summary>Answer</summary>
The outlier sets the scale, so the step size becomes larger than most normal weights, and they round to zero. Smaller groups limit the damage to one group. AWQ scales the salient channels so they use more steps. GPTQ compensates the rounding error in the remaining weights. For activation outliers, SmoothQuant moves the range from activations to weights. LLM.int8() keeps outlier features in FP16.
</details>

5. Your FP8 checkpoint runs on an A100 with no speedup in prefill. Why?
<details><summary>Answer</summary>
The A100 (Ampere) has no FP8 tensor cores. vLLM runs FP8 checkpoints there as weight-only W8A16 (Marlin kernels): it saves memory and helps decode bandwidth, but the matmul runs in 16-bit, so prefill compute is unchanged. FP8 compute needs compute capability 8.9 or higher (Ada, Hopper, Blackwell).
</details>

6. GSM8K drops from 81.0 to 79.8 after quantization (n = 1,319). Is that a real drop?
<details><summary>Answer</summary>
Standard error ≈ sqrt(0.8 × 0.2 / 1319) ≈ 1.1 points, so the 95% range is about ±2.2 points. A 1.2-point drop is inside the noise. Report "no measurable change", or run more evals (other seeds, other tasks, your own set) to reduce the noise.
</details>

7. How many tokens of KV cache do you save per GB by switching Llama-3.1-8B from BF16 KV to FP8 KV?
<details><summary>Answer</summary>
BF16 KV = 2 × 32 × 8 × 128 × 2 = 131,072 bytes per token, so 1 GB holds about 7,600 tokens. FP8 halves it to 65,536 bytes per token, about 15,300 tokens per GB. You gain about 7,600 tokens of capacity per GB.
</details>

8. Why can you not put llama.cpp's perplexity for Q4_K_M next to lm-eval's perplexity for AWQ in one column?
<details><summary>Answer</summary>
The tools use different windowing (context length, stride), different scoring units (llama.cpp reports per-token perplexity over its chunks; lm-eval's wikitext reports word perplexity, byte perplexity and bits per byte), and different text preprocessing. The absolute values are not comparable. Report each as a delta to a BF16 / fp16 baseline measured in the same tool.
</details>

---

## 🎯 Interview angle

Interviewers for inference roles probe whether you understand the **mechanism**, not the names. Typical questions and a strong answer shape:

* **"Does INT4 make inference faster?"** Answer shape: "It depends on the regime. Weight-only INT4 cuts the bytes per decode step by about 3-4×, so at low batch, where decode is bandwidth-bound, TPOT improves 2.5-3×. Prefill and high-batch decode are compute-bound, and W4A16 still does FP16 math plus unpack work, so there is no gain or a small loss. On an H100 the crossover is around batch 74 by the roofline. If I need prefill speed, I use W8A8 FP8, which doubles tensor-core throughput."
* **"FP8 vs INT8?"** "Both are 8 bits. FP8 has an exponent, so it handles outliers without SmoothQuant tricks, and dynamic per-token scales make it calibration-free. INT8 W8A8 is the option on Ampere, which has no FP8 tensor cores."
* **"GPTQ vs AWQ?"** "Both are INT4 weight-only with groups of 128 and both use calibration data. GPTQ compensates rounding error column by column with second-order information. AWQ finds the 1% salient channels from activation sizes and scales them before rounding. AWQ is usually faster to run and less sensitive to the calibration set. In serving they use the same Marlin kernels, so the speed is similar; I choose by measured quality on my eval."
* **"How do you know quantization did not hurt quality?"** "Three layers: perplexity delta to BF16 in the same tool, a task eval like GSM8K with standard errors, and a product eval set with a holdout. I report differences below 2 standard errors as no change, and I watch format failures like broken JSON, because they show up before factual errors."
* **"How would you fit Llama 3.1 70B on one 80 GB GPU?"** "BF16 weights are 140 GB, so no. FP8 weights are 70 GB, which leaves almost no KV cache. INT4 AWQ weights are about 35-40 GB, which leaves about 35 GB for KV; with FP8 KV at 160 KiB per token that is about 210,000 tokens. Then I measure quality, because a 70B model at INT4 usually holds up better than a 7B model at INT4."

Red flags interviewers listen for: "quantization is always faster", "perplexity went down so it is better", and numbers with no error bars or no hardware stated.

---

## 📚 Go deeper

* Frantar et al., **"GPTQ: Accurate Post-Training Quantization for Generative Pre-trained Transformers"** (2022), arXiv:2210.17323.
* Lin et al., **"AWQ: Activation-aware Weight Quantization for LLM Compression and Acceleration"** (MLSys 2024), arXiv:2306.00978.
* Xiao et al., **"SmoothQuant: Accurate and Efficient Post-Training Quantization for Large Language Models"** (2022), arXiv:2211.10438.
* Dettmers et al., **"LLM.int8(): 8-bit Matrix Multiplication for Transformers at Scale"** (2022), arXiv:2208.07339.
* Dettmers et al., **"QLoRA: Efficient Finetuning of Quantized LLMs"** (2023), arXiv:2305.14314 (NF4, double quantization).
* Micikevicius et al., **"FP8 Formats for Deep Learning"** (2022), arXiv:2209.05433 (E4M3 and E5M2).
* Frantar et al., **"MARLIN: Mixed-Precision Auto-Regressive Parallel Inference on Large Language Models"** (2024), and the Marlin GitHub README (the batch-size behaviour of INT4 kernels).
* Huang et al., **"How Good Are Low-bit Quantized LLaMA3 Models? An Empirical Study"** (2024), arXiv:2404.14047.
* OCP **"Microscaling (MX) Formats Specification"** v1.0 (MXFP4), and NVIDIA's technical blog on NVFP4.
* DeepSeek-AI, **"DeepSeek-V3 Technical Report"** (2024), section on FP8 training (block-wise scaling).
* Character.AI blog, **"Optimizing AI Inference at Character.AI"** (June 2024).
* vLLM docs: **Quantization** section (supported hardware table, FP8, AWQ, GPTQ, GGUF, Quantized KV Cache): https://docs.vllm.ai/en/latest/features/quantization/
* llama.cpp: `tools/quantize/README.md` and `tools/perplexity/README.md` in https://github.com/ggml-org/llama.cpp
* EleutherAI **lm-evaluation-harness** README and API guide: https://github.com/EleutherAI/lm-evaluation-harness
* Hugging Face docs, **"Perplexity of fixed-length models"** (the sliding-window method used above).
