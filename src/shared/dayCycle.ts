/** Daily machines roll at midnight in this timezone (UTC calendar date). */
export const DAILY_TIMEZONE = 'UTC';

const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD for the UTC calendar day containing `date`. */
export function dayKeyFromDate(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** Parse a YYYY-MM-DD key as UTC midnight. */
export function dateFromDayKey(dayKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) {
    throw new Error(`Invalid dayKey: ${dayKey}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(Date.UTC(year, month - 1, day));
}

export function shiftDayKey(dayKey: string, deltaDays: number): string {
  const base = dateFromDayKey(dayKey);
  return dayKeyFromDate(new Date(base.getTime() + deltaDays * DAY_MS));
}

export function nextDayKey(dayKey: string): string {
  return shiftDayKey(dayKey, 1);
}

export function previousDayKey(dayKey: string): string {
  return shiftDayKey(dayKey, -1);
}

/** Next UTC midnight after `date` (exclusive of exact midnight → still next day). */
export function nextResetAt(date: Date = new Date()): Date {
  const key = dayKeyFromDate(date);
  const tomorrow = nextDayKey(key);
  return dateFromDayKey(tomorrow);
}

export function msUntilReset(date: Date = new Date()): number {
  return Math.max(0, nextResetAt(date).getTime() - date.getTime());
}

export function formatResetCountdown(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (hours <= 0) {
    return `${Math.max(1, minutes)}m`;
  }
  if (minutes === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${minutes}m`;
}

export function buildTomorrowTease(options: {
  nextDayKey: string;
  resetAt: string;
  now?: Date;
  previousTitle?: string | null;
}): string {
  const now = options.now ?? new Date();
  const remaining = formatResetCountdown(
    Math.max(0, new Date(options.resetAt).getTime() - now.getTime())
  );
  const base = `New machine ${options.nextDayKey} · resets in ${remaining} (UTC)`;
  if (options.previousTitle) {
    return `${base} · Yesterday: ${options.previousTitle}`;
  }
  return base;
}
