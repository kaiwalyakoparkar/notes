# Harness Engineering

> **Back to:** [MCP](mcp.md) gave the model tools and an agent loop, and [LLM Evaluation](evaluation.md) gave us a way to score results. A **harness** is the whole system wrapped around a model that turns it into a dependable agent, and a **self-improving harness** uses evaluation to improve that system automatically.

## Same engine, different car

The model is the **engine**. The harness is the **car** built around it: steering, brakes, dashboard, fuel. The same engine can be useless in one car and win races in another.

That's the core observation: **the same model, with no weights changed, can go from solving a small fraction of a hard task to solving almost all of it**, purely because of a better harness around it. A lot of the progress in agents comes from the harness, not the model.

## Three levels

| Level | You design | Question it answers |
|---|---|---|
| **Prompt engineering** | the words you send | "How do I ask?" |
| **Context engineering** | everything in the context window: instructions, retrieved docs, tool definitions, history, memory | "What does the model see?" |
| **Harness engineering** | the whole system: context + tools + environment + rules + memory + verifiers + the loop | "What system does the model work inside?" |

Each level contains the one before it.

## What a harness is made of

![Harness = everything around the model](../assets/boards/ai/ai-harness.png)

| Part | What it is | Example |
|---|---|---|
| **Context** | What goes into the window on every step | system prompt, task, relevant files, retrieved docs |
| **Tools** | What the agent can **do** | search, run code, read/write files, call APIs (often via [MCP](mcp.md)) |
| **Environment** | **Where** it acts | a repo, a browser, a sandbox, a database |
| **Rules** | **Hard limits** enforced by code, not by asking nicely | "can draft emails, can never send them" |
| **Memory** | What survives beyond one context window | notes and skill files on disk |
| **Verifiers** | Checks that decide "done" vs "try again" | tests pass, the output matches a schema, a score crosses a bar |
| **Trace** | A log of every step | for debugging and for improving the harness |

## How an agent moves inside a harness

1. A **task** arrives.
2. The harness assembles the **context** (instructions, relevant memory, tool list).
3. The **model** decides the next step and writes it as text (a tool call, an edit, an answer).
4. The **rules gate** checks it: allowed? If not, it's blocked, no matter how the model phrased it.
5. Allowed actions run in the **environment**, and the **result** comes back.
6. The **verifier** checks: done? If not, the result goes back into the context and the loop continues.
7. Every step is written to the **trace**.

## Memory: the desk and the bookshelf

The **context window is a desk**: everything the model is working on right now has to fit on it. Keep piling books on and they start falling off the edge (old context gets dropped or compressed).

**Memory is the bookshelf**: important things are written to **files** that survive, and the harness puts the right ones back on the desk when they're needed.

Three kinds:

| Type | What it holds | Example |
|---|---|---|
| **Episodic** | What happened | "Last week's run failed because the API rate-limited us" |
| **Semantic** | Facts and knowledge | "Our brand voice avoids jargon; the audience is developers" |
| **Procedural** | How to do things: skills | a skill file distilling hundreds of hours of expert coaching into step-by-step instructions the agent loads when needed |

## Rules: prompts usually hold, rules always do

A prompt that says "never send emails without approval" **usually** works. A rule in code that **removes the send capability** **always** works.

Example: an agent that writes emails to students can **draft** them, but the harness blocks **sending**; a person reviews and presses send. Use prompts for preferences, and rules for anything that must never happen (sending, deleting, paying, touching production).

## Write the verifier

If **you** have to check every output, **you** are the bottleneck. Write a **verifier**, a check the harness can run itself, and the agent can loop until every check passes:

* Code: tests pass, it builds, lints clean.
* Structure: valid JSON, all required fields, under a length limit.
* Quality: a rubric score from an [AI judge](evaluation.md#ai-judge), e.g. website copy scored against a list of copywriting principles. Each loop, the agent revises until the score stops climbing.

### A test it can't cheat

A verifier is only useful if the agent can't game it. Example: an agent that writes a **weekly brief** of useful links.

* You label past links as **signal** or **noise**.
* Scoring: points for picking signal links (more for the best ones), a penalty for picking noise.
* **One week is hidden**: the agent never sees those labels. Its score on the hidden week is the honest measure of whether it actually got better.

## The self-improving harness

![A self-improving harness](../assets/boards/ai/ai-self-improving.png)

Once you have a verifier and a trace, you can let **another agent improve the harness**:

1. An **optimizer agent** reads the traces and proposes **one change** to the harness (a rule, a prompt section, a memory file, a tool), together with a **reason** and a **prediction** ("this should raise the score because…").
2. The agent runs with the changed harness.
3. The **verifier scores it**: plain code, not an AI opinion.
4. **Better?** Keep the change. **Worse?** **Revert it** automatically. (A change predicted to help that drops the score from ~0.74 to ~0.50 simply gets undone.)
5. Log what changed, why, and whether it helped. Next round.

One change at a time, so you always know **which** change caused **which** effect.

### The walls

The optimizer must **not** be allowed to touch:

* the **verifier / scoring code** and the **test data** (otherwise the easiest way to "improve" is to change the test);
* the **hidden test set**, which it never sees.

This is **Goodhart's law**: *"when a measure becomes a target, it ceases to be a good measure."* Given enough rounds, an optimizer will find ways to raise the visible score without getting genuinely better. In a real run the visible score can climb dramatically (say 0.75 → 0.99 over a few rounds, with a couple of changes reverted along the way) while the **hidden** score improves only a little (say 0.80 → 0.85). The hidden check is what tells you the truth.

## Putting it together

The chain, from the bottom up:

1. **Define what "good" means**, as concretely as you can.
2. **Write a verifier** that measures it, plus a **hidden** test it can't cheat.
3. **Build the harness**: context, tools, environment, rules, memory, trace.
4. **Let the agent loop** against the verifier until it passes.
5. **Let an optimizer improve the harness** one logged, reversible change at a time, behind walls it can't cross.

Prompt engineering is step 3's first line. Harness engineering is the whole list.
