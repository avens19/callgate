import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractNumber, parseCdrDate } from './cdrParse';

test('extracts the number from a voip.ms "Name" <number> caller ID', () => {
  assert.equal(extractNumber('"TELUS" <8333903721>'), '8333903721');
});

test('bare numbers pass through, formatting stripped', () => {
  assert.equal(extractNumber('5878854210'), '5878854210');
  assert.equal(extractNumber('(587) 885-4210'), '5878854210');
  assert.equal(extractNumber(undefined), '');
});

test('CDR dates are parsed as UTC (we request timezone=0)', () => {
  assert.equal(parseCdrDate('2026-11-27 21:00:46'), '2026-11-27T21:00:46.000Z');
});
