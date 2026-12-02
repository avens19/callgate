import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextRetryDelayMs } from './backoff';

test('backs off 1m, 2m, 5m, 10m then holds at 15m', () => {
  const minutes = [1, 2, 3, 4, 5, 6, 50].map((n) => nextRetryDelayMs(n) / 60_000);
  assert.deepEqual(minutes, [1, 2, 5, 10, 15, 15, 15]);
});

test('never returns zero or negative, so a failure cannot spin', () => {
  assert.ok(nextRetryDelayMs(0) > 0);
  assert.ok(nextRetryDelayMs(-1) > 0);
});
