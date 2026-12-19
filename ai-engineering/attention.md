# Self-Attention

> **Back to:** after [Embeddings & Position](embeddings.md), every token has a vector that says what it is and where it is. But that vector is the **general** meaning of the word. It's the same in every sentence.

## The problem: same word, different meanings

* *"the bank raised its rates"* → `bank` = a money place
* *"we sat on the river bank"* → `bank` = the edge of a river

`bank` starts with **the same vector** in both. The **neighbours** decide the meaning: `rates` pulls it toward money, `river` pulls it toward water. So each word needs a way to **look at the other words and update itself**. That mechanism is **self-attention**.

## Idea 1: a plain average (doesn't work)

The simplest way to mix in context: replace `bank` with the average of all 5 word vectors. Each word gets a weight of **0.20**.

Problem: now `the` counts as much as `rates`, and `the` tells you nothing about money. Averaging loses the structure.

## Idea 2: a weighted average (this is attention)

Give each word a **different weight**: important words count more.

![Bank decides who to listen to](../assets/boards/ai/ai-attention-bank.png)

| word | the | bank | raised | its | rates |
|---|---|---|---|---|---|
| weight for updating `bank` | 0.02 | 0.55 | 0.14 | 0.02 | 0.27 |

The weights always **add up to 1** (100% of the attention gets shared out).

```
new "bank" = 0.55 × bank + 0.27 × rates + 0.14 × raised + a little of the rest
```

Now `bank` carries a "money" meaning. That's the whole idea of self-attention: **each word gets a new vector that is a weighted mix of the words it can see.**

> 🙋 **My question:** *"Who gives these weights to these tokens?"*
>
> **Nobody writes them by hand.** The model **calculates** them fresh for every sentence, using the [dot product](similarity.md#2-dot-product-same-direction-and-how-strong) you already know. What training learns is **how to ask good questions**, not the weights themselves. The next section shows how.

## How the weights are calculated: Query, Key, Value

![How the attention weights are calculated](../assets/boards/ai/ai-qkv.png)

Every word makes **three vectors** from its own vector, using three small learned tables (`Wq`, `Wk`, `Wv`, part of the model's weights):

| Vector | Plain-English role | Example for our sentence |
|---|---|---|
| **Query (Q)** | *"What am I looking for?"* | `bank` asks: "which words tell me what kind of bank I am?" |
| **Key (K)** | *"What do I contain?"*, a label | `rates` says "I'm about money"; `the` says "I'm a small grammar word" |
| **Value (V)** | *"What will I share if you pick me?"* | the information that actually gets mixed in |

Every word plays **all three roles** at once.

Then, following just `bank`:

1. **Score:** compare `bank`'s **query** with **every key** using the dot product. Good match = high score.
   `the 1.1 · bank 4.2 · raised 2.8 · its 0.7 · rates 3.5` (raw scores, not weights yet)
2. **Softmax:** a small formula that turns scores into weights: makes them all positive, makes them add up to 1, and makes big scores bigger and small scores tiny.
   → `0.02 · 0.55 · 0.14 · 0.02 · 0.27`
3. **Mix the values:** multiply each word's **value** by its weight and add them up → the **new `bank` vector**. Same size as before, now carrying "money".

Six steps for one token, end to end:
`bank` → makes Q, K, V → Q meets every K (scores) → softmax (weights) → weighted sum of Vs → `bank` in context.

## Every word does this, at the same time

> 🙋 **My question:** *"I didn't understand the 'full attention grid' slide. Explain it like you're explaining it to me."*
>
> Until now we followed **one** word: `bank` asked "who should I listen to?" and got 5 weights.
>
> But `bank` isn't special. **Every** word needs the same help: `rates` wants to know *rates of what?*, `raised` wants to know *who raised?*. So every word asks its own question and gets its own 5 weights.
>
> Think of **5 people at a table**. Each listens to the others, but not equally: they give most attention to whoever helps them understand.
>
> * `bank` listens mostly to itself (0.55) and `rates` (0.27).
> * `rates` listens mostly to itself (0.42) and `bank` (0.25), so it learns "these are *bank* rates".
>
> 5 words × 5 weights each = **a 5×5 table**. That table is the **attention grid**: each **row** is one word's listening pattern, and each row adds up to 1. The model computes all rows **at the same time**, which is why this runs so well on GPUs.

| asks ↓ / looks at → | the | bank | raised | its | rates |
|---|---|---|---|---|---|
| **the** | .42 | .18 | .14 | .12 | .14 |
| **bank** | .02 | .55 | .14 | .02 | .27 |
| **raised** | .05 | .30 | .35 | .05 | .25 |
| **its** | .06 | .24 | .10 | .30 | .30 |
| **rates** | .03 | .25 | .22 | .08 | .42 |

*(Example numbers to show the shape, not from a real model.)*

## No looking ahead: the causal mask

There's one more rule for models that **write** text (GPT, Llama, Claude…): a word may only look at **itself and the words before it**. When the model is writing word 3, word 4 doesn't exist yet, so it can't be allowed to peek during training either.

![Causal mask](../assets/boards/ai/ai-causal-mask.png)

* `the` (first) sees only itself.
* `bank` sees `the` and itself.
* `rates` (last) sees all 5.

The blocked half forms a triangle. This is the **causal mask**. Softmax shares the weights only among the allowed cells, so each row still adds up to 1.

> 💡 **Decoder vs encoder:** writing models (**decoders**, like GPT) use the mask and look backwards only. Models that only *read* (**encoders**, like BERT, used for embeddings and classification) look both ways, because the whole text is already there.

## The whole lecture in one sentence

> **Each word gets a new vector. The new vector is a weighted mix of the words it can see.**

"Weighted mix" = query, key, value and softmax. "That it can see" = the mask.

Next: running several attentions at once and stacking them → [Transformer Block](transformer.md)
