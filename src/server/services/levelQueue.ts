import { context, reddit, redis } from '@devvit/web/server';
import type { PostData } from '@devvit/shared-types/PostData.js';
import { layoutSignature, validateBoard } from '../../shared/board';
import { dayKeyFromDate, nextDayKey } from '../../shared/dayCycle';
import { LEVEL_PACK } from '../../shared/levelPack';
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
const MAX_POSTDATA_CHARS = 1900;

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

function postDataSize(payload: PostData): number {
  return JSON.stringify(payload).length;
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

async function enqueueParsedLevels(
  levels: QueueLevelInput[]
): Promise<{ count: number; firstAt: string }> {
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

export async function enqueueLevels(
  raw: string
): Promise<{ count: number; firstAt: string }> {
  await assertModerator();
  return enqueueParsedLevels(parseQueueDocument(raw));
}

async function nextOpenDays(count: number): Promise<string[]> {
  const queued = await queuedSnapshot();
  const days: string[] = [];
  let day = nextDayKey(dayKeyFromDate());
  for (let guard = 0; days.length < count && guard < 400; guard += 1) {
    if (!queued.days.has(day) && !(await gameRepository.postedPostId(day))) {
      days.push(day);
    }
    day = nextDayKey(day);
  }
  if (days.length < count) {
    throw new Error('Not enough open days left to queue the month pack');
  }
  return days;
}

async function monthPackPayload(): Promise<QueueLevelInput[]> {
  const days = await nextOpenDays(LEVEL_PACK.length);
  return LEVEL_PACK.map((level, index) => ({
    postAt: `${days[index]}T00:05:00.000Z`,
    title: level.title,
    source: level.source,
    crystal: level.crystal,
    tiles: level.tiles,
  }));
}

/** Queue the local 30-day lens pack onto the next open UTC days. */
export async function enqueueMonthPack(): Promise<{
  count: number;
  firstAt: string;
}> {
  await assertModerator();
  return enqueueParsedLevels(await monthPackPayload());
}

/**
 * One-shot: if Redis has no upcoming boards, load the local lens pack.
 * Safe for the scheduler (no moderator session).
 */
export async function ensureMonthPackQueued(): Promise<{
  count: number;
  firstAt: string;
} | null> {
  const existing = await gameRepository.queuedLevels();
  if (existing.length > 0) {
    return null;
  }
  if (await redis.get('game:month-pack-seeded')) {
    return null;
  }

  const queued = await enqueueParsedLevels(await monthPackPayload());
  await redis.set('game:month-pack-seeded', queued.firstAt);
  return queued;
}

async function archiveStaleCurrent(today: string): Promise<void> {
  const currentId = await gameRepository.getCurrentPuzzleId();
  if (!currentId) {
    return;
  }
  const current = await gameRepository.getDaily(currentId);
  if (current && current.dayKey !== today && !current.archivedAt) {
    await gameRepository.archiveDaily(current);
  }
}

async function publishLevel(
  dayKey: string,
  level: QueueLevelInput,
  options?: { allowReuse?: boolean; existingPostId?: string }
): Promise<{ postId: string; title: string; daily: StoredDailyPuzzle }> {
  const board = boardForLevel(level);
  const validation = validateBoard(board);
  if (!validation.ok) {
    throw new LevelRejected(
      `${level.title}: ${validation.issues.map((issue) => issue.message).join('; ')}`
    );
  }

  const signature = layoutSignature(board);
  if (!options?.allowReuse && (await gameRepository.layoutWasUsed(signature))) {
    throw new LevelRejected(`${level.title} was already posted`);
  }

  const payload = postPayload(level, dayKey);
  if (postDataSize(payload) > MAX_POSTDATA_CHARS) {
    throw new LevelRejected(`${level.title} is too large to store on a post`);
  }

  let postId = options?.existingPostId;
  if (postId) {
    try {
      await reddit.setPostData(postId as `t3_${string}`, payload);
    } catch (error) {
      console.error(
        'Could not write postData; continuing with Redis daily',
        error
      );
    }
  } else {
    const post = await reddit.submitCustomPost({
      title: `Brasslight — ${level.title}`,
      postData: payload,
    });
    postId = post.id;
  }

  const puzzleId = `post-${postId}`;
  const daily: StoredDailyPuzzle = {
    puzzleId,
    definitionId: `daily-${dayKey}`,
    title: level.title,
    dayKey,
    startBoard: board,
    createdAt: new Date().toISOString(),
    solveCount: 0,
    postId,
  };

  await archiveStaleCurrent(dayKey);
  await gameRepository.markDayPosted(dayKey, postId);
  await gameRepository.markLayoutUsed(signature, puzzleId);
  await gameRepository.saveDaily(daily);
  await gameRepository.linkPost(postId, puzzleId);
  await gameRepository.setCurrentPuzzleId(puzzleId);

  return { postId, title: level.title, daily };
}

async function nextBundledLevel(
  dayKey: string
): Promise<{ level: QueueLevelInput; reused: boolean } | null> {
  if (PUZZLES.length === 0) {
    return null;
  }
  const used = await gameRepository.usedLayoutSignatures();
  const start =
    Math.abs([...dayKey].reduce((sum, char) => sum + char.charCodeAt(0), 0)) %
    PUZZLES.length;

  for (let offset = 0; offset < PUZZLES.length; offset += 1) {
    const puzzle = PUZZLES[(start + offset) % PUZZLES.length];
    if (!puzzle || used.has(layoutSignature(puzzle.board))) {
      continue;
    }
    return {
      level: levelFromBoard(puzzle.title, puzzle.board, dayKey),
      reused: false,
    };
  }

  const fallback = PUZZLES[start] ?? PUZZLES[0];
  if (!fallback) {
    return null;
  }
  return {
    level: levelFromBoard(fallback.title, fallback.board, dayKey),
    reused: true,
  };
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

  let postedToday = false;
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
        postedToday = true;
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
      console.log('No puzzle available to post today.');
      return null;
    }
    const published = await publishLevel(today, bundled.level, {
      allowReuse: bundled.reused,
    });
    postedToday = true;
    return published;
  } finally {
    if (!postedToday) {
      await gameRepository.clearDayClaim(today);
    }
    await gameRepository.releasePublishLock(today);
  }
}

/**
 * Attach today's board to an existing post (playtest / reopen) without
 * submitting a new Reddit post. Still one puzzle per UTC day.
 */
export async function ensureTodayOnPost(
  postId: string
): Promise<StoredDailyPuzzle | null> {
  const today = dayKeyFromDate();
  if (await gameRepository.postedPostId(today)) {
    return null;
  }
  if (!(await gameRepository.holdPublishLock(today))) {
    return null;
  }

  let postedToday = false;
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
        const published = await publishLevel(today, level, {
          existingPostId: postId,
        });
        await gameRepository.removeQueued(row.member);
        postedToday = true;
        return published.daily;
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
      return null;
    }
    const published = await publishLevel(today, bundled.level, {
      allowReuse: bundled.reused,
      existingPostId: postId,
    });
    postedToday = true;
    return published.daily;
  } finally {
    if (!postedToday) {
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
