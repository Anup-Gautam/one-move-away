import { reddit } from '@devvit/web/server';
import { ensureDailyGame } from '../services/PuzzleService';

export const createPost = async () => {
  const game = await ensureDailyGame();
  const post = await reddit.submitCustomPost({
    title: `Brasslight — ${game.title}`,
  });

  await ensureDailyGame({ postId: post.id });

  return post;
};
