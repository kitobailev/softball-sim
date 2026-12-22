# Start here

1. Unzip this folder somewhere sensible on your computer.
2. Open it in Claude Code.
3. Paste the prompt below.

## First prompt

```
Read CLAUDE.md, docs/game-design.md, docs/build-plan.md and everything in data/.

Build stage 1 only: one at bat. Before writing code, give me a short plan and
list anything missing or contradictory in the data. Wait for my approval.

When it is done, run the tests, tell me how to open it on my phone over my
home wifi, and stop.
```

## Prompt for each later stage

```
Stage [number] of docs/build-plan.md. Here is my feedback on the last stage:
[feedback]. Fix that first, then plan stage [number] and wait for my approval.
```

## Before stage 4

These do not hold up stages 1 to 3.

- Each player sets their skills, walk-up tune, snack and look. Update `data/basemakers.json`.
- Add the match reports to a `reports/` folder. The authors are happy for them to be used as writing examples. The game must not copy them word for word.
- Add photos to `reference/`. See the notes in that folder.

## Still to confirm

- Which positions Andy, Harry and Kate played.
- Who else counts as a veteran. Dan, Keith, Paul and Will are marked, from the 2019 match notes.
- How the league separates teams level on points.
- The knockout bracket beyond the ties the Basemakers' results reveal.
- The score of the 2023 Plate final.
