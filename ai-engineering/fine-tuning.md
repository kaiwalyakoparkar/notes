# Fine-tuning

> **Back to:** [Model Weights & Training](model-weights.md) showed the guess → measure → nudge loop that creates a model. Fine-tuning is **the same loop, run again, small and targeted**, on top of a model that already exists. It also builds on [quantization](inference.md#quantization), the [chat template](generation.md#base-model-vs-instruct-model-vs-chat-template) and [evaluation](evaluation.md).

## Three ways to change what a model does

![Three ways to change a model](../assets/boards/ai/ai-change-model.png)

| | Prompt | RAG | Fine-tuning |
|---|---|---|---|
| Analogy | a **sticky note** | an open **binder** | a **training course** |
| Changes | the instructions | the facts it can see | the **weights** |
| Good for | instructions, examples, format rules | **facts**: your docs, fresh data | **behaviour**: tone, format, a narrow skill done the same way every time |
| Cost / time | minutes, ~free | days, cheap | weeks, data + GPUs |

## When to fine-tune

Go down this path, cheapest first:

1. **Can a better prompt do it?** (clear instructions, a few examples) → stop here.
2. **Is the problem missing knowledge?** → **RAG**, not fine-tuning. Training facts into weights is expensive, and they go stale the moment the source changes.
3. **Is the problem behaviour?** A specific output format (always valid JSON with these fields), a house style, a narrow task you need to be fast, cheap and consistent, or a small model that should do one job as well as a big one → **fine-tune**.

**Rule of thumb: facts → RAG, behaviour → fine-tuning.**

## What fine-tuning actually does

Exactly the training loop, on **your examples**:

1. Show the model an input from your dataset.
2. It **guesses** an answer.
3. **Compare** with your ideal answer (the loss).
4. **Nudge** the weights a little toward the ideal.
5. Repeat over your dataset a few times (each full pass is an **epoch**).

Watch one example over training and the model's wrong guess slowly turns into your ideal answer.

## The data *is* the product

* Each example is an **input → ideal output** pair, written in the model's **chat template** (system / user / assistant).
* **Quality beats quantity.** A few hundred to a few thousand clean, consistent examples usually beat a big messy pile.
* **The model copies everything, including mistakes.** A dataset with 10% bad examples teaches the model to be bad about 10% of the time.
* Hold some examples back as a **validation set** (to watch for overfitting) and a **test set** (to measure at the end).

## Full fine-tuning vs LoRA vs QLoRA

![Full fine-tuning vs LoRA vs QLoRA](../assets/boards/ai/ai-lora.png)

**Full fine-tuning** updates **every** weight. It's heavy:

* Training needs far more memory than running: the weights **plus** gradients **plus** optimizer state for every weight. A 7B model overflows a single GPU, so you need a rack of them.
* Every customer or task gets a **full copy** of the model (14 GB each for a 7B).

**LoRA (Low-Rank Adaptation):**

* The base model is **frozen**: its weights don't change.
* A **thin adapter** (small extra matrices next to some layers) is trained instead, often well under 1% of the model's size.
* Like **sticky notes on a textbook**: the book stays the same, the notes change how you read it.
* Much less memory, and the adapter file is tiny (megabytes).

**QLoRA** = LoRA + a [quantized](inference.md#quantization) base: the frozen base is stored in **4-bit**, so a job that needed a rack of GPUs fits on **one GPU** (or a Mac). The adapter itself still trains in higher precision.

**Serving bonus:** keep **one base model** loaded and swap small adapters per task or per customer, instead of one full model copy each.

## A training run: when to stop

Track two numbers as training goes on:

* **Training loss:** error on the examples it trains on. Keeps going down.
* **Validation loss:** error on examples it **never trains on**. Goes down, then at some point starts going **up**.

When validation loss starts rising while training loss keeps falling, the model is **memorising** the training examples instead of learning the pattern. That's **overfitting**. Stop at (or roll back to) the point where validation loss was lowest. Too few steps → underfit; too many → overfit.

## Catastrophic forgetting

Train hard on one narrow skill and the model can get **worse at everything else**: picture a skills chart warping toward the one skill you trained. Three habits help:

1. **Mix in general examples** alongside your task data.
2. **Train gently:** lower learning rate, fewer epochs.
3. **Use LoRA:** the base stays frozen, so the original abilities are still there underneath (and you can always remove the adapter).

And **always measure general questions before and after**, not just your target task.

## Preference tuning: RLHF and DPO

Supervised fine-tuning teaches *"here is the right answer"*. But for many things (helpful, polite, safe, well-judged) there isn't one right answer, only **better and worse ones**.

* **Collect preferences:** show people two answers to the same prompt; they pick the better one.
* **RLHF** (Reinforcement Learning from Human Feedback): train a separate **reward model** to predict which answer people prefer, then train the LLM to produce answers that score high on it.
* **DPO** (Direct Preference Optimization): skip the reward model and nudge the LLM **directly** toward the preferred answer and away from the rejected one. Simpler and more stable, so it's widely used.

This is how chat models become polite and helpful: it's the third stage after pre-training and instruction tuning (see [training stages](model-weights.md#training-stages)).

## Prove it before you ship

Fine-tuning without evaluation is guessing. Before and after, on the **same** held-out test set:

* **Target task:** did the base → fine-tuned score actually go up? (e.g. % of tickets labelled with valid, correct JSON)
* **General questions:** did anything else get worse? (catastrophic forgetting)
* **Cost and speed:** is the smaller fine-tuned model actually cheaper and faster than prompting a bigger one?

Use the same graders and gate as any other change → [LLM Evaluation](evaluation.md#the-gate-and-the-loop).

## The whole decision path

1. Try the **prompt**.
2. Missing facts? → **RAG**.
3. Need consistent **behaviour** or a cheaper/smaller model for one task? → collect **clean examples** in the chat template.
4. Train a **LoRA** (or **QLoRA** if memory is tight); watch validation loss and **stop before overfitting**.
5. Optionally **preference-tune** (DPO) for style and judgement.
6. **Evaluate** target task + general skills against the base.
7. **Serve** one base model with swappable adapters.
