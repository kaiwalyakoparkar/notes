# Lesson 1: Latency & Cost Metrics

**Part 1: How inference works** · about 3 hours (1.5 h reading, 1.5 h labs) · [previous: the tutorial start](README.md) · [next lesson](kv-cache.md)

> **Before this lesson:** [Inference Engineering (intro)](../ai-engineering/inference.md) showed prefill vs decode and batching. [Hands-on: Local LLM Lab](../ai-engineering/hands-on-local.md) measured "time to first word" and "writing speed" on a Mac. This lesson gives those numbers their real names, their formulas, and their price.

---

## The story

You just joined **Kettle**, a small AI startup, as its first inference engineer. Kettle runs two products on its own GPUs (graphics chips that run the model): **Kettle Help**, a customer-support chatbot, and **Kettle Agent**, a coding agent like Claude Code.

Today is launch day. By noon, the support channel is full of one message: *"Kettle is slow."* Then the CEO writes: *"The GPU bill is too high. Fix it."*

You ask the users what "slow" means. You get three different answers:

* A Kettle Help user says: "I press Enter, and nothing appears for seconds."
* Another Kettle Help user says: "The answer appears, but it types out too slowly."
* A Kettle Agent user says: "One bug fix took more than two minutes. Every single step looked fast."

These are three different problems. They have three different causes and three different fixes. "Too expensive" is a fourth number. Nobody at Kettle can fix any of them yet, because nobody measures them. In this lesson, you give each one its real name, a formula and a script that measures it.

![Launch day: four complaints, four numbers](../assets/boards/inference/inf-metrics-launch-day.png)

---

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| **Token** | A small piece of text that the model reads or writes, often part of a word | One spoonful of the answer |
| **Prefill** | Phase 1: the model reads the whole prompt in one pass | The chef reads the full order |
| **Decode** | Phase 2: the model writes the answer, one token per step | The chef sends one spoonful at a time |
| **TTFT** (time to first token) | Time from "send" until the first word arrives | How long until the first spoonful |
| **ITL** (inter-token latency) | The gap between two streamed tokens | The pause between two spoonfuls |
| **TPOT** (time per output token) | The average gap after the first token | The average speed of the spoonfuls |
| **E2E latency** (end-to-end) | Time from "send" until the last token | The whole meal, start to finish |
| **Throughput** | Work done per second: tokens/s or requests/s | Plates the kitchen sends out per minute |
| **Batch** | The requests that the GPU works on in the same step | One tray that carries many guests' plates |
| **Queueing delay** | Time a request waits before any work starts | The order ticket waits on the rail |
| **Percentile** (p50, p99) | "This share of requests was this fast or faster" | Line up 100 guests by wait time; p99 is guest 99 |
| **SLO** (service level objective) | A target for a number, for example "TTFT ≤ 500 ms" | The promise "food in 10 minutes" |
| **Goodput** | Requests per second that meet every SLO target | Plates that arrive hot and on time |
| **$ per 1M tokens** | What one million tokens cost you in GPU time | The price of a million spoonfuls |
| **Prompt caching** | The server keeps the work for a prompt start it saw before | The chef keeps notes for a regular guest |

---

## What you will be able to do

* Explain TTFT, TPOT, ITL, E2E latency, throughput and goodput, and say which one a user feels in each product.
* Calculate E2E latency, $ per 1M tokens and goodput from raw numbers, with no tools.
* Measure all of these yourself on any OpenAI-compatible server with one Python script.
* Write an SLO for a chat app, a voice agent, a coding agent and a batch job.
* Explain why API providers charge more for output tokens and less for cached input tokens.

---

## Why these numbers matter

Every inference conversation in a job interview, a design review or an incident call uses the same six or seven numbers. If you do not know them exactly, you cannot compare two engines, two GPUs or two vendors.

A real example: you open Claude Code in a big repo and type a question. The first word takes several seconds to appear. Then the answer streams quickly. Two different numbers describe these two experiences: **TTFT** (the wait) and **TPOT** (the speed of the stream). They have different causes and different fixes. If you only say "it is slow", nobody can help you. That is exactly the problem on Kettle's launch day.

**Picture it: the kitchen.** An order arrives at the kitchen. It waits on the rail (the **queue**). The chef reads the full order (**prefill**). The last step of reading also plates the first spoonful (the **first token**). Then the chef sends one spoonful at a time (**decode**). The guest measures two things: "how long until I get anything" and "how fast do the spoonfuls come".

---

## Prefill vs decode, seen from the user's chair

**Picture it.** A Kettle Help user sends a question. First they see a spinner: the chef reads the order. Then words type themselves out: the chef sends spoonfuls. These are the two phases of every request.

**How it works.** The intro page explained the two phases. Here is what each phase **looks like** to a user. The **KV cache** in the table is the model's notebook: what it remembers about the tokens it already read ([Lesson 2](kv-cache.md) is all about it). **HBM** is the GPU's main memory, the pantry shelf.

| Phase | What the GPU does | What the user sees | What makes it worse |
|---|---|---|---|
| **Prefill** | Reads all prompt tokens in one parallel pass. Builds the KV cache. | A spinner. Nothing on screen. | Long prompts: big system prompts, RAG chunks, a whole repo, long chat history |
| **Decode** | Writes one token per pass, for every active request in the batch. | Text that types itself out. | Big model, slow memory, big batch, long KV cache |

**In real products**, you see both phases every day:

* **Claude Code on a large repo.** The agent sends tens of thousands of tokens of context (files, tool definitions, history). Prefill of that context is most of the wait before the first word. Prompt caching makes the next turn start faster because the server reuses the KV cache of the unchanged prefix.
* **ChatGPT streaming.** OpenAI streams tokens because decode is slow. If the app waited for the full answer, a 500-token reply at 40 tokens/s would show a blank screen for ~12 s. Streaming turns that into ~0.5 s of waiting and then text the user can read.
* **A reasoning ("thinking") model.** The model writes hidden reasoning tokens before the visible answer. Each hidden token is a decode step. So the user sees a long TTFT even with a short prompt, because the first *visible* token comes after many invisible ones.

> 🙋 **Question:** *"Prefill is 'fast', but Claude Code still waits seconds. Why?"*
>
> Prefill is fast **per token**, not free. Prefill work is about `2 × parameters × prompt tokens` floating point operations (FLOPs, one multiply or one add each). For an 8-billion-parameter model and a 100,000-token prompt, that is `2 × 8e9 × 1e5 = 1.6e15` FLOPs.
>
> An H100 (NVIDIA's main data-centre GPU) does ~989e12 FLOPs per second at BF16 (16-bit numbers), and real code reaches about half of that. So: `1.6e15 ÷ (0.5 × 989e12) ≈ 3.2 s`. A 70B model on one H100 would need ~28 s for the same prompt. That is why big providers split the model over many GPUs and cache prefixes. Long-prompt attention adds more work on top, because each token compares itself with all earlier tokens.

---

## The four latency numbers

**Picture it.** Follow one Kettle Help request with a stopwatch. You press "start" when the user presses Enter. You write down the time when the first word arrives, the time of every word after it, and the time of the last word. Those time stamps give you all four latency numbers.

![One request, four numbers](../assets/boards/inference/inf-metrics-timeline.png)

### TTFT: time to first token

**TTFT** is the time from "the client sends the request" to "the client receives the first output token".

TTFT has four parts:

```
TTFT = network + queue wait + prefill (its last position's logits give token 1) + detokenize/stream overhead
```

* **Network:** client to gateway to server. Usually 5-50 ms in one region. More if the gateway calls an auth service or a guardrail model first.
* **Queue wait:** the request waits because the server has no free slot or no free KV cache memory. This part explodes under load.
* **Prefill:** grows with prompt length. Approx linear for short prompts, worse for very long prompts.
* **Token 1 comes out of prefill.** The prefill pass computes **logits** (a score for every possible next token) for the last prompt position, and the server samples token 1 from them. Every later token needs one decode step, so decode steps live in TPOT, not in TTFT. Detokenizing (turning token ids back into text) and writing the first **SSE** chunk (server-sent events, the streaming format of chat APIs) add well under a few ms.

TTFT is the number a user feels as "is it alive?". In a chat UI, a TTFT above ~1-2 s feels broken. In a voice agent, a TTFT above ~0.5 s feels like an awkward silence on the phone.

### ITL: inter-token latency

**ITL** is the time gap between two streamed tokens of one request. A request with 300 output tokens has 299 ITL values.

ITL values are not all equal. Real reasons for a spike:

* A new request with a long prompt joins the batch, and its prefill runs in the same GPU step. Every request in the batch waits for that step. (vLLM, a popular open-source serving engine, has a feature called chunked prefill. It splits big prefills into smaller pieces to limit this; see [vLLM Deep Dive](vllm.md).)
* The server runs out of KV cache memory and pauses (preempts) a request.
* Python garbage collection, a slow network hop, or a proxy that buffers the stream.

### TPOT: time per output token

**TPOT** is the average time per output token **after** the first one, for one request:

```
TPOT = (E2E − TTFT) ÷ (output_tokens − 1)
```

TPOT is the mean of that request's ITL values. The reason is simple. The ITL gaps fill exactly the time between the first token and the last token, so their sum is `E2E − TTFT`. There are `output_tokens − 1` gaps. Sum ÷ count = mean.

Worked example: a reply has 300 tokens. TTFT is 0.7 s. E2E is 8.2 s.

```
TPOT = (8.2 − 0.7) ÷ (300 − 1) = 7.5 ÷ 299 = 0.0251 s ≈ 25 ms per token
per-request decode speed = 1 ÷ 0.0251 ≈ 40 tokens/s
```

> 🙋 **Question:** *"If TPOT is the mean of ITL, why do tools report both?"*
>
> Because the mean hides the spikes. Request A has 299 gaps of 25 ms. Request B has 290 gaps of 20 ms and 9 gaps of 186 ms. Both have a TPOT of ~25 ms. But B stutters: the user sees the text freeze nine times. **TPOT tells you the average speed. ITL p99 tells you about stutter.** `vllm bench serve` reports both for this reason. A voice agent cares a lot about stutter, because a gap in text becomes a gap in speech.

> 🙋 **Question:** *"Is one streamed chunk always one token?"*
>
> No. Most servers send one token per chunk, but some group tokens. Speculative decoding (a trick that guesses several tokens and checks them in one step, see [Lesson 9](speculative-decoding.md)) can accept 3-4 tokens in one step and send them together. If you compute ITL per chunk, you get fewer, bigger gaps. The script in this lesson prints "tokens per streamed chunk" so you can check. For TPOT, always use the server's token count (`usage.completion_tokens`), not the chunk count.

### E2E latency

**E2E latency** (end-to-end) is the time from sending the request to receiving the last token.

```
E2E ≈ TTFT + TPOT × (output_tokens − 1)
```

Worked example: TTFT 400 ms, TPOT 25 ms, 500 output tokens.

```
E2E ≈ 0.4 + 0.025 × 499 = 0.4 + 12.5 = 12.9 s
```

Two lessons hide in this formula:

1. **For long answers, TPOT dominates.** 12.5 of the 12.9 s are decode. Halving TTFT saves 0.2 s. Halving TPOT saves 6.2 s.
2. **For agents, E2E multiplies.** A coding agent does a loop: think, call a tool, read the result, think again. Twenty steps with TTFT 0.8 s and 300 output tokens at 20 ms each give `20 × (0.8 + 0.02 × 299) ≈ 136 s`. The user waits more than two minutes, even though every single call "looks fast". This is why agent platforms care about TTFT with long cached contexts and about the number of output tokens per step.

This is the Kettle Agent complaint from launch day. Each step looks fast. Twenty steps make the user wait more than two minutes.

**In real products**, each product feels a different number most:

| Product | The number users feel most | Why |
|---|---|---|
| Chat (ChatGPT, Claude.ai) | TTFT, then TPOT | They read as it streams. After ~20 tokens/s, faster streaming feels the same. |
| Voice agent | TTFT (and ITL stutter) | Speech starts when the first sentence is ready. Silence feels rude. |
| Tab completion (Cursor, Copilot) | E2E of a short output | The suggestion is useless if it arrives after the next keystroke. |
| Coding agent (Claude Code, Codex) | E2E per step × steps | Nobody reads the tool calls live. Total task time and cost matter. |
| Batch summarisation | Throughput and $ | Nobody waits. The job must finish before a deadline at the lowest cost. |

### 🧪 Try it yourself: measure the four numbers on your Mac

**💻 Mac** · 10 minutes · needs Ollama (from [Hands-on: Local LLM Lab](../ai-engineering/hands-on-local.md)).

This script works with **any** OpenAI-compatible server (a server that speaks the same HTTP API as OpenAI): Ollama, llama.cpp `llama-server`, vLLM, SGLang. It streams each request and records a time stamp for every chunk.

```bash
ollama pull qwen2.5:1.5b
python3 -m venv ~/.venvs/inf && source ~/.venvs/inf/bin/activate
pip install openai numpy
```

```python
# stream_metrics.py: measure TTFT, ITL, TPOT and E2E for streamed requests
# Works with any OpenAI-compatible server: vLLM, SGLang, llama-server, Ollama.
# Usage:
#   python stream_metrics.py --base-url http://localhost:8000/v1 --model Qwen/Qwen2.5-1.5B-Instruct \
#       --concurrency 4 --requests 16 --max-tokens 256
import argparse, asyncio, csv, os, statistics, time, uuid

import numpy as np
from openai import AsyncOpenAI

PROMPT = "Explain, step by step, how a bicycle derailleur shifts gears. Use about 200 words."


async def one_request(client, model, max_tokens, ignore_eos):
    # A unique tag at the start stops prefix caching from hiding the real prefill time.
    messages = [{"role": "user", "content": f"[req {uuid.uuid4().hex[:8]}] {PROMPT}"}]
    extra = {"ignore_eos": True} if ignore_eos else {}  # vLLM / SGLang only
    t0 = time.perf_counter()
    stamps, usage = [], None
    stream = await client.chat.completions.create(
        model=model, messages=messages, max_tokens=max_tokens, temperature=0,
        stream=True, stream_options={"include_usage": True}, extra_body=extra,
    )
    async for chunk in stream:
        if chunk.usage:  # last chunk carries the token counts
            usage = chunk.usage
        if chunk.choices and chunk.choices[0].delta.content:
            stamps.append(time.perf_counter())
    t_end = time.perf_counter()
    if not stamps:
        return None
    ttft = stamps[0] - t0
    e2e = t_end - t0
    itls = [b - a for a, b in zip(stamps, stamps[1:])]  # gaps between streamed chunks
    n_out = usage.completion_tokens if usage else len(stamps)  # chunks if no usage
    tpot = (e2e - ttft) / (n_out - 1) if n_out > 1 else 0.0
    return {"ttft": ttft, "e2e": e2e, "itls": itls, "tpot": tpot, "out": n_out, "chunks": len(stamps)}


async def main():
    p = argparse.ArgumentParser()
    p.add_argument("--base-url", default="http://localhost:8000/v1")
    p.add_argument("--model", required=True)
    p.add_argument("--api-key", default="not-needed")
    p.add_argument("--concurrency", type=int, default=1)
    p.add_argument("--requests", type=int, default=8)
    p.add_argument("--max-tokens", type=int, default=256)
    p.add_argument("--ignore-eos", action="store_true", help="force exactly max-tokens (vLLM/SGLang)")
    p.add_argument("--csv", help="append one summary row to this CSV file")
    a = p.parse_args()

    client = AsyncOpenAI(base_url=a.base_url, api_key=a.api_key)
    await one_request(client, a.model, 8, False)  # warm-up: load model, build graphs

    sem = asyncio.Semaphore(a.concurrency)

    async def limited():
        async with sem:
            return await one_request(client, a.model, a.max_tokens, a.ignore_eos)

    t0 = time.perf_counter()
    results = [r for r in await asyncio.gather(*[limited() for _ in range(a.requests)]) if r]
    wall = time.perf_counter() - t0

    ms = lambda xs, q: 1000 * float(np.percentile(xs, q))
    ttfts = [r["ttft"] for r in results]
    tpots = [r["tpot"] for r in results]
    itls = [x for r in results for x in r["itls"]]
    e2es = [r["e2e"] for r in results]
    out_tokens = sum(r["out"] for r in results)

    print(f"requests={len(results)} concurrency={a.concurrency} wall={wall:.1f}s")
    print(f"TTFT  ms  p50={ms(ttfts, 50):8.1f}  p95={ms(ttfts, 95):8.1f}  p99={ms(ttfts, 99):8.1f}")
    print(f"TPOT  ms  p50={ms(tpots, 50):8.1f}  p95={ms(tpots, 95):8.1f}  p99={ms(tpots, 99):8.1f}")
    print(f"ITL   ms  p50={ms(itls, 50):8.1f}  p95={ms(itls, 95):8.1f}  p99={ms(itls, 99):8.1f}")
    print(f"E2E   s   p50={statistics.median(e2es):8.2f}  max={max(e2es):8.2f}")
    print(f"per-request decode speed  ~{1 / statistics.median(tpots):.1f} tokens/s (1 / median TPOT)")
    print(f"system output throughput   {out_tokens / wall:.1f} tokens/s")
    print(f"request throughput         {len(results) / wall:.2f} requests/s")
    print(f"tokens per streamed chunk  {out_tokens / sum(r['chunks'] for r in results):.2f}  (1.0 = one token per chunk)")

    if a.csv:  # one row per run, so a sweep builds a table
        row = {"model": a.model, "concurrency": a.concurrency, "max_tokens": a.max_tokens,
               "ttft_p50_ms": round(ms(ttfts, 50), 1), "ttft_p99_ms": round(ms(ttfts, 99), 1),
               "tpot_p50_ms": round(ms(tpots, 50), 2), "itl_p99_ms": round(ms(itls, 99), 2),
               "out_tok_per_s": round(out_tokens / wall, 1), "req_per_s": round(len(results) / wall, 3)}
        os.makedirs(os.path.dirname(a.csv) or ".", exist_ok=True)
        new = not os.path.exists(a.csv)
        with open(a.csv, "a", newline="") as f:
            w = csv.DictWriter(f, fieldnames=list(row))
            if new:
                w.writeheader()
            w.writerow(row)


if __name__ == "__main__":
    asyncio.run(main())
```

```bash
python stream_metrics.py --base-url http://localhost:11434/v1 --model qwen2.5:1.5b \
  --concurrency 1 --requests 4 --max-tokens 128
```

Output from an M4 Pro Mac (24 GB), Ollama default settings, `qwen2.5:1.5b` (4-bit, ~1 GB):

```
requests=4 concurrency=1 wall=3.7s
TTFT  ms  p50=    86.6  p95=    89.0  p99=    89.3
TPOT  ms  p50=     6.7  p95=     6.7  p99=     6.7
ITL   ms  p50=     6.4  p95=     8.0  p99=     8.7
E2E   s   p50=    0.93  max=    0.94
per-request decode speed  ~150.1 tokens/s (1 / median TPOT)
system output throughput   137.5 tokens/s
request throughput         1.07 requests/s
tokens per streamed chunk  1.00  (1.0 = one token per chunk)
```

Your numbers will differ by chip. Expect TTFT in the tens to low hundreds of ms for this short prompt, and TPOT of roughly 5-30 ms.

**What to notice:**

* TPOT (6.7 ms) and ITL p50 (6.4 ms) are almost equal. TPOT is the mean of ITL, as the formula says.
* `E2E ≈ TTFT + TPOT × 127 = 0.087 + 0.85 = 0.94 s`. Check that the formula matches the measured 0.93 s.
* ITL p99 (8.7 ms) is above p50. Even with one user, some gaps are slower.

---

## Throughput: three numbers that people mix up

**Picture it.** The chef walks to the pantry once per step and carries back the whole recipe book (the **weights**, the numbers the model learned). With one guest, one walk gives one spoonful. With 64 guests on the tray, the same walk gives 64 spoonfuls. The kitchen sends out many more plates per minute. But each walk takes a bit longer, because the tray is heavier. So each guest waits a bit longer for their next spoonful.

**How it works.** **Throughput** is "work done per second". The word alone is ambiguous. Always say which one.

| Name | Unit | Formula | Who cares |
|---|---|---|---|
| **Per-request decode speed** | tokens/s for one user | `1 ÷ TPOT` | The user reading the stream |
| **System output throughput** | output tokens/s for the whole server | `all output tokens ÷ wall time` | The owner of the GPU bill |
| **Request throughput** | requests/s | `finished requests ÷ wall time` | Capacity planning ("how many replicas for 50 req/s?") |
| Total token throughput | (input + output) tokens/s | `all tokens ÷ wall time` | Marketing slides. Input tokens are cheap, so this number looks big. |

These numbers move in **opposite** directions when you add users. Batching shares one read of the weights between all requests in a step, so the server writes more tokens per second in total. But every step gets a bit slower, so each user gets fewer tokens per second.

**The numbers.** Theoretical ceilings (the best possible speed) for Llama-3.1-8B in BF16 (16-bit numbers, 2 bytes per weight) on one H100 (an NVIDIA data-centre GPU with 3.35 TB/s of memory speed), each user with 2,048 tokens of context. Each decode step must read the weights (16 GB) plus every user's KV cache (2,048 tokens × 128 KiB = 0.27 GB per user). The arithmetic is in [GPU Basics](gpu-basics.md) and [KV Cache Math](kv-cache.md).

| Batch (users) | Step time | Per-user tokens/s | System tokens/s |
|---|---|---|---|
| 1 | 4.9 ms | 205 | 205 |
| 8 | 5.4 ms | 184 | 1,472 |
| 32 | 7.4 ms | 136 | 4,349 |
| 64 | 9.9 ms | 101 | 6,450 |
| 128 | 15.1 ms | 66 | 8,505 |
| 256 | 25.3 ms | 40 | 10,116 (does not fit: needs ~85 GB > 80 GB) |

Real engines reach maybe 50-80% of these ceilings. The shape is what matters: **system throughput grows ~50×, per-user speed falls ~5×.** Every serving decision is a choice of a point on this curve.

![More guests per trip: system tokens/s up, per-user tokens/s down](../assets/boards/inference/inf-metrics-throughput-curve.png)

> 🙋 **Question:** *"Then why not always run batch 256?"*
>
> Three reasons. First, 40 tokens/s per user is fine for chat, but bad for a voice agent or a coding agent that does 30 steps. Second, 256 users × 2,048 tokens of KV cache is ~69 GB, which does not fit next to 16 GB of weights on an 80 GB GPU. Third, a bigger batch makes every new request wait longer to get a slot, so TTFT increases. The best batch size depends on the SLO. That is the point of goodput, below.

**Real example, Groq and Cerebras.** These companies sell very high per-user speed: hundreds to more than 1,000 tokens/s on some open models (vendor-reported). Their chips keep weights in on-chip SRAM, which is much faster than GPU HBM memory. They optimise the "per-user tokens/s" column. GPU clouds usually optimise the "system tokens/s" column, because that sets $ per token.

---

## Queueing delay: the hidden part of TTFT

**Picture it: the dinner rush.** The kitchen has 64 seats. On a normal evening, every guest sits down at once. On the busiest evening of the year, 120 guests are in the restaurant at the same time. 56 of them stand at the door with an order ticket. Their wait counts in TTFT, but the chef never sees it.

![The dinner rush: the queue and the utilisation curve](../assets/boards/inference/inf-metrics-queue.png)

**How it works.** **Queueing delay** is the time a request waits before the server starts its prefill. It is zero when the server is idle and it grows without limit when requests arrive faster than the server finishes them.

**Little's law** connects three numbers for any stable system:

```
requests in the system = arrival rate × time each request stays
L = λ × W
```

**The numbers.** Real example, a customer-support bot (like Kettle Help) on Black Friday. Normal traffic is 2 requests/s. On Black Friday it is 20 requests/s. Each request stays ~6 s (TTFT + 250 tokens of decode).

```
L = 20 req/s × 6 s = 120 requests in flight at the same time
```

If the engine allows only 64 running requests (vLLM `--max-num-seqs 64`) or the KV cache fits only 64, then 56 requests wait. The wait makes each request stay longer, so `W` grows, so `L` grows. The queue grows every second until traffic drops or you add a **replica** (one more copy of the model server).

How fast the wait grows near full load: for a simple queue model (M/M/1: requests arrive at random, one server works on them), the average wait in the queue is `ρ ÷ (1 − ρ)` times the service time, where `ρ` is utilisation (busy fraction).

| Utilisation ρ | Wait in queue (× service time) |
|---|---|
| 50% | 1.0× |
| 70% | 2.3× |
| 80% | 4.0× |
| 90% | 9.0× |
| 95% | 19× |

LLM servers are not exactly M/M/1, but the shape holds: **the last 10-20% of utilisation costs most of the latency.** This is why production teams target ~60-80% of measured capacity and autoscale before the knee.

> 🙋 **Question:** *"At my gateway job, a rate limit stops overload. Is that the same thing?"*
>
> Close, and it is the right instinct. A gateway rate limit (requests per minute per key) protects the server from too many requests. But LLM requests are not equal: one request with a 100k-token prompt costs as much prefill as 200 requests with 500 tokens. So inference gateways limit **tokens** per minute, and admit requests based on queue depth or KV cache usage. That is **admission control**, covered in [The Inference Gateway](gateway.md). In local0, the HTTP 424 reroute is a simple form: if the local model cannot answer well, the Gravitee gateway sends the request to a cloud model. A queue-depth check is the next step: if the local queue is long, reroute before the user waits.

### 🧪 Try it yourself: create a queue on purpose

**💻 Mac** · 5 minutes. Run the same script with 4 requests in flight:

```bash
python stream_metrics.py --base-url http://localhost:11434/v1 --model qwen2.5:1.5b \
  --concurrency 4 --requests 8 --max-tokens 128
```

Output on the same M4 Pro (Ollama default settings; on this machine it processed one request at a time):

```
requests=8 concurrency=4 wall=7.3s
TTFT  ms  p50=  2739.1  p95=  2830.4  p99=  2844.1
TPOT  ms  p50=     6.7  p95=     7.2  p99=     7.3
...
system output throughput   140.7 tokens/s
request throughput         1.10 requests/s
```

**What to notice:**

* TTFT went from ~87 ms to ~2,740 ms (31× worse). TPOT did not change.
* System throughput did not change (137 → 141 tokens/s). The server did the same work. The extra time is pure **queueing delay**: Ollama processed one request at a time and the others waited.
* Now quit the Ollama app and start the server with 4 slots: `OLLAMA_NUM_PARALLEL=4 ollama serve`. Run the same command. Expect TTFT to drop a lot, TPOT to rise a little, and system throughput to rise. That is batching replacing queueing.

---

## Percentiles: why the mean is not enough

**Picture it.** Line up 100 Kettle Help requests from fastest to slowest. The request in the middle (number 50) is the **p50**. Request number 99 is the **p99**. The mean (the average) is a number that maybe no request had at all.

**How it works.** A **percentile** says "X% of requests were at or below this value". p50 is the median. p95 means 1 in 20 requests is slower. p99 means 1 in 100 is slower.

The mean is a bad summary for latency. Ten requests: nine take 0.3 s and one takes 12 s (it waited behind a 100k-token prompt). The mean is 1.47 s. No request took 1.47 s. The p50 is 0.3 s and the p99 is ~12 s. Both tell you something true.

**Why tails matter more for LLM apps than for web pages:**

* **Fan-out.** An agent that makes 10 model calls for one task hits at least one p99 call with probability `1 − 0.99^10 = 9.6%`. With 50 calls, it is 39.5%. The agent is only as fast as its slowest step. (Jeff Dean and Luiz Barroso described this for web search in "The Tail at Scale", 2013.)
* **Heavy prompts.** Prompt length varies a lot (a 200-token chat vs a 50k-token RAG query). Long prompts create long TTFTs for themselves and ITL spikes for everyone in the same batch.
* **Your angriest users live in the tail.** The p99 users are the ones who send the long, important requests.

| Fan-out (calls per task) | Chance at least one call is a p99 call |
|---|---|
| 1 | 1.0% |
| 5 | 4.9% |
| 10 | 9.6% |
| 20 | 18.2% |
| 50 | 39.5% |

![One slow call makes the whole agent task slow](../assets/boards/inference/inf-metrics-fanout.png)

**Rule:** write SLOs on p95 or p99, never on the mean. Report p50 too, so people see the typical case.

### 🧪 Try it yourself: fan-out in 10 lines

**🧮 Python** (any machine, needs `numpy`).

```python
# fanout.py: how often does an agent task hit a slow call?
import numpy as np

rng = np.random.default_rng(0)
# Fake latency for one call: mostly ~0.4 s, with a heavy tail (lognormal).
calls = rng.lognormal(mean=np.log(0.4), sigma=0.6, size=1_000_000)
p50, p99 = np.percentile(calls, [50, 99])
print(f"one call: p50={p50:.2f}s  p99={p99:.2f}s  mean={calls.mean():.2f}s")
for n in (1, 10, 50):
    tasks = calls[: (len(calls) // n) * n].reshape(-1, n)
    slowest = tasks.max(axis=1)
    print(f"task with {n:>2} calls: p50 of slowest call = {np.median(slowest):.2f}s, "
          f"share of tasks with a p99 call = {(slowest > p99).mean():.1%}")
```

Expected output:

```
one call: p50=0.40s  p99=1.62s  mean=0.48s
task with  1 calls: p50 of slowest call = 0.40s, share of tasks with a p99 call = 1.0%
task with 10 calls: p50 of slowest call = 0.98s, share of tasks with a p99 call = 9.6%
task with 50 calls: p50 of slowest call = 1.50s, share of tasks with a p99 call = 39.4%
```

**What to notice:** the p99 of one call becomes the **typical** experience of a long agent task. Agent platforms must fix tails, not averages.

---

## Goodput: the number the business needs

**Picture it.** A kitchen can send out more plates per hour by piling more plates on every tray. But if half the plates arrive cold, the guests are not happier. **Goodput** counts only the plates that arrive hot and on time.

![Throughput up, goodput down](../assets/boards/inference/inf-metrics-goodput.png)

**How it works.** An **SLO** (service level objective) is a target for a latency number, for example "TTFT ≤ 500 ms and TPOT ≤ 50 ms".

**Goodput** is the number of requests per second that **meet every SLO target**. The DistServe paper (Zhong et al., OSDI 2024) made the term popular for LLM serving. It defines goodput as the maximum request rate a system can serve while a target share of requests (for example 90%) meets both the TTFT and the TPOT SLO.

In practice, tools use a simpler per-run version: requests that met every SLO ÷ test duration, at one load level. vLLM's `--goodput` and the example below use that version. To get DistServe's number, sweep the load and take the highest rate at which ≥ 90% of requests still meet the SLO.

Worked example. One GPU serves a chat product with the SLO `TTFT ≤ 500 ms and TPOT ≤ 50 ms`. You test two settings:

| Setting | Request throughput | Share that meets the SLO | Goodput |
|---|---|---|---|
| Concurrency 16 | 10.0 req/s | 90% | 10.0 × 0.90 = **9.0 req/s** |
| Concurrency 64 | 14.0 req/s | 40% | 14.0 × 0.40 = **5.6 req/s** |

At concurrency 64, the GPU finishes 40% more requests. But most requests are too slow: TTFT is high because each new request waits for a slot, and TPOT is high because each step serves more users. The dashboard says "throughput up 40%". The users say "the product got worse". **Goodput catches this. Throughput does not.**

Why this matters for your job:

* **Capacity planning:** "how many replicas for Black Friday?" is a goodput question. Use the highest concurrency that still meets the SLO, then divide the peak traffic by that goodput.
* **Comparing engines:** engine A has higher peak throughput than engine B, but B may have higher goodput at your SLO. Always compare at the SLO.
* **Disaggregation:** DistServe showed that running prefill and decode on separate GPUs can give much more goodput per GPU, because each phase stops disturbing the other. See [Multi-GPU & Disaggregation](parallelism.md).

> 🙋 **Question:** *"Does any tool measure goodput for me?"*
>
> Yes. `vllm bench serve` has a `--goodput` flag. You pass SLO targets in milliseconds as `KEY:VALUE` pairs, with the keys `ttft`, `tpot` and `e2el`. The tool then prints `Request goodput (req/s)`: finished requests that met every target you set, divided by the test time. Example: `--goodput ttft:500 tpot:50`. You use it in [Lab: Your First Benchmark](first-benchmark.md).

### 🧪 Try it yourself: compute goodput from raw numbers

**🧮 Python**, no server needed.

```python
# goodput.py: same latency data, two SLOs, two answers
import numpy as np

rng = np.random.default_rng(1)
n, duration_s = 1000, 100.0                        # 1,000 requests finished in 100 s
ttft_ms = rng.lognormal(np.log(300), 0.5, n)       # median ~300 ms, long tail
tpot_ms = rng.normal(35, 8, n).clip(10)            # ~35 ms per token

for name, ttft_slo, tpot_slo in [("chat", 500, 50), ("voice", 300, 30)]:
    ok = (ttft_ms <= ttft_slo) & (tpot_ms <= tpot_slo)
    print(f"{name:5}: throughput {n / duration_s:.1f} req/s, "
          f"{ok.mean():.0%} meet SLO, goodput {ok.sum() / duration_s:.1f} req/s")
```

Expected output:

```
chat : throughput 10.0 req/s, 85% meet SLO, goodput 8.5 req/s
voice: throughput 10.0 req/s, 14% meet SLO, goodput 1.4 req/s
```

**What to notice:** goodput is not a property of the server alone. It is the server **and** the SLO. A server that is "fast enough" for chat can be useless for voice.

---

## SLOs per product

**Picture it.** A café and a fine-dining restaurant promise different things. The café promises coffee in two minutes. The restaurant promises a ten-course dinner in two hours. Both can keep their promise. Kettle Help and Kettle Agent also need different promises.

There is no universal "good TTFT". Each product has its own budget. The numbers below are typical starting points (approx), not standards.

| Product | TTFT target | TPOT / speed target | Other targets | Why |
|---|---|---|---|---|
| **Chat assistant** (Claude.ai, ChatGPT, a support bot) | p95 ≤ ~1 s | TPOT ≤ ~50 ms (≥ 20 tokens/s) | Error rate < 0.1% | People read about 3-5 words/s (200-300 words/min), roughly 5-7 tokens/s. Faster than ~20 tokens/s looks the same to a reader. |
| **Voice agent** (phone support, real-time assistant) | p95 ≤ ~300 ms for the LLM | TPOT ≤ ~30 ms, low ITL p99 | Voice-to-voice ≤ ~800 ms | Humans leave ~200 ms gaps between turns. The LLM shares the budget with speech-to-text and text-to-speech. |
| **Tab completion** (Cursor Tab, Copilot) | — | — | E2E p95 ≤ ~300-500 ms for 10-50 tokens | The suggestion must arrive before the next keystroke. Small, fast models win. |
| **Coding agent** (Claude Code, Codex) | p95 ≤ ~2-5 s with 50k+ tokens of context | ≥ 50 tokens/s helps | Task time, $ per task | Many steps per task. Prefix caching of the repo context matters most. |
| **Batch summarisation** (nightly report, data labelling) | none | none | Finish in N hours, lowest $ per 1M tokens | Nobody waits. Run the biggest batch that fits. Batch APIs give ~50% off. |

**Real example, the voice agent budget.** A voice agent on a phone line does three steps for each turn: speech-to-text (~100-300 ms after the caller stops), the LLM (TTFT of the first sentence), and text-to-speech (~100-200 ms to the first audio). If the whole budget is ~800 ms, the LLM gets ~300 ms of TTFT. That one number decides the model size, the GPU and the region. A 70B model in another continent cannot meet it. A small model on a nearby GPU can.

---

## Cost per 1M tokens

**Picture it.** You rent the kitchen by the hour. The rent is the same if the chef cooks one plate or a thousand plates in that hour. So the price of one plate depends on how many plates you make. This is the answer to the CEO's "the GPU bill is too high".

![You rent hours, you sell tokens](../assets/boards/inference/inf-metrics-cost.png)

**How it works.** You pay for GPUs **by the hour**. Your users (or your company) think **per token**. The conversion:

```
$ per 1M output tokens = ($ per GPU-hour) ÷ (output tokens/s × 3600) × 1,000,000
```

**The numbers.** Worked examples (GPU prices approx, late 2026, check current). The L4 is a cheaper NVIDIA GPU with slower memory:

| GPU, price | Measured system output tokens/s | Tokens per hour | $ per 1M output tokens |
|---|---|---|---|
| H100, $2.50/h, 1 user, 8B BF16 (~57% of the 209 tok/s ceiling) | 120 | 0.43 M | 2.50 ÷ 0.432 = **$5.79** |
| H100, $2.50/h, 64 users | 2,500 | 9.0 M | 2.50 ÷ 9.0 = **$0.28** |
| H100, $2.50/h, big batch, small model | 8,000 | 28.8 M | **$0.09** |
| L4, $0.80/h, 1 user, 8B BF16 | 15 | 0.054 M | **$14.81** |
| L4, $0.80/h, many users, 1.5B model | 1,200 | 4.3 M | **$0.19** |

Three things these numbers teach:

1. **Utilisation is everything.** The same H100 costs $5.79 or $0.28 per 1M tokens. The only difference is batch size. An idle GPU costs the same per hour as a busy one, so a GPU at 10% load costs 10× more per token.
2. **Compare at your SLO.** The $0.28 row only counts if 64-user latency still meets your SLO. Cost per token at goodput is the honest number.
3. **Input tokens are not free on your own GPU.** The formula above charges all GPU time to output tokens. A RAG workload with 4,000 input tokens per request spends real GPU time in prefill. When you compare with an API, compare **$ per request** for your real prompt and output lengths.

### Why APIs price output higher than input

**In real products**, API providers publish separate prices. For example, the Anthropic price list (late 2026) for Claude Sonnet 5.6:

| Token type | $ per 1M tokens | Relative to input |
|---|---|---|
| Input | $2.00 | 1× |
| Cache write (5-minute cache) | $2.50 | 1.25× |
| Cache hit (cached input) | $0.10 | 0.05× |
| Output | $10.00 | 5× |
| Batch API | 50% off input and output | — |

Check the current price page: providers change prices often, and the cache-hit multiplier differs by model (0.1× on many older models). OpenAI and Google also discount cached input; check their current pages.

The ratios come from the physics in this lesson:

* **Output costs ~5× input** because decode is slow. One decode step makes **one** token per request. One prefill step reads **thousands** of prompt tokens in parallel. So one output token uses much more GPU time than one input token.
* **Cached input costs ~5-10% of input** because the provider skips the prefill. It already has the KV cache for that prefix. It pays only to store the KV cache for a few minutes. That is why the cache has a time to live (5 minutes or 1 hour).
* **Cache writes cost a bit more than input** because the provider must store the KV cache, which uses memory that could serve other users.

Real example, one coding-agent turn. The context is 60,000 tokens of repo files and history that did not change, plus 1,000 new tokens, and the model writes 800 tokens.

```
No cache:     61,000 × $2.00/1M + 800 × $10/1M = $0.122 + $0.008 = $0.130
First turn:   60,000 × $2.50/1M + 1,000 × $2/1M + 800 × $10/1M   = $0.160  (writes the cache)
Later turns:  60,000 × $0.10/1M + 1,000 × $2/1M + 800 × $10/1M   = $0.016  (reads the cache)
```

Cached turns are ~8× cheaper, and their TTFT is much lower too, because the server skips most of the prefill. This is why Claude Code puts stable content (system prompt, tool definitions, files) first and the new message last. A timestamp at the top of the prompt would break the cache for every token after it.

> 🙋 **Question:** *"When is my own GPU cheaper than the API?"*
>
> When you keep the GPU busy. One H100 at $2.50/h costs ~$1,800 per month if it runs all the time. At 2,500 output tokens/s and 50% average load, it writes ~3.2 billion output tokens per month. That is ~$0.56 per 1M output tokens, before engineering time. If your traffic is 5 million tokens per day, the GPU is idle most of the time and an API is cheaper. For local0, the Mac is "free" for small traffic. The cloud model is the fallback that you pay per token. The rule of thumb from the intro page holds: past millions of tokens per day, owning GPUs starts to win.

### 🧪 Try it yourself: a cost calculator for your workload

**🧮 Python**, no server needed.

```python
# cost.py: $ per request on your own GPU vs an API, for one workload shape
gpu_usd_per_h = 2.50          # check current price
system_out_tps = 2500         # measured output tokens/s at your SLO (from a benchmark)
prefill_share = 0.25          # share of GPU time spent in prefill (measure; ~0.1-0.5)
                              # set to 0 if system_out_tps was measured with this same prompt shape (prefill time is already included)
in_tokens, out_tokens = 4000, 300   # a RAG request

api_in, api_cached, api_out = 2.00, 0.10, 10.00   # $ per 1M tokens, check current price list
cached_share = 0.75           # share of input that hits the provider's prompt cache

gpu_usd_per_out_token = gpu_usd_per_h / (system_out_tps * 3600) / (1 - prefill_share)
self_hosted = out_tokens * gpu_usd_per_out_token
api = (in_tokens * (1 - cached_share) * api_in + in_tokens * cached_share * api_cached
       + out_tokens * api_out) / 1e6
print(f"self-hosted: ${self_hosted:.6f} per request  (${self_hosted * 1000:.2f} per 1,000 requests)")
print(f"API:         ${api:.6f} per request  (${api * 1000:.2f} per 1,000 requests)")
print(f"ratio API/self-hosted: {api / self_hosted:.1f}x  (only true if your GPU stays this busy)")
```

Expected output:

```
self-hosted: $0.000111 per request  ($0.11 per 1,000 requests)
API:         $0.005300 per request  ($5.30 per 1,000 requests)
ratio API/self-hosted: 47.7x  (only true if your GPU stays this busy)
```

Change `system_out_tps` to 120 (a GPU with one user). The self-hosted cost rises to ~$2.31 per 1,000 requests and the ratio falls to ~2.3×.

**What to notice:**

* The answer depends on load, prompt shape and cache hits. "Self-hosting is cheaper" is false or true depending on these three inputs. Always show the inputs.
* This compares cost, not quality. A frontier API model and a small open model do not give the same answers. Compare cost **at equal quality** on your eval set (rinne is a good tool for this), or compare cost per **successful** task.

---

## Production reality: where these numbers come from

* **Measure at the client and at the server.** The client (or the gateway) sees network, TLS, auth and proxy buffering. The server sees only queue, prefill and decode. If client TTFT is 900 ms and server TTFT is 200 ms, the problem is not the GPU.
* **Proxies can break streaming.** A gateway or load balancer that buffers responses turns a stream into one big response. TTFT then equals E2E. Check for buffering when you put an inference server behind a gateway (in Gravitee, this is a policy and endpoint configuration question).
* **Server metrics:** vLLM exposes Prometheus metrics (Prometheus is a common system that collects numbers from servers) on `/metrics` by default (SGLang does it when you start it with `--enable-metrics`), including TTFT and inter-token latency histograms, running and waiting request counts, and KV cache usage. Run `curl -s localhost:8000/metrics | grep -iE "ttft|time_to_first|inter_token|waiting|kv_cache"` on a vLLM server to see the current names. Details are in [Observability for Inference](observability.md).
* **Token counts are model-specific.** The same text gives different token counts on different tokenizers. When you compare $ per 1M tokens across models, compare $ per task too.

### 🧪 Try it yourself: the same script on a real GPU server

**☁️ GPU** · L4 24 GB (~$0.40-0.80/h) or RTX 4090 (~$0.30-0.70/h), late 2026 prices, check current. Use the setup from [Lab: Your First Benchmark](first-benchmark.md).

```bash
pip install vllm
vllm serve Qwen/Qwen2.5-1.5B-Instruct --max-model-len 8192 &
# wait for "Application startup complete", then:
python stream_metrics.py --base-url http://localhost:8000/v1 --model Qwen/Qwen2.5-1.5B-Instruct \
  --concurrency 1 --requests 8 --max-tokens 256 --ignore-eos
python stream_metrics.py --base-url http://localhost:8000/v1 --model Qwen/Qwen2.5-1.5B-Instruct \
  --concurrency 32 --requests 128 --max-tokens 256 --ignore-eos
```

Expected shape: at concurrency 1, TTFT is tens of ms and TPOT is a few ms. At concurrency 32, TTFT grows a little, TPOT grows a little, and system output throughput grows by roughly 10-20×. Unlike the Ollama test, vLLM batches the requests instead of queueing them.

**What to notice:**

* `--ignore-eos` forces every request to write exactly 256 tokens. Without it, some requests stop early and throughput numbers are not comparable.
* Compare "system output throughput" at concurrency 1 and 32, then put both into the cost formula. That ratio is the cost lever of batching on real hardware.

---

## How the story ends

Back to launch day. You now turn each complaint into a number, a cause and a first fix:

* **"Nothing appears for seconds"** is **TTFT**. The two usual causes are queueing and long prompts. On your Mac, 4 requests in flight pushed TTFT from ~87 ms to ~2,740 ms, and TPOT did not change. So you check queue depth and prompt length first, and you put a buffering proxy on the list too.
* **"It types out too slowly"** is **TPOT** (and ITL p99 for stutter). A reader needs about 20 tokens/s, which is a TPOT of ≤ 50 ms. Faster than that looks the same to a reader.
* **"One bug fix took two minutes"** is **E2E per step × steps**. Twenty steps at TTFT 0.8 s and 300 output tokens at 20 ms each give `20 × (0.8 + 0.02 × 299) ≈ 136 s`. The fixes are fewer output tokens per step and prefix caching of the repo context, not a faster first word.
* **"The GPU bill is too high"** is **$ per 1M output tokens**. The same H100 at $2.50/h costs $5.79 per 1M tokens with 1 user and $0.28 with 64 users. The bill falls when the GPU stays busy, but only while the users still get their SLO. So you report cost **at goodput**.

You write one page for the whole team. It is now pinned in Kettle's engineering channel:

| Number | Formula | Kettle Help (chat) target | Kettle Agent (coding agent) target |
|---|---|---|---|
| TTFT | network + queue wait + prefill | p95 ≤ ~1 s | p95 ≤ ~2-5 s with 50k+ tokens of context |
| TPOT | `(E2E − TTFT) ÷ (output_tokens − 1)` | ≤ ~50 ms (≥ 20 tokens/s) | ≥ 50 tokens/s helps |
| ITL p99 | the gaps between streamed tokens | low, so the text does not freeze | less important: nobody reads tool calls live |
| E2E | `TTFT + TPOT × (output_tokens − 1)`, then × steps per task | — | task time |
| Goodput | requests that met every SLO ÷ test time | the number for capacity planning | the number for capacity planning |
| $ per 1M output tokens | `($ per GPU-hour) ÷ (output tokens/s × 3600) × 1,000,000` | quote it at goodput | also report $ per task |

Every number on the sheet comes with a percentile, a load level and a prompt and output length. In the next lesson, a new problem arrives: the memory that limits how many users fit on one GPU.

---

## 🛠️ Build it

This lesson starts the Part 1 project: the benchmark repo of [Lesson 4: Lab: Your First Benchmark](first-benchmark.md). Add these to the repo now:

1. `tools/stream_metrics.py`: the script from this lesson.
2. `docs/metrics.md`: a one-page glossary in your own words, with each formula from this lesson (the Kettle metrics sheet above is a good start).
3. `results/mac-baseline.md`: your Mac numbers in this table:

| Date | Machine | Server | Model | Concurrency | Max tokens | TTFT p50 / p99 (ms) | TPOT p50 (ms) | ITL p99 (ms) | System out tokens/s |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-24 | M4 Pro 24 GB | Ollama 0.20 | qwen2.5:1.5b | 1 | 128 | 87 / 89 | 6.7 | 8.7 | 138 |
| | | | | 4 | 128 | | | | |

4. One chart: TTFT p50 vs concurrency (1, 2, 4, 8) for Ollama with `OLLAMA_NUM_PARALLEL=1` and `=4`. Two lines. The gap between them is "queueing vs batching" in one picture.

---

## ✅ Check yourself

1. A request has TTFT 600 ms, 401 output tokens and E2E 10.6 s. What is TPOT, and what is the per-request decode speed?
<details><summary>Answer</summary>

TPOT = (10.6 − 0.6) ÷ (401 − 1) = 10 ÷ 400 = 25 ms. Decode speed = 1 ÷ 0.025 = 40 tokens/s.

</details>

2. Users of your chat app say "it takes ages to start, but then it is fine". Which metric is bad, and name two likely causes.
<details><summary>Answer</summary>

TTFT. Likely causes: queueing delay (the server is near full load), and long prompts (big system prompt, RAG context, long history) that make prefill slow. A buffering proxy is a third possibility. Check queue depth and prompt length first.

</details>

3. Why is TPOT the mean of ITL for one request?
<details><summary>Answer</summary>

The ITL gaps cover exactly the time from the first token to the last token, so their sum is E2E − TTFT. There are output_tokens − 1 gaps. Sum divided by count is the mean, which is the TPOT formula.

</details>

4. Throughput went from 10 to 14 req/s after you raised max concurrency, but goodput fell from 9.0 to 5.6 req/s. Should you keep the change? Explain.
<details><summary>Answer</summary>

No. Goodput counts only requests that met the SLO. More requests finished, but fewer of them were fast enough, so fewer users had a good experience. Revert, and add replicas if you need more capacity.

</details>

5. An H100 costs $2.50/h and your benchmark shows 1,800 output tokens/s at your SLO. What is the cost per 1M output tokens?
<details><summary>Answer</summary>

Tokens per hour = 1,800 × 3,600 = 6.48 M. Cost = $2.50 ÷ 6.48 ≈ $0.39 per 1M output tokens (all GPU time charged to output tokens).

</details>

6. Why do API providers charge less for cached input tokens than for normal input tokens?
<details><summary>Answer</summary>

For a cache hit, the provider already holds the KV cache for that prefix, so it skips the prefill compute. It pays only to store the KV cache for the cache lifetime. Less GPU work means a lower price (for example 0.05-0.1× of the input price).

</details>

7. An agent task makes 20 model calls. Each call has a 1% chance to be slower than the p99. What is the chance that the task contains at least one such call?
<details><summary>Answer</summary>

1 − 0.99^20 ≈ 18%. Almost one task in five sees a p99 call. This is why tail latency matters more for agents than for single requests.

</details>

8. Your server is at 90% utilisation. Using the simple queue model, how long do requests wait in the queue compared with the service time, and what is the action?
<details><summary>Answer</summary>

About ρ ÷ (1 − ρ) = 0.9 ÷ 0.1 = 9× the service time. Add a replica or shed load (admission control). Target about 60-80% utilisation for latency-sensitive traffic.

</details>

---

## 🎯 Interview angle

Interviewers use these metrics to check if you have **operated** a serving system, or only read about one.

| They ask | A strong answer shape |
|---|---|
| "Define TTFT and TPOT. Which one matters more?" | Define both with the formula. Then: "It depends on the product." Chat and voice care about TTFT; long answers and agents care about TPOT and E2E. Give the E2E formula and show which term dominates for long outputs. |
| "Throughput doubled after a change but users complain. What happened?" | Throughput and latency trade off through batching. Check p95/p99 TTFT and TPOT, then goodput at the SLO. Probably more concurrency, so more queueing and slower steps. |
| "How would you pick max concurrency for a deployment?" | Benchmark a concurrency sweep, plot TTFT p99 and TPOT p99 against concurrency, find the highest point that meets the SLO (the goodput peak), keep ~20-30% headroom, autoscale on queue depth. |
| "Why is output more expensive than input in API pricing?" | Decode makes one token per request per step and is memory-bandwidth-bound. Prefill processes many tokens per step and is compute-bound. Cached input skips prefill. |
| "Estimate the cost per 1M tokens for model X on GPU Y." | Use $/h ÷ (tokens/s × 3,600) × 1e6. Get tokens/s from a bandwidth ceiling (see [GPU Basics](gpu-basics.md)) and a utilisation guess, then state your assumptions out loud. |
| "Why p99 and not the mean?" | Means hide tails. Agents fan out, so the p99 of one call becomes the typical task experience. Mention "The Tail at Scale". |

The strongest signal: you say **which number, at which percentile, at which load, for which prompt and output length**. "vLLM is fast" is a weak answer. "At concurrency 32 with 512 in and 256 out, p99 TTFT was 180 ms and TPOT 22 ms on one L4" is a strong one.

---

## 📚 Go deeper

* **DistServe:** Zhong et al., "DistServe: Disaggregating Prefill and Decoding for Goodput-optimized Large Language Model Serving", OSDI 2024. The goodput definition and the case for splitting prefill and decode. [arXiv:2401.09670](https://arxiv.org/abs/2401.09670)
* **The Tail at Scale:** Jeffrey Dean and Luiz André Barroso, Communications of the ACM, 2013. Why p99 matters when requests fan out.
* **vLLM benchmark CLI:** the `vllm bench serve` docs, including `--goodput`, `--percentile-metrics` and `--metric-percentiles`. [docs.vllm.ai](https://docs.vllm.ai/en/latest/cli/bench/serve.html)
* **Anthropic pricing and prompt caching:** the price list with input, output, cache write and cache hit prices. [platform.claude.com/docs/en/about-claude/pricing](https://platform.claude.com/docs/en/about-claude/pricing)
* **NVIDIA, "LLM Inference Benchmarking: Fundamental Concepts"** (NVIDIA technical blog, 2025): the same metric vocabulary as used by GenAI-Perf and NIM.
* **Little's law:** any queueing theory introduction. Good next step: "Performance Modeling and Design of Computer Systems" by Mor Harchol-Balter.
* Next lesson: [Lesson 2: KV Cache Math](kv-cache.md), where the memory that limits batch size comes from.
