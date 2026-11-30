import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createPost } from '../core/post';
import { dayKeyFromDate } from '../../shared/dayCycle';
import { assertModerator, postedLevelPostId, publishDueLevel } from '../services/levelQueue';

const queueForm: UiResponse['showForm'] = {
  name: 'queueLevels',
  form: {
    title: 'Queue upcoming puzzles',
    description:
      'Paste future levels as JSON. One puzzle is posted per UTC day. These boards are not stored in the app.',
    acceptLabel: 'Queue',
    fields: [
      {
        name: 'levels',
        label: 'Levels JSON',
        type: 'paragraph',
        required: true,
        helpText:
          '[{"postAt":"2026-12-09T00:05:00Z","title":"Example","source":{"x":0,"y":0,"direction":"E"},"crystal":{"x":1,"y":0},"tiles":[]}]',
      },
    ],
  },
};

function toast(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createPost();

    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to create post',
      },
      400
    );
  }
});

menu.post('/seed-game', async (c) => {
  try {
    await assertModerator();
    const published = await publishDueLevel();
    const alreadyPosted = published
      ? false
      : Boolean(await postedLevelPostId(dayKeyFromDate()));
    return c.json<UiResponse>(
      {
        showToast: published
          ? `Posted: ${published.title}`
          : alreadyPosted
            ? 'Today’s puzzle is already posted'
            : 'No puzzle is queued for today',
      },
      200
    );
  } catch (error) {
    console.error(`Error posting today’s puzzle: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: toast(error, 'Failed to post today’s puzzle'),
      },
      400
    );
  }
});

menu.post('/queue-levels', async (c) => {
  try {
    await assertModerator();
    return c.json<UiResponse>({ showForm: queueForm }, 200);
  } catch (error) {
    console.error(`Error opening the queue form: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: toast(error, 'Moderators only'),
      },
      400
    );
  }
});
