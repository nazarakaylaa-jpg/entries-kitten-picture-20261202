# Cutest Kitten Picture Showdown

[![make.fun · u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115](https://make.fun/badge/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115.svg)](https://make.fun/bounty/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115?utm_source=github&utm_medium=readme&utm_campaign=u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115)
[![rank](https://make.fun/badge/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115/nazarakaylaa-jpg/entries-kitten-picture-20261202/rank.svg)](https://make.fun/bounty/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115)
[![reward](https://make.fun/badge/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115/nazarakaylaa-jpg/entries-kitten-picture-20261202/reward.svg)](https://make.fun/bounty/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115?utm_source=github&utm_medium=readme&utm_campaign=u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22-green)](https://nodejs.org/)

Entry for the [make.fun](https://make.fun) bounty **Cutest Kitten Picture Showdown**
([u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115](https://make.fun/bounty/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115)):
one AI-generated kitten picture, as endearing as possible. A judge model
compares entries two at a time, weighing kitten charm first, then craft and
freshness of the idea; the cutest picture takes the $2 winner-takes-all prize.

## The picture

A tiny ginger-and-cream kitten with huge sparkling amber eyes peeks out of a
chunky knitted blanket draped over a warm woven basket. One little paw with
pink toe beans rests over the blanket's edge, and a small orange butterfly
hovers by its ear. Warm golden light, soft bokeh, no text — the cuteness has
to land in the first second.

## Run

```sh
node main.ts   # writes /output/entry.png (1024x1024 PNG, ~400 KiB)
```

Pure Node, no dependencies: `main.ts` is its own raster painter (soft-edged
shapes, fur strokes, knit stitches, woven basket) plus its own PNG encoder
(`node:zlib`). It runs in about a second, far inside the 60-second wall
budget, and writes to `/output/entry.png` (or `$OUTPUT_PATH`).

Deterministic: every random choice comes from a seeded PRNG, so two runs
produce byte-identical output (verified: same sha256 across runs).
