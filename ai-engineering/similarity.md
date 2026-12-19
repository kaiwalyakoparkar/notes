# Similarity Measures

> **Why this comes first:** almost everything in AI engineering (embeddings, attention, RAG, vector databases) ends up asking one question: *how close are these two things in meaning?* Similarity measures are how that question becomes a number.

## Words as arrows

A model turns every word (or chunk of text) into a **list of numbers** called a **vector**. To build intuition, pretend a tiny model gives each word only **two** scores: a *royal* score and a *food* score.

| Word | Royal | Food |
|---|---|---|
| king | 8 | 1 |
| queen | 7 | 2 |
| prince | 4 | 0.5 |
| banana | 0 | 8 |

Put royal on the x-axis and food on the y-axis, and draw an arrow from `(0, 0)` to each word's scores:

![Words as arrows](../assets/boards/ai/ai-king-queen.png)

> 🙋 **My question:** *"What is the length of the arrow? Where are king and queen here?"*
>
> * **King** is very royal and not food, so its arrow points to the right. **Queen** has almost the same scores, so its arrow points almost the same way. **Banana** is food and not royal, so it points straight up.
> * The **length** of an arrow is the distance from `(0, 0)` to its tip. Big scores make a long arrow, small scores make a short arrow. **Prince** `(4, 0.5)` points in exactly the same direction as king but is half as long.
> * A real model gives every word hundreds of scores (768, 1,536, …), not two, so you can't draw it. The idea is the same: **direction = what it means, length = how strong the scores are**.

## The four vector measures

![Four similarity measures](../assets/boards/ai/ai-similarity-measures.png)

### 1. Cosine similarity: "are we pointing the same way?"

Cosine **only looks at the angle** between two arrows and ignores their length.

* `1` → same direction → very similar
* `0` → right angle (90°) → unrelated
* `-1` → opposite directions

King and queen have a tiny angle, so cosine is close to **1**. King and banana are almost 90° apart, so cosine is close to **0**. Prince gets exactly **1.00** with king, because the direction is identical and the length is ignored.

**Why this matters for text:** a short question and a long document about the same topic point in the same direction. Cosine gives them a high score even though one is much "longer" than the other. That's why **cosine is the default for text embeddings and RAG**.

### 2. Dot product: "same direction, and how strong?"

Dot product is cosine **without ignoring length**. The calculation is simple: multiply the matching scores and add them up.

* king `(8, 1)` · queen `(7, 2)` = 8×7 + 1×2 = **58**
* king `(8, 1)` · prince `(4, 0.5)` = 8×4 + 1×0.5 = **32.5**
* king `(8, 1)` · banana `(0, 8)` = 8×0 + 1×8 = **8**

Here's where it differs from cosine:

| Compared with king | Cosine (angle only) | Dot product (angle + length) |
|---|---|---|
| queen | 0.99 | **58** (best) |
| prince | **1.00** (best) | 32.5 |
| banana | 0.12 | 8 |

Cosine says prince is the best match (same direction). Dot product says queen is the best match (longer arrow).

**When to use it:** when a stronger signal *should* score higher. A film app knows you love sci-fi. A very sci-fi film should beat a slightly sci-fi film. Cosine treats them the same; dot product doesn't.

> 💡 **Useful fact:** many systems first make every arrow length 1 ("normalise"). Then length can't make a difference, and **dot product gives exactly the same ranking as cosine**. That's why vector databases often treat the two as interchangeable, and dot product is cheaper to compute.

### 3. Euclidean distance: "how far apart are the tips?"

Forget the angle. Put a ruler between the **tips** of the two arrows. For king `(8, 1)` and queen `(7, 2)`: the differences are 1 and 1, so the distance is √(1² + 1²) = **1.41** (Pythagoras from school).

* **Small number = similar** (the opposite of cosine and dot product!)
* king ↔ queen = 1.41, king ↔ prince = 4.03, king ↔ banana = 10.63

Prince points the same way as king, but its tip is far away because it's shorter, so Euclidean cares about length too.

**When to use it:** when the *actual position* matters, not just direction. Example: grouping customers by age and income. Two customers with nearly the same age and income are close together.

### 4. Manhattan distance: "how far if you can only walk the streets?"

Add up the difference in each dimension separately instead of cutting diagonally, like walking city blocks: 3 blocks east + 4 blocks north = **7**, not the straight-line 5. It's less thrown off by one dimension being wildly different, so it's sometimes more robust with noisy data.

## Two measures that don't use arrows

![Jaccard and Hamming](../assets/boards/ai/ai-jaccard-hamming.png)

### Jaccard similarity: "how much do our sets overlap?"

Works on **sets of items**, not vectors: `shared items ÷ all unique items`. Two playlists that share 3 songs out of 7 unique songs → 3/7 = **0.43**.

Great for tags, keywords and finding duplicate documents. But it knows **nothing about meaning**: "king" and "monarch" count as completely different words.

### Hamming distance: "how many spots differ?"

Line up two equal-length strings (or binary codes) and count the mismatches. `karolin` vs `kathrin` differ in **3** positions. It's extremely fast, so it's used with compressed / binary embeddings.

### Bonus: Pearson correlation: "do we go up and down together?"

This is cosine after subtracting each vector's average first. It asks whether two things rise and fall in sync regardless of their baseline. Two film critics who rank the same films high and low correlate strongly, even if one is a harsh grader who never gives more than 3 stars.

## Cheat sheet: which one do I use?

| The question you're asking | Use | Bigger or smaller = similar? |
|---|---|---|
| Same meaning / topic, regardless of length? | **Cosine** | bigger |
| Same direction, and does strength matter? | **Dot product** | bigger |
| Literally close in space? | **Euclidean** or **Manhattan** | smaller |
| Shared items or tags? | **Jaccard** | bigger |
| Fast comparison of binary codes? | **Hamming** | smaller |
| Same pattern, different baselines? | **Pearson** | bigger |

**For text embeddings and RAG: cosine** (or dot product on normalised vectors), because **meaning lives in direction, not length**.

## Where you'll see these again

* **Attention** uses the **dot product** to decide which words matter to each other → [Self-Attention](attention.md)
* The model picks the next word by a **dot product** of its last vector with every word → [Generating Text](generation.md)
* **RAG** finds relevant chunks by **cosine** → [RAG](rag.md)
* **Vector databases** let you choose cosine, dot product or Euclidean per collection → [Vector Databases](vector-databases.md)
