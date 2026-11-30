import { context, reddit } from '@devvit/web/server';
import type { PostData } from '@devvit/shared-types/PostData.js';
import { layoutSignature, validateBoard } from '../../shared/board';
import { dayKeyFromDate } from '../../shared/dayCycle';
import { boardFromParts, PUZZLES } from '../../shared/puzzles';
import {
  assertQueueLevel,
  parseQueueDocument,
  parseQueueLevel,
  queueDayKey,
} from '../../shared/queuedLevel';
import type { QueueLevelInput } from '../../shared/queuedLevel';
import type { StoredDailyPuzzle } from '../../shared/gameApi';
import type { Board } from '../../shared/types';
import { gameRepository } from '../repositories/GameRepository';

class LevelRejected extends Error {}

function levelFromBoard(title: string, board: Board, postAt: string): QueueLevelInput {
  const source = board.tiles.find((tile) => tile.type === 'source');
  const crystal = board.tiles.find((tile) => tile.type === 'crystal');
  if (!source?.direction || !crystal) {
    throw new LevelRejected(`${title} is missing a torch or crystal`);
  }

  return {
    postAt,
    title,
    source: { x: source.x, y: source.y, direction: source.direction },
    crystal: {
      x: crystal.x,
      y: crystal.y,
      ...(crystal.requiredHits === 1 || crystal.requiredHits === 2
        ? { requiredHits: crystal.requiredHits }
        : {}),
    },
    tiles: board.tiles.filter(
      (tile) => tile.type !== 'empty' && tile.type !== 'source'
    ),
  };
}

function boardForLevel(level: QueueLevelInput): Board {
  return boardFromParts(level.source, level.crystal, level.tiles);
}

function postPayload(level: QueueLevelInput, dayKey: string): PostData {
  return {
    kind: 'brasslight-level',
    title: level.title,
    dayKey,
    source: level.source,
    crystal: level.crystal,
    tiles: level.tiles,
  };
}

async function queuedSnapshot(): Promise<{
  signatures: Set<string>;
  days: Set<string>;
}> {
  const signatures = new Set<string>();
  const days = new Set<string>();
  const rows = await gameRepository.queuedLevels();

  for (const row of rows) {
    try {
      const level = parseQueueLevel(JSON.parse(row.member) as unknown);
      signatures.add(layoutSignature(boardForLevel(level)));
      days.add(queueDayKey(level));
    } catch {
      // A broken row is ignored here and dropped the next time it is due.
    }
  }

  return { signatures, days };
}

export async function assertModerator(): Promise<void> {
  const subreddit = context.subredditName;
  if (!subreddit) {
    throw new Error('Moderators only');
  }
  const user = await reddit.getCurrentUser();
  if (!user) {
    throw new Error('Moderators only');
  }
  const permissions = await user.getModPermissionsForSubreddit(subreddit);
  if (!permissions?.length) {
    throw new Error('Moderators only');
  }
}

export async function enqueueLevels(
  raw: string
): Promise<{ count: number; firstAt: string }> {
  await assertModerator();
  const levels = parseQueueDocument(raw);
  const used = await gameRepository.usedLayoutSignatures();
  const bundled = new Set(
    PUZZLES.map((puzzle) => layoutSignature(puzzle.board))
  );
  const queued = await queuedSnapshot();
  const seenDays = new Set<string>();
  const seenSignatures = new Set<string>();

  for (const level of levels) {
    const dayKey = queueDayKey(level);
    if (seenDays.has(dayKey) || queued.days.has(dayKey)) {
      throw new Error(`${dayKey} already has a queued puzzle`);
    }
    if (await gameRepository.postedPostId(dayKey)) {
      throw new Error(`${dayKey} already has a posted puzzle`);
    }

    const board = boardForLevel(level);
    assertQueueLevel(level.title, board);
    const signature = layoutSignature(board);
    if (
      used.has(signature) ||
      bundled.has(signature) ||
      queued.signatures.has(signature) ||
      seenSignatures.has(signature)
    ) {
      throw new Error(`${level.title} matches a puzzle that is already in the app or the queue`);
    }

    seenDays.add(dayKey);
    seenSignatures.add(signature);
  }

  const ordered = [...levels].sort(
    (left, right) => Date.parse(left.postAt) - Date.parse(right.postAt)
  );
  for (const level of ordered) {
    await gameRepository.queueLevel(JSON.stringify(level), Date.parse(level.postAt));
  }

  return {
    count: ordered.length,
    firstAt: ordered[0] ? queueDayKey(ordered[0]) : '',
  };
}

async function publishLevel(
  dayKey: string,
  level: QueueLevelInput
): Promise<{ postId: string; title: string }> {
  const board = boardForLevel(level);
  const validation = validateBoard(board);
  if (!validation.ok) {
    throw new LevelRejected(
      `${level.title}: ${validation.issues.map((issue) => issue.message).join('; ')}`
    );
  }

  const signature = layoutSignature(board);
  if (await gameRepository.layoutWasUsed(signature)) {
    throw new LevelRejected(`${level.title} was already posted`);
  }

  const payload = postPayload(level, dayKey);
  if (JSON.stringify(payload).length > 1900) {
    throw new LevelRejected(`${level.title} is too large to store on a post`);
  }

  const post = await reddit.submitCustomPost({
    title: `Brasslight — ${level.title}`,
    postData: payload,
  });
  const puzzleId = `post-${post.id}`;
  const daily: StoredDailyPuzzle = {
    puzzleId,
    definitionId: `daily-${dayKey}`,
    title: level.title,
    dayKey,
    startBoard: board,
    createdAt: new Date().toISOString(),
    solveCount: 0,
    postId: post.id,
  };

  await gameRepository.markDayPosted(dayKey, post.id);
  await gameRepository.markLayoutUsed(signature, puzzleId);
  await gameRepository.saveDaily(daily);
  await gameRepository.linkPost(post.id, puzzleId);
  await gameRepository.setCurrentPuzzleId(puzzleId);

  return { postId: post.id, title: level.title };
}

async function nextBundledLevel(dayKey: string): Promise<QueueLevelInput | null> {
  const used = await gameRepository.usedLayoutSignatures();
  if (PUZZLES.length === 0) {
    return null;
  }
  const start =
    Math.abs([...dayKey].reduce((sum, char) => sum + char.charCodeAt(0), 0)) %
    PUZZLES.length;

  for (let offset = 0; offset < PUZZLES.length; offset += 1) {
    const puzzle = PUZZLES[(start + offset) % PUZZLES.length];
    if (!puzzle || used.has(layoutSignature(puzzle.board))) {
      continue;
    }
    return levelFromBoard(puzzle.title, puzzle.board, dayKey);
  }

  return null;
}

/**
 * Post today's puzzle if it is not up yet.
 * A due queued board wins. Otherwise the next unused built-in board.
 * One Reddit post per UTC day. Opening the game does not call this.
 */
export async function publishDueLevel(): Promise<{
  postId: string;
  title: string;
} | null> {
  const today = dayKeyFromDate();
  if (await gameRepository.postedPostId(today)) {
    return null;
  }
  if (!(await gameRepository.holdPublishLock(today))) {
    return null;
  }

  let posted = false;
  try {
    if (await gameRepository.postedPostId(today)) {
      return null;
    }
    if (!(await gameRepository.claimDay(today))) {
      return null;
    }

    const due = await gameRepository.dueLevels(Date.now());
    for (const row of due) {
      try {
        const level = parseQueueLevel(JSON.parse(row.member) as unknown);
        const published = await publishLevel(today, level);
        await gameRepository.removeQueued(row.member);
        posted = true;
        return published;
      } catch (error) {
        if (error instanceof LevelRejected) {
          console.error(`Dropping queued level: ${error.message}`);
          await gameRepository.removeQueued(row.member);
          continue;
        }
        throw error;
      }
    }

    const bundled = await nextBundledLevel(today);
    if (!bundled) {
      console.log('No queued puzzle is due, and the built-in boards are used.');
      return null;
    }
    const published = await publishLevel(today, bundled);
    posted = true;
    return published;
  } finally {
    if (!posted) {
      await gameRepository.clearDayClaim(today);
    }
    await gameRepository.releasePublishLock(today);
  }
}

export async function postedLevelPostId(dayKey: string): Promise<string | null> {
  return gameRepository.postedPostId(dayKey);
}

function levelFromPostData(data: PostData | undefined): QueueLevelInput | null {
  if (!data || data.kind !== 'brasslight-level') {
    return null;
  }
  try {
    const dayKey = typeof data.dayKey === 'string' ? data.dayKey : dayKeyFromDate();
    return parseQueueLevel({
      postAt: dayKey,
      title: data.title,
      source: data.source,
      crystal: data.crystal,
      tiles: data.tiles,
    });
  } catch (error) {
    console.error('Ignoring unreadable post level', error);
    return null;
  }
}

/** The level stored on this post, if the scheduler put one there. */
export async function dailyFromPost(
  postId: string
): Promise<StoredDailyPuzzle | null> {
  const puzzleId = `post-${postId}`;
  const existing = await gameRepository.getDaily(puzzleId);
  if (existing?.startBoard?.tiles?.length) {
    return existing;
  }

  let data: PostData | undefined;
  try {
    data = await reddit.getPostData(
      postId as Parameters<typeof reddit.getPostData>[0]
    );
  } catch (error) {
    console.error('Post data lookup failed', error);
    return null;
  }

  const level = levelFromPostData(data);
  if (!level) {
    return null;
  }

  const board = boardForLevel(level);
  if (!validateBoard(board).ok) {
    return null;
  }

  const daily: StoredDailyPuzzle = {
    puzzleId,
    definitionId: `daily-${queueDayKey(level)}`,
    title: level.title,
    dayKey: queueDayKey(level),
    startBoard: board,
    createdAt: new Date().toISOString(),
    solveCount: 0,
    postId,
  };
  await gameRepository.saveDaily(daily);
  await gameRepository.linkPost(postId, puzzleId);
  return daily;
}
