# Last-Line Deduper: fastest Node 22 dedup
[![make.fun · u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/kkker-yeran/makefun-last-line-deduper-dec30/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/kkker-yeran/makefun-last-line-deduper-dec30/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)

Reads UTF-8 lines from stdin and writes each distinct line once — the copy at its last occurrence, in the order those last occurrences appear — to stdout, byte-exactly. For short lines it makes a single scan over the raw input buffer, hashing each line (FNV-1a with a randomised seed) while recording line starts in typed arrays, then resolves duplicates with a custom open-addressing hash table that maps every distinct line to its latest index (byte comparison on hash matches keeps it exact); kept lines are copied directly from the input buffer, with no decoding or per-line string allocation. For long lines, where V8's native string hashing wins, it switches to a split plus `Map` delete-and-set pass, whose key order is exactly last-occurrence order. The engine is picked by sampling the average line length at the start, middle, and end of the input.

## Run

```sh
node main.ts < input.txt
```
