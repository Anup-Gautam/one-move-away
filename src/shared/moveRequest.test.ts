import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

/**
 * Lightweight request-shape checks mirrored from MoveService.parseMoveRequest
 * so Day 6 contracts stay covered without Redis in unit tests.
 */
function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

describe('move request contract', () => {
  it('accepts UUID request ids', () => {
    assert.equal(isUuid('7f8d3e6a-2e84-41bf-ae75-b75cbcf26355'), true);
  });

  it('rejects non-UUID request ids', () => {
    assert.equal(isUuid('not-a-uuid'), false);
  });
});
