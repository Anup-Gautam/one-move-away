# Brasslight

A daily light puzzle. Everyone gets the same board for the day. Your turns stay on your own board.

A torch fires a beam. Turn the torch and the mirrors until that beam lights the crystal. Any path that reaches it wins. Par is the short way. Moves are not capped. On the leaderboard, fewer moves rank higher, and a faster time breaks a tie.

Light the crystal each UTC day and your streak grows. Miss a day and it starts over.

The board resets at midnight UTC. Yesterday’s puzzle closes. A new one takes its place.

## Pieces

- **Torch.** Tap it to turn north, east, south, or west. The beam leaves in the direction it faces.
- **Mirror.** Tap it to cycle through four settings: turn the beam left, turn it right, let it pass, or bounce it back.
- **Concave lens.** Splits the beam into two diagonal rays.
- **Convex lens.** Bends those rays back toward a point.
- **Merger.** A wide lens. Two beams go in, and one comes out.
- **Switch.** A beam that lands on it turns on a second torch somewhere else on the board.
- **Wall.** Stops the beam.
- **Crystal.** The goal. Some crystals need two beams before they light.

## Clone and run

```bash
git clone https://github.com/Anup-Gautam/one-move-away.git
cd one-move-away
nvm use   # Node 24 — see .nvmrc
npm ci
npm run test:types
npm run test:unit
```

To playtest on Reddit you need the [Devvit CLI](https://developers.reddit.com/docs) and a login:

```bash
npm run login
npm run dev
```

`npm run build` produces the client/server bundles. Uploading or publishing uses `npm run deploy` / `npm run launch` and requires Devvit permissions on your test subreddit.

Unpublished level packs stay on the machine that queues them (`private-levels/`, local `levelPack`). They are not required to run unit tests on the shared engine.

## Build your own levels

Levels are JSON. Moderators paste a level (or an array of levels) through **Queue upcoming puzzles**. Each level posts on its `postAt` UTC day — one puzzle per day.

### Shape

| Field | Meaning |
| --- | --- |
| `postAt` | ISO time for the UTC day this board should go live |
| `title` | Short puzzle name |
| `source` | Torch `{ x, y, direction }` — `direction` is `N` \| `E` \| `S` \| `W` |
| `crystal` | Goal `{ x, y }` — optional `requiredHits: 1 \| 2` |
| `tiles` | Everything else on the 10×10 board (mirrors, lenses, walls, switches, …) |

Board coordinates are `0..9` for both `x` and `y`.

### Publish bar

A queued board must:

- start **unsolved**
- have a shortest solution of **8–12** moves
- **turn the torch** at least once on that shortest path
- **click some piece more than once** on that path (not solvable by turning each piece once)

### Example

One level you can paste into the mod queue form (change `postAt` to an open future day):

```json
{
  "postAt": "2026-12-20T00:05:00.000Z",
  "title": "Open Corridor",
  "source": { "x": 0, "y": 8, "direction": "N" },
  "crystal": { "x": 9, "y": 7 },
  "tiles": [
    { "id": "M1", "type": "mirror", "x": 1, "y": 8, "mirror": "through" },
    { "id": "M2", "type": "mirror", "x": 1, "y": 3, "mirror": "back" },
    { "id": "M3", "type": "mirror", "x": 5, "y": 3, "mirror": "left" },
    { "id": "M4", "type": "mirror", "x": 8, "y": 3, "mirror": "left" },
    { "id": "M5", "type": "mirror", "x": 8, "y": 7, "mirror": "right" },
    { "id": "W1", "type": "wall", "x": 0, "y": 5 }
  ]
}
```

### Tile types you can use

```text
mirror   — needs "mirror": "left" | "right" | "through" | "back"
wall     — brick; stops the beam
concave  — needs "direction": N|E|S|W (lens axis)
convex   — needs "direction": N|E|S|W
circuit  — switch; needs "targetId" of an emitter
emitter  — second torch; needs "direction"
merger   — three cells with the same "groupId" and "part": "a" | "core" | "b",
           plus "direction" on the output
```

You can also paste an **array** of levels (up to 30) so several days queue at once. Keep each level under ~1.8KB of JSON so it fits on a Reddit custom post.

## Art

Tile sprites use PNG emoji assets from [Twemoji](https://github.com/twitter/twemoji) (CC-BY 4.0).
