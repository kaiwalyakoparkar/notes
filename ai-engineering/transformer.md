# Transformer Block

> **Back to:** [Self-Attention](attention.md) showed how one word borrows meaning from the others with one set of weights. A real model does this many times, in many ways, stacked deep.

## Multi-head attention: many kinds of links at once

One attention **head** gives each word **one** set of weights, so it can follow only **one kind of link**, for example:

* **grammar:** `cat → sat` (who did the action?)
* **topic:** `cat → mat` (what is this about?)

One head can't do both well. So the model runs **several heads in parallel**, each with its **own** Q, K and V tables, so each one learns to look for a different kind of link.

Then:

1. Each head writes a small vector for each word.
2. The model **joins** these vectors side by side.
3. A **Linear layer** mixes them back into **one vector of the original size**.

## The block: always the same steps

![One transformer block](../assets/boards/ai/ai-transformer-block.png)

Multi-head attention is one part of a **transformer block**. A block always does:

1. **Multi-head attention:** words **share information** with each other.
2. **Add & Normalize:** add the block's **input back** to the result (a **shortcut**, also called a *residual connection*) and normalise the numbers.
3. **Feed-forward:** each word goes **alone** through the same small network, which works on what it just collected ("each word thinks alone").
4. **Add & Normalize** again.

Why each piece exists:

| Piece | Plain-English job | What breaks without it |
|---|---|---|
| **Attention** | Words share information | Every word stays its general dictionary meaning |
| **Shortcut (residual)** | Keeps the original signal flowing past each step | In a deep stack the signal fades and training fails |
| **Normalize (LayerNorm)** | Keeps the numbers in a stable range | Numbers blow up or shrink as they pass through many blocks |
| **Feed-forward** | Refines each word's vector on its own; this is where most "facts" and patterns are stored | The model can mix but can't really "think" about what it mixed |

> 💡 In a 7B model, roughly **two-thirds of all weights are in the feed-forward layers**, about 30% in attention, and only a few % in the embedding table.

## Stacking blocks

The output of a block has **the same shape as its input**, one vector per token, same size, just with more context mixed in. So you can feed it straight into another identical block, and another…

* Small models: about **12** blocks.
* Big models: **80+** blocks.
* Early blocks hold more surface detail (spelling, grammar); later blocks hold more meaning.

> 🙋 **My question:** *"'Blocks × N': is this, in the diagram, the vector?"*
>
> No. **"Blocks × N" is a process, not a vector.** It's the part of the model that **changes** vectors. Think of a factory line:
>
> * **Into the blocks:** one vector per token (table lookup + position). General meaning + place.
> * **Inside:** block 1 does attention + feed-forward, its output goes into block 2, and so on, N times (e.g. 32).
> * **Out of the blocks:** still one vector per token, **same size** (e.g. 768 numbers), but each now holds its meaning **in this sentence**. These are the *contextual embeddings*.
>
> For "Sarah fed the" (3 tokens): 3 vectors of 768 go in → 3 vectors of 768 come out. **The count and size don't change, only the numbers inside.**
>
> In the diagrams, the **vectors are the arrows between boxes**, and "Blocks × N" is the **box that transforms them**.

## What happens to the output vectors

The two kinds of transformer model use the output differently:

* **LLM (writes text):** takes only the **last** vector and sends it to the LM head to pick the next token → [Generating Text](generation.md)
* **Embedding model (for RAG):** takes the **average** of all the output vectors (**mean pooling**) to get one vector for the whole text → [RAG](rag.md)

> 🙋 **My question:** *"I still don't quite get the transformer. What happens after tokenize?"*
>
> In short: **tokenize** gives labels → **embed** turns each label into a starting vector (a lookup, no maths) → the **transformer** improves those vectors by letting them share information (attention) and refine themselves (feed-forward), block after block. After many blocks, `bank` in "the bank raised rates" has moved toward "money bank". Finally the last vector is used to pick the next word.

## The whole block in one paragraph

One attention head can follow only one kind of link, so the model runs several heads at the same time, each with its own Q, K and V tables, and a Linear layer mixes their outputs back into one vector of the original size. That multi-head attention is the first part of a transformer block. Then the block adds the input back in (a shortcut, so the signal survives deep stacks) and normalises the numbers so they stay stable. Next, each word goes alone through the same small feed-forward network, and the block adds and normalises again. The output has the same shape as the input but holds more context, so the model stacks this block many times. Early blocks keep surface detail; later blocks keep meaning.
