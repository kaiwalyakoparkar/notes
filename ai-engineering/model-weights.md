# Model Weights & Training

> **Back to:** "weights" keep showing up: the [embedding table](embeddings.md), the [Q/K/V tables](attention.md), the [feed-forward layers](transformer.md), the [LM head](generation.md). This page pulls them together.

## What are model weights?

> 🙋 **My question:** *"What is model weights?"*
>
> **Model weights are all the numbers a model learned during training.** "Parameters" means the same thing. A "7B" model has about **7 billion** of them.

You've already met every group:

| Part of the model | What its weights do | Seen in |
|---|---|---|
| Embedding table | One row of numbers per token | [Embeddings](embeddings.md): 50,257 × 768 = 38.6M |
| Attention (`Wq`, `Wk`, `Wv` and more) | Turn each vector into its query, key and value | [Self-Attention](attention.md) |
| Feed-forward | Refine each vector. Where facts mostly live. | [Transformer Block](transformer.md): ~2/3 of a 7B model |
| LM head | Give a score to every vocabulary word | [Generating Text](generation.md) |

**On disk they're just files** of very long lists of numbers, e.g. `model-00001-of-00002.safetensors` + `model-00002-of-00002.safetensors` (7.6 GB in total for a small ~4B model).

**In one line: the weights *are* the model.** The code around them is small. The billions of learned numbers are what make it "know" language.

## How a model learns

![How a model learns](../assets/boards/ai/ai-training-loop.png)

1. At the start, **all weights are random numbers**.
2. **Guess:** show the model text and ask it to predict the next token.
3. **Measure:** compare the guess with the real next token. How wrong was it? (This "wrongness" number is the **loss**.)
4. **Nudge:** move **every** weight a tiny bit in the direction that would have made the guess less wrong. (The method that works out the right direction for billions of weights is called **backpropagation**, and moving step by step downhill on the loss is **gradient descent**. You don't need the maths for the idea.)
5. **Repeat** over trillions of tokens.

That's it. The three-sentence version:

* A model starts as random numbers.
* It guesses, gets told how wrong it was, and every number gets nudged to be slightly less wrong, trillions of times, with "predict the next token" as the task.
* Instruct and chat models are the same model after a second, smaller round of training on good question → answer examples.

### Training stages

| Stage | Data | Result |
|---|---|---|
| **Pre-training** | Internet-scale text | A **base model** that continues text |
| **Instruction tuning** | Good question → answer pairs | An assistant that answers |
| **Preference tuning** (RLHF / DPO) | People pick the better of two answers | Polite, helpful, safer answers |

More on the last two in [Fine-tuning](fine-tuning.md).

### Frozen weights

When training stops, the weights are **frozen**. The model **can't learn your documents** (or anything after its training cutoff) unless someone trains it again. This "frozen weights wall" is exactly why [RAG](rag.md) exists: instead of changing the weights, paste the facts into the prompt.

## Why the size matters: the VRAM rule

To run a model, all its weights must sit in GPU memory (**VRAM**):

```
memory for weights = number of weights × bytes per weight

7B × 2 bytes (16-bit)  = 14 GB
7B × 1 byte  (8-bit)   =  7 GB
7B × ~0.5 byte (4-bit) = ~4 GB
```

Storing each weight in fewer bits is **quantization**: smaller and faster, with a small loss in quality. Details in [Inference Engineering](inference.md).

## Weights vs the other numbers

It's easy to mix these up:

| | **Weights** | **Vectors during a run** | **Vectors in a vector DB** |
|---|---|---|---|
| What | The learned numbers of the model | Token vectors flowing through the blocks | One vector per chunk of your documents |
| Changes? | Fixed after training | Different for every sentence, thrown away after the run | Saved; updated when docs change |
| Lives | On the GPU | On the GPU, temporarily | In a database |
| Used by | **Computing with** them | Being transformed | **Searching through** them |

Weights are the **fixed machine**; run-time vectors are **what flows through it**. A vector DB holds **your documents at rest** for search. "Same kind of numbers, very different job."
