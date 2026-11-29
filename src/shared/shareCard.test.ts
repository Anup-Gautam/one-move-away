import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildShareCard, buildShareTitle } from './shareCard.ts';

describe('buildShareCard', () => {
  it('formats a perfect solve card', () => {
    const card = buildShareCard({
      dayKey: '2026-11-27',
      title: 'The Brass Zigzag',
      movesUsed: 6,
      optimalMoves: 6,
      solveCount: 12,
      personalBestMoves: 6,
      username: 'anup',
    });

    assert.match(card, /Brasslight — 2026-11-27/);
    assert.match(card, /Perfect/);
    assert.match(card, /Par 6/);
    assert.match(card, /12 lit today/);
    assert.match(card, /New personal best/);
    assert.match(card, /anup/);
  });

  it('mentions an existing personal best when different', () => {
    const card = buildShareCard({
      dayKey: '2026-11-27',
      title: 'Gate of the Lower Crystal',
      movesUsed: 9,
      optimalMoves: 6,
      personalBestMoves: 7,
    });

    assert.match(card, /Personal best · 7 moves/);
  });
});

describe('buildShareTitle', () => {
  it('includes day and grade', () => {
    assert.equal(
      buildShareTitle('2026-11-27', 'Sharp'),
      'Brasslight 2026-11-27 · Sharp'
    );
  });
});
