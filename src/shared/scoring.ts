/**
 * Soft scoring against the published shortest path.
 * Any crystal hit is a win; this only grades efficiency.
 */
export function describeParResult(
  movesUsed: number,
  optimalMoves: number
): { label: string; detail: string } {
  const delta = movesUsed - optimalMoves;

  if (delta <= 0) {
    return {
      label: 'Perfect',
      detail: `Matched the ${optimalMoves}-move optimal path`,
    };
  }

  if (delta === 1) {
    return {
      label: 'Sharp',
      detail: `1 over par (${optimalMoves} optimal)`,
    };
  }

  if (delta <= 3) {
    return {
      label: 'Clear',
      detail: `${delta} over par (${optimalMoves} optimal)`,
    };
  }

  return {
    label: 'Lit',
    detail: `Lit in ${movesUsed} · optimal is ${optimalMoves}`,
  };
}
