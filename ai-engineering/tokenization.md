# Tokenization

> **Back to:** nothing yet. This is where text enters the model.

## The problem: networks read numbers, not text

A program stores text as a `str` (a string of letters). A neural network can only multiply and add numbers. It needs a **tensor** of `float32`s: a table of decimal numbers with one row per piece of text.

So before anything else happens, text has to be turned into numbers in two steps:

1. **Tokenization:** cut the text into small pieces (**tokens**) and give each one an ID number.
2. **Embedding:** turn each ID into a vector of numbers that carries meaning → [Embeddings & Position](embeddings.md)

> 🙋 **My question:** *"In one line: why is tokenization needed, what is a tokenizer, and what are its types?"*
>
> * **Why:** a model can only read numbers, so tokenization cuts text into small pieces (tokens) that can each get a number.
> * **Tokenizer:** the tool that cuts the text into tokens and gives each token its ID from a fixed list (the **vocabulary**).
> * **Types:** character (one letter per token), word (one word per token), and subword (parts of words). Modern LLMs use **subword** tokenizers: BPE (byte pair encoding), WordPiece and Unigram.

## Three ways to cut text

![Three tokenizer types](../assets/boards/ai/ai-tokenizer-types.png)

### Naive approach 1: split by character

`"the cat sat on the mat"` → `t h e ␣ c a t ␣ s a t …` → **22 tokens** (vs 6 words).

* ✅ Tiny vocabulary (~256 symbols), and no word is ever unknown.
* ❌ **Too many tokens.** The model does one step of work per token, so 4× the tokens = 4× slower and 4× more expensive. Every model also has a maximum number of tokens it can read at once (the **context window**), so less text fits.
* ❌ **A single letter means nothing.** The token `t` says nothing about cats or tables, so its vector can't hold useful meaning. The model has to learn every word from a long string of letters.

### Naive approach 2: split by word

`"the cat sat on the mat"` → **6 tokens**, each with real meaning.

* ✅ One token per word, and each token means something.
* ❌ **Huge vocabulary** (170k+ words *per language*).
* ❌ **Everything new falls off the list**: new word forms (`retokenizing`), typos (`tokenizaton`), names and new product words. They all become the same `<unk>` (unknown) token and get the same vector, so the model can't tell them apart. Their meaning is lost.

| | Split by character | Split by word |
|---|---|---|
| Vocabulary | ~256, very small | 170k+, very big |
| Tokens per word | many | 1 |
| Meaning in each token | no | yes |
| Unknown words | never | often |

Each method is good exactly where the other is bad.

### The "just right" answer: subwords

Cut words into **common pieces**:

* `the` → `the` (common word, 1 token)
* `tokenization` → `token` + `ization`
* `retokenizing` → `re` + `token` + `izing`
* typo `tokenizaton` → `token` + `iz` + `aton`
* new name `Zyloxa` → `Zy` + `lox` + `a`

Why this wins:

* **No unknown words.** Worst case, a word falls apart into single characters, which are always in the list. `<unk>` never happens.
* **Pieces have meaning.** `re` means "again", `token` keeps its meaning across words. The model can understand `retokenizing` from its parts, like a person does.
* **Medium vocabulary:** ~30,000 to 200,000 subword tokens.
* **Short sequences:** common words are 1 token, rare words 2–3. On average an English word is only slightly more than 1 token.

## Byte Pair Encoding (BPE): how the pieces are chosen

BPE learns the pieces from a big pile of text (the **corpus**) by repeatedly gluing together the most common neighbouring pair.

![Byte Pair Encoding](../assets/boards/ai/ai-bpe.png)

1. **Start with single characters.** Example corpus: `low ×5, lower ×2, newest ×6, widest ×3`. The starting vocabulary is just the 10 letters `l o w e r n s t i d`. Because every character is in the list, `<unk>` can never happen, and later steps only *add* tokens, never remove them.
2. **Count every adjacent pair.** `newest` appears 6 times, so each of its pairs (`ne`, `ew`, `we`, `es`, `st`) gets +6. `widest` appears 3 times, so its pairs get +3. The pair `e s` is in both: 6 + 3 = **9**, the most common pair. (`s t` also has 9. On a tie, BPE picks one by a fixed rule, like the one found first.)
3. **Merge the winner into one new token.** `n e w e s t` becomes `n e w es t`. Three things change:
   * the words get shorter (6 tokens → 5);
   * the vocabulary grows by one (`es` is added; `e` and `s` stay, other words still need them);
   * BPE saves a **merge rule**: `e + s → es`. The **order** of rules matters: new text is later cut by applying the rules in the same order.
4. **Repeat** until the vocabulary reaches the size you chose. The next round `es + t → est` (9 again), then `l + o → lo`, `lo + w → low`, and so on.

**The payoff:** the never-seen word `lowest` → apply the rules in order → `low` + `est`. **2 tokens, no `<unk>`.**

The whole algorithm in four lines:

1. Start with single characters.
2. Count all adjacent pairs.
3. Merge the most frequent pair into a new token.
4. Repeat until the vocabulary is the size you want.

### The result: common words whole, rare words in pieces

| Word | Tokens | Why |
|---|---|---|
| `the` | `the` (1) | Appears billions of times, so it was merged early |
| `tokenization` | `token` + `ization` (2) | Both pieces are frequent (`organization`, …) |
| `Kandinsky` | `K` + `and` + `insky` (3) | Rare name. Notice `and`: the tokenizer knows nothing about meaning, it just applies merge rules, so pieces of rare words can be unrelated to their meaning |

**Rule to remember:** the more common a word, the fewer tokens it needs. No word is ever "out of vocabulary".

## A real sentence, real tokens

GPT-2's byte-pair tokenizer (~50K vocabulary) on `"Tokenization is not magic."`:

| Token | Token ID |
|---|---|
| `Token` | 30642 |
| `ization` | 1634 |
| `·is` | 318 |
| `·not` | 407 |
| `·magic` | 5536 |
| `.` | 13 |

5 words → **6 tokens**. Things to notice:

1. **Rare words break up:** `Tokenization` → `Token` + `ization`. Common words stay whole.
2. **The space is part of the token.** `·` marks a leading space: the token is `" is"`, not `"is"`, and they have **different IDs**.
3. **Punctuation gets its own token** (`.` = 13).
4. **Capitals matter.** `Token` and `token` are different tokens with different vectors.
5. **Small IDs = merged early = very common pieces** (`.` = 13, `" is"` = 318). `Token` (30642) was merged late.

After the tokenizer, the sentence is just `[30642, 1634, 318, 407, 5536, 13]`. The text is gone. These numbers have **no meaning yet**: they're labels, like seat numbers. The embedding step gives them meaning.

> 💡 **Why this matters in practice:** models count length in **tokens**, not words. API prices and context windows are in tokens. In English, **100 words ≈ 130 tokens**. Token-level quirks also explain classic failures: counting letters in `strawberry` (the model sees chunks, not letters), long numbers split into odd pieces, and a trailing space changing the output.

## Vocabulary size cuts both ways

* Bigger vocabulary → longer pieces → **fewer tokens** → faster, more text fits. 👍
* Bigger vocabulary → **bigger embedding table** (one row per token, e.g. 100,000 × 768 = 77 million numbers to store and learn), and many rare tokens the model barely sees in training. 👎

Example from the lecture, the same 1,000-word page:

| Vocabulary | Tokens for the page | Numbers in the embedding table |
|---|---|---|
| 1k | 2,100 | 0.8 M |
| 16k | 1,400 | 12 M |
| 100k | 1,150 | 77 M |

From 1k → 16k you save a lot of tokens. From 16k → 100k you save only 250 more, but the table gets 6× bigger. That's why real models land around **32k–200k**.

> 🙋 **My question:** *"Who holds the token IDs? The vector DB?"*
>
> No. The **tokenizer vocabulary** holds them: a fixed list (usually a file like `tokenizer.json`) mapping every token to one number. It's made *before* training and never changes after. It ships with the model files you download. A vector DB is a completely separate thing used for RAG (see [Embeddings](embeddings.md) and [RAG](rag.md)).

> 🙋 **My question:** *"What's the difference between chunking and tokenization?"*
>
> Both cut text, but at very different sizes and for different jobs. Tokenization makes **word-sized** pieces so a model can read *any* text; chunking makes **paragraph-sized** pieces so documents can be *searched*. Full comparison on the [RAG page](rag.md#chunking-vs-tokenization).
