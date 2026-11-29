import { describeParResult } from './scoring.ts';

export type ShareCardInput = {
  dayKey: string;
  title: string;
  movesUsed: number;
  optimalMoves: number;
  solveCount?: number;
  personalBestMoves?: number | null;
  username?: string | null | undefined;
};

/** Plain-text card for Reddit share / clipboard. */
export function buildShareCard(input: ShareCardInput): string {
  const grade = describeParResult(input.movesUsed, input.optimalMoves);
  const lines = [
    `Brasslight — ${input.dayKey}`,
    input.title,
    `${grade.label} · ${input.movesUsed} moves (Par ${input.optimalMoves})`,
  ];

  if (input.solveCount != null && input.solveCount > 0) {
    lines.push(`${input.solveCount} lit today`);
  }

  if (
    input.personalBestMoves != null &&
    input.personalBestMoves > 0 &&
    input.personalBestMoves !== input.movesUsed
  ) {
    lines.push(`Personal best · ${input.personalBestMoves} moves`);
  } else if (
    input.personalBestMoves != null &&
    input.personalBestMoves === input.movesUsed
  ) {
    lines.push('New personal best');
  }

  if (input.username) {
    lines.push(`— ${input.username}`);
  }

  return lines.join('\n');
}

export function buildShareTitle(dayKey: string, gradeLabel: string): string {
  return `Brasslight ${dayKey} · ${gradeLabel}`;
}
