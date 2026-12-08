import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { enqueueLevels } from '../services/levelQueue';

type QueueFormValues = {
  levels?: string;
  values?: {
    levels?: string;
  };
};

export const forms = new Hono();

forms.post('/queue-levels', async (c) => {
  try {
    const body = await c.req.json<QueueFormValues>();
    const raw =
      typeof body.levels === 'string'
        ? body.levels
        : typeof body.values?.levels === 'string'
          ? body.values.levels
          : '';
    const queued = await enqueueLevels(raw);
    return c.json<UiResponse>(
      {
        showToast: `Queued ${queued.count}. First day ${queued.firstAt}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error queueing levels: ${error}`);
    const message = error instanceof Error ? error.message : 'Could not queue levels';
    return c.json<UiResponse>({ showToast: message }, 400);
  }
});
