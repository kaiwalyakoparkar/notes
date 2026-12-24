# Lesson 7: Lab: Agent Workloads & Prefix Caching

**Part 2: Serving engines** · about 8 hours (2 h reading, 1 h on your Mac, 4-5 h on a rented GPU, 1 h writing) · [previous lesson](sglang-and-local.md) · [next lesson](quantization.md)

> **Where you are:** [vLLM Deep Dive](vllm.md) (prefix caching by block hash, `/metrics`) and [SGLang, llama.cpp & Local](sglang-and-local.md) (RadixAttention). [Latency & Cost Metrics](metrics.md) defined TTFT, ITL, throughput and goodput. [MCP: Tools & Agents](../ai-engineering/mcp.md) and [Harness Engineering](../ai-engineering/harness-engineering.md) showed what an agent sends to the model. This lab measures what that traffic does to a GPU.

---

## The story

The finance team sends you the Kettle Agent bill with one question: "Why is it so big, when the agent writes so little?"

You open the request logs. Every turn of every Kettle Agent session starts with the same long prefix: about 7,000-8,000 tokens of system prompt and tool list. Then comes the conversation so far, and then a short new message. The agent writes about 150 tokens per turn, but it sends the whole notebook again every time. In one 10-turn session, the model reads 107,050 tokens and writes 1,500. Most of the money pays for re-reading words that the GPU already read one turn ago.

![The Kettle Agent bill: most input tokens repeat the previous turn](../assets/boards/inference/inf-agent-workloads-story-bill.png)

You already know the fix in theory: prefix caching ([Lesson 5](vllm.md)) and RadixAttention ([Lesson 6](sglang-and-local.md)). The CTO wants proof, not theory. In this lab you build an agent workload that looks like Kettle Agent, turn prefix caching on and off in vLLM, compare SGLang, and hunt the things that silently break the cache. The result is a results table that proves the cache effect. This lab is the Part 2 project.

---

## Words you will meet

| Term | In simple words | Picture it as |
|---|---|---|
| **Agent workload** | The traffic a coding agent sends: many turns, a huge repeated start, short answers, pauses for tools | A guest who orders one small dish at a time, and re-reads the whole menu before each order |
| **Prefix** | The start of a prompt. Here: the system prompt and tool definitions that every turn repeats | The first pages of every notebook |
| **Prefix cache hit rate** | The share of prompt tokens that the engine found already in the cache | How many pages the cook did not have to rewrite |
| **Miss tokens** | Prompt tokens that were not in the cache, so the GPU had to prefill them | The pages the cook really had to write |
| **Prompt caching (providers)** | The same idea sold by Anthropic and OpenAI: cached input tokens cost much less | A discount for pages the kitchen already has |
| **Cache write / cache read** | Write: the first time a prefix is stored (costs a little more). Read: a later request reuses it (costs much less) | Photocopying a page once, then handing out copies |
| **Tool pause** | The time the agent waits for a tool (tests, `grep`, a build) between two turns | The guest leaves the table for a phone call |
| **Eviction** | The engine removes cached blocks to make room for new requests | The notebook is cleared from the shelf while the guest is away |
| **Cache breaker** | A small prompt change that makes every later token miss the cache | A changed first page that makes every copy useless |
| **Round-robin / sticky routing** | Round-robin: send each request to the next server in turn. Sticky: send one session to the same server every time | A new waiter for every course, or the same waiter all evening |
| **Workload generator** | A script that pretends to be many agent sessions, so you can measure a server the same way every time | A test kitchen with robot guests |
| **Timing side channel** | Learning a secret from how fast a system answers | Guessing what is in the fridge from how fast the cook serves |

---

## What you will be able to do

* Explain why agent traffic is different from chat traffic, with real numbers: prefix size, input-to-output ratio, turns, tool pauses.
* Do the prompt-caching maths for Anthropic and OpenAI, and for your own GPU.
* Run a reproducible agent workload generator against vLLM, SGLang, llama-server or Ollama.
* Run a fair benchmark: vLLM prefix caching on vs off, SGLang radix cache on vs off, same model, GPU, dtype and lengths.
* Measure the prefix cache hit rate from metrics, and explain the effect on TTFT and throughput.
* Find and fix the five common cache breakers, and write the Part 2 results table and blog post.

---

## 1. Why agent traffic is different

### Picture it

A chat guest orders one big meal and talks for a while. An agent guest orders one small dish at a time, many times, and before each order reads the whole menu and every earlier order out loud. The kitchen (the GPU) spends most of its time listening, not cooking. That is the Kettle Agent bill from the story.

### How it works

Chat traffic and agent traffic look the same at the API: a list of messages in, text out. On the GPU they are very different.

| Property | Chat (ChatGPT-style) | Coding agent (Claude Code / Codex-style) |
|---|---|---|
| System prompt + tools | small, maybe a few hundred tokens | large: system rules, tool schemas, MCP tools, project memory files; often many thousands of tokens |
| Turns per task | a few | tens to hundreds (each tool call is a new request) |
| Prompt per request | grows slowly | grows fast: every tool result (file contents, test output) is appended |
| Output per request | hundreds of tokens of prose | often short: one tool call, a few lines of code |
| Input : output tokens | roughly 1:1 to 10:1 | often 50:1 or more |
| Gaps between requests | the human reads and types | the agent waits for a tool: tests, `grep`, a build, a web fetch |
| Shared content across users | little | the whole system + tools prefix is identical for every user of the same agent version |

The consequence: **agent cost is dominated by prefill, and almost all of that prefill repeats.** For chat, decode speed (TPOT) is what users feel. For agents, TTFT on a huge prompt is what users feel, and the input token bill is what finance feels.

![Anatomy of an agent session](../assets/boards/inference/inf-agent-workloads-anatomy.png)

### The numbers: a worked session

Take a model coding-agent session with these numbers (they are a design choice for the lab, close to what you will see when you measure a real agent):

* Shared prefix: 2,000 tokens of system prompt + 5,000 tokens of tool and MCP schemas = 7,000 tokens.
* Each turn adds: a 60-token user or harness message, a 150-token model answer (a tool call), and a 600-token tool result.
* 10 turns.

```text
turn  prompt tokens   already cached (previous prompt)   new tokens to prefill
  1       7,060                 0  (7,000 if another session warmed the prefix)   7,060
  2       7,870             7,060                                                    810
  3       8,680             7,870                                                    810
 ...
 10      14,350            13,540                                                    810

Total prompt tokens: 107,050      Total output tokens: 1,500      Ratio ~71:1
Hit rate (warm session): 92,700 / 107,050 = 87%    (93% if turn 1 also hits the shared prefix)
```

The model writes 1,500 tokens. It reads 107,050. Without a cache, the GPU does prefill on all 107,050 tokens. With a cache, it does prefill on about 14,350 (or 7,350 when the shared prefix is warm).

What that means in GPU time, for Qwen2.5-7B (prefill FLOPs ≈ 2 x 7.6e9 parameters x tokens, at about 50% of peak BF16 compute):

| GPU | Turn 10 TTFT, no cache (14,350 tokens) | Turn 10 TTFT, cache hit (810 new tokens) |
|---|---|---|
| L4 (~121 TFLOPS) | ~3.6 s | ~0.2 s |
| A100 (~312 TFLOPS) | ~1.4 s | ~0.08 s |
| H100 SXM (~989 TFLOPS) | ~0.44 s | ~0.025 s |

These are compute-only estimates. They leave out queueing and the attention cost, which grows with context length. Your measurements will be higher, but the ratio is the point: **a cache hit removes about 95% of the prefill work on late turns.**

> 🙋 **Question:** *"Why is Claude Code's first token slow when I open it on a huge repo, and faster after?"*
>
> The first request has to prefill everything: the system prompt, all tool definitions (built-in tools plus every MCP server you connected), your `CLAUDE.md` files, and any files it reads. That can be tens of thousands of tokens. On later turns, most of that prompt is an exact prefix of the previous request, so the provider's prompt cache serves it, and only the new tokens need prefill. If you wait long enough for the cache to expire (for Anthropic, the default cache lifetime is 5 minutes), the next turn is slow again. Run `/context` in Claude Code to see how many tokens each part takes.

---

## 2. In real products: what the providers charge, and why

### Anthropic prompt caching

From the Anthropic docs (check the current [prompt caching page](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) and pricing page before you quote numbers):

* The cache covers the prefix in this order: `tools`, then `system`, then `messages`, up to a block marked with `cache_control`. You can set up to 4 breakpoints, or use automatic caching (one top-level `cache_control` field; the breakpoint moves forward as the conversation grows).
* **Cache write:** 1.25x the base input price for the 5-minute lifetime, 2x for the 1-hour lifetime.
* **Cache read:** 0.1x the base input price on most models. Some newer models list lower read multipliers (for example 0.05x). Check the table for your model.
* A minimum prompt length applies (512 to 4,096 tokens, depending on the model). Shorter prompts are not cached, with no error.
* Hits need a 100% identical prefix. A change in tool definitions invalidates tools, system and messages. Changes to some settings (for example thinking parameters) invalidate later parts.
* The response `usage` shows `cache_creation_input_tokens` and `cache_read_input_tokens`.

Cost of the 10-turn session above, with base input price `P` per token:

```text
No caching:   107,050 x P                                  = 107,050 P
Caching:      each turn reads the previous prompt at 0.1 P, writes the new tokens at 1.25 P
              = sum(cached x 0.1 + new x 1.25)             ≈  27,200 P   (25% of no-cache)
              if turn 1 also reads the shared 7,000-token prefix: ≈ 19,200 P   (18%)
```

So caching cuts the input bill by about 4-5x for this session. Longer sessions save more, because the cached part keeps growing and the new part stays the same size.

![Prompt caching price maths, turn by turn](../assets/boards/inference/inf-agent-workloads-cache-cost.png)

> 🙋 **Question:** *"Why would a provider give me 90% off? Are they losing money?"*
>
> No. A cache read is cheap for them. They skip the prefill compute, which is the expensive part of a long prompt. They only pay to keep the KV cache in memory for a few minutes, and to route your request to the machine (or storage tier) that has it. The write premium pays for storing it. The discount is the provider passing on a real saving, the same saving you measure in the labs below.

### OpenAI automatic caching

From the OpenAI docs (check the current [prompt caching guide](https://developers.openai.com/api/docs/guides/prompt-caching)):

* Caching is automatic for long prompts: no code change. The minimum is 1,024 tokens on current models.
* Cached input tokens get a large discount: the docs say up to 95%, with the exact rate per model.
* The usage field shows `cached_tokens` (in `input_tokens_details` for the Responses API, or `prompt_tokens_details` for Chat Completions).
* **Routing is part of the design.** Requests are routed by a hash of the initial prompt tokens. Cached state lives on individual machines. The docs say traffic above about 15 requests per minute for one prefix can overflow to other machines, which lowers the hit rate. The `prompt_cache_key` parameter helps group related requests.

That last point is a real-world proof of section 6 below: cache hit rate is a **routing** problem, not only an engine feature.

### MCP servers burn tokens on every request

Every MCP tool you connect adds its name, description and JSON input schema to the `tools` part of every request. A rough estimate:

```text
tool tokens ≈ servers x tools per server x tokens per tool definition
example:      5 servers x 20 tools x ~300 tokens = ~30,000 tokens, on every request,
              before the user types anything
```

(This is an illustration. Measure your own setup with `/context` in Claude Code.)

What 30,000 extra tokens cost on your own GPU, per request, without a cache:

* **KV memory:** 30,000 x 56 KiB (Qwen2.5-7B) = 1.6 GiB. For Llama-3.1-70B (320 KiB per token): 9.2 GiB. Per copy.
* **Prefill:** 2 x 7.6e9 x 30,000 = 4.6e14 FLOPs, about 0.9 s on one H100 at 50% of peak. For a 70B model, about 8.5 s of single-H100 compute.
* **With a prefix cache:** close to zero for every request after the first, as long as the tool list stays byte-identical and in the same order.

This is why agent platforms now load tool definitions lazily. An example is Anthropic's tool search with `defer_loading`, which the docs say preserves the cache. It is also why "connect every MCP server you can find" is a cost decision, not only a convenience. The full economics are in [Agent Inference Economics](economics.md).

### 🧪 Try it yourself: the session calculator

🧮 **Python on your Mac.** Change the numbers to match an agent you use.

```python
# session_calc.py: tokens, hit rate and cache cost for one agent session
PREFIX, USER, OUT, TOOL, TURNS = 7000, 60, 150, 600, 10
READ, WRITE = 0.10, 1.25          # Anthropic-style multipliers (5-minute cache); check current prices

rows, hist, prev = [], 0, 0
for t in range(1, TURNS + 1):
    prompt = PREFIX + hist + USER
    rows.append((t, prompt, prev))           # cached = the previous request's prompt
    prev, hist = prompt, hist + USER + OUT + TOOL

total = sum(p for _, p, _ in rows)
cached = sum(c for _, _, c in rows)
cost = sum(c * READ + (p - c) * WRITE for _, p, c in rows)
print(f"prompt tokens {total:,}  output tokens {OUT*TURNS:,}  ratio {total/(OUT*TURNS):.0f}:1")
print(f"hit rate {cached/total:.0%}   cache cost = {cost/total:.0%} of no-cache input cost")
print(f"prefill tokens: no cache {total:,}  with cache {total-cached:,}  ({total/(total-cached):.1f}x less)")
```

Expected output:

```text
prompt tokens 107,050  output tokens 1,500  ratio 71:1
hit rate 87%   cache cost = 25% of no-cache input cost
prefill tokens: no cache 107,050  with cache 14,350  (7.5x less)
```

**What to notice:**

* Set `TURNS = 50`. The hit rate rises above 95% and the cost ratio falls. Long agent sessions are where caching matters most.
* Set `TOOL = 5000` (the agent reads big files). The new part per turn grows, so the hit rate falls. Big tool results are the main cost after caching.
* Set `PREFIX = 37000` (add 30,000 tokens of MCP tools). The no-cache cost explodes. The cache cost grows much less.

---

## 3. Design: a reproducible agent workload generator

### Picture it

To test a kitchen fairly, you do not wait for real guests. You build a test kitchen with robot guests that order the same dishes, in the same order, with the same pauses, every time you run the test. The script below is those robot guests: each one acts like a Kettle Agent session.

### How it works

`vllm bench serve --dataset-name prefix_repetition` and SGLang's `generated-shared-prefix` dataset test "many requests share a prefix". That is useful, but it is single-turn. Agent traffic is **multi-turn with growing history and pauses**. So we write our own generator, about 130 lines, with only `httpx`.

Design rules:

1. **Deterministic.** The same `--seed` makes the same prefix, the same user messages and the same tool results. You can rerun a config and compare.
2. **Shared prefix of 6-8k tokens.** System rules plus tool schemas as JSON (sorted keys, fixed order), plus filler "repo notes" to reach the target size. Real agents send tools in the `tools` field. The chat template renders them into the prompt text anyway. So tools in the system text give the same cache behavior, and the server needs no tool-call parser flags.
3. **N concurrent sessions, T turns each.** Each turn appends the model's real answer and a synthetic tool result, so the prompt grows like a real session.
4. **Tool pauses.** Between turns, each session sleeps for a random time (exponential, mean `--think` seconds). This is when the KV cache must survive.
5. **Pitfall switches.** `--prefix-mode timestamp` puts the time at the start; `--prefix-mode unique` puts a session ID at the start; `--routing rr` sends each turn to the next replica in turn (round-robin). You can prove each pitfall with one flag.
6. **Engine-neutral.** It uses the OpenAI-compatible `/v1/chat/completions` streaming API, so the same client measures vLLM, SGLang, llama-server and Ollama.
7. **Per-turn rows.** It writes one CSV row per request: TTFT, end-to-end time, prompt tokens, output tokens, ITL p50 and max, and `cached_tokens` if the server reports it.

```python
# agent_workload.py: a reproducible multi-turn agent workload for any OpenAI-compatible server
# (vLLM, SGLang, llama-server, Ollama). Only needs: pip install httpx
import argparse, asyncio, csv, json, random, statistics, time
import httpx

WORDS = ("file repo branch commit test build deploy query index user order invoice ticket "
         "schema token cache metric trace span error retry timeout region bucket policy").split()

def build_prefix(target_tokens: int, n_tools: int, rng: random.Random) -> str:
    """System prompt + tool schemas. Same seed -> same text -> same tokens (cacheable)."""
    tools = []
    for i in range(n_tools):
        props = {f"{rng.choice(WORDS)}_{j}": {"type": rng.choice(["string", "integer", "boolean"]),
                                              "description": " ".join(rng.choices(WORDS, k=12))}
                 for j in range(6)}
        tools.append({"name": f"tool_{i:02d}_{rng.choice(WORDS)}",
                      "description": " ".join(rng.choices(WORDS, k=40)),
                      "input_schema": {"type": "object", "properties": props}})
    text = ("You are a coding agent. Follow the rules. Use tools when needed.\n"
            "Rules: " + " ".join(rng.choices(WORDS, k=300)) + "\n"
            "Tools (JSON schemas):\n" + json.dumps(tools, sort_keys=True))
    # ponytail: ~4 characters per token for English+JSON; the server's usage.prompt_tokens gives the exact count
    while len(text) < target_tokens * 4:
        text += "\nRepo notes: " + " ".join(rng.choices(WORDS, k=50))
    return text[: target_tokens * 4]

def words(rng, n_tokens):            # filler text of about n_tokens tokens
    return " ".join(rng.choices(WORDS, k=max(1, int(n_tokens * 0.8))))

async def one_turn(client, url, model, messages, max_tokens):
    body = {"model": model, "messages": messages, "max_tokens": max_tokens, "temperature": 0,
            "stream": True, "stream_options": {"include_usage": True}}
    t0 = time.perf_counter(); first = last = None; gaps = []; text = []; usage = {}
    async with client.stream("POST", url + "/chat/completions", json=body) as r:
        r.raise_for_status()
        async for line in r.aiter_lines():
            if not line.startswith("data: ") or line == "data: [DONE]":
                continue
            chunk = json.loads(line[6:])
            if chunk.get("usage"):
                usage = chunk["usage"]
            for ch in chunk.get("choices", []):
                piece = (ch.get("delta") or {}).get("content")
                if piece:
                    now = time.perf_counter()
                    if first is None:
                        first = now - t0
                    else:
                        gaps.append(now - last)
                    last = now
                    text.append(piece)
    return {"ttft": first if first is not None else float("nan"), "e2e": time.perf_counter() - t0,
            "gaps": gaps, "text": "".join(text), "usage": usage}

async def session(sid, args, client, prefix, urls, rows):
    rng = random.Random(args.seed * 1000 + sid)             # per-session, reproducible
    url = urls[sid % len(urls)]                              # sticky: one replica per session
    system = prefix
    if args.prefix_mode == "unique":                         # pitfall: an ID at the very start
        system = f"Session id: {sid}-{rng.random()}\n" + prefix
    messages = [{"role": "system", "content": system}]
    await asyncio.sleep(rng.uniform(0, args.ramp))           # spread session starts
    for turn in range(1, args.turns + 1):
        if args.prefix_mode == "timestamp":                  # pitfall: time at the very start
            messages[0]["content"] = f"Current time: {time.time():.6f}\n" + system
        if args.routing == "rr":                             # pitfall: true round-robin, no stickiness
            url = urls[(sid + turn) % len(urls)]
        messages.append({"role": "user", "content": f"Task step {turn}: " + words(rng, args.user_tokens)})
        r = await one_turn(client, url, args.model, messages, args.max_tokens)
        u = r["usage"]
        cached = ((u.get("prompt_tokens_details") or {}).get("cached_tokens")) if u else None
        rows.append({"session": sid, "turn": turn, "endpoint": url, "prompt_tokens": u.get("prompt_tokens"),
                     "cached_tokens": cached, "out_tokens": u.get("completion_tokens"),
                     "ttft_s": round(r["ttft"], 4), "e2e_s": round(r["e2e"], 4),
                     "itl_p50_s": round(statistics.median(r["gaps"]), 4) if r["gaps"] else None,
                     "itl_max_s": round(max(r["gaps"]), 4) if r["gaps"] else None})
        messages.append({"role": "assistant", "content": r["text"]})
        messages.append({"role": "user", "content": "Tool result:\n" + words(rng, args.tool_tokens)})
        await asyncio.sleep(rng.expovariate(1 / args.think) if args.think > 0 else 0)  # tool pause

def pct(xs, p):
    xs = sorted(x for x in xs if x == x)
    return xs[min(len(xs) - 1, int(len(xs) * p))] if xs else float("nan")

async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-urls", default="http://localhost:8000/v1", help="comma list = replicas")
    ap.add_argument("--model", required=True)
    ap.add_argument("--sessions", type=int, default=16)
    ap.add_argument("--turns", type=int, default=10)
    ap.add_argument("--prefix-tokens", type=int, default=7000)
    ap.add_argument("--tools", type=int, default=30)
    ap.add_argument("--user-tokens", type=int, default=60)
    ap.add_argument("--tool-tokens", type=int, default=600)
    ap.add_argument("--max-tokens", type=int, default=150)
    ap.add_argument("--think", type=float, default=2.0, help="mean tool pause between turns, s")
    ap.add_argument("--ramp", type=float, default=5.0, help="spread session starts over this many s")
    ap.add_argument("--routing", choices=["sticky", "rr"], default="sticky")
    ap.add_argument("--prefix-mode", choices=["shared", "unique", "timestamp"], default="shared")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out", default="agent_results.csv")
    args = ap.parse_args()

    urls = [u.rstrip("/") for u in args.base_urls.split(",")]
    prefix = build_prefix(args.prefix_tokens, args.tools, random.Random(args.seed))
    rows = []
    t0 = time.perf_counter()
    async with httpx.AsyncClient(timeout=httpx.Timeout(600.0)) as client:
        await asyncio.gather(*(session(s, args, client, prefix, urls, rows) for s in range(args.sessions)))
    wall = time.perf_counter() - t0

    with open(args.out, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
    first = [r["ttft_s"] for r in rows if r["turn"] == 1]
    later = [r["ttft_s"] for r in rows if r["turn"] > 1]
    out_tok = sum(r["out_tokens"] or 0 for r in rows)
    in_tok = sum(r["prompt_tokens"] or 0 for r in rows)
    print(f"requests {len(rows)}  wall {wall:.1f} s  prompt tokens {in_tok}  output tokens {out_tok}")
    print(f"TTFT turn 1 : p50 {pct(first, .5)*1000:7.0f} ms  p99 {pct(first, .99)*1000:7.0f} ms")
    print(f"TTFT turn 2+: p50 {pct(later, .5)*1000:7.0f} ms  p99 {pct(later, .99)*1000:7.0f} ms")
    print(f"output throughput {out_tok/wall:.1f} tok/s   turns/min {len(rows)/wall*60:.1f}")
    if any(r["cached_tokens"] is not None for r in rows):
        c = sum(r["cached_tokens"] or 0 for r in rows)
        print(f"server-reported cached prompt tokens: {c} ({c/max(in_tok,1):.0%})")
    print("rows written to", args.out)

if __name__ == "__main__":
    asyncio.run(main())
```

Usage:

```bash
pip install httpx requests
python agent_workload.py --base-urls http://localhost:8000/v1 --model Qwen/Qwen2.5-7B-Instruct \
  --sessions 16 --turns 10 --prefix-tokens 7000 --think 2 --out vllm_cache_on_16.csv
```

The prefix size uses about 4 characters per token. Check the real size in the `prompt_tokens` column of turn 1, and adjust `--prefix-tokens` if you need an exact number.

### 🧪 Try it yourself: prove a cache breaker on your Mac

💻 **Mac with Ollama** (from [Hands-on: Local LLM Lab](../ai-engineering/hands-on-local.md)). About 5 minutes. A small model and a small prefix keep it fast.

```bash
ollama pull qwen2.5:1.5b
python agent_workload.py --base-urls http://localhost:11434/v1 --model qwen2.5:1.5b \
  --sessions 2 --turns 3 --prefix-tokens 1500 --tools 5 --tool-tokens 100 --max-tokens 20 \
  --think 0.2 --ramp 0.5 --out mac_shared.csv
python agent_workload.py --base-urls http://localhost:11434/v1 --model qwen2.5:1.5b \
  --sessions 2 --turns 3 --prefix-tokens 1500 --tools 5 --tool-tokens 100 --max-tokens 20 \
  --think 0.2 --ramp 0.5 --prefix-mode timestamp --out mac_timestamp.csv
```

Expected shape (illustrative, your numbers will differ):

```text
shared prefix:     TTFT turn 2+ about 4-7x lower than TTFT turn 1
timestamp first:   TTFT turn 2+ about equal to TTFT turn 1
```

Write your own numbers down with the date, the Mac model and the Ollama version (`ollama --version`).

**What to notice:**

* With a stable prefix, later turns are about 5-7x faster, even on a laptop. Ollama's engine reuses the slot's KV cache for the matching prefix.
* One line, `Current time: ...` at the start of the system prompt, removes the whole gain. The model and the hardware did not change.
* Move the timestamp to the **end** of the last user message (edit one line in `session()`), and the gain comes back. This is the fix you apply to real agents.

---

## 4. The benchmark plan: vLLM vs SGLang, cache on vs off

### Picture it

Four kitchens cook the same robot-guest menu. Only one thing changes between them: the notebook copier (the prefix cache) is switched on or off. The board below shows the four kitchens and the three dinner-rush sizes.

### What we compare

| Run | Engine | Prefix cache | Purpose |
|---|---|---|---|
| A | vLLM | off | baseline: every token is prefilled |
| B | vLLM | on (default) | effect of block-hash prefix caching |
| C | SGLang | off (`--disable-radix-cache`) | SGLang baseline |
| D | SGLang | on (default) | effect of RadixAttention |

Each run at three load levels: 8, 32 and 64 concurrent sessions. Two repeats each. That is 4 x 3 x 2 = 24 runs of a few minutes each.

![The benchmark plan: 24 runs, one change at a time](../assets/boards/inference/inf-agent-workloads-matrix.png)

### Keep everything else the same

A comparison is only fair if one thing changes at a time. Fix these and write them in your README:

| Setting | Value for this lab | How to set it |
|---|---|---|
| GPU | 1x A100 80 GB or 1x H100 80 GB | Rent one machine; do all 24 runs on it |
| Model | `Qwen/Qwen2.5-7B-Instruct`, same revision | Pin the Hugging Face revision hash |
| Dtype | BF16 weights, BF16 KV cache | vLLM `--dtype bfloat16`; SGLang `--dtype bfloat16` |
| Max context | 32,768 | vLLM `--max-model-len 32768`; SGLang `--context-length 32768` |
| KV cache capacity | about the same number of tokens | Compare vLLM's `GPU KV cache size` line with SGLang's `max_total_num_tokens` startup line; adjust `--gpu-memory-utilization` / `--mem-fraction-static` until they are within ~5% |
| Concurrency limit | 64 | vLLM `--max-num-seqs 64`; SGLang `--max-running-requests 64` |
| Prefill chunk | 8,192 tokens | vLLM `--max-num-batched-tokens 8192`; SGLang `--chunked-prefill-size 8192` |
| Speculative decoding | off | (default) |
| Client | `agent_workload.py`, same seed | same command line for every run |
| Server state | fresh per config | Restart before each engine/cache config; levels within a config run warm, in the order 8 -> 32 -> 64 |

The two memory flags do not mean the same thing. vLLM's fraction covers weights, activations and the KV cache. SGLang's `--mem-fraction-static` covers weights and the KV cache pool. That is why you match the **KV cache size in tokens**, not the flag values.

Cost: an A100 80 GB is about $1.20-2.00/hour and an H100 80 GB about $2-3.50/hour on RunPod, Lambda, Vast.ai or Modal (late 2026, check current price). The full plan takes 3-4 hours including setup, so about $5-15.

### 🧪 Try it yourself: run the four configs

☁️ **1x A100 80 GB or H100 80 GB.** About 3-4 hours. Copy `agent_workload.py` and `cache_hits.py` (below) to the machine.

```bash
pip install -U vllm "sglang[all]" httpx requests     # or two separate venvs if their dependencies conflict
M=Qwen/Qwen2.5-7B-Instruct

# Run B (vLLM, cache on). For run A, add the "off" flag that `vllm serve --help | grep -i prefix` shows.
vllm serve $M --dtype bfloat16 --max-model-len 32768 --gpu-memory-utilization 0.85 \
  --max-num-seqs 64 --max-num-batched-tokens 8192 --port 8000 2>&1 | tee vllm_B.log &
until curl -sf localhost:8000/health; do sleep 5; done    # wait until the KV lines are printed
grep -E "KV cache size|Maximum concurrency" vllm_B.log
for N in 8 32 64; do
  python cache_hits.py http://localhost:8000/metrics -- \
    python agent_workload.py --base-urls http://localhost:8000/v1 --model $M \
      --sessions $N --turns 10 --prefix-tokens 7000 --think 2 --out B_$N.csv
done
# stop the server (kill %1), then the same loop for run A with prefix caching off

# Run D (SGLang, radix cache on). For run C, add --disable-radix-cache.
python -m sglang.launch_server --model-path $M --dtype bfloat16 --context-length 32768 \
  --mem-fraction-static 0.85 --max-running-requests 64 --chunked-prefill-size 8192 \
  --enable-metrics --port 30000 2>&1 | tee sglang_D.log &
until curl -sf localhost:30000/health; do sleep 5; done
grep -E "max_total_num_tokens" sglang_D.log
for N in 8 32 64; do
  python cache_hits.py http://localhost:30000/metrics -- \
    python agent_workload.py --base-urls http://localhost:30000/v1 --model $M \
      --sessions $N --turns 10 --prefix-tokens 7000 --think 2 --out D_$N.csv
done
```

The vLLM server restarts between run A and run B, so the cache is empty at the start of each config. Do the same for C and D. Within one config, the levels run warm in the order 8 -> 32 -> 64, the same order for every engine, so the comparison stays fair.

**What to notice:**

* Read the startup lines first. If the KV cache sizes differ by more than ~5%, change the memory flag and restart. Otherwise you compare memory, not engines.
* Watch `watch_metrics.py` from [vLLM Deep Dive](vllm.md) during run B at 64 sessions. `kv_cache_usage_perc` and `num_preemptions` tell you if the run is memory-bound.

---

## 5. Measuring the prefix cache hit rate

There are three ways. Use at least two and check that they agree.

1. **Engine metrics (best).** vLLM: the change in `vllm:prefix_cache_hits` divided by the change in `vllm:prefix_cache_queries` during the run (both count tokens). SGLang: the `sglang:cache_hit_rate` gauge, and the `#cached-token` values in the `Prefill batch` log lines. The script below takes a snapshot before and after one run.
2. **Per-request usage.** If the server fills `usage.prompt_tokens_details.cached_tokens`, the generator writes it in the CSV. vLLM needs `--enable-prompt-tokens-details`, and SGLang needs `--enable-cache-report`. Support for this field has changed between versions, so treat it as a cross-check, not the main source.
3. **TTFT shape.** On a quiet server, TTFT of turn 2+ should be close to "new tokens / prefill rate". If TTFT stays close to the no-cache value, the cache is not hitting, whatever the counter says.

```python
# cache_hits.py: prefix-cache hit rate for one benchmark run, from /metrics deltas
# usage: python cache_hits.py http://localhost:8000/metrics -- python agent_workload.py --model ...
import subprocess, sys, requests

KEYS = ("vllm:prefix_cache_hits", "vllm:prefix_cache_queries", "vllm:prompt_tokens",
        "vllm:num_preemptions", "sglang:cached_tokens", "sglang:prompt_tokens", "sglang:cache_hit_rate")

def snap(url):
    vals = {}
    for line in requests.get(url, timeout=5).text.splitlines():
        if line.startswith("#") or " " not in line:
            continue
        name_labels, value = line.rsplit(" ", 1)
        name = name_labels.split("{")[0].removesuffix("_total")
        if name in KEYS:
            vals[name] = vals.get(name, 0.0) + float(value)
    return vals

url, cmd = sys.argv[1], sys.argv[sys.argv.index("--") + 1:]
before = snap(url)
subprocess.run(cmd, check=True)
after = snap(url)
d = {k: after.get(k, 0) - before.get(k, 0) for k in after}
if d.get("vllm:prefix_cache_queries"):
    print(f"vLLM hit rate this run: {d['vllm:prefix_cache_hits'] / d['vllm:prefix_cache_queries']:.1%}  "
          f"(hit {d['vllm:prefix_cache_hits']:.0f} / queried {d['vllm:prefix_cache_queries']:.0f} tokens)  "
          f"preemptions {d.get('vllm:num_preemptions', 0):.0f}")
if d.get("sglang:prompt_tokens"):
    print(f"SGLang cached tokens this run: {d.get('sglang:cached_tokens', 0):.0f} / {d['sglang:prompt_tokens']:.0f}")
if "sglang:cache_hit_rate" in after:
    print(f"SGLang cache_hit_rate gauge (recent): {after['sglang:cache_hit_rate']:.1%}")
```

### What hit rate to expect

From the worked session: about 87% for one warm session, about 93% when the shared prefix is warm from other sessions. vLLM counts only full 16-token blocks, so it reports a little less than SGLang (page size 1) for the same traffic. If you see much less than 85% in run B or D, look for a cache breaker (section 7) or for evictions (`kv_cache_usage_perc` near 100%).

> 🙋 **Question:** *"The hit rate is 93% with the cache and 0% without. Why is TTFT only 3x better, not 15x?"*
>
> Three reasons. First, TTFT includes queue time, and at high load the queue dominates. Second, the new tokens of each turn (810 here) still need prefill, and attention over a long cached context still costs time. Third, TTFT includes fixed costs: HTTP, tokenization of a 14k-token prompt, scheduling, and the first decode step. Look at TTFT at 8 sessions (little queueing) to see the prefill effect most clearly.

---

## 6. Expected effects, and why

Predict before you measure. Then explain any difference.

| Metric | Cache off -> on (same engine) | Why |
|---|---|---|
| TTFT turn 1 | about the same | Nothing is cached yet (except the shared prefix after the first session) |
| TTFT turn 2+ p50 | much lower (several times) | Only ~810 new tokens need prefill instead of 8k-14k |
| TTFT p99 at 64 sessions | much lower | Less prefill work per turn means shorter queues |
| ITL p50 | a little lower | Fewer long prefill chunks share each step with decodes |
| Output throughput (tok/s), turns/min | higher | The GPU spends its time on decode instead of repeated prefill |
| KV cache use for the same sessions | lower | The shared 7k prefix is stored once (0.37 GiB) instead of once per session (16 sessions: 6 GiB of copies) |
| Preemptions | fewer | More free memory |

The throughput gain is largest when the server is **prefill-bound**: long prompts, short outputs, many sessions. That is exactly the agent workload. For a chat workload with short prompts and long answers, the same switch changes almost nothing. Run the generator with `--prefix-tokens 500 --max-tokens 600` to see it.

vLLM vs SGLang (runs B vs D): expect similar hit rates and similar large gains over their baselines. Differences come from details: block rounding, scheduler overhead, attention kernels, and default CUDA graph sizes. Do not predict the winner. Measure it, then explain it with the metrics you collected.

---

## 7. Pitfalls: the five cache breakers

### Picture it

The notebook copier only works when the first pages are exactly the same. One changed word on page 1 (a clock time, a new tool order) and the copier must start again from that page. The board below shows the five ways Kettle Agent's first pages change by accident.

![Cache breakers](../assets/boards/inference/inf-agent-workloads-cache-breakers.png)

### 1. Dynamic values at the start

A timestamp, request ID, user name or "today is Tuesday" at the top of the system prompt changes the first block of every request. Block hashes are chained, so every later block misses too. You proved this on your Mac in section 3.

**Fix:** put dynamic values at the end of the last message. If the model needs the date, send it in the newest user turn.

### 2. Tool order and tool text changes

Tool lists are often built from a dictionary, a set, or from MCP servers that connect in a random order. If the order changes, the prompt changes from the first moved tool onward. The same happens if a tool description includes a version number that changes, or if an MCP server returns its tools in a new order after a reconnect.

**Fix:** sort tools by name, serialize JSON with sorted keys, pin tool descriptions, and test that two consecutive requests produce byte-identical prefixes (hash the rendered prompt in your harness).

### 3. Template and history edits

Anything that rewrites earlier messages breaks the cache from that point. Examples: a harness that trims old tool results, a summarizer that compacts history, a chat template change after an engine upgrade, or removal of earlier "thinking" blocks. Sometimes this is the right trade-off (compaction keeps the context small). But do it on purpose, and rarely, not every turn.

**Fix:** append-only history. When you compact, do it in large steps, so the new prefix stays stable for many turns after.

### 4. Eviction under memory pressure

![Eviction during a tool pause](../assets/boards/inference/inf-agent-workloads-eviction.png)

The cache uses free KV memory. When many sessions are active, or one session has a long tool pause (a 3-minute test run), LRU eviction removes the idle session's blocks. The next turn pays full prefill. Providers have the same effect with cache lifetimes (5 minutes or 1 hour for Anthropic).

**Fix:**

* Size the KV cache for your concurrent sessions. FP8 KV doubles it (see [vLLM Deep Dive](vllm.md)).
* Add a CPU or disk tier for KV: SGLang HiCache, or vLLM KV connectors such as LMCache.
* With a provider, pick the longer cache lifetime when tool pauses are long.

### 5. Round-robin load balancing

![Routing decides the hit rate](../assets/boards/inference/inf-agent-workloads-routing.png)

With several replicas, a round-robin (or random) load balancer sends each turn of a session to a different replica. Each replica caches the shared prefix, but the session's own history is cached only on the replica that served the previous turn. A small simulation (shared prefix warm everywhere, random routing, the session shape from section 1):

| Turns, replicas | Hit rate, random routing | Hit rate, sticky | Prefill tokens, random vs sticky |
|---|---|---|---|
| 10 turns, 4 replicas | ~81% | ~93% | ~2.8x more |
| 30 turns, 4 replicas | ~85% | ~96% | ~3.6x more |
| 30 turns, 8 replicas | ~75% | ~96% | ~6.1x more |

Hit rates of 75% vs 96% look close. But the **miss tokens** (the real prefill work) differ by 6x. Always report miss tokens next to the hit rate.

**Fix:** route by session ID or by prefix hash (consistent hashing: a way to send the same key to the same server, even when servers are added or removed), with a load check so one hot session does not overload one replica. This is a gateway job, and your home ground: see [The Inference Gateway](gateway.md). Open-source examples: llm-d (prefix-cache-aware scheduling on Kubernetes), the SGLang router (cache-aware policy), NVIDIA Dynamo (KV-aware router). OpenAI's prefix-hash routing and `prompt_cache_key` are the same idea at provider scale.

### 🧪 Try it yourself: round-robin vs sticky on two replicas

☁️ **1x A100 80 GB or H100 80 GB** (two small servers on one GPU). About 30 minutes.

```bash
M=Qwen/Qwen2.5-7B-Instruct
vllm serve $M --max-model-len 32768 --gpu-memory-utilization 0.42 --port 8000 > r1.log 2>&1 &
until curl -sf localhost:8000/health; do sleep 5; done      # wait: memory profiles must not overlap
vllm serve $M --max-model-len 32768 --gpu-memory-utilization 0.42 --port 8001 > r2.log 2>&1 &
until curl -sf localhost:8001/health; do sleep 5; done
U=http://localhost:8000/v1,http://localhost:8001/v1
python agent_workload.py --base-urls $U --model $M --sessions 16 --turns 20 --routing sticky --out sticky.csv
# restart both servers (empty caches), then:
python agent_workload.py --base-urls $U --model $M --sessions 16 --turns 20 --routing rr --out rr.csv
```

Measure each run with `cache_hits.py` on both ports (or sum the two deltas).

**What to notice:**

Expected shape: with 2 replicas and 20 turns, a hit rate of about 88-91% with `--routing rr` vs about 95-96% with sticky, and about 2x the miss tokens with round-robin. Compute the expected value yourself with this small simulation (the session shape of `agent_workload.py` defaults, no eviction), and compare it with your measured numbers:

```python
# routing_sim.py: expected hit rate and miss tokens, 2 replicas, 20 turns
import random
P, U, O, T = 7000, 60, 150, 600          # prefix, user, output, tool-result tokens

def run(mode, replicas=2, turns=20, sessions=2000):
    hit = total = 0; rng = random.Random(1)
    for s in range(sessions):
        cached = {r: P for r in range(replicas)}   # shared prefix warm on every replica
        for t in range(1, turns + 1):
            prompt = P + (t - 1) * (U + O + T) + U
            r = {"sticky": s % replicas, "rr": (s + t) % replicas,
                 "random": rng.randrange(replicas)}[mode]
            hit += min(cached[r], prompt); total += prompt
            cached[r] = prompt + O                  # this replica now holds the history
    return hit / total, total - hit

for mode in ["sticky", "rr", "random"]:
    rate, miss = run(mode)
    print(f"{mode:7s} hit {rate:.1%}  miss tokens {miss:,}")
```

It prints about 95.7% / 90.7% / 91.0%, and round-robin has about 2.2x the miss tokens of sticky. vLLM counts only full 16-token blocks, so measured hit rates are a little lower.

* With `--routing rr`, TTFT of turn 2+ is higher: each turn lands on the other replica, which has the session history only up to two turns ago.
* The hit rate drops less than you expect, because the shared prefix still hits. The miss tokens tell the real story.
* With 2 replicas the gap is smaller than with 8. Production fleets have many replicas, so the gap there is large.

### 🧪 Try it yourself: eviction when the KV cache is small

☁️ **Same GPU, one vLLM server.** About 30 minutes. Keep the workload fixed and change only the KV cache capacity. `--num-gpu-blocks-override` sets the number of 16-token blocks directly.

```bash
M=Qwen/Qwen2.5-7B-Instruct
for BLOCKS in none 8000 3000; do          # none = default size; 8000 = 128k tokens; 3000 = 48k tokens
  EXTRA=""; [ "$BLOCKS" != none ] && EXTRA="--num-gpu-blocks-override $BLOCKS"
  vllm serve $M --max-model-len 32768 $EXTRA --port 8000 > evict_$BLOCKS.log 2>&1 &
  PID=$!
  until curl -sf localhost:8000/health; do sleep 5; done
  python cache_hits.py http://localhost:8000/metrics -- python agent_workload.py \
    --model $M --sessions 16 --turns 10 --think 5 --out evict_$BLOCKS.csv
  curl -s localhost:8000/metrics | grep num_preemptions_total
  kill $PID; wait $PID
done
```

Expected shape: a hit rate of about 90% with no override, lower at 8000 blocks, much lower at 3000 blocks. At the same time `vllm:num_preemptions_total` and the TTFT of turns 2+ rise as the cache gets smaller.

**What to notice:**

* 16 sessions grow to about 7,000 + 10 x 810 ≈ 15,000 tokens each. Their private histories need far more than 48,000 tokens, so at 3000 blocks some sessions must lose their cache.
* During a 5 s tool pause, a session has no running request, so its blocks have zero reference count. LRU evicts them first when new requests need space. The next turn of that session pays the full prefill again.
* This is the self-hosted version of a provider's cache lifetime. It is the reason to watch `vllm:kv_cache_usage_perc` together with the hit rate.

---

## 8. Security note: prefix caching can leak information

A cache hit makes TTFT faster. An attacker who shares a server with you can send guesses of your prompt and time the answers. This is a timing side channel: a secret leaks through how fast the system answers. A fast answer means the guessed prefix is in the cache, so someone else sent it. Research papers have demonstrated this timing side channel on shared LLM servers.

Mitigations: do not share a prefix cache between tenants (separate customers on one server) who must not see each other. Use separate replicas or a per-tenant salt. Keep only truly public content (the agent's own system prompt and tools) in the shared part. vLLM supports a per-request `cache_salt` that becomes part of the block hash, so requests with different salts never share blocks. Anthropic and OpenAI isolate caches between organizations. Interviewers at multi-tenant GPU clouds like this question.

---

## How the story ends

You go back to the finance team and the CTO with a table, not a theory. The predictions below come from this lab's maths. Your measured numbers go next to them, from your own runs.

| Question from the bill | Prediction (from this lesson) | Where you measure it |
|---|---|---|
| How much of each session repeats? | 107,050 prompt tokens in, 1,500 out (~71:1); 87% of prompt tokens are a repeat of the previous turn (93% with a warm shared prefix) | `session_calc.py`, and `prompt_tokens` in the CSV |
| How much prefill work does the cache remove? | 107,050 -> 14,350 prefill tokens, 7.5x less | `cache_hits.py`: hits / queries, and miss tokens |
| What does a user feel on late turns? | Turn 10 TTFT on an H100: ~0.44 s with no cache, ~0.025 s on a hit (compute-only) | TTFT turn 2+ p50, runs A vs B and C vs D |
| What would a provider charge? | ≈ 25% of the no-cache input bill (≈ 18% with a warm prefix) | `cache_read_input_tokens` / `cached_tokens` in `usage` |
| Does routing matter with 2 replicas? | Sticky 95.7% vs round-robin 90.7% hits, but about 2.2x the miss tokens | the round-robin vs sticky lab |

The table also shows what can go wrong. You found that one timestamp at the top of the system prompt removed the whole gain on your Mac. You found that a round-robin load balancer hides a large cost behind a small change in hit rate. And you found that a small KV cache evicts sessions during their tool pauses.

So you leave Kettle Agent with four rules: stable content first and dynamic values last, tools sorted with JSON keys sorted, append-only history, and sticky or prefix-aware routing at the gateway. The bill now pays mostly for new words. That closes Part 2.

Next, the CTO asks if Kettle can fit a bigger model on the same GPUs. That is [Lesson 8: Quantization](quantization.md).

---

## 🛠️ Build it

This is the Part 2 project: **vLLM vs SGLang under an agent workload, with and without prefix caching.**

### Results table

```text
results/agent-workload.md
GPU: ____  driver/CUDA: ____  vLLM: ____  SGLang: ____  model: Qwen/Qwen2.5-7B-Instruct @ <revision>
dtype: bf16  max len: 32768  KV capacity: vLLM ____ tokens / SGLang ____ tokens
workload: prefix 7000, +810/turn, 10 turns, max_tokens 150, think 2 s, seed 42

| run | engine | cache | sessions | hit rate | miss tokens | TTFT t1 p50 | TTFT t2+ p50 | TTFT t2+ p99 | ITL p99 | out tok/s | turns/min | preempt |
|-----|--------|-------|----------|----------|-------------|-------------|--------------|--------------|---------|-----------|-----------|---------|
| A   | vLLM   | off   | 8        |          |             |             |              |              |         |           |           |         |
| B   | vLLM   | on    | 8        |          |             |             |              |              |         |           |           |         |
| C   | SGLang | off   | 8        |          |             |             |              |              |         |           |           |         |
| D   | SGLang | on    | 8        |          |             |             |              |              |         |           |           |         |
| ... same for 32 and 64 sessions ...
| B-ts| vLLM   | on, timestamp first | 32 |   |             |             |              |              |         |           |           |         |
| B-rr| vLLM x2| on, round-robin     | 16 |   |             |             |              |              |         |           |           |         |
```

### Charts (every claim needs a chart)

1. **TTFT by turn number** (x = turn 1-10, y = TTFT p50), one line per run A-D at 32 sessions. Shows the cache effect growing with turns.
2. **Turns per minute vs sessions** (x = 8, 32, 64), one line per run. Shows the throughput gain under load.
3. **Hit rate and miss tokens** as paired bars for: good layout, timestamp first, round-robin. Shows the pitfalls.
4. **TTFT p99 vs sessions** with your SLO line (for example 2 s). Read off the goodput: the highest load that meets the SLO, per run.

### Blog outline: "Agents are a prefill problem"

1. **Hook:** "My coding agent reads 70 tokens for every token it writes." Show the session anatomy board and your measured ratio.
2. **Why:** shared prefix, growing history, short outputs, tool pauses. One paragraph each, with the numbers from section 1.
3. **The provider view:** Anthropic cache write and read prices, OpenAI automatic caching and prefix routing. The cost maths of one session.
4. **The GPU view:** prefill FLOPs and KV memory per session, with and without sharing.
5. **The experiment:** setup table (hardware, versions, fixed settings), the generator design, and a link to the repo.
6. **Results:** charts 1-4, with one sentence of explanation under each.
7. **The cache breakers:** your timestamp and round-robin runs, with numbers.
8. **What I would do in production:** prompt layout rules, sticky or prefix-aware routing at the gateway, KV capacity and FP8, metrics to alert on (hit rate, miss tokens, `kv_cache_usage_perc`, preemptions).
9. **Limits:** one model, one GPU, synthetic tool results, versions as of the run date.

### Repo layout

```text
inference-bench/
  agent/
    agent_workload.py
    cache_hits.py
    session_calc.py
    run_matrix.sh          # starts each server config, runs N = 8/32/64, restarts between runs
  results/
    agent-workload.md
    raw/*.csv              # one CSV per run from agent_workload.py
    logs/*.log             # server startup logs (KV capacity lines)
  charts/
    plot_agent.py          # pandas + matplotlib: the four charts from the CSVs
  blog/
    agents-are-a-prefill-problem.md
```

---

## ✅ Check yourself

1. Give four ways agent traffic differs from chat traffic, and which metric each one stresses.
<details><summary>Answer</summary>
A huge shared prefix (TTFT, prefill cost), many turns with growing history (prompt tokens per request, KV memory), short outputs (input:output ratio of 50:1 or more, so prefill dominates cost), and tool pauses (KV cache must survive idle time; eviction risk). Also: identical prefixes across users, which makes cross-user caching possible.
</details>

2. A session has a 7,000-token prefix and adds 810 tokens per turn for 10 turns. About how many prompt tokens does it send, and what fraction can a warm cache serve?
<details><summary>Answer</summary>
About 107,000 prompt tokens. About 87% from the previous turn alone, about 93% if the shared prefix is also warm for turn 1.
</details>

3. With Anthropic-style prices (write 1.25x, read 0.1x), why does caching cut the input bill by about 4-5x, and why do longer sessions save even more?
<details><summary>Answer</summary>
Each turn pays 0.1x for the large cached part and 1.25x only for the small new part. As the session grows, the cached part grows while the new part stays the same size, so the average price per prompt token keeps falling toward 0.1x.
</details>

4. You turned on prefix caching and the hit rate is 93%, but TTFT p99 at 64 sessions barely moved. Name two likely reasons.
<details><summary>Answer</summary>
Queueing dominates TTFT at that load (check `num_requests_waiting` and queue time), or KV memory is full so blocks are evicted and some turns miss (check `kv_cache_usage_perc` and preemptions). Also possible: the new tokens per turn are large (big tool results), or decode-heavy steps slow everything.
</details>

5. Why is "hit rate" alone a misleading number for comparing routing policies?
<details><summary>Answer</summary>
The shared prefix hits on every replica, so the hit rate stays high even with bad routing. The real cost is the miss tokens (prefill work). 75% vs 96% hits can mean 6x more prefill work.
</details>

6. Name the five cache breakers and one fix for each.
<details><summary>Answer</summary>
Dynamic values at the start (move them to the end); tool order or text changes (sort tools, sorted JSON keys, pin descriptions); history rewrites and template changes (append-only history, rare compaction); eviction under memory pressure or long pauses (more KV memory, FP8 KV, a CPU/disk KV tier, longer provider cache lifetime); round-robin routing (sticky or prefix-hash routing with load checks).
</details>

7. Why must you match KV cache capacity in tokens, not the memory flag value, when you compare vLLM and SGLang?
<details><summary>Answer</summary>
The flags mean different things: vLLM's `--gpu-memory-utilization` covers weights, activations and KV cache, while SGLang's `--mem-fraction-static` covers weights and the KV pool. The same number gives different KV capacities, and KV capacity drives hit rate, preemptions and throughput.
</details>

8. How can prefix caching become a security problem, and how do you prevent it?
<details><summary>Answer</summary>
Cache hits make TTFT faster, so another tenant can time guesses of your prompt and learn what is cached. Prevent it with per-tenant isolation: separate replicas, or a per-request salt such as vLLM's `cache_salt`, and share only public content.
</details>

---

## 🎯 Interview angle

**What they probe:**

* "Our agent product's GPU bill is high. Where do you look first?" Input:output ratio, prefix cache hit rate, miss tokens, prompt layout (what is at the start), routing policy, and tool-definition bloat (MCP). Then KV memory and preemptions.
* "Explain prompt caching to a PM, then to an engineer." PM: you pay ~10% for the part of the prompt we already read a moment ago. Engineer: KV cache reuse of an exact token prefix, block-hashed or radix-tree, LRU evicted, routed by prefix.
* "Design the routing for 50 replicas serving a coding agent." Session or prefix-hash affinity (consistent hashing), a load-aware fallback when a replica is hot, cache-state awareness if available (llm-d, Dynamo, SGLang router), and metrics: hit rate, miss tokens, TTFT p99 per replica.
* "How would you benchmark vLLM vs SGLang for agents?" The section 4 plan: one variable at a time, matched KV capacity, same client and seed, multi-turn workload with pauses, goodput at an SLO.
* "Can prefix caching leak data?" Yes, through timing; isolate tenants with separate caches or salts.

**Strong answer shape:** "Agent traffic is prefill-bound: about 70:1 input to output in a typical session, and about 90% of prompt tokens repeat. So the first lever is the prefix cache, and the hit rate depends mostly on prompt layout and routing, not the engine. I would measure miss tokens per turn from `vllm:prefix_cache_hits` and `queries`, fix the prompt so dynamic content is at the end, and route sessions sticky. In my benchmark, turning the cache on cut TTFT for late turns by [your number] and raised turns per minute by [your number] on [GPU]."

---

## 📚 Go deeper

* Anthropic docs: [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) and *Tool use with prompt caching* (what invalidates the cache, `defer_loading`).
* OpenAI docs: [Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching) (prefix-hash routing, `prompt_cache_key`, `cached_tokens`).
* Character.AI blog, *Optimizing AI Inference at Character.AI* (2024): inter-turn caching, sticky sessions, high cache hit rates.
* Zheng et al., *SGLang: Efficient Execution of Structured Language Model Programs* (RadixAttention), arXiv: [2312.07104](https://arxiv.org/abs/2312.07104).
* Kwon et al., *Efficient Memory Management for Large Language Model Serving with PagedAttention*, arXiv: [2309.06180](https://arxiv.org/abs/2309.06180).
* vLLM docs: Automatic Prefix Caching design, and `vllm bench serve` with `--dataset-name prefix_repetition`.
* SGLang docs: bench serving with `--dataset-name generated-shared-prefix`, and the SGLang router (cache-aware routing).
* llm-d project docs: prefix-cache-aware scheduling on Kubernetes. NVIDIA Dynamo docs: KV-aware routing.
* Next: [The Inference Gateway](gateway.md) builds the routing layer, and [Agent Inference Economics](economics.md) turns these numbers into a cost model.
