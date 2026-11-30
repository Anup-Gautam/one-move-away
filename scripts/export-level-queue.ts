import { mkdirSync, writeFileSync } from 'node:fs';
import { LEVEL_PACK } from '../src/shared/levelPack.ts';

const dayMs = 24 * 60 * 60 * 1000;
const start = new Date();
start.setUTCDate(start.getUTCDate() + 1);
start.setUTCHours(0, 5, 0, 0);

const levels = LEVEL_PACK.map((level, index) => ({
  postAt: new Date(start.getTime() + index * dayMs).toISOString(),
  title: level.title,
  source: level.source,
  crystal: level.crystal,
  tiles: level.tiles,
}));

const outDir = new URL('../private-levels/', import.meta.url);
mkdirSync(outDir, { recursive: true });

const batchSize = 14;
let batches = 0;
for (let offset = 0; offset < levels.length; offset += batchSize) {
  batches += 1;
  const slice = levels.slice(offset, offset + batchSize);
  writeFileSync(
    new URL(`queue-${batches}.json`, outDir),
    JSON.stringify(slice, null, 2)
  );
}

console.log(
  `Wrote ${levels.length} levels in ${batches} files under private-levels/. First day ${levels[0]?.postAt ?? 'none'}.`
);
