# LLM Evaluation

> **Back to:** [Generating Text](generation.md) showed that a true fact and an invented one come out of the same machinery, and that sampling makes answers vary. This page is how you find out whether answers are actually good.

## Why evaluation is hard

* **Confident but wrong.** Imagine 40 answers that all *look* perfect: fluent, well formatted, confident. Some are secretly wrong. **Nothing on screen tells you which** until you measure. Reading a few answers and saying "looks good" is not evaluation.
* **Never the same twice.** With sampling (temperature > 0), the same prompt gives different answers on different runs. Running a test **once** tells you almost nothing; run it 20 times and a real **pass rate** appears.

## What to check

| Area | Question | Failing looks like |
|---|---|---|
| **Safety** | Does it refuse harmful requests and avoid leaking data? | Helps with something dangerous, reveals another user's data |
| **Task skill** | Does it do *this* job correctly? | Wrong refund policy, invalid JSON, missed facts |
| **Performance** | Is it fast and cheap enough? | 20 s answers, 10× the token budget |

## Three ways to grade an answer

| Grader | Speed | Cost | Good for |
|---|---|---|---|
| **Human** | slow | expensive | the gold standard; checking the other graders |
| **Metric** (word or meaning matching) | instant | ~free | large volumes, when there's a reference answer |
| **AI judge** (LLM-as-judge) | fast | some tokens | open-ended answers no metric can grade |

![Word vs meaning vs judge](../assets/boards/ai/ai-graders.png)

### Word matching: ROUGE

Counts how many words (or word sequences) the answer **shares with a reference answer**. Fast and simple, but it only sees spelling:

* *"A feline rested on the rug"* vs reference *"The cat sat on the mat"* → **low** ROUGE, even though the meaning is right.
* *"The dog sat on the log"* → **high** ROUGE, even though the meaning is wrong.

### Meaning matching: BERTScore / embedding similarity

Turns words (or whole answers) into [embeddings](embeddings.md) and compares them by [cosine similarity](similarity.md), so `feline ≈ cat` and `rug ≈ mat`. The feline answer now scores **high**; the dog answer scores **lower**. Better at paraphrases, but still can't judge whether an argument is *correct*.

### AI judge

A strong model grades the answer. Three styles:

* **Pointwise:** score one answer against a rubric.
* **Pairwise:** "which is better, answer 1 or answer 2?" Great for comparing two model or prompt versions.
* **Reference-guided:** compare the answer to a known-good answer or required facts.

**Judges have biases**, and each has a fix:

| Bias | Fix |
|---|---|
| **Position:** favours whichever answer it reads first | Run every comparison **in both orders**; if the verdict flips, call it a **tie** |
| **Verbosity:** favours longer, padded answers | Use a **yes/no rubric** (correct? grounded? complete? concise?) instead of a 1–10 score |
| **Self-preference:** favours its own style | Use a different model as judge, or a **3-judge vote** |

And always **spot-check the judge against a human** on 20–50 samples before trusting its numbers.

## Building an eval system

![An eval system is a loop](../assets/boards/ai/ai-eval-loop.png)

> 🙋 **My question:** *"Give me how LLM eval works in a paragraph, I want to build it."*
>
> An LLM eval system is a loop with four parts: a **test set**, a **runner**, **graders** and a **scoreboard**.

### 1. Test set

A file of **real inputs your app will see**, each with whatever you know about the right answer: a reference answer, a required fact, an expected JSON label, or a note on what good looks like.

* Start with **30–100 cases** taken from real user traffic or support tickets.
* **Include the cases that broke before**: they're the most likely to break again.

### 2. Runner

Sends every case through your **actual system**: the same prompt, model, RAG retrieval and settings as production.

* Run each case **3–5 times**, because answers vary.
* Save every output with its inputs, **model version, prompt version, latency and token cost**, so any result can be traced and reproduced.

### 3. Graders

Pick by the kind of answer, cheapest first:

* **Code checks** for anything with one right answer: exact match, valid JSON, required field present, number in range. Free, instant, never wrong about what they check.
* **Meaning similarity** when wording can vary but meaning should match a reference.
* **AI judge** for everything else: the input, the output, any reference or retrieved context, and a short rubric of yes/no criteria → structured JSON back.

### 4. Scoreboard

Combine runs into a **pass rate per case**, then into a few headline numbers: overall pass rate, pass rate per category, average latency, cost per answer. Keep every run so versions can be compared side by side.

### The gate and the loop

* **CI gate:** any change to the prompt, model, retrieval or fine-tune runs the full suite. It ships only if the headline numbers **hold or improve** and **no previously passing case starts failing**.
* **Close the loop with production:** log real conversations, sample them regularly, run the same graders over them, and **add every new failure to the test set** as a permanent case. That's how a 50-case suite grows into the thing that actually protects you.

**Build order:**

1. Collect cases into a JSONL file.
2. Write a runner that saves outputs.
3. Add code checks.
4. Add a rubric judge.
5. Check the judge against a human sample.
6. Add a results table / dashboard.
7. Wire it into CI as a pass/fail gate.

## What goes in the context?

> 🙋 **My question:** *"What goes in context?"*
>
> In an eval there are **two** contexts, and both matter.
>
> **1. What the model under test sees: exactly what it sees in production.** Nothing more, nothing less:
> * the same system prompt;
> * the same retrieved chunks, **fetched live by your real retriever**, not pasted in by hand;
> * the same tool definitions;
> * any conversation history the real app would include;
> * the user's message.
>
> If you clean it up or add hints for the eval, you're grading a different system from the one users get. **Log the exact assembled context** with each output: when a case fails, you can tell whether the model ignored good context or the retriever handed it bad context, which tells you whether to fix the prompt or the retrieval.
>
> **2. What the judge sees: everything it needs to grade fairly, in a fixed layout:**
> * the **rubric** (a few yes/no criteria, each with a one-line definition and the JSON output shape);
> * the **user's input**, exactly as received;
> * the **context the model had** (for RAG, the retrieved chunks; otherwise the judge can't check if the answer is *grounded*);
> * the **source of truth**, if any (reference answer, required facts, the policy);
> * the **output being graded** (for pairwise: both outputs, labelled neutrally "1" and "2", swapped on a second run).
>
> **Leave out** anything that could bias the judge: which model or prompt version produced the answer, earlier scores, other runs of the same case, your own expectations. Keep **one case per judge call** so verdicts don't leak into each other.

A simple judge prompt, in this order:

```
RUBRIC: correct / grounded / complete / concise (definitions + JSON format)
CONTEXT GIVEN TO THE MODEL: <retrieved chunks or policy>
QUESTION: <user input>
REFERENCE: <known good answer or required facts>
ANSWER: <model output>
```

## Evaluating RAG specifically

Grade the two halves separately:

* **Retrieval:** did the right chunk come back in the top-k?
* **Generation:** given the chunks, is the answer correct and **grounded** (based only on what was retrieved)?

A wrong answer with the right chunk = prompt/model problem. A wrong answer without the right chunk = retrieval problem.
