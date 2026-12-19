# RAG (Retrieval-Augmented Generation)

> **Back to:** this page reuses almost everything so far: [tokens and context windows](tokenization.md), [embeddings](embeddings.md), [cosine similarity](similarity.md), [frozen weights](model-weights.md#frozen-weights) and "everything is pasted text" from [Generating Text](generation.md#wrappers-what-the-model-actually-receives).

## Why RAG

An LLM's weights are frozen: it doesn't know your company's documents, and it doesn't know anything after its training cutoff. Two naive fixes both fail:

* **Retrain it on your docs:** slow, expensive, and stale the moment a doc changes.
* **Paste all your docs into every prompt:** a company's documents can be tens of *millions* of tokens; a big context window is ~200k. And you'd pay for all of it on every question.

**RAG:** find only the few relevant pieces (say ~3,000 tokens) and paste **those** into the prompt. The model answers from them.

## Two pipelines

![RAG = two pipelines](../assets/boards/ai/ai-rag-pipeline.png)

### Ingestion: runs once per document

1. **Documents:** raw files, e.g. PDF, HTML, DOCX.
2. **Parse:** get clean text out, keeping structure (headings, tables). Harder than it looks (see below).
3. **Chunk:** cut the text into pieces of about **256–512 tokens**, usually with some overlap.
4. **Embed:** turn each chunk into **one vector** (e.g. 384 or 1,536 numbers) with an embedding model.
5. **Store:** save vector + original text + metadata in a **vector DB**, with an index for fast search → [Vector Databases](vector-databases.md)

### Query: runs on every question

1. **Question:** the raw text the user types.
2. **Embed:** with the **same embedding model** as ingestion (see why below).
3. **Retrieve:** find the chunk vectors closest to the question vector (**cosine**), keep the top-k.
4. **Augment:** paste those chunks' **text** + the question into one prompt.
5. **LLM:** the model answers from the pasted text, with the same one-token-at-a-time loop as always. If the right chunk didn't make it in, it can still hallucinate.

**Why the split matters:** ingestion can be slow, it runs once. Query runs **every time**, so every bit of speed and cost in that row is multiplied by the number of questions. In practice **generation is ~90% of the cost per query**, so sending fewer, better chunks saves real money.

## Two different models, two different paths

![Same start, two different jobs](../assets/boards/ai/ai-two-paths.png)

> 🙋 **My question:** *"So it's text → token → embedding table → position → vector → vector DB?"*
>
> Not quite: that joins **two different paths** into one. A vector DB is **not** part of how an LLM writes an answer. It belongs to RAG, and RAG uses a **separate, smaller embedding model**.
>
> **Path 1, the LLM (writes answers):** text → token IDs → embedding table → + position → transformer blocks → **last vector → LM head → next token** → loop. These vectors are temporary. They're never saved to a vector DB.
>
> **Path 2, the embedding model (for RAG):** text chunk → token IDs → embedding table → + position → transformer blocks → **mean pooling → one vector → vector DB**. This is usually a small **encoder** model (BERT family, e.g. `all-MiniLM-L6-v2`), not the LLM. It has no LM head because it never writes text.
>
> **Where they meet (RAG):**
> 1. The question goes through **path 2** → one vector.
> 2. The vector DB finds the closest chunk vectors.
> 3. Your code takes those chunks' **original text** (not their vectors) and pastes it into the prompt.
> 4. That prompt goes through **path 1**, and the LLM writes the answer.
>
> **The LLM never sees a vector from the vector DB.** It only sees pasted text, which it tokenizes again from scratch. **"RAG is pasted text."**

## Parsing: the unglamorous hard part

* **Multi-column PDFs:** naive extraction reads straight across both columns, mixing sentences. You need layout-aware extraction.
* **Tables:** a table with merged cells exported as Markdown often breaks; HTML keeps the structure.
* **Scanned documents:** there's no text at all, just images, so you need OCR.

Garbage in, garbage out: a perfectly tuned retriever can't find text that was mangled during parsing.

## Chunking

How you cut decides what can be found.

* **Fixed size + overlap:** e.g. 400 tokens with 50 tokens of overlap, so a sentence cut at a boundary still appears whole in one chunk.
* **Semantic chunking:** cut where the **topic changes** instead of at a fixed length.
* **The classic failure:** a chunk matches the question well but the sentence with the actual answer landed in the next chunk. Example: *"What did the board approve?"*: if "The board approved a dividend of 40 cents" is split across two chunks, neither chunk contains the answer cleanly.
* **Sweet spot:** about 256–512 tokens. Too small → no context; too big → the vector becomes a blur of several topics.

### Chunking vs tokenization

![Chunking vs tokenization](../assets/boards/ai/ai-chunk-vs-token.png)

> 🙋 **My question:** *"What's the difference between chunking and tokenization?"*
>
> | | Tokenization | Chunking |
> |---|---|---|
> | **Piece size** | Very small: a word or part of a word (`Token`, `ization`) | Large: a paragraph or two, ~256–512 tokens |
> | **Job** | Turn text into IDs so a model can read it | Cut documents into pieces that can be searched one by one |
> | **Who does it** | The model's tokenizer, a fixed tool that comes with the model | **Your code**, with rules you choose (size, overlap, semantic cuts) |
> | **When** | Every time any text goes into any model | Once, during RAG ingestion |
> | **Output** | A list of token IDs | A list of text pieces (still normal text) |
> | **Needed for** | Every LLM and embedding model | Only RAG and search |
>
> Example: **chunking** cuts a 20-page report into ~46 chunks of ~400 tokens. Each chunk is still plain text. **Tokenization** then happens *inside* the embedding model when it embeds each chunk. Later, when a chunk is retrieved and pasted into the prompt, the **LLM's** tokenizer tokenizes it *again*, possibly with a different tokenizer.
>
> **How they connect:** chunk size is **measured in tokens**, because the limits that matter (the embedding model's input limit, the LLM's context window) are token limits.
>
> **Chunking decides which pieces of your documents can be found. Tokenization decides how a model reads any piece of text.**

> 🙋 **My question:** *"Is a chunk embedded like an entire sentence itself?"*
>
> Yes. The whole chunk is treated as **one piece of text** and becomes **one vector**, whether it holds 1 sentence or 10. For *"Costs stayed flat. The board approved a dividend of 40 cents. Risks remain in the supply chain."*:
>
> 1. Tokenize the whole chunk → ~25 token IDs.
> 2. Table lookup + position → 25 token vectors.
> 3. Transformer blocks → the 25 vectors share information across the whole chunk (attention can link "dividend" with "board").
> 4. **Mean pooling** → average the 25 vectors into **1 vector** (e.g. 384 numbers).
> 5. Store that one vector in the vector DB next to the chunk's original text.
>
> Two consequences:
> * **One chunk = one point on the meaning map.** If a chunk mixes two topics (dividends *and* supply-chain risk), its vector sits somewhere between them and matches neither well. That's why chunk size matters, and why semantic chunking cuts where the topic changes.
> * **Watch the embedding model's input limit.** `all-MiniLM-L6-v2` reads ~256 tokens by default. Longer chunks are usually **cut off silently**: the extra text never becomes part of the vector. Keep chunks under the *embedding model's* limit, not just the LLM's.

## Same model, same map

> 🙋 **My question (asked as "explain this better"):** *"Why must the question use the same embedding model?"*
>
> Each embedding model **draws its own map**. Remember the [royal / food arrows](similarity.md#words-as-arrows)? An embedding model does the same with hundreds of scores, but **each model decides on its own what each number means**. Nobody tells it; it learns that in training.
>
> If chunks were embedded with model A and the question with model B, the question's coordinates mean something completely different on A's map. It lands near the wrong chunk, and the similarity scores are meaningless. **Change the embedding model → re-embed every chunk.**

## Retrieval: dense, sparse, hybrid, rerank

![Retrieval: dense + sparse → hybrid → rerank](../assets/boards/ai/ai-hybrid-retrieval.png)

* **Dense (embeddings):** matches **meaning**. *"how do I get my money back?"* finds the refunds policy with zero shared words. Weak on exact codes and names.
* **Sparse (keyword, BM25):** matches **exact words**. Great for error codes like `TLS 4471`, product SKUs, names. Blind to synonyms.
* **Hybrid:** run both and merge the rankings (commonly **Reciprocal Rank Fusion, RRF**). Gets the best of both.
* **Rerank:** a slower, more careful model takes the shortlist (say top 20) and re-scores each chunk against the question, keeping the best 3–5. Expensive per item, so it only runs on a few.

## Where RAG goes wrong

* **Bad parsing** → the answer text never made it into the index.
* **Bad chunks** → the answer is split across chunks, or a chunk mixes topics.
* **Wrong / mismatched embedding model** → the question lands in the wrong place on the map.
* **Missing context** → the right chunk wasn't in the top-k, and the model hallucinates a fluent answer anyway.

That's why RAG systems need [evaluation](evaluation.md): check retrieval (did the right chunk come back?) separately from generation (did the answer use it?).
