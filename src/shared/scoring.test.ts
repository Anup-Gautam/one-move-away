import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { describeParResult } from './scoring.ts';

describe('describeParResult', () => {
  it('marks an optimal solve as Perfect', () => {
    const result = describeParResult(6, 6);
    assert.equal(result.label, 'Perfect');
  });

  it('marks a near-optimal solve as Sharp', () => {
    const result = describeParResult(7, 6);
    assert.equal(result.label, 'Sharp');
  });

  it('still celebrates longer wins', () => {
    const result = describeParResult(12, 6);
    assert.equal(result.label, 'Lit');
    assert.match(result.detail, /12/);
  });
});
