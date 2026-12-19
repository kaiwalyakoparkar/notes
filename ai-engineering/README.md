# AI Engineering 🤖

All the notes during my learning journey 🛣️

\
[View Demo](https://notes.kaiwalyakoparkar.com/) . [Report Bug](https://github.com/kaiwalyakoparkar/notes/issues/new?assignees=\&labels=bug\&template=bug.yml\&title=%5BBug%5D%3A+%3Ctitle%3E) . [Request Notes](https://github.com/kaiwalyakoparkar/notes/issues/new?assignees=\&labels=new+notes+request\&template=notes.yml\&title=%5BResource%5D+%3Ctitle%3E)

## How these notes are different

My other notes are short and to the point. These ones are not, on purpose.

I learned this topic by going through AI engineering course lectures with Claude and stopping every time something didn't click: *"what is the length of an arrow?"*, *"who holds the token ID, the vector DB?"*, *"is Blocks × N a vector?"*. So these notes explain things in plain language with everyday analogies, and every question I actually asked is answered inline in a box like this:

> 🙋 **My question:** *"Do I need to be good at maths for this?"*
>
> No. Every idea here is explained with pictures and small examples. Where a number shows up, it is an example to build intuition, not a formula to memorise.

All the drawings are hand-drawn style explainers, same as the rest of my notes.

## The big picture

![The big picture](../assets/boards/ai/ai-big-picture.png)

Everything in this section is one of these boxes:

* **Inside the model:** how text becomes numbers, how the model "reads" them and how it picks the next word.
* **How it learns:** where the numbers inside the model (the *weights*) come from, and how fine-tuning changes them.
* **Serving it:** running models fast and cheaply on GPUs (inference engineering).
* **Using it:** giving the model knowledge (RAG and vector DBs), actions (tools and MCP), and wrapping it into an agent (harness engineering).
* **Evaluation:** proving any of the above actually works.

## Reading order

Each page builds on the one before it. If you jump in the middle, the "Back to" links at the top of each page point to what you need.

| # | Page | What you'll understand after it |
|---|---|---|
| 1 | [Similarity Measures](similarity.md) | How "closeness in meaning" becomes a number (cosine, dot product, distance) |
| 2 | [Tokenization](tokenization.md) | How text is cut into tokens and why subwords (BPE) won |
| 3 | [Embeddings & Position](embeddings.md) | How a token ID becomes a vector, and how word order is kept |
| 4 | [Self-Attention](attention.md) | How "bank" figures out if it means money or a river |
| 5 | [Transformer Block](transformer.md) | Multi-head attention, feed-forward, stacking blocks |
| 6 | [Generating Text](generation.md) | LM head, softmax, temperature, the one-token-at-a-time loop |
| 7 | [Model Weights & Training](model-weights.md) | What weights are, where they live, how a model learns |
| 8 | [RAG](rag.md) | Giving a model your documents: chunking, embedding, retrieval |
| 9 | [Vector Databases](vector-databases.md) | Storing and searching millions of vectors fast (HNSW) |
| 10 | [MCP: Tools & Agents](mcp.md) | How a model "does" things, and why MCP exists |
| 11 | [Inference Engineering](inference.md) | GPUs, VRAM, batching, KV cache, quantization and more |
| 12 | [Hands-on: Local LLM Lab](hands-on-local.md) | Running models on my Mac with Ollama, and what every command does |
| 13 | [LLM Evaluation](evaluation.md) | Measuring if answers are right, and building an eval system |
| 14 | [Fine-tuning](fine-tuning.md) | When to fine-tune, LoRA / QLoRA, preference tuning |
| 15 | [Harness Engineering](harness-engineering.md) | Everything around the model that makes an agent work, and self-improving harnesses |

## The whole thing in one paragraph

Text is cut into **tokens**, each token ID looks up a starting **vector** in a table, a **position** is added, and the vectors go through many **transformer blocks** where **attention** lets every word borrow meaning from the others. The last vector is turned into a score for every word in the vocabulary, **softmax** turns scores into probabilities, one token is picked, and the whole thing runs again for the next token. All the numbers that make this work are **weights**, learned by guess-measure-nudge **training**. To answer from *your* data, **RAG** finds relevant chunks with an embedding model and a **vector DB** and pastes their text into the prompt. To *do* things, the model writes tool calls that your code runs, and **MCP** standardises how tools plug in. **Inference engineering** makes all of this fast and cheap, **evaluation** proves it works, **fine-tuning** changes behaviour when prompts and RAG aren't enough, and the **harness** is the system of tools, rules, memory and checks that turns a model into a dependable agent.

## Where to go next

Topics that are not in the course but are the natural next step, in the order I'd learn them:

1. **Agents in depth:** the plan → act → observe loop, memory, handoffs, multi-agent setups, and how agent-to-agent (A2A) protocols sit next to MCP (agent-to-tool). Common failures: loops, runaway cost, unclear accountability.
2. **Agent security:** the OWASP Top 10 for LLM applications, *indirect* prompt injection through documents and web pages, tool poisoning (a malicious MCP server hiding instructions in tool descriptions), the "confused deputy" problem, and data exfiltration through tool calls.
3. **Agent identity and authorization:** how an agent proves who it is and whose behalf it acts on, OAuth in MCP, token exchange, and short-lived scoped credentials (why "the agent uses my API key" breaks down at scale).
4. **Reasoning models and context engineering:** "thinking" models spend extra tokens before answering, which changes cost and speed. Context engineering decides what goes into the window, what gets compressed, and what gets cached.
5. **LLM traffic management:** model routing, semantic caching, token-based rate limits and budgets, fallback across providers, tracing and observability for LLM calls. This is the layer an AI gateway runs.
