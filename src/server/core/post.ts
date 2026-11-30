import { dayKeyFromDate } from '../../shared/dayCycle';
import { postedLevelPostId, publishDueLevel } from '../services/levelQueue';

export const createPost = async () => {
  const today = dayKeyFromDate();
  const existing = await postedLevelPostId(today);
  if (existing) {
    return { id: existing };
  }

  const published = await publishDueLevel();
  const id = published?.postId ?? (await postedLevelPostId(today));
  if (!id) {
    throw new Error('Today’s puzzle is already being posted');
  }
  return { id };
};
