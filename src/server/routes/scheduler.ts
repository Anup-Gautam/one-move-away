import { Hono } from 'hono';
import { ensureMonthPackQueued, publishDueLevel } from '../services/levelQueue';

export const scheduler = new Hono();

scheduler.post('/publish-due', async (c) => {
  try {
    const seeded = await ensureMonthPackQueued();
    if (seeded) {
      console.log(`Seeded month pack: ${seeded.count} from ${seeded.firstAt}`);
    }
    const published = await publishDueLevel();
    return c.json({
      posted: Boolean(published),
      title: published?.title ?? null,
      seeded: seeded?.count ?? 0,
    });
  } catch (error) {
    console.error(`Scheduled publish failed: ${error}`);
    return c.json({ posted: false }, 500);
  }
});
