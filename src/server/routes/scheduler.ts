import { Hono } from 'hono';
import { publishDueLevel } from '../services/levelQueue';

export const scheduler = new Hono();

scheduler.post('/publish-due', async (c) => {
  try {
    const published = await publishDueLevel();
    return c.json({
      posted: Boolean(published),
      title: published?.title ?? null,
    });
  } catch (error) {
    console.error(`Scheduled publish failed: ${error}`);
    return c.json({ posted: false }, 500);
  }
});
