# Embeddings & Position

> **Back to:** [Tokenization](tokenization.md) left us with a list of IDs like `[30642, 1634, 318, …]`. IDs are just labels. This page is how they get meaning, and how the model knows word order.

## Token ID → vector: a table lookup

![Token ID to vector](../assets/boards/ai/ai-token-id-vector.png)

The model has a big table called the **embedding table**:

* one **row per token** in the vocabulary;
* each row is a **vector**: a list of numbers (768 in GPT-2, thousands in bigger models);
* the **token ID is the row number**.

So embedding a token is just: *go to row 3797, copy it out*. No calculation.

> 🙋 **My question:** *"Does the embed step just mean the token ID gets assigned maths?"*
>
> Almost. It gives each token ID a list of numbers, but it **doesn't calculate anything**. It only **looks up** a row in the table. The *maths* (changing the vectors) happens later, in the transformer blocks.

**Analogy:** the token ID is the **shelf number** of a book in a library. The vector is **what the book says**. The shelf number helps you find the book; the content gives you the information. ID `3797` tells you nothing about cats; row 3797 does.

> 🙋 **My question:** *"Who holds the token IDs and the vectors? A vector DB?"*
>
> Neither is in a vector DB. Two parts of the model hold them, and both come in the files you download:
>
> 1. **Tokenizer vocabulary** → holds token ↔ ID (e.g. `tokenizer.json`, 30k–200k entries, fixed before training).
> 2. **Embedding table** → holds ID → vector. Its numbers are **learned during training** and are part of the model's **weights**.
>
> So there are two lookups: the tokenizer finds `cat` → ID 3797, then the model reads row 3797 of the embedding table.
>
> A **vector database** is a different system, not part of the LLM at all. It stores one vector per *chunk of your documents* (made by a separate embedding model) for RAG. See [RAG](rag.md) and [Vector Databases](vector-databases.md).

### Who writes these numbers?

Nobody. Every row **starts as random numbers**, and training slowly nudges them until words used in similar ways end up with similar vectors. After training, the vectors form a "map of meaning":

* royalty: `king`, `queen`, `throne` cluster together;
* animals: `dog`, `cat`, `horse`;
* fruit: `banana`, `mango`, `apple`.

Nobody tells the model these groups. It finds them on its own from the text. (The real vectors have 768+ numbers; pictures squeeze them into 2D.) This is exactly the [king/queen/banana arrows](similarity.md#words-as-arrows) idea, at scale.

**Size of the table:** GPT-2 has 50,257 rows × 768 numbers = **38.6 million** learned numbers just for embeddings.

## The problem: the lookup ignores position

The table gives a word **the same vector wherever it appears**. `bank` at position 2 and `bank` at position 6 get identical vectors.

Now look at:

* *"the dog bit the man"*
* *"the man bit the dog"*

Same 5 tokens → same 5 vectors. Only the order changed, but the meaning flipped. Without order information, the model can't tell who bit whom.

## The fix: add a position vector

![Token vector plus position vector](../assets/boards/ai/ai-position.png)

The model has a **second table** indexed by **slot**, not by token: one vector for position 0, one for position 1, and so on. Position 0 always gets the same vector, whatever word is there.

For each token, the model **adds** its token vector and its position vector **number by number** (element-wise):

```
"dog" token vector:   [0.3, -0.8,  0.5]
position 1 vector:  + [0.1,  0.2, -0.1]
                    = [0.4, -0.6,  0.4]   ← "dog" at position 1

"dog" token vector:   [0.3, -0.8,  0.5]
position 4 vector:  + [-0.2, 0.1,  0.3]
                    = [0.1, -0.7,  0.8]   ← "dog" at position 4
```

`dog + p1 ≠ dog + p4`, so now the vector says **what** the token is **and where** it is. This sum is the real input to the transformer.

> 🙋 **My question:** *"Correct me: text → tokenize → attach position → vector table?"*
>
> Almost, with two fixes: the **table lookup comes before position**, and position is **added as numbers**, not "attached".
>
> 1. **Text:** "Sarah fed the"
> 2. **Tokenize:** → token IDs (just row numbers, no meaning yet)
> 3. **Embedding table lookup:** each ID → its vector (*what* the token is)
> 4. **+ Position:** add a position vector to each (*where* it is)
> 5. **Transformer blocks × N:** attention mixes vectors, feed-forward refines each
> 6. **LM head:** last vector → one score per vocabulary word
> 7. **Softmax + sample:** pick one token
> 8. **Loop:** add the new token, go again
>
> **Why the order matters:** you can't add a 768-number position vector to a single integer ID. The ID has to become a vector first.

> 💡 **Modern twist, RoPE:** many current models (Llama, Mistral, …) skip the position table. Instead, **inside each attention layer** they *rotate* the query and key vectors by an amount that depends on the position. Same goal (the model must know order), different place where the position goes in.

## "Embedding" means three different things

This is the source of a lot of confusion.

> 🙋 **My question:** *"Is table lookup = embedding?"*
>
> Yes, but only in one of its three meanings:

| Name | What it is | Where it comes from | Example |
|---|---|---|---|
| **Token embedding** | One vector per token, the same in every sentence | The **table lookup** | `bank` always gets row 3331 |
| **Contextual embedding** | One vector per token, changed by the sentence | The **output of the transformer blocks** | `bank` in "river bank" ≠ `bank` in "bank raised rates" |
| **Text (sentence / chunk) embedding** | One vector for a whole piece of text | A full **embedding model**: lookup + blocks + averaging | "Q3 revenue rose sharply." → 384 numbers |

Quick way to tell them apart:

* Belongs to **one token** and ignores context → from the **table**.
* Belongs to **one token** but depends on the sentence → came **out of the blocks**.
* **One vector for a whole passage** → from an **embedding model**. That's the kind that goes into a vector DB.

When people say **"embed the chunk"** in RAG, they mean the **third** kind: a whole model run, of which the table lookup is only the first step.

## Recap

```
"Tokenization is not magic."
   → tokens:      Token | ization | ·is | ·not | ·magic | .
   → token IDs:   [30642, 1634, 318, 407, 5536, 13]
   → lookup:      6 vectors × 768 numbers   (what each token is)
   → + position:  6 vectors × 768 numbers   (what + where)
   → into the transformer
```

Next: how those vectors borrow meaning from each other → [Self-Attention](attention.md)
