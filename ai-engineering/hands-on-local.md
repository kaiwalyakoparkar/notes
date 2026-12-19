# Hands-on: Local LLM Lab

> **Back to:** this is [Inference Engineering](inference.md), [LLM Evaluation](evaluation.md) and [Fine-tuning](fine-tuning.md) done for real, on a Mac, for free, with small models. Mostly it's the questions I had while following the workbook, because the commands were the easy part and *understanding what each one does* was not.

## The plan

| Part | What you do |
|---|---|
| **0 · Setup** | Homebrew, Ollama (a local model server), a Python workspace, a couple of small models, a smoke test |
| **1 · Inference** | Reading vs writing speed, time to first word, temperature, 4-bit vs 8-bit models, long-context memory, serving 4 users with and without batching, prefix caching |
| **2 · Evaluation** | A 10-question test set for a small support bot, graded with word matching, meaning matching and an AI judge with a rubric; spot-check the judge; compare two models with the order swapped |
| **3 · Fine-tuning** | Measure a base model, train a LoRA adapter to label tickets as JSON, re-measure, check what it forgot, overtrain on purpose to see overfitting |

## Setup

```bash
# 1. Ollama: runs models locally and serves them at http://localhost:11434
brew install ollama
ollama serve            # in its own terminal tab (or just open the Ollama app)
ollama pull llama3.2:3b # a small 3B model

# 2. A private Python workspace (so nothing is installed into your whole Mac)
brew install uv
mkdir -p ~/ai-lab && cd ~/ai-lab
uv venv
source .venv/bin/activate   # your prompt now starts with (ai-lab)

# 3. The libraries the lab scripts use
uv pip install requests rouge-score sentence-transformers "mlx-lm[train]"

# 4. Say hello
ollama run llama3.2:3b "Say hello in five words."
```

> 🙋 **My question:** *"`uv pip install requests rouge-score sentence-transformers "mlx-lm[train]"`: what is this?"*
>
> It installs the four Python libraries the lab scripts need, into the private workspace (`.venv`), not your whole Mac.
>
> * **`uv pip install`:** `uv` is a fast Python package installer; `pip install` means "download and install these libraries".
> * **`requests`:** lets Python send web requests. The scripts use it to talk to Ollama at `localhost:11434`.
> * **`rouge-score`:** the **word-matching** grader for Part 2: how many words an answer shares with the reference.
> * **`sentence-transformers`:** the **meaning-matching** grader: turns sentences into vectors so the scripts can measure how close two answers are in meaning. It pulls in PyTorch, which is why the install takes a minute.
> * **`"mlx-lm[train]"`:** Apple's toolkit for running and fine-tuning models on Apple silicon (Part 3). `[train]` adds the training extras. The **quotes** stop zsh from misreading the square brackets.
>
> Before running it, check that your prompt starts with `(ai-lab)`. If not: `cd ~/ai-lab && source .venv/bin/activate`.

> 🙋 **My question:** *"What does a library do?"*
>
> A library is **ready-made code someone else wrote**, so you don't have to. Install it once, then any script can use it with one line like `import requests`. Like apps on a phone: the phone can't edit photos until you install a photo editor.
>
> | Library | What you'd have to build without it | In the lab it… |
> |---|---|---|
> | `requests` | code to send messages over the network and read replies | sends your question to Ollama, gets the answer back |
> | `rouge-score` | the word-overlap formula | gives each answer a word-match score |
> | `sentence-transformers` | a neural network that turns text into meaning vectors + its trained weights | gives each answer a meaning-match score, so "a month" can match "30 days" |
> | `mlx-lm` | code to load a model onto the Mac's GPU, generate text, train LoRA adapters | runs a 0.5B model and fine-tunes it |
>
> e.g. the whole ROUGE calculation in a grading script is one line: `scorer.score(reference, answer)`.

> 🙋 **My question:** *"So every request to Ollama uses `requests`?"*
>
> No. `requests` is only how **your Python scripts** talk to Ollama. Ollama is just a small **web server** at `localhost:11434`; anything that can send a web request can talk to it:
>
> * `ollama run llama3.2:3b "..."`: the Ollama CLI sends the request itself. No Python involved.
> * `curl`: a plain command-line web request:
>   ```bash
>   curl http://localhost:11434/api/chat -d '{"model":"llama3.2:3b","messages":[{"role":"user","content":"hi"}],"stream":false}'
>   ```
> * The lab's Python scripts: `requests.post("http://localhost:11434/api/chat", json=body)`, the same message `curl` sends, written in Python.
> * Other apps (a chat UI, an n8n workflow, a JS app) use their own web tools to send the same request.
>
> Ollama can't tell which tool sent it. 💡 That's also why a **gateway** can sit in front of a model server: every client speaks the same HTTP API, so one layer in the middle can see and control all the traffic.

## The shared helper file: `common.py`

> 🙋 **My questions:** *"So the install is for the future `common.py`? What is that file for?"*
>
> Yes: you install everything up front so no script dies halfway with `ModuleNotFoundError`. `common.py` holds the **shared code** every script needs, written once:
>
> * **`chat(...)`:** send a question to a model, wait for the full answer.
> * **`stream_chat(...)`:** same, but receive the answer **word by word**, which lets it time the gap before the **first word** arrives. Also returns Ollama's timing stats.
> * **`rate(...)`:** turns Ollama's raw numbers (tokens, nanoseconds) into tokens per second.
>
> It also stores the server address in **one** place. Point the lab at a different server (say, one behind a gateway) by changing one line.

A minimal version:

```python
# common.py: shared helpers for the lab scripts
import json
import time

import requests

OLLAMA = "http://localhost:11434"


def _body(model, messages, stream, temperature=None, num_predict=None):
    options = {}
    if temperature is not None:
        options["temperature"] = temperature
    if num_predict is not None:
        options["num_predict"] = num_predict
    return {"model": model, "messages": messages, "stream": stream, "options": options}


def chat(model, messages, **opts):
    """Ask once, wait for the whole answer."""
    r = requests.post(f"{OLLAMA}/api/chat", json=_body(model, messages, False, **opts))
    r.raise_for_status()
    return r.json()["message"]["content"]


def stream_chat(model, messages, **opts):
    """Ask once, read the answer as it streams. Returns (text, seconds_to_first_token, stats)."""
    start, first, parts, stats = time.time(), None, [], {}
    with requests.post(f"{OLLAMA}/api/chat", json=_body(model, messages, True, **opts), stream=True) as r:
        r.raise_for_status()
        for line in r.iter_lines():
            if not line:
                continue
            chunk = json.loads(line)
            piece = chunk.get("message", {}).get("content", "")
            if piece and first is None:
                first = time.time() - start
            parts.append(piece)
            if chunk.get("done"):
                stats = chunk  # final line carries prompt_eval_count, eval_duration, ...
    return "".join(parts), first or 0.0, stats


def rate(count, duration_ns):
    """Tokens per second from Ollama's token count and duration in nanoseconds."""
    return count / (duration_ns / 1e9) if duration_ns else 0.0
```

> 🙋 **My question:** *"Why does the `ollama run` command run the file? That's not mentioned in the command."*
>
> It doesn't. `ollama run` never touches `common.py`; they're completely separate. In the workbook they just sit next to each other: "say hello" checks Ollama works using its **own** command, and the next step **creates** `common.py`.
>
> `cat > common.py <<'EOF' … EOF` only **writes the file to disk** (that's why there's no output). `common.py` only does something when a Python script imports it with `from common import …`.

## Reading Ollama's timing report

```bash
ollama run llama3.2:3b --verbose "Explain a KV cache to a cyclist in two sentences."
```

```
total duration:       2.1s
load duration:        25ms
prompt eval count:    38 token(s)
prompt eval rate:     410 tokens/s
eval count:           61 token(s)
eval rate:            38 tokens/s
```

> 🙋 **My question:** *"Where is this coming from?"*
>
> From the **`--verbose`** flag. Without it Ollama prints only the answer; with it, Ollama also prints its own timing report. No script or library needed.
>
> | Line | Meaning |
> |---|---|
> | total duration | the whole request, start to finish |
> | load duration | getting the model ready in memory (tiny if already loaded; much longer on the first run) |
> | prompt eval count | how many tokens your prompt was |
> | prompt eval rate | **reading speed** = prefill |
> | eval count | how many tokens the answer was |
> | eval rate | **writing speed** = decode, one token at a time |
>
> **Compare the two rates: reading is ~10× faster than writing**, because the model reads the whole prompt at once but writes one token per pass. That's the [prefill vs decode](inference.md#prefill-vs-decode-reading-vs-writing) split, measured on your own Mac. The Python scripts read the same numbers from the API response (`prompt_eval_count`, `eval_duration`, …).

## Measuring speed with a script

```python
# inf_speed.py: time to first word, reading speed and writing speed for one model
import sys
import uuid

from common import rate, stream_chat

model = sys.argv[1] if len(sys.argv) > 1 else "llama3.2:3b"
filler = "Northwind Bikes sells road bikes, helmets, lights and repair kits to riders across the country. " * 60
question = "Explain what a bicycle derailleur does in three sentences."
tests = {"short prompt": question, "long prompt": filler + "\n" + question}

stream_chat(model, [{"role": "user", "content": "hi"}], num_predict=1)  # warm-up: loads the model
print(f"model: {model}\n")
for name, prompt in tests.items():
    tag = f"Request {uuid.uuid4().hex[:6]}. "  # unique start, so nothing is reused from cache
    _, ttft, s = stream_chat(model, [{"role": "user", "content": tag + prompt}], temperature=0, num_predict=120)
    print(name)
    print(f"  prompt tokens        {s.get('prompt_eval_count', 0)}")
    print(f"  time to first word   {ttft:.2f} s")
    print(f"  reading speed        {rate(s.get('prompt_eval_count', 0), s.get('prompt_eval_duration', 0)):.0f} tokens/s  (prefill)")
    print(f"  writing speed        {rate(s.get('eval_count', 0), s.get('eval_duration', 0)):.1f} tokens/s  (decode)\n")
```

> 🙋 **My question:** *"What happened with this command and what does this script have?"* (short version)
>
> 1. `cat > inf_speed.py <<'EOF' … EOF` **saved** the code into a file. Nothing ran.
> 2. `python inf_speed.py llama3.2:3b` **ran** it on the 3B model.
>
> The script asks the same question twice: a **short** prompt (just the question) and a **long** one (~1,000 tokens of filler, then the question). For each it measures time to first word, reading speed and writing speed. Details worth knowing:
>
> * **Warm-up** with "hi" and 1 token loads the model first, so loading time doesn't spoil the measurement.
> * **Random tag at the start** (`Request a3f9c1.`) defeats [prefix caching](inference.md#caching-prefix-caching), so the timing is honest.
> * `temperature=0` makes answers predictable; `num_predict=120` caps both answers at the same length.
>
> **What to notice:** the long prompt **takes longer to start** (the model must read everything first), but **writing speed stays about the same** (prompt length doesn't change decode, which is limited by memory speed).

## Serving several users: `OLLAMA_NUM_PARALLEL`

```bash
OLLAMA_NUM_PARALLEL=4 ollama serve
```

Up to 4 requests are batched on **one** copy of the model; each gets its own KV cache. Full explanation and my two questions about it are on the [Inference page](inference.md#batching).

## Fine-tuning on a Mac (Part 3 in brief)

* `mlx_lm.lora` trains a **LoRA adapter** on a small model using a folder of JSONL examples (train / valid / test) in the chat format.
* Measure the base model **before** training, then the base + adapter **after**, on the same test set.
* Also re-run a few **general** questions to see what the model forgot.
* Train for far too many steps once, on purpose, and watch the **validation loss** go back up while training loss keeps dropping. That's overfitting.

Concepts behind all of it: [Fine-tuning](fine-tuning.md).
