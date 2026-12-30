import { readFileSync, writeSync } from "node:fs";

// Last-line deduper: keep, for each distinct line, only its last occurrence,
// in the order those last occurrences appear.
//
// Two engines, chosen by sampling the average line length:
//  - Short lines: a single scan over the raw Buffer computes an FNV-1a hash
//    per line while recording line starts in typed arrays. An open-addressing
//    hash table (linear probing, load factor <= 1/2) maps each distinct line
//    to its latest index; byte-exact comparison resolves hash collisions, so
//    the result is exact regardless of collisions. Kept lines are copied
//    straight out of the input buffer — no decoding, no per-line strings.
//  - Long lines: V8's native string hashing beats a per-byte JS loop, so the
//    text is split once and a Map is kept in last-occurrence order by
//    delete+set on every line; iterating its keys yields the answer.
// UTF-8 multibyte sequences never contain 0x0A, so scanning for '\n' bytes
// is safe, and '\r' (if any) stays part of its line, byte-exactly.

const input = readFileSync(0);

if (input.length > 0) {
  // Spec guarantees a single trailing newline; tolerate its absence by
  // appending one so every line slice below includes its terminator.
  const buf =
    input[input.length - 1] === 10
      ? input
      : Buffer.concat([input, Buffer.from("\n")]);

  if (averageLineLength(buf) > 48) {
    writeStringPath(buf);
  } else {
    writeBufferPath(buf);
  }
}

// Estimate the mean line length from three windows (start / middle / end),
// so a file that mixes short and long regions is judged representatively.
function averageLineLength(buf) {
  const windowSize = 8192;
  if (buf.length <= windowSize) {
    let newlines = 0;
    for (let i = 0; i < buf.length; i++) if (buf[i] === 10) newlines++;
    return newlines === 0 ? buf.length : buf.length / newlines;
  }
  let sampled = 0;
  let newlines = 0;
  const starts = [0, (buf.length - windowSize) >> 1, buf.length - windowSize];
  for (let w = 0; w < 3; w++) {
    const from = starts[w];
    const to = from + windowSize;
    sampled += windowSize;
    for (let i = from; i < to; i++) if (buf[i] === 10) newlines++;
  }
  return newlines === 0 ? buf.length : sampled / newlines;
}

function writeBufferPath(buf) {
  // Pass 1: line starts + per-line hashes in one scan. Capacity is guessed
  // from the byte length (about one line per 16 bytes) and doubled if short.
  let cap = Math.max(1024, buf.length >> 4);
  let starts = new Int32Array(cap);
  let hashes = new Uint32Array(cap);
  let n = 0;
  let start = 0;
  // Randomised offset basis: precomputed FNV collisions for a fixed seed
  // do not carry over, while equal lines still hash equally within a run.
  const seed = (Math.random() * 4294967296) >>> 0;
  let h = seed;
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b === 10) {
      if (n === cap) {
        cap *= 2;
        const nextStarts = new Int32Array(cap);
        nextStarts.set(starts);
        starts = nextStarts;
        const nextHashes = new Uint32Array(cap);
        nextHashes.set(hashes);
        hashes = nextHashes;
      }
      starts[n] = start;
      // Finaliser: spread entropy into the low bits used for table slots.
      let x = h ^ (h >>> 16);
      x = Math.imul(x, 0x7feb352d);
      x ^= x >>> 15;
      hashes[n] = x;
      n++;
      start = i + 1;
      h = seed;
    } else {
      h ^= b;
      h = Math.imul(h, 0x01000193);
    }
  }

  // Pass 2: open-addressing table from line -> index of its last occurrence.
  // `keep[i]` ends up 1 exactly for last occurrences.
  let size = 1;
  while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const mask = size - 1;
  const keep = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let slot = hashes[i] & mask;
    for (;;) {
      const j = table[slot];
      if (j === -1) {
        table[slot] = i;
        keep[i] = 1;
        break;
      }
      if (hashes[j] === hashes[i]) {
        const sj = starts[j];
        const si = starts[i];
        const ej = (j + 1 < n ? starts[j + 1] : buf.length) - 1;
        const ei = (i + 1 < n ? starts[i + 1] : buf.length) - 1;
        if (ej - sj === ei - si) {
          let equal = true;
          for (let k = 0; k < ei - si; k++) {
            if (buf[sj + k] !== buf[si + k]) {
              equal = false;
              break;
            }
          }
          if (equal) {
            table[slot] = i;
            keep[j] = 0;
            keep[i] = 1;
            break;
          }
        }
      }
      slot = (slot + 1) & mask;
    }
  }

  // Pass 3: copy kept lines (terminators included) into one output buffer.
  // Output can never exceed the input, so a single allocUnsafe suffices.
  const out = Buffer.allocUnsafe(buf.length);
  let off = 0;
  for (let i = 0; i < n; ) {
    if (keep[i] !== 1) {
      i++;
      continue;
    }
    // Coalesce a run of consecutive kept lines into a single copy: with
    // few duplicates this is one copy for the whole run instead of one
    // buf.copy call per line. The run i..j-1 ends where line j starts
    // (or at EOF), terminators included, so the bytes are unchanged.
    const s = starts[i];
    let j = i + 1;
    while (j < n && keep[j] === 1) j++;
    const e = j < n ? starts[j] : buf.length;
    buf.copy(out, off, s, e);
    off += e - s;
    i = j;
  }
  writeAll(out.subarray(0, off));
}

function writeStringPath(buf) {
  const lines = buf.toString("utf8").split("\n");
  lines.pop(); // empty piece after the trailing newline
  const last = new Map();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    last.delete(line);
    last.set(line, 0);
  }
  let out = "";
  for (const line of last.keys()) out += line + "\n";
  process.stdout.write(out);
}

function writeAll(buf) {
  let off = 0;
  while (off < buf.length) {
    off += writeSync(1, buf, off, buf.length - off);
  }
}
