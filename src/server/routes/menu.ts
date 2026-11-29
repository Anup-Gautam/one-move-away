import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createPost } from '../core/post';
import { ensureDailyGame } from '../services/PuzzleService';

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
    const game = await ensureDailyGame({
      postId: context.postId ?? undefined,
    });

    return c.json<UiResponse>(
      {
        showToast: `Puzzle ready: ${game.title} (${game.puzzleId})`,
      },
      200
    );
  } catch (error) {
    console.error(`Error seeding game: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to seed today’s puzzle',
      },
      400
    );
  }
});
