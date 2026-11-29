# Brasslight

Daily solo light puzzle for Reddit (Devvit Web). The Devvit app id is still `one-move-away`.

Everyone gets the **same machine each day** (UTC midnight rollover). Each player
works a **personal board**. Any legal path that lights the crystal wins — shortest
is a soft **Par** target. Yesterday’s machine is archived; tomorrow’s is teased
until reset.

## Stack

- Devvit Web (React + Hono + Vite + Tailwind)
- Shared TypeScript game engine in `src/shared`
- Redis (per-user daily runs) + Realtime (community solve count)

## Progress

- [x] Day 1 — Devvit scaffold, shared types, 7×7 board validation
- [x] Day 2 — Beam engine (mirrors, gates, walls, loops, crystal)
- [x] Day 3 — Actions, shortest-solution solver, puzzles 001–003
- [x] Day 4 — Local React board (select → preview → confirm)
- [x] Day 5 — Daily puzzle meta in Redis + per-user run bootstrap
- [x] Day 6 — Atomic personal `POST /api/game/:id/move` (version + move budget)
- [x] Day 7 — Personal move history + live community solve-count realtime
- [x] Day 8 — Solo UX: win lock, Par hint, result grading, splash daily framing
- [x] Day 9 — Strict daily lifecycle (UTC reset, archive yesterday, tomorrow tease)
- [x] Day 10 — Social light layer (share card, personal best moves)
- [x] Day 11 — UI polish (hierarchy, motion, splash brand, board presence)
- [x] Day 12 — Multi-path puzzles 004–006 + route census in solver

## Upcoming

- [ ] Day 13 — Docs rewrite, Devvit package, Dec 8 submit

## Puzzle roster

Boards are 10×10. Mirrors have four settings, and the torch turns. Par is 8–12. Moves are not capped. Levels 001–007 mix lenses and relays. Levels 008–037 each open a switch in a different place, which turns on a second torch.

| ID | Title | Diff | Par |
| --- | --- | --- | --- |
| 001 | Split Glass | medium | 8 |
| 002 | Open Corridor | medium | 11 |
| 003 | The Brass Zigzag | medium | 11 |
| 004 | Relay Bend | hard | 11 |
| 005 | Wide Lens | hard | 11 |
| 006 | Joined Beam | hard | 11 |
| 007 | Second Horizon | hard | 11 |

Daily selection hashes the UTC date across this list.

## How it works

| Piece | Behavior |
| --- | --- |
| Daily puzzle | Same `definitionId` / start board for everyone that UTC day |
| Rollover | At `00:00 UTC`, current daily is archived; a new one becomes current |
| Player run | Private board; unfinished runs on archived days become `expired` |
| Win | Crystal lit by any sequence. Moves are not capped |
| Torch | Tap to turn it N → E → S → W |
| Mirror | Tap to cycle turn-left, turn-right, pass through, bounce back |
| Merger | A 3-tile lens. Two beams in, one beam out |
| Circuit | A laser that lands on a circuit switches on a second torch somewhere else |
| Par | Soft optimal from the solver — grades your path after a win |
| Share | Win screen builds a text card via `showShareSheet` / clipboard |
| Best | Lifetime lowest move count stored per Reddit account |

## How to test (Day 12)

1. `npm run test:unit` — all seven puzzles publish; each optimal line turns the torch and repeats a piece.
2. Hard-refresh playtest. Use the **All levels** picker to jump between 001–007 (resets your run).
3. Solve a level; confirm the Par grade (8 or 11) still works.
4. Optional: seed tomorrow by waiting for UTC rollover or clearing Redis current key, then confirm a different definition can appear.
5. Playtest checklist: splash loads, moves commit, win locks, share card copies.

## Commands

```bash
npm install
npm run test:types
npm run test:unit
npm run dev          # playtest on Reddit (requires Devvit login)
```

## Project layout

- `src/client` — React UI (splash + game)
- `src/server` — Hono API (daily puzzle + personal runs)
- `src/shared` — board model, beam engine, solver, puzzles, day cycle, scoring, share card

## Art credits

- Tile sprites use PNG emoji assets from [Twemoji](https://github.com/twitter/twemoji) (CC-BY 4.0).
