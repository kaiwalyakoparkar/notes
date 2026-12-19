# Vector Databases

> **Back to:** [RAG](rag.md) put one vector per chunk into a box called "Vector DB". This page opens that box: how millions of vectors are stored, and how the nearest ones are found fast **without comparing your question to every single vector**.

## What it is

| | Traditional DB | Vector index (e.g. FAISS) | Vector DB |
|---|---|---|---|
| Finds rows by | exact match / ranges (`age > 30`) | nearest vectors | nearest vectors + filters |
| Stores | rows and columns | only vectors (a library in your code) | vectors + text + metadata |
| Also gives you | transactions, updates | speed | updates, deletes, filtering, persistence, scaling |

In a normal table, **each column means something on its own** (`age`, `price`). In an embedding, **no single number means anything on its own**: meaning only exists in the direction of the whole vector. So you can't index it like a normal column; you need similarity search.

## What actually gets stored

![What is stored in a vector DB](../assets/boards/ai/ai-vector-record.png)

> 🙋 **My question:** *"Can you show me a visual example of text embedded in a vector DB?"*
>
> One **collection** (think "table") with an embedding model (`all-MiniLM-L6-v2`, 384 dimensions) and a metric (cosine). Each **record** has four parts:
>
> * **id:** a unique key, used to update or delete the record.
> * **text:** the original chunk, stored next to the vector. **The DB doesn't search this text.** It's kept so your code can paste it into the LLM prompt after retrieval.
> * **vector:** the 384 numbers from the embedding model. **This is what the DB actually searches.**
> * **metadata:** extra fields (team, year, source URL…) used for **filters** ("only support docs", "only 2025").
>
> Chunks with similar meaning land close together on the map: refunds and returns together, engineering elsewhere, finance elsewhere. Notice `c1` and `c2` have similar numbers *and* sit next to each other.
>
> A query like *"how do I get my money back?"* shares almost no words with *"Refunds are issued within 5 business days"*, but it lands right next to it, because the vectors match in **meaning**, not spelling.

## Measuring closeness

A vector DB lets you choose the metric per collection: **cosine**, **dot product** or **Euclidean**, the same ones from [Similarity Measures](similarity.md).

* A "long guide" that points the same way as a short one but has bigger numbers moves **up** in a dot-product ranking, stays put with cosine, and can move **down** with Euclidean.
* **Normalise** every vector to length 1 and dot product and cosine give **identical** rankings (and dot product is cheaper). Most text setups do this.

## Why not just compare against everything? (brute force)

**Brute force** = compare the question with **every** stored vector, then sort. Perfect accuracy, but:

| Vectors | Comparisons per query |
|---|---|
| 1,000 | 1,000: instant |
| 1 million | 1 million: noticeable |
| 1 billion | 1 billion: way too slow for every question |

Memory adds up too:

```
1M vectors × 1,536 numbers × 4 bytes (float32) ≈ 6.1 GB
```

## HNSW: highways → roads → streets

![HNSW layers](../assets/boards/ai/ai-hnsw.png)

**HNSW** (*Hierarchical Navigable Small World*) is the most common vector index. It builds a **multi-layer map of links** between points:

* **Top layer: highways.** Very few points, long jumps across the whole space.
* **Middle layers: roads.** More points, medium jumps.
* **Bottom layer: streets.** Every point, linked to its close neighbours.

**Search:** start at the top, greedily hop to whichever neighbour is closest to the query, drop down a layer, repeat, and finish by looking around the local neighbourhood at the bottom. A few hundred comparisons instead of a billion.

**Trade-offs:**

* **Approximate:** it can occasionally miss the true nearest neighbour (that's why it's called *Approximate Nearest Neighbour*, ANN, search).
* **`ef`:** how wide the search looks at each step. Higher `ef` = more accurate, slower.
* **Extra memory** for all the links, and building the index takes time (that's the slow ingestion side, which runs once).

## Operations: it's still a database

* **Metadata filters:** "how do refunds work?" + `team = support` + `year = 2025`.
* **Upsert / delete:** when a policy changes, insert the new chunk and delete the old one by **id**, or the old answer keeps coming back.
* **Managed vs self-hosted:** managed services handle scaling and backups; self-hosting gives control and lower cost at scale.

## The two clocks again

* **Building the index:** slow, runs once (or when docs change). Fine.
* **Searching:** must be fast, runs on **every** question.

## Don't confuse these

| | Token embedding table | Vector DB |
|---|---|---|
| Lives | inside the model (part of the weights) | a separate database |
| One vector per | **token** in the vocabulary | **chunk** of your documents |
| Lookup | **exact row** by ID (instant) | **similarity search** (nearest neighbours) |
| Changes | never (frozen after training) | whenever your docs change |
