import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalNumber, numberVariants } from './phoneNumber';

test('a leading 1 on an 11-digit number is dropped for storage', () => {
  assert.equal(canonicalNumber('14035551234'), '4035551234');
  assert.equal(canonicalNumber('+1 (403) 555-1234'), '4035551234');
  assert.equal(canonicalNumber('4035551234'), '4035551234');
});

test('non-NANP lengths are left alone', () => {
  assert.equal(canonicalNumber('911'), '911');
  assert.equal(canonicalNumber('5551234'), '5551234');
  assert.equal(canonicalNumber('24035551234'), '24035551234');
});

test('10-digit numbers match with and without the leading 1', () => {
  assert.deepEqual(numberVariants('4035551234'), ['4035551234', '14035551234']);
  assert.deepEqual(numberVariants('14035551234'), ['4035551234', '14035551234']);
});

test('short codes and 911 get no 1-prefixed variant', () => {
  assert.deepEqual(numberVariants('911'), ['911']);
});
