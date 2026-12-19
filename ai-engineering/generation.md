# Generating Text

> **Back to:** after the [Transformer Blocks](transformer.md), every token has a vector that knows its context. Now the model has to turn that into **one next word**.

## From the last vector to the next word

Example: *"The sky is grey, so tomorrow it will …"*

1. **The final vector.** The last token (`will`) now holds the meaning of the full sentence.
2. **The LM head.** One learned table at the very end of the model. It compares the vector with **every word in the vocabulary** (e.g. 50,000) using the [dot product](similarity.md), giving each word a **score** (also called a *logit*). High score = "fits well next".
3. **Softmax.** Turns the 50,000 scores into **probabilities** that add up to 100%. `rain` might get 62%, `banana` almost 0%.

> 💡 It's the **same softmax** as in [attention](attention.md). There it turned scores into attention weights; here it turns scores into next-word probabilities.

## Picking one: greedy vs sampling

The model now knows the chance of every word, but it must **select one**:

* **Greedy:** always take the top word. Predictable, but repetitive and can get stuck in loops.
* **Sampling:** pick at random, **weighted by probability**. `rain` (62%) usually wins, but sometimes `snow` or `storm` does. More natural and varied.

Two knobs control sampling:

* **Temperature:** how "adventurous" the pick is (below).
* **Top-k / top-p:** only sample from the top *k* words (or the smallest set whose probabilities add up to *p*), so absurd words are never picked.

> ⚠️ **Not the same top-k as RAG.** Sampling top-k = "keep the k most likely next **tokens**". Retrieval top-k in [RAG](rag.md) = "keep the k closest **chunks**".

## Temperature

![Temperature](../assets/boards/ai/ai-temperature.png)

**Temperature** is one number. Before softmax, the model **divides every score by the temperature**.

> 🙋 **My question:** *"What is temperature, and why did the probability drop when I increased it?"*
>
> Softmax doesn't look at the scores themselves, it looks at the **gaps** between them. A big gap gives the top word a big share; a small gap makes the shares more equal.
>
> Dividing by a bigger temperature pulls all the scores closer together, so the gaps shrink:
>
> | | rain | snow | gap |
> |---|---|---|---|
> | Scores (T = 1) | 4.0 | 2.5 | 1.5 |
> | ÷ T = 2 | 2.0 | 1.25 | 0.75 |
> | ÷ T = 0.5 | 8.0 | 5.0 | 3.0 |
>
> The total is always 100%, so when `rain` loses share, the other words gain it:
>
> | Temperature | rain | snow | storm | banana |
> |---|---|---|---|---|
> | 0.5 (low) | 92% | 5% | 2% | ~0% |
> | 1.0 (normal) | 63% | 14% | 9% | ~0% |
> | 2.0 (high) | 35% | 17% | 14% | 0.6% |
>
> The **order never changes**: `rain` stays the top word. Only the shares change. **Temperature doesn't change what the model knows, only how strongly it prefers its top choice when it samples.**

* **Low temperature** (e.g. 0.2): nearly always the top word → safe, repetitive, almost greedy. Good for **facts and code**.
* **High temperature** (e.g. 1.5): rare words get a real chance → varied and creative, but can turn strange or wrong.

## The loop: one token per full pass

The model **never writes a full answer at once**. It:

1. picks one token (say `rain`);
2. appends it to the input;
3. runs the **whole model again** on the longer text to pick the next token;
4. repeats until it picks a special **end marker**.

Each answer token = one full pass through the model. That's why answers appear word by word on screen.

> 💡 **KV cache:** re-reading the whole text for every new token would waste work. So the model saves each token's **keys and values** (from [attention](attention.md)) the first time, and each new token only does its own new work. This "notebook" of saved notes is the **KV cache**, and it's a big deal for [inference](inference.md): it takes GPU memory for every user and every token of context.

## From your question to the answer, end to end

![From your question to the answer](../assets/boards/ai/ai-question-to-answer.png)

> 🙋 **My question:** *"Now tell me what happens from me asking a question to getting the answer back."*
>
> Example question: *"Why is the sky blue?"*
>
> 1. **Chat template.** The app doesn't send only your words. It wraps them in markers, e.g. `<|user|> Why is the sky blue? <|end|> <|assistant|>`. In a long chat it also includes all earlier messages, and often a hidden **system message** with instructions. The last marker tells the model "your turn".
> 2. **Tokenize.** The full text (markers included, they're tokens too) becomes token IDs.
> 3. **Embed.** Each ID gets its row from the embedding table, plus position.
> 4. **Transformer blocks.** Attention + feed-forward, many times. After the last block, the vector at the last position holds the meaning of your whole question.
> 5. **LM head + sample.** Score every vocabulary word → softmax → pick one token, e.g. `The`.
> 6. **Loop.** Append `The`, run 3–5 again → `sky` → `looks` → `blue`… The KV cache saves repeated work. Stop at the end marker.
> 7. **Detokenize.** Token IDs → text. The app shows each token as soon as it's picked, which is why the answer "types itself out".
>
> **So the model only ever guesses one next token, many times in a row, and each guess uses your question plus everything it has already written.**

## Base model vs instruct model vs chat template

* A **base model** is trained only to continue text. Ask it *"Write a haiku about rain."* and it may continue with *more requests*, like a list of writing prompts, because that's a plausible continuation.
* An **instruct / chat model** is the same model after a **second round of training** on good question → answer examples (and usually preference tuning, see [Fine-tuning](fine-tuning.md)). Now the natural continuation of a request is an answer.
* The **chat template** is the exact text format (special markers for system / user / assistant) the instruct model was trained on. Use the wrong template and even a good model behaves badly.

**Base model + instruction fine-tuning + the right chat template = an assistant.**

> 💡 **Hallucination comes from the same mechanism.** Ask about a person the model has never heard of, and it will still produce a confident, fluent answer, because it's always just picking a plausible next token. A true fact and an invented one go through exactly the same machinery. That's why [RAG](rag.md) (give it real text) and [evaluation](evaluation.md) (check it) exist.

## Wrappers: what the model actually receives

Everything fancy is **still just text in the prompt**:

* **Chat:** the template with all messages.
* **RAG:** retrieved chunk *text* pasted in before the question.
* **Tool call:** tool descriptions pasted in; the model *writes* a call as text, your code runs it and pastes the result back in → [MCP](mcp.md).
* **Agent:** the same thing in a loop: plan → call tool → read result → decide again.
