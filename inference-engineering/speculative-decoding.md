# Lesson 9: Speculative Decoding

**Part 3: Making it faster** · about 6 hours · [previous lesson](quantization.md) · [next lesson](kernels.md)

> **You already know:** [Inference Engineering (intro)](../ai-engineering/inference.md#speculative-decoding) gave the junior-chef picture. [Generating Text](../ai-engineering/generation.md) showed the one-token-per-pass loop and sampling with temperature. [Lesson 3: GPU Basics & the Roofline](gpu-basics.md) showed that decode uses only a small part of the GPU's compute. [Lesson 1: Latency & Cost Metrics](metrics.md) defined TPOT and ITL. This lesson turns the spare compute into more tokens per second, and shows exactly when it stops working.

---

## The story

Kettle Agent, the coding agent, has a night shift. Between midnight and 6 a.m. only a few developers use it, so each decode step holds just 1-4 requests. Most of their requests are code edits: "rename this function", "apply this fix to the file". The answer is the whole file again, with a few lines changed.

A user in another time zone files a ticket: "Edits are slow at night. A long file types out line by line." You open the dashboard. The GPU (an H100 running Qwen3-8B) looks almost idle. You do the Lesson 3 sum: one decode step reads all 16.4 GB of weights in about 4.9 ms, but the math takes about 0.017 ms. The chef (the GPU's compute units) is busy about 0.3% of the step. The model writes text that is mostly a copy of the input, and it still writes one token per walk to the pantry.

There must be a way to use the idle chef. There is: let something cheap **guess** the next few tokens, and let the big model **check** all the guesses in one pass. This lesson teaches that trick, and the day it stops working: the daytime peak.

![Night shift: few users, an idle GPU, slow edits](../assets/boards/inference/inf-speculative-decoding-story.png)

---

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| Speculative decoding | A cheap helper guesses several next tokens; the big model checks them all at once | A junior chef preps the next steps; the head chef checks them in one glance |
| Target model | The big model whose answer you want | The head chef |
| Drafter (draft model) | Anything that guesses tokens cheaply: a small model, a lookup, an extra head | The junior chef |
| Draft length k | How many tokens the drafter guesses per step | How many steps the junior chef preps ahead |
| Verification pass | One forward pass of the big model over all the guesses | The head chef's single glance over the whole tray |
| Acceptance rate (α) | The chance that one guessed token is kept | How often the junior chef's prep is right |
| Bonus token | The extra token the big model gives for free when all guesses are kept | The head chef adds the next step while checking |
| Mean acceptance length | Tokens produced per big-model pass, on average | Dishes finished per glance |
| Draft cost (c) | Time of one draft token divided by time of one big pass | How long the junior chef takes per step, compared with the head chef |
| Rejection sampling | A keep-or-redo rule that makes the final text follow the big model's own odds exactly | The head chef's strict checklist |
| Residual (leftover) distribution | The odds the big model uses to pick a new token after it rejects a guess | The head chef's own choice when the prep was wrong |
| n-gram / prompt lookup | Guess by copying the words that followed the same words earlier in the prompt | Copying the next line from the recipe already on the counter |
| EAGLE, Medusa, MTP | Small trained parts on or inside the big model that guess ahead | An apprentice who watches the head chef's hands |
| Bursty output (ITL) | Tokens arrive in groups (3, then 1, then 5), not one by one | Plates arriving at the table in bunches |
| Ridge point | The batch size where the bottleneck switches from memory to math | The point where the chef, not the walk to the pantry, becomes the limit |

---

## What you will be able to do

* Explain why checking 5 tokens costs about the same as writing 1, with numbers from the roofline.
* Run the algorithm by hand on a token example, and compute the expected tokens per step from the acceptance rate.
* Explain why rejection sampling keeps the output distribution **exactly** the same as the big model alone.
* Choose between a draft model, n-gram, Medusa, EAGLE-3 and MTP for a given workload.
* Turn it on in vLLM, read the acceptance metrics, and measure speedup vs batch size on a rented GPU.

---

## Why this lesson matters

Speculative decoding is in many of the fast products you use. The pattern is always the same: something cheap guesses, the big model checks. Each section below shows a real product that uses the idea.

Kitchen version (from the intro notes): a **junior chef** preps the next few steps. The **head chef** checks all of them in one glance. If step 3 is wrong, the head chef keeps steps 1-2, redoes step 3, and throws away the rest. The dish is exactly what the head chef would make alone. Only the speed changes.

---

## 1. Why it works

### Picture it

The head chef spends almost every minute walking to the pantry and back. The cooking itself takes a second. So while the head chef is at the counter anyway, checking five prepped steps takes no longer than doing one step. The walk is the cost, not the check.

### Decode leaves the chef idle

In decode, each step reads **all the weights** to produce **one token** per request. The math per weight is tiny. So the GPU spends almost all of the step waiting on memory.

Worked example: **Qwen3-8B** (8.2 B parameters, 16.4 GB in BF16) at batch 1.

* Bytes per step: 16.4 GB. FLOPs per token: about 2 × 8.2 B = 16.4 GFLOP.
* On an **H100** (3.35 TB/s, ~989 dense BF16 TFLOPS): memory time = 16.4 / 3,350 ≈ **4.9 ms**. Compute time = 16.4 G / 989 T ≈ **0.017 ms**.
* The tensor cores (the GPU's fast matrix-math units) are busy about **0.3%** of the step.

Now give the same step more tokens to process (the draft tokens to verify). The weights are read **once** for all of them, so memory time stays at about 4.9 ms. Only compute time grows:

| Tokens per forward pass | Memory time (H100) | Compute time at peak (H100) | Compute as % of memory time |
|---|---|---|---|
| 1 (normal decode, batch 1) | 4.9 ms | 0.017 ms | 0.3% |
| 5 (batch 1, 4 drafts + 1) | 4.9 ms | 0.083 ms | 1.7% |
| 64 (batch 64, no drafts) | 4.9 ms | 1.06 ms | 22% |
| 320 (batch 64, 4 drafts each) | 4.9 ms | 5.3 ms | **108%** (compute-bound) |

The same pattern on smaller GPUs: an RTX 4090 (~1 TB/s) needs 16.3 ms per step for this model, an L4 (~300 GB/s) needs about 55 ms. Both are still more than 99% idle at batch 1 (L4 ≈ 0.25%, RTX 4090 ≈ 0.6% busy).

So at batch 1, checking 5 tokens costs about the same wall time as writing 1 token. That is the whole trick. At batch 64 with 4 drafts each, the GPU becomes compute-bound, and the extra tokens cost real time. Real kernels reach maybe 50-70% of peak FLOPS, so the switch happens **earlier** than this table says.

### Verification is a small prefill

The big model (the **target model**) can check several tokens in one pass, for the same reason that prefill reads a whole prompt in one pass. When all input tokens are known, attention and the matmuls run for all positions in parallel. The draft tokens are "known" (they are guesses), so the target runs one pass over them and gets, at every position, its own probability for the next token.

```
Normal decode (target only):     |T|T|T|T|T|      5 passes -> 5 tokens

Speculative (k = 4):             d d d d |T|      4 tiny draft passes + 1 target pass
                                 -> 1 to 5 tokens, depending on how many drafts are right
```

> 🙋 **Question:** *"If verification of 5 tokens is nearly free, why not verify 100 drafts every step?"*
>
> Two reasons. First, drafts far ahead are rarely right. If each draft token has an 80% chance to be accepted, all of the first 10 are accepted only 0.8^10 ≈ 11% of the time. Tokens after the first rejection are thrown away, so long drafts waste work. Second, the drafts are not free: a draft model costs time per token, and 100 extra positions per request push the target pass toward compute-bound. The best k is usually 2-8 (section 3 computes it).

---

## 2. The algorithm, step by step

### Picture it

The junior chef preps four steps in a row on a tray. The head chef looks at the tray once, from left to right. Every correct step stays. At the first wrong step, the head chef does that step correctly and throws away everything after it. If all four are right, the head chef also adds the next step for free.

![One speculative step](../assets/boards/inference/inf-speculative-decoding-loop.png)

### How it works

Inputs: the target model M (big), a drafter D (anything that can guess tokens), and a draft length k.

1. **Draft.** D proposes k tokens, one after another: x₁, x₂, …, x_k. If D is a model, it also records its probability q(xᵢ) for each.
2. **Verify.** M runs **one** forward pass over the context plus x₁…x_k. It gives its own probability p(·) at each of the k + 1 positions.
3. **Accept or reject, left to right.** For position i, accept xᵢ with probability min(1, p(xᵢ) / q(xᵢ)). With greedy decoding (temperature 0), this means "accept if xᵢ is M's top token".
4. **On the first rejection,** stop. Sample a replacement token from a corrected distribution (section 4). Discard all drafts after it.
5. **If all k drafts are accepted,** M's pass already gives the distribution for position k + 1. Sample one **bonus token** from it.
6. **Update the KV cache.** Keep the KV entries for accepted tokens. Drop the entries for rejected positions (in vLLM, the KV slots are simply overwritten in the next step).
7. Go to step 1 with the new context.

Every target pass produces **at least 1 token** (the replacement or the bonus) and **at most k + 1 tokens**.

### The numbers: a worked token example (greedy)

A customer-support bot (like Kettle Help). Context: `"Thanks for contacting support. Your order"`. k = 4.

| Position | Draft token | Target's top token at this position | Result |
|---|---|---|---|
| 1 | `has` | `has` | accept |
| 2 | `been` | `been` | accept |
| 3 | `shipped` | `delivered` | **reject**, output `delivered` |
| 4 | `today` | (not used) | discarded |

Output of this step: `has been delivered`: 3 tokens for one target pass. Without speculation, the same 3 tokens need 3 target passes. On the H100 numbers above, that is about 5 ms instead of about 15 ms (plus the draft time).

Next step, the context is `"... Your order has been delivered"`, and the drafter starts again from there.

### 🧪 Try it yourself: simulate the loop on paper

🧮 **Pen and paper** · 5 minutes.

Take this draft and target behaviour for 4 steps with k = 3:

| Step | Drafts (3) | Target agrees with drafts up to |
|---|---|---|
| 1 | a b c | all 3 |
| 2 | d e f | first 1 |
| 3 | g h i | none |
| 4 | j k l | first 2 |

Count the tokens per step: step 1 = 3 accepted + 1 bonus = 4. Step 2 = 1 + 1 correction = 2. Step 3 = 0 + 1 = 1. Step 4 = 2 + 1 = 3. Total = 10 tokens in 4 target passes = **2.5 tokens per pass**. Without speculation: 4 passes give 4 tokens.

**What to notice:**

* The worst step (step 3) still gives 1 token. Speculation never gives fewer tokens per **target pass** than normal decode.
* It can still be slower in **wall time**, because the draft work (12 draft tokens here) is not free.

---

## 3. Acceptance rate and expected tokens per step

### Picture it

Each guess is a step on a ladder. You can only stand on step 3 if steps 1 and 2 held. If each step holds 8 times out of 10, you reach step 1 often, step 2 a bit less, and step 4 only about 4 times in 10. The ladder always gives you the ground floor for free: one token per pass, no matter what.

![Expected tokens per step](../assets/boards/inference/inf-speculative-decoding-geometric.png)

### How it works

The **acceptance rate** α is the probability that one draft token is accepted. Assume (as a simple model) that each draft token is accepted independently with probability α, and that the step stops at the first rejection.

The step yields 1 token for sure, plus 1 more if draft 1 is accepted (probability α), plus 1 more if drafts 1 and 2 are accepted (α²), and so on up to αᵏ. That is a geometric series:

```
E[tokens per step] = 1 + α + α² + ... + α^k  =  (1 − α^(k+1)) / (1 − α)
```

### The numbers

Worked example, α = 0.8, k = 4: (1 − 0.8⁵) / (1 − 0.8) = (1 − 0.328) / 0.2 = **3.36 tokens per target pass**.

| α \ k | 1 | 2 | 3 | 4 | 5 | 8 |
|---|---|---|---|---|---|---|
| 0.5 | 1.50 | 1.75 | 1.88 | 1.94 | 1.97 | 2.00 |
| 0.6 | 1.60 | 1.96 | 2.18 | 2.31 | 2.38 | 2.47 |
| 0.7 | 1.70 | 2.19 | 2.53 | 2.77 | 2.94 | 3.20 |
| 0.8 | 1.80 | 2.44 | 2.95 | 3.36 | 3.69 | 4.33 |
| 0.9 | 1.90 | 2.71 | 3.44 | 4.10 | 4.69 | 6.13 |

Read the table: at α = 0.5, going from k = 4 to k = 8 adds almost nothing (1.94 → 2.00). At α = 0.9, it adds a lot (4.10 → 6.13). **The right k depends on α.**

### Adding the cost of drafting

Tokens per pass is not speedup. Each step also pays for k draft tokens. Let **c** be the time of one draft token divided by the time of one target pass. The speedup in wall time, from the Leviathan et al. paper, is:

```
speedup ≈ E[tokens per step] / (1 + k × c) = (1 − α^(k+1)) / ((1 − α) × (1 + k × c))
```

This simple model assumes the target pass time does not grow with k (true at low batch, section 1).

| α | c | speedup at k = 4 | best k (1-10) and its speedup |
|---|---|---|---|
| 0.6 | 0.05 (EAGLE-style head) | 1.92× | k = 4: 1.92× |
| 0.6 | 0.10 (small draft model) | 1.65× | k = 3: 1.67× |
| 0.6 | 0.20 (bigger draft model) | 1.28× | k = 2: 1.40× |
| 0.8 | 0.05 | 2.80× | k = 8: 3.09× |
| 0.8 | 0.10 | 2.40× | k = 6: 2.47× |
| 0.9 | 0.05 | 3.41× | k = 10: 4.57× |
| 0.9 | ~0 (n-gram lookup) | ~4.1× | grows with k |

Three lessons for production:

* A **cheaper drafter** (smaller c) allows a longer k. This is why EAGLE (a one-layer head) and n-gram (no model at all) beat a separate 1B draft model in many setups, even with a lower α.
* α is a property of the **workload**, not of the method alone. The same EAGLE-3 head can show α = 0.8 on code and α = 0.5 on creative writing.
* Real acceptance is often not independent per position: tokens are easier inside a copied span and harder at its end. Check your own per-position rates against α, α², α³ (section 7 shows how). Use the formula for intuition and the measured **mean acceptance length** for decisions.

### 🧪 Try it yourself: find the best k for your α and c

🧮 **Python on any laptop, no GPU** · 5 minutes.

```python
# best_k.py
def expected_tokens(a, k):
    return (1 - a ** (k + 1)) / (1 - a)

def speedup(a, k, c):
    return expected_tokens(a, k) / (1 + k * c)

for a in (0.5, 0.6, 0.7, 0.8, 0.9):
    for c in (0.02, 0.05, 0.1, 0.2):
        best = max(range(1, 11), key=lambda k: speedup(a, k, c))
        print(f"alpha={a} c={c:<4}  best k={best:2d}  speedup={speedup(a, best, c):.2f}x  "
              f"(k=4 gives {speedup(a, 4, c):.2f}x)")
```

Expected output: 20 lines. For example `alpha=0.6 c=0.1   best k= 3  speedup=1.67x  (k=4 gives 1.65x)` and `alpha=0.8 c=0.05  best k= 8  speedup=3.09x  (k=4 gives 2.80x)`.

**What to notice:**

* At low α (0.5) with an expensive drafter (c = 0.2), the best speedup is only 1.25×. Spending a GPU on a draft model for this workload is a poor trade.
* Pick a measured α from vLLM (section 7), put it in this script, and compare the predicted speedup with your measured one. A big gap means the target pass is not "free" anymore (batch too large) or the draft is slower than you think.

---

## 4. Why the output is exactly the same

### Picture it

The head chef has a strict checklist. If the junior chef preps a dish more often than the head chef would, the head chef keeps it only part of the time. If the junior chef preps it less often than the head chef would, the head chef always keeps it, and also picks it when redoing a wrong step. The two effects balance exactly. Guests get the head chef's menu, with the same odds, every time.

![Why the output is exact](../assets/boards/inference/inf-speculative-decoding-rejection.png)

People often assume speculation trades quality for speed. It does not. With the right accept/reject rule, the tokens come from **exactly** the target's distribution, at any temperature.

### Greedy decoding (temperature 0)

Accept a draft token only if it is the target's top token. On the first mismatch, output the target's top token. Every output token is the target's top token, so the text is identical to target-only greedy decoding.

### Sampling (temperature > 0): rejection sampling

Let p be the target's distribution (its odds for each next token) and q the draft's distribution at one position. The draft sampled token x from q.

1. Accept x with probability **min(1, p(x) / q(x))**.
2. If rejected, sample a new token from the **residual** distribution: `max(0, p − q)`, normalized to sum to 1.

Why this works, in words: tokens that the draft **under-proposes** (p > q) are always accepted when proposed, and they also get extra probability from the residual. Tokens the draft **over-proposes** (q > p) are accepted only part of the time. The two effects add up to exactly p. The probability of acceptance at one position is `α = Σ min(p(x), q(x))`, which is the "overlap" of the two distributions.

### The numbers: a worked example with 5 tokens

| Token | Target p | Draft q | min(p, q) | Residual max(0, p − q) |
|---|---|---|---|---|
| the | 0.50 | 0.30 | 0.30 | 0.20 |
| cat | 0.20 | 0.40 | 0.20 | 0 |
| sat | 0.15 | 0.10 | 0.10 | 0.05 |
| on | 0.10 | 0.10 | 0.10 | 0 |
| mat | 0.05 | 0.10 | 0.05 | 0 |
| **sum** | 1.00 | 1.00 | **α = 0.75** | 0.25 → normalized: the 0.8, sat 0.2 |

Check "the": the draft proposes it with probability 0.30 and it is always accepted (p > q), so 0.30. Rejections happen with probability 0.25, and then "the" is chosen with 0.8, so 0.25 × 0.8 = 0.20. Total 0.30 + 0.20 = **0.50** = p("the"). Exact.

### 🧪 Try it yourself: prove exactness with 200,000 samples

🧮 **Python on any laptop, no GPU** · 5 minutes.

```python
# spec_sampling.py   (pip install numpy)
import numpy as np

rng = np.random.default_rng(42)
vocab = ["the", "cat", "sat", "on", "mat"]
p = np.array([0.50, 0.20, 0.15, 0.10, 0.05])   # target (big model)
q = np.array([0.30, 0.40, 0.10, 0.10, 0.10])   # draft (small model)

def one_step():
    x = rng.choice(5, p=q)                       # 1. draft samples a token
    if rng.random() < min(1.0, p[x] / q[x]):     # 2. accept with prob min(1, p/q)
        return x, True
    residual = np.maximum(p - q, 0)              # 3. on reject, sample the residual
    return rng.choice(5, p=residual / residual.sum()), False

N = 200_000
out = np.zeros(5); accepted = 0
for _ in range(N):
    tok, ok = one_step()
    out[tok] += 1; accepted += ok

print("token   target p   spec-decode output")
for i, w in enumerate(vocab):
    print(f"{w:6s}  {p[i]:8.3f}   {out[i]/N:8.3f}")
print(f"acceptance rate measured: {accepted/N:.3f}")
print(f"acceptance rate theory  : {np.minimum(p, q).sum():.3f}  (= sum of min(p, q))")
```

Expected output (this seed):

```
token   target p   spec-decode output
the        0.500      0.500
cat        0.200      0.200
sat        0.150      0.151
on         0.100      0.099
mat        0.050      0.050
acceptance rate measured: 0.750
acceptance rate theory  : 0.750  (= sum of min(p, q))
```

**What to notice:**

* The output column matches p, not q, even though the draft overweights "cat" by 2×.
* Make q very different from p (for example `q = [0.05, 0.05, 0.1, 0.4, 0.4]`). The output still matches p; only the acceptance rate falls. **A bad drafter costs speed, never correctness.**
* Set q equal to p. The acceptance rate becomes 1.0.

> 🙋 **Question:** *"If it is mathematically exact, why do I sometimes see slightly different text with speculation on, even at temperature 0?"*
>
> The maths is exact; the floating-point arithmetic is not. Verifying 5 positions in one pass uses different kernel shapes and a different order of additions than 5 single-token passes. Two logits that are almost equal can swap order, and greedy decoding then picks a different token. Batching causes the same effect without speculation. The output distribution is still the target's. Some engines also offer **lossy** variants (vLLM's docs list a "FLy verification (lossy)" mode) that accept "close enough" tokens for more speed. Those are no longer exact, so evaluate them like a quantization change ([Lesson 8](quantization.md)).

---

## 5. Where the drafts come from

### Picture it

There are five kinds of junior chef. One is a smaller chef from the same school (a draft model). One copies the next line from the recipe already on the counter (n-gram). The others are apprentices trained to watch the head chef's hands (Medusa, EAGLE) or a skill the head chef learned in training (MTP).

![Five ways to get draft tokens](../assets/boards/inference/inf-speculative-decoding-methods.png)

### 1. A draft model

A small model of the **same family** with the **same tokenizer**: Qwen3-0.6B for Qwen3-8B, Llama-3.2-1B for Llama-3.1-8B. No training is needed. Costs: the draft's weights and its own KV cache take GPU memory, and each draft token costs one draft pass (c ≈ 0.05-0.2). Typical α on chat: about 0.5-0.7 (measure it).

### 2. n-gram / prompt lookup

No model at all. Look at the last n tokens of the output. If the same n tokens appear earlier in the prompt, propose the tokens that followed them there. In vLLM, `prompt_lookup_min` and `prompt_lookup_max` set the n-gram sizes it tries.

This is ideal when the output **copies** the input. Examples: code edits (Cursor-style apply, and Kettle Agent's night edits), RAG answers that quote the retrieved chunks (as local0's answers do), summaries with quotes, JSON that repeats field names, and tool calls that echo arguments. It is useless for creative writing. Cost: c ≈ 0, no extra memory.

**Suffix decoding** extends the idea: it keeps a tree of earlier outputs (across requests, not only the current prompt) and proposes from it. This helps agents that repeat similar outputs. vLLM supports it with `"method": "suffix"`. vLLM's suffix method needs the arctic-inference package (`pip install arctic-inference`); see the docs for your version.

**In real products:**

* **Cursor "fast apply".** When Cursor applies an edit to a file, most of the output is the old file, unchanged. Cursor's 2024 post "Editing Files at 1000 Tokens per Second" describes **speculative edits**: the guesses come from a deterministic algorithm (the existing code), not from a draft model. They report about 1,000 tokens/s on a 70B model, about 13× faster than normal decode of Llama-3-70B.
* **OpenAI Predicted Outputs.** The Chat Completions API takes a `prediction` parameter. You send the text you expect (for example, the current file), and the model uses it as the draft. The usage object reports `rejected_prediction_tokens`, and you pay for them. This is acceptance rate, visible on your invoice.

### 3. Medusa heads

**Medusa** (Cai et al., 2024) adds a few extra output heads to the target model. Head i predicts the token i positions ahead, from the same last hidden state. The heads propose a small **tree** of candidates, and the target verifies the whole tree in one pass with a tree-shaped attention mask. You train only the heads (the target stays frozen). The paper reports about 2.2-3.6× speedup. Recent vLLM releases do not list Medusa in their speculative decoding docs; check your version.

### 4. EAGLE, EAGLE-2, EAGLE-3

**EAGLE** (Li et al., 2024) trains a small head (about one transformer layer) that drafts at the **feature level**. It reads the target's hidden states (its internal working notes) from the last step plus the token embedding, and predicts the next hidden state and token. Because it sees the target's own features, it guesses much better than an independent small model, at a very low cost.

* **EAGLE-2** makes the draft tree **dynamic**: it expands the branches where the draft is confident.
* **EAGLE-3** ("training-time test") feeds features from several target layers (low, middle, high) and trains the head on its own predictions, which removes a training/inference mismatch. The paper reports up to about 6.5× speedup in its best settings and about 1.4× over EAGLE-2.

Ready-made heads exist on Hugging Face, for example `RedHatAI/Qwen3-8B-speculator.eagle3`, `RedHatAI/Llama-3.1-8B-Instruct-speculator.eagle3` and `yuhuili/EAGLE3-LLaMA3.1-Instruct-8B`. EAGLE-3 is the usual first choice in vLLM and SGLang today.

### 5. MTP (multi-token prediction)

The model itself is **trained** with extra modules that predict tokens further ahead. DeepSeek-V3 has one MTP module that predicts the token after next. At serving time the module is the drafter. The DeepSeek-V3 report gives 85-90% acceptance for that second token and about 1.8× tokens per second. Newer open models (for example some Qwen, GLM and MiMo checkpoints) also ship MTP layers. vLLM uses `"method": "mtp"` for them.

**In real products: DeepSeek-V3.** The model is trained with **multi-token prediction (MTP)** modules. The technical report says the second predicted token is accepted 85-90% of the time, which gives about 1.8× tokens per second. One extra guess that is right almost 9 times in 10 is close to a free second token.

### The methods side by side

| Method | Extra training | Extra GPU memory | Draft cost c | Typical α (approx, measure yours) | Best for |
|---|---|---|---|---|---|
| Draft model | none | draft weights + draft KV | 0.05-0.2 | 0.5-0.7 on chat | quick start, general text |
| n-gram / prompt lookup | none | none | ~0 | very high on copies, ~0 on new text | code edits, RAG, quotes |
| Suffix decoding | none | small (CPU tree) | ~0 | high on repeated agent outputs | agents, repeated tasks |
| Medusa | heads only | small | small | moderate | single-model deploy |
| EAGLE-3 | head (hours of GPU) | small (~ one layer) | ~0.02-0.05 | 0.6-0.8 on chat | general default today |
| MTP | part of pre-training | small | small | ~0.85-0.9 for 1 token (DeepSeek-V3) | models that ship it |

> 🙋 **Question:** *"Can I use Llama-3.2-1B as the draft for Qwen3-8B? Both are small and fast."*
>
> No. The draft must propose **token IDs that the target understands**, so both need the same tokenizer and vocabulary. Llama and Qwen tokenizers split text differently and number tokens differently. Use a draft from the same family (Qwen3-0.6B for Qwen3-8B), or a method that does not need a separate model (n-gram, EAGLE-3 trained for that target, MTP).

---

## 6. When it helps and when it hurts

### Picture it

At night the head chef has one table and plenty of idle time, so checking prep is free. During the dinner rush (remember Lesson 1) the head chef is cooking for 64 tables at once. Now every wrong prep step costs real cooking time, and the junior chef gets in the way.

![Speculation spends spare compute](../assets/boards/inference/inf-speculative-decoding-batch.png)

### It helps when

* **The batch is small.** One Claude Code user editing a file, a coding agent in a loop, a single voice call. Decode is far below the ridge point (the load, roughly the batch size for decode, where the GPU stops waiting on memory and starts waiting on math, from Lesson 3), so verification is almost free (section 1).
* **The output is predictable.** Code edits, refactors, structured JSON, quotes from context, translation of near-identical text, boilerplate. α is high.
* **Latency per user matters more than total throughput.** A voice agent has about 300 ms for the first audio and needs the text faster than speech. Speculation cuts TPOT at the same hardware cost.
* **Temperature is low.** At temperature 0 the target is deterministic, and a good drafter matches it often. At high temperature the target itself is unpredictable, so α falls.

### It hurts when

* **The batch is large.** At a Black Friday rush with 64+ requests per step, the GPU is already close to compute-bound. Each draft token is real extra compute, and rejected tokens are pure waste. Throughput (tokens/s for the whole server) can **fall** below the no-speculation baseline.
* **The text is creative or random.** Story writing at temperature 1.0, brainstorming. α can fall to 0.3-0.5, and the draft work is wasted.
* **Memory is tight.** A draft model needs its own weights and KV cache, which reduces the KV cache space for the target, so fewer requests fit.
* **You measure only tokens/s.** Speculation makes output arrive in **bursts** (3 tokens, then 1, then 5). Mean TPOT improves, but ITL becomes uneven. For a smooth streaming UI, look at ITL p99 as well.

### What production systems do

* Many providers enable speculation for **latency-optimized** tiers and endpoints, and lower k or turn it off for **throughput** tiers.
* vLLM's docs list **dynamic speculative decoding** and **adaptive verification** features that change the draft length at runtime, for example from the batch size or the recent acceptance. Check the docs of your version for the exact options.
* For **agent platforms**, n-gram or suffix decoding is often enabled by default, because agent outputs repeat tool names, arguments and file content.

### In real products

* **Groq.** In late 2024 Groq launched a Llama 70B endpoint with speculative decoding. Artificial Analysis measured about 1,665 output tokens/s, about 6× their earlier 70B speed on the same chips.
* **Cerebras.** Cerebras serves Llama 70B models at 2,000+ tokens/s. Their changelog warns that with speculative decoding, output speed can vary by up to 20% from the average. The speed depends on how predictable your text is.
* **Google Search.** Google Research wrote that speculative decoding is used in AI Overviews in Search, to answer faster at the same quality.

> 🙋 **Question:** *"Does speculative decoding also make TTFT faster?"*
>
> No. TTFT is set by prefill, and speculation works only on decode. It can make TTFT slightly **worse**: a draft model must also prefill the prompt (small cost), and EAGLE needs the target's hidden states, which come from the target's prefill anyway. For a long-prompt agent (100k tokens of repo context in Claude Code), prefix caching and chunked prefill matter for TTFT; speculation matters for the long answer that follows.

---

## 7. Speculative decoding in vLLM

All settings go into one JSON flag: `--speculative-config`. The older `--speculative-model` and `--num-speculative-tokens` flags were removed; old blog posts still show them. The examples below use Qwen3-8B, the same model family as local0's Ollama model.

```bash
# n-gram / prompt lookup: no extra model
vllm serve Qwen/Qwen3-8B --max-model-len 8192 \
  --speculative-config '{"method": "ngram", "num_speculative_tokens": 4, "prompt_lookup_min": 2, "prompt_lookup_max": 5}'

# Draft model of the same family
vllm serve Qwen/Qwen3-8B --max-model-len 8192 \
  --speculative-config '{"method": "draft_model", "model": "Qwen/Qwen3-0.6B", "num_speculative_tokens": 4}'

# EAGLE-3 head trained for this target
vllm serve Qwen/Qwen3-8B --max-model-len 8192 \
  --speculative-config '{"method": "eagle3", "model": "RedHatAI/Qwen3-8B-speculator.eagle3", "num_speculative_tokens": 3}'

# MTP, for a model that ships MTP layers (the model key can often be omitted)
vllm serve <model-with-mtp-layers> --speculative-config '{"method": "mtp", "num_speculative_tokens": 1}'
```

These formats come from the vLLM speculative decoding docs (developer preview, late 2026). Options and method names change between releases, so check the docs page for your version.

### Reading the acceptance metrics

vLLM logs a line like this every few seconds while speculation is active:

```
SpecDecoding metrics: Mean acceptance length: 2.87, Accepted throughput: 61.20 tokens/s, Drafted throughput: 98.40 tokens/s, Accepted: 612 tokens, Drafted: 984 tokens, Per-position acceptance rate: 0.815, 0.605, 0.446, Avg Draft acceptance rate: 62.2%
```

(The numbers here are an illustration; the field names are from the vLLM source.)

How to read it:

* **Mean acceptance length** = 1 + accepted / number of drafts. It counts the bonus or correction token, so it is "tokens per target pass", the same quantity as E[tokens per step] in section 3. Here 1 + 612 / 328 drafts = 2.87.
* **Avg Draft acceptance rate** = accepted draft tokens / drafted tokens. Here 612 / 984 = 62.2%.
* **Per-position acceptance rate**: the share of drafts where position 1, 2, 3 was accepted. It falls with position. If the last position is very low (for example below 0.2), reduce `num_speculative_tokens`.

The same data is on the Prometheus endpoint `/metrics` as counters: `vllm:spec_decode_num_drafts`, `vllm:spec_decode_num_draft_tokens`, `vllm:spec_decode_num_accepted_tokens` and `vllm:spec_decode_num_accepted_tokens_per_pos` (with a `position` label). In Prometheus the counters have a `_total` suffix. For a Grafana panel ([Lesson 12: Observability](observability.md)):

```
# acceptance rate over 5 minutes
rate(vllm:spec_decode_num_accepted_tokens_total[5m]) / rate(vllm:spec_decode_num_draft_tokens_total[5m])
# mean acceptance length
1 + rate(vllm:spec_decode_num_accepted_tokens_total[5m]) / rate(vllm:spec_decode_num_drafts_total[5m])
```

Connect the metric to the formula. If mean acceptance length is 2.87 at k = 3, solve (1 − α⁴)/(1 − α) = 2.87 → α ≈ 0.78 under the independent model. The "Avg Draft acceptance rate" (62%) is a different number: it is accepted/drafted, and a draft at position 3 counts only if positions 1 and 2 were also accepted. Under the same model it equals (α + α² + α³)/3 = (0.78 + 0.61 + 0.48)/3 ≈ 0.62, which matches. The per-position rates 0.815, 0.605, 0.446 are close to α, α², α³. So do not use the "draft acceptance rate" as α in `best_k.py`. Use per-position 1 (≈ α), or solve for α from the mean acceptance length.

### 🧪 Try it yourself: speculative decoding on your Mac with llama.cpp

**💻 Mac** · 30 minutes · about 6 GB of downloads.

llama.cpp supports a draft model in `llama-server`. This shows the effect on Apple silicon at batch 1.

```bash
brew install llama.cpp
pip install -U "huggingface_hub[cli]"
hf download Qwen/Qwen2.5-Coder-7B-Instruct-GGUF qwen2.5-coder-7b-instruct-q4_k_m.gguf --local-dir gguf
hf download Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF qwen2.5-coder-0.5b-instruct-q8_0.gguf --local-dir gguf

# Baseline (no draft), port 8080
llama-server -m gguf/qwen2.5-coder-7b-instruct-q4_k_m.gguf -c 8192 --metrics --port 8080
# In another run: with the 0.5B draft
llama-server -m gguf/qwen2.5-coder-7b-instruct-q4_k_m.gguf -md gguf/qwen2.5-coder-0.5b-instruct-q8_0.gguf \
  -c 8192 --metrics --port 8080 --spec-draft-n-max 8
```

The name of the draft-length flag changed in 2026 builds (`--spec-draft-n-max`; older builds use `--draft-max`). Run `llama-server --help | grep -i draft` to see the names in your build.

Use the `spec_bench.py` script from the GPU lab below with `--base-url http://localhost:8080 --model qwen --concurrency 1 --rounds 3`. With `--metrics`, llama-server exposes `llamacpp:spec_decode_num_draft_tokens_total` and `llamacpp:spec_decode_num_accepted_tokens_total`, and the script reads them.

Expected shape: on the `edit` workload, output tokens/s rises clearly with the draft (often 1.5-2.5× on a 7B Q4 model, but it varies by chip). On the `creative` workload, the gain is small or negative. The acceptance rate is much higher on `edit`.

**What to notice:**

* The Mac's unified memory bandwidth (for example about 400 GB/s on an M-series Max chip, about 100-120 GB/s on a base chip) is the limit for the 7B model. That limit is why speculation helps here too.
* The 0.5B draft is not free on a Mac: it uses the same memory bandwidth. A larger draft (1.5B) often makes things slower.

---

## 8. Lab: measure speedup vs batch size

This is the lab that answers the Kettle ticket: how much faster are night edits, and at what traffic level must the trick switch off?

### 🧪 Try it yourself: speedup vs batch size: baseline, n-gram, draft, EAGLE-3

**☁️ GPU** · one rented A100 or H100 80 GB (a 24 GB card works up to concurrency ~16) · about 2 GPU hours.

**Hardware:** one A100 80 GB (about $1.2-1.8/hour) or one H100 80 GB (about $2-3/hour) on RunPod, Lambda or Vast.ai. An RTX 4090 or L4 (24 GB, about $0.35-0.80/hour) works up to about concurrency 16 with `--max-model-len 4096`. Prices are approximate for late 2026; check the current price. Budget: about 2 GPU hours.

**Step 1: the benchmark client.** It runs two workloads: `edit` (rename a function in a 60-line file and return the whole file, temperature 0) and `creative` (a new story, temperature 1.0). It reads the vLLM spec-decode counters from `/metrics` before and after each run. It was tested against Ollama (no counters) for the timing part.

```python
# spec_bench.py   (pip install openai)
# python spec_bench.py --model Qwen/Qwen3-8B --tag ngram --concurrency 1 4 16 64
import argparse, asyncio, json, re, time, urllib.request
from openai import AsyncOpenAI

SOURCE = "\n".join(
    f"def handler_{i}(request):\n    user = load_user(request.user_id)\n"
    f"    if not user.active:\n        return error(403, 'inactive user {i}')\n"
    f"    return ok(process_{i}(user, request.payload))\n" for i in range(12))
WORKLOADS = {
    # Output copies most of the prompt: n-gram and EAGLE drafts are right most of the time.
    "edit": dict(temperature=0.0, prompt="Rename load_user to fetch_user everywhere. Return the FULL file, "
                 "code only, no explanation.\n\n```python\n" + SOURCE + "\n```"),
    # Output is new, sampled text: drafts are often wrong.
    "creative": dict(temperature=1.0, prompt="Write an original, surprising short story about a lighthouse "
                     "keeper who collects sounds. About 400 words."),
}

def spec_counters(metrics_url):
    """Sum spec-decode counters from /metrics (vLLM or llama-server --metrics). {} if none."""
    try: text = urllib.request.urlopen(metrics_url, timeout=5).read().decode()
    except Exception: return {}
    out = {}
    for name in ("num_drafts", "num_draft_tokens", "num_accepted_tokens"):   # vllm:... or llamacpp:...
        vals = re.findall(rf"^(?:vllm|llamacpp):spec_decode_{name}(?:_total)?(?:{{[^}}]*}})? ([0-9.e+]+)$",
                          text, re.M)
        out[name] = sum(float(v) for v in vals)
    return out

async def one(client, model, wl, max_tokens):
    t0 = time.perf_counter(); first = None; usage = None
    stream = await client.chat.completions.create(
        model=model, stream=True, max_tokens=max_tokens, temperature=wl["temperature"],
        messages=[{"role": "user", "content": wl["prompt"]}], stream_options={"include_usage": True},
        extra_body={"chat_template_kwargs": {"enable_thinking": False}})   # Qwen3: no <think> block
    async for ch in stream:
        if ch.usage: usage = ch.usage
        if first is None and ch.choices and ch.choices[0].delta.content: first = time.perf_counter()
    end = time.perf_counter()
    n = usage.completion_tokens if usage else 0
    return n, (end - (first or end)) / max(n - 1, 1)

async def run(args, name, conc):
    client = AsyncOpenAI(base_url=args.base_url + "/v1", api_key="none", timeout=900)
    wl = WORKLOADS[name]
    before = spec_counters(args.base_url + "/metrics")
    t0 = time.perf_counter()
    res = await asyncio.gather(*(one(client, args.model, wl, args.max_tokens) for _ in range(conc * args.rounds)))
    wall = time.perf_counter() - t0
    after = spec_counters(args.base_url + "/metrics")
    row = {"tag": args.tag, "workload": name, "concurrency": conc,
           "output_tok_per_s": round(sum(n for n, _ in res) / wall, 1),
           "tpot_ms_mean": round(1000 * sum(t for _, t in res) / len(res), 2)}
    if after.get("num_drafts", 0) > before.get("num_drafts", 0):
        d = {k: after[k] - before.get(k, 0) for k in after}
        row["acceptance_rate"] = round(d["num_accepted_tokens"] / d["num_draft_tokens"], 3)
        row["mean_acceptance_length"] = round(1 + d["num_accepted_tokens"] / d["num_drafts"], 2)
    return row

async def main(args):
    rows = []
    for name in args.workloads:
        await run(args, name, 1)                                  # warm-up, not recorded
        for conc in args.concurrency:
            row = await run(args, name, conc); rows.append(row); print(json.dumps(row))
    json.dump(rows, open(f"spec-{args.tag}.json", "w"), indent=2)

ap = argparse.ArgumentParser()
ap.add_argument("--base-url", default="http://localhost:8000")      # no /v1: /metrics lives at the root
ap.add_argument("--model", required=True)
ap.add_argument("--tag", required=True)                             # baseline, ngram, draft, eagle3
ap.add_argument("--concurrency", type=int, nargs="+", default=[1, 4, 16, 64])
ap.add_argument("--workloads", nargs="+", default=["edit", "creative"])
ap.add_argument("--rounds", type=int, default=2)                    # requests per slot
ap.add_argument("--max-tokens", type=int, default=600)
asyncio.run(main(ap.parse_args()))
```

**Step 2: run four servers, one at a time.** Start each, run the client, stop it.

```bash
pip install vllm openai matplotlib pandas
vllm serve Qwen/Qwen3-8B --max-model-len 8192                                        # tag: baseline
vllm serve Qwen/Qwen3-8B --max-model-len 8192 \
  --speculative-config '{"method": "ngram", "num_speculative_tokens": 4, "prompt_lookup_min": 2, "prompt_lookup_max": 5}'   # tag: ngram
vllm serve Qwen/Qwen3-8B --max-model-len 8192 \
  --speculative-config '{"method": "draft_model", "model": "Qwen/Qwen3-0.6B", "num_speculative_tokens": 4}'   # tag: draft
vllm serve Qwen/Qwen3-8B --max-model-len 8192 \
  --speculative-config '{"method": "eagle3", "model": "RedHatAI/Qwen3-8B-speculator.eagle3", "num_speculative_tokens": 3}'   # tag: eagle3

# in a second terminal, for each server:
python spec_bench.py --model Qwen/Qwen3-8B --tag baseline     # then ngram, draft, eagle3
```

Each run prints 8 JSON lines (2 workloads × 4 concurrencies), for example:
`{"tag": "ngram", "workload": "edit", "concurrency": 1, "output_tok_per_s": ..., "tpot_ms_mean": ..., "acceptance_rate": ..., "mean_acceptance_length": ...}`.

**Step 3: plot speedup vs batch size.**

```python
# plot_spec.py
import json, pandas as pd, matplotlib.pyplot as plt
rows = sum((json.load(open(f"spec-{t}.json")) for t in ["baseline", "ngram", "draft", "eagle3"]), [])
df = pd.DataFrame(rows)
base = df[df.tag == "baseline"].set_index(["workload", "concurrency"]).output_tok_per_s
df["speedup"] = df.apply(lambda r: r.output_tok_per_s / base[(r.workload, r.concurrency)], axis=1)
fig, axes = plt.subplots(1, 2, figsize=(11, 4), sharey=True)
for ax, wl in zip(axes, ["edit", "creative"]):
    for tag, g in df[(df.workload == wl) & (df.tag != "baseline")].groupby("tag"):
        ax.plot(g.concurrency, g.speedup, marker="o", label=tag)
    ax.axhline(1.0, color="grey", ls="--"); ax.set_xscale("log", base=2)
    ax.set_title(f"{wl} workload"); ax.set_xlabel("concurrency")
axes[0].set_ylabel("throughput vs baseline"); axes[0].legend()
fig.tight_layout(); fig.savefig("spec-speedup.png", dpi=150)
```

**Expected shape (direction, not exact numbers):**

* `edit` at concurrency 1: all three methods above 1.0×. n-gram and EAGLE-3 show the highest acceptance, because the output copies the prompt.
* `creative` at concurrency 1: gains are small. The draft model may be near 1.0× or below.
* As concurrency grows, every curve falls toward 1.0×, and some cross below it at 16-64.
* TPOT per request improves more than whole-server throughput at high concurrency, or it gets worse; write both down.

**What to notice:**

* Compare `mean_acceptance_length` on `edit` vs `creative` for the same method. The method did not change, the workload did.
* Find the concurrency where each curve crosses 1.0×. That is the batch size above which your router or gateway should send traffic to a non-speculative pool, or where you lower k.
* Run the draft-model server and check the "GPU KV cache size" line at startup against the baseline. The draft's weights and KV take memory from the target's KV cache.

---

## Production reality

* **Speculation is a per-workload decision.** A coding-agent pool (low batch, edit-heavy, latency-sensitive) and a batch summarization pool (high batch, throughput-sensitive) want different settings. At a gateway like Gravitee, route by workload type (a header, the API key's plan, or the tool name) to pools with different `--speculative-config`. [Lesson 11](gateway.md) builds that gateway.
* **Monitor acceptance like an SLO.** A prompt-template change or a new customer can drop α and silently remove your speed. Alert on mean acceptance length, not only on TPOT.
* **Count memory.** A draft model's weights and KV cache reduce the target's KV cache. EAGLE heads and n-gram cost almost nothing.
* **Bursty streams.** A user sees 4 tokens appear at once, then a pause. For voice agents that synthesize speech from text, the TTS engine must buffer this smoothly.
* **Billing.** OpenAI's Predicted Outputs bills rejected prediction tokens. If you build a similar feature on your own platform, decide who pays for wasted drafts.

> 🙋 **Question:** *"Groq and Cerebras are already very fast because of their SRAM-based chips. Why do they also need speculative decoding?"*
>
> Their chips keep weights in on-chip SRAM, which removes most of the memory-bandwidth wait. But decode is still sequential: token n + 1 needs token n. Each pass still has a fixed cost (moving data between chips, running all layers in order). Speculation gives several tokens per pass, so it multiplies whatever pass speed the hardware has. Groq reported about a 6× speed boost for its 70B endpoint with it (about 1,665 tokens/s). The Cerebras note about speed varying by up to 20% is the acceptance rate showing through.

---

## How the story ends

You run the lab on a rented H100 with Qwen3-8B and fill in the table. Your exact numbers depend on the GPU and the engine version, but the shape matches section 8.

* **Night edits.** On the `edit` workload at concurrency 1, n-gram and EAGLE-3 accept most drafts, because the answer copies the file. In an example run, the n-gram row could show a mean acceptance length near 2.9 and about 2× the baseline output tokens/s (your numbers will differ). That is lower than the formula predicts, because drafting and verification are not completely free. The night user's file now types about twice as fast, on the same GPU, with exactly the same text.
* **Daytime peak.** As concurrency grows to 16-64, every curve falls toward 1.0×, and some cross below it. At peak, speculation costs throughput.
* **The decision.** You read the crossover concurrency from the chart. Edit traffic at low load goes to a pool with `--speculative-config` (n-gram, k = 4). Above the crossover, the gateway sends traffic to the baseline pool, so speculation is switched off at peak. A Grafana panel shows the mean acceptance length per workload, with an alert if it drops after a prompt change.

You close the ticket with one chart: speedup vs concurrency, one line per method. Every claim points to a cell in the table.

---

## 🛠️ Build it

Add a speculative decoding section to your benchmark repo (the same repo as the [quantization matrix](quantization.md), the Part 3 project).

**Table template** (one row per method × workload × concurrency):

Header: `GPU ___ · vLLM ___ · target Qwen/Qwen3-8B BF16 · max-model-len 8192 · max_tokens 600 · date ___`

| Method | k | Workload | Concurrency | Output tok/s | Speedup vs baseline | TPOT mean (ms) | Acceptance rate | Mean acceptance length | KV cache tokens at startup |
|---|---|---|---|---|---|---|---|---|---|
| baseline | – | edit | 1 | | 1.00× | | – | – | |
| ngram | 4 | edit | 1 | | | | | | |
| draft_model (0.6B) | 4 | edit | 1 | | | | | | |
| eagle3 | 3 | edit | 1 | | | | | | |
| … | | creative | 1 … 64 | | | | | | |

**Charts:** `spec-speedup.png` (speedup vs concurrency, one line per method, one panel per workload). Add one more: predicted speedup from `best_k.py` with your measured α and c, next to measured speedup at concurrency 1.

**Write down one sentence per method**, each with a cell reference. Example: "EAGLE-3 gives __× on edit at c=1 (mean acceptance length __) and crosses 1.0× at c=__; above that, route to the baseline pool."

---

## ✅ Check yourself

1. Why does verifying 5 draft tokens at batch 1 cost about the same time as decoding 1 token?
<details><summary>Answer</summary>
Decode at batch 1 is memory-bound: each pass reads all weights (16.4 GB for Qwen3-8B), and that takes about 4.9 ms on an H100. The FLOPs for 1 token take about 0.017 ms, for 5 tokens about 0.08 ms. The weights are read once for all 5 positions, so the pass time is still about 4.9 ms.
</details>

2. α = 0.7, k = 4. What is E[tokens per step]? With a draft cost c = 0.1, what is the speedup?
<details><summary>Answer</summary>
E = (1 − 0.7⁵) / (1 − 0.7) = (1 − 0.168) / 0.3 = 2.77 tokens per target pass. Speedup ≈ 2.77 / (1 + 4 × 0.1) = 2.77 / 1.4 ≈ 1.98×.
</details>

3. A draft model proposes "cat" with q = 0.4, and the target gives p("cat") = 0.2. What is the chance to accept it? What happens on rejection?
<details><summary>Answer</summary>
Accept with min(1, 0.2 / 0.4) = 0.5. On rejection, sample from max(0, p − q) normalized. "cat" has p − q below 0, so it gets 0 in the residual. The final probability of "cat" is 0.4 × 0.5 = 0.2 = p, as required.
</details>

4. Your speculation gives 2.4× at concurrency 1 but 0.9× at concurrency 64. Explain, and give two fixes.
<details><summary>Answer</summary>
At concurrency 64 the GPU is close to compute-bound, so each extra draft position costs real compute, and rejected drafts waste it. Fixes: lower num_speculative_tokens (or use dynamic speculation that shrinks k as the batch grows), use a cheaper drafter (n-gram or EAGLE instead of a draft model), or route high-concurrency traffic to a pool without speculation.
</details>

5. Which method would you choose for (a) Cursor-style "apply this edit to the file", (b) a general chat model with a ready EAGLE-3 head, (c) DeepSeek-V3, (d) a story-writing app at temperature 1.0?
<details><summary>Answer</summary>
(a) n-gram / prompt lookup (or a custom "speculative edits" drafter that uses the file). (b) EAGLE-3. (c) its built-in MTP module. (d) probably none: α is low and the drafting is wasted; measure before you enable it.
</details>

6. vLLM shows "Mean acceptance length: 1.30" with num_speculative_tokens = 5. What does it mean, and what do you change?
<details><summary>Answer</summary>
On average each target pass gives only 1.3 tokens: 0.3 accepted drafts per step. Almost all 5 drafts are wasted, and you pay for them. Lower num_speculative_tokens to 1-2, change the drafter, or turn speculation off for this workload. Check the per-position acceptance rate to see where it drops.
</details>

7. Does speculative decoding change the model's answers? Answer for greedy and for sampling.
<details><summary>Answer</summary>
In theory no, for both. Greedy: only target-top tokens are kept, so the text is identical. Sampling: rejection sampling with min(1, p/q) and the residual max(0, p − q) gives exactly the target distribution. In practice, floating-point differences between batched and single-token kernels can flip near-ties, as batching also does. Lossy verification modes do change the distribution and need an eval.
</details>

---

## 🎯 Interview angle

Interviewers want to hear the **mechanism and the trade-off**, with numbers:

* **"Explain speculative decoding in two minutes."** Shape: "Decode is memory-bound, so at low batch the tensor cores are mostly idle. A cheap drafter proposes k tokens; the target verifies all of them in one pass, like a small prefill, and the pass costs about the same as one decode step. Accept left to right with min(1, p/q), sample the residual on the first rejection, and add a bonus token if all are accepted. Output distribution is exact. Expected tokens per pass is (1 − α^(k+1))/(1 − α); speedup divides that by (1 + kc)."
* **"When would you turn it off?"** "High batch, where we are near the ridge point and drafts cost real FLOPs; creative high-temperature traffic with low α; and memory-tight deployments where a draft model takes KV cache space. I would measure the crossover concurrency and route above it to a non-speculative pool."
* **"Draft model vs EAGLE vs n-gram?"** "Draft model: no training, but c is 0.05-0.2 and it costs memory. EAGLE-3: a one-layer head on the target's features, low c, high α, needs a trained head per target. n-gram: free, perfect for copy-heavy outputs like code edits and RAG, useless for new text."
* **"How do you know it is working in production?"** "vLLM exports `vllm:spec_decode_num_accepted_tokens` and `vllm:spec_decode_num_draft_tokens`; I graph acceptance rate and mean acceptance length per workload, next to TPOT and ITL p99, and alert when acceptance drops after a prompt change."
* **Follow-up trap:** "Does it help TTFT?" No, it is a decode optimization; TTFT is prefill.

---

## 📚 Go deeper

* Leviathan, Kalman, Matias, **"Fast Inference from Transformers via Speculative Decoding"** (ICML 2023), arXiv:2211.17192 (the expected-tokens and speedup formulas).
* Chen et al. (DeepMind), **"Accelerating Large Language Model Decoding with Speculative Sampling"** (2023), arXiv:2302.01318.
* Cai et al., **"Medusa: Simple LLM Inference Acceleration Framework with Multiple Decoding Heads"** (2024), arXiv:2401.10774.
* Li et al., **"EAGLE: Speculative Sampling Requires Rethinking Feature Uncertainty"** (2024), arXiv:2401.15077; **"EAGLE-2: Faster Inference of Language Models with Dynamic Draft Trees"** (2024), arXiv:2406.16858; **"EAGLE-3: Scaling up Inference Acceleration of Large Language Models via Training-Time Test"** (2025), arXiv:2503.01840.
* DeepSeek-AI, **"DeepSeek-V3 Technical Report"** (2024), arXiv:2412.19437 (MTP and its acceptance rate).
* Fu et al., **"Break the Sequential Dependency of LLM Inference Using Lookahead Decoding"** (2024), arXiv:2402.02057.
* Cursor blog, **"Editing Files at 1000 Tokens per Second"** (May 2024): https://cursor.com/blog/instant-apply
* OpenAI docs, **"Predicted Outputs"** (Chat Completions `prediction` parameter).
* Google Research blog, **"Looking back at speculative decoding"** (December 2024).
* vLLM docs, **Speculative Decoding** (methods, EAGLE, n-gram, draft model, MTP, suffix decoding): https://docs.vllm.ai/en/latest/features/speculative_decoding/
* Red Hat Developer, **"Fly, EAGLE3, fly! Faster inference with vLLM & speculative decoding"** (July 2025).
